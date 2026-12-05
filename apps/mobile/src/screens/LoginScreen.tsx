import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { API_BASE_URL, USE_MOCK } from '../api/client';
import { AppButton, AppCard, AppInput } from '../components';
import { useAuth } from '../context/AuthContext';
import { MOCK_ACCOUNTS } from '../mocks/mockData';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';

export function LoginScreen() {
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (overrideEmail?: string, overridePass?: string) => {
    const targetEmail = (overrideEmail ?? email).trim();
    const targetPassword = overridePass ?? password;

    if (!targetEmail) {
      setErrorMessage('Email wajib diisi.');
      return;
    }
    if (!targetPassword) {
      setErrorMessage('Kata sandi wajib diisi.');
      return;
    }

    clearSessionNotice();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await login({ email: targetEmail, password: targetPassword });
    } catch (err) {
      setErrorMessage(
        getFriendlyErrorMessage(err, 'Terjadi kesalahan saat masuk. Coba lagi.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.logoBox}>
              <Text style={styles.logoText}>BK</Text>
            </View>
            <Text style={styles.brand}>BengkelKu</Text>
            <Text style={styles.subtitle}>
              Manajemen Stok & Kasir Bengkel
            </Text>
            <View style={styles.envPill}>
              <Text style={styles.envPillText}>
                {USE_MOCK ? 'Mode Mock Lokal' : `API: ${API_BASE_URL}`}
              </Text>
            </View>
          </View>

          {sessionNotice ? (
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>{sessionNotice}</Text>
            </View>
          ) : null}

          <AppCard>
            <Text style={styles.formTitle}>Masuk ke Akun</Text>

            {errorMessage ? (
              <View style={styles.errorBox}>
                <Text style={styles.errorBoxText}>{errorMessage}</Text>
              </View>
            ) : null}

            <AppInput
              label="Email"
              placeholder="contoh: owner@bengkelku.id"
              autoCapitalize="none"
              keyboardType="email-address"
              autoCorrect={false}
              value={email}
              onChangeText={setEmail}
            />

            <AppInput
              label="Kata Sandi"
              placeholder="Masukkan kata sandi"
              isPassword
              value={password}
              onChangeText={setPassword}
            />

            <AppButton
              title="Masuk"
              loading={submitting}
              onPress={() => void handleLogin()}
            />
          </AppCard>

          {USE_MOCK ? (
            <AppCard style={styles.mockCard}>
              <Text style={styles.mockTitle}>Akun Demo Cepat (Mode Mock)</Text>
              <Text style={styles.mockDesc}>
                Klik salah satu untuk langsung uji tampilan Owner vs Kasir:
              </Text>
              <View style={styles.mockButtons}>
                {MOCK_ACCOUNTS.map((acc) => (
                  <AppButton
                    key={acc.user.id}
                    title={`Masuk ${acc.user.role === 'OWNER' ? 'Owner' : 'Kasir'} (${acc.user.name})`}
                    variant={acc.user.role === 'OWNER' ? 'secondary' : 'outline'}
                    disabled={submitting}
                    onPress={() => {
                      setEmail(acc.user.email);
                      setPassword(acc.password);
                      void handleLogin(acc.user.email, acc.password);
                    }}
                  />
                ))}
              </View>
            </AppCard>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  flex: {
    flex: 1,
  },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.lg,
  },
  header: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  logoText: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.white,
  },
  brand: {
    ...typography.title,
  },
  subtitle: {
    ...typography.caption,
  },
  envPill: {
    marginTop: spacing.xs,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
  },
  envPillText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  noticeBox: {
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  formTitle: {
    ...typography.heading,
    marginBottom: spacing.md,
  },
  errorBox: {
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorBoxText: {
    color: colors.danger,
    fontSize: 14,
    fontWeight: '600',
  },
  mockCard: {
    gap: spacing.sm,
  },
  mockTitle: {
    ...typography.subtitle,
  },
  mockDesc: {
    ...typography.caption,
  },
  mockButtons: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
