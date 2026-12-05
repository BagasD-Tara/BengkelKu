import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MovementType, StockMovement } from '@bengkelku/shared';
import { productsApi } from '../api/products.api';
import { stockApi } from '../api/stock.api';
import {
  AppButton,
  AppCard,
  Badge,
  ErrorView,
  LoadingView,
  ScreenContainer,
  StockBadge,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateTimeWib, formatRupiah } from '../utils/format';

type DetailRoute = RouteProp<RootStackParamList, 'ProductDetail'>;
type NavProp = NativeStackNavigationProp<RootStackParamList>;

const MOVEMENT_BADGE_MAP: Record<
  MovementType,
  { label: string; bg: string; fg: string }
> = {
  [MovementType.MASUK]: {
    label: 'MASUK',
    bg: colors.successLight,
    fg: colors.success,
  },
  [MovementType.JUAL]: {
    label: 'JUAL',
    bg: colors.primaryLight,
    fg: colors.primaryDark,
  },
  [MovementType.BATAL]: {
    label: 'BATAL',
    bg: colors.warningLight,
    fg: colors.warning,
  },
  [MovementType.PENYESUAIAN]: {
    label: 'PENYESUAIAN',
    bg: colors.surfaceMuted,
    fg: colors.textSecondary,
  },
};

export function ProductDetailScreen() {
  const route = useRoute<DetailRoute>();
  const navigation = useNavigation<NavProp>();
  const queryClient = useQueryClient();
  const { user, isOwner } = useAuth();
  const { productId } = route.params;

  const productQuery = useQuery({
    queryKey: ['product', productId, user?.role],
    queryFn: () => productsApi.getById(productId, user?.role),
  });

  const movementsQuery = useQuery({
    queryKey: ['stock-movements', { productId }],
    queryFn: () => stockApi.listMovements({ productId, limit: 20 }),
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (nextActive: boolean) =>
      productsApi.update(productId, { isActive: nextActive }, user?.role),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['products'] });
      void queryClient.invalidateQueries({ queryKey: ['product', productId] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert(
        'Gagal',
        getFriendlyErrorMessage(err, 'Gagal mengubah status barang'),
      );
    },
  });

  if (productQuery.isLoading) {
    return (
      <ScreenContainer scrollable={false}>
        <LoadingView message="Memuat detail barang..." />
      </ScreenContainer>
    );
  }

  if (productQuery.isError || !productQuery.data) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          message={getFriendlyErrorMessage(
            productQuery.error,
            'Gagal memuat detail barang',
          )}
          onRetry={() => void productQuery.refetch()}
        />
      </ScreenContainer>
    );
  }

  const product = productQuery.data;
  const movements = movementsQuery.data?.data ?? [];

  const handleToggleActive = () => {
    const nextState = !product.isActive;
    Alert.alert(
      nextState ? 'Aktifkan Barang' : 'Nonaktifkan Barang',
      nextState
        ? `Aktifkan kembali ${product.name}?`
        : `Nonaktifkan ${product.name}? Barang nonaktif tidak bisa dijual di kasir.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextState ? 'Aktifkan' : 'Nonaktifkan',
          style: nextState ? 'default' : 'destructive',
          onPress: () => toggleActiveMutation.mutate(nextState),
        },
      ],
    );
  };

  return (
    <ScreenContainer>
      <AppCard>
        <View style={styles.headerRow}>
          <View style={styles.flexOne}>
            <Text style={styles.code}>
              {product.code}
              {product.category ? ` • ${product.category.name}` : ''}
            </Text>
            <Text style={styles.name}>{product.name}</Text>
            {product.brand ? (
              <Text style={styles.brand}>Merek: {product.brand}</Text>
            ) : null}
          </View>
          <View style={styles.badgeCol}>
            <StockBadge status={product.stockStatus} />
            {!product.isActive ? (
              <Badge
                label="Nonaktif"
                bgColor={colors.dangerLight}
                textColor={colors.danger}
              />
            ) : null}
          </View>
        </View>

        <View style={styles.infoGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Stok Saat Ini</Text>
            <Text style={styles.infoValue}>
              {product.stockQuantity} {product.unit}
            </Text>
          </View>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Stok Minimum</Text>
            <Text style={styles.infoValue}>
              {product.minimumStock} {product.unit}
            </Text>
          </View>
        </View>

        <View style={styles.infoGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>Harga Jual</Text>
            <Text style={[styles.infoValue, { color: colors.primary }]}>
              {formatRupiah(product.sellingPrice)}
            </Text>
          </View>
          {isOwner && product.purchasePrice !== undefined ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Harga Beli (Owner)</Text>
              <Text style={styles.infoValue}>
                {formatRupiah(product.purchasePrice)}
              </Text>
            </View>
          ) : null}
        </View>
      </AppCard>

      <View style={styles.actionGroup}>
        {product.isActive ? (
          <AppButton
            title="Catat Barang Masuk"
            variant="primary"
            onPress={() =>
              navigation.navigate('StockIn', { productId: product.id })
            }
          />
        ) : null}
        {isOwner ? (
          <View style={styles.ownerActionRow}>
            <View style={styles.flexOne}>
              <AppButton
                title="Edit Barang"
                variant="secondary"
                onPress={() =>
                  navigation.navigate('ProductForm', { productId: product.id })
                }
              />
            </View>
            <View style={styles.flexOne}>
              <AppButton
                title={product.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                variant={product.isActive ? 'danger' : 'outline'}
                loading={toggleActiveMutation.isPending}
                onPress={handleToggleActive}
              />
            </View>
          </View>
        ) : null}
      </View>

      <AppCard>
        <Text style={styles.sectionTitle}>Riwayat Pergerakan Stok</Text>
        {movementsQuery.isLoading ? (
          <Text style={styles.mutedText}>Memuat riwayat stok...</Text>
        ) : movementsQuery.isError ? (
          <Text style={[styles.mutedText, { color: colors.danger }]}>
            Gagal memuat riwayat stok.
          </Text>
        ) : movements.length === 0 ? (
          <Text style={styles.mutedText}>
            Belum ada pergerakan stok untuk barang ini.
          </Text>
        ) : (
          movements.map((mov: StockMovement) => {
            const style = MOVEMENT_BADGE_MAP[mov.movementType];
            const sign = mov.quantityChange > 0 ? '+' : '';
            return (
              <View key={mov.id} style={styles.movementRow}>
                <View style={styles.movementHeader}>
                  <Badge
                    label={style.label}
                    bgColor={style.bg}
                    textColor={style.fg}
                  />
                  <Text
                    style={[
                      styles.qtyChange,
                      {
                        color:
                          mov.quantityChange >= 0
                            ? colors.success
                            : colors.danger,
                      },
                    ]}
                  >
                    {sign}
                    {mov.quantityChange} {product.unit} (Stok: {mov.stockAfter})
                  </Text>
                </View>
                <Text style={styles.movementMeta}>
                  {mov.user?.name ?? 'Pengguna'} •{' '}
                  {formatDateTimeWib(mov.createdAt)}
                </Text>
                {mov.notes ? (
                  <Text style={styles.movementNotes}>Catatan: {mov.notes}</Text>
                ) : null}
              </View>
            );
          })
        )}
      </AppCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  flexOne: {
    flex: 1,
  },
  badgeCol: {
    alignItems: 'flex-end',
    gap: spacing.xs,
  },
  code: {
    ...typography.small,
  },
  name: {
    ...typography.title,
    marginTop: 2,
  },
  brand: {
    ...typography.caption,
    marginTop: 2,
  },
  infoGrid: {
    flexDirection: 'row',
    gap: spacing.md,
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  infoBox: {
    flex: 1,
  },
  infoLabel: {
    ...typography.small,
  },
  infoValue: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
    marginTop: 2,
  },
  actionGroup: {
    gap: spacing.sm,
  },
  ownerActionRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
  },
  mutedText: {
    ...typography.caption,
  },
  movementRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: 4,
  },
  movementHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  qtyChange: {
    fontSize: 14,
    fontWeight: '700',
  },
  movementMeta: {
    ...typography.small,
  },
  movementNotes: {
    ...typography.caption,
  },
});

