import React, { useState } from 'react';
import {
  Alert,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL, USE_MOCK } from '../api/client';
import { HealthCheckResult, healthApi } from '../api/health.api';
import { usersApi } from '../api/users.api';
import {
  AppButton,
  AppCard,
  AppInput,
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
  const queryClient = useQueryClient();
  const { user, isOwner, logout, refreshProfile } = useAuth();

  const [checkingHealth, setCheckingHealth] = useState(false);
  const [healthResult, setHealthResult] = useState<HealthCheckResult | null>(
    null,
  );
  const [healthError, setHealthError] = useState<string | null>(null);

  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // Modal edit profil / ubah kata sandi (Owner menggunakan PATCH /users/:id)
  const [showEditModal, setShowEditModal] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  const isLocalhostUrl =
    API_BASE_URL.includes('localhost') || API_BASE_URL.includes('127.0.0.1');

  const updateSelfMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('User tidak ditemukan');
      return usersApi.update(
        user.id,
        {
          name: editName.trim(),
          password: editPassword ? editPassword : undefined,
        },
        user.id,
      );
    },
    onSuccess: async () => {
      await refreshProfile();
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setShowEditModal(false);
      setEditPassword('');
      setEditError(null);
      Alert.alert('Berhasil', 'Informasi profil Anda berhasil diperbarui.');
    },
    onError: (err) => {
      setEditError(
        getFriendlyErrorMessage(err, 'Gagal memperbarui profil Anda.'),
      );
    },
  });

  const handleOpenEditProfile = () => {
    if (!isOwner) {
      Alert.alert(
        'Ubah Profil / Sandi',
        'Perubahan nama atau reset kata sandi akun Kasir dilakukan oleh Owner Bengkel melalui menu Kelola Pegawai.',
      );
      return;
    }
    setEditName(user?.name ?? '');
    setEditPassword('');
    setEditError(null);
    setShowEditModal(true);
  };

  const handleSaveEditProfile = () => {
    setEditError(null);
    if (!editName.trim()) {
      setEditError('Nama lengkap tidak boleh kosong.');
      return;
    }
    if (editPassword && editPassword.length < 8) {
      setEditError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    updateSelfMutation.mutate();
  };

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

  const handleConfirmLogout = () => {
    setShowLogoutModal(false);
    void logout();
  };

  const initials = (user?.name ?? 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <ScreenContainer>
      {/* 1. Ringkasan Profil (Profile Summary Card) */}
      <AppCard style={styles.summaryCard}>
        <View style={styles.avatarWrapper}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{initials || 'U'}</Text>
          </View>
          <View style={styles.verifiedBadge}>
            <MaterialIcons name="verified" size={14} color={colors.white} />
          </View>
        </View>

        <Text style={styles.userName}>{user?.name ?? '-'}</Text>
        <Text style={styles.userEmail}>{user?.email ?? '-'}</Text>

        <View style={styles.rolePill}>
          <MaterialIcons
            name={isOwner ? 'admin-panel-settings' : 'badge'}
            size={15}
            color={colors.primaryHero}
          />
          <Text style={styles.rolePillText}>
            {isOwner ? 'Owner (Administrator)' : 'Kasir Operasional'}
          </Text>
        </View>

        <TouchableOpacity
          activeOpacity={0.8}
          style={styles.editProfileBtn}
          onPress={handleOpenEditProfile}
        >
          <MaterialIcons name="edit" size={18} color={colors.primaryHero} />
          <Text style={styles.editProfileBtnText}>Edit Profil</Text>
        </TouchableOpacity>
      </AppCard>

      {/* 2. Kartu Informasi Akun */}
      <AppCard style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Informasi Akun</Text>
          <TouchableOpacity
            onPress={handleOpenEditProfile}
            style={styles.editSquareBtn}
            accessibilityLabel="Edit informasi akun"
          >
            <MaterialIcons
              name="edit"
              size={18}
              color={colors.primaryHero}
            />
          </TouchableOpacity>
        </View>

        <View style={styles.infoList}>
          <View style={styles.infoRow}>
            <View style={styles.iconSquare}>
              <MaterialIcons
                name="badge"
                size={20}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.infoLabel}>Nama Lengkap</Text>
              <Text style={styles.infoValue}>{user?.name ?? '-'}</Text>
            </View>
          </View>

          <View style={[styles.infoRow, styles.rowDivider]}>
            <View style={styles.iconSquare}>
              <MaterialIcons
                name="mail-outline"
                size={20}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue} numberOfLines={1}>
                {user?.email ?? '-'}
              </Text>
            </View>
          </View>

          <View style={[styles.infoRow, styles.rowDivider]}>
            <View style={styles.iconSquare}>
              <MaterialIcons
                name="calendar-today"
                size={19}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.infoLabel}>Terdaftar Sejak</Text>
              <Text style={styles.infoValue}>
                {user?.createdAt ? formatDateWib(user.createdAt) : '-'}
              </Text>
            </View>
          </View>

          <View style={[styles.infoRow, styles.rowDivider]}>
            <View style={styles.iconSquare}>
              <MaterialIcons
                name="verified-user"
                size={20}
                color={colors.primaryHero}
              />
            </View>
            <View style={styles.flexOne}>
              <Text style={styles.infoLabel}>Peran / Level Akses</Text>
              <Text style={styles.infoValue}>
                {isOwner
                  ? 'Owner (Akses Penuh)'
                  : 'Kasir (Transaksi & Stok Masuk)'}
              </Text>
            </View>
          </View>
        </View>
      </AppCard>

      {/* 3. Menu Khusus Owner (Disembunyikan untuk Kasir sesuai PRD FR-02 / No. 5) */}
      {isOwner ? (
        <AppCard style={styles.sectionCard}>
          <Text style={styles.sectionTitle}>Manajemen Bengkel (Owner)</Text>
          <View style={styles.menuList}>
            <TouchableOpacity
              activeOpacity={0.75}
              style={styles.menuRow}
              onPress={() => navigation.navigate('Reports')}
            >
              <View style={styles.menuLeft}>
                <View style={styles.iconSquareMuted}>
                  <MaterialIcons
                    name="bar-chart"
                    size={20}
                    color={colors.primaryHero}
                  />
                </View>
                <Text style={styles.menuText}>
                  Laporan Penjualan, Terlaris & Stok
                </Text>
              </View>
              <MaterialIcons
                name="chevron-right"
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.menuRow, styles.rowDivider]}
              onPress={() => navigation.navigate('Users')}
            >
              <View style={styles.menuLeft}>
                <View style={styles.iconSquareMuted}>
                  <MaterialIcons
                    name="manage-accounts"
                    size={20}
                    color={colors.primaryHero}
                  />
                </View>
                <Text style={styles.menuText}>Kelola Akun Pegawai (Kasir)</Text>
              </View>
              <MaterialIcons
                name="chevron-right"
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.75}
              style={[styles.menuRow, styles.rowDivider]}
              onPress={() => navigation.navigate('Categories')}
            >
              <View style={styles.menuLeft}>
                <View style={styles.iconSquareMuted}>
                  <MaterialIcons
                    name="category"
                    size={20}
                    color={colors.primaryHero}
                  />
                </View>
                <Text style={styles.menuText}>Kelola Kategori Barang</Text>
              </View>
              <MaterialIcons
                name="chevron-right"
                size={20}
                color={colors.textMuted}
              />
            </TouchableOpacity>
          </View>
        </AppCard>
      ) : null}

      {/* 4. Pengaturan Akun */}
      <AppCard style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Pengaturan Akun</Text>
        <View style={styles.menuList}>
          <TouchableOpacity
            activeOpacity={0.75}
            style={styles.menuRow}
            onPress={handleOpenEditProfile}
          >
            <View style={styles.menuLeft}>
              <View style={styles.iconSquareMuted}>
                <MaterialIcons
                  name="lock-reset"
                  size={20}
                  color={colors.textSecondary}
                />
              </View>
              <Text style={styles.menuText}>Ubah Kata Sandi</Text>
            </View>
            <MaterialIcons
              name="chevron-right"
              size={20}
              color={colors.textMuted}
            />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.75}
            style={[styles.menuRow, styles.rowDivider]}
            onPress={() =>
              Alert.alert(
                'Keamanan Sesi',
                'Token akses Anda disimpan terenkripsi menggunakan expo-secure-store dan otomatis keluar jika sesi berakhir atau akun dinonaktifkan.',
              )
            }
          >
            <View style={styles.menuLeft}>
              <View style={styles.iconSquareMuted}>
                <MaterialIcons
                  name="security"
                  size={20}
                  color={colors.textSecondary}
                />
              </View>
              <Text style={styles.menuText}>Pengaturan Keamanan</Text>
            </View>
            <MaterialIcons
              name="chevron-right"
              size={20}
              color={colors.textMuted}
            />
          </TouchableOpacity>
        </View>
      </AppCard>

      {/* 5. Informasi Aplikasi & Koneksi Server */}
      <AppCard style={styles.sectionCard}>
        <View style={styles.appInfoHeader}>
          <View style={styles.appLogoBox}>
            <MaterialIcons name="build" size={20} color={colors.white} />
          </View>
          <View style={styles.flexOne}>
            <Text style={styles.appTitle}>BengkelKu</Text>
            <Text style={styles.appVersion}>
              Versi 1.0.0 (MVP) • {USE_MOCK ? 'Mode Mock Lokal' : 'API Live'}
            </Text>
          </View>
        </View>

        <View style={styles.serverInfoBlock}>
          <Text style={styles.serverUrl} numberOfLines={1}>
            API: {API_BASE_URL}
          </Text>
          {isLocalhostUrl ? (
            <Text style={styles.hintText}>
              Catatan: untuk tes dari HP fisik ke backend lokal, ganti localhost
              di apps/mobile/.env dengan IP Wi-Fi laptop atau URL deploy
              Backend.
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
                Server {healthResult.status.toUpperCase()} (
                {healthResult.latencyMs} ms)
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
        </View>

        <TouchableOpacity
          activeOpacity={0.75}
          style={[styles.menuRow, styles.rowDivider]}
          onPress={() =>
            Alert.alert(
              'Bantuan & Dukungan',
              'Jika mengalami kendala login, stok, atau transaksi, silakan hubungi Owner Bengkel atau tim operasional.',
            )
          }
        >
          <View style={styles.menuLeft}>
            <View style={styles.iconSquare}>
              <MaterialIcons
                name="help-outline"
                size={20}
                color={colors.primaryHero}
              />
            </View>
            <Text style={styles.menuText}>Bantuan & Dukungan</Text>
          </View>
          <MaterialIcons
            name="chevron-right"
            size={20}
            color={colors.textMuted}
          />
        </TouchableOpacity>
      </AppCard>

      {/* 6. Tombol Keluar (Logout) */}
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.logoutBtn}
        onPress={() => setShowLogoutModal(true)}
      >
        <MaterialIcons name="logout" size={20} color={colors.danger} />
        <Text style={styles.logoutBtnText}>Keluar</Text>
      </TouchableOpacity>

      {/* Interactive Logout Confirmation Modal */}
      <Modal
        visible={showLogoutModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowLogoutModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalLogoutIcon}>
              <MaterialIcons name="logout" size={24} color={colors.danger} />
            </View>
            <Text style={styles.modalTitle}>Yakin ingin keluar?</Text>
            <Text style={styles.modalDesc}>
              Anda harus masuk kembali untuk mengakses data bengkel dan laporan
              operasional.
            </Text>
            <View style={styles.modalBtnRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.modalCancelBtn}
                onPress={() => setShowLogoutModal(false)}
              >
                <Text style={styles.modalCancelText}>Batal</Text>
              </TouchableOpacity>
              <TouchableOpacity
                activeOpacity={0.8}
                style={styles.modalConfirmBtn}
                onPress={handleConfirmLogout}
              >
                <Text style={styles.modalConfirmText}>Keluar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Profile / Reset Password Modal (Owner) */}
      <Modal
        visible={showEditModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowEditModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.editModalCard}>
            <Text style={styles.modalTitle}>Edit Profil & Kata Sandi</Text>
            {editError ? (
              <View style={[styles.healthBox, styles.healthErr]}>
                <Text style={styles.healthErrText}>{editError}</Text>
              </View>
            ) : null}
            <AppInput
              label="Nama Lengkap"
              leftIcon="person-outline"
              value={editName}
              onChangeText={setEditName}
            />
            <AppInput
              label="Kata Sandi Baru (Opsional)"
              leftIcon="lock-outline"
              placeholder="Min. 8 karakter (kosongkan jika tetap)"
              isPassword
              value={editPassword}
              onChangeText={setEditPassword}
            />
            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Batal"
                  variant="outline"
                  disabled={updateSelfMutation.isPending}
                  onPress={() => setShowEditModal(false)}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title="Simpan"
                  loading={updateSelfMutation.isPending}
                  onPress={handleSaveEditProfile}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  summaryCard: {
    alignItems: 'center',
    paddingVertical: spacing.xl,
  },
  avatarWrapper: {
    position: 'relative',
    marginBottom: spacing.md,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: colors.primarySoft,
    borderWidth: 2,
    borderColor: colors.primaryIndigo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.primaryHero,
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primaryIndigo,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  userName: {
    fontSize: 21,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  userEmail: {
    ...typography.body,
    color: colors.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.sm,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.full,
  },
  rolePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primaryHero,
  },
  editProfileBtn: {
    marginTop: spacing.lg,
    width: '100%',
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1.2,
    borderColor: colors.primaryHero,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  editProfileBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primaryHero,
  },
  sectionCard: {
    gap: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  editSquareBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceLow,
  },
  infoList: {
    marginTop: spacing.xs,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  iconSquare: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSquareMuted: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  infoValue: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    marginTop: 1,
  },
  menuList: {
    marginTop: 2,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  menuLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    flex: 1,
  },
  menuText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  appInfoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  appLogoBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.primaryIndigo,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  appVersion: {
    ...typography.small,
  },
  serverInfoBlock: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  serverUrl: {
    ...typography.small,
    color: colors.textSecondary,
  },
  hintText: {
    ...typography.small,
    color: colors.textMuted,
    lineHeight: 17,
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
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  healthSub: {
    ...typography.small,
  },
  healthErrText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.danger,
  },
  logoutBtn: {
    height: 48,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
    borderWidth: 1,
    borderColor: 'rgba(186, 26, 26, 0.25)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  logoutBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.danger,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(25, 28, 30, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    alignItems: 'center',
  },
  editModalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing.xl,
    gap: spacing.sm,
  },
  modalLogoutIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  modalDesc: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.xs,
    lineHeight: 20,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    width: '100%',
    marginTop: spacing.lg,
  },
  modalCancelBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  modalConfirmBtn: {
    flex: 1,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.white,
  },
});
