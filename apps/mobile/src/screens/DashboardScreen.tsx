import React, { useMemo } from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CompositeNavigationProp, useNavigation } from '@react-navigation/native';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { DashboardSummary, ReportPeriod } from '@bengkelku/shared';
import { apiGetData, USE_MOCK } from '../api/client';
import { reportsApi } from '../api/reports.api';
import {
  AppCard,
  Badge,
  ErrorView,
  LoadingView,
  MockModeBanner,
  RoleBadge,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { MOCK_DASHBOARD, delayMock } from '../mocks/mockData';
import { MainTabParamList, RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type NavProp = CompositeNavigationProp<
  BottomTabNavigationProp<MainTabParamList, 'Dashboard'>,
  NativeStackNavigationProp<RootStackParamList>
>;

async function fetchDashboard(): Promise<DashboardSummary> {
  if (USE_MOCK) {
    await delayMock(200);
    return {
      ...MOCK_DASHBOARD,
      lowStockItems: [...MOCK_DASHBOARD.lowStockItems],
      topProducts: [...MOCK_DASHBOARD.topProducts],
      recentActivities: [...MOCK_DASHBOARD.recentActivities],
    };
  }
  return apiGetData<DashboardSummary>('/dashboard');
}

function getTodayIndonesianWib(): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return new Date().toLocaleDateString('id-ID');
  }
}

function getLast7DaysWib(): Array<{ ymd: string; label: string; isToday: boolean }> {
  const days: Array<{ ymd: string; label: string; isToday: boolean }> = [];
  const now = new Date();
  const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

  for (let offset = -6; offset <= 0; offset += 1) {
    const target = new Date(now.getTime() + 7 * 60 * 60 * 1000 + offset * 86400000);
    const ymd = target.toISOString().slice(0, 10);
    const dayLabel = dayNames[target.getUTCDay()];
    days.push({
      ymd,
      label: offset === 0 ? `${dayLabel}*` : dayLabel,
      isToday: offset === 0,
    });
  }
  return days;
}

function formatCompactMillions(amount: number): string {
  if (amount <= 0) return '0';
  if (amount >= 1_000_000) {
    return `${(amount / 1_000_000).toFixed(1).replace(/\.0$/, '')}Jt`;
  }
  if (amount >= 1_000) {
    return `${Math.round(amount / 1_000)}rb`;
  }
  return String(amount);
}

export function DashboardScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner } = useAuth();

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboard,
  });

  // Grafik mingguan memakai endpoint Owner (/reports/sales) dengan queryKey yang sama dengan ReportsScreen.
  const weeklySalesQuery = useQuery({
    queryKey: ['reports-sales', { period: ReportPeriod.LAST_7_DAYS }],
    queryFn: () => reportsApi.getSales({ period: ReportPeriod.LAST_7_DAYS }),
    enabled: isOwner,
  });

  const weeklyChart = useMemo(() => {
    const days = getLast7DaysWib();
    const dailyMap = new Map<string, number>();
    for (const row of weeklySalesQuery.data?.daily ?? []) {
      dailyMap.set(row.date, row.total);
    }
    const bars = days.map((d) => ({
      ...d,
      total: dailyMap.get(d.ymd) ?? 0,
    }));
    const totalSum = bars.reduce((s, b) => s + b.total, 0);
    const avg = Math.round(totalSum / 7);
    const maxVal = Math.max(...bars.map((b) => b.total), 1);
    return { bars, avg, maxVal };
  }, [weeklySalesQuery.data]);

  if (isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat ringkasan bengkel..." />
      </ScreenContainer>
    );
  }

  if (isError || !data) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(error, 'Gagal memuat dashboard')}
          onRetry={() => void refetch()}
        />
      </ScreenContainer>
    );
  }

  const criticalCount = data.lowStockCount + data.outOfStockCount;
  const healthyRatio =
    data.activeProductCount > 0
      ? Math.max(
          8,
          Math.min(
            100,
            Math.round(
              ((data.activeProductCount - criticalCount) /
                data.activeProductCount) *
                100,
            ),
          ),
        )
      : 100;

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={isRefetching || weeklySalesQuery.isRefetching}
          onRefresh={() => {
            void refetch();
            if (isOwner) void weeklySalesQuery.refetch();
          }}
        />
      }
    >
      <MockModeBanner />

      {/* 1. User Greeting & Operational Banner */}
      <AppCard style={styles.greetingCard}>
        <View style={styles.greetingTop}>
          <View style={styles.flexOne}>
            <Text style={styles.greetingTitle}>
              Halo, {user?.name ?? 'Pengguna'} 👋
            </Text>
            <Text style={styles.greetingSub}>
              {isOwner ? 'Owner Bengkel' : 'Kasir Operasional'} • BengkelKu
            </Text>
          </View>
          {user ? <RoleBadge role={user.role} /> : null}
        </View>

        <View style={styles.greetingBottom}>
          <View style={styles.dateRow}>
            <MaterialIcons
              name="calendar-today"
              size={15}
              color={colors.primaryIndigo}
            />
            <Text style={styles.dateText}>{getTodayIndonesianWib()}</Text>
          </View>
          <View style={styles.activePill}>
            <Text style={styles.activePillText}>
              {data.activeProductCount} Barang Aktif
            </Text>
          </View>
        </View>
      </AppCard>

      {/* 2. Hero Metric Card: Pendapatan Hari Ini */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroLabelRow}>
            <View style={styles.heroIconWrap}>
              <MaterialIcons name="payments" size={18} color={colors.white} />
            </View>
            <Text style={styles.heroLabel}>Pendapatan Hari Ini</Text>
          </View>
          <View style={styles.heroChip}>
            <MaterialIcons name="trending-up" size={14} color="#86efac" />
            <Text style={styles.heroChipText}>
              {data.todayTransactionCount} Trx
            </Text>
          </View>
        </View>

        <View style={styles.heroValueRow}>
          <Text style={styles.heroAmount}>{formatRupiah(data.todayRevenue)}</Text>
          <Text style={styles.heroPeriodNote}>WIB</Text>
        </View>

        <View style={styles.heroProgressTrack}>
          <View
            style={[styles.heroProgressFill, { width: `${healthyRatio}%` }]}
          />
        </View>
        <Text style={styles.heroFooterNote}>
          {healthyRatio}% stok barang aktif dalam kondisi aman
        </Text>
      </View>

      {/* 3. Two Column Supporting Metrics */}
      <View style={styles.metricsGrid}>
        <AppCard style={styles.supportCard}>
          <View style={styles.supportTop}>
            <View style={styles.supportIconBlue}>
              <MaterialIcons
                name="receipt-long"
                size={18}
                color={colors.primaryIndigo}
              />
            </View>
            <View style={styles.okPill}>
              <Text style={styles.okPillText}>Selesai</Text>
            </View>
          </View>
          <View style={styles.supportMid}>
            <Text style={styles.supportLabel}>Transaksi Berhasil</Text>
            <Text style={styles.supportValue}>
              {data.todayTransactionCount}{' '}
              <Text style={styles.supportUnit}>Trx</Text>
            </Text>
          </View>
          <Text style={styles.supportFoot}>Penjualan hari ini (WIB)</Text>
        </AppCard>

        <AppCard style={styles.supportCard}>
          <View style={styles.supportTop}>
            <View style={styles.supportIconRed}>
              <MaterialIcons name="warning" size={18} color={colors.danger} />
            </View>
            <View style={styles.restockPill}>
              <Text style={styles.restockPillText}>Restock</Text>
            </View>
          </View>
          <View style={styles.supportMid}>
            <Text style={styles.supportLabel}>Stok Kritis</Text>
            <Text style={[styles.supportValue, { color: colors.danger }]}>
              {criticalCount}{' '}
              <Text style={styles.supportUnit}>Barang</Text>
            </Text>
          </View>
          <Text style={[styles.supportFoot, { color: colors.danger }]}>
            {data.outOfStockCount} Habis • {data.lowStockCount} Menipis
          </Text>
        </AppCard>
      </View>

      {/* 4. Weekly Sales Bar Chart (Owner Only, dari /reports/sales) */}
      {isOwner ? (
        <AppCard style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionTitle}>Penjualan Mingguan</Text>
              <Text style={styles.sectionSub}>
                Rata-rata:{' '}
                <Text style={styles.boldText}>
                  {formatRupiah(weeklyChart.avg)}
                </Text>{' '}
                / hari
              </Text>
            </View>
            <TouchableOpacity
              style={styles.periodBtn}
              onPress={() => navigation.navigate('Laporan')}
            >
              <Text style={styles.periodBtnText}>7 Hari</Text>
              <MaterialIcons
                name="chevron-right"
                size={16}
                color={colors.primaryIndigo}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.chartWrap}>
            {weeklyChart.bars.map((bar) => {
              const barHeight = Math.max(
                8,
                Math.round((bar.total / weeklyChart.maxVal) * 76),
              );
              return (
                <View key={bar.ymd} style={styles.barCol}>
                  {bar.isToday ? (
                    <View style={styles.barValuePill}>
                      <Text style={styles.barValuePillText}>
                        {formatCompactMillions(bar.total)}
                      </Text>
                    </View>
                  ) : (
                    <Text style={styles.barValueHint}>
                      {bar.total > 0 ? formatCompactMillions(bar.total) : ''}
                    </Text>
                  )}
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          height: barHeight,
                          backgroundColor: bar.isToday
                            ? colors.primaryIndigo
                            : colors.primarySoft,
                        },
                      ]}
                    />
                  </View>
                  <Text
                    style={[
                      styles.barLabel,
                      bar.isToday && styles.barLabelActive,
                    ]}
                  >
                    {bar.label}
                  </Text>
                </View>
              );
            })}
          </View>
        </AppCard>
      ) : null}

      {/* 5. Quick Action Dispatcher */}
      <View style={styles.quickActionRow}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.quickPrimaryBtn}
          onPress={() => navigation.navigate('Kasir')}
        >
          <MaterialIcons name="add-circle" size={20} color={colors.white} />
          <Text style={styles.quickPrimaryText}>+ Transaksi Kasir</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={styles.quickSecondaryBtn}
          onPress={() => navigation.navigate('StockIn', {})}
        >
          <MaterialIcons
            name="move-to-inbox"
            size={20}
            color={colors.primaryIndigo}
          />
          <Text style={styles.quickSecondaryText}>+ Masuk Barang</Text>
        </TouchableOpacity>
      </View>

      {/* 6. Peringatan Stok Menipis / Habis */}
      <AppCard style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleWithBadge}>
            <Text style={styles.sectionTitle}>Peringatan Stok</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{criticalCount}</Text>
            </View>
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('Barang')}>
            <Text style={styles.linkText}>Lihat Semua</Text>
          </TouchableOpacity>
        </View>

        {data.lowStockItems.length === 0 ? (
          <Text style={styles.emptyText}>Semua stok barang aman.</Text>
        ) : (
          <View style={styles.alertList}>
            {data.lowStockItems.map((item) => {
              const isOut = item.stockQuantity === 0;
              return (
                <TouchableOpacity
                  key={item.id}
                  activeOpacity={0.8}
                  onPress={() =>
                    navigation.navigate('ProductDetail', { productId: item.id })
                  }
                  style={styles.alertRow}
                >
                  <View
                    style={[
                      styles.alertIconBox,
                      {
                        backgroundColor: isOut
                          ? colors.dangerLight
                          : colors.warningLight,
                      },
                    ]}
                  >
                    <MaterialIcons
                      name={isOut ? 'error-outline' : 'inventory-2'}
                      size={18}
                      color={isOut ? colors.danger : colors.warning}
                    />
                  </View>

                  <View style={styles.flexOne}>
                    <Text style={styles.alertName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Text
                      style={[
                        styles.alertMeta,
                        { color: isOut ? colors.danger : colors.warning },
                      ]}
                    >
                      Sisa: {item.stockQuantity}{' '}
                      <Text style={styles.alertMin}>
                        (Min. {item.minimumStock})
                      </Text>
                    </Text>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() =>
                      navigation.navigate('StockIn', { productId: item.id })
                    }
                    style={[
                      styles.restockBtn,
                      isOut ? styles.restockBtnDanger : styles.restockBtnMuted,
                    ]}
                  >
                    <Text
                      style={[
                        styles.restockBtnText,
                        isOut && { color: colors.white },
                      ]}
                    >
                      + Masuk
                    </Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </AppCard>

      {/* 7. Barang Terlaris (7 Hari) */}
      <AppCard style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Barang Terlaris (7 Hari)</Text>
          {isOwner ? (
            <TouchableOpacity onPress={() => navigation.navigate('Laporan')}>
              <Text style={styles.linkText}>Laporan</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {data.topProducts.length === 0 ? (
          <Text style={styles.emptyText}>
            Belum ada data penjualan dalam 7 hari terakhir.
          </Text>
        ) : (
          data.topProducts.map((item, idx) => (
            <TouchableOpacity
              key={item.productId}
              activeOpacity={0.75}
              onPress={() =>
                navigation.navigate('ProductDetail', {
                  productId: item.productId,
                })
              }
              style={styles.topRow}
            >
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>#{idx + 1}</Text>
              </View>
              <Text style={[styles.itemName, styles.flexOne]} numberOfLines={1}>
                {item.name}
              </Text>
              <Text style={styles.soldQty}>{item.totalQuantity} terjual</Text>
            </TouchableOpacity>
          ))
        )}
      </AppCard>

      {/* 8. Aktivitas Terbaru (Live Activity Stream) */}
      <AppCard style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <View style={styles.titleWithBadge}>
            <Text style={styles.sectionTitle}>Aktivitas Terbaru</Text>
            <View style={styles.liveDot} />
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('Riwayat')}>
            <Text style={styles.linkText}>Semua</Text>
          </TouchableOpacity>
        </View>

        {data.recentActivities.length === 0 ? (
          <Text style={styles.emptyText}>Belum ada aktivitas terbaru.</Text>
        ) : (
          data.recentActivities.map((act, idx) => (
            <View
              key={`${act.type}-${act.at}-${idx}`}
              style={styles.activityRow}
            >
              <View style={styles.activityTop}>
                <Badge
                  label={
                    act.type === 'TRANSACTION' ? 'Transaksi' : 'Barang Masuk'
                  }
                  bgColor={
                    act.type === 'TRANSACTION'
                      ? colors.primaryLight
                      : colors.successLight
                  }
                  textColor={
                    act.type === 'TRANSACTION'
                      ? colors.primaryDark
                      : colors.success
                  }
                />
                <Text style={styles.activityTime}>
                  {formatDateTimeWib(act.at)}
                </Text>
              </View>
              <Text style={styles.activityLabel}>{act.label}</Text>
            </View>
          ))
        )}
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  greetingCard: {
    gap: spacing.md,
  },
  greetingTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  greetingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  greetingSub: {
    ...typography.small,
    marginTop: 2,
  },
  greetingBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  activePill: {
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  activePillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  heroCard: {
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.lg,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  heroIconWrap: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.9)',
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  heroValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  heroAmount: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.white,
    letterSpacing: -0.5,
  },
  heroPeriodNote: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.75)',
  },
  heroProgressTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginTop: spacing.md,
    overflow: 'hidden',
  },
  heroProgressFill: {
    height: '100%',
    backgroundColor: colors.white,
    borderRadius: radius.full,
  },
  heroFooterNote: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
    marginTop: 6,
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  supportCard: {
    flex: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  supportTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  supportIconBlue: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: '#eff6ff',
  },
  supportIconRed: {
    padding: 6,
    borderRadius: radius.sm,
    backgroundColor: '#fef2f2',
  },
  okPill: {
    backgroundColor: colors.successLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  okPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  restockPill: {
    backgroundColor: colors.dangerLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  restockPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.danger,
  },
  supportMid: {
    marginTop: spacing.sm,
  },
  supportLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  supportValue: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    marginTop: 2,
  },
  supportUnit: {
    fontSize: 12,
    fontWeight: '400',
    color: colors.textSecondary,
  },
  supportFoot: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleWithBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  sectionSub: {
    ...typography.small,
    marginTop: 2,
  },
  boldText: {
    fontWeight: '700',
    color: colors.text,
  },
  periodBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surfaceLow,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.sm,
  },
  periodBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  chartWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingTop: spacing.sm,
    gap: 4,
    height: 126,
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
  },
  barValuePill: {
    backgroundColor: colors.primaryHero,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  barValuePillText: {
    fontSize: 9,
    fontWeight: '700',
    color: colors.white,
  },
  barValueHint: {
    fontSize: 9,
    color: colors.textMuted,
    height: 14,
  },
  barTrack: {
    width: '70%',
    height: 76,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  barFill: {
    width: '100%',
    borderRadius: 4,
  },
  barLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  barLabelActive: {
    color: colors.primaryIndigo,
    fontWeight: '700',
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primaryContainer,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    elevation: 2,
  },
  quickPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.white,
  },
  quickSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingVertical: 13,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    elevation: 1,
  },
  quickSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  countBadge: {
    backgroundColor: colors.dangerLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.danger,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  emptyText: {
    ...typography.caption,
  },
  alertList: {
    gap: spacing.sm,
  },
  alertRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceLow,
    padding: spacing.sm,
    borderRadius: radius.md,
    gap: spacing.sm,
  },
  alertIconBox: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  alertName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  alertMeta: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 1,
  },
  alertMin: {
    fontWeight: '400',
    color: colors.textSecondary,
  },
  restockBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  restockBtnDanger: {
    backgroundColor: colors.danger,
  },
  restockBtnMuted: {
    backgroundColor: colors.borderSubtle,
  },
  restockBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.text,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.sm,
  },
  rankBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  itemName: {
    ...typography.body,
    fontWeight: '600',
  },
  soldQty: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  activityRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    gap: spacing.xs,
  },
  activityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activityTime: {
    fontSize: 11,
    color: colors.textMuted,
  },
  activityLabel: {
    ...typography.body,
  },
});
