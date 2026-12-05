import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Product } from '@bengkelku/shared';
import { productsApi } from '../api/products.api';
import { stockApi } from '../api/stock.api';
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

type StockInRoute = RouteProp<RootStackParamList, 'StockIn'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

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
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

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

  const stockInMutation = useMutation({
    mutationFn: () => {
      const parsedQty = Number.parseInt(quantity, 10);
      const parsedCost = Number.parseInt(unitCost || '0', 10);
      return stockApi.stockIn(
        {
          productId: selectedProductId,
          quantity: parsedQty,
          unitCost: parsedCost,
          notes: notes.trim() || undefined,
        },
        user,
      );
    },
    onSuccess: (movement) => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({
        queryKey: ['product', selectedProductId],
      });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      Alert.alert(
        'Barang Masuk Tercatat',
        `Stok ${movement.product?.name ?? 'barang'} bertambah +${movement.quantityChange} (Total: ${movement.stockAfter}).`,
        [{ text: 'OK', onPress: () => navigation.goBack() }],
      );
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
          message="Gagal memuat daftar barang."
          onRetry={() => void productsQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const filteredProducts = activeProducts.filter((p) => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q)
    );
  });

  const handleSubmit = () => {
    setFormError(null);
    if (!selectedProductId) {
      setFormError('Pilih barang terlebih dahulu.');
      return;
    }
    const parsedQty = Number.parseInt(quantity, 10);
    const parsedCost = Number.parseInt(unitCost || '0', 10);
    if (Number.isNaN(parsedQty) || parsedQty < 1) {
      setFormError('Jumlah masuk minimal 1.');
      return;
    }
    if (Number.isNaN(parsedCost) || parsedCost < 0) {
      setFormError('Biaya perolehan per satuan harus angka bulat >= 0.');
      return;
    }
    stockInMutation.mutate();
  };

  return (
    <ScreenContainer>
      {!initialProductId ? (
        <AppCard>
          <Text style={styles.sectionTitle}>1. Pilih Barang</Text>
          <AppInput
            placeholder="Cari nama / kode barang..."
            value={productSearch}
            onChangeText={setProductSearch}
            autoCapitalize="none"
          />
          <View style={styles.pickerList}>
            {filteredProducts.slice(0, 8).map((p: Product) => {
              const selected = p.id === selectedProductId;
              return (
                <TouchableOpacity
                  key={p.id}
                  onPress={() => {
                    setSelectedProductId(p.id);
                    if (p.purchasePrice !== undefined) {
                      setUnitCost(String(p.purchasePrice));
                    }
                  }}
                  style={[
                    styles.pickerItem,
                    selected && styles.pickerItemSelected,
                  ]}
                >
                  <View style={styles.flexOne}>
                    <Text style={styles.pickerName}>{p.name}</Text>
                    <Text style={styles.pickerMeta}>
                      {p.code} • Stok saat ini: {p.stockQuantity} {p.unit}
                    </Text>
                  </View>
                  {selected ? (
                    <Text style={styles.selectedTag}>Dipilih</Text>
                  ) : null}
                </TouchableOpacity>
              );
            })}
            {filteredProducts.length === 0 ? (
              <Text style={styles.emptyText}>
                Tidak ada barang aktif yang cocok.
              </Text>
            ) : null}
          </View>
        </AppCard>
      ) : selectedProduct ? (
        <AppCard>
          <Text style={styles.sectionTitle}>Barang Dipilih</Text>
          <Text style={styles.pickerName}>{selectedProduct.name}</Text>
          <Text style={styles.pickerMeta}>
            {selectedProduct.code} • Stok saat ini:{' '}
            {selectedProduct.stockQuantity} {selectedProduct.unit}
          </Text>
        </AppCard>
      ) : null}

      <AppCard>
        <Text style={styles.sectionTitle}>Detail Barang Masuk</Text>
        {formError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        ) : null}

        <AppInput
          label={`Jumlah Masuk${selectedProduct ? ` (${selectedProduct.unit})` : ''} *`}
          placeholder="contoh: 10"
          keyboardType="numeric"
          value={quantity}
          onChangeText={setQuantity}
        />

        <AppInput
          label="Biaya Perolehan per Satuan (Rp) *"
          placeholder="contoh: 35000"
          keyboardType="numeric"
          value={unitCost}
          onChangeText={setUnitCost}
        />

        <AppInput
          label="Catatan (Opsional)"
          placeholder="contoh: Restock dari distributor"
          value={notes}
          onChangeText={setNotes}
        />

        <AppButton
          title="Simpan Barang Masuk"
          loading={stockInMutation.isPending}
          onPress={handleSubmit}
        />
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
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
    borderColor: colors.border,
    backgroundColor: colors.background,
    gap: spacing.sm,
  },
  pickerItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  flexOne: {
    flex: 1,
  },
  pickerName: {
    ...typography.body,
    fontWeight: '600',
  },
  pickerMeta: {
    ...typography.small,
    marginTop: 2,
  },
  selectedTag: {
    ...typography.small,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  emptyText: {
    ...typography.caption,
  },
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
});

