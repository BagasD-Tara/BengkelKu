import React, { useMemo, useRef, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentMethod, Product } from '@bengkelku/shared';
import { ApiClientError } from '../api/client';
import { productsApi } from '../api/products.api';
import { transactionsApi } from '../api/transactions.api';
import {
  AppButton,
  AppCard,
  AppInput,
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
import { generateUuidV4 } from '../utils/uuid';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

interface CartEntry {
  product: Product;
  quantity: number;
}

const PAYMENT_OPTIONS: Array<{ label: string; value: PaymentMethod }> = [
  { label: 'Tunai', value: PaymentMethod.TUNAI },
  { label: 'Transfer', value: PaymentMethod.TRANSFER },
  { label: 'QRIS', value: PaymentMethod.QRIS },
];

export function CashierScreen() {
  const navigation = useNavigation<NavProp>();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [discountInput, setDiscountInput] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    PaymentMethod.TUNAI,
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  // Idempotency-Key tetap sama jika user mengulang checkout yang sama setelah error jaringan,
  // dan di-reset saat keranjang/diskon/pembayaran berubah atau transaksi berhasil.
  const idempotencyKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef(false);

  const productsQuery = useQuery({
    queryKey: ['products-cashier', user?.role],
    queryFn: () =>
      productsApi.list({ page: 1, limit: 100, isActive: true }, user?.role),
  });

  const activeProducts = productsQuery.data?.data ?? [];

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return activeProducts;
    return activeProducts.filter(
      (p) =>
        p.name.toLowerCase().includes(q) || p.code.toLowerCase().includes(q),
    );
  }, [activeProducts, search]);

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, entry) => sum + entry.product.sellingPrice * entry.quantity,
        0,
      ),
    [cart],
  );

  const parsedDiscount = useMemo(() => {
    if (!discountInput.trim()) return 0;
    const val = Number.parseInt(discountInput.replace(/[^\d]/g, ''), 10);
    return Number.isNaN(val) ? 0 : val;
  }, [discountInput]);

  const totalAmount = Math.max(0, subtotal - parsedDiscount);

  const invalidateKey = () => {
    idempotencyKeyRef.current = null;
    setCheckoutError(null);
  };

  const handleAddToCart = (product: Product) => {
    if (product.stockQuantity <= 0) {
      Alert.alert('Stok Habis', `Stok ${product.name} sedang habis.`);
      return;
    }

    invalidateKey();
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stockQuantity) {
          Alert.alert(
            'Stok Tidak Cukup',
            `Maksimal pembelian ${product.name} adalah ${product.stockQuantity} ${product.unit}.`,
          );
          return prev;
        }
        return prev.map((c) =>
          c.product.id === product.id ? { ...c, quantity: c.quantity + 1 } : c,
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const handleUpdateQty = (productId: string, delta: number) => {
    invalidateKey();
    setCart((prev) => {
      const target = prev.find((c) => c.product.id === productId);
      if (!target) return prev;
      const nextQty = target.quantity + delta;
      if (nextQty <= 0) {
        return prev.filter((c) => c.product.id !== productId);
      }
      if (nextQty > target.product.stockQuantity) {
        Alert.alert(
          'Stok Tidak Cukup',
          `Stok tersedia untuk ${target.product.name} hanya ${target.product.stockQuantity} ${target.product.unit}.`,
        );
        return prev;
      }
      return prev.map((c) =>
        c.product.id === productId ? { ...c, quantity: nextQty } : c,
      );
    });
  };

  const handleRemoveItem = (productId: string) => {
    invalidateKey();
    setCart((prev) => prev.filter((c) => c.product.id !== productId));
  };

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = generateUuidV4();
      }
      const key = idempotencyKeyRef.current;

      return transactionsApi.create(
        {
          items: cart.map((c) => ({
            productId: c.product.id,
            quantity: c.quantity,
          })),
          discount: parsedDiscount > 0 ? parsedDiscount : 0,
          paymentMethod,
        },
        key,
        user,
      );
    },
    onSuccess: (created) => {
      idempotencyKeyRef.current = null;
      inFlightRef.current = false;
      setCart([]);
      setDiscountInput('');
      setPaymentMethod(PaymentMethod.TUNAI);
      setCheckoutError(null);

      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      Alert.alert(
        'Transaksi Berhasil',
        `Nomor: ${created.transactionNumber}\nTotal: ${formatRupiah(created.totalAmount)} (${created.paymentMethod})`,
        [
          {
            text: 'Lihat Detail',
            onPress: () =>
              navigation.navigate('TransactionDetail', {
                transactionId: created.id,
              }),
          },
          { text: 'Transaksi Baru', style: 'default' },
        ],
      );
    },
    onError: (err) => {
      inFlightRef.current = false;
      setCheckoutError(
        getFriendlyErrorMessage(err, 'Gagal menyimpan transaksi. Coba lagi.'),
      );
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        // Jika ditolak karena validasi / stok / produk nonaktif, refresh data barang & reset key
        idempotencyKeyRef.current = null;
        void productsQuery.refetch();
      }
    },
  });

  const handleConfirmCheckout = () => {
    if (inFlightRef.current || checkoutMutation.isPending) return;
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError('Pilih minimal 1 barang ke keranjang.');
      return;
    }
    if (parsedDiscount < 0 || parsedDiscount > subtotal) {
      setCheckoutError('Diskon tidak boleh melebihi subtotal.');
      return;
    }

    Alert.alert(
      'Konfirmasi Transaksi',
      `Total bayar: ${formatRupiah(totalAmount)}\nMetode: ${paymentMethod}\nJumlah item: ${cart.reduce((s, c) => s + c.quantity, 0)}`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Simpan Transaksi',
          onPress: () => {
            if (inFlightRef.current || checkoutMutation.isPending) return;
            inFlightRef.current = true;
            checkoutMutation.mutate();
          },
        },
      ],
    );
  };

  if (productsQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat daftar barang kasir..." />
      </ScreenContainer>
    );
  }

  if (productsQuery.isError) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(
            productsQuery.error,
            'Gagal memuat barang kasir',
          )}
          onRetry={() => void productsQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer>
      <AppCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>1. Pilih Barang</Text>
          <TouchableOpacity onPress={() => void productsQuery.refetch()}>
            <Text style={styles.refreshLink}>Muat Ulang</Text>
          </TouchableOpacity>
        </View>

        <AppInput
          placeholder="Cari nama atau kode barang..."
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
        />

        {filteredProducts.length === 0 ? (
          <Text style={styles.emptyText}>
            Tidak ada barang aktif yang cocok.
          </Text>
        ) : (
          <View style={styles.productList}>
            {filteredProducts.slice(0, 12).map((product) => {
              const inCart = cart.find((c) => c.product.id === product.id);
              const remaining =
                product.stockQuantity - (inCart?.quantity ?? 0);
              const outOfStock = remaining <= 0;

              return (
                <View key={product.id} style={styles.productRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.productName}>{product.name}</Text>
                    <Text style={styles.productMeta}>
                      {product.code} • {formatRupiah(product.sellingPrice)}
                    </Text>
                    <View style={styles.stockLine}>
                      <StockBadge status={product.stockStatus} />
                      <Text style={styles.stockHint}>
                        Stok: {product.stockQuantity} {product.unit}
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    disabled={outOfStock}
                    onPress={() => handleAddToCart(product)}
                    style={[
                      styles.addBtn,
                      outOfStock && styles.addBtnDisabled,
                    ]}
                  >
                    <Text style={styles.addBtnText}>
                      {inCart ? `+1 (${inCart.quantity})` : '+ Tambah'}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}
          </View>
        )}
      </AppCard>

      <AppCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>
            2. Keranjang ({cart.reduce((sum, c) => sum + c.quantity, 0)} item)
          </Text>
          {cart.length > 0 ? (
            <TouchableOpacity
              onPress={() => {
                invalidateKey();
                setCart([]);
              }}
            >
              <Text style={styles.clearLink}>Kosongkan</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {cart.length === 0 ? (
          <Text style={styles.emptyText}>
            Keranjang masih kosong. Pilih barang di atas untuk memulai.
          </Text>
        ) : (
          <View style={styles.cartList}>
            {cart.map((entry) => (
              <View key={entry.product.id} style={styles.cartRow}>
                <View style={styles.flexOne}>
                  <Text style={styles.productName}>{entry.product.name}</Text>
                  <Text style={styles.productMeta}>
                    {formatRupiah(entry.product.sellingPrice)} x {entry.quantity}{' '}
                    ={' '}
                    <Text style={styles.subtotalInline}>
                      {formatRupiah(entry.product.sellingPrice * entry.quantity)}
                    </Text>
                  </Text>
                </View>

                <View style={styles.qtyControls}>
                  <TouchableOpacity
                    style={styles.qtyBtn}
                    onPress={() => handleUpdateQty(entry.product.id, -1)}
                  >
                    <Text style={styles.qtyBtnText}>-</Text>
                  </TouchableOpacity>
                  <Text style={styles.qtyValue}>{entry.quantity}</Text>
                  <TouchableOpacity
                    style={[
                      styles.qtyBtn,
                      entry.quantity >= entry.product.stockQuantity &&
                        styles.qtyBtnDisabled,
                    ]}
                    disabled={entry.quantity >= entry.product.stockQuantity}
                    onPress={() => handleUpdateQty(entry.product.id, 1)}
                  >
                    <Text style={styles.qtyBtnText}>+</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.removeBtn}
                    onPress={() => handleRemoveItem(entry.product.id)}
                  >
                    <Text style={styles.removeBtnText}>Hapus</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </View>
        )}
      </AppCard>

      <AppCard>
        <Text style={styles.sectionTitle}>3. Pembayaran & Konfirmasi</Text>

        {checkoutError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{checkoutError}</Text>
          </View>
        ) : null}

        <AppInput
          label="Diskon Transaksi (Rp, opsional)"
          placeholder="0"
          keyboardType="numeric"
          value={discountInput}
          onChangeText={(text) => {
            invalidateKey();
            setDiscountInput(text.replace(/[^\d]/g, ''));
          }}
          helperText="Diskon berupa nominal rupiah per transaksi."
        />

        <Text style={styles.label}>Metode Pembayaran</Text>
        <View style={styles.paymentRow}>
          {PAYMENT_OPTIONS.map((opt) => {
            const selected = paymentMethod === opt.value;
            return (
              <TouchableOpacity
                key={opt.value}
                onPress={() => {
                  invalidateKey();
                  setPaymentMethod(opt.value);
                }}
                style={[
                  styles.paymentChip,
                  selected && styles.paymentChipSelected,
                ]}
              >
                <Text
                  style={[
                    styles.paymentChipText,
                    selected && styles.paymentChipTextSelected,
                  ]}
                >
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.summaryBox}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryValue}>{formatRupiah(subtotal)}</Text>
          </View>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Diskon</Text>
            <Text style={styles.summaryValue}>
              - {formatRupiah(parsedDiscount)}
            </Text>
          </View>
          <View style={[styles.summaryRow, styles.summaryTotalRow]}>
            <Text style={styles.totalLabel}>Total Bayar</Text>
            <Text style={styles.totalValue}>{formatRupiah(totalAmount)}</Text>
          </View>
        </View>

        <AppButton
          title={`Bayar & Simpan (${formatRupiah(totalAmount)})`}
          disabled={cart.length === 0 || parsedDiscount > subtotal}
          loading={checkoutMutation.isPending}
          onPress={handleConfirmCheckout}
        />
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.subtitle,
  },
  refreshLink: {
    ...typography.small,
    color: colors.primary,
    fontWeight: '700',
  },
  clearLink: {
    ...typography.small,
    color: colors.danger,
    fontWeight: '700',
  },
  emptyText: {
    ...typography.caption,
  },
  productList: {
    gap: spacing.sm,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  productName: {
    ...typography.body,
    fontWeight: '600',
  },
  productMeta: {
    ...typography.small,
    marginTop: 2,
  },
  stockLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  stockHint: {
    ...typography.small,
  },
  addBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    minWidth: 92,
    alignItems: 'center',
  },
  addBtnDisabled: {
    backgroundColor: colors.textMuted,
  },
  addBtnText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '700',
  },
  cartList: {
    gap: spacing.sm,
  },
  cartRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  subtotalInline: {
    fontWeight: '700',
    color: colors.text,
  },
  qtyControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  qtyBtn: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyBtnDisabled: {
    opacity: 0.45,
  },
  qtyBtnText: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  qtyValue: {
    minWidth: 28,
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  removeBtn: {
    marginLeft: 'auto',
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  removeBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginBottom: spacing.xs,
  },
  paymentRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  paymentChip: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  paymentChipSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.primaryLight,
  },
  paymentChipText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  paymentChipTextSelected: {
    color: colors.primaryDark,
  },
  summaryBox: {
    backgroundColor: colors.background,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    ...typography.caption,
  },
  summaryValue: {
    ...typography.body,
    fontWeight: '600',
  },
  summaryTotalRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.primary,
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

