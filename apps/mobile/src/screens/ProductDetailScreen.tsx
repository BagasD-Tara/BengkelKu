import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MovementType, StockMovement } from '@bengkelku/shared';
import { productsApi } from '../api/products.api';
import { stockApi } from '../api/stock.api';
import {
  AppButton,
  Badge,
  ErrorView,
  LoadingView,
  ScreenContainer,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type DetailRoute = RouteProp<RootStackParamList, 'ProductDetail'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;
type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const MOVEMENT_META: Record<
  MovementType,
  { label: string; bg: string; fg: string; icon: MaterialIconName }
> = {
  [MovementType.MASUK]: {
    label: 'MASUK',
    bg: colors.successLight,
    fg: colors.success,
    icon: 'move-to-inbox',
  },
  [MovementType.JUAL]: {
    label: 'JUAL',
    bg: colors.primaryLight,
    fg: colors.primaryDark,
    icon: 'point-of-sale',
  },
  [MovementType.BATAL]: {
    label: 'BATAL',
    bg: colors.warningLight,
    fg: colors.warning,
    icon: 'undo',
  },
  [MovementType.PENYESUAIAN]: {
    label: 'PENYESUAIAN',
    bg: colors.surfaceMuted,
    fg: colors.textSecondary,
    icon: 'tune',
  },
};

const MOVEMENT_FILTERS: Array<{
  label: string;
  value: MovementType | 'ALL';
}> = [
  { label: 'Semua', value: 'ALL' },
  { label: 'Masuk', value: MovementType.MASUK },
  { label: 'Jual', value: MovementType.JUAL },
  { label: 'Batal', value: MovementType.BATAL },
];

export function ProductDetailScreen() {
  const route = useRoute<DetailRoute>();
  const navigation = useNavigation<NavProp>();
  const queryClient = useQueryClient();
  const { user, isOwner } = useAuth();
  const { productId } = route.params;

  const [movementFilter, setMovementFilter] = useState<MovementType | 'ALL'>(
    'ALL',
  );
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const productQuery = useQuery({
    queryKey: ['product', productId, user?.role],
    queryFn: () => productsApi.getById(productId, user?.role),
  });

  const movementsQuery = useQuery({
    queryKey: ['stock-movements', { productId }],
    queryFn: () => stockApi.listMovements({ productId, limit: 30 }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      productsApi.update(productId, { isActive: nextActive }, user?.role),
    onSuccess: () => {
      setShowToggleModal(false);
      setActionError(null);
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({
        queryKey: ['products-active-picker'],
      });
      void queryClient.invalidateQueries({ queryKey: ['product', productId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      setShowToggleModal(false);
      setActionError(
        getFriendlyErrorMessage(err, 'Gagal mengubah status barang.'),
      );
    },
  });

  const movements = movementsQuery.data?.data ?? [];

  const filteredMovements = useMemo(() => {
    if (movementFilter === 'ALL') return movements;
    return movements.filter((m) => m.movementType === movementFilter);
  }, [movementFilter, movements]);

  if (productQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat detail barang..." />
      </ScreenContainer>
    );
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(
            productQuery.error,
            'Gagal memuat detail barang',
          )}
          onRetry={() => void productQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const product = productQuery.data;
  const isOut = product.stockStatus === 'HABIS';
  const isLow = product.stockStatus === 'MENIPIS';

  const stockRatio =
    product.minimumStock > 0
      ? Math.min(
          100,
          Math.round((product.stockQuantity / product.minimumStock) * 100),
        )
      : product.stockQuantity > 0
        ? 100
        : 0;

  const deficit = Math.max(0, product.minimumStock - product.stockQuantity);

  const stockAccentColor = isOut
    ? colors.danger
    : isLow
      ? colors.warning
      : colors.success;

  const stockBgTint = isOut
    ? 'rgba(255, 218, 214, 0.45)'
    : isLow
      ? 'rgba(255, 247, 237, 0.9)'
      : 'rgba(236, 253, 245, 0.75)';

  const grossMargin =
    isOwner && product.purchasePrice !== undefined
      ? product.sellingPrice - product.purchasePrice
      : null;

  const marginPercent =
    grossMargin !== null && product.sellingPrice > 0
      ? Math.round((grossMargin / product.sellingPrice) * 100)
      : null;

  const nextActiveState = !product.isActive;

  return (
    <ScreenContainer>
      {/* HERO PRODUCT CARD */}
      <View
        style={[
          styles.heroCard,
          product.isActive ? styles.heroCardActive : styles.heroCardInactive,
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroSkuPill}>
            <MaterialIcons name="qr-code" size={13} color={colors.white} />
            <Text style={styles.heroSkuText}>{product.code}</Text>
          </View>
          <View style={styles.heroBadgeRow}>
            <StockBadge status={product.stockStatus} />
            {!product.isActive ? (
              <Badge
                label="Nonaktif"
                bgColor={colors.dangerLight}
                textColor={colors.danger}
              />
            ) : null}
          </View>
        </View>

        <Text style={styles.heroName}>{product.name}</Text>

        <View style={styles.heroMetaRow}>
          <MaterialIcons
            name="category"
            size={14}
            color="rgba(255,255,255,0.78)"
          />
          <Text style={styles.heroMetaText}>
            {product.category?.name ?? 'Tanpa Kategori'}
            {product.brand ? ` • ${product.brand}` : ''}
          </Text>
        </View>

        <View style={styles.heroPriceBar}>
          <View style={styles.flexOne}>
            <Text style={styles.heroPriceLabel}>Harga Jual</Text>
            <Text style={styles.heroPriceValue}>
              {formatRupiah(product.sellingPrice)}
              <Text style={styles.heroPriceUnit}> / {product.unit}</Text>
            </Text>
          </View>

          {isOwner && product.purchasePrice !== undefined ? (
            <View style={styles.heroOwnerBox}>
              <Text style={styles.heroPriceLabel}>Harga Beli (Owner)</Text>
              <Text style={styles.heroCostValue}>
                {formatRupiah(product.purchasePrice)}
              </Text>
            </View>
          ) : (
            <View style={styles.heroUnitPill}>
              <Text style={styles.heroUnitPillText}>
                Satuan: {product.unit}
              </Text>
            </View>
          )}
        </View>
      </View>

      {actionError ? (
        <View style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{actionError}</Text>
          <TouchableOpacity onPress={() => setActionError(null)} hitSlop={8}>
            <MaterialIcons name="close" size={16} color={colors.danger} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* SECTION 1: STATUS & KUOTA STOK + AKSI CEPAT */}
      <View style={styles.sectionCard}>
        <View
          style={[styles.leftAccentBar, { backgroundColor: stockAccentColor }]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View
              style={[
                styles.iconBox,
                {
                  backgroundColor: isOut
                    ? colors.dangerLight
                    : isLow
                      ? colors.warningLight
                      : colors.successLight,
                },
              ]}
            >
              <MaterialIcons
                name={
                  isOut
                    ? 'remove-shopping-cart'
                    : isLow
                      ? 'warning'
                      : 'inventory-2'
                }
                size={18}
                color={stockAccentColor}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Status Stok Fisik</Text>
              <Text style={styles.sectionSub}>
                Pantau ketersediaan stok terhadap batas minimum
              </Text>
            </View>
          </View>

          <View style={styles.stockNumbersRow}>
            <View style={styles.stockNumBox}>
              <Text style={styles.stockNumLabel}>Stok Saat Ini</Text>
              <Text style={[styles.stockNumValue, { color: stockAccentColor }]}>
                {product.stockQuantity}{' '}
                <Text style={styles.stockNumUnit}>{product.unit}</Text>
              </Text>
            </View>
            <View style={styles.stockNumDivider} />
            <View style={styles.stockNumBox}>
              <Text style={styles.stockNumLabel}>Batas Minimum</Text>
              <Text style={styles.stockNumValue}>
                {product.minimumStock}{' '}
                <Text style={styles.stockNumUnit}>{product.unit}</Text>
              </Text>
            </View>
          </View>

          <View style={[styles.meterBox, { backgroundColor: stockBgTint }]}>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${stockRatio}%`, backgroundColor: stockAccentColor },
                ]}
              />
            </View>
            <View style={styles.meterHintRow}>
              <MaterialIcons
                name={
                  isOut
                    ? 'error-outline'
                    : isLow
                      ? 'info-outline'
                      : 'check-circle-outline'
                }
                size={15}
                color={stockAccentColor}
              />
              <Text style={[styles.meterHintText, { color: stockAccentColor }]}>
                {isOut
                  ? 'Stok habis — segera catat barang masuk.'
                  : isLow
                    ? deficit > 0
                      ? `Kurang ${deficit} ${product.unit} dari batas minimum.`
                      : 'Stok berada tepat di batas minimum.'
                    : 'Stok tersedia dalam kondisi aman untuk penjualan.'}
              </Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.actionGroup}>
            {product.isActive ? (
              <AppButton
                title="Catat Barang Masuk"
                variant="primary"
                onPress={() =>
                  navigation.navigate('StockIn', { productId: product.id })
                }
              />
            ) : null}

            {isOwner ? (
              <View style={styles.ownerActionRow}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Edit Barang"
                    variant="secondary"
                    onPress={() =>
                      navigation.navigate('ProductForm', {
                        productId: product.id,
                      })
                    }
                  />
                </View>
                <View style={styles.flexOne}>
                  <AppButton
                    title={product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                    variant={product.isActive ? 'danger' : 'outline'}
                    loading={toggleActiveMutation.isPending}
                    onPress={() => setShowToggleModal(true)}
                  />
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* SECTION 2: INFORMASI BARANG */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.primaryIndigo },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View style={styles.iconBoxPrimary}>
              <MaterialIcons
                name="info-outline"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Informasi Barang</Text>
              <Text style={styles.sectionSub}>
                Detail katalog dan status operasional barang
              </Text>
            </View>
          </View>

          <View style={styles.infoList}>
            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <MaterialIcons
                  name="qr-code-2"
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoLabel}>Kode SKU</Text>
                <Text style={styles.infoValue}>{product.code}</Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <MaterialIcons
                  name="category"
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoLabel}>Kategori</Text>
                <Text style={styles.infoValue}>
                  {product.category?.name ?? 'Tanpa Kategori'}
                </Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <MaterialIcons
                  name="sell"
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoLabel}>Merek</Text>
                <Text style={styles.infoValue}>{product.brand || '-'}</Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <View style={styles.infoIcon}>
                <MaterialIcons
                  name="toggle-on"
                  size={17}
                  color={product.isActive ? colors.success : colors.danger}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoLabel}>Status Katalog</Text>
                <Text
                  style={[
                    styles.infoValue,
                    {
                      color: product.isActive ? colors.success : colors.danger,
                    },
                  ]}
                >
                  {product.isActive
                    ? 'Aktif (Tersedia di Kasir)'
                    : 'Nonaktif (Tidak Tampil di Kasir)'}
                </Text>
              </View>
            </View>

            {grossMargin !== null ? (
              <View style={[styles.infoRow, styles.infoRowLast]}>
                <View style={styles.infoIcon}>
                  <MaterialIcons
                    name="trending-up"
                    size={17}
                    color={grossMargin >= 0 ? colors.success : colors.danger}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.infoLabel}>
                    Estimasi Margin Kotor (Owner)
                  </Text>
                  <Text
                    style={[
                      styles.infoValue,
                      {
                        color:
                          grossMargin >= 0 ? colors.success : colors.danger,
                      },
                    ]}
                  >
                    {formatRupiah(grossMargin)}
                    {marginPercent !== null ? ` (${marginPercent}%)` : ''}
                  </Text>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </View>

      {/* SECTION 3: RIWAYAT PERGERAKAN STOK */}
      <View style={styles.sectionCard}>
        <View
          style={[styles.leftAccentBar, { backgroundColor: colors.primary }]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeaderBetween}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.iconBoxPrimary}>
                <MaterialIcons
                  name="history"
                  size={18}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.sectionTitle}>Riwayat Pergerakan Stok</Text>
                <Text style={styles.sectionSub}>
                  Catatan masuk, jual, dan pembatalan
                </Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.refreshBtn}
              onPress={() => void movementsQuery.refetch()}
              accessibilityLabel="Muat ulang riwayat stok"
            >
              <MaterialIcons
                name="refresh"
                size={17}
                color={colors.primaryIndigo}
              />
            </TouchableOpacity>
          </View>

          {/* Movement Type Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterChipRow}
          >
            {MOVEMENT_FILTERS.map((f) => {
              const active = movementFilter === f.value;
              return (
                <TouchableOpacity
                  key={f.value}
                  style={[
                    styles.filterChip,
                    active && styles.filterChipActive,
                  ]}
                  onPress={() => setMovementFilter(f.value)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      active && styles.filterChipTextActive,
                    ]}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {movementsQuery.isLoading ? (
            <Text style={styles.mutedText}>Memuat riwayat stok...</Text>
          ) : movementsQuery.isError ? (
            <View style={styles.inlineErrorWrap}>
              <Text style={[styles.mutedText, { color: colors.danger }]}>
                Gagal memuat riwayat stok.
              </Text>
              <TouchableOpacity onPress={() => void movementsQuery.refetch()}>
                <Text style={styles.retryLink}>Coba lagi</Text>
              </TouchableOpacity>
            </View>
          ) : filteredMovements.length === 0 ? (
            <View style={styles.emptyMovements}>
              <MaterialIcons
                name="history"
                size={28}
                color={colors.textMuted}
              />
              <Text style={styles.emptyMovementsText}>
                {movementFilter === 'ALL'
                  ? 'Belum ada pergerakan stok untuk barang ini.'
                  : 'Belum ada riwayat dengan jenis mutasi ini.'}
              </Text>
            </View>
          ) : (
            <View style={styles.movementsList}>
              {filteredMovements.map((mov: StockMovement, idx: number) => {
                const meta = MOVEMENT_META[mov.movementType];
                const isPositive = mov.quantityChange >= 0;
                const sign = mov.quantityChange > 0 ? '+' : '';
                return (
                  <View
                    key={mov.id}
                    style={[
                      styles.movementRow,
                      idx === 0 && styles.movementRowFirst,
                    ]}
                  >
                    <View
                      style={[
                        styles.movementIconBox,
                        { backgroundColor: meta.bg },
                      ]}
                    >
                      <MaterialIcons
                        name={meta.icon}
                        size={17}
                        color={meta.fg}
                      />
                    </View>

                    <View style={styles.flexOne}>
                      <View style={styles.movementTopLine}>
                        <Badge
                          label={meta.label}
                          bgColor={meta.bg}
                          textColor={meta.fg}
                        />
                        <Text
                          style={[
                            styles.qtyChange,
                            {
                              color: isPositive
                                ? colors.success
                                : colors.danger,
                            },
                          ]}
                        >
                          {sign}
                          {mov.quantityChange} {product.unit}
                        </Text>
                      </View>

                      <View style={styles.movementSubLine}>
                        <Text style={styles.movementMeta}>
                          {mov.user?.name ?? 'Pengguna'} •{' '}
                          {formatDateTimeWib(mov.createdAt)}
                        </Text>
                        <Text style={styles.stockAfterText}>
                          Stok: {mov.stockAfter}
                        </Text>
                      </View>

                      {isOwner &&
                      mov.movementType === MovementType.MASUK &&
                      mov.unitCost !== null ? (
                        <Text style={styles.unitCostMeta}>
                          Biaya satuan: {formatRupiah(mov.unitCost)}
                        </Text>
                      ) : null}

                      {mov.notes ? (
                        <View style={styles.notesPillBox}>
                          <Text style={styles.movementNotes}>{mov.notes}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* MODAL KONFIRMASI NONAKTIFKAN / AKTIFKAN (OWNER) */}
      <Modal
        visible={showToggleModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!toggleActiveMutation.isPending) setShowToggleModal(false);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View
              style={[
                styles.modalIconBox,
                nextActiveState
                  ? styles.modalIconSuccess
                  : styles.modalIconDanger,
              ]}
            >
              <MaterialIcons
                name={nextActiveState ? 'check-circle' : 'block'}
                size={28}
                color={nextActiveState ? colors.success : colors.danger}
              />
            </View>

            <Text style={styles.modalTitle}>
              {nextActiveState ? 'Aktifkan Barang?' : 'Nonaktifkan Barang?'}
            </Text>
            <Text style={styles.modalSubtitle}>
              {nextActiveState
                ? `Barang "${product.name}" akan kembali muncul di kasir dan bisa dijual.`
                : `Barang "${product.name}" akan disembunyikan dari kasir. Riwayat transaksi & stok lama tetap tersimpan.`}
            </Text>

            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Batal"
                  variant="outline"
                  disabled={toggleActiveMutation.isPending}
                  onPress={() => setShowToggleModal(false)}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title={nextActiveState ? 'Ya, Aktifkan' : 'Ya, Nonaktifkan'}
                  variant={nextActiveState ? 'primary' : 'danger'}
                  loading={toggleActiveMutation.isPending}
                  onPress={() => toggleActiveMutation.mutate(nextActiveState)}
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
  heroCard: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
  heroCardActive: {
    backgroundColor: colors.primaryHero,
  },
  heroCardInactive: {
    backgroundColor: colors.primaryContainer,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroSkuPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroSkuText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: 0.3,
  },
  heroBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroName: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.2,
    marginTop: 2,
  },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  heroMetaText: {
    fontSize: 12,
    fontWeight: '500',
    color: 'rgba(255,255,255,0.82)',
  },
  heroPriceBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroPriceLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.75)',
  },
  heroPriceValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
    marginTop: 2,
  },
  heroPriceUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  heroOwnerBox: {
    alignItems: 'flex-end',
  },
  heroCostValue: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
    marginTop: 2,
  },
  heroUnitPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  heroUnitPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  iconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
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
  flexOne: {
    flex: 1,
  },
  stockNumbersRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  stockNumBox: {
    flex: 1,
    alignItems: 'center',
  },
  stockNumDivider: {
    width: 1,
    height: 32,
    backgroundColor: colors.border,
  },
  stockNumLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  stockNumValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
    marginTop: 2,
  },
  stockNumUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  meterBox: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  progressTrack: {
    height: 7,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  meterHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  meterHintText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  actionGroup: {
    gap: spacing.sm,
  },
  ownerActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  infoList: {
    gap: 0,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  infoRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  infoIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginTop: 1,
  },
  refreshBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipRow: {
    gap: spacing.xs,
  },
  filterChip: {
    paddingHorizontal: 12,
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
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.white,
  },
  mutedText: {
    ...typography.caption,
  },
  inlineErrorWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  retryLink: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  emptyMovements: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
    gap: spacing.xs,
  },
  emptyMovementsText: {
    ...typography.caption,
    textAlign: 'center',
  },
  movementsList: {
    gap: 0,
  },
  movementRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  movementRowFirst: {
    borderTopWidth: 0,
    paddingTop: spacing.xs,
  },
  movementIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  movementTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  qtyChange: {
    fontSize: 14,
    fontWeight: '800',
  },
  movementSubLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 5,
  },
  movementMeta: {
    flex: 1,
    fontSize: 11,
    color: colors.textSecondary,
  },
  stockAfterText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
  },
  unitCostMeta: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primaryIndigo,
    marginTop: 3,
  },
  notesPillBox: {
    marginTop: 6,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  movementNotes: {
    fontSize: 12,
    color: colors.textSecondary,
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
  modalIconBox: {
    width: 54,
    height: 54,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  modalIconSuccess: {
    backgroundColor: colors.successLight,
  },
  modalIconDanger: {
    backgroundColor: colors.dangerLight,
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
    marginTop: 6,
    marginBottom: spacing.lg,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
