import React from 'react';
import {
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { DashboardSummary } from '@bengkelku/shared';
import { apiGetData, USE_MOCK } from '../api/client';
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
import { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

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

export function DashboardScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner } = useAuth();
  const { data, isLoading, isError, error, refetch, isRefetching } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboard,
  });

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

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
        />
      }
    >
      <View style={styles.greetingRow}>
        <View style={styles.greetingTextWrap}>
          <Text style={styles.greeting}>Halo, {user?.name ?? 'Pengguna'}</Text>
          <Text style={styles.subGreeting}>Ringkasan operasional hari ini</Text>
        </View>
        {user ? <RoleBadge role={user.role} /> : null}
      </View>

      <MockModeBanner />

      <View style={styles.grid}>
        <AppCard style={styles.metricCard}>
          <Text style={styles.metricLabel}>Pendapatan Hari Ini</Text>
          <Text style={styles.metricValuePrimary}>
            {formatRupiah(data.todayRevenue)}
          </Text>
        </AppCard>
        <AppCard style={styles.metricCard}>
          <Text style={styles.metricLabel}>Transaksi Selesai</Text>
          <Text style={styles.metricValue}>{data.todayTransactionCount}</Text>
        </AppCard>
      </View>

      <View style={styles.grid}>
        <AppCard style={styles.metricCard}>
          <Text style={styles.metricLabel}>Barang Aktif</Text>
          <Text style={styles.metricValue}>{data.activeProductCount}</Text>
        </AppCard>
        <AppCard style={styles.metricCard}>
          <Text style={styles.metricLabel}>Stok Menipis</Text>
          <Text style={[styles.metricValue, { color: colors.warning }]}>
            {data.lowStockCount}
          </Text>
        </AppCard>
        <AppCard style={styles.metricCard}>
          <Text style={styles.metricLabel}>Stok Habis</Text>
          <Text style={[styles.metricValue, { color: colors.danger }]}>
            {data.outOfStockCount}
          </Text>
        </AppCard>
      </View>

      <AppCard>
        <Text style={styles.sectionTitle}>Barang Perlu Restok</Text>
        {data.lowStockItems.length === 0 ? (
          <Text style={styles.emptyText}>Semua stok barang aman.</Text>
        ) : (
          data.lowStockItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              activeOpacity={0.75}
              onPress={() =>
                navigation.navigate('ProductDetail', { productId: item.id })
              }
              style={styles.listRow}
            >
              <View style={styles.flexOne}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemCode}>{item.code}</Text>
              </View>
              <Text
                style={[
                  styles.stockCount,
                  {
                    color:
                      item.stockQuantity === 0 ? colors.danger : colors.warning,
                  },
                ]}
              >
                Sisa {item.stockQuantity} / min {item.minimumStock}
              </Text>
            </TouchableOpacity>
          ))
        )}
      </AppCard>

      <AppCard>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Barang Terlaris (7 Hari)</Text>
          {isOwner ? (
            <TouchableOpacity onPress={() => navigation.navigate('Reports')}>
              <Text style={styles.linkText}>Lihat Laporan</Text>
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
              style={styles.listRow}
            >
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>#{idx + 1}</Text>
              </View>
              <Text style={[styles.itemName, styles.flexOne]}>{item.name}</Text>
              <Text style={styles.soldQty}>{item.totalQuantity} terjual</Text>
            </TouchableOpacity>
          ))
        )}
      </AppCard>

      <AppCard>
        <Text style={styles.sectionTitle}>Aktivitas Terbaru</Text>
        {data.recentActivities.length === 0 ? (
          <Text style={styles.emptyText}>Belum ada aktivitas terbaru.</Text>
        ) : (
          data.recentActivities.map((act, idx) => (
            <View key={`${act.type}-${act.at}-${idx}`} style={styles.activityRow}>
              <View style={styles.activityTop}>
                <Badge
                  label={act.type === 'TRANSACTION' ? 'Transaksi' : 'Barang Masuk'}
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
                <Text style={styles.itemCode}>{formatDateTimeWib(act.at)}</Text>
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
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  greetingTextWrap: {
    flex: 1,
  },
  greeting: {
    ...typography.title,
  },
  subGreeting: {
    ...typography.caption,
    marginTop: 2,
  },
  grid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  metricCard: {
    flex: 1,
    padding: spacing.md,
  },
  metricLabel: {
    ...typography.small,
    marginBottom: spacing.xs,
  },
  metricValuePrimary: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.primary,
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.text,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.xs,
  },
  linkText: {
    ...typography.small,
    color: colors.primary,
    fontWeight: '700',
  },
  emptyText: {
    ...typography.caption,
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
  flexOne: {
    flex: 1,
  },
  itemName: {
    ...typography.body,
    fontWeight: '600',
  },
  itemCode: {
    ...typography.small,
  },
  stockCount: {
    fontSize: 13,
    fontWeight: '700',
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
  soldQty: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
  },
  activityRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.xs,
  },
  activityTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  activityLabel: {
    ...typography.body,
  },
});
