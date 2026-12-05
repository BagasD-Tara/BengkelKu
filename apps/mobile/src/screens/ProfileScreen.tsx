import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL, USE_MOCK } from '../api/client';
import { HealthCheckResult, healthApi } from '../api/health.api';
import {
  AppButton,
  AppCard,
  RoleBadge,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateWib } from '../utils/format';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function ProfileScreen() {
  const navigation = useNavigation<NavProp>();
  const { user, isOwner, logout } = useAuth();

  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(
    null,
  );
  const [healthError, setHealthError] = useState<string | null>(null);

  const isLocalhostUrl =
    API_BASE_URL.includes('localhost') || API_BASE_URL.includes('127.0.0.1');

  const handleTestHealth = async () => {
    setCheckingHealth(true);
    setHealthError(null);
    setHealthResult(null);
    try {
      const res = await healthApi.check();
      setHealthResult(res);
    } catch (err) {
      setHealthError(
        getFriendlyErrorMessage(err, 'Gagal menghubungi server API.'),
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Keluar Akun', 'Yakin ingin keluar dari aplikasi BengkelKu?', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Keluar',
        style: 'destructive',
        onPress: () => {
          void logout();
        },
      },
    ]);
  };

  return (
    <ScreenContainer>
      <Text style={styles.title}>Profil & Pengaturan</Text>

      <AppCard>
        <View style={styles.profileHeader}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>
              {(user?.name ?? 'U').slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={styles.profileInfo}>
            <Text style={styles.name}>{user?.name ?? '-'}</Text>
            <Text style={styles.email}>{user?.email ?? '-'}</Text>
            {user ? (
              <View style={styles.badgeWrap}>
                <RoleBadge role={user.role} />
              </View>
            ) : null}
          </View>
        </View>
        {user?.createdAt ? (
          <Text style={styles.metaText}>
            Terdaftar sejak: {formatDateWib(user.createdAt)}
          </Text>
        ) : null}
      </AppCard>

      {isOwner ? (
        <AppCard>
          <Text style={styles.sectionTitle}>Menu Khusus Owner</Text>
          <Text style={styles.sectionDesc}>
            Menu berikut hanya tampil untuk Owner (disembunyikan dari Kasir):
          </Text>
          <View style={styles.ownerMenuList}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.ownerMenuItem}
              onPress={() => navigation.navigate('Reports')}
            >
              <View style={styles.menuLeft}>
                <Ionicons
                  name="bar-chart-outline"
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.ownerMenuText}>
                  Laporan Penjualan, Terlaris & Stok
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.ownerMenuItem}
              onPress={() => navigation.navigate('Users')}
            >
              <View style={styles.menuLeft}>
                <Ionicons
                  name="people-outline"
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.ownerMenuText}>
                  Kelola Akun Pegawai (Kasir)
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.ownerMenuItem}
              onPress={() => navigation.navigate('Categories')}
            >
              <View style={styles.menuLeft}>
                <Ionicons
                  name="pricetags-outline"
                  size={20}
                  color={colors.primary}
                />
                <Text style={styles.ownerMenuText}>Kelola Kategori Barang</Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        </AppCard>
      ) : null}

      <AppCard style={styles.serverCard}>
        <Text style={styles.sectionTitle}>Koneksi Server API</Text>
        <Text style={styles.metaText}>
          Mode: {USE_MOCK ? 'Mock Data Lokal' : 'API Live'}
        </Text>
        <Text style={styles.metaText}>Base URL: {API_BASE_URL}</Text>

        {isLocalhostUrl ? (
          <Text style={styles.hintText}>
            Catatan: jika nanti mengetes dari HP fisik ke backend lokal, ganti
            localhost di apps/mobile/.env dengan IP Wi-Fi laptop atau URL
            deploy Backend.
          </Text>
        ) : null}

        {healthResult ? (
          <View
            style={[
              styles.healthBox,
              healthResult.status === 'ok'
                ? styles.healthOk
                : styles.healthWarn,
            ]}
          >
            <Text style={styles.healthTitle}>
              Server {healthResult.status.toUpperCase()} ({healthResult.latencyMs}{' '}
              ms)
            </Text>
            <Text style={styles.healthSub}>
              Database: {healthResult.database.toUpperCase()}
            </Text>
          </View>
        ) : null}

        {healthError ? (
          <View style={[styles.healthBox, styles.healthErr]}>
            <Text style={styles.healthErrText}>{healthError}</Text>
          </View>
        ) : null}

        <AppButton
          title="Tes Koneksi Server (/health)"
          variant="outline"
          loading={checkingHealth}
          onPress={() => void handleTestHealth()}
        />
      </AppCard>

      <AppButton title="Keluar" variant="danger" onPress={handleLogout} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    ...typography.title,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 22,
    fontWeight: '700',
    color: colors.white,
  },
  profileInfo: {
    flex: 1,
    gap: 2,
  },
  name: {
    ...typography.heading,
  },
  email: {
    ...typography.caption,
  },
  badgeWrap: {
    marginTop: spacing.xs,
  },
  metaText: {
    ...typography.caption,
  },
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.xs,
  },
  sectionDesc: {
    ...typography.caption,
    marginBottom: spacing.sm,
  },
  ownerMenuList: {
    gap: 2,
  },
  ownerMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    flex: 1,
  },
  ownerMenuText: {
    ...typography.body,
    fontWeight: '600',
    flex: 1,
  },
  serverCard: {
    gap: spacing.sm,
  },
  hintText: {
    ...typography.small,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  healthBox: {
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: 2,
  },
  healthOk: {
    backgroundColor: colors.successLight,
  },
  healthWarn: {
    backgroundColor: colors.warningLight,
  },
  healthErr: {
    backgroundColor: colors.dangerLight,
  },
  healthTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  healthSub: {
    ...typography.small,
    color: colors.textSecondary,
  },
  healthErrText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
});
