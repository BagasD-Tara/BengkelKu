import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { colors, spacing, typography } from '../theme/tokens';
import { AppButton } from './AppButton';

export function LoadingView({
  message = 'Memuat data...',
}: {
  message?: string;
}) {
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

export function EmptyView({
  title = 'Belum ada data',
  description = 'Data akan muncul di sini setelah ditambahkan.',
  actionLabel,
  onAction,
}: {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.message}>{description}</Text>
      {actionLabel && onAction ? (
        <View style={styles.actionWrap}>
          <AppButton
            title={actionLabel}
            onPress={onAction}
            variant="secondary"
            fullWidth={false}
          />
        </View>
      ) : null}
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
      <Text style={[styles.title, { color: colors.danger }]}>{title}</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry ? (
        <View style={styles.actionWrap}>
          <AppButton
            title="Coba Lagi"
            onPress={onRetry}
            variant="outline"
            fullWidth={false}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  title: {
    ...typography.subtitle,
    textAlign: 'center',
    marginBottom: spacing.xs,
  },
  message: {
    ...typography.caption,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  actionWrap: {
    marginTop: spacing.lg,
  },
});

