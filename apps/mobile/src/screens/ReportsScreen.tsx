import React, { useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ReportPeriod } from '@bengkelku/shared';
import { reportsApi } from '../api/reports.api';
import {
  AppCard,
  AppInput,
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenContainer,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatRupiah } from '../utils/format';

type ReportTab = 'SALES' | 'TOP_PRODUCTS' | 'STOCK';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function getWibYmd(offsetDays = 0): string {
  const now = new Date();
  const wibMs = now.getTime() + 7 * 60 * 60 * 1000 + offsetDays * 86400000;
  return new Date(wibMs).toISOString().slice(0, 10);
}

const PERIOD_OPTIONS: Array<{ label: string; value: ReportPeriod }> = [
  { label: 'Hari Ini', value: ReportPeriod.TODAY },
  { label: '7 Hari', value: ReportPeriod.LAST_7_DAYS },
  { label: 'Bulan Ini', value: ReportPeriod.THIS_MONTH },
  { label: 'Custom', value: ReportPeriod.CUSTOM },
];

const TAB_OPTIONS: Array<{ label: string; value: ReportTab }> = [
  { label: 'Penjualan', value: 'SALES' },
  { label: 'Terlaris', value: 'TOP_PRODUCTS' },
  { label: 'Stok', value: 'STOCK' },
];

export function ReportsScreen() {
  const { isOwner } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>('SALES');
  const [period, setPeriod] = useState<ReportPeriod>(ReportPeriod.LAST_7_DAYS);
  const [startDate, setStartDate] = useState(getWibYmd(-6));
  const [endDate, setEndDate] = useState(getWibYmd(0));

  const isCustomValid =
    period !== ReportPeriod.CUSTOM ||
    (DATE_REGEX.test(startDate.trim()) &&
      DATE_REGEX.test(endDate.trim()) &&
      startDate.trim() <= endDate.trim());

  const dateParams =
    period === ReportPeriod.CUSTOM
      ? { period, startDate: startDate.trim(), endDate: endDate.trim() }
      : { period };

  const salesQuery = useQuery({
    queryKey: ['reports-sales', dateParams],
    queryFn: () => reportsApi.getSales(dateParams),
    enabled: isOwner && activeTab === 'SALES' && isCustomValid,
  });

  const topProductsQuery = useQuery({
    queryKey: ['reports-top-products', dateParams],
    queryFn: () => reportsApi.getTopProducts({ ...dateParams, limit: 10 }),
    enabled: isOwner && activeTab === 'TOP_PRODUCTS' && isCustomValid,
  });

  const stockQuery = useQuery({
    queryKey: ['reports-stock', dateParams],
    queryFn: () => reportsApi.getStock(dateParams),
    enabled: isOwner && activeTab === 'STOCK' && isCustomValid,
  });

  if (!isOwner) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          title="Akses Ditolak"
          message="Halaman laporan hanya dapat diakses oleh Owner."
        />
      </ScreenContainer>
    );
  }

  const activeQuery =
    activeTab === 'SALES'
      ? salesQuery
      : activeTab === 'TOP_PRODUCTS'
        ? topProductsQuery
        : stockQuery;

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={activeQuery.isRefetching}
          onRefresh={() => void activeQuery.refetch()}
        />
      }
    >
      <View style={styles.segmentRow}>
        {TAB_OPTIONS.map((t) => {
          const selected = activeTab === t.value;
          return (
            <TouchableOpacity
              key={t.value}
              onPress={() => setActiveTab(t.value)}
              style={[styles.segmentBtn, selected && styles.segmentBtnSelected]}
            >
              <Text
                style={[
                  styles.segmentText,
                  selected && styles.segmentTextSelected,
                ]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {PERIOD_OPTIONS.map((opt) => {
          const active = period === opt.value;
          return (
            <TouchableOpacity
              key={opt.value}
              onPress={() => setPeriod(opt.value)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {period === ReportPeriod.CUSTOM ? (
        <AppCard>
          <View style={styles.customRow}>
            <View style={styles.flexOne}>
              <AppInput
                label="Dari (YYYY-MM-DD)"
                placeholder="2026-11-01"
                value={startDate}
                onChangeText={setStartDate}
              />
            </View>
            <View style={styles.flexOne}>
              <AppInput
                label="Sampai (YYYY-MM-DD)"
                placeholder="2026-12-05"
                value={endDate}
                onChangeText={setEndDate}
              />
            </View>
          </View>
          {!isCustomValid ? (
            <Text style={styles.warnText}>
              Format tanggal harus YYYY-MM-DD dan tanggal akhir tidak boleh
              sebelum tanggal mulai.
            </Text>
          ) : null}
        </AppCard>
      ) : null}

      {!isCustomValid ? null : activeQuery.isLoading ? (
        <LoadingView message="Memuat laporan..." />
      ) : activeQuery.isError ? (
        <ErrorView
          message={getFriendlyErrorMessage(
            activeQuery.error,
            'Gagal memuat laporan',
          )}
          onRetry={() => void activeQuery.refetch()}
        />
      ) : activeTab === 'SALES' && salesQuery.data ? (
        <>
          <View style={styles.metricGrid}>
            <AppCard style={styles.metricCard}>
              <Text style={styles.metricLabel}>Total Penjualan</Text>
              <Text style={styles.metricPrimary}>
                {formatRupiah(salesQuery.data.summary.totalSales)}
              </Text>
              <Text style={styles.metricHint}>
                {salesQuery.data.summary.transactionCount} transaksi selesai
              </Text>
            </AppCard>
            <AppCard style={styles.metricCard}>
              <Text style={styles.metricLabel}>Total Diskon</Text>
              <Text style={styles.metricValue}>
                {formatRupiah(salesQuery.data.summary.totalDiscount)}
              </Text>
              <Text style={styles.metricHint}>
                Batal: {salesQuery.data.summary.cancelledCount} (
                {formatRupiah(salesQuery.data.summary.cancelledAmount)})
              </Text>
            </AppCard>
          </View>

          <AppCard>
            <Text style={styles.sectionTitle}>Per Metode Pembayaran</Text>
            {salesQuery.data.byPaymentMethod.length === 0 ? (
              <Text style={styles.mutedText}>
                Belum ada transaksi selesai pada periode ini.
              </Text>
            ) : (
              salesQuery.data.byPaymentMethod.map((row) => (
                <View key={row.method} style={styles.listRow}>
                  <Text style={styles.itemTitle}>
                    {row.method} ({row.count}x)
                  </Text>
                  <Text style={styles.itemAmount}>
                    {formatRupiah(row.total)}
                  </Text>
                </View>
              ))
            )}
          </AppCard>

          <AppCard>
            <Text style={styles.sectionTitle}>Rekap Harian (WIB)</Text>
            {salesQuery.data.daily.length === 0 ? (
              <Text style={styles.mutedText}>Belum ada data harian.</Text>
            ) : (
              salesQuery.data.daily.map((d) => (
                <View key={d.date} style={styles.listRow}>
                  <Text style={styles.itemTitle}>
                    {d.date} ({d.count} trx)
                  </Text>
                  <Text style={styles.itemAmount}>{formatRupiah(d.total)}</Text>
                </View>
              ))
            )}
          </AppCard>
        </>
      ) : activeTab === 'TOP_PRODUCTS' && topProductsQuery.data ? (
        topProductsQuery.data.length === 0 ? (
          <EmptyView
            title="Belum ada data barang terlaris"
            description="Tidak ada transaksi selesai pada periode ini."
          />
        ) : (
          <AppCard>
            <Text style={styles.sectionTitle}>Top 10 Barang Terlaris</Text>
            {topProductsQuery.data.map((item, idx) => (
              <View key={item.productId} style={styles.listRow}>
                <View style={styles.rankBadge}>
                  <Text style={styles.rankText}>#{idx + 1}</Text>
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.itemTitle}>{item.name}</Text>
                  <Text style={styles.mutedText}>
                    {item.code} • Omzet {formatRupiah(item.totalRevenue)}
                  </Text>
                </View>
                <Text style={styles.itemAmount}>{item.totalQuantity} pcs</Text>
              </View>
            ))}
          </AppCard>
        )
      ) : activeTab === 'STOCK' && stockQuery.data ? (
        stockQuery.data.length === 0 ? (
          <EmptyView
            title="Belum ada data stok"
            description="Tambahkan barang aktif terlebih dahulu."
          />
        ) : (
          <AppCard>
            <Text style={styles.sectionTitle}>Laporan Pergerakan Stok</Text>
            {stockQuery.data.map((item) => (
              <View key={item.productId} style={styles.stockRow}>
                <View style={styles.stockHeader}>
                  <View style={styles.flexOne}>
                    <Text style={styles.itemTitle}>{item.name}</Text>
                    <Text style={styles.mutedText}>
                      {item.code} • Sisa: {item.stockQuantity} {item.unit} (min{' '}
                      {item.minimumStock})
                    </Text>
                  </View>
                  <StockBadge status={item.status} />
                </View>
                <View style={styles.flowRow}>
                  <Text style={[styles.flowText, { color: colors.success }]}>
                    Masuk: +{item.qtyIn}
                  </Text>
                  <Text style={[styles.flowText, { color: colors.danger }]}>
                    Keluar Bersih: {item.qtyOut}
                  </Text>
                </View>
              </View>
            ))}
          </AppCard>
        )
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  segmentBtnSelected: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  segmentTextSelected: {
    color: colors.white,
  },
  chipRow: {
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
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
  customRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  warnText: {
    ...typography.small,
    color: colors.danger,
  },
  metricGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    gap: 4,
  },
  metricLabel: {
    ...typography.small,
  },
  metricPrimary: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.primary,
  },
  metricValue: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  metricHint: {
    ...typography.small,
  },
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.xs,
  },
  mutedText: {
    ...typography.small,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  itemTitle: {
    ...typography.body,
    fontWeight: '600',
  },
  itemAmount: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },
  rankBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  stockRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  stockHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  flowRow: {
    flexDirection: 'row',
    gap: spacing.lg,
  },
  flowText: {
    fontSize: 13,
    fontWeight: '700',
  },
});

