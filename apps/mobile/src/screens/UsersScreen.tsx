import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Role, User } from '@bengkelku/shared';
import { usersApi } from '../api/users.api';
import {
  AppButton,
  AppInput,
  Badge,
  EmptyView,
  ErrorView,
  LoadingView,
  RoleBadge,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';
import { formatDateWib } from '../utils/format';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function UsersScreen() {
  const queryClient = useQueryClient();
  const { user: currentUser, isOwner } = useAuth();

  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState<boolean | undefined>(
    undefined,
  );
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create modal state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Toggle active confirm modal state
  const [toggleTarget, setToggleTarget] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users', { search, isActive: filterActive }],
    queryFn: () =>
      usersApi.list({
        page: 1,
        limit: 50,
        search,
        isActive: filterActive,
      }),
    enabled: isOwner,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      usersApi.create({
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        password: newPassword,
      }),
    onSuccess: (created) => {
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setCreateError(null);
      setShowCreateModal(false);
      setActionError(null);
      setNoticeBanner(
        `Akun Kasir ${created.name} (${created.email}) berhasil dibuat.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      setCreateError(getFriendlyErrorMessage(err, 'Gagal membuat akun.'));
    },
  });

  const updateMutation = useMutation({
    mutationFn: (params: {
      id: string;
      name?: string;
      password?: string;
      isActive?: boolean;
      successMessage: string;
    }) =>
      usersApi
        .update(
          params.id,
          {
            name: params.name,
            password: params.password,
            isActive: params.isActive,
          },
          currentUser?.id,
        )
        .then((res) => ({ res, successMessage: params.successMessage })),
    onSuccess: ({ successMessage }) => {
      setEditingUser(null);
      setEditName('');
      setEditPassword('');
      setEditError(null);
      setToggleTarget(null);
      setActionError(null);
      setNoticeBanner(successMessage);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      const msg = getFriendlyErrorMessage(err, 'Gagal memperbarui akun.');
      if (editingUser) {
        setEditError(msg);
      } else {
        setToggleTarget(null);
        setActionError(msg);
      }
    },
  });

  const users = usersQuery.data?.data ?? [];

  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let kasirCount = 0;
    for (const u of users) {
      if (u.isActive) activeCount += 1;
      else inactiveCount += 1;
      if (u.role === Role.KASIR) kasirCount += 1;
    }
    return {
      total: users.length,
      activeCount,
      inactiveCount,
      kasirCount,
    };
  }, [users]);

  if (!isOwner) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          title="Akses Ditolak"
          message="Kelola pegawai hanya tersedia untuk Owner."
        />
      </ScreenContainer>
    );
  }

  const handleOpenCreate = () => {
    setNewName('');
    setNewEmail('');
    setNewPassword('');
    setCreateError(null);
    setShowCreateModal(true);
  };

  const handleCreate = () => {
    if (createMutation.isPending) return;
    setCreateError(null);
    if (!newName.trim()) {
      setCreateError('Nama pegawai wajib diisi.');
      return;
    }
    if (!newEmail.trim() || !newEmail.includes('@')) {
      setCreateError('Masukkan email yang valid.');
      return;
    }
    if (newPassword.length < 8) {
      setCreateError('Kata sandi minimal 8 karakter.');
      return;
    }
    createMutation.mutate();
  };

  const handleOpenEdit = (target: User) => {
    setEditingUser(target);
    setEditName(target.name);
    setEditPassword('');
    setEditError(null);
  };

  const handleSaveEdit = () => {
    if (!editingUser || updateMutation.isPending) return;
    setEditError(null);
    if (!editName.trim()) {
      setEditError('Nama tidak boleh kosong.');
      return;
    }
    if (editPassword && editPassword.length < 8) {
      setEditError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    updateMutation.mutate({
      id: editingUser.id,
      name: editName.trim(),
      password: editPassword ? editPassword : undefined,
      successMessage: `Data pegawai ${editName.trim()} berhasil diperbarui.`,
    });
  };

  const handleConfirmToggle = () => {
    if (!toggleTarget || updateMutation.isPending) return;
    const nextState = !toggleTarget.isActive;
    updateMutation.mutate({
      id: toggleTarget.id,
      isActive: nextState,
      successMessage: nextState
        ? `Akun ${toggleTarget.name} berhasil diaktifkan kembali.`
        : `Akun ${toggleTarget.name} berhasil dinonaktifkan.`,
    });
  };

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={usersQuery.isRefetching}
          onRefresh={() => void usersQuery.refetch()}
          tintColor={colors.primary}
        />
      }
    >
      {/* Page Intro */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons name="badge" size={13} color={colors.primary} />
            <Text style={styles.introPillPrimaryText}>Manajemen Akses</Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>Khusus Owner</Text>
          </View>
        </View>
        <Text style={styles.pageTitle}>Kelola Pegawai</Text>
        <Text style={styles.pageSubtitle}>
          Buat akun kasir baru, perbarui nama atau kata sandi, dan atur status
          aktif pengguna.
        </Text>
      </View>

      {/* 2-Column Summary Strip */}
      <View style={styles.statsRow}>
        <View style={styles.heroStatCard}>
          <View style={styles.statTopRow}>
            <View style={styles.heroStatIcon}>
              <MaterialIcons name="groups" size={17} color={colors.white} />
            </View>
            <View style={styles.heroStatBadge}>
              <Text style={styles.heroStatBadgeText}>
                {stats.activeCount} Aktif
              </Text>
            </View>
          </View>
          <Text style={styles.heroStatLabel}>Total Akun</Text>
          <Text style={styles.heroStatValue}>
            {stats.total} <Text style={styles.heroStatUnit}>Akun</Text>
          </Text>
        </View>

        <View style={styles.lightStatCard}>
          <View style={styles.statTopRow}>
            <View style={styles.lightStatIcon}>
              <MaterialIcons
                name="point-of-sale"
                size={17}
                color={colors.primaryHero}
              />
            </View>
            {stats.inactiveCount > 0 ? (
              <View style={styles.inactiveBadge}>
                <Text style={styles.inactiveBadgeText}>
                  {stats.inactiveCount} Nonaktif
                </Text>
              </View>
            ) : (
              <View style={styles.allOkBadge}>
                <Text style={styles.allOkBadgeText}>Semua Aktif</Text>
              </View>
            )}
          </View>
          <Text style={styles.lightStatLabel}>Akun Kasir</Text>
          <Text style={styles.lightStatValue}>
            {stats.kasirCount} <Text style={styles.lightStatUnit}>Kasir</Text>
          </Text>
        </View>
      </View>

      {/* Prominent Add CTA */}
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.prominentCta}
        onPress={handleOpenCreate}
      >
        <MaterialIcons name="person-add" size={20} color={colors.white} />
        <Text style={styles.prominentCtaText}>+ Tambah Akun Kasir Baru</Text>
        <MaterialIcons
          name="arrow-forward"
          size={18}
          color={colors.white}
          style={styles.ctaArrow}
        />
      </TouchableOpacity>

      {/* Inline Feedback Banners */}
      {noticeBanner ? (
        <View style={styles.successBox}>
          <MaterialIcons
            name="check-circle"
            size={18}
            color={colors.success}
          />
          <Text style={styles.successText}>{noticeBanner}</Text>
          <TouchableOpacity onPress={() => setNoticeBanner(null)} hitSlop={8}>
            <MaterialIcons name="close" size={16} color={colors.success} />
          </TouchableOpacity>
        </View>
      ) : null}

      {actionError ? (
        <View style={styles.errorBox}>
          <MaterialIcons name="error-outline" size={18} color={colors.danger} />
          <Text style={styles.errorText}>{actionError}</Text>
          <TouchableOpacity onPress={() => setActionError(null)} hitSlop={8}>
            <MaterialIcons name="close" size={16} color={colors.danger} />
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Search Bar & Filter Chips */}
      <View style={styles.searchBox}>
        <MaterialIcons name="search" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari nama atau email pegawai..."
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {search.length > 0 ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <MaterialIcons name="cancel" size={18} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.chipRow}>
        {[
          { label: 'Semua', val: undefined },
          { label: 'Aktif', val: true },
          { label: 'Nonaktif', val: false },
        ].map((opt) => {
          const active = filterActive === opt.val;
          return (
            <TouchableOpacity
              key={opt.label}
              style={[
                styles.chip,
                active && styles.chipActive,
                active && opt.val === true && styles.chipSuccessActive,
                active && opt.val === false && styles.chipDangerActive,
              ]}
              onPress={() => setFilterActive(opt.val)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Section Title */}
      <View style={styles.listHeaderRow}>
        <Text style={styles.listTitle}>Daftar Akun Bengkel</Text>
        <Text style={styles.listCount}>{users.length} ditampilkan</Text>
      </View>

      {/* Users List */}
      {usersQuery.isLoading ? (
        <View style={styles.stateWrap}>
          <LoadingView message="Memuat daftar pegawai..." />
        </View>
      ) : usersQuery.isError ? (
        <View style={styles.stateWrap}>
          <ErrorView
            message={getFriendlyErrorMessage(
              usersQuery.error,
              'Gagal memuat pegawai',
            )}
            onRetry={() => void usersQuery.refetch()}
          />
        </View>
      ) : users.length === 0 ? (
        <View style={styles.stateWrap}>
          <EmptyView
            title="Belum ada pegawai"
            description="Coba ubah filter pencarian atau tambahkan akun Kasir baru."
            actionLabel="Tambah Akun Kasir"
            onAction={handleOpenCreate}
          />
        </View>
      ) : (
        users.map((u) => {
          const isSelf = u.id === currentUser?.id;
          const accentColor = !u.isActive
            ? colors.danger
            : u.role === Role.OWNER
              ? colors.primaryHero
              : colors.success;

          return (
            <View key={u.id} style={styles.userCardOuter}>
              <View
                style={[styles.leftAccentBar, { backgroundColor: accentColor }]}
              />
              <View style={styles.userCardBody}>
                <View style={styles.userHeader}>
                  <View
                    style={[
                      styles.avatarCircle,
                      {
                        backgroundColor: !u.isActive
                          ? colors.dangerLight
                          : u.role === Role.OWNER
                            ? colors.primarySoft
                            : colors.successLight,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.avatarText,
                        { color: accentColor },
                      ]}
                    >
                      {getInitials(u.name)}
                    </Text>
                  </View>

                  <View style={styles.flexOne}>
                    <View style={styles.nameLine}>
                      <Text style={styles.userName} numberOfLines={1}>
                        {u.name}
                      </Text>
                      {isSelf ? (
                        <View style={styles.selfPill}>
                          <Text style={styles.selfPillText}>Anda</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.userEmail} numberOfLines={1}>
                      {u.email}
                    </Text>
                    <View style={styles.createdRow}>
                      <MaterialIcons
                        name="calendar-today"
                        size={12}
                        color={colors.textMuted}
                      />
                      <Text style={styles.userMeta}>
                        Dibuat {formatDateWib(u.createdAt)}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.badgeCol}>
                    <RoleBadge role={u.role} />
                    <Badge
                      label={u.isActive ? 'Aktif' : 'Nonaktif'}
                      bgColor={
                        u.isActive ? colors.successLight : colors.dangerLight
                      }
                      textColor={u.isActive ? colors.success : colors.danger}
                    />
                  </View>
                </View>

                <View style={styles.cardActionsRow}>
                  <TouchableOpacity
                    activeOpacity={0.8}
                    style={styles.secondaryActionBtn}
                    onPress={() => handleOpenEdit(u)}
                  >
                    <MaterialIcons name="edit" size={16} color={colors.text} />
                    <Text style={styles.secondaryActionText}>Edit / Sandi</Text>
                  </TouchableOpacity>

                  {!isSelf ? (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      style={[
                        styles.toggleActionBtn,
                        u.isActive
                          ? styles.toggleBtnDanger
                          : styles.toggleBtnSuccess,
                      ]}
                      onPress={() => setToggleTarget(u)}
                    >
                      <MaterialIcons
                        name={u.isActive ? 'person-off' : 'person'}
                        size={16}
                        color={u.isActive ? colors.danger : colors.success}
                      />
                      <Text
                        style={[
                          styles.toggleActionText,
                          {
                            color: u.isActive ? colors.danger : colors.success,
                          },
                        ]}
                      >
                        {u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })
      )}

      {/* MODAL TAMBAH AKUN KASIR */}
      <Modal
        visible={showCreateModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!createMutation.isPending) setShowCreateModal(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalIconPrimary}>
                <MaterialIcons
                  name="person-add"
                  size={26}
                  color={colors.primaryHero}
                />
              </View>
              <Text style={styles.modalTitle}>Tambah Akun Kasir</Text>
              <Text style={styles.modalSubtitle}>
                Akun baru otomatis memiliki peran Kasir untuk transaksi dan
                barang masuk.
              </Text>

              {createError ? (
                <View style={styles.modalErrorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={styles.modalErrorText}>{createError}</Text>
                </View>
              ) : null}

              <AppInput
                label="Nama Lengkap *"
                placeholder="Contoh: Budi Santoso"
                value={newName}
                onChangeText={(t) => {
                  setNewName(t);
                  if (createError) setCreateError(null);
                }}
              />
              <AppInput
                label="Email *"
                placeholder="contoh: kasir@bengkelku.id"
                autoCapitalize="none"
                keyboardType="email-address"
                value={newEmail}
                onChangeText={(t) => {
                  setNewEmail(t);
                  if (createError) setCreateError(null);
                }}
              />
              <AppInput
                label="Kata Sandi (min. 8 karakter) *"
                placeholder="Masukkan kata sandi"
                isPassword
                value={newPassword}
                onChangeText={(t) => {
                  setNewPassword(t);
                  if (createError) setCreateError(null);
                }}
              />

              <View style={styles.modalBtnRow}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Batal"
                    variant="outline"
                    disabled={createMutation.isPending}
                    onPress={() => setShowCreateModal(false)}
                  />
                </View>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Simpan Kasir"
                    loading={createMutation.isPending}
                    onPress={handleCreate}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL EDIT PEGAWAI / RESET SANDI */}
      <Modal
        visible={editingUser !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!updateMutation.isPending) setEditingUser(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View style={styles.modalCard}>
            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              <View style={styles.modalIconPrimary}>
                <MaterialIcons
                  name="manage-accounts"
                  size={26}
                  color={colors.primaryHero}
                />
              </View>
              <Text style={styles.modalTitle}>Edit Data Pegawai</Text>
              <Text style={styles.modalSubtitle}>
                {editingUser?.email ?? ''}
              </Text>

              {editError ? (
                <View style={styles.modalErrorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={styles.modalErrorText}>{editError}</Text>
                </View>
              ) : null}

              <AppInput
                label="Nama Lengkap *"
                value={editName}
                onChangeText={(t) => {
                  setEditName(t);
                  if (editError) setEditError(null);
                }}
              />
              <AppInput
                label="Reset Kata Sandi (Opsional, min. 8 karakter)"
                placeholder="Kosongkan jika tidak ganti sandi"
                isPassword
                value={editPassword}
                onChangeText={(t) => {
                  setEditPassword(t);
                  if (editError) setEditError(null);
                }}
              />

              <View style={styles.modalBtnRow}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Batal"
                    variant="outline"
                    disabled={updateMutation.isPending}
                    onPress={() => setEditingUser(null)}
                  />
                </View>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Simpan"
                    loading={updateMutation.isPending}
                    onPress={handleSaveEdit}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL KONFIRMASI AKTIFKAN / NONAKTIFKAN */}
      <Modal
        visible={toggleTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!updateMutation.isPending) setToggleTarget(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View
              style={[
                styles.modalIconCircle,
                toggleTarget?.isActive
                  ? styles.modalIconDanger
                  : styles.modalIconSuccess,
              ]}
            >
              <MaterialIcons
                name={toggleTarget?.isActive ? 'person-off' : 'check-circle'}
                size={28}
                color={toggleTarget?.isActive ? colors.danger : colors.success}
              />
            </View>
            <Text style={styles.modalTitle}>
              {toggleTarget?.isActive
                ? 'Nonaktifkan Pegawai?'
                : 'Aktifkan Pegawai?'}
            </Text>
            <Text style={styles.modalSubtitle}>
              {toggleTarget?.isActive
                ? `Akun ${toggleTarget?.name} akan langsung dinonaktifkan dan tidak bisa masuk ke aplikasi.`
                : `Aktifkan kembali akun ${toggleTarget?.name} agar bisa masuk dan bertugas di kasir?`}
            </Text>

            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Batal"
                  variant="outline"
                  disabled={updateMutation.isPending}
                  onPress={() => setToggleTarget(null)}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title={
                    toggleTarget?.isActive ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'
                  }
                  variant={toggleTarget?.isActive ? 'danger' : 'primary'}
                  loading={updateMutation.isPending}
                  onPress={handleConfirmToggle}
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
  statsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  heroStatCard: {
    flex: 1,
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 3,
  },
  statTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  heroStatIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatBadge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  heroStatBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.white,
  },
  heroStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
    marginTop: 2,
  },
  heroStatValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
  },
  heroStatUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.78)',
  },
  lightStatCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 6,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  lightStatIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inactiveBadge: {
    backgroundColor: colors.dangerLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  inactiveBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.danger,
  },
  allOkBadge: {
    backgroundColor: colors.successLight,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  allOkBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.success,
  },
  lightStatLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
    marginTop: 2,
  },
  lightStatValue: {
    fontSize: 22,
    fontWeight: '800',
    color: colors.text,
  },
  lightStatUnit: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  prominentCta: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  prominentCtaText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },
  ctaArrow: {
    opacity: 0.9,
  },
  successBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.successLight,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  successText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.success,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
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
    flexDirection: 'row',
    gap: spacing.xs,
  },
  chip: {
    paddingHorizontal: 14,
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
  chipSuccessActive: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  chipDangerActive: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  chipTextActive: {
    color: colors.white,
  },
  listHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  listCount: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  stateWrap: {
    paddingVertical: spacing.xl,
  },
  userCardOuter: {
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
  userCardBody: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  userHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
  },
  flexOne: {
    flex: 1,
  },
  nameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  userName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
    flexShrink: 1,
  },
  selfPill: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.full,
  },
  selfPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  userEmail: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  createdRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  userMeta: {
    fontSize: 11,
    color: colors.textMuted,
  },
  badgeCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  toggleActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
  },
  toggleBtnDanger: {
    backgroundColor: colors.dangerLight,
  },
  toggleBtnSuccess: {
    backgroundColor: colors.successLight,
  },
  toggleActionText: {
    fontSize: 13,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(9, 20, 38, 0.55)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    maxHeight: '88%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  modalIconPrimary: {
    width: 52,
    height: 52,
    borderRadius: radius.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  modalIconCircle: {
    width: 54,
    height: 54,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  modalIconDanger: {
    backgroundColor: colors.dangerLight,
  },
  modalIconSuccess: {
    backgroundColor: colors.successLight,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  modalSubtitle: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 4,
    marginBottom: spacing.md,
  },
  modalErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  modalErrorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.danger,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
