import React, { useState } from 'react';
import {
  Alert,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Category } from '@bengkelku/shared';
import { categoriesApi } from '../api/categories.api';
import {
  AppButton,
  AppCard,
  AppInput,
  EmptyView,
  ErrorView,
  LoadingView,
  ScreenContainer,
} from '../components';
import { useAuth } from '../context/AuthContext';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';

export function CategoriesScreen() {
  const queryClient = useQueryClient();
  const { isOwner } = useAuth();

  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => categoriesApi.getAll(),
    enabled: isOwner,
  });

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editing) {
        return categoriesApi.update(editing.id, {
          name: name.trim(),
          description: description.trim() || undefined,
        });
      }
      return categoriesApi.create({
        name: name.trim(),
        description: description.trim() || undefined,
      });
    },
    onSuccess: () => {
      setEditing(null);
      setName('');
      setDescription('');
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      setFormError(getFriendlyErrorMessage(err, 'Gagal menyimpan kategori.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => categoriesApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
    },
    onError: (err) => {
      Alert.alert(
        'Tidak Dapat Dihapus',
        getFriendlyErrorMessage(err, 'Gagal menghapus kategori.'),
      );
    },
  });

  if (!isOwner) {
    return (
      <ScreenContainer scrollable={false}>
        <ErrorView
          title="Akses Ditolak"
          message="Kelola kategori hanya tersedia untuk Owner."
        />
      </ScreenContainer>
    );
  }

  const handleSubmit = () => {
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama kategori wajib diisi.');
      return;
    }
    saveMutation.mutate();
  };

  const handleDelete = (cat: Category) => {
    Alert.alert(
      'Hapus Kategori',
      `Hapus kategori "${cat.name}"? Kategori yang masih dipakai barang tidak dapat dihapus.`,
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: 'Hapus',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(cat.id),
        },
      ],
    );
  };

  const categories = categoriesQuery.data ?? [];

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={categoriesQuery.isRefetching}
          onRefresh={() => void categoriesQuery.refetch()}
        />
      }
    >
      <AppCard>
        <Text style={styles.sectionTitle}>
          {editing ? `Edit Kategori: ${editing.name}` : 'Tambah Kategori Baru'}
        </Text>
        {formError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{formError}</Text>
          </View>
        ) : null}
        <AppInput
          label="Nama Kategori *"
          placeholder="contoh: Oli & Pelumas"
          value={name}
          onChangeText={setName}
        />
        <AppInput
          label="Deskripsi (Opsional)"
          placeholder="contoh: Oli mesin, oli gardan"
          value={description}
          onChangeText={setDescription}
        />
        <View style={styles.rowBtns}>
          {editing ? (
            <View style={styles.flexOne}>
              <AppButton
                title="Batal"
                variant="outline"
                onPress={() => {
                  setEditing(null);
                  setName('');
                  setDescription('');
                  setFormError(null);
                }}
              />
            </View>
          ) : null}
          <View style={styles.flexOne}>
            <AppButton
              title={editing ? 'Simpan Perubahan' : 'Tambah Kategori'}
              loading={saveMutation.isPending}
              onPress={handleSubmit}
            />
          </View>
        </View>
      </AppCard>

      {categoriesQuery.isLoading ? (
        <LoadingView message="Memuat kategori..." />
      ) : categoriesQuery.isError ? (
        <ErrorView
          message="Gagal memuat kategori."
          onRetry={() => void categoriesQuery.refetch()}
        />
      ) : categories.length === 0 ? (
        <EmptyView
          title="Belum ada kategori"
          description="Tambahkan kategori barang di atas."
        />
      ) : (
        categories.map((cat) => (
          <AppCard key={cat.id} style={styles.catCard}>
            <Text style={styles.catName}>{cat.name}</Text>
            {cat.description ? (
              <Text style={styles.catDesc}>{cat.description}</Text>
            ) : null}
            <View style={styles.rowBtns}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Edit"
                  variant="secondary"
                  onPress={() => {
                    setEditing(cat);
                    setName(cat.name);
                    setDescription(cat.description ?? '');
                    setFormError(null);
                  }}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title="Hapus"
                  variant="danger"
                  loading={deleteMutation.isPending}
                  onPress={() => handleDelete(cat)}
                />
              </View>
            </View>
          </AppCard>
        ))
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    ...typography.subtitle,
    marginBottom: spacing.sm,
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
  catCard: {
    gap: spacing.xs,
  },
  catName: {
    ...typography.subtitle,
  },
  catDesc: {
    ...typography.caption,
    marginBottom: spacing.xs,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  flexOne: {
    flex: 1,
  },
});

