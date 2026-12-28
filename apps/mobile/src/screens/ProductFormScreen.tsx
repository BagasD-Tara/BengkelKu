import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { categoriesApi } from '../api/categories.api';
import { productsApi } from '../api/products.api';
import {
  AppButton,
  ErrorView,
  LoadingView,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatRupiah } from '../utils/format';

type FormRoute = RouteProp<RootStackParamList, 'ProductForm'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

const UNIT_PRESETS = ['pcs', 'botol', 'set', 'liter', 'kotak'];

export function ProductFormScreen() {
  const route = useRoute<FormRoute>();
  const navigation = useNavigation<NavProp>();
  const queryClient = useQueryClient();
  const { user, isOwner } = useAuth();
  const productId = route.params?.productId;
  const isEdit = Boolean(productId);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [brand, setBrand] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [minimumStock, setMinimumStock] = useState('5');
  const [initialStock, setInitialStock] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.getAll(),
  });

  const productQuery = useQuery({
    queryKey: ['product', productId, user?.role],
    queryFn: () => productsApi.getById(productId!, user?.role),
    enabled: isEdit,
  });

  useEffect(() => {
    if (productQuery.data) {
      const p = productQuery.data;
      setCode(p.code);
      setName(p.name);
      setCategoryId(p.categoryId);
      setBrand(p.brand ?? '');
      setPurchasePrice(
        p.purchasePrice !== undefined ? String(p.purchasePrice) : '0',
      );
      setSellingPrice(String(p.sellingPrice));
      setUnit(p.unit);
      setMinimumStock(String(p.minimumStock));
      setIsActive(p.isActive);
    }
  }, [productQuery.data]);

  useEffect(() => {
    if (!isEdit && !categoryId && categoriesQuery.data?.[0]) {
      setCategoryId(categoriesQuery.data[0].id);
    }
  }, [isEdit, categoryId, categoriesQuery.data]);

  const marginTelemetry = useMemo(() => {
    const buy = Number.parseInt(purchasePrice || '0', 10) || 0;
    const sell = Number.parseInt(sellingPrice || '0', 10) || 0;
    const profit = sell - buy;
    const pct = sell > 0 ? ((profit / sell) * 100).toFixed(1) : '0';
    return { profit, pct, isLoss: sell > 0 && profit < 0 };
  }, [purchasePrice, sellingPrice]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsedPurchase = Number.parseInt(purchasePrice, 10);
      const parsedSelling = Number.parseInt(sellingPrice, 10);
      const parsedMin = Number.parseInt(minimumStock || '0', 10);
      const parsedInitial = Number.parseInt(initialStock || '0', 10);

      if (isEdit && productId) {
        return productsApi.update(
          productId,
          {
            code: code.trim(),
            name: name.trim(),
            categoryId,
            brand: brand.trim() || undefined,
            purchasePrice: parsedPurchase,
            sellingPrice: parsedSelling,
            unit: unit.trim(),
            minimumStock: parsedMin,
            isActive,
          },
          user?.role,
        );
      }

      return productsApi.create(
        {
          code: code.trim(),
          name: name.trim(),
          categoryId,
          brand: brand.trim() || undefined,
          purchasePrice: parsedPurchase,
          sellingPrice: parsedSelling,
          unit: unit.trim(),
          minimumStock: parsedMin,
          initialStock: parsedInitial > 0 ? parsedInitial : undefined,
        },
        user,
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      if (productId) {
        void queryClient.invalidateQueries({
          queryKey: ['product', productId],
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      Alert.alert(
        'Berhasil',
        isEdit
          ? 'Data barang berhasil diperbarui.'
          : 'Barang baru berhasil disimpan.',
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
    },
    onError: (err) => {
      setFormError(
        getFriendlyErrorMessage(err, 'Gagal menyimpan data barang.'),
      );
    },
  });

  if (!isOwner) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          title="Akses Ditolak"
          message="Hanya Owner yang dapat menambah atau mengubah barang."
        />
      </ScreenContainer>
    );
  }

  if (categoriesQuery.isLoading || (isEdit && productQuery.isLoading)) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat form barang..." />
      </ScreenContainer>
    );
  }

  if (categoriesQuery.isError || (isEdit && productQuery.isError)) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message="Gagal memuat data pendukung."
          onRetry={() => {
            void categoriesQuery.refetch();
            if (isEdit) void productQuery.refetch();
          }}
        />
      </ScreenContainer>
    );
  }

  const categories = categoriesQuery.data ?? [];

  const handleGenerateSku = () => {
    const selectedCat = categories.find((c) => c.id === categoryId);
    const rawPrefix = (selectedCat?.name ?? 'BRG')
      .replace(/[^A-Za-z]/g, '')
      .slice(0, 3)
      .toUpperCase();
    const prefix = rawPrefix.length >= 2 ? rawPrefix : 'BRG';
    const rand = Math.floor(100 + Math.random() * 900);
    setCode(`BK-${prefix}-${rand}`);
  };

  const adjustCounter = (
    current: string,
    setter: (val: string) => void,
    delta: number,
  ) => {
    const parsed = Number.parseInt(current || '0', 10) || 0;
    setter(String(Math.max(0, parsed + delta)));
  };

  const handleSubmit = () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama barang wajib diisi.');
      return;
    }
    if (!code.trim()) {
      setFormError('SKU / Kode barang wajib diisi.');
      return;
    }
    if (!categoryId) {
      setFormError('Pilih kategori barang terlebih dahulu.');
      return;
    }
    if (!unit.trim()) {
      setFormError('Satuan wajib diisi (mis. pcs, botol, set).');
      return;
    }

    const pPrice = Number.parseInt(purchasePrice, 10);
    const sPrice = Number.parseInt(sellingPrice, 10);
    const mStock = Number.parseInt(minimumStock || '0', 10);
    const iStock = Number.parseInt(initialStock || '0', 10);

    if (Number.isNaN(pPrice) || pPrice < 0) {
      setFormError('Harga beli (modal) harus angka bulat >= 0.');
      return;
    }
    if (Number.isNaN(sPrice) || sPrice < 0) {
      setFormError('Harga jual harus angka bulat >= 0.');
      return;
    }
    if (Number.isNaN(mStock) || mStock < 0) {
      setFormError('Batas minimum stok harus angka bulat >= 0.');
      return;
    }
    if (!isEdit && (Number.isNaN(iStock) || iStock < 0)) {
      setFormError('Stok awal harus angka bulat >= 0.');
      return;
    }

    saveMutation.mutate();
  };

  const handleCancelPress = () => {
    const hasInput = Boolean(name.trim() || sellingPrice.trim() || code.trim());
    if (hasInput && !isEdit) {
      setShowCancelModal(true);
    } else {
      navigation.goBack();
    }
  };

  return (
    <ScreenContainer>
      {/* Intro Header */}
      <View style={styles.introRow}>
        <View style={styles.flexOne}>
          <View style={styles.titleBadgeRow}>
            <Text style={styles.pageTitle}>
              {isEdit ? 'Sunting Barang' : 'Tambah Barang'}
            </Text>
            <View style={styles.modePill}>
              <Text style={styles.modePillText}>
                {isEdit ? 'Edit' : 'Baru'}
              </Text>
            </View>
          </View>
          <Text style={styles.pageSubtitle}>
            Lengkapi data operasional inventaris bengkel
          </Text>
        </View>
      </View>

      {formError ? (
        <View style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{formError}</Text>
        </View>
      ) : null}

      {/* SECTION 1: INFORMASI BARANG */}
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
                name="inventory-2"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Informasi Barang</Text>
              <Text style={styles.sectionSub}>
                Identitas dasar suku cadang & pelumas
              </Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Nama Barang <Text style={styles.req}>*</Text>
            </Text>
            <TextInput
              style={styles.filledInput}
              placeholder="Contoh: Oli Mesin Yamalube 10W-40 0.8L"
              placeholderTextColor={colors.textMuted}
              value={name}
              onChangeText={setName}
            />
          </View>

          <View style={styles.fieldGroup}>
            <View style={styles.labelBetween}>
              <Text style={styles.label}>
                SKU / Kode Barang <Text style={styles.req}>*</Text>
              </Text>
              {!isEdit ? (
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.autoSkuBtn}
                  onPress={handleGenerateSku}
                >
                  <MaterialIcons
                    name="auto-fix-high"
                    size={14}
                    color={colors.primaryHero}
                  />
                  <Text style={styles.autoSkuText}>Generate Otomatis</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <TextInput
              style={[styles.filledInput, styles.skuInput]}
              placeholder="Contoh: BK-OLI-001"
              placeholderTextColor={colors.textMuted}
              value={code}
              onChangeText={setCode}
              autoCapitalize="characters"
              maxLength={50}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Kategori Barang <Text style={styles.req}>*</Text>
            </Text>
            <View style={styles.chipGroup}>
              {categories.map((cat) => {
                const selected = categoryId === cat.id;
                return (
                  <TouchableOpacity
                    key={cat.id}
                    onPress={() => setCategoryId(cat.id)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Merek (Opsional)</Text>
            <TextInput
              style={styles.filledInput}
              placeholder="Contoh: Yamalube, Honda Genuine, NGK"
              placeholderTextColor={colors.textMuted}
              value={brand}
              onChangeText={setBrand}
            />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Satuan Barang <Text style={styles.req}>*</Text>
            </Text>
            <View style={styles.chipGroup}>
              {UNIT_PRESETS.map((preset) => {
                const selected = unit.toLowerCase() === preset;
                return (
                  <TouchableOpacity
                    key={preset}
                    onPress={() => setUnit(preset)}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        selected && styles.chipTextSelected,
                      ]}
                    >
                      {preset}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <TextInput
              style={styles.filledInput}
              placeholder="Atau ketik satuan lain (mis. dus, kaleng)"
              placeholderTextColor={colors.textMuted}
              value={unit}
              onChangeText={setUnit}
            />
          </View>
        </View>
      </View>

      {/* SECTION 2: INFORMASI HARGA */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.secondaryContainer },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View style={styles.iconBoxSecondary}>
              <MaterialIcons
                name="sell"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Informasi Harga</Text>
              <Text style={styles.sectionSub}>
                Penetapan modal beli & harga jual bengkel
              </Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Harga Beli (Modal) <Text style={styles.req}>*</Text>
            </Text>
            <View style={styles.currencyRow}>
              <Text style={styles.currencyPrefix}>Rp</Text>
              <TextInput
                style={styles.currencyInput}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={purchasePrice}
                onChangeText={(t) => setPurchasePrice(t.replace(/[^\d]/g, ''))}
              />
            </View>
            <Text style={styles.fieldHint}>
              Harga beli nett per satuan (hanya terlihat oleh Owner)
            </Text>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>
              Harga Jual ke Pelanggan <Text style={styles.req}>*</Text>
            </Text>
            <View style={styles.currencyRow}>
              <Text
                style={[styles.currencyPrefix, { color: colors.primaryHero }]}
              >
                Rp
              </Text>
              <TextInput
                style={[styles.currencyInput, { color: colors.primaryHero }]}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={sellingPrice}
                onChangeText={(t) => setSellingPrice(t.replace(/[^\d]/g, ''))}
              />
            </View>
          </View>

          {/* Live Margin Telemetry Card */}
          <View style={styles.marginCard}>
            <View style={styles.marginTopRow}>
              <View style={styles.marginLeft}>
                <View style={styles.calcIconCircle}>
                  <MaterialIcons
                    name="calculate"
                    size={16}
                    color={colors.primaryHero}
                  />
                </View>
                <View>
                  <Text style={styles.marginTitle}>Estimasi Laba Kotor</Text>
                  <Text
                    style={[
                      styles.marginPct,
                      marginTelemetry.isLoss && { color: colors.danger },
                    ]}
                  >
                    Margin: {marginTelemetry.pct}%
                  </Text>
                </View>
              </View>
              <Text
                style={[
                  styles.marginAmount,
                  marginTelemetry.isLoss && { color: colors.danger },
                ]}
              >
                {formatRupiah(marginTelemetry.profit)}
              </Text>
            </View>

            <View style={styles.marginFormulaRow}>
              <View style={styles.formulaLeft}>
                <MaterialIcons
                  name="info-outline"
                  size={14}
                  color={colors.primaryHero}
                />
                <Text style={styles.formulaHint}>Rumus:</Text>
              </View>
              <Text style={styles.formulaText}>Harga Jual − Harga Beli</Text>
            </View>
          </View>
        </View>
      </View>

      {/* SECTION 3: INFORMASI STOK */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.primaryLight },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View style={styles.iconBoxNeutral}>
              <MaterialIcons
                name="warehouse"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Informasi Stok</Text>
              <Text style={styles.sectionSub}>
                Kontrol stok fisik & batas peringatan menipis
              </Text>
            </View>
          </View>

          <View style={styles.stepperGrid}>
            {!isEdit ? (
              <View style={styles.flexOne}>
                <Text style={styles.label}>Stok Awal</Text>
                <View style={styles.stepperBox}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() =>
                      adjustCounter(initialStock, setInitialStock, -1)
                    }
                  >
                    <MaterialIcons name="remove" size={18} color={colors.text} />
                  </TouchableOpacity>
                  <TextInput
                    style={styles.stepperInput}
                    keyboardType="numeric"
                    value={initialStock}
                    onChangeText={(t) =>
                      setInitialStock(t.replace(/[^\d]/g, '') || '0')
                    }
                  />
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() =>
                      adjustCounter(initialStock, setInitialStock, 1)
                    }
                  >
                    <MaterialIcons name="add" size={18} color={colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <View style={styles.flexOne}>
              <Text style={styles.label}>
                Batas Min. Stok <Text style={styles.req}>*</Text>
              </Text>
              <View style={styles.stepperBox}>
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() =>
                    adjustCounter(minimumStock, setMinimumStock, -1)
                  }
                >
                  <MaterialIcons name="remove" size={18} color={colors.text} />
                </TouchableOpacity>
                <TextInput
                  style={styles.stepperInput}
                  keyboardType="numeric"
                  value={minimumStock}
                  onChangeText={(t) =>
                    setMinimumStock(t.replace(/[^\d]/g, '') || '0')
                  }
                />
                <TouchableOpacity
                  style={styles.stepperBtn}
                  onPress={() =>
                    adjustCounter(minimumStock, setMinimumStock, 1)
                  }
                >
                  <MaterialIcons name="add" size={18} color={colors.text} />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          <View style={styles.infoBanner}>
            <MaterialIcons
              name="info-outline"
              size={18}
              color={colors.warning}
            />
            <Text style={styles.infoBannerText}>
              {isEdit
                ? 'Perubahan jumlah stok dilakukan melalui menu Barang Masuk atau transaksi kasir (sesuai aturan audit stok).'
                : 'Sistem otomatis menandai stok menipis saat menyentuh batas minimum. Stok awal > 0 tercatat otomatis di riwayat masuk.'}
            </Text>
          </View>

          {isEdit ? (
            <View style={styles.switchRow}>
              <View style={styles.flexOne}>
                <Text style={styles.switchLabel}>Status Barang Aktif</Text>
                <Text style={styles.switchDesc}>
                  Barang nonaktif tidak muncul di transaksi kasir.
                </Text>
              </View>
              <Switch value={isActive} onValueChange={setIsActive} />
            </View>
          ) : null}
        </View>
      </View>

      {/* ACTION BUTTONS */}
      <View style={styles.actionGroup}>
        <AppButton
          title={isEdit ? 'Simpan Perubahan' : 'Simpan Barang'}
          loadingText="Menyimpan..."
          rightIcon="check-circle"
          loading={saveMutation.isPending}
          onPress={handleSubmit}
        />
        <TouchableOpacity
          activeOpacity={0.8}
          disabled={saveMutation.isPending}
          style={styles.cancelBtn}
          onPress={handleCancelPress}
        >
          <Text style={styles.cancelBtnText}>Batal</Text>
        </TouchableOpacity>
      </View>

      {/* Cancel Confirmation Modal */}
      <Modal
        visible={showCancelModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowCancelModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View style={styles.modalWarnCircle}>
                <MaterialIcons name="warning" size={22} color={colors.danger} />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.modalTitle}>Batalkan Penambahan?</Text>
                <Text style={styles.modalDesc}>
                  Semua data form yang telah diisi akan dibuang.
                </Text>
              </View>
            </View>
            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={styles.modalKeepBtn}
                onPress={() => setShowCancelModal(false)}
              >
                <Text style={styles.modalKeepText}>Lanjut Isi</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalDiscardBtn}
                onPress={() => {
                  setShowCancelModal(false);
                  navigation.goBack();
                }}
              >
                <Text style={styles.modalDiscardText}>Ya, Batalkan</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  introRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  modePill: {
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  modePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryHero,
  },
  pageSubtitle: {
    ...typography.small,
    marginTop: 2,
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
    fontWeight: '600',
  },
  sectionCard: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    elevation: 2,
  },
  leftAccentBar: {
    width: 5,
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
  iconBoxPrimary: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxSecondary: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceHigh,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxNeutral: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  sectionSub: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  fieldGroup: {
    gap: 6,
  },
  labelBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  req: {
    color: colors.danger,
    fontWeight: '700',
  },
  filledInput: {
    minHeight: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: spacing.md,
    fontSize: 14,
    color: colors.text,
  },
  skuInput: {
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  autoSkuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 6,
  },
  autoSkuText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryHero,
  },
  chipGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primaryIndigo,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextSelected: {
    color: colors.primaryHero,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  currencyPrefix: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  currencyInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    paddingVertical: spacing.xs,
  },
  fieldHint: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  marginCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    gap: spacing.sm,
  },
  marginTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  marginLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  calcIconCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  marginTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  marginPct: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primaryDark,
  },
  marginAmount: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  marginFormulaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  formulaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  formulaHint: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  formulaText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.text,
  },
  stepperGrid: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.sm,
    padding: 4,
    marginTop: 6,
  },
  stepperBtn: {
    width: 38,
    height: 38,
    borderRadius: 6,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 1,
  },
  stepperInput: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.sm,
    padding: spacing.sm,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  switchLabel: {
    ...typography.body,
    fontWeight: '600',
  },
  switchDesc: {
    ...typography.small,
  },
  actionGroup: {
    gap: spacing.sm,
  },
  cancelBtn: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  modalWarnCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  modalDesc: {
    ...typography.small,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  modalKeepBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  modalKeepText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  modalDiscardBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.danger,
  },
  modalDiscardText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.white,
  },
});
