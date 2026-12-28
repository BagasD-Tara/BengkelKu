import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Product,
  StockMovement,
  computeStockStatus,
} from '@bengkelku/shared';
import { productsApi } from '../api/products.api';
import { stockApi } from '../api/stock.api';
import {
  AppButton,
  ErrorView,
  LoadingView,
  ScreenContainer,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatRupiah } from '../utils/format';

type StockInRoute = RouteProp<RootStackParamList, 'StockIn'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

const QUICK_QTY_PRESETS = [5, 10, 20, 50];
const QUICK_NOTE_PRESETS = [
  'Restock rutin bengkel',
  'Pembelian distributor',
  'Stok tambahan',
];

function sanitizeDigits(value: string): string {
  return value.replace(/[^\d]/g, '');
}

export function StockInScreen() {
  const route = useRoute<StockInRoute>();
  const navigation = useNavigation<NavProp>();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const initialProductId = route.params?.productId;

  const [selectedProductId, setSelectedProductId] = useState(
    initialProductId ?? '',
  );
  const [productSearch, setProductSearch] = useState('');
  const [onlyNeedRestock, setOnlyNeedRestock] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [recordedMovement, setRecordedMovement] =
    useState<StockMovement | null>(null);

  const productsQuery = useQuery({
    queryKey: ['products-active-picker', user?.role],
    queryFn: () =>
      productsApi.list({ page: 1, limit: 100, isActive: true }, user?.role),
  });

  const activeProducts = productsQuery.data?.data ?? [];
  const selectedProduct = activeProducts.find(
    (p) => p.id === selectedProductId,
  );

  useEffect(() => {
    if (
      selectedProduct &&
      !unitCost &&
      selectedProduct.purchasePrice !== undefined
    ) {
      setUnitCost(String(selectedProduct.purchasePrice));
    }
  }, [selectedProduct, unitCost]);

  const parsedQty = useMemo(() => {
    const val = Number.parseInt(quantity, 10);
    return Number.isNaN(val) || val < 0 ? 0 : val;
  }, [quantity]);

  const parsedCost = useMemo(() => {
    const val = Number.parseInt(unitCost || '0', 10);
    return Number.isNaN(val) || val < 0 ? 0 : val;
  }, [unitCost]);

  const estimatedTotalCost = parsedQty * parsedCost;
  const projectedStock = selectedProduct
    ? selectedProduct.stockQuantity + parsedQty
    : 0;
  const projectedStatus = selectedProduct
    ? computeStockStatus(projectedStock, selectedProduct.minimumStock)
    : 'TERSEDIA';

  const lowOrOutCount = useMemo(
    () =>
      activeProducts.filter(
        (p) => p.stockStatus === 'HABIS' || p.stockStatus === 'MENIPIS',
      ).length,
    [activeProducts],
  );

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (
        onlyNeedRestock &&
        p.stockStatus !== 'HABIS' &&
        p.stockStatus !== 'MENIPIS'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
      );
    });
  }, [activeProducts, onlyNeedRestock, productSearch]);

  const stockInMutation = useMutation({
    mutationFn: () => {
      const qty = Number.parseInt(quantity, 10);
      const cost = Number.parseInt(unitCost || '0', 10);
      return stockApi.stockIn(
        {
          productId: selectedProductId,
          quantity: qty,
          unitCost: cost,
          notes: notes.trim() || undefined,
        },
        user,
      );
    },
    onSuccess: (movement) => {
      setFormError(null);
      setRecordedMovement(movement);

      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({
        queryKey: ['products-active-picker'],
      });
      void queryClient.invalidateQueries({
        queryKey: ['product', selectedProductId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({
        queryKey: ['dashboard-weekly-sales'],
      });
    },
    onError: (err) => {
      setFormError(
        getFriendlyErrorMessage(err, 'Gagal mencatat barang masuk.'),
      );
    },
  });

  if (productsQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat daftar barang..." />
      </ScreenContainer>
    );
  }

  if (productsQuery.isError) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(
            productsQuery.error,
            'Gagal memuat daftar barang.',
          )}
          onRetry={() => void productsQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const handleSelectProduct = (product: Product) => {
    setSelectedProductId(product.id);
    setFormError(null);
    if (product.purchasePrice !== undefined) {
      setUnitCost(String(product.purchasePrice));
    } else {
      setUnitCost('');
    }
  };

  const handleStepQty = (delta: number) => {
    const next = Math.max(0, parsedQty + delta);
    setQuantity(next > 0 ? String(next) : '');
    if (formError) setFormError(null);
  };

  const handleSubmit = () => {
    if (stockInMutation.isPending) return;
    setFormError(null);
    if (!selectedProductId) {
      setFormError('Pilih barang terlebih dahulu.');
      return;
    }
    const qty = Number.parseInt(quantity, 10);
    const cost = Number.parseInt(unitCost || '0', 10);
    if (Number.isNaN(qty) || qty < 1) {
      setFormError('Jumlah masuk minimal 1.');
      return;
    }
    if (Number.isNaN(cost) || cost < 0) {
      setFormError('Biaya perolehan per satuan harus angka bulat >= 0.');
      return;
    }
    stockInMutation.mutate();
  };

  const handleRecordAnother = () => {
    setRecordedMovement(null);
    setQuantity('');
    setNotes('');
    setFormError(null);
    if (!initialProductId) {
      setSelectedProductId('');
      setUnitCost('');
    }
  };

  return (
    <ScreenContainer>
      {/* Page Intro Header */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons
              name="move-to-inbox"
              size={13}
              color={colors.primary}
            />
            <Text style={styles.introPillPrimaryText}>Penerimaan Stok</Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>Gudang BengkelKu</Text>
          </View>
        </View>
        <Text style={styles.pageTitle}>Catat Barang Masuk</Text>
        <Text style={styles.pageSubtitle}>
          Tambahkan stok fisik yang datang dan catat biaya perolehan per satuan.
        </Text>
      </View>

      {formError ? (
        <View style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{formError}</Text>
          <TouchableOpacity onPress={() => setFormError(null)} hitSlop={8}>
            <MaterialIcons name="close" size={16} color={colors.danger} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* SECTION 1: PILIH BARANG / BARANG TERPILIH */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.primaryIndigo },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeaderBetween}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.iconBoxPrimary}>
                <MaterialIcons
                  name="inventory-2"
                  size={18}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.sectionTitle}>
                  {initialProductId ? 'Barang Dipilih' : '1. Pilih Barang'}
                </Text>
                <Text style={styles.sectionSub}>
                  {initialProductId
                    ? 'Suku cadang tujuan penambahan stok'
                    : 'Cari dan pilih barang aktif yang akan direstok'}
                </Text>
              </View>
            </View>
            {selectedProduct ? (
              <StockBadge status={selectedProduct.stockStatus} />
            ) : null}
          </View>

          {initialProductId && selectedProduct ? (
            <View style={styles.lockedProductBox}>
              <View style={styles.lockedProductTop}>
                <Text style={styles.skuCode}>{selectedProduct.code}</Text>
                <Text style={styles.categoryChip}>
                  {selectedProduct.category?.name ?? 'Tanpa Kategori'}
                </Text>
              </View>
              <Text style={styles.lockedProductName}>
                {selectedProduct.name}
              </Text>
              <View style={styles.lockedStockStrip}>
                <View style={styles.stockStatItem}>
                  <Text style={styles.stockStatLabel}>Stok Saat Ini</Text>
                  <Text style={styles.stockStatValue}>
                    {selectedProduct.stockQuantity} {selectedProduct.unit}
                  </Text>
                </View>
                <View style={styles.stockStatDivider} />
                <View style={styles.stockStatItem}>
                  <Text style={styles.stockStatLabel}>Batas Minimum</Text>
                  <Text style={styles.stockStatValue}>
                    {selectedProduct.minimumStock} {selectedProduct.unit}
                  </Text>
                </View>
              </View>
            </View>
          ) : (
            <>
              {/* Search & Filter Row */}
              <View style={styles.searchBox}>
                <MaterialIcons
                  name="search"
                  size={19}
                  color={colors.textMuted}
                />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Cari nama atau kode barang..."
                  placeholderTextColor={colors.textMuted}
                  value={productSearch}
                  onChangeText={setProductSearch}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {productSearch.length > 0 ? (
                  <TouchableOpacity
                    onPress={() => setProductSearch('')}
                    hitSlop={8}
                  >
                    <MaterialIcons
                      name="cancel"
                      size={18}
                      color={colors.textMuted}
                    />
                  </TouchableOpacity>
                ) : null}
              </View>

              <View style={styles.filterToggleRow}>
                <TouchableOpacity
                  style={[
                    styles.filterChip,
                    !onlyNeedRestock && styles.filterChipActive,
                  ]}
                  onPress={() => setOnlyNeedRestock(false)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      !onlyNeedRestock && styles.filterChipTextActive,
                    ]}
                  >
                    Semua ({activeProducts.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.filterChip,
                    onlyNeedRestock && styles.filterChipWarnActive,
                  ]}
                  onPress={() => setOnlyNeedRestock(true)}
                >
                  <MaterialIcons
                    name="warning"
                    size={13}
                    color={onlyNeedRestock ? colors.white : colors.warning}
                  />
                  <Text
                    style={[
                      styles.filterChipText,
                      onlyNeedRestock && styles.filterChipTextActive,
                    ]}
                  >
                    Perlu Restok ({lowOrOutCount})
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.pickerList}>
                {filteredProducts.slice(0, 8).map((p: Product) => {
                  const selected = p.id === selectedProductId;
                  return (
                    <TouchableOpacity
                      key={p.id}
                      activeOpacity={0.85}
                      onPress={() => handleSelectProduct(p)}
                      style={[
                        styles.pickerItem,
                        selected && styles.pickerItemSelected,
                      ]}
                    >
                      <View style={styles.flexOne}>
                        <View style={styles.pickerCodeRow}>
                          <Text style={styles.skuCode}>{p.code}</Text>
                          <StockBadge status={p.stockStatus} />
                        </View>
                        <Text style={styles.pickerName} numberOfLines={1}>
                          {p.name}
                        </Text>
                        <Text style={styles.pickerMeta}>
                          Stok: {p.stockQuantity} {p.unit} • Min.{' '}
                          {p.minimumStock} {p.unit}
                        </Text>
                      </View>
                      <MaterialIcons
                        name={
                          selected
                            ? 'check-circle'
                            : 'radio-button-unchecked'
                        }
                        size={22}
                        color={selected ? colors.primary : colors.border}
                      />
                    </TouchableOpacity>
                  );
                })}
                {filteredProducts.length === 0 ? (
                  <Text style={styles.emptyText}>
                    Tidak ada barang aktif yang cocok dengan pencarian.
                  </Text>
                ) : null}
              </View>
            </>
          )}
        </View>
      </View>

      {/* SECTION 2: DETAIL JUMLAH & BIAYA */}
      <View style={styles.sectionCard}>
        <View
          style={[styles.leftAccentBar, { backgroundColor: colors.primary }]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeaderLeft}>
            <View style={styles.iconBoxPrimary}>
              <MaterialIcons
                name="add-box"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>
                {initialProductId
                  ? 'Detail Barang Masuk'
                  : '2. Detail Barang Masuk'}
              </Text>
              <Text style={styles.sectionSub}>
                Isi jumlah unit datang, biaya satuan, dan catatan
              </Text>
            </View>
          </View>

          {/* Jumlah Masuk with Stepper + Quick Presets */}
          <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>
              Jumlah Masuk
              {selectedProduct ? ` (${selectedProduct.unit})` : ''}{' '}
              <Text style={styles.requiredMark}>*</Text>
            </Text>

            <View style={styles.stepperRow}>
              <TouchableOpacity
                style={[
                  styles.stepperBtn,
                  parsedQty <= 0 && styles.stepperBtnDisabled,
                ]}
                disabled={parsedQty <= 0}
                onPress={() => handleStepQty(-1)}
                accessibilityLabel="Kurangi jumlah"
              >
                <MaterialIcons name="remove" size={20} color={colors.text} />
              </TouchableOpacity>

              <TextInput
                style={styles.stepperInput}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={quantity}
                onChangeText={(t) => {
                  setQuantity(sanitizeDigits(t));
                  if (formError) setFormError(null);
                }}
              />

              <TouchableOpacity
                style={[styles.stepperBtn, styles.stepperBtnPlus]}
                onPress={() => handleStepQty(1)}
                accessibilityLabel="Tambah jumlah"
              >
                <MaterialIcons name="add" size={20} color={colors.white} />
              </TouchableOpacity>
            </View>

            <View style={styles.quickRow}>
              {QUICK_QTY_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset}
                  style={styles.quickPill}
                  onPress={() => handleStepQty(preset)}
                >
                  <Text style={styles.quickPillText}>+{preset}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* Biaya Perolehan per Satuan */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRowBetween}>
              <Text style={styles.fieldLabel}>
                Biaya Perolehan / Satuan{' '}
                <Text style={styles.requiredMark}>*</Text>
              </Text>
              {parsedCost > 0 ? (
                <Text style={styles.formattedPreview}>
                  {formatRupiah(parsedCost)}
                </Text>
              ) : null}
            </View>

            <View style={styles.currencyBox}>
              <View style={styles.currencyPrefix}>
                <Text style={styles.currencyPrefixText}>Rp</Text>
              </View>
              <TextInput
                style={styles.currencyInput}
                placeholder="Contoh: 35000"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={unitCost}
                onChangeText={(t) => {
                  setUnitCost(sanitizeDigits(t));
                  if (formError) setFormError(null);
                }}
              />
            </View>
            <Text style={styles.helperText}>
              Isi 0 jika belum ada biaya pembelian atau stok penyesuaian masuk.
            </Text>
          </View>

          {/* Catatan Opsional */}
          <View style={styles.fieldGroup}>
            <View style={styles.labelRowBetween}>
              <Text style={styles.fieldLabel}>Catatan</Text>
              <Text style={styles.optionalPill}>Opsional</Text>
            </View>

            <TextInput
              style={styles.notesInput}
              placeholder="Contoh: Restock dari distributor utama"
              placeholderTextColor={colors.textMuted}
              value={notes}
              onChangeText={setNotes}
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />

            <View style={styles.quickRow}>
              {QUICK_NOTE_PRESETS.map((preset) => {
                const active = notes === preset;
                return (
                  <TouchableOpacity
                    key={preset}
                    style={[
                      styles.noteChip,
                      active && styles.noteChipActive,
                    ]}
                    onPress={() => setNotes(preset)}
                  >
                    <Text
                      style={[
                        styles.noteChipText,
                        active && styles.noteChipTextActive,
                      ]}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        </View>
      </View>

      {/* LIVE PROJECTION HERO CARD */}
      {selectedProduct ? (
        <View style={styles.heroSummaryCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <MaterialIcons
                name="trending-up"
                size={14}
                color={colors.white}
              />
              <Text style={styles.heroBadgeText}>Proyeksi Stok</Text>
            </View>
            <StockBadge status={projectedStatus} />
          </View>

          <Text style={styles.heroProductName} numberOfLines={1}>
            {selectedProduct.name}
          </Text>

          <View style={styles.projectionRow}>
            <View style={styles.projectionCol}>
              <Text style={styles.projectionLabel}>Saat Ini</Text>
              <Text style={styles.projectionNum}>
                {selectedProduct.stockQuantity}
              </Text>
            </View>

            <MaterialIcons
              name="arrow-forward"
              size={20}
              color="rgba(255,255,255,0.75)"
            />

            <View style={styles.projectionCol}>
              <Text style={styles.projectionLabel}>Masuk</Text>
              <Text style={styles.projectionAdd}>+{parsedQty}</Text>
            </View>

            <MaterialIcons
              name="arrow-forward"
              size={20}
              color="rgba(255,255,255,0.75)"
            />

            <View style={styles.projectionCol}>
              <Text style={styles.projectionLabel}>Menjadi</Text>
              <Text style={styles.projectionTotal}>
                {projectedStock}{' '}
                <Text style={styles.projectionUnit}>
                  {selectedProduct.unit}
                </Text>
              </Text>
            </View>
          </View>

          <View style={styles.heroCostRow}>
            <Text style={styles.heroCostLabel}>Estimasi Total Biaya</Text>
            <Text style={styles.heroCostValue}>
              {formatRupiah(estimatedTotalCost)}
            </Text>
          </View>
        </View>
      ) : null}

      {/* ACTION BUTTONS */}
      <View style={styles.actionsWrap}>
        <AppButton
          title="Simpan Barang Masuk"
          loading={stockInMutation.isPending}
          onPress={handleSubmit}
        />
        <AppButton
          title="Kembali"
          variant="outline"
          disabled={stockInMutation.isPending}
          onPress={() => navigation.goBack()}
        />
      </View>

      {/* MODAL SUKSES BARANG MASUK */}
      <Modal
        visible={recordedMovement !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setRecordedMovement(null);
          navigation.goBack();
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconSuccess}>
              <MaterialIcons
                name="check-circle"
                size={32}
                color={colors.success}
              />
            </View>
            <Text style={styles.modalTitle}>Barang Masuk Tercatat</Text>
            <Text style={styles.modalSubtitle}>
              Stok gudang sudah diperbarui otomatis dan tercatat di riwayat
              mutasi stok.
            </Text>

            {recordedMovement ? (
              <View style={styles.modalSummaryBox}>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>Barang</Text>
                  <Text style={styles.modalSummaryValue} numberOfLines={1}>
                    {recordedMovement.product?.name ?? '-'}
                  </Text>
                </View>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>Jumlah Masuk</Text>
                  <Text
                    style={[
                      styles.modalSummaryValue,
                      { color: colors.success },
                    ]}
                  >
                    +{recordedMovement.quantityChange}{' '}
                    {recordedMovement.product?.unit ?? 'unit'}
                  </Text>
                </View>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>Stok Terbaru</Text>
                  <Text style={styles.modalSummaryValue}>
                    {recordedMovement.stockAfter}{' '}
                    {recordedMovement.product?.unit ?? 'unit'}
                  </Text>
                </View>
                {recordedMovement.unitCost !== null ? (
                  <View style={styles.modalSummaryRow}>
                    <Text style={styles.modalSummaryLabel}>Total Biaya</Text>
                    <Text
                      style={[
                        styles.modalSummaryValue,
                        { color: colors.primaryHero },
                      ]}
                    >
                      {formatRupiah(
                        recordedMovement.quantityChange *
                          recordedMovement.unitCost,
                      )}
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Catat Lagi"
                  variant="outline"
                  onPress={handleRecordAnother}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title="Selesai"
                  onPress={() => {
                    setRecordedMovement(null);
                    navigation.goBack();
                  }}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  pageIntro: {
    gap: 6,
  },
  introBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  introPillPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  introPillPrimaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  introPillMuted: {
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  introPillMutedText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.3,
  },
  pageSubtitle: {
    ...typography.caption,
    lineHeight: 18,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  sectionCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  leftAccentBar: {
    width: 4,
  },
  sectionBody: {
    flex: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  sectionHeaderBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  iconBoxPrimary: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  sectionSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  lockedProductBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  lockedProductTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  skuCode: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryIndigo,
    letterSpacing: 0.3,
  },
  categoryChip: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  lockedProductName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.text,
  },
  lockedStockStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.md,
  },
  stockStatItem: {
    flex: 1,
    alignItems: 'center',
  },
  stockStatDivider: {
    width: 1,
    height: 28,
    backgroundColor: colors.borderSubtle,
  },
  stockStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  stockStatValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: spacing.xs,
  },
  filterToggleRow: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipWarnActive: {
    backgroundColor: colors.warning,
    borderColor: colors.warning,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.white,
  },
  pickerList: {
    gap: spacing.xs,
  },
  pickerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.background,
    gap: spacing.sm,
  },
  pickerItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceMuted,
  },
  pickerCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 2,
  },
  flexOne: {
    flex: 1,
  },
  pickerName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  pickerMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  emptyText: {
    ...typography.caption,
    textAlign: 'center',
    paddingVertical: spacing.sm,
  },
  fieldGroup: {
    gap: 6,
  },
  labelRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  requiredMark: {
    color: colors.danger,
  },
  optionalPill: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  formattedPreview: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepperBtn: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnPlus: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  stepperBtnDisabled: {
    opacity: 0.45,
  },
  stepperInput: {
    flex: 1,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  quickPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.primaryLight,
  },
  quickPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  currencyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    overflow: 'hidden',
    minHeight: 46,
  },
  currencyPrefix: {
    paddingHorizontal: 14,
    height: 46,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
  },
  currencyPrefixText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  currencyInput: {
    flex: 1,
    paddingHorizontal: spacing.md,
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  helperText: {
    fontSize: 11,
    color: colors.textMuted,
  },
  notesInput: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
    minHeight: 68,
  },
  noteChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  noteChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  noteChipText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  noteChipTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  heroSummaryCard: {
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  heroProductName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.white,
  },
  projectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  projectionCol: {
    alignItems: 'center',
    flex: 1,
  },
  projectionLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.75)',
  },
  projectionNum: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.white,
    marginTop: 2,
  },
  projectionAdd: {
    fontSize: 18,
    fontWeight: '800',
    color: '#6ee7b7',
    marginTop: 2,
  },
  projectionTotal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.white,
    marginTop: 2,
  },
  projectionUnit: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
  },
  heroCostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroCostLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.82)',
  },
  heroCostValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.white,
  },
  actionsWrap: {
    gap: spacing.sm,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 20, 38, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  modalIconSuccess: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  modalSubtitle: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  modalSummaryBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 8,
    marginBottom: spacing.md,
  },
  modalSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  modalSummaryLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modalSummaryValue: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
    textAlign: 'right',
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
