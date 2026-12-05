import React, { useState } from 'react';
import {
  Alert,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { User } from '@bengkelku/shared';
import { usersApi } from '../api/users.api';
import {
  AppButton,
  AppCard,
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

export function UsersScreen() {
  const queryClient = useQueryClient();
  const { user: currentUser, isOwner } = useAuth();

  const [search, setSearch] = useState('');
  const [filterActive, setFilterActive] = useState<boolean | undefined>(
    undefined,
  );
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editName, setEditName] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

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
      setShowCreateForm(false);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      Alert.alert(
        'Akun Kasir Dibuat',
        `Akun ${created.name} (${created.email}) berhasil dibuat.`,
      );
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
    }) =>
      usersApi.update(
        params.id,
        {
          name: params.name,
          password: params.password,
          isActive: params.isActive,
        },
        currentUser?.id,
      ),
    onSuccess: () => {
      setEditingUser(null);
      setEditName('');
      setEditPassword('');
      setEditError(null);
      void queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      const msg = getFriendlyErrorMessage(err, 'Gagal memperbarui akun.');
      if (editingUser) {
        setEditError(msg);
      } else {
        Alert.alert('Gagal', msg);
      }
    },
  });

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

  const handleCreate = () => {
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

  const handleSaveEdit = () => {
    if (!editingUser) return;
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
    });
  };

  const handleToggleActive = (target: User) => {
    const nextState = !target.isActive;
    Alert.alert(
      nextState ? 'Aktifkan Pegawai' : 'Nonaktifkan Pegawai',
      nextState
        ? `Aktifkan kembali akun ${target.name}?`
        : `Nonaktifkan akun ${target.name}? Pegawai nonaktif langsung tidak bisa login.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: nextState ? 'Aktifkan' : 'Nonaktifkan',
          style: nextState ? 'default' : 'destructive',
          onPress: () =>
            updateMutation.mutate({ id: target.id, isActive: nextState }),
        },
      ],
    );
  };

  const users = usersQuery.data?.data ?? [];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={usersQuery.isRefetching}
          onRefresh={() => void usersQuery.refetch()}
        />
      }
    >
      <AppButton
        title={showCreateForm ? 'Tutup Form Tambah Kasir' : '+ Tambah Akun Kasir'}
        variant={showCreateForm ? 'outline' : 'primary'}
        onPress={() => {
          setShowCreateForm((v) => !v);
          setCreateError(null);
        }}
      />

      {showCreateForm ? (
        <AppCard>
          <Text style={styles.sectionTitle}>Buat Akun Kasir Baru</Text>
          {createError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{createError}</Text>
            </View>
          ) : null}
          <AppInput
            label="Nama Lengkap *"
            placeholder="contoh: Budi Santoso"
            value={newName}
            onChangeText={setNewName}
          />
          <AppInput
            label="Email *"
            placeholder="contoh: budi@bengkelku.id"
            autoCapitalize="none"
            keyboardType="email-address"
            value={newEmail}
            onChangeText={setNewEmail}
          />
          <AppInput
            label="Kata Sandi (min. 8 karakter) *"
            placeholder="Masukkan kata sandi"
            isPassword
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <AppButton
            title="Simpan Akun Kasir"
            loading={createMutation.isPending}
            onPress={handleCreate}
          />
        </AppCard>
      ) : null}

      {editingUser ? (
        <AppCard style={styles.editCard}>
          <Text style={styles.sectionTitle}>Edit Pegawai: {editingUser.email}</Text>
          {editError ? (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{editError}</Text>
            </View>
          ) : null}
          <AppInput
            label="Nama Lengkap *"
            value={editName}
            onChangeText={setEditName}
          />
          <AppInput
            label="Reset Kata Sandi (opsional, min. 8 karakter)"
            placeholder="Kosongkan jika tidak ingin ganti sandi"
            isPassword
            value={editPassword}
            onChangeText={setEditPassword}
          />
          <View style={styles.rowBtns}>
            <View style={styles.flexOne}>
              <AppButton
                title="Batal"
                variant="outline"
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
        </AppCard>
      ) : null}

      <AppCard>
        <AppInput
          placeholder="Cari nama atau email pegawai..."
          value={search}
          onChangeText={setSearch}
          autoCapitalize="none"
        />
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
                style={[styles.chip, active && styles.chipActive]}
                onPress={() => setFilterActive(opt.val)}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {opt.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </AppCard>

      {usersQuery.isLoading ? (
        <LoadingView message="Memuat daftar pegawai..." />
      ) : usersQuery.isError ? (
        <ErrorView
          message={getFriendlyErrorMessage(
            usersQuery.error,
            'Gagal memuat pegawai',
          )}
          onRetry={() => void usersQuery.refetch()}
        />
      ) : users.length === 0 ? (
        <EmptyView
          title="Belum ada pegawai"
          description="Tambahkan akun Kasir baru di atas."
        />
      ) : (
        users.map((u) => {
          const isSelf = u.id === currentUser?.id;
          return (
            <AppCard key={u.id} style={styles.userCard}>
              <View style={styles.userHeader}>
                <View style={styles.flexOne}>
                  <Text style={styles.userName}>
                    {u.name} {isSelf ? '(Anda)' : ''}
                  </Text>
                  <Text style={styles.userMeta}>{u.email}</Text>
                  <Text style={styles.userMeta}>
                    Dibuat: {formatDateWib(u.createdAt)}
                  </Text>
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

              <View style={styles.rowBtns}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Edit / Sandi"
                    variant="secondary"
                    onPress={() => {
                      setEditingUser(u);
                      setEditName(u.name);
                      setEditPassword('');
                      setEditError(null);
                    }}
                  />
                </View>
                {!isSelf ? (
                  <View style={styles.flexOne}>
                    <AppButton
                      title={u.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                      variant={u.isActive ? 'danger' : 'outline'}
                      loading={updateMutation.isPending}
                      onPress={() => handleToggleActive(u)}
                    />
                  </View>
                ) : null}
              </View>
            </AppCard>
          );
        })
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
  },
  editCard: {
    borderColor: colors.primary,
  },
  errorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    gap: spacing.xs,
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
  chipText: {
    ...typography.small,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  chipTextActive: {
    color: colors.primaryDark,
  },
  userCard: {
    gap: spacing.md,
  },
  userHeader: {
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
  userName: {
    ...typography.subtitle,
  },
  userMeta: {
    ...typography.small,
    marginTop: 2,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
});

