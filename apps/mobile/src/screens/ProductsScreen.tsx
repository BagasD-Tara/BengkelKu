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
import { Product, StockStatusFilter } from '@bengkelku/shared';
import { categoriesApi } from '../api/categories.api';
import { productsApi } from '../api/products.api';
import {
  AppButton,
  AppCard,
  AppInput,
  Badge,
  EmptyView,
  ErrorView,
  LoadingView,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatRupiah } from '../utils/format';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const STOCK_FILTERS: Array<{ label: string; value: StockStatusFilter }> = [
  { label: 'Semua', value: StockStatusFilter.ALL },
  { label: 'Menipis', value: StockStatusFilter.LOW },
  { label: 'Habis', value: StockStatusFilter.OUT },
  { label: 'Tersedia', value: StockStatusFilter.AVAILABLE },
];

export function ProductsScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner } = useAuth();

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | undefined>(
    undefined,
  );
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

  const renderItem = ({ item }: { item: Product }) => (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() =>
        navigation.navigate('ProductDetail', { productId: item.id })
      }
    >
      <AppCard style={styles.productCard}>
        <View style={styles.cardTopRow}>
          <View style={styles.flexOne}>
            <Text style={styles.productCode}>
              {item.code}
              {item.category ? ` • ${item.category.name}` : ''}
            </Text>
            <Text style={styles.productName}>{item.name}</Text>
            {item.brand ? (
              <Text style={styles.productBrand}>Merek: {item.brand}</Text>
            ) : null}
          </View>
          <View style={styles.badgeCol}>
            <StockBadge status={item.stockStatus} />
            {!item.isActive ? (
              <Badge
                label="Nonaktif"
                bgColor={colors.surfaceMuted}
                textColor={colors.textSecondary}
              />
            ) : null}
          </View>
        </View>

        <View style={styles.cardBottomRow}>
          <Text style={styles.price}>{formatRupiah(item.sellingPrice)}</Text>
          <Text style={styles.stockText}>
            Stok: <Text style={styles.stockBold}>{item.stockQuantity}</Text>{' '}
            {item.unit} (min {item.minimumStock})
          </Text>
        </View>
      </AppCard>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <View style={styles.topControls}>
        <View style={styles.actionRow}>
          <View style={styles.flexOne}>
            <AppButton
              title="+ Barang Masuk"
              variant="secondary"
              onPress={() => navigation.navigate('StockIn', {})}
            />
          </View>
          {isOwner ? (
            <View style={styles.flexOne}>
              <AppButton
                title="+ Tambah Barang"
                variant="primary"
                onPress={() => navigation.navigate('ProductForm', {})}
              />
            </View>
          ) : null}
        </View>

        <AppInput
          placeholder="Cari nama atau kode barang..."
          value={searchInput}
          onChangeText={setSearchInput}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.searchInput}
        />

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
              style={[styles.chip, showInactive && styles.chipWarningActive]}
              onPress={() => {
                setShowInactive((prev) => !prev);
                setPage(1);
              }}
            >
              <Text
                style={[
                  styles.chipText,
                  showInactive && styles.chipWarningText,
                ]}
              >
                {showInactive ? 'Tampilkan Nonaktif' : 'Hanya Aktif'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>

        {categoriesQuery.data && categoriesQuery.data.length > 0 ? (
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
                Semua Kategori
              </Text>
            </TouchableOpacity>
            {categoriesQuery.data.map((cat) => {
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
      </View>

      {productsQuery.isLoading ? (
        <LoadingView message="Memuat daftar barang..." />
      ) : productsQuery.isError ? (
        <ErrorView
          message={getFriendlyErrorMessage(
            productsQuery.error,
            'Gagal memuat barang',
          )}
          onRetry={() => void productsQuery.refetch()}
        />
      ) : products.length === 0 ? (
        <EmptyView
          title="Barang tidak ditemukan"
          description="Coba ubah kata kunci pencarian atau filter."
          actionLabel={isOwner ? 'Tambah Barang Baru' : undefined}
          onAction={
            isOwner ? () => navigation.navigate('ProductForm', {}) : undefined
          }
        />
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={productsQuery.isRefetching}
              onRefresh={() => void productsQuery.refetch()}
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
    gap: spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  searchInput: {
    paddingVertical: spacing.xs,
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
  chipWarningActive: {
    backgroundColor: colors.warningLight,
    borderColor: colors.warning,
  },
  chipText: {
    ...typography.small,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.primaryDark,
  },
  chipWarningText: {
    color: colors.warning,
  },
  listContent: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  productCard: {
    gap: spacing.sm,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  flexOne: {
    flex: 1,
  },
  badgeCol: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  productCode: {
    ...typography.small,
    color: colors.textSecondary,
  },
  productName: {
    ...typography.subtitle,
    marginTop: 2,
  },
  productBrand: {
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
  },
  price: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.primary,
  },
  stockText: {
    ...typography.caption,
  },
  stockBold: {
    fontWeight: '700',
    color: colors.text,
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
