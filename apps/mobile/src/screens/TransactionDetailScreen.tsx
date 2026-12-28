import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PaymentMethod, TransactionStatus } from '@bengkelku/shared';
import { transactionsApi } from '../api/transactions.api';
import {
  AppButton,
  ErrorView,
  LoadingView,
  ScreenContainer,
  TransactionStatusBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type DetailRoute = RouteProp<RootStackParamList, 'TransactionDetail'>;
type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const QUICK_CANCEL_REASONS = [
  'Pelanggan salah memilih barang',
  'Pelanggan membatalkan pembelian',
  'Salah input jumlah barang',
];

function getPaymentMeta(method: PaymentMethod): {
  label: string;
  icon: MaterialIconName;
} {
  if (method === PaymentMethod.TRANSFER) {
    return { label: 'Transfer Bank', icon: 'account-balance' };
  }
  if (method === PaymentMethod.QRIS) {
    return { label: 'QRIS', icon: 'qr-code-2' };
  }
  return { label: 'Tunai', icon: 'payments' };
}

export function TransactionDetailScreen() {
  const route = useRoute<DetailRoute>();
  const queryClient = useQueryClient();
  const { user, isOwner } = useAuth();
  const { transactionId } = route.params;

  const [showCancelModal, setShowCancelModal] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const detailQuery = useQuery({
    queryKey: ['transaction', transactionId],
    queryFn: () => transactionsApi.getById(transactionId),
  });

  const cancelMutation = useMutation({
    mutationFn: () =>
      transactionsApi.cancel(
        transactionId,
        { reason: cancelReason.trim() },
        user,
      ),
    onSuccess: () => {
      setShowCancelModal(false);
      setConfirmStep(false);
      setCancelReason('');
      setCancelError(null);
      setShowSuccessModal(true);

      void queryClient.invalidateQueries({
        queryKey: ['transaction', transactionId],
      });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({
        queryKey: ['dashboard-weekly-sales'],
      });
    },
    onError: (err) => {
      setConfirmStep(false);
      setCancelError(
        getFriendlyErrorMessage(err, 'Gagal membatalkan transaksi.'),
      );
    },
  });

  const tx = detailQuery.data;

  const totalQty = useMemo(
    () => (tx?.items ?? []).reduce((sum, item) => sum + item.quantity, 0),
    [tx?.items],
  );

  if (detailQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat detail transaksi..." />
      </ScreenContainer>
    );
  }

  if (detailQuery.isError || !tx) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(
            detailQuery.error,
            'Gagal memuat detail transaksi',
          )}
          onRetry={() => void detailQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const isCancelled = tx.status === TransactionStatus.DIBATALKAN;
  const canCancel = isOwner && tx.status === TransactionStatus.SELESAI;
  const payment = getPaymentMeta(tx.paymentMethod);
  const trimmedReason = cancelReason.trim();

  const handleOpenCancelModal = () => {
    setCancelError(null);
    setConfirmStep(false);
    setShowCancelModal(true);
  };

  const handleCloseCancelModal = () => {
    if (cancelMutation.isPending) return;
    setShowCancelModal(false);
    setConfirmStep(false);
    setCancelError(null);
  };

  const handleProceedConfirm = () => {
    setCancelError(null);
    if (trimmedReason.length < 5) {
      setCancelError('Alasan pembatalan wajib diisi minimal 5 karakter.');
      return;
    }
    setConfirmStep(true);
  };

  const handleExecuteCancel = () => {
    if (cancelMutation.isPending) return;
    cancelMutation.mutate();
  };

  return (
    <ScreenContainer>
      {/* Hero Receipt Banner */}
      <View
        style={[
          styles.heroCard,
          isCancelled ? styles.heroCardCancelled : styles.heroCardCompleted,
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroBadge}>
            <MaterialIcons
              name={isCancelled ? 'cancel' : 'verified'}
              size={14}
              color={colors.white}
            />
            <Text style={styles.heroBadgeText}>
              {isCancelled ? 'Nota Dibatalkan' : 'Nota Penjualan'}
            </Text>
          </View>
          <TransactionStatusBadge status={tx.status} />
        </View>

        <Text style={styles.heroTrxNumber}>{tx.transactionNumber}</Text>

        <View style={styles.heroDateRow}>
          <MaterialIcons
            name="schedule"
            size={14}
            color="rgba(255,255,255,0.78)"
          />
          <Text style={styles.heroDateText}>
            {formatDateTimeWib(tx.transactionDate)}
          </Text>
        </View>

        <View style={styles.heroBottomRow}>
          <View>
            <Text style={styles.heroAmountLabel}>
              {isCancelled ? 'Total Sebelum Batal' : 'Total Pembayaran'}
            </Text>
            <Text
              style={[
                styles.heroAmountValue,
                isCancelled && styles.heroAmountStrike,
              ]}
            >
              {formatRupiah(tx.totalAmount)}
            </Text>
          </View>
          <View style={styles.heroPayPill}>
            <MaterialIcons name={payment.icon} size={15} color={colors.white} />
            <Text style={styles.heroPayText}>{payment.label}</Text>
          </View>
        </View>
      </View>

      {/* Cancellation Audit Card (shown only when DIBATALKAN) */}
      {isCancelled ? (
        <View style={[styles.sectionCard, styles.cancelledCardBorder]}>
          <View
            style={[styles.leftAccentBar, { backgroundColor: colors.danger }]}
          />
          <View style={styles.sectionBody}>
            <View style={styles.sectionHeader}>
              <View style={styles.iconBoxDanger}>
                <MaterialIcons name="cancel" size={18} color={colors.danger} />
              </View>
              <View style={styles.flexOne}>
                <Text style={[styles.sectionTitle, { color: colors.danger }]}>
                  Informasi Pembatalan
                </Text>
                <Text style={styles.sectionSub}>
                  Stok barang otomatis dikembalikan ke gudang
                </Text>
              </View>
            </View>

            <View style={styles.cancelReasonBox}>
              <Text style={styles.cancelReasonCaption}>Alasan Pembatalan</Text>
              <Text style={styles.cancelReasonValue}>
                {tx.cancelReason ?? '-'}
              </Text>
            </View>

            <View style={styles.auditMetaGrid}>
              <View style={styles.auditMetaItem}>
                <Text style={styles.auditMetaLabel}>Dibatalkan Oleh</Text>
                <Text style={styles.auditMetaValue}>
                  {tx.cancelledBy?.name ?? tx.cancelledBy?.id ?? '-'}
                </Text>
              </View>
              {tx.cancelledAt ? (
                <View style={styles.auditMetaItem}>
                  <Text style={styles.auditMetaLabel}>Waktu Pembatalan</Text>
                  <Text style={styles.auditMetaValue}>
                    {formatDateTimeWib(tx.cancelledAt)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      ) : null}

      {/* SECTION 1: INFORMASI TRANSAKSI */}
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
                name="receipt-long"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.sectionTitle}>Informasi Transaksi</Text>
              <Text style={styles.sectionSub}>
                Ringkasan data pencatatan kasir
              </Text>
            </View>
          </View>

          <View style={styles.infoList}>
            <View style={styles.infoItemRow}>
              <View style={styles.infoItemIcon}>
                <MaterialIcons
                  name="person-outline"
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoItemLabel}>Dicatat Oleh</Text>
                <Text style={styles.infoItemValue}>
                  {tx.createdBy?.name ?? '-'}
                </Text>
              </View>
            </View>

            <View style={styles.infoItemRow}>
              <View style={styles.infoItemIcon}>
                <MaterialIcons
                  name={payment.icon}
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoItemLabel}>Metode Pembayaran</Text>
                <Text style={styles.infoItemValue}>{payment.label}</Text>
              </View>
            </View>

            <View style={[styles.infoItemRow, styles.infoItemRowLast]}>
              <View style={styles.infoItemIcon}>
                <MaterialIcons
                  name="shopping-bag"
                  size={17}
                  color={colors.primaryHero}
                />
              </View>
              <View style={styles.flexOne}>
                <Text style={styles.infoItemLabel}>Total Barang</Text>
                <Text style={styles.infoItemValue}>
                  {totalQty} unit ({(tx.items ?? []).length} jenis barang)
                </Text>
              </View>
            </View>
          </View>
        </View>
      </View>

      {/* SECTION 2: RINCIAN BARANG & PEMBAYARAN */}
      <View style={styles.sectionCard}>
        <View
          style={[styles.leftAccentBar, { backgroundColor: colors.primary }]}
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
              <View>
                <Text style={styles.sectionTitle}>Rincian Barang</Text>
                <Text style={styles.sectionSub}>
                  Harga tersimpan saat transaksi dibuat
                </Text>
              </View>
            </View>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>
                {(tx.items ?? []).length} item
              </Text>
            </View>
          </View>

          <View style={styles.itemsList}>
            {(tx.items ?? []).map((item, idx) => (
              <View
                key={item.id ?? `${item.productId}-${idx}`}
                style={[styles.itemRow, idx === 0 && styles.itemRowFirst]}
              >
                <View style={styles.itemQtyBadge}>
                  <Text style={styles.itemQtyText}>{item.quantity}x</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.itemName}>{item.itemName}</Text>
                  <Text style={styles.itemMeta}>
                    @ {formatRupiah(item.unitPrice)}
                  </Text>
                </View>
                <Text style={styles.itemSubtotal}>
                  {formatRupiah(item.subtotal)}
                </Text>
              </View>
            ))}
          </View>

          <View style={styles.summaryBox}>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Subtotal</Text>
              <Text style={styles.summaryValue}>
                {formatRupiah(tx.subtotal)}
              </Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Diskon</Text>
              <Text
                style={[
                  styles.summaryValue,
                  tx.discount > 0 && { color: colors.warning },
                ]}
              >
                - {formatRupiah(tx.discount)}
              </Text>
            </View>
            <View style={[styles.summaryRow, styles.summaryTotalRow]}>
              <Text style={styles.summaryTotalLabel}>Total Pembayaran</Text>
              <Text
                style={[
                  styles.summaryTotalValue,
                  isCancelled && styles.cancelledAmountText,
                ]}
              >
                {formatRupiah(tx.totalAmount)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* SECTION 3: PEMBATALAN TRANSAKSI (KHUSUS OWNER) */}
      {canCancel ? (
        <View style={[styles.sectionCard, styles.dangerZoneCard]}>
          <View
            style={[styles.leftAccentBar, { backgroundColor: colors.danger }]}
          />
          <View style={styles.sectionBody}>
            <View style={styles.sectionHeaderBetween}>
              <View style={styles.sectionHeaderLeft}>
                <View style={styles.iconBoxDanger}>
                  <MaterialIcons
                    name="gpp-maybe"
                    size={18}
                    color={colors.danger}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.sectionTitle}>Pembatalan Transaksi</Text>
                  <Text style={styles.sectionSub}>
                    Khusus Owner • Hanya bisa dilakukan 1 kali
                  </Text>
                </View>
              </View>
              <View style={styles.ownerPill}>
                <Text style={styles.ownerPillText}>Owner</Text>
              </View>
            </View>

            <Text style={styles.dangerNotice}>
              Membatalkan transaksi akan mengubah status menjadi DIBATALKAN dan
              mengembalikan seluruh stok barang ke inventaris secara otomatis.
            </Text>

            <AppButton
              title="Batalkan Transaksi"
              variant="danger"
              onPress={handleOpenCancelModal}
            />
          </View>
        </View>
      ) : null}

      {/* MODAL DIALOG PEMBATALAN (OWNER) */}
      <Modal
        visible={showCancelModal}
        transparent
        animationType="fade"
        onRequestClose={handleCloseCancelModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalIconDanger}>
                <MaterialIcons
                  name={confirmStep ? 'warning' : 'cancel'}
                  size={28}
                  color={colors.danger}
                />
              </View>

              <Text style={styles.modalTitle}>
                {confirmStep
                  ? 'Konfirmasi Akhir Pembatalan'
                  : 'Batalkan Transaksi?'}
              </Text>
              <Text style={styles.modalSubtitle}>
                {confirmStep
                  ? 'Pastikan data di bawah sudah benar. Aksi ini permanen dan tidak bisa diulang.'
                  : 'Masukkan alasan pembatalan untuk catatan audit bengkel.'}
              </Text>

              {/* Ringkasan Nota di dalam Dialog */}
              <View style={styles.modalSummaryBox}>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>No. Transaksi</Text>
                  <Text style={styles.modalSummaryValue}>
                    {tx.transactionNumber}
                  </Text>
                </View>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>Total Nota</Text>
                  <Text style={styles.modalSummaryValue}>
                    {formatRupiah(tx.totalAmount)}
                  </Text>
                </View>
                <View style={styles.modalSummaryRow}>
                  <Text style={styles.modalSummaryLabel}>Stok Kembali</Text>
                  <Text style={[styles.modalSummaryValue, { color: colors.success }]}>
                    +{totalQty} unit barang
                  </Text>
                </View>
                {confirmStep ? (
                  <View style={styles.modalReasonPreview}>
                    <Text style={styles.modalSummaryLabel}>Alasan:</Text>
                    <Text style={styles.modalReasonPreviewText}>
                      {trimmedReason}
                    </Text>
                  </View>
                ) : null}
              </View>

              {cancelError ? (
                <View style={styles.modalErrorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={styles.modalErrorText}>{cancelError}</Text>
                </View>
              ) : null}

              {!confirmStep ? (
                <View style={styles.reasonSection}>
                  <Text style={styles.reasonLabel}>
                    Pilih Alasan Cepat (Opsional)
                  </Text>
                  <View style={styles.quickReasonWrap}>
                    {QUICK_CANCEL_REASONS.map((preset) => {
                      const active = cancelReason === preset;
                      return (
                        <TouchableOpacity
                          key={preset}
                          style={[
                            styles.quickReasonChip,
                            active && styles.quickReasonChipActive,
                          ]}
                          onPress={() => {
                            setCancelReason(preset);
                            setCancelError(null);
                          }}
                        >
                          <Text
                            style={[
                              styles.quickReasonText,
                              active && styles.quickReasonTextActive,
                            ]}
                          >
                            {preset}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <View style={styles.reasonLabelRow}>
                    <Text style={styles.reasonLabel}>
                      Alasan Pembatalan <Text style={{ color: colors.danger }}>*</Text>
                    </Text>
                    <Text
                      style={[
                        styles.charCounter,
                        trimmedReason.length >= 5 && { color: colors.success },
                      ]}
                    >
                      {trimmedReason.length}/5 min.
                    </Text>
                  </View>

                  <TextInput
                    style={[
                      styles.reasonInput,
                      cancelError ? styles.reasonInputError : null,
                    ]}
                    placeholder="Contoh: Pelanggan salah memilih suku cadang..."
                    placeholderTextColor={colors.textMuted}
                    value={cancelReason}
                    onChangeText={(text) => {
                      setCancelReason(text);
                      if (cancelError) setCancelError(null);
                    }}
                    multiline
                    numberOfLines={3}
                    textAlignVertical="top"
                  />

                  <View style={styles.modalBtnRow}>
                    <View style={styles.flexOne}>
                      <AppButton
                        title="Tutup"
                        variant="outline"
                        onPress={handleCloseCancelModal}
                      />
                    </View>
                    <View style={styles.flexOne}>
                      <AppButton
                        title="Lanjut"
                        variant="danger"
                        onPress={handleProceedConfirm}
                      />
                    </View>
                  </View>
                </View>
              ) : (
                <View style={styles.modalBtnRow}>
                  <View style={styles.flexOne}>
                    <AppButton
                      title="Kembali"
                      variant="outline"
                      disabled={cancelMutation.isPending}
                      onPress={() => setConfirmStep(false)}
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <AppButton
                      title="Ya, Batalkan"
                      variant="danger"
                      loading={cancelMutation.isPending}
                      onPress={handleExecuteCancel}
                    />
                  </View>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL SUKSES PEMBATALAN */}
      <Modal
        visible={showSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSuccessModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconSuccess}>
              <MaterialIcons
                name="check-circle"
                size={30}
                color={colors.success}
              />
            </View>
            <Text style={styles.modalTitle}>Transaksi Dibatalkan</Text>
            <Text style={styles.modalSubtitle}>
              Status nota {tx.transactionNumber} berubah menjadi DIBATALKAN dan
              stok sebanyak {totalQty} unit barang sudah dikembalikan ke gudang.
            </Text>
            <View style={styles.successBtnWrap}>
              <AppButton
                title="Mengerti"
                onPress={() => setShowSuccessModal(false)}
              />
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
  heroCardCompleted: {
    backgroundColor: colors.primaryHero,
  },
  heroCardCancelled: {
    backgroundColor: colors.primaryContainer,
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
  heroTrxNumber: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: 0.3,
    marginTop: 2,
  },
  heroDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  heroDateText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.82)',
    fontWeight: '500',
  },
  heroBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroAmountLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.75)',
  },
  heroAmountValue: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.3,
    marginTop: 2,
  },
  heroAmountStrike: {
    textDecorationLine: 'line-through',
    opacity: 0.72,
  },
  heroPayPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
  heroPayText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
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
  cancelledCardBorder: {
    borderColor: colors.dangerLight,
    backgroundColor: '#fffafa',
  },
  dangerZoneCard: {
    borderColor: colors.dangerLight,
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
  iconBoxPrimary: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxDanger: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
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
  countPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  countPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  ownerPill: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  ownerPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  cancelReasonBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: 4,
  },
  cancelReasonCaption: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.danger,
  },
  cancelReasonValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 20,
  },
  auditMetaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  auditMetaItem: {
    minWidth: '42%',
    flex: 1,
    gap: 2,
  },
  auditMetaLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  auditMetaValue: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  infoList: {
    gap: 0,
  },
  infoItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  infoItemRowLast: {
    borderBottomWidth: 0,
    paddingBottom: 0,
  },
  infoItemIcon: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoItemLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textMuted,
  },
  infoItemValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginTop: 1,
  },
  flexOne: {
    flex: 1,
  },
  itemsList: {
    gap: 0,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  itemRowFirst: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  itemQtyBadge: {
    minWidth: 34,
    height: 30,
    paddingHorizontal: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemQtyText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryIndigo,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  itemMeta: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemSubtotal: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  summaryBox: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryLabel: {
    ...typography.caption,
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  summaryTotalRow: {
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  summaryTotalLabel: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  summaryTotalValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  cancelledAmountText: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  dangerNotice: {
    ...typography.caption,
    lineHeight: 19,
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
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  modalIconDanger: {
    width: 54,
    height: 54,
    borderRadius: radius.full,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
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
    gap: 6,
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
    color: colors.textSecondary,
    fontWeight: '600',
  },
  modalSummaryValue: {
    fontSize: 13,
    color: colors.text,
    fontWeight: '800',
  },
  modalReasonPreview: {
    marginTop: 4,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 2,
  },
  modalReasonPreviewText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
    lineHeight: 18,
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  modalErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  reasonSection: {
    gap: spacing.sm,
  },
  reasonLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  reasonLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  charCounter: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  quickReasonWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickReasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  quickReasonChipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  quickReasonText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  quickReasonTextActive: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  reasonInput: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 14,
    color: colors.text,
    minHeight: 84,
  },
  reasonInputError: {
    borderColor: colors.danger,
    backgroundColor: '#fff5f5',
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  successBtnWrap: {
    marginTop: spacing.xs,
  },
});
