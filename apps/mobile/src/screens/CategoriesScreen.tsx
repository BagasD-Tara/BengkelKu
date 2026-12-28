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
import { Category } from '@bengkelku/shared';
import { categoriesApi } from '../api/categories.api';
import {
  AppButton,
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

  const [search, setSearch] = useState('');
  const [noticeBanner, setNoticeBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create / Edit modal state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Delete confirmation modal state
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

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
    onSuccess: (saved) => {
      const wasEditing = editing !== null;
      setShowFormModal(false);
      setEditing(null);
      setName('');
      setDescription('');
      setFormError(null);
      setActionError(null);
      setNoticeBanner(
        wasEditing
          ? `Kategori "${saved.name}" berhasil diperbarui.`
          : `Kategori "${saved.name}" berhasil ditambahkan.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      setFormError(getFriendlyErrorMessage(err, 'Gagal menyimpan kategori.'));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (cat: Category) =>
      categoriesApi.remove(cat.id).then(() => cat.name),
    onSuccess: (deletedName) => {
      setDeleteTarget(null);
      setActionError(null);
      setNoticeBanner(`Kategori "${deletedName}" berhasil dihapus.`);
      void queryClient.invalidateQueries({ queryKey: ['categories'] });
      void queryClient.invalidateQueries({ queryKey: ['products'] });
    },
    onError: (err) => {
      setDeleteTarget(null);
      setActionError(
        getFriendlyErrorMessage(err, 'Kategori tidak dapat dihapus.'),
      );
    },
  });

  const categories = categoriesQuery.data ?? [];

  const filteredCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description ?? '').toLowerCase().includes(q),
    );
  }, [categories, search]);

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

  const handleOpenCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setFormError(null);
    setShowFormModal(true);
  };

  const handleOpenEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setDescription(cat.description ?? '');
    setFormError(null);
    setShowFormModal(true);
  };

  const handleSubmit = () => {
    if (saveMutation.isPending) return;
    setFormError(null);
    if (!name.trim()) {
      setFormError('Nama kategori wajib diisi.');
      return;
    }
    saveMutation.mutate();
  };

  return (
    <ScreenContainer
      refreshControl={
        <RefreshControl
          refreshing={categoriesQuery.isRefetching}
          onRefresh={() => void categoriesQuery.refetch()}
          tintColor={colors.primary}
        />
      }
    >
      {/* Page Intro */}
      <View style={styles.pageIntro}>
        <View style={styles.introBadges}>
          <View style={styles.introPillPrimary}>
            <MaterialIcons name="category" size={13} color={colors.primary} />
            <Text style={styles.introPillPrimaryText}>Master Katalog</Text>
          </View>
          <View style={styles.introPillMuted}>
            <Text style={styles.introPillMutedText}>Khusus Owner</Text>
          </View>
        </View>
        <Text style={styles.pageTitle}>Kelola Kategori</Text>
        <Text style={styles.pageSubtitle}>
          Kelompokkan suku cadang dan pelumas agar katalog barang tertata rapi.
        </Text>
      </View>

      {/* Hero Summary Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroBadge}>
            <MaterialIcons name="category" size={14} color={colors.white} />
            <Text style={styles.heroBadgeText}>Kategori Barang</Text>
          </View>
          <View style={styles.heroPillRight}>
            <Text style={styles.heroPillRightText}>Aktif di Katalog</Text>
          </View>
        </View>
        <Text style={styles.heroNumber}>
          {categories.length}{' '}
          <Text style={styles.heroUnit}>Kategori Terdaftar</Text>
        </Text>
        <Text style={styles.heroNote}>
          Kategori yang masih digunakan oleh barang tidak dapat dihapus untuk
          menjaga integritas data.
        </Text>
      </View>

      {/* Prominent Add CTA */}
      <TouchableOpacity
        activeOpacity={0.85}
        style={styles.prominentCta}
        onPress={handleOpenCreate}
      >
        <MaterialIcons name="add-circle" size={20} color={colors.white} />
        <Text style={styles.prominentCtaText}>+ Tambah Kategori Baru</Text>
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

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <MaterialIcons name="search" size={20} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Cari nama atau deskripsi kategori..."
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

      <View style={styles.listHeaderRow}>
        <Text style={styles.listTitle}>Daftar Kategori</Text>
        <Text style={styles.listCount}>
          {filteredCategories.length} dari {categories.length}
        </Text>
      </View>

      {categoriesQuery.isLoading ? (
        <View style={styles.stateWrap}>
          <LoadingView message="Memuat kategori..." />
        </View>
      ) : categoriesQuery.isError ? (
        <View style={styles.stateWrap}>
          <ErrorView
            message={getFriendlyErrorMessage(
              categoriesQuery.error,
              'Gagal memuat kategori.',
            )}
            onRetry={() => void categoriesQuery.refetch()}
          />
        </View>
      ) : filteredCategories.length === 0 ? (
        <View style={styles.stateWrap}>
          <EmptyView
            title={
              search.trim()
                ? 'Kategori tidak ditemukan'
                : 'Belum ada kategori'
            }
            description={
              search.trim()
                ? 'Coba kata kunci lain atau buat kategori baru.'
                : 'Tambahkan kategori pertama untuk mengelompokkan barang bengkel.'
            }
            actionLabel="Tambah Kategori"
            onAction={handleOpenCreate}
          />
        </View>
      ) : (
        filteredCategories.map((cat) => (
          <View key={cat.id} style={styles.catCardOuter}>
            <View style={styles.leftAccentBar} />
            <View style={styles.catCardBody}>
              <View style={styles.catHeaderRow}>
                <View style={styles.catIconBox}>
                  <MaterialIcons
                    name="category"
                    size={18}
                    color={colors.primaryHero}
                  />
                </View>
                <View style={styles.flexOne}>
                  <Text style={styles.catName}>{cat.name}</Text>
                  <Text style={styles.catDesc}>
                    {cat.description?.trim()
                      ? cat.description
                      : 'Belum ada deskripsi kategori'}
                  </Text>
                </View>
              </View>

              <View style={styles.cardActionsRow}>
                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.editActionBtn}
                  onPress={() => handleOpenEdit(cat)}
                >
                  <MaterialIcons name="edit" size={16} color={colors.text} />
                  <Text style={styles.editActionText}>Sunting</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.8}
                  style={styles.deleteActionBtn}
                  onPress={() => setDeleteTarget(cat)}
                >
                  <MaterialIcons
                    name="delete-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={styles.deleteActionText}>Hapus</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ))
      )}

      {/* MODAL TAMBAH / EDIT KATEGORI */}
      <Modal
        visible={showFormModal}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!saveMutation.isPending) setShowFormModal(false);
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
                  name={editing ? 'edit' : 'add-circle-outline'}
                  size={26}
                  color={colors.primaryHero}
                />
              </View>
              <Text style={styles.modalTitle}>
                {editing ? 'Edit Kategori' : 'Tambah Kategori Baru'}
              </Text>
              <Text style={styles.modalSubtitle}>
                {editing
                  ? `Ubah nama atau deskripsi kategori "${editing.name}".`
                  : 'Buat kategori baru untuk mengelompokkan suku cadang bengkel.'}
              </Text>

              {formError ? (
                <View style={styles.modalErrorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={16}
                    color={colors.danger}
                  />
                  <Text style={styles.modalErrorText}>{formError}</Text>
                </View>
              ) : null}

              <AppInput
                label="Nama Kategori *"
                placeholder="Contoh: Oli & Pelumas"
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  if (formError) setFormError(null);
                }}
              />
              <AppInput
                label="Deskripsi (Opsional)"
                placeholder="Contoh: Oli mesin, oli gardan, cairan rem"
                value={description}
                onChangeText={setDescription}
                multiline
              />

              <View style={styles.modalBtnRow}>
                <View style={styles.flexOne}>
                  <AppButton
                    title="Batal"
                    variant="outline"
                    disabled={saveMutation.isPending}
                    onPress={() => setShowFormModal(false)}
                  />
                </View>
                <View style={styles.flexOne}>
                  <AppButton
                    title={editing ? 'Simpan' : 'Tambah'}
                    loading={saveMutation.isPending}
                    onPress={handleSubmit}
                  />
                </View>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL KONFIRMASI HAPUS KATEGORI */}
      <Modal
        visible={deleteTarget !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!deleteMutation.isPending) setDeleteTarget(null);
        }}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconDanger}>
              <MaterialIcons
                name="delete-outline"
                size={28}
                color={colors.danger}
              />
            </View>
            <Text style={styles.modalTitle}>Hapus Kategori?</Text>
            <Text style={styles.modalSubtitle}>
              Hapus kategori &quot;{deleteTarget?.name}&quot;? Kategori yang
              masih dipakai oleh barang tidak dapat dihapus.
            </Text>

            <View style={styles.modalBtnRow}>
              <View style={styles.flexOne}>
                <AppButton
                  title="Batal"
                  variant="outline"
                  disabled={deleteMutation.isPending}
                  onPress={() => setDeleteTarget(null)}
                />
              </View>
              <View style={styles.flexOne}>
                <AppButton
                  title="Ya, Hapus"
                  variant="danger"
                  loading={deleteMutation.isPending}
                  onPress={() => {
                    if (deleteTarget) deleteMutation.mutate(deleteTarget);
                  }}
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
  heroCard: {
    backgroundColor: colors.primaryHero,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    shadowColor: colors.primaryHero,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 4,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  heroPillRight: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  heroPillRightText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.white,
  },
  heroNumber: {
    fontSize: 26,
    fontWeight: '800',
    color: colors.white,
    marginTop: 4,
  },
  heroUnit: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
  },
  heroNote: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.78)',
    lineHeight: 17,
    marginTop: 2,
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
  catCardOuter: {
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
    backgroundColor: colors.primaryIndigo,
  },
  catCardBody: {
    flex: 1,
    padding: spacing.md,
    gap: spacing.md,
  },
  catHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  catIconBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexOne: {
    flex: 1,
  },
  catName: {
    fontSize: 15,
    fontWeight: '800',
    color: colors.text,
  },
  catDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
    lineHeight: 17,
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  editActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceLow,
  },
  editActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  deleteActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerLight,
  },
  deleteActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.danger,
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
  modalIconDanger: {
    width: 54,
    height: 54,
    borderRadius: radius.full,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.sm,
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
