import React, { useEffect, useState } from 'react';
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
  DashboardSummary,
  Product,
  StockStatusFilter,
} from '@bengkelku/shared';
import { categoriesApi } from '../api/categories.api';
import { apiGetData, USE_MOCK } from '../api/client';
import { productsApi } from '../api/products.api';
import {
  AppCard,
  Badge,
  EmptyView,
  ErrorView,
  LoadingView,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { MOCK_DASHBOARD } from '../mocks/mockData';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatRupiah } from '../utils/format';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const STOCK_FILTERS: Array<{ label: string; value: StockStatusFilter }> = [
  { label: 'Semua Status', value: StockStatusFilter.ALL },
  { label: 'Stok Aman', value: StockStatusFilter.AVAILABLE },
  { label: 'Menipis', value: StockStatusFilter.LOW },
  { label: 'Habis', value: StockStatusFilter.OUT },
];

export function ProductsScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<
    string | undefined
  >(undefined);
  const [stockStatus, setStockStatus] = useState<StockStatusFilter>(
    StockStatusFilter.ALL,
  );
  const [showInactive, setShowInactive] = useState(false);
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => {
      if (USE_MOCK) return MOCK_DASHBOARD;
      return apiGetData<DashboardSummary>('/dashboard');
    },
    staleTime: 30 * 1000,
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.getAll(),
  });

  const productsQuery = useQuery({
    queryKey: [
      'products',
      {
        page,
        search: debouncedSearch,
        categoryId: selectedCategoryId,
        stockStatus,
        isActive: showInactive ? false : true,
        role: user?.role,
      },
    ],
    queryFn: () =>
      productsApi.list(
        {
          page,
          limit: 10,
          search: debouncedSearch,
          categoryId: selectedCategoryId,
          stockStatus,
          isActive: showInactive ? false : true,
        },
        user?.role,
      ),
  });

  const meta = productsQuery.data?.meta;
  const products = productsQuery.data?.data ?? [];
  const categories = categoriesQuery.data ?? [];

  const totalActive = dashboardQuery.data?.activeProductCount ?? 0;
  const lowCount = dashboardQuery.data?.lowStockCount ?? 0;
  const outCount = dashboardQuery.data?.outOfStockCount ?? 0;
  const safeCount = Math.max(0, totalActive - lowCount - outCount);
  const safePct =
    totalActive > 0 ? Math.round((safeCount / totalActive) * 100) : 0;

  const handleSelectStatFilter = (nextStatus: StockStatusFilter) => {
    setShowInactive(false);
    setStockStatus(nextStatus);
    setPage(1);
  };

  const renderProductCard = ({ item }: { item: Product }) => {
    const isOut = item.stockStatus === 'HABIS';
    const isLow = item.stockStatus === 'MENIPIS';

    const ratio =
      item.minimumStock > 0
        ? Math.min(100, Math.round((item.stockQuantity / item.minimumStock) * 100))
        : item.stockQuantity > 0
          ? 100
          : 0;

    const deficit = Math.max(0, item.minimumStock - item.stockQuantity);

    const meterBg = isOut
      ? 'rgba(255, 218, 214, 0.45)'
      : isLow
        ? 'rgba(255, 247, 237, 0.9)'
        : 'rgba(236, 253, 245, 0.7)';

    const barColor = isOut
      ? colors.danger
      : isLow
        ? colors.warning
        : colors.success;

    const valueColor = isOut
      ? colors.danger
      : isLow
        ? colors.warning
        : colors.success;

    return (
      <AppCard style={styles.productCard}>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            navigation.navigate('ProductDetail', { productId: item.id })
          }
          style={styles.productTopRow}
        >
          <View
            style={[
              styles.thumbBox,
              {
                backgroundColor: isOut
                  ? colors.dangerLight
                  : isLow
                    ? colors.warningLight
                    : colors.surfaceMuted,
              },
            ]}
          >
            <MaterialIcons
              name={isOut ? 'remove-shopping-cart' : 'inventory-2'}
              size={24}
              color={
                isOut
                  ? colors.danger
                  : isLow
                    ? colors.warning
                    : colors.primaryIndigo
              }
            />
          </View>

          <View style={styles.flexOne}>
            <View style={styles.codeRow}>
              <Text style={styles.skuCode}>{item.code}</Text>
              <View style={styles.badgeWrap}>
                <StockBadge status={item.stockStatus} />
                {!item.isActive ? (
                  <Badge
                    label="Nonaktif"
                    bgColor={colors.surfaceLow}
                    textColor={colors.textSecondary}
                  />
                ) : null}
              </View>
            </View>

            <Text style={styles.productName} numberOfLines={2}>
              {item.name}
            </Text>

            <View style={styles.metaLine}>
              <Text style={styles.productMeta} numberOfLines={1}>
                {item.category?.name ?? 'Tanpa Kategori'}
                {item.brand ? ` • ${item.brand}` : ''}
              </Text>
              <Text style={styles.priceText}>
                {formatRupiah(item.sellingPrice)}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {/* Stock Quota Meter & Progress Bar */}
        <View style={[styles.meterBox, { backgroundColor: meterBg }]}>
          <View style={styles.meterTopRow}>
            <Text style={styles.meterLabel}>
              {isOut ? 'Stok Fisik:' : isLow ? 'Sisa Stok:' : 'Stok Tersedia:'}
            </Text>
            <Text style={styles.meterNumbers}>
              <Text style={[styles.meterQty, { color: valueColor }]}>
                {item.stockQuantity}
              </Text>{' '}
              / Min. {item.minimumStock} {item.unit}
            </Text>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${ratio}%`, backgroundColor: barColor },
              ]}
            />
          </View>

          <View style={styles.meterHintRow}>
            <MaterialIcons
              name={
                isOut
                  ? 'error-outline'
                  : isLow
                    ? 'info-outline'
                    : 'check-circle-outline'
              }
              size={14}
              color={valueColor}
            />
            <Text style={[styles.meterHintText, { color: valueColor }]}>
              {isOut
                ? 'Stok habis, segera catat barang masuk.'
                : isLow
                  ? deficit > 0
                    ? `Kurang ${deficit} ${item.unit} dari batas minimum.`
                    : 'Stok berada tepat di batas minimum.'
                  : 'Stok tersedia dalam kondisi aman.'}
            </Text>
          </View>
        </View>

        {/* Card Quick Actions (Role-aware) */}
        <View style={styles.cardActionsRow}>
          <View style={styles.cardActionsLeft}>
            {isOwner ? (
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.secondaryActionBtn}
                onPress={() =>
                  navigation.navigate('ProductForm', { productId: item.id })
                }
              >
                <MaterialIcons name="edit" size={16} color={colors.text} />
                <Text style={styles.secondaryActionText}>Sunting</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              activeOpacity={0.8}
              style={styles.secondaryActionBtn}
              onPress={() =>
                navigation.navigate('ProductDetail', { productId: item.id })
              }
            >
              <MaterialIcons
                name="visibility"
                size={16}
                color={colors.textSecondary}
              />
              <Text style={styles.secondaryActionText}>Detail</Text>
            </TouchableOpacity>
          </View>

          {item.isActive ? (
            <TouchableOpacity
              activeOpacity={0.85}
              style={[
                styles.restockActionBtn,
                isOut && styles.restockActionDanger,
              ]}
              onPress={() =>
                navigation.navigate('StockIn', { productId: item.id })
              }
            >
              <MaterialIcons
                name={isOut ? 'bolt' : 'move-to-inbox'}
                size={15}
                color={colors.white}
              />
              <Text style={styles.restockActionText}>
                {isOut ? 'Restok Segera' : '+ Masuk'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </AppCard>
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
          <Text style={styles.boldText}>{meta.total} barang</Text>
        </Text>
        <View style={styles.paginationControls}>
          <TouchableOpacity
            disabled={page <= 1}
            onPress={() => setPage((p) => Math.max(1, p - 1))}
            style={[styles.pageBtn, page <= 1 && styles.pageBtnDisabled]}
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
      {/* Page Title & Sub-navigation */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons
              name="inventory-2"
              size={13}
              color={colors.primary}
            />
            <Text style={styles.introPillPrimaryText}>
              Inventaris Suku Cadang
            </Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>BengkelKu</Text>
          </View>
        </View>

        <Text style={styles.pageTitle}>Manajemen Barang & Stok</Text>
        <Text style={styles.pageSubtitle}>
          Pantau stok suku cadang secara real-time, catat barang masuk, dan
          kelola data barang bengkel.
        </Text>

        {/* Sub-nav Quick Tabs */}
        <View style={styles.subTabBar}>
          <View style={[styles.subTab, styles.subTabActive]}>
            <Text style={[styles.subTabText, styles.subTabTextActive]}>
              Daftar Barang
            </Text>
          </View>
          <TouchableOpacity
            style={styles.subTab}
            onPress={() => navigation.navigate('StockIn', {})}
          >
            <Text style={styles.subTabText}>Barang Masuk</Text>
          </TouchableOpacity>
          {isOwner ? (
            <TouchableOpacity
              style={styles.subTab}
              onPress={() => navigation.navigate('Categories')}
            >
              <Text style={styles.subTabText}>Kategori</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* 2x2 Summary Stats Grid (tappable to filter!) */}
      <View style={styles.statsGrid}>
        <TouchableOpacity
          activeOpacity={0.85}
          style={[
            styles.statCard,
            stockStatus === StockStatusFilter.ALL &&
              !showInactive &&
              styles.statCardSelected,
          ]}
          onPress={() => handleSelectStatFilter(StockStatusFilter.ALL)}
        >
          <View style={styles.statTopRow}>
            <View style={styles.statIconBlue}>
              <MaterialIcons
                name="inventory-2"
                size={18}
                color={colors.primaryHero}
              />
            </View>
            <Text style={styles.statTinyMeta}>
              {categories.length} Kategori
            </Text>
          </View>
          <Text style={styles.statLabel}>Total Barang Aktif</Text>
          <Text style={[styles.statNumber, { color: colors.primaryHero }]}>
            {totalActive} <Text style={styles.statUnit}>SKU</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[
            styles.statCard,
            stockStatus === StockStatusFilter.AVAILABLE &&
              styles.statCardSelected,
          ]}
          onPress={() => handleSelectStatFilter(StockStatusFilter.AVAILABLE)}
        >
          <View style={styles.statTopRow}>
            <View style={styles.statIconGreen}>
              <MaterialIcons
                name="verified"
                size={18}
                color={colors.success}
              />
            </View>
            <View style={styles.statBadgeGreen}>
              <Text style={styles.statBadgeGreenText}>{safePct}%</Text>
            </View>
          </View>
          <Text style={styles.statLabel}>Stok Aman</Text>
          <Text style={[styles.statNumber, { color: colors.success }]}>
            {safeCount} <Text style={styles.statUnit}>SKU</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[
            styles.statCard,
            stockStatus === StockStatusFilter.LOW && styles.statCardSelected,
          ]}
          onPress={() => handleSelectStatFilter(StockStatusFilter.LOW)}
        >
          <View style={styles.statTopRow}>
            <View style={styles.statIconAmber}>
              <MaterialIcons name="warning" size={18} color={colors.warning} />
            </View>
            <View style={styles.statBadgeAmber}>
              <Text style={styles.statBadgeAmberText}>Perhatian</Text>
            </View>
          </View>
          <Text style={styles.statLabel}>Stok Menipis</Text>
          <Text style={[styles.statNumber, { color: colors.warning }]}>
            {lowCount} <Text style={styles.statUnit}>SKU</Text>
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[
            styles.statCard,
            stockStatus === StockStatusFilter.OUT && styles.statCardSelected,
          ]}
          onPress={() => handleSelectStatFilter(StockStatusFilter.OUT)}
        >
          <View style={styles.statTopRow}>
            <View style={styles.statIconRed}>
              <MaterialIcons
                name="remove-shopping-cart"
                size={18}
                color={colors.danger}
              />
            </View>
            <View style={styles.statBadgeRed}>
              <Text style={styles.statBadgeRedText}>Kritis</Text>
            </View>
          </View>
          <Text style={styles.statLabel}>Stok Habis</Text>
          <Text style={[styles.statNumber, { color: colors.danger }]}>
            {outCount} <Text style={styles.statUnit}>SKU</Text>
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <MaterialIcons name="search" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari nama barang atau kode..."
          placeholderTextColor={colors.textMuted}
          value={searchInput}
          onChangeText={setSearchInput}
          autoCapitalize="none"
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

      {/* Status & Active Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipRow}
      >
        {STOCK_FILTERS.map((f) => {
          const active = stockStatus === f.value;
          return (
            <TouchableOpacity
              key={f.value}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => {
                setStockStatus(f.value);
                setPage(1);
              }}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          );
        })}
        {isOwner ? (
          <TouchableOpacity
            style={[styles.chip, showInactive && styles.chipWarnActive]}
            onPress={() => {
              setShowInactive((prev) => !prev);
              setPage(1);
            }}
          >
            <Text
              style={[styles.chipText, showInactive && styles.chipWarnText]}
            >
              {showInactive ? 'Menampilkan Nonaktif' : 'Hanya Aktif'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* Category Filter Chips */}
      {categories.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          <TouchableOpacity
            style={[
              styles.chip,
              selectedCategoryId === undefined && styles.chipActive,
            ]}
            onPress={() => {
              setSelectedCategoryId(undefined);
              setPage(1);
            }}
          >
            <Text
              style={[
                styles.chipText,
                selectedCategoryId === undefined && styles.chipTextActive,
              ]}
            >
              Semua Kategori ({categories.length})
            </Text>
          </TouchableOpacity>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => {
                  setSelectedCategoryId(cat.id);
                  setPage(1);
                }}
              >
                <Text
                  style={[styles.chipText, active && styles.chipTextActive]}
                >
                  {cat.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {/* Prominent CTA Button (Owner: Tambah Barang, Kasir: Barang Masuk) */}
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.prominentCta}
        onPress={() =>
          isOwner
            ? navigation.navigate('ProductForm', {})
            : navigation.navigate('StockIn', {})
        }
      >
        <MaterialIcons
          name={isOwner ? 'add-circle' : 'move-to-inbox'}
          size={20}
          color={colors.white}
        />
        <Text style={styles.prominentCtaText}>
          {isOwner ? '+ Tambah Barang Baru' : '+ Catat Barang Masuk'}
        </Text>
        <MaterialIcons
          name="arrow-forward"
          size={18}
          color={colors.white}
          style={styles.ctaArrow}
        />
      </TouchableOpacity>

      {/* Section Heading */}
      <View style={styles.catalogHeader}>
        <Text style={styles.catalogTitle}>Katalog Barang Bengkel</Text>
        <Text style={styles.catalogCount}>
          {meta ? `${products.length} dari ${meta.total} item` : ''}
        </Text>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {productsQuery.isLoading && products.length === 0 ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {listHeader}
          <View style={styles.stateWrap}>
            <LoadingView message="Memuat daftar barang..." />
          </View>
        </ScrollView>
      ) : productsQuery.isError ? (
        <ScrollView contentContainerStyle={styles.listContent}>
          {listHeader}
          <View style={styles.stateWrap}>
            <ErrorView
              message={getFriendlyErrorMessage(
                productsQuery.error,
                'Gagal memuat barang',
              )}
              onRetry={() => void productsQuery.refetch()}
            />
          </View>
        </ScrollView>
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          renderItem={renderProductCard}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <View style={styles.stateWrap}>
              <EmptyView
                title="Barang tidak ditemukan"
                description="Coba ubah kata kunci pencarian atau filter."
                actionLabel={isOwner ? 'Tambah Barang Baru' : undefined}
                onAction={
                  isOwner
                    ? () => navigation.navigate('ProductForm', {})
                    : undefined
                }
              />
            </View>
          }
          ListFooterComponent={renderPageButtons() ?? undefined}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={productsQuery.isRefetching}
              onRefresh={() => {
                void productsQuery.refetch();
                void dashboardQuery.refetch();
              }}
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
  },
  pageIntro: {
    gap: spacing.xs,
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
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: spacing.sm,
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
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  introPillMutedText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.primaryHero,
    letterSpacing: -0.3,
  },
  pageSubtitle: {
    ...typography.caption,
    lineHeight: 18,
  },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    padding: 4,
    gap: 4,
    marginTop: spacing.xs,
  },
  subTab: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  subTabActive: {
    backgroundColor: colors.surface,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    elevation: 1,
  },
  subTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  subTabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statCard: {
    width: '48.5%',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.md,
    gap: 4,
    elevation: 1,
  },
  statCardSelected: {
    borderColor: colors.primary,
    borderWidth: 1.5,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  statIconBlue: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconGreen: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconAmber: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.warningLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statIconRed: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTinyMeta: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  statBadgeGreen: {
    backgroundColor: colors.successLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  statBadgeGreenText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  statBadgeAmber: {
    backgroundColor: colors.warningLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  statBadgeAmberText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.warning,
  },
  statBadgeRed: {
    backgroundColor: colors.danger,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  statBadgeRedText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.white,
  },
  statLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  statNumber: {
    fontSize: 22,
    fontWeight: '800',
  },
  statUnit: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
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
  },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipActive: {
    backgroundColor: colors.primaryLight,
    borderColor: colors.primary,
  },
  chipWarnActive: {
    backgroundColor: colors.warningLight,
    borderColor: colors.warning,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.primaryDark,
  },
  chipWarnText: {
    color: colors.warning,
  },
  prominentCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 13,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    elevation: 2,
  },
  prominentCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.white,
  },
  ctaArrow: {
    marginLeft: 'auto',
    opacity: 0.85,
  },
  catalogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: spacing.xs,
  },
  catalogTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.primaryHero,
  },
  catalogCount: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  productCard: {
    gap: spacing.md,
  },
  productTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  thumbBox: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  skuCode: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    letterSpacing: 0.4,
  },
  badgeWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  productName: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
    marginTop: 2,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: 4,
  },
  productMeta: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
  },
  priceText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  meterBox: {
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: 6,
  },
  meterTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  meterLabel: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  meterNumbers: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  meterQty: {
    fontSize: 15,
    fontWeight: '800',
  },
  progressTrack: {
    height: 7,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15, 23, 42, 0.08)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  meterHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  meterHintText: {
    fontSize: 11,
    fontWeight: '500',
    flex: 1,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardActionsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
  },
  secondaryActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.text,
  },
  restockActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.primary,
  },
  restockActionDanger: {
    backgroundColor: colors.danger,
  },
  restockActionText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.white,
  },
  paginationCard: {
    alignItems: 'center',
    gap: spacing.sm,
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
    gap: 6,
  },
  pageBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pageBtnActive: {
    backgroundColor: colors.primary,
  },
  pageBtnDisabled: {
    opacity: 0.4,
  },
  pageBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  pageBtnTextActive: {
    color: colors.white,
  },
  stateWrap: {
    minHeight: 220,
    justifyContent: 'center',
  },
});
