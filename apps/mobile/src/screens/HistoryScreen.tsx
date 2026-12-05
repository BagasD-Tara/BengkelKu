import React, { useEffect, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import {
  PaymentMethod,
  Transaction,
  TransactionStatus,
} from '@bengkelku/shared';
import { transactionsApi } from '../api/transactions.api';
import {
  AppButton,
  AppCard,
  AppInput,
  Badge,
  EmptyView,
  ErrorView,
  LoadingView,
  TransactionStatusBadge,
} from '../components';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

type DatePreset = 'ALL' | 'TODAY' | 'LAST_7_DAYS' | 'CUSTOM';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function getWibYmd(offsetDays = 0): string {
  const now = new Date();
  const wibMs = now.getTime() + (7 * 60 * 60 * 1000) + offsetDays * 86400000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

const STATUS_FILTERS: Array<{
  label: string;
  value: TransactionStatus | undefined;
}> = [
  { label: 'Semua Status', value: undefined },
  { label: 'Selesai', value: TransactionStatus.SELESAI },
  { label: 'Dibatalkan', value: TransactionStatus.DIBATALKAN },
];

const PAYMENT_FILTERS: Array<{
  label: string;
  value: PaymentMethod | undefined;
}> = [
  { label: 'Semua Bayar', value: undefined },
  { label: 'Tunai', value: PaymentMethod.TUNAI },
  { label: 'Transfer', value: PaymentMethod.TRANSFER },
  { label: 'QRIS', value: PaymentMethod.QRIS },
];

const DATE_PRESETS: Array<{ label: string; value: DatePreset }> = [
  { label: 'Semua Tanggal', value: 'ALL' },
  { label: 'Hari Ini', value: 'TODAY' },
  { label: '7 Hari', value: 'LAST_7_DAYS' },
  { label: 'Custom', value: 'CUSTOM' },
];

export function HistoryScreen() {
  const navigation = useNavigation<NavProp>();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState<TransactionStatus | undefined>(undefined);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | undefined>(
    undefined,
  );
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [customStart, setCustomStart] = useState(getWibYmd(-7));
  const [customEnd, setCustomEnd] = useState(getWibYmd(0));
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  let startDate: string | undefined;
  let endDate: string | undefined;

  if (datePreset === 'TODAY') {
    const today = getWibYmd(0);
    startDate = today;
    endDate = today;
  } else if (datePreset === 'LAST_7_DAYS') {
    startDate = getWibYmd(-6);
    endDate = getWibYmd(0);
  } else if (datePreset === 'CUSTOM') {
    if (DATE_REGEX.test(customStart.trim())) {
      startDate = customStart.trim();
    }
    if (DATE_REGEX.test(customEnd.trim())) {
      endDate = customEnd.trim();
    }
  }

  const transactionsQuery = useQuery({
    queryKey: [
      'transactions',
      {
        page,
        search: debouncedSearch,
        status,
        paymentMethod,
        startDate,
        endDate,
      },
    ],
    queryFn: () =>
      transactionsApi.list({
        page,
        limit: 15,
        search: debouncedSearch,
        status,
        paymentMethod,
        startDate,
        endDate,
      }),
  });

  const transactions = transactionsQuery.data?.data ?? [];
  const meta = transactionsQuery.data?.meta;

  const renderItem = ({ item }: { item: Transaction }) => {
    const totalQty = (item.items ?? []).reduce((s, i) => s + i.quantity, 0);
    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() =>
          navigation.navigate('TransactionDetail', { transactionId: item.id })
        }
      >
        <AppCard style={styles.card}>
          <View style={styles.cardTopRow}>
            <View style={styles.flexOne}>
              <Text style={styles.trxNumber}>{item.transactionNumber}</Text>
              <Text style={styles.trxDate}>
                {formatDateTimeWib(item.transactionDate)}
              </Text>
            </View>
            <TransactionStatusBadge status={item.status} />
          </View>

          <View style={styles.cardBottomRow}>
            <View style={styles.metaLeft}>
              <Badge
                label={item.paymentMethod}
                bgColor={colors.surfaceMuted}
                textColor={colors.textSecondary}
              />
              <Text style={styles.itemCount}>
                {totalQty} item • {item.createdBy?.name ?? '-'}
              </Text>
            </View>
            <Text
              style={[
                styles.totalAmount,
                item.status === TransactionStatus.DIBATALKAN &&
                  styles.cancelledAmount,
              ]}
            >
              {formatRupiah(item.totalAmount)}
            </Text>
          </View>
        </AppCard>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topControls}>
        <AppInput
          placeholder="Cari nomor transaksi (mis. TRX-...)..."
          value={searchInput}
          onChangeText={setSearchInput}
          autoCapitalize="characters"
          autoCorrect={false}
          style={styles.searchInput}
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {DATE_PRESETS.map((preset) => {
            const active = datePreset === preset.value;
            return (
              <TouchableOpacity
                key={preset.value}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setDatePreset(preset.value);
                  setPage(1);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {preset.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {datePreset === 'CUSTOM' ? (
          <View style={styles.customDateRow}>
            <View style={styles.flexOne}>
              <AppInput
                label="Dari (YYYY-MM-DD)"
                placeholder="2026-11-01"
                value={customStart}
                onChangeText={(t) => {
                  setCustomStart(t);
                  setPage(1);
                }}
              />
            </View>
            <View style={styles.flexOne}>
              <AppInput
                label="Sampai (YYYY-MM-DD)"
                placeholder="2026-12-05"
                value={customEnd}
                onChangeText={(t) => {
                  setCustomEnd(t);
                  setPage(1);
                }}
              />
            </View>
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {STATUS_FILTERS.map((f) => {
            const active = status === f.value;
            return (
              <TouchableOpacity
                key={f.label}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setStatus(f.value);
                  setPage(1);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          {PAYMENT_FILTERS.map((f) => {
            const active = paymentMethod === f.value;
            return (
              <TouchableOpacity
                key={f.label}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setPaymentMethod(f.value);
                  setPage(1);
                }}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {transactionsQuery.isLoading ? (
        <LoadingView message="Memuat riwayat transaksi..." />
      ) : transactionsQuery.isError ? (
        <ErrorView
          message={getFriendlyErrorMessage(
            transactionsQuery.error,
            'Gagal memuat riwayat transaksi',
          )}
          onRetry={() => void transactionsQuery.refetch()}
        />
      ) : transactions.length === 0 ? (
        <EmptyView
          title="Belum ada transaksi"
          description="Transaksi yang sesuai filter belum ditemukan."
        />
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={transactionsQuery.isRefetching}
              onRefresh={() => void transactionsQuery.refetch()}
            />
          }
          ListFooterComponent={
            meta && meta.totalPages > 1 ? (
              <View style={styles.paginationRow}>
                <AppButton
                  title="Sebelumnya"
                  variant="outline"
                  fullWidth={false}
                  disabled={page <= 1}
                  onPress={() => setPage((p) => Math.max(1, p - 1))}
                />
                <Text style={styles.pageText}>
                  Hal {meta.page} / {meta.totalPages} ({meta.total})
                </Text>
                <AppButton
                  title="Berikutnya"
                  variant="outline"
                  fullWidth={false}
                  disabled={page >= meta.totalPages}
                  onPress={() =>
                    setPage((p) => Math.min(meta.totalPages, p + 1))
                  }
                />
              </View>
            ) : undefined
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  topControls: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.xs,
  },
  searchInput: {
    paddingVertical: spacing.xs,
  },
  customDateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  chipRow: {
    gap: spacing.xs,
    paddingBottom: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipText: {
    ...typography.small,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.primaryDark,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  card: {
    gap: spacing.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  trxNumber: {
    ...typography.subtitle,
  },
  trxDate: {
    ...typography.small,
    marginTop: 2,
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  metaLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  itemCount: {
    ...typography.small,
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  cancelledAmount: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  paginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  pageText: {
    ...typography.caption,
    fontWeight: '600',
  },
});

