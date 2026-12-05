import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { TransactionStatus } from '@bengkelku/shared';
import { transactionsApi } from '../api/transactions.api';
import {
  AppButton,
  AppCard,
  AppInput,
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

export function TransactionDetailScreen() {
  const route = useRoute<DetailRoute>();
  const queryClient = useQueryClient();
  const { user, isOwner } = useAuth();
  const { transactionId } = route.params;

  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState<string | null>(null);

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
      setShowCancelForm(false);
      setCancelReason('');
      setCancelError(null);

      void queryClient.invalidateQueries({
        queryKey: ['transaction', transactionId],
      });
      void queryClient.invalidateQueries({ queryKey: ['transactions'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['products-cashier'] });
      void queryClient.invalidateQueries({ queryKey: ['stock-movements'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });

      Alert.alert(
        'Transaksi Dibatalkan',
        'Status transaksi berubah menjadi DIBATALKAN dan stok barang sudah dikembalikan.',
      );
    },
    onError: (err) => {
      setCancelError(
        getFriendlyErrorMessage(err, 'Gagal membatalkan transaksi.'),
      );
    },
  });

  if (detailQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat detail transaksi..." />
      </ScreenContainer>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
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

  const tx = detailQuery.data;
  const canCancel = isOwner && tx.status === TransactionStatus.SELESAI;

  const handleConfirmCancel = () => {
    setCancelError(null);
    const trimmed = cancelReason.trim();
    if (trimmed.length < 5) {
      setCancelError('Alasan pembatalan wajib diisi minimal 5 karakter.');
      return;
    }

    Alert.alert(
      'Konfirmasi Pembatalan',
      `Batalkan transaksi ${tx.transactionNumber}?\nStok barang akan dikembalikan dan aksi ini tidak bisa diulang.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Ya, Batalkan',
          style: 'destructive',
          onPress: () => cancelMutation.mutate(),
        },
      ],
    );
  };

  return (
    <ScreenContainer>
      <AppCard>
        <View style={styles.headerRow}>
          <View style={styles.flexOne}>
            <Text style={styles.trxNumber}>{tx.transactionNumber}</Text>
            <Text style={styles.metaText}>
              {formatDateTimeWib(tx.transactionDate)}
            </Text>
          </View>
          <TransactionStatusBadge status={tx.status} />
        </View>

        <View style={styles.infoList}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Pencatat</Text>
            <Text style={styles.infoValue}>{tx.createdBy?.name ?? '-'}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Metode Bayar</Text>
            <Text style={styles.infoValue}>{tx.paymentMethod}</Text>
          </View>
        </View>
      </AppCard>

      {tx.status === TransactionStatus.DIBATALKAN ? (
        <AppCard style={styles.cancelledCard}>
          <Text style={styles.cancelledTitle}>Informasi Pembatalan</Text>
          <Text style={styles.cancelledText}>
            Alasan: {tx.cancelReason ?? '-'}
          </Text>
          <Text style={styles.cancelledText}>
            Dibatalkan oleh: {tx.cancelledBy?.name ?? tx.cancelledBy?.id ?? '-'}
          </Text>
          {tx.cancelledAt ? (
            <Text style={styles.cancelledText}>
              Waktu: {formatDateTimeWib(tx.cancelledAt)}
            </Text>
          ) : null}
        </AppCard>
      ) : null}

      <AppCard>
        <Text style={styles.sectionTitle}>Rincian Barang</Text>
        {(tx.items ?? []).map((item, idx) => (
          <View key={item.id ?? `${item.productId}-${idx}`} style={styles.itemRow}>
            <View style={styles.flexOne}>
              <Text style={styles.itemName}>{item.itemName}</Text>
              <Text style={styles.itemMeta}>
                {item.quantity} x {formatRupiah(item.unitPrice)}
              </Text>
            </View>
            <Text style={styles.itemSubtotal}>{formatRupiah(item.subtotal)}</Text>
          </View>
        ))}

        <View style={styles.totalsBox}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Subtotal</Text>
            <Text style={styles.infoValue}>{formatRupiah(tx.subtotal)}</Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Diskon</Text>
            <Text style={styles.infoValue}>- {formatRupiah(tx.discount)}</Text>
          </View>
          <View style={[styles.infoRow, styles.totalRow]}>
            <Text style={styles.totalLabel}>Total</Text>
            <Text style={styles.totalValue}>{formatRupiah(tx.totalAmount)}</Text>
          </View>
        </View>
      </AppCard>

      {canCancel ? (
        <AppCard>
          <Text style={styles.sectionTitle}>Pembatalan Transaksi (Owner)</Text>
          {!showCancelForm ? (
            <AppButton
              title="Batalkan Transaksi"
              variant="danger"
              onPress={() => setShowCancelForm(true)}
            />
          ) : (
            <View style={styles.cancelForm}>
              {cancelError ? (
                <View style={styles.errorBox}>
                  <Text style={styles.errorText}>{cancelError}</Text>
                </View>
              ) : null}
              <AppInput
                label="Alasan Pembatalan *"
                placeholder="Contoh: Pelanggan salah memilih barang (min. 5 karakter)"
                value={cancelReason}
                onChangeText={setCancelReason}
                multiline
              />
              <View style={styles.cancelBtnRow}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Tutup"
                    variant="outline"
                    disabled={cancelMutation.isPending}
                    onPress={() => {
                      setShowCancelForm(false);
                      setCancelError(null);
                    }}
                  />
                </View>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Konfirmasi Batal"
                    variant="danger"
                    loading={cancelMutation.isPending}
                    onPress={handleConfirmCancel}
                  />
                </View>
              </View>
            </View>
          )}
        </AppCard>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  flexOne: {
    flex: 1,
  },
  trxNumber: {
    ...typography.heading,
  },
  metaText: {
    ...typography.small,
    marginTop: 2,
  },
  infoList: {
    gap: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  infoLabel: {
    ...typography.caption,
  },
  infoValue: {
    ...typography.body,
    fontWeight: '600',
  },
  cancelledCard: {
    backgroundColor: colors.dangerLight,
    borderColor: colors.danger,
    gap: 4,
  },
  cancelledTitle: {
    ...typography.subtitle,
    color: colors.danger,
    marginBottom: 2,
  },
  cancelledText: {
    ...typography.caption,
    color: colors.text,
  },
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  itemName: {
    ...typography.body,
    fontWeight: '600',
  },
  itemMeta: {
    ...typography.small,
    marginTop: 2,
  },
  itemSubtotal: {
    ...typography.body,
    fontWeight: '700',
  },
  totalsBox: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  totalRow: {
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
    fontSize: 18,
    fontWeight: '800',
    color: colors.primary,
  },
  cancelForm: {
    gap: spacing.sm,
  },
  cancelBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  errorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
});

