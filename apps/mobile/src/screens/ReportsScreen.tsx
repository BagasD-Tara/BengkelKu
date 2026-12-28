import React, { useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import {
  PaymentMethod,
  ProductStockStatus,
  ReportPeriod,
} from '@bengkelku/shared';
import { reportsApi } from '../api/reports.api';
import {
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
type StockFilter = 'ALL' | ProductStockStatus;
type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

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

const TAB_OPTIONS: Array<{
  label: string;
  value: ReportTab;
  icon: MaterialIconName;
}> = [
  { label: 'Penjualan', value: 'SALES', icon: 'payments' },
  { label: 'Terlaris', value: 'TOP_PRODUCTS', icon: 'emoji-events' },
  { label: 'Stok', value: 'STOCK', icon: 'inventory-2' },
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

function formatShortDate(ymd: string): string {
  const parts = ymd.split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}/${parts[1]}`;
}

export function ReportsScreen() {
  const { isOwner } = useAuth();
  const [activeTab, setActiveTab] = useState<ReportTab>('SALES');
  const [period, setPeriod] = useState<ReportPeriod>(ReportPeriod.LAST_7_DAYS);
  const [startDate, setStartDate] = useState(getWibYmd(-6));
  const [endDate, setEndDate] = useState(getWibYmd(0));
  const [stockFilter, setStockFilter] = useState<StockFilter>('ALL');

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

  const stockStats = useMemo(() => {
    const items = stockQuery.data ?? [];
    let safe = 0;
    let low = 0;
    let out = 0;
    let totalIn = 0;
    let totalOut = 0;
    for (const item of items) {
      if (item.status === 'HABIS') out += 1;
      else if (item.status === 'MENIPIS') low += 1;
      else safe += 1;
      totalIn += item.qtyIn;
      totalOut += item.qtyOut;
    }
    return { total: items.length, safe, low, out, totalIn, totalOut };
  }, [stockQuery.data]);

  const filteredStockItems = useMemo(() => {
    const items = stockQuery.data ?? [];
    if (stockFilter === 'ALL') return items;
    return items.filter((item) => item.status === stockFilter);
  }, [stockFilter, stockQuery.data]);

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

  const periodLabel =
    period === ReportPeriod.TODAY
      ? 'Hari Ini'
      : period === ReportPeriod.LAST_7_DAYS
        ? '7 Hari Terakhir'
        : period === ReportPeriod.THIS_MONTH
          ? 'Bulan Ini'
          : 'Rentang Custom';

  const salesData = salesQuery.data;
  const avgPerTx =
    salesData && salesData.summary.transactionCount > 0
      ? Math.round(
          salesData.summary.totalSales / salesData.summary.transactionCount,
        )
      : 0;
  const maxDailyTotal = salesData
    ? Math.max(...salesData.daily.map((d) => d.total), 1)
    : 1;

  const topItems = topProductsQuery.data ?? [];
  const topMaxQty = topItems.length > 0 ? Math.max(topItems[0].totalQuantity, 1) : 1;
  const topTotalQty = topItems.reduce((sum, i) => sum + i.totalQuantity, 0);
  const topTotalRevenue = topItems.reduce((sum, i) => sum + i.totalRevenue, 0);

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={activeQuery.isRefetching}
          onRefresh={() => void activeQuery.refetch()}
          tintColor={colors.primary}
        />
      }
    >
      {/* Page Intro Header */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons name="bar-chart" size={13} color={colors.primary} />
            <Text style={styles.introPillPrimaryText}>Laporan Owner</Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>{periodLabel}</Text>
          </View>
        </View>
        <Text style={styles.pageTitle}>Laporan Operasional</Text>
        <Text style={styles.pageSubtitle}>
          Pantau penjualan per periode, barang terlaris, dan mutasi stok
          bengkel.
        </Text>
      </View>

      {/* 3-Tab Segment Control */}
      <View style={styles.segmentRow}>
        {TAB_OPTIONS.map((t) => {
          const selected = activeTab === t.value;
          return (
            <TouchableOpacity
              key={t.value}
              activeOpacity={0.85}
              onPress={() => setActiveTab(t.value)}
              style={[styles.segmentBtn, selected && styles.segmentBtnSelected]}
            >
              <MaterialIcons
                name={t.icon}
                size={16}
                color={selected ? colors.white : colors.textSecondary}
              />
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

      {/* Period Filter Chips */}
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
              <MaterialIcons
                name="calendar-today"
                size={13}
                color={active ? colors.white : colors.textSecondary}
              />
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Custom Date Range Card */}
      {period === ReportPeriod.CUSTOM ? (
        <View style={styles.customDateCard}>
          <View style={styles.customRow}>
            <View style={styles.flexOne}>
              <Text style={styles.customDateLabel}>Dari Tanggal</Text>
              <TextInput
                style={styles.customDateInput}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                value={startDate}
                onChangeText={setStartDate}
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
                value={endDate}
                onChangeText={setEndDate}
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
          </View>
          {!isCustomValid ? (
            <Text style={styles.warnText}>
              Format tanggal harus YYYY-MM-DD dan tanggal akhir tidak boleh
              sebelum tanggal mulai.
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* TAB CONTENT */}
      {!isCustomValid ? null : activeQuery.isLoading ? (
        <View style={styles.stateWrap}>
          <LoadingView message="Memuat laporan..." />
        </View>
      ) : activeQuery.isError ? (
        <View style={styles.stateWrap}>
          <ErrorView
            message={getFriendlyErrorMessage(
              activeQuery.error,
              'Gagal memuat laporan',
            )}
            onRetry={() => void activeQuery.refetch()}
          />
        </View>
      ) : activeTab === 'SALES' && salesData ? (
        <>
          {/* Hero Total Sales Card */}
          <View style={styles.heroCard}>
            <View style={styles.heroTopRow}>
              <View style={styles.heroBadge}>
                <MaterialIcons name="payments" size={14} color={colors.white} />
                <Text style={styles.heroBadgeText}>Total Penjualan</Text>
              </View>
              <View style={styles.heroPillRight}>
                <Text style={styles.heroPillRightText}>
                  {salesData.summary.transactionCount} Trx Selesai
                </Text>
              </View>
            </View>

            <Text style={styles.heroAmount}>
              {formatRupiah(salesData.summary.totalSales)}
            </Text>

            <View style={styles.heroFooterRow}>
              <Text style={styles.heroFooterLabel}>
                Rata-rata per Transaksi
              </Text>
              <Text style={styles.heroFooterValue}>
                {formatRupiah(avgPerTx)}
              </Text>
            </View>
          </View>

          {/* 2-Column Supporting Metrics */}
          <View style={styles.metricGrid}>
            <View style={styles.metricCard}>
              <View style={styles.metricIconAmber}>
                <MaterialIcons
                  name="local-offer"
                  size={17}
                  color={colors.warning}
                />
              </View>
              <Text style={styles.metricLabel}>Total Diskon</Text>
              <Text
                style={styles.metricValue}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {formatRupiah(salesData.summary.totalDiscount)}
              </Text>
              <Text style={styles.metricHint}>Potongan periode ini</Text>
            </View>

            <View style={styles.metricCard}>
              <View style={styles.metricIconDanger}>
                <MaterialIcons name="cancel" size={17} color={colors.danger} />
              </View>
              <Text style={styles.metricLabel}>Transaksi Batal</Text>
              <Text
                style={[
                  styles.metricValue,
                  salesData.summary.cancelledCount > 0 && {
                    color: colors.danger,
                  },
                ]}
              >
                {salesData.summary.cancelledCount}{' '}
                <Text style={styles.metricUnit}>Trx</Text>
              </Text>
              <Text style={styles.metricHint} numberOfLines={1}>
                {formatRupiah(salesData.summary.cancelledAmount)}
              </Text>
            </View>
          </View>

          {/* Breakdown Per Metode Pembayaran */}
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
                    name="account-balance-wallet"
                    size={18}
                    color={colors.primaryHero}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.sectionTitle}>
                    Per Metode Pembayaran
                  </Text>
                  <Text style={styles.sectionSub}>
                    Distribusi transaksi selesai berdasarkan kanal bayar
                  </Text>
                </View>
              </View>

              {salesData.byPaymentMethod.length === 0 ? (
                <Text style={styles.mutedText}>
                  Belum ada transaksi selesai pada periode ini.
                </Text>
              ) : (
                <View style={styles.listStack}>
                  {salesData.byPaymentMethod.map((row, idx) => {
                    const meta = getPaymentMeta(row.method);
                    const pct =
                      salesData.summary.totalSales > 0
                        ? Math.round(
                            (row.total / salesData.summary.totalSales) * 100,
                          )
                        : 0;
                    return (
                      <View
                        key={row.method}
                        style={[
                          styles.methodRow,
                          idx === 0 && styles.rowFirst,
                        ]}
                      >
                        <View style={styles.methodTopRow}>
                          <View style={styles.methodLeft}>
                            <View style={styles.methodIconBox}>
                              <MaterialIcons
                                name={meta.icon}
                                size={16}
                                color={colors.primaryHero}
                              />
                            </View>
                            <View>
                              <Text style={styles.itemTitle}>{meta.label}</Text>
                              <Text style={styles.mutedText}>
                                {row.count} transaksi • {pct}%
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.itemAmount}>
                            {formatRupiah(row.total)}
                          </Text>
                        </View>
                        <View style={styles.shareTrack}>
                          <View
                            style={[
                              styles.shareFill,
                              { width: `${Math.max(pct, 4)}%` },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </View>

          {/* Rekap Harian (WIB) + Visual Bar Chart */}
          <View style={styles.sectionCard}>
            <View
              style={[styles.leftAccentBar, { backgroundColor: colors.primary }]}
            />
            <View style={styles.sectionBody}>
              <View style={styles.sectionHeader}>
                <View style={styles.iconBoxPrimary}>
                  <MaterialIcons
                    name="timeline"
                    size={18}
                    color={colors.primaryHero}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.sectionTitle}>Rekap Harian (WIB)</Text>
                  <Text style={styles.sectionSub}>
                    Perbandingan omzet harian pada periode terpilih
                  </Text>
                </View>
              </View>

              {salesData.daily.length === 0 ? (
                <Text style={styles.mutedText}>
                  Belum ada data transaksi harian pada periode ini.
                </Text>
              ) : (
                <>
                  {/* Mini Visual Bar Chart */}
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.chartRow}
                  >
                    {salesData.daily.slice(-14).map((d, idx, arr) => {
                      const ratio = Math.max(
                        10,
                        Math.round((d.total / maxDailyTotal) * 100),
                      );
                      const isPeak = d.total === maxDailyTotal;
                      const isLast = idx === arr.length - 1;
                      return (
                        <View key={d.date} style={styles.chartCol}>
                          <View style={styles.chartBarWrap}>
                            <View
                              style={[
                                styles.chartBar,
                                { height: `${ratio}%` },
                                (isPeak || isLast) && styles.chartBarHighlight,
                              ]}
                            />
                          </View>
                          <Text style={styles.chartLabel}>
                            {formatShortDate(d.date)}
                          </Text>
                        </View>
                      );
                    })}
                  </ScrollView>

                  <View style={styles.listStack}>
                    {salesData.daily.map((d, idx) => (
                      <View
                        key={d.date}
                        style={[styles.listRow, idx === 0 && styles.rowFirst]}
                      >
                        <View>
                          <Text style={styles.itemTitle}>{d.date}</Text>
                          <Text style={styles.mutedText}>
                            {d.count} transaksi selesai
                          </Text>
                        </View>
                        <Text style={styles.itemAmount}>
                          {formatRupiah(d.total)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </View>
          </View>
        </>
      ) : activeTab === 'TOP_PRODUCTS' && topProductsQuery.data ? (
        topItems.length === 0 ? (
          <View style={styles.stateWrap}>
            <EmptyView
              title="Belum ada data barang terlaris"
              description="Tidak ada transaksi selesai pada periode ini."
            />
          </View>
        ) : (
          <>
            {/* Top Products Hero Strip */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <MaterialIcons
                    name="emoji-events"
                    size={14}
                    color={colors.white}
                  />
                  <Text style={styles.heroBadgeText}>
                    Top {topItems.length} Barang Terlaris
                  </Text>
                </View>
                <View style={styles.heroPillRight}>
                  <Text style={styles.heroPillRightText}>
                    {topTotalQty} Unit Terjual
                  </Text>
                </View>
              </View>
              <Text style={styles.heroAmount}>
                {formatRupiah(topTotalRevenue)}
              </Text>
              <Text style={styles.heroFooterLabel}>
                Total omzet dari {topItems.length} produk teratas pada periode{' '}
                {periodLabel.toLowerCase()}
              </Text>
            </View>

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
                      name="leaderboard"
                      size={18}
                      color={colors.primaryHero}
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <Text style={styles.sectionTitle}>Peringkat Penjualan</Text>
                    <Text style={styles.sectionSub}>
                      Diurutkan berdasarkan jumlah unit terjual
                    </Text>
                  </View>
                </View>

                <View style={styles.listStack}>
                  {topItems.map((item, idx) => {
                    const barPct = Math.max(
                      8,
                      Math.round((item.totalQuantity / topMaxQty) * 100),
                    );
                    const isTop3 = idx < 3;
                    return (
                      <View
                        key={item.productId}
                        style={[
                          styles.topProdRow,
                          idx === 0 && styles.rowFirst,
                        ]}
                      >
                        <View style={styles.topProdTop}>
                          <View
                            style={[
                              styles.rankBadge,
                              idx === 0 && styles.rankBadgeFirst,
                              idx === 1 && styles.rankBadgeSecond,
                              idx === 2 && styles.rankBadgeThird,
                            ]}
                          >
                            <Text
                              style={[
                                styles.rankText,
                                isTop3 && styles.rankTextHighlight,
                              ]}
                            >
                              #{idx + 1}
                            </Text>
                          </View>

                          <View style={styles.flexOne}>
                            <Text style={styles.itemTitle} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.mutedText}>
                              {item.code} • Omzet{' '}
                              {formatRupiah(item.totalRevenue)}
                            </Text>
                          </View>

                          <View style={styles.qtySoldPill}>
                            <Text style={styles.qtySoldText}>
                              {item.totalQuantity} pcs
                            </Text>
                          </View>
                        </View>

                        <View style={styles.shareTrack}>
                          <View
                            style={[
                              styles.shareFill,
                              {
                                width: `${barPct}%`,
                                backgroundColor:
                                  idx === 0
                                    ? colors.primaryHero
                                    : colors.primary,
                              },
                            ]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            </View>
          </>
        )
      ) : activeTab === 'STOCK' && stockQuery.data ? (
        stockQuery.data.length === 0 ? (
          <View style={styles.stateWrap}>
            <EmptyView
              title="Belum ada data stok"
              description="Tambahkan barang aktif terlebih dahulu."
            />
          </View>
        ) : (
          <>
            {/* Stock Flow Summary Banner */}
            <View style={styles.heroCard}>
              <View style={styles.heroTopRow}>
                <View style={styles.heroBadge}>
                  <MaterialIcons
                    name="swap-vert"
                    size={14}
                    color={colors.white}
                  />
                  <Text style={styles.heroBadgeText}>
                    Ringkasan Mutasi Stok
                  </Text>
                </View>
                <View style={styles.heroPillRight}>
                  <Text style={styles.heroPillRightText}>
                    {stockStats.total} SKU Aktif
                  </Text>
                </View>
              </View>

              <View style={styles.flowHeroGrid}>
                <View style={styles.flowHeroBox}>
                  <Text style={styles.flowHeroLabel}>Total Masuk</Text>
                  <Text style={styles.flowHeroIn}>+{stockStats.totalIn}</Text>
                </View>
                <View style={styles.flowHeroDivider} />
                <View style={styles.flowHeroBox}>
                  <Text style={styles.flowHeroLabel}>Keluar Bersih</Text>
                  <Text style={styles.flowHeroOut}>{stockStats.totalOut}</Text>
                </View>
              </View>
            </View>

            {/* Tappable Stock Health Filter Cards */}
            <View style={styles.stockFilterGrid}>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[
                  styles.stockStatTile,
                  stockFilter === 'ALL' && styles.stockStatTileActive,
                ]}
                onPress={() => setStockFilter('ALL')}
              >
                <Text style={styles.stockStatNum}>{stockStats.total}</Text>
                <Text style={styles.stockStatLbl}>Semua</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[
                  styles.stockStatTile,
                  stockFilter === 'TERSEDIA' && styles.stockStatTileActive,
                ]}
                onPress={() => setStockFilter('TERSEDIA')}
              >
                <Text style={[styles.stockStatNum, { color: colors.success }]}>
                  {stockStats.safe}
                </Text>
                <Text style={styles.stockStatLbl}>Aman</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[
                  styles.stockStatTile,
                  stockFilter === 'MENIPIS' && styles.stockStatTileActive,
                ]}
                onPress={() => setStockFilter('MENIPIS')}
              >
                <Text style={[styles.stockStatNum, { color: colors.warning }]}>
                  {stockStats.low}
                </Text>
                <Text style={styles.stockStatLbl}>Menipis</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.85}
                style={[
                  styles.stockStatTile,
                  stockFilter === 'HABIS' && styles.stockStatTileActive,
                ]}
                onPress={() => setStockFilter('HABIS')}
              >
                <Text style={[styles.stockStatNum, { color: colors.danger }]}>
                  {stockStats.out}
                </Text>
                <Text style={styles.stockStatLbl}>Habis</Text>
              </TouchableOpacity>
            </View>

            {/* Stock Report List Card */}
            <View style={styles.sectionCard}>
              <View
                style={[
                  styles.leftAccentBar,
                  { backgroundColor: colors.primary },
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
                    <Text style={styles.sectionTitle}>
                      Pergerakan Stok per Barang
                    </Text>
                    <Text style={styles.sectionSub}>
                      Menampilkan {filteredStockItems.length} dari{' '}
                      {stockStats.total} barang aktif
                    </Text>
                  </View>
                </View>

                {filteredStockItems.length === 0 ? (
                  <Text style={styles.mutedText}>
                    Tidak ada barang dengan status stok ini.
                  </Text>
                ) : (
                  <View style={styles.listStack}>
                    {filteredStockItems.map((item, idx) => (
                      <View
                        key={item.productId}
                        style={[
                          styles.stockRow,
                          idx === 0 && styles.rowFirst,
                        ]}
                      >
                        <View style={styles.stockHeader}>
                          <View style={styles.flexOne}>
                            <Text style={styles.skuCode}>{item.code}</Text>
                            <Text style={styles.itemTitle}>{item.name}</Text>
                            <Text style={styles.mutedText}>
                              Sisa: {item.stockQuantity} {item.unit} (Min.{' '}
                              {item.minimumStock} {item.unit})
                            </Text>
                          </View>
                          <StockBadge status={item.status} />
                        </View>

                        <View style={styles.flowPillRow}>
                          <View style={styles.flowPillIn}>
                            <MaterialIcons
                              name="south-west"
                              size={13}
                              color={colors.success}
                            />
                            <Text
                              style={[
                                styles.flowPillText,
                                { color: colors.success },
                              ]}
                            >
                              Masuk: +{item.qtyIn}
                            </Text>
                          </View>
                          <View style={styles.flowPillOut}>
                            <MaterialIcons
                              name="north-east"
                              size={13}
                              color={colors.danger}
                            />
                            <Text
                              style={[
                                styles.flowPillText,
                                { color: colors.danger },
                              ]}
                            >
                              Keluar Bersih: {item.qtyOut}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>
          </>
        )
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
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
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.lg,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  segmentBtnSelected: {
    backgroundColor: colors.primary,
  },
  segmentText: {
    fontSize: 13,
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
  customRow: {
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
  flexOne: {
    flex: 1,
  },
  warnText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.danger,
    marginTop: 2,
  },
  stateWrap: {
    paddingVertical: spacing.xl,
  },
  heroCard: {
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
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
  heroPillRight: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroPillRightText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.4,
    marginTop: 2,
  },
  heroFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroFooterLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
    fontWeight: '500',
  },
  heroFooterValue: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.white,
  },
  metricGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 4,
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
  },
  metricIconAmber: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.warningLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  metricIconDanger: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
  },
  metricUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  metricHint: {
    fontSize: 11,
    color: colors.textMuted,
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
  iconBoxPrimary: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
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
  mutedText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  listStack: {
    gap: 0,
  },
  rowFirst: {
    borderTopWidth: 0,
    paddingTop: 0,
  },
  methodRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: 8,
  },
  methodTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  methodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  methodIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    overflow: 'hidden',
  },
  shareFill: {
    height: '100%',
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  chartRow: {
    alignItems: 'flex-end',
    gap: 10,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs,
  },
  chartCol: {
    alignItems: 'center',
    width: 34,
    gap: 6,
  },
  chartBarWrap: {
    width: 22,
    height: 84,
    backgroundColor: colors.surfaceLow,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  chartBar: {
    width: '100%',
    backgroundColor: colors.primarySoft,
    borderRadius: 6,
  },
  chartBarHighlight: {
    backgroundColor: colors.primaryIndigo,
  },
  chartLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  itemTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  itemAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  topProdRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: 8,
  },
  topProdTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rankBadge: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankBadgeFirst: {
    backgroundColor: colors.primaryHero,
  },
  rankBadgeSecond: {
    backgroundColor: colors.primaryIndigo,
  },
  rankBadgeThird: {
    backgroundColor: colors.primary,
  },
  rankText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.textSecondary,
  },
  rankTextHighlight: {
    color: colors.white,
  },
  qtySoldPill: {
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  qtySoldText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primaryIndigo,
  },
  flowHeroGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  flowHeroBox: {
    flex: 1,
    alignItems: 'center',
  },
  flowHeroDivider: {
    width: 1,
    height: 32,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  flowHeroLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  flowHeroIn: {
    fontSize: 22,
    fontWeight: '800',
    color: '#6ee7b7',
    marginTop: 2,
  },
  flowHeroOut: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
    marginTop: 2,
  },
  stockFilterGrid: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  stockStatTile: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  stockStatTileActive: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceMuted,
  },
  stockStatNum: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  stockStatLbl: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  stockRow: {
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  stockHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  skuCode: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryIndigo,
    marginBottom: 2,
  },
  flowPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  flowPillIn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.successLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  flowPillOut: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.dangerLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  flowPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
