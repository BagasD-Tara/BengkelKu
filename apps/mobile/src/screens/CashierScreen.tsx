import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentMethod, Product, Transaction } from '@bengkelku/shared';
import { ApiClientError } from '../api/client';
import { productsApi } from '../api/products.api';
import { transactionsApi } from '../api/transactions.api';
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
import { generateUuidV4 } from '../utils/uuid';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

interface CartEntry {
  product: Product;
  quantity: number;
}

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const PAYMENT_OPTIONS: Array<{
  label: string;
  value: PaymentMethod;
  icon: MaterialIconName;
}> = [
  { label: 'Tunai', value: PaymentMethod.TUNAI, icon: 'payments' },
  { label: 'Transfer', value: PaymentMethod.TRANSFER, icon: 'account-balance' },
  { label: 'QRIS', value: PaymentMethod.QRIS, icon: 'qr-code-2' },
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
  const [stockWarning, setStockWarning] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [completedTx, setCompletedTx] = useState<Transaction | null>(null);

  // Idempotency-Key tetap sama saat retry transaksi identik, dan di-reset saat isi berubah atau sukses.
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

  const totalItemsCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart],
  );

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

  const discountExceeded = parsedDiscount > subtotal && subtotal > 0;
  const totalAmount = Math.max(0, subtotal - parsedDiscount);

  const invalidateKey = () => {
    idempotencyKeyRef.current = null;
    setCheckoutError(null);
    setStockWarning(null);
  };

  const handleAddToCart = (product: Product) => {
    if (product.stockQuantity <= 0) {
      setStockWarning(
        `Stok ${product.name} sedang habis (0 ${product.unit}).`,
      );
      return;
    }

    invalidateKey();
    setCart((prev) => {
      const existing = prev.find((c) => c.product.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stockQuantity) {
          setStockWarning(
            `Stok ${product.name} tidak mencukupi. Maksimal tersedia ${product.stockQuantity} ${product.unit}.`,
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
        setStockWarning(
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
      setShowConfirmModal(false);
      setCart([]);
      setDiscountInput('');
      setPaymentMethod(PaymentMethod.TUNAI);
      setCheckoutError(null);
      setStockWarning(null);
      setCompletedTx(created);

      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({
        queryKey: ['dashboard-weekly-sales'],
      });
    },
    onError: (err) => {
      inFlightRef.current = false;
      setShowConfirmModal(false);
      setCheckoutError(
        getFriendlyErrorMessage(err, 'Gagal menyimpan transaksi. Coba lagi.'),
      );
      if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
        idempotencyKeyRef.current = null;
        void productsQuery.refetch();
      }
    },
  });

  const handleOpenConfirm = () => {
    if (inFlightRef.current || checkoutMutation.isPending) return;
    setCheckoutError(null);

    if (cart.length === 0) {
      setCheckoutError('Pilih minimal 1 barang ke keranjang terlebih dahulu.');
      return;
    }
    if (parsedDiscount < 0 || parsedDiscount > subtotal) {
      setCheckoutError('Diskon tidak boleh negatif atau melebihi subtotal.');
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmSubmit = () => {
    if (inFlightRef.current || checkoutMutation.isPending) return;
    inFlightRef.current = true;
    checkoutMutation.mutate();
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
      {/* Page Intro Header */}
      <View style={styles.pageIntro}>
        <View style={styles.introTopRow}>
          <View style={styles.introPill}>
            <MaterialIcons
              name="point-of-sale"
              size={13}
              color={colors.primary}
            />
            <Text style={styles.introPillText}>Kasir Penjualan</Text>
          </View>
          {totalItemsCount > 0 ? (
            <View style={styles.cartSummaryPill}>
              <Text style={styles.cartSummaryPillText}>
                {totalItemsCount} item • {formatRupiah(totalAmount)}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={styles.pageTitle}>Transaksi Baru</Text>
        <Text style={styles.pageSubtitle}>
          Pilih suku cadang, cek stok otomatis, lalu konfirmasi pembayaran.
        </Text>
      </View>

      {stockWarning ? (
        <View style={styles.warningBox}>
          <MaterialIcons name="warning" size={18} color={colors.warning} />
          <Text style={styles.warningText}>{stockWarning}</Text>
          <TouchableOpacity onPress={() => setStockWarning(null)} hitSlop={8}>
            <MaterialIcons name="close" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {checkoutError ? (
        <View style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{checkoutError}</Text>
        </View>
      ) : null}

      {/* SECTION 1: PILIH BARANG */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.primaryIndigo },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.iconBoxPrimary}>
                <MaterialIcons
                  name="storefront"
                  size={18}
                  color={colors.primaryHero}
                />
              </View>
              <View>
                <Text style={styles.sectionTitle}>1. Pilih Barang</Text>
                <Text style={styles.sectionSub}>
                  Tap + Tambah untuk masuk keranjang
                </Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.refreshChip}
              onPress={() => void productsQuery.refetch()}
              accessibilityLabel="Muat ulang barang"
            >
              <MaterialIcons
                name="refresh"
                size={16}
                color={colors.primaryIndigo}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.searchBox}>
            <MaterialIcons name="search" size={19} color={colors.textMuted} />
            <TextInput
              style={styles.searchInput}
              placeholder="Cari nama atau kode barang..."
              placeholderTextColor={colors.textMuted}
              value={search}
              onChangeText={setSearch}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {search.length > 0 ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                <MaterialIcons
                  name="cancel"
                  size={18}
                  color={colors.textMuted}
                />
              </TouchableOpacity>
            ) : null}
          </View>

          {filteredProducts.length === 0 ? (
            <Text style={styles.emptyText}>
              Tidak ada barang aktif yang cocok dengan pencarian.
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
                      <View style={styles.productTitleLine}>
                        <Text style={styles.skuCode}>{product.code}</Text>
                        <StockBadge status={product.stockStatus} />
                      </View>
                      <Text style={styles.productName} numberOfLines={1}>
                        {product.name}
                      </Text>
                      <View style={styles.productBottomLine}>
                        <Text style={styles.productPrice}>
                          {formatRupiah(product.sellingPrice)}
                        </Text>
                        <Text
                          style={[
                            styles.stockHint,
                            outOfStock && { color: colors.danger },
                          ]}
                        >
                          {outOfStock
                            ? product.stockQuantity === 0
                              ? 'Stok habis'
                              : 'Batas stok tercapai'
                            : `Sisa ${remaining} ${product.unit}`}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      activeOpacity={0.85}
                      disabled={outOfStock}
                      onPress={() => handleAddToCart(product)}
                      style={[
                        styles.addBtn,
                        inCart && !outOfStock && styles.addBtnInCart,
                        outOfStock && styles.addBtnDisabled,
                      ]}
                    >
                      <MaterialIcons
                        name={outOfStock ? 'block' : 'add'}
                        size={16}
                        color={colors.white}
                      />
                      <Text style={styles.addBtnText}>
                        {outOfStock
                          ? 'Habis'
                          : inCart
                            ? `${inCart.quantity}`
                            : 'Tambah'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* SECTION 2: KERANJANG BELANJA */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.secondaryContainer },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.iconBoxSecondary}>
                <MaterialIcons
                  name="shopping-cart"
                  size={18}
                  color={colors.primaryHero}
                />
              </View>
              <View>
                <Text style={styles.sectionTitle}>
                  2. Keranjang ({totalItemsCount} item)
                </Text>
                <Text style={styles.sectionSub}>
                  Atur jumlah beli sesuai kebutuhan
                </Text>
              </View>
            </View>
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
            <View style={styles.emptyCartBox}>
              <MaterialIcons
                name="shopping-cart"
                size={24}
                color={colors.textMuted}
              />
              <Text style={styles.emptyText}>
                Keranjang masih kosong. Pilih barang di atas untuk memulai.
              </Text>
            </View>
          ) : (
            <View style={styles.cartList}>
              {cart.map((entry) => {
                const atLimit = entry.quantity >= entry.product.stockQuantity;
                return (
                  <View key={entry.product.id} style={styles.cartCard}>
                    <View style={styles.cartTopRow}>
                      <View style={styles.flexOne}>
                        <Text style={styles.productName}>
                          {entry.product.name}
                        </Text>
                        <Text style={styles.cartUnitPrice}>
                          {formatRupiah(entry.product.sellingPrice)} /{' '}
                          {entry.product.unit}
                        </Text>
                      </View>
                      <Text style={styles.cartSubtotal}>
                        {formatRupiah(
                          entry.product.sellingPrice * entry.quantity,
                        )}
                      </Text>
                    </View>

                    <View style={styles.cartControlsRow}>
                      <View style={styles.stepperWrap}>
                        <TouchableOpacity
                          style={styles.stepperBtn}
                          onPress={() => handleUpdateQty(entry.product.id, -1)}
                        >
                          <MaterialIcons
                            name="remove"
                            size={18}
                            color={colors.primaryHero}
                          />
                        </TouchableOpacity>
                        <Text style={styles.qtyValue}>{entry.quantity}</Text>
                        <TouchableOpacity
                          style={[
                            styles.stepperBtn,
                            atLimit && styles.stepperBtnDisabled,
                          ]}
                          disabled={atLimit}
                          onPress={() => handleUpdateQty(entry.product.id, 1)}
                        >
                          <MaterialIcons
                            name="add"
                            size={18}
                            color={colors.primaryHero}
                          />
                        </TouchableOpacity>
                      </View>

                      {atLimit ? (
                        <Text style={styles.limitHint}>
                          Maks. {entry.product.stockQuantity}
                        </Text>
                      ) : null}

                      <TouchableOpacity
                        style={styles.trashBtn}
                        onPress={() => handleRemoveItem(entry.product.id)}
                        accessibilityLabel="Hapus barang"
                      >
                        <MaterialIcons
                          name="delete-outline"
                          size={19}
                          color={colors.danger}
                        />
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </View>

      {/* SECTION 3: DISKON, PEMBAYARAN & RINGKASAN */}
      <View style={styles.sectionCard}>
        <View
          style={[
            styles.leftAccentBar,
            { backgroundColor: colors.primaryHero },
          ]}
        />
        <View style={styles.sectionBody}>
          <View style={styles.sectionHeaderLeft}>
            <View style={styles.iconBoxPrimary}>
              <MaterialIcons
                name="payments"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View>
              <Text style={styles.sectionTitle}>3. Pembayaran</Text>
              <Text style={styles.sectionSub}>
                Diskon transaksi & pilih metode bayar
              </Text>
            </View>
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Diskon Nominal (Opsional)</Text>
            <View
              style={[
                styles.currencyRow,
                discountExceeded && styles.currencyRowError,
              ]}
            >
              <Text style={styles.currencyPrefix}>Rp</Text>
              <TextInput
                style={styles.currencyInput}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                keyboardType="numeric"
                value={discountInput}
                onChangeText={(text) => {
                  invalidateKey();
                  setDiscountInput(text.replace(/[^\d]/g, ''));
                }}
              />
              {discountInput.length > 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    invalidateKey();
                    setDiscountInput('');
                  }}
                >
                  <MaterialIcons
                    name="cancel"
                    size={18}
                    color={colors.textMuted}
                  />
                </TouchableOpacity>
              ) : null}
            </View>
            {discountExceeded ? (
              <Text style={styles.fieldError}>
                Diskon melebihi subtotal ({formatRupiah(subtotal)}).
              </Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Metode Pembayaran</Text>
            <View style={styles.paymentGrid}>
              {PAYMENT_OPTIONS.map((opt) => {
                const selected = paymentMethod === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    activeOpacity={0.8}
                    onPress={() => {
                      invalidateKey();
                      setPaymentMethod(opt.value);
                    }}
                    style={[
                      styles.paymentTile,
                      selected && styles.paymentTileSelected,
                    ]}
                  >
                    <MaterialIcons
                      name={opt.icon}
                      size={20}
                      color={selected ? colors.primaryHero : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.paymentTileText,
                        selected && styles.paymentTileTextSelected,
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Hero Total Summary Card */}
          <View style={styles.heroTotalBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.heroSubLabel}>Subtotal</Text>
              <Text style={styles.heroSubVal}>{formatRupiah(subtotal)}</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.heroSubLabel}>Diskon</Text>
              <Text style={styles.heroSubVal}>
                - {formatRupiah(parsedDiscount)}
              </Text>
            </View>
            <View style={[styles.summaryRow, styles.heroTotalDivider]}>
              <Text style={styles.heroTotalLabel}>Total Bayar</Text>
              <Text style={styles.heroTotalAmount}>
                {formatRupiah(totalAmount)}
              </Text>
            </View>
          </View>

          <AppButton
            title={`Bayar & Simpan (${formatRupiah(totalAmount)})`}
            loadingText="Menyimpan Transaksi..."
            rightIcon="check-circle"
            disabled={cart.length === 0 || discountExceeded}
            loading={checkoutMutation.isPending}
            onPress={handleOpenConfirm}
          />
        </View>
      </View>

      {/* Checkout Confirmation Modal */}
      <Modal
        visible={showConfirmModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfirmModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconBlue}>
              <MaterialIcons
                name="point-of-sale"
                size={24}
                color={colors.primaryHero}
              />
            </View>
            <Text style={styles.modalTitle}>Konfirmasi Transaksi</Text>
            <Text style={styles.modalDesc}>
              Pastikan rincian pembelian dan metode pembayaran sudah sesuai.
            </Text>

            <View style={styles.modalSummaryBox}>
              <View style={styles.summaryRow}>
                <Text style={styles.modalMetaLabel}>Jumlah Barang</Text>
                <Text style={styles.modalMetaVal}>{totalItemsCount} item</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.modalMetaLabel}>Metode Bayar</Text>
                <Text style={styles.modalMetaVal}>{paymentMethod}</Text>
              </View>
              <View style={[styles.summaryRow, styles.modalTotalRow]}>
                <Text style={styles.modalTotalLabel}>Total Bayar</Text>
                <Text style={styles.modalTotalVal}>
                  {formatRupiah(totalAmount)}
                </Text>
              </View>
            </View>

            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Batal"
                  variant="outline"
                  disabled={checkoutMutation.isPending}
                  onPress={() => setShowConfirmModal(false)}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title="Simpan"
                  loading={checkoutMutation.isPending}
                  onPress={handleConfirmSubmit}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Checkout Success Modal */}
      <Modal
        visible={Boolean(completedTx)}
        transparent
        animationType="fade"
        onRequestClose={() => setCompletedTx(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconSuccess}>
              <MaterialIcons name="check" size={28} color={colors.success} />
            </View>
            <Text style={styles.modalTitle}>Transaksi Berhasil!</Text>
            <Text style={styles.modalDesc}>
              Nomor: {completedTx?.transactionNumber}
              {'\n'}Total: {formatRupiah(completedTx?.totalAmount ?? 0)} (
              {completedTx?.paymentMethod})
            </Text>

            <View style={styles.modalBtnCol}>
              <AppButton
                title="Lihat Detail Transaksi"
                rightIcon="receipt-long"
                onPress={() => {
                  const id = completedTx?.id;
                  setCompletedTx(null);
                  if (id) {
                    navigation.navigate('TransactionDetail', {
                      transactionId: id,
                    });
                  }
                }}
              />
              <AppButton
                title="Transaksi Baru"
                variant="secondary"
                onPress={() => setCompletedTx(null)}
              />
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
  pageIntro: {
    gap: spacing.xs,
  },
  introTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  introPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  introPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
  },
  cartSummaryPill: {
    backgroundColor: colors.primaryHero,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  cartSummaryPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  pageSubtitle: {
    ...typography.caption,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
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
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  sectionHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  sectionSub: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  refreshChip: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearLink: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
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
  emptyText: {
    ...typography.caption,
    textAlign: 'center',
  },
  emptyCartBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  productList: {
    gap: spacing.sm,
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.sm,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    gap: spacing.sm,
  },
  productTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  skuCode: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  productName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
    marginTop: 2,
  },
  productBottomLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 3,
  },
  productPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  stockHint: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.sm,
    minWidth: 82,
  },
  addBtnInCart: {
    backgroundColor: colors.primaryHero,
  },
  addBtnDisabled: {
    backgroundColor: colors.textMuted,
  },
  addBtnText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
  },
  cartList: {
    gap: spacing.sm,
  },
  cartCard: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  cartTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  cartUnitPrice: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  cartSubtotal: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  cartControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  stepperWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.sm,
    padding: 3,
    gap: spacing.xs,
  },
  stepperBtn: {
    width: 32,
    height: 32,
    borderRadius: 6,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.4,
  },
  qtyValue: {
    minWidth: 26,
    textAlign: 'center',
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  limitHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.warning,
  },
  trashBtn: {
    marginLeft: 'auto',
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  currencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  currencyRowError: {
    borderWidth: 1.5,
    borderColor: colors.danger,
  },
  currencyPrefix: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  currencyInput: {
    flex: 1,
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  fieldError: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.danger,
  },
  paymentGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  paymentTile: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    gap: 4,
  },
  paymentTileSelected: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primaryIndigo,
  },
  paymentTileText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  paymentTileTextSelected: {
    color: colors.primaryHero,
  },
  heroTotalBox: {
    backgroundColor: colors.primaryHero,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroSubLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  heroSubVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.white,
  },
  heroTotalDivider: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  heroTotalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },
  heroTotalAmount: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(25, 28, 30, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
  },
  modalIconBlue: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalIconSuccess: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  modalDesc: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
  },
  modalSummaryBox: {
    width: '100%',
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
    marginVertical: spacing.xs,
  },
  modalMetaLabel: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  modalMetaVal: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  modalTotalRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  modalTotalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  modalTotalVal: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginTop: spacing.sm,
  },
  modalBtnCol: {
    width: '100%',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
});
