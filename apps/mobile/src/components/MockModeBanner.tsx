import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { USE_MOCK } from '../api/client';
import { colors, radius, spacing, typography } from '../theme/tokens';

export function MockModeBanner() {
  if (!USE_MOCK) return null;

  return (
    <View style={styles.banner}>
      <Text style={styles.text}>
        Mode Mock Aktif — data tersimpan sementara di perangkat. Ubah
        EXPO_PUBLIC_USE_MOCK=false saat URL API Backend siap.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  text: {
    ...typography.small,
    color: colors.text,
    lineHeight: 18,
  },
});

