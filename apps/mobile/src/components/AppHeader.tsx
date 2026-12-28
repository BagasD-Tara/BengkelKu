import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DashboardSummary,
  Role,
  computeStockStatus,
} from '@bengkelku/shared';
import { apiGetData, USE_MOCK } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { MOCK_DASHBOARD } from '../mocks/mockData';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { AppButton } from './AppButton';
import { StockBadge } from './Badge';

type NavProp = NativeStackNavigationProp<RootStackParamList>;
type NotifFilter = 'ALL' | 'HABIS' | 'MENIPIS';

interface AppHeaderProps {
  title?: string;
}

export function AppHeader({ title }: AppHeaderProps) {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner } = useAuth();
  const [showNotifSheet, setShowNotifSheet] = useState(false);
  const [filter, setFilter] = useState<NotifFilter>('ALL');

  const { data: dashboard } = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      if (USE_MOCK) return MOCK_DASHBOARD;
      return apiGetData<DashboardSummary>('/dashboard');
    },
    staleTime: 30 * 1000,
  });

  const outCount = dashboard?.outOfStockCount ?? 0;
  const lowCount = dashboard?.lowStockCount ?? 0;
  const alertCount = outCount + lowCount;
  const alertItems = dashboard?.lowStockItems ?? [];

  const filteredItems = useMemo(() => {
    const sorted = [...alertItems].sort(
      (a, b) => a.stockQuantity - b.stockQuantity,
    );
    if (filter === 'ALL') return sorted;
    return sorted.filter(
      (item) =>
        computeStockStatus(item.stockQuantity, item.minimumStock) === filter,
    );
  }, [alertItems, filter]);

  const handleClose = () => {
    setShowNotifSheet(false);
    setFilter('ALL');
  };

  const handleOpenProductDetail = (productId: string) => {
    handleClose();
    navigation.navigate('ProductDetail', { productId });
  };

  const handleOpenStockIn = (productId?: string) => {
    handleClose();
    navigation.navigate('StockIn', productId ? { productId } : {});
  };

  return (
    <>
      <SafeAreaView edges={['top']} style={styles.safeTop}>
        <View style={styles.bar}>
          <View style={styles.left}>
            <View style={styles.logoBox}>
              <MaterialIcons name="build" size={19} color={colors.white} />
            </View>
            <View>
              <Text style={styles.brandTitle}>{title ?? 'BengkelKu'}</Text>
              <Text style={styles.roleSub}>
                {user?.role === Role.OWNER || isOwner ? 'Owner' : 'Kasir'}
              </Text>
            </View>
          </View>

          <View style={styles.right}>
            <TouchableOpacity
              onPress={() => setShowNotifSheet(true)}
              style={styles.bellBtn}
              accessibilityLabel="Notifikasi stok"
            >
              <MaterialIcons
                name={alertCount > 0 ? 'notifications-active' : 'notifications-none'}
                size={22}
                color={alertCount > 0 ? colors.primaryHero : colors.textSecondary}
              />
              {alertCount > 0 ? (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {alertCount > 9 ? '9+' : alertCount}
                  </Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation.navigate('Profile')}
              style={styles.avatarBtn}
              accessibilityLabel="Profil pengguna"
            >
              <MaterialIcons name="person" size={18} color={colors.white} />
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>

      {/* MODERN BOTTOM SHEET NOTIFICATION CENTER */}
      <Modal
        visible={showNotifSheet}
        transparent
        animationType="slide"
        onRequestClose={handleClose}
      >
        <View style={styles.sheetRoot}>
          <Pressable style={styles.backdrop} onPress={handleClose} />

          <View style={styles.sheetContainer}>
            {/* Drag Handle */}
            <View style={styles.handleWrap}>
              <View style={styles.handleBar} />
            </View>

            {/* Sheet Header */}
            <View style={styles.sheetHeader}>
              <View style={styles.sheetHeaderLeft}>
                <View style={styles.headerBellCircle}>
                  <MaterialIcons
                    name={alertCount > 0 ? 'notifications-active' : 'notifications'}
                    size={20}
                    color={colors.primaryHero}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.sheetTitle}>Pusat Notifikasi</Text>
                  <Text style={styles.sheetSubtitle}>
                    {alertCount > 0
                      ? `${alertCount} barang perlu segera di-restok`
                      : 'Semua stok bengkel dalam kondisi aman'}
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={styles.closeBtn}
                onPress={handleClose}
                accessibilityLabel="Tutup notifikasi"
              >
                <MaterialIcons
                  name="close"
                  size={20}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            {alertCount === 0 || alertItems.length === 0 ? (
              <View style={styles.safeWrap}>
                <View style={styles.safeCard}>
                  <View style={styles.safeIconCircle}>
                    <MaterialIcons
                      name="verified"
                      size={34}
                      color={colors.success}
                    />
                  </View>
                  <Text style={styles.safeTitle}>Semua Stok Aman</Text>
                  <Text style={styles.safeDesc}>
                    Seluruh suku cadang dan pelumas saat ini tersedia di atas
                    batas stok minimum.
                  </Text>
                </View>
              </View>
            ) : (
              <>
                {/* Hero Royal-Blue Summary Banner */}
                <View style={styles.heroStripWrap}>
                  <View style={styles.heroStrip}>
                    <View style={styles.heroStatItem}>
                      <View style={styles.heroStatLabelRow}>
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: '#fca5a5' },
                          ]}
                        />
                        <Text style={styles.heroStatLabel}>Stok Habis</Text>
                      </View>
                      <Text style={styles.heroStatNumber}>
                        {outCount}{' '}
                        <Text style={styles.heroStatUnit}>barang</Text>
                      </Text>
                    </View>

                    <View style={styles.heroDivider} />

                    <View style={styles.heroStatItem}>
                      <View style={styles.heroStatLabelRow}>
                        <View
                          style={[
                            styles.statusDot,
                            { backgroundColor: '#fdba74' },
                          ]}
                        />
                        <Text style={styles.heroStatLabel}>Stok Menipis</Text>
                      </View>
                      <Text style={styles.heroStatNumber}>
                        {lowCount}{' '}
                        <Text style={styles.heroStatUnit}>barang</Text>
                      </Text>
                    </View>
                  </View>
                </View>

                {/* Filter Chips */}
                <View style={styles.filterRow}>
                  {(
                    [
                      { key: 'ALL', label: `Semua (${alertItems.length})` },
                      { key: 'HABIS', label: `Habis (${outCount})` },
                      { key: 'MENIPIS', label: `Menipis (${lowCount})` },
                    ] as Array<{ key: NotifFilter; label: string }>
                  ).map((tab) => {
                    const active = filter === tab.key;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        style={[
                          styles.filterChip,
                          active && styles.filterChipActive,
                          active &&
                            tab.key === 'HABIS' &&
                            styles.filterChipDanger,
                          active &&
                            tab.key === 'MENIPIS' &&
                            styles.filterChipWarn,
                        ]}
                        onPress={() => setFilter(tab.key)}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            active && styles.filterChipTextActive,
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Notification Item Cards */}
                <ScrollView
                  style={styles.listScroll}
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                >
                  {filteredItems.length === 0 ? (
                    <Text style={styles.emptyFilterText}>
                      Tidak ada barang pada kategori peringatan ini.
                    </Text>
                  ) : (
                    filteredItems.map((item) => {
                      const status = computeStockStatus(
                        item.stockQuantity,
                        item.minimumStock,
                      );
                      const isOut = status === 'HABIS';
                      const accent = isOut ? colors.danger : colors.warning;
                      const ratio =
                        item.minimumStock > 0
                          ? Math.min(
                              100,
                              Math.round(
                                (item.stockQuantity / item.minimumStock) * 100,
                              ),
                            )
                          : 0;
                      const deficit = Math.max(
                        0,
                        item.minimumStock - item.stockQuantity,
                      );

                      return (
                        <View key={item.id} style={styles.notifCard}>
                          <View
                            style={[
                              styles.cardAccent,
                              { backgroundColor: accent },
                            ]}
                          />
                          <View style={styles.cardBody}>
                            {/* Top Row */}
                            <View style={styles.cardTopRow}>
                              <View
                                style={[
                                  styles.cardIconBox,
                                  {
                                    backgroundColor: isOut
                                      ? colors.dangerLight
                                      : colors.warningLight,
                                  },
                                ]}
                              >
                                <MaterialIcons
                                  name={
                                    isOut ? 'remove-shopping-cart' : 'warning'
                                  }
                                  size={18}
                                  color={accent}
                                />
                              </View>
                              <View style={styles.flexOne}>
                                <Text style={styles.itemSku}>{item.code}</Text>
                                <Text
                                  style={styles.itemName}
                                  numberOfLines={1}
                                >
                                  {item.name}
                                </Text>
                              </View>
                              <StockBadge status={status} />
                            </View>

                            {/* Progress Bar & Deficit */}
                            <View style={styles.meterWrap}>
                              <View style={styles.meterLabelRow}>
                                <Text style={styles.meterHint}>
                                  {isOut
                                    ? 'Stok kosong di gudang'
                                    : deficit > 0
                                      ? `Kurang ${deficit} dari batas min.`
                                      : 'Tepat di batas minimum'}
                                </Text>
                                <Text style={styles.meterNumbers}>
                                  <Text
                                    style={[
                                      styles.meterQty,
                                      { color: accent },
                                    ]}
                                  >
                                    {item.stockQuantity}
                                  </Text>{' '}
                                  / {item.minimumStock}
                                </Text>
                              </View>
                              <View style={styles.progressTrack}>
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${Math.max(ratio, isOut ? 0 : 8)}%`,
                                      backgroundColor: accent,
                                    },
                                  ]}
                                />
                              </View>
                            </View>

                            {/* Quick Action Footer */}
                            <View style={styles.cardActionRow}>
                              <TouchableOpacity
                                style={styles.detailLinkBtn}
                                onPress={() => handleOpenProductDetail(item.id)}
                              >
                                <Text style={styles.detailLinkText}>
                                  Lihat Detail
                                </Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                activeOpacity={0.85}
                                style={[
                                  styles.restockBtn,
                                  isOut && styles.restockBtnDanger,
                                ]}
                                onPress={() => handleOpenStockIn(item.id)}
                              >
                                <MaterialIcons
                                  name="move-to-inbox"
                                  size={14}
                                  color={colors.white}
                                />
                                <Text style={styles.restockBtnText}>
                                  Restok
                                </Text>
                                <MaterialIcons
                                  name="arrow-forward"
                                  size={14}
                                  color={colors.white}
                                />
                              </TouchableOpacity>
                            </View>
                          </View>
                        </View>
                      );
                    })
                  )}
                </ScrollView>
              </>
            )}

            {/* Sticky Bottom Bar */}
            <View style={styles.sheetFooter}>
              {alertCount > 0 ? (
                <View style={styles.footerRow}>
                  <View style={styles.flexOne}>
                    <AppButton
                      title="Tutup"
                      variant="outline"
                      onPress={handleClose}
                    />
                  </View>
                  <View style={styles.flexOne}>
                    <AppButton
                      title="Catat Masuk"
                      onPress={() => handleOpenStockIn()}
                    />
                  </View>
                </View>
              ) : (
                <AppButton title="Tutup" onPress={handleClose} />
              )}
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  safeTop: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  bar: {
    height: 60,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  logoBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryIndigo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.primaryHero,
    lineHeight: 20,
  },
  roleSub: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    lineHeight: 14,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  bellBadge: {
    position: 'absolute',
    top: 5,
    right: 4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  bellBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.white,
  },
  avatarBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primaryHero,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(9, 20, 38, 0.52)',
  },
  sheetContainer: {
    backgroundColor: colors.background,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '85%',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 12,
  },
  handleWrap: {
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 4,
    backgroundColor: colors.surface,
  },
  handleBar: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    paddingBottom: spacing.md,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  sheetHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  headerBellCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  sheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
  },
  sheetSubtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStripWrap: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  heroStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  heroStatItem: {
    flex: 1,
    gap: 2,
  },
  heroStatLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  heroStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
  },
  heroStatNumber: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
    marginTop: 2,
  },
  heroStatUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  heroDivider: {
    width: 1,
    height: 36,
    backgroundColor: 'rgba(255,255,255,0.2)',
    marginHorizontal: spacing.md,
  },
  filterRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  filterChipDanger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  filterChipWarn: {
    backgroundColor: colors.warning,
    borderColor: colors.warning,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterChipTextActive: {
    color: colors.white,
  },
  listScroll: {
    maxHeight: 340,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  emptyFilterText: {
    ...typography.caption,
    textAlign: 'center',
    paddingVertical: spacing.lg,
  },
  notifCard: {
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
  cardAccent: {
    width: 4,
  },
  cardBody: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  cardIconBox: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemSku: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.primaryIndigo,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
    marginTop: 1,
  },
  meterWrap: {
    backgroundColor: colors.surfaceLow,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: 6,
  },
  meterLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  meterHint: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  meterNumbers: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  meterQty: {
    fontSize: 13,
    fontWeight: '800',
  },
  progressTrack: {
    height: 6,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: 2,
  },
  detailLinkBtn: {
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  detailLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryIndigo,
  },
  restockBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  restockBtnDanger: {
    backgroundColor: colors.danger,
  },
  restockBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
  },
  safeWrap: {
    padding: spacing.lg,
  },
  safeCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.xs,
  },
  safeIconCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  safeTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.success,
  },
  safeDesc: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
  },
  sheetFooter: {
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  footerRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});
