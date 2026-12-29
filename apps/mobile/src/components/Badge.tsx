import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import {
  ProductStockStatus,
  Role,
  TransactionStatus,
} from '@bengkelku/shared';
import { colors, radius, spacing } from '../theme/tokens';

interface BadgeProps {
  label: string;
  bgColor: string;
  textColor: string;
}

export function Badge({ label, bgColor, textColor }: BadgeProps) {
  return (
    <View style={[styles.badge, { backgroundColor: bgColor }]}>
      <Text style={[styles.text, { color: textColor }]}>{label}</Text>
    </View>
  );
}

export function StockBadge({ status }: { status: ProductStockStatus }) {
  if (status === 'HABIS') {
    return (
      <Badge
        label="Stok Habis"
        bgColor={colors.dangerLight}
        textColor={colors.danger}
      />
    );
  }
  if (status === 'MENIPIS') {
    return (
      <Badge
        label="Menipis"
        bgColor={colors.warningLight}
        textColor={colors.warning}
      />
    );
  }
  return (
    <Badge
      label="Tersedia"
      bgColor={colors.successLight}
      textColor={colors.success}
    />
  );
}

export function RoleBadge({ role }: { role: Role }) {
  if (role === Role.OWNER) {
    return (
      <Badge
        label="Owner"
        bgColor={colors.primaryLight}
        textColor={colors.primaryDark}
      />
    );
  }
  return (
    <Badge
      label="Kasir"
      bgColor={colors.accentLight}
      textColor={colors.accent}
    />
  );
}

export function TransactionStatusBadge({
  status,
}: {
  status: TransactionStatus;
}) {
  if (status === TransactionStatus.DIBATALKAN) {
    return (
      <Badge
        label="Dibatalkan"
        bgColor={colors.dangerLight}
        textColor={colors.danger}
      />
    );
  }
  return (
    <Badge
      label="Selesai"
      bgColor={colors.successLight}
      textColor={colors.success}
    />
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  text: {
    fontSize: 12,
    fontWeight: '700',
  },
});

