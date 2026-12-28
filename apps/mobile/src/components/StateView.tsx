import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { AppButton } from './AppButton';

type MaterialIconName = React.ComponentProps<typeof MaterialIcons>['name'];

export function LoadingView({
  message = 'Memuat data...',
}: {
  message?: string;
}) {
  return (
    <View style={styles.center}>
      <View style={styles.card}>
        <View
          style={[styles.topAccent, { backgroundColor: colors.primary }]}
        />
        <View style={styles.cardBody}>
          <View style={styles.loaderCircle}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
          <Text style={styles.title}>Mohon Tunggu</Text>
          <Text style={styles.message}>{message}</Text>
        </View>
      </View>
    </View>
  );
}

export function EmptyView({
  title = 'Belum ada data',
  description = 'Data akan muncul di sini setelah ditambahkan.',
  actionLabel,
  onAction,
  icon = 'inbox',
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: MaterialIconName;
}) {
  return (
    <View style={styles.center}>
      <View style={styles.card}>
        <View
          style={[styles.topAccent, { backgroundColor: colors.primaryIndigo }]}
        />
        <View style={styles.cardBody}>
          <View style={styles.emptyCircle}>
            <MaterialIcons name={icon} size={30} color={colors.primaryHero} />
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{description}</Text>
          {actionLabel && onAction ? (
            <View style={styles.actionWrap}>
              <AppButton
                title={actionLabel}
                onPress={onAction}
                variant="primary"
                fullWidth={false}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

export function ErrorView({
  title = 'Terjadi kesalahan',
  message = 'Gagal memuat data. Silakan coba lagi.',
  onRetry,
}: {
  title?: string;
  message?: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.center}>
      <View style={[styles.card, styles.errorCard]}>
        <View style={[styles.topAccent, { backgroundColor: colors.danger }]} />
        <View style={styles.cardBody}>
          <View style={styles.errorCircle}>
            <MaterialIcons
              name="error-outline"
              size={30}
              color={colors.danger}
            />
          </View>
          <Text style={[styles.title, { color: colors.danger }]}>{title}</Text>
          <Text style={styles.message}>{message}</Text>
          {onRetry ? (
            <View style={styles.actionWrap}>
              <AppButton
                title="Coba Lagi"
                onPress={onRetry}
                variant="primary"
                fullWidth={false}
              />
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  card: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
  },
  errorCard: {
    borderColor: colors.dangerLight,
  },
  topAccent: {
    height: 3,
    width: '100%',
  },
  cardBody: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xl,
    alignItems: 'center',
  },
  loaderCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  errorCircle: {
    width: 60,
    height: 60,
    borderRadius: radius.full,
    backgroundColor: colors.dangerLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.text,
    textAlign: 'center',
  },
  message: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
    marginTop: spacing.xs,
  },
  actionWrap: {
    marginTop: spacing.lg,
  },
});
