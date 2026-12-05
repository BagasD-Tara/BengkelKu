import React, { useEffect, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { categoriesApi } from '../api/categories.api';
import { productsApi } from '../api/products.api';
import {
  AppButton,
  AppCard,
  AppInput,
  ErrorView,
  LoadingView,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';

type FormRoute = RouteProp<RootStackParamList, 'ProductForm'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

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
  const [minimumStock, setMinimumStock] = useState('0');
  const [initialStock, setInitialStock] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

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
      if (productId) {
        void queryClient.invalidateQueries({
          queryKey: ['product', productId],
        });
      }
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      Alert.alert(
        'Berhasil',
        isEdit ? 'Data barang diperbarui.' : 'Barang baru berhasil ditambahkan.',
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

  const handleSubmit = () => {
    setFormError(null);
    if (!code.trim()) {
      setFormError('Kode barang wajib diisi.');
      return;
    }
    if (!name.trim()) {
      setFormError('Nama barang wajib diisi.');
      return;
    }
    if (!categoryId) {
      setFormError('Pilih kategori barang.');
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
      setFormError('Harga beli harus angka bulat >= 0.');
      return;
    }
    if (Number.isNaN(sPrice) || sPrice < 0) {
      setFormError('Harga jual harus angka bulat >= 0.');
      return;
    }
    if (Number.isNaN(mStock) || mStock < 0) {
      setFormError('Stok minimum harus angka bulat >= 0.');
      return;
    }
    if (!isEdit && (Number.isNaN(iStock) || iStock < 0)) {
      setFormError('Stok awal harus angka bulat >= 0.');
      return;
    }

    saveMutation.mutate();
  };

  const categories = categoriesQuery.data ?? [];

  return (
    <ScreenContainer>
      <AppCard>
        {formError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        ) : null}

        <AppInput
          label="Kode Barang *"
          placeholder="contoh: OLI-002"
          value={code}
          onChangeText={setCode}
          autoCapitalize="characters"
          maxLength={50}
        />

        <AppInput
          label="Nama Barang *"
          placeholder="contoh: Oli Mesin Yamalube 1L"
          value={name}
          onChangeText={setName}
        />

        <Text style={styles.label}>Kategori *</Text>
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
                  style={[styles.chipText, selected && styles.chipTextSelected]}
                >
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <AppInput
          label="Merek (Opsional)"
          placeholder="contoh: Yamalube"
          value={brand}
          onChangeText={setBrand}
        />

        <View style={styles.row}>
          <View style={styles.flexOne}>
            <AppInput
              label="Harga Beli (Rp) *"
              placeholder="35000"
              keyboardType="numeric"
              value={purchasePrice}
              onChangeText={setPurchasePrice}
            />
          </View>
          <View style={styles.flexOne}>
            <AppInput
              label="Harga Jual (Rp) *"
              placeholder="45000"
              keyboardType="numeric"
              value={sellingPrice}
              onChangeText={setSellingPrice}
            />
          </View>
        </View>

        <View style={styles.row}>
          <View style={styles.flexOne}>
            <AppInput
              label="Satuan *"
              placeholder="pcs / botol / set"
              value={unit}
              onChangeText={setUnit}
            />
          </View>
          <View style={styles.flexOne}>
            <AppInput
              label="Stok Minimum *"
              placeholder="5"
              keyboardType="numeric"
              value={minimumStock}
              onChangeText={setMinimumStock}
            />
          </View>
        </View>

        {!isEdit ? (
          <AppInput
            label="Stok Awal (Opsional)"
            placeholder="0"
            keyboardType="numeric"
            value={initialStock}
            onChangeText={setInitialStock}
            helperText="Jika > 0, otomatis tercatat di riwayat barang masuk."
          />
        ) : (
          <View style={styles.switchRow}>
            <View style={styles.flexOne}>
              <Text style={styles.switchLabel}>Status Barang Aktif</Text>
              <Text style={styles.switchDesc}>
                Barang nonaktif tidak muncul di kasir.
              </Text>
            </View>
            <Switch value={isActive} onValueChange={setIsActive} />
          </View>
        )}

        <AppButton
          title={isEdit ? 'Simpan Perubahan' : 'Simpan Barang'}
          loading={saveMutation.isPending}
          onPress={handleSubmit}
        />
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  errorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  chipGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipSelected: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.small,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextSelected: {
    color: colors.primaryDark,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    marginBottom: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  switchLabel: {
    ...typography.body,
    fontWeight: '600',
  },
  switchDesc: {
    ...typography.small,
  },
});

