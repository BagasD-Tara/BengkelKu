import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import {
  PaymentMethod,
  Transaction,
  TransactionStatus,
} from '@bengkelku/shared';
import { transactionsApi } from '../api/transactions.api';
import {
  AppCard,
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
type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function getWibYmd(offsetDays = 0): string {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 86400000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

const DATE_PRESETS: Array<{ label: string; value: DatePreset }> = [
  { label: 'Semua Tanggal', value: 'ALL' },
  { label: 'Hari Ini', value: 'TODAY' },
  { label: '7 Hari', value: 'LAST_7_DAYS' },
  { label: 'Custom', value: 'CUSTOM' },
];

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
  icon?: MaterialIconName;
}> = [
  { label: 'Semua Bayar', value: undefined },
  { label: 'Tunai', value: PaymentMethod.TUNAI, icon: 'payments' },
  { label: 'Transfer', value: PaymentMethod.TRANSFER, icon: 'account-balance' },
  { label: 'QRIS', value: PaymentMethod.QRIS, icon: 'qr-code-2' },
];

function getPaymentMeta(method: PaymentMethod): {
  label: string;
  icon: MaterialIconName;
} {
  if (method === PaymentMethod.TRANSFER) {
    return { label: 'Transfer', icon: 'account-balance' };
  }
  if (method === PaymentMethod.QRIS) {
    return { label: 'QRIS', icon: 'qr-code-2' };
  }
  return { label: 'Tunai', icon: 'payments' };
}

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

  const customDateInvalid =
    datePreset === 'CUSTOM' &&
    ((customStart.trim().length > 0 && !DATE_REGEX.test(customStart.trim())) ||
      (customEnd.trim().length > 0 && !DATE_REGEX.test(customEnd.trim())));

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

  const pageStats = useMemo(() => {
    let completedCount = 0;
    let cancelledCount = 0;
    let completedAmount = 0;

    for (const tx of transactions) {
      if (tx.status === TransactionStatus.DIBATALKAN) {
        cancelledCount += 1;
      } else {
        completedCount += 1;
        completedAmount += tx.totalAmount;
      }
    }

    return { completedCount, cancelledCount, completedAmount };
  }, [transactions]);

  const hasActiveFilter =
    searchInput.trim().length > 0 ||
    status !== undefined ||
    paymentMethod !== undefined ||
    datePreset !== 'ALL';

  const activePeriodLabel =
    datePreset === 'TODAY'
      ? 'Hari Ini'
      : datePreset === 'LAST_7_DAYS'
        ? '7 Hari Terakhir'
        : datePreset === 'CUSTOM'
          ? 'Rentang Custom'
          : 'Semua Periode';

  const handleResetFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setStatus(undefined);
    setPaymentMethod(undefined);
    setDatePreset('ALL');
    setPage(1);
  };

  const renderTransactionCard = ({ item }: { item: Transaction }) => {
    const isCancelled = item.status === TransactionStatus.DIBATALKAN;
    const totalQty = (item.items ?? []).reduce((s, i) => s + i.quantity, 0);
    const payment = getPaymentMeta(item.paymentMethod);

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        onPress={() =>
          navigation.navigate('TransactionDetail', { transactionId: item.id })
        }
        style={styles.txCardOuter}
      >
        <View
          style={[
            styles.txAccentBar,
            {
              backgroundColor: isCancelled
                ? colors.danger
                : colors.primaryIndigo,
            },
          ]}
        />
        <View style={styles.txCardBody}>
          {/* Top Row: Icon + TRX Number + Date + Status */}
          <View style={styles.cardTopRow}>
            <View
              style={[
                styles.txIconBox,
                isCancelled ? styles.txIconBoxCancelled : styles.txIconBoxOk,
              ]}
            >
              <MaterialIcons
                name={isCancelled ? 'receipt' : 'receipt-long'}
                size={20}
                color={isCancelled ? colors.danger : colors.primaryHero}
              />
            </View>

            <View style={styles.flexOne}>
              <Text style={styles.trxNumber} numberOfLines={1}>
                {item.transactionNumber}
              </Text>
              <View style={styles.dateRow}>
                <MaterialIcons
                  name="schedule"
                  size={13}
                  color={colors.textMuted}
                />
                <Text style={styles.trxDate}>
                  {formatDateTimeWib(item.transactionDate)}
                </Text>
              </View>
            </View>

            <TransactionStatusBadge status={item.status} />
          </View>

          {/* Middle Meta Chips */}
          <View style={styles.metaRow}>
            <View style={styles.paymentPill}>
              <MaterialIcons
                name={payment.icon}
                size={13}
                color={colors.primaryIndigo}
              />
              <Text style={styles.paymentPillText}>{payment.label}</Text>
            </View>

            <View style={styles.metaDotPill}>
              <MaterialIcons
                name="shopping-bag"
                size={13}
                color={colors.textSecondary}
              />
              <Text style={styles.metaText}>{totalQty} item</Text>
            </View>

            <View style={styles.metaDotPill}>
              <MaterialIcons
                name="person-outline"
                size={13}
                color={colors.textSecondary}
              />
              <Text style={styles.metaText} numberOfLines={1}>
                {item.createdBy?.name ?? '-'}
              </Text>
            </View>

            {item.discount > 0 ? (
              <View style={styles.discountPill}>
                <Text style={styles.discountPillText}>
                  Diskon -{formatRupiah(item.discount)}
                </Text>
              </View>
            ) : null}
          </View>

          {/* Bottom Amount & Detail Cue */}
          <View style={styles.cardBottomRow}>
            <Text style={styles.amountCaption}>
              {isCancelled ? 'Transaksi Dibatalkan' : 'Total Pembayaran'}
            </Text>
            <View style={styles.amountRight}>
              <Text
                style={[
                  styles.totalAmount,
                  isCancelled && styles.cancelledAmount,
                ]}
              >
                {formatRupiah(item.totalAmount)}
              </Text>
              <MaterialIcons
                name="chevron-right"
                size={20}
                color={colors.textMuted}
              />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderPageButtons = () => {
    if (!meta || meta.totalPages <= 1) return null;

    const pages: number[] = [];
    const startPage = Math.max(1, page - 1);
    const endPage = Math.min(meta.totalPages, page + 1);
    for (let p = startPage; p <= endPage; p += 1) {
      pages.push(p);
    }

    const from = (meta.page - 1) * meta.limit + 1;
    const to = Math.min(meta.page * meta.limit, meta.total);

    return (
      <AppCard style={styles.paginationCard}>
        <Text style={styles.paginationSummary}>
          Menampilkan <Text style={styles.boldText}>{from} - {to}</Text> dari{' '}
          <Text style={styles.boldText}>{meta.total} transaksi</Text>
        </Text>
        <View style={styles.paginationControls}>
          <TouchableOpacity
            disabled={page <= 1}
            onPress={() => setPage((p) => Math.max(1, p - 1))}
            style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
            accessibilityLabel="Halaman sebelumnya"
          >
            <MaterialIcons
              name="chevron-left"
              size={20}
              color={page <= 1 ? colors.textMuted : colors.text}
            />
          </TouchableOpacity>

          {pages.map((p) => {
            const active = p === page;
            return (
              <TouchableOpacity
                key={p}
                onPress={() => setPage(p)}
                style={[styles.pageBtn, active && styles.pageBtnActive]}
              >
                <Text
                  style={[
                    styles.pageBtnText,
                    active && styles.pageBtnTextActive,
                  ]}
                >
                  {p}
                </Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            disabled={page >= meta.totalPages}
            onPress={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
            style={[
              styles.pageBtn,
              page >= meta.totalPages && styles.pageBtnDisabled,
            ]}
            accessibilityLabel="Halaman berikutnya"
          >
            <MaterialIcons
              name="chevron-right"
              size={20}
              color={page >= meta.totalPages ? colors.textMuted : colors.text}
            />
          </TouchableOpacity>
        </View>
      </AppCard>
    );
  };

  const listHeader = (
    <View style={styles.headerContainer}>
      {/* Page Intro */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons
              name="receipt-long"
              size={13}
              color={colors.primary}
            />
            <Text style={styles.introPillPrimaryText}>Riwayat Penjualan</Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>{activePeriodLabel}</Text>
          </View>
        </View>

        <Text style={styles.pageTitle}>Riwayat Transaksi</Text>
        <Text style={styles.pageSubtitle}>
          Cari nomor nota, filter tanggal atau metode bayar, dan tap transaksi
          untuk melihat detail lengkap.
        </Text>
      </View>

      {/* 2-Column Summary Strip */}
      <View style={styles.statsRow}>
        <View style={styles.heroStatCard}>
          <View style={styles.statTopRow}>
            <View style={styles.heroStatIcon}>
              <MaterialIcons name="receipt" size={16} color={colors.white} />
            </View>
            <Text style={styles.heroStatBadge}>{activePeriodLabel}</Text>
          </View>
          <Text style={styles.heroStatLabel}>Total Ditemukan</Text>
          <Text style={styles.heroStatValue}>
            {meta?.total ?? transactions.length}{' '}
            <Text style={styles.heroStatUnit}>Trx</Text>
          </Text>
        </View>

        <View style={styles.lightStatCard}>
          <View style={styles.statTopRow}>
            <View style={styles.lightStatIcon}>
              <MaterialIcons
                name="payments"
                size={16}
                color={colors.success}
              />
            </View>
            <View style={styles.statBreakdownBadge}>
              <Text style={styles.statBreakdownText}>
                {pageStats.completedCount} OK
                {pageStats.cancelledCount > 0
                  ? ` • ${pageStats.cancelledCount} Batal`
                  : ''}
              </Text>
            </View>
          </View>
          <Text style={styles.lightStatLabel}>Nominal (Hal. Ini)</Text>
          <Text
            style={styles.lightStatValue}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {formatRupiah(pageStats.completedAmount)}
          </Text>
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <MaterialIcons name="search" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari nomor transaksi (mis. TRX-...)..."
          placeholderTextColor={colors.textMuted}
          value={searchInput}
          onChangeText={setSearchInput}
          autoCapitalize="characters"
          autoCorrect={false}
        />
        {searchInput.length > 0 ? (
          <TouchableOpacity
            onPress={() => setSearchInput('')}
            hitSlop={8}
            accessibilityLabel="Hapus pencarian"
          >
            <MaterialIcons name="cancel" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Date Preset Filter Chips */}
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
              <MaterialIcons
                name="calendar-today"
                size={13}
                color={active ? colors.white : colors.textSecondary}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {preset.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Custom Date Range Card */}
      {datePreset === 'CUSTOM' ? (
        <View style={styles.customDateCard}>
          <View style={styles.customDateRow}>
            <View style={styles.flexOne}>
              <Text style={styles.customDateLabel}>Dari Tanggal</Text>
              <TextInput
                style={styles.customDateInput}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={customStart}
                onChangeText={(t) => {
                  setCustomStart(t);
                  setPage(1);
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.customDateLabel}>Sampai Tanggal</Text>
              <TextInput
                style={styles.customDateInput}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={customEnd}
                onChangeText={(t) => {
                  setCustomEnd(t);
                  setPage(1);
                }}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>
          {customDateInvalid ? (
            <Text style={styles.dateErrorText}>
              Gunakan format tanggal YYYY-MM-DD (contoh: 2026-12-01).
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Status Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {STATUS_FILTERS.map((f) => {
          const active = status === f.value;
          const isCancelFilter =
            active && f.value === TransactionStatus.DIBATALKAN;
          const isDoneFilter = active && f.value === TransactionStatus.SELESAI;
          return (
            <TouchableOpacity
              key={f.label}
              style={[
                styles.chip,
                active && styles.chipActive,
                isDoneFilter && styles.chipSuccessActive,
                isCancelFilter && styles.chipDangerActive,
              ]}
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

        <View style={styles.chipDivider} />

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
              {f.icon ? (
                <MaterialIcons
                  name={f.icon}
                  size={14}
                  color={active ? colors.white : colors.textSecondary}
                />
              ) : null}
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Section Heading + Reset */}
      <View style={styles.sectionHeaderRow}>
        <View>
          <Text style={styles.sectionTitle}>Daftar Nota Transaksi</Text>
          {meta ? (
            <Text style={styles.sectionCount}>
              Menampilkan {transactions.length} dari {meta.total} transaksi
            </Text>
          ) : null}
        </View>

        {hasActiveFilter ? (
          <TouchableOpacity
            style={styles.resetBtn}
            onPress={handleResetFilters}
          >
            <MaterialIcons
              name="restart-alt"
              size={15}
              color={colors.primary}
            />
            <Text style={styles.resetBtnText}>Reset Filter</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {transactionsQuery.isLoading && transactions.length === 0 ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {listHeader}
          <View style={styles.stateWrap}>
            <LoadingView message="Memuat riwayat transaksi..." />
          </View>
        </ScrollView>
      ) : transactionsQuery.isError ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {listHeader}
          <View style={styles.stateWrap}>
            <ErrorView
              message={getFriendlyErrorMessage(
                transactionsQuery.error,
                'Gagal memuat riwayat transaksi',
              )}
              onRetry={() => void transactionsQuery.refetch()}
            />
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={transactions}
          keyExtractor={(item) => item.id}
          renderItem={renderTransactionCard}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View style={styles.stateWrap}>
              <EmptyView
                title="Belum ada transaksi"
                description={
                  hasActiveFilter
                    ? 'Tidak ada transaksi yang cocok dengan filter saat ini.'
                    : 'Transaksi penjualan yang selesai akan muncul di sini.'
                }
                actionLabel={hasActiveFilter ? 'Reset Filter' : undefined}
                onAction={hasActiveFilter ? handleResetFilters : undefined}
              />
            </View>
          }
          ListFooterComponent={renderPageButtons() ?? undefined}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={transactionsQuery.isRefetching}
              onRefresh={() => void transactionsQuery.refetch()}
              tintColor={colors.primary}
            />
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
  listContent: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  headerContainer: {
    gap: spacing.md,
    marginBottom: spacing.xs,
  },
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
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  heroStatCard: {
    flex: 1,
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 3,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  heroStatIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatBadge: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255,255,255,0.9)',
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  heroStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
    marginTop: 2,
  },
  heroStatValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.3,
  },
  heroStatUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  lightStatCard: {
    flex: 1.25,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  lightStatIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statBreakdownBadge: {
    backgroundColor: colors.successLight,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  statBreakdownText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  lightStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  lightStatValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.3,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 46,
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
    paddingVertical: spacing.sm,
  },
  chipRow: {
    gap: spacing.xs,
    alignItems: 'center',
  },
  chipDivider: {
    width: 1,
    height: 20,
    backgroundColor: colors.border,
    marginHorizontal: 4,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipSuccessActive: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  chipDangerActive: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.white,
  },
  customDateCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing.xs,
  },
  customDateRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  customDateLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 4,
  },
  customDateInput: {
    backgroundColor: colors.surfaceLow,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    fontSize: 13,
    fontWeight: '600',
    color: colors.text,
  },
  dateErrorText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.danger,
    marginTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  sectionCount: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.primaryLight,
  },
  resetBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  txCardOuter: {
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
  txAccentBar: {
    width: 4,
  },
  txCardBody: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  txIconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txIconBoxOk: {
    backgroundColor: colors.surfaceMuted,
  },
  txIconBoxCancelled: {
    backgroundColor: colors.dangerLight,
  },
  flexOne: {
    flex: 1,
  },
  trxNumber: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: 0.2,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  trxDate: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  paymentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
  },
  paymentPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  metaDotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    maxWidth: 160,
  },
  metaText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  discountPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.full,
    backgroundColor: colors.warningLight,
  },
  discountPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.warning,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  amountCaption: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  amountRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  cancelledAmount: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  stateWrap: {
    paddingVertical: spacing.xl,
  },
  paginationCard: {
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  paginationSummary: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  boldText: {
    fontWeight: '700',
    color: colors.text,
  },
  paginationControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  pageBtn: {
    minWidth: 36,
    height: 36,
    paddingHorizontal: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnActive: {
    backgroundColor: colors.primary,
  },
  pageBtnDisabled: {
    opacity: 0.45,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  pageBtnTextActive: {
    color: colors.white,
  },
});
