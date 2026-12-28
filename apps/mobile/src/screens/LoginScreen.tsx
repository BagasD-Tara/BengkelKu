import React, { useEffect, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Role } from '@bengkelku/shared';
import { API_BASE_URL, USE_MOCK } from '../api/client';
import { AppButton, AppInput } from '../components';
import { useAuth } from '../context/AuthContext';
import { MOCK_ACCOUNTS } from '../mocks/mockData';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';

const REMEMBERED_EMAIL_KEY = 'bengkelku_remembered_email';
type NavProp = NativeStackNavigationProp<RootStackParamList>;

export function LoginScreen() {
  const navigation = useNavigation<NavProp>();
  const { login, sessionNotice, clearSessionNotice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberEmail, setRememberEmail] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(REMEMBERED_EMAIL_KEY);
        if (mounted && saved) {
          setEmail(saved);
        }
      } catch {
        // Abaikan jika gagal membaca email tersimpan
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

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
      if (rememberEmail) {
        await SecureStore.setItemAsync(REMEMBERED_EMAIL_KEY, targetEmail);
      } else {
        await SecureStore.deleteItemAsync(REMEMBERED_EMAIL_KEY);
      }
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
          {/* Ambient soft top glow */}
          <View style={styles.ambientGlow} pointerEvents="none" />

          {/* 1. Brand Header */}
          <View style={styles.header}>
            <View style={styles.logoCard}>
              <MaterialCommunityIcons
                name="cube"
                size={34}
                color={colors.primary}
              />
            </View>

            <View style={styles.pillBadge}>
              <View style={styles.pillDot} />
              <Text style={styles.pillText}>
                Sistem Manajemen Bengkel & Inventaris
              </Text>
            </View>

            <Text style={styles.brandTitle}>
              Bengkel<Text style={styles.brandHighlight}>Ku</Text>
            </Text>
            <Text style={styles.subtitle}>
              Silakan masuk dengan akun terdaftar untuk mengelola stok suku
              cadang dan transaksi kasir.
            </Text>
          </View>

          {/* Session / Inactive Account Notice */}
          {sessionNotice ? (
            <View style={styles.noticeBox}>
              <MaterialIcons
                name="info-outline"
                size={18}
                color={colors.warning}
              />
              <Text style={styles.noticeText}>{sessionNotice}</Text>
            </View>
          ) : null}

          {/* 2. Login Form Card */}
          <View style={styles.loginCard}>
            <View style={styles.topAccentRow}>
              <View style={styles.topAccentLeft} />
              <View style={styles.topAccentRight} />
            </View>

            <View style={styles.cardBody}>
              <View style={styles.cardHeaderRow}>
                <View style={styles.flex}>
                  <Text style={styles.formTitle}>Masuk ke Akun</Text>
                  <Text style={styles.formSubtitle}>
                    Pusat kendali operasional bengkel
                  </Text>
                </View>
                <View style={styles.cardIconCircle}>
                  <MaterialIcons
                    name="build"
                    size={19}
                    color={colors.textSecondary}
                  />
                </View>
              </View>

              {errorMessage ? (
                <View style={styles.errorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={18}
                    color={colors.danger}
                  />
                  <Text style={styles.errorBoxText}>{errorMessage}</Text>
                </View>
              ) : null}

              <AppInput
                label="Email"
                rightLabel="Wajib"
                leftIcon="badge"
                placeholder="nama@bengkelku.id"
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                value={email}
                onChangeText={setEmail}
              />

              <AppInput
                label="Kata Sandi"
                rightLabel="Lupa Sandi?"
                onPressRightLabel={() =>
                  Alert.alert(
                    'Lupa Kata Sandi',
                    'Silakan hubungi Owner Bengkel untuk mereset kata sandi akun Anda melalui menu Kelola Pegawai.',
                  )
                }
                leftIcon="lock-outline"
                placeholder="••••••••••••"
                isPassword
                value={password}
                onChangeText={setPassword}
              />

              <TouchableOpacity
                activeOpacity={0.75}
                onPress={() => setRememberEmail((v) => !v)}
                style={styles.rememberRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    rememberEmail && styles.checkboxChecked,
                  ]}
                >
                  {rememberEmail ? (
                    <MaterialIcons name="check" size={14} color={colors.white} />
                  ) : null}
                </View>
                <Text style={styles.rememberText}>
                  Ingat email saya di perangkat ini
                </Text>
              </TouchableOpacity>

              <AppButton
                title="Masuk ke Sistem"
                loadingText="Memverifikasi Akun..."
                rightIcon="login"
                loading={submitting}
                onPress={() => void handleLogin()}
              />

              <View style={styles.helperAccountRow}>
                <Text style={styles.helperAccountText}>
                  Belum punya akun?{' '}
                </Text>
                <TouchableOpacity onPress={() => navigation.navigate('Register')}>
                  <Text style={styles.helperAccountLink}>Daftar</Text>
                </TouchableOpacity>
              </View>

              {USE_MOCK ? (
                <View style={styles.quickSwitchSection}>
                  <View style={styles.quickSwitchHeader}>
                    <MaterialIcons
                      name="swap-horiz"
                      size={15}
                      color={colors.textSecondary}
                    />
                    <Text style={styles.quickSwitchTitle}>
                      Masuk Cepat Berdasarkan Peran (Mode Mock):
                    </Text>
                  </View>

                  <View style={styles.quickGrid}>
                    {MOCK_ACCOUNTS.map((acc) => {
                      const isOwnerAcc = acc.user.role === Role.OWNER;
                      return (
                        <TouchableOpacity
                          key={acc.user.id}
                          activeOpacity={0.8}
                          disabled={submitting}
                          style={styles.quickTile}
                          onPress={() => {
                            setEmail(acc.user.email);
                            setPassword(acc.password);
                            void handleLogin(acc.user.email, acc.password);
                          }}
                        >
                          <View
                            style={[
                              styles.quickDot,
                              {
                                backgroundColor: isOwnerAcc
                                  ? colors.primary
                                  : colors.tertiaryAccent,
                              },
                            ]}
                          />
                          <Text style={styles.quickRoleName}>
                            {isOwnerAcc ? 'Owner' : 'Kasir'}
                          </Text>
                          <Text style={styles.quickRoleSub} numberOfLines={1}>
                            {isOwnerAcc ? 'Akses Penuh' : 'Kasir & Stok Masuk'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>
          </View>

          {/* 3. Security, Support & Connection Footer */}
          <View style={styles.footer}>
            <View style={styles.securityPill}>
              <MaterialIcons
                name="verified-user"
                size={15}
                color={colors.primary}
              />
              <Text style={styles.securityText}>
                Sesi Aman Terenkripsi • BengkelKu v1.0
              </Text>
            </View>

            <View style={styles.supportBlock}>
              <Text style={styles.supportPrompt}>
                Kendala otentikasi atau pergantian shift?
              </Text>
              <TouchableOpacity
                style={styles.supportLinkRow}
                onPress={() =>
                  Alert.alert(
                    'Bantuan Akses BengkelKu',
                    'Hubungi Owner Bengkel jika akun Anda terkunci, nonaktif, atau lupa kata sandi.',
                  )
                }
              >
                <MaterialIcons
                  name="support-agent"
                  size={15}
                  color={colors.primary}
                />
                <Text style={styles.supportLinkText}>
                  Hubungi Owner / Admin Bengkel
                </Text>
              </TouchableOpacity>
            </View>

            <View style={styles.statusPingRow}>
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: USE_MOCK
                      ? colors.warning
                      : colors.success,
                  },
                ]}
              />
              <Text style={styles.statusPingText} numberOfLines={1}>
                {USE_MOCK
                  ? 'Mode Mock Lokal Aktif'
                  : `API: ${API_BASE_URL}`}
              </Text>
            </View>
          </View>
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
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.lg,
  },
  ambientGlow: {
    position: 'absolute',
    top: -40,
    alignSelf: 'center',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.primaryLight,
    opacity: 0.45,
  },
  header: {
    alignItems: 'center',
  },
  logoCard: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  pillBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceHigh,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.full,
    marginBottom: spacing.sm,
  },
  pillDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  brandTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.4,
    marginBottom: 4,
  },
  brandHighlight: {
    color: colors.primary,
  },
  subtitle: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 20,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.warningLight,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
  },
  loginCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 4,
  },
  topAccentRow: {
    flexDirection: 'row',
    height: 4,
    width: '100%',
  },
  topAccentLeft: {
    flex: 1,
    backgroundColor: colors.primary,
  },
  topAccentRight: {
    flex: 1,
    backgroundColor: colors.secondaryContainer,
  },
  cardBody: {
    padding: spacing.xl,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.lg,
    gap: spacing.md,
  },
  formTitle: {
    ...typography.subtitle,
    fontWeight: '700',
  },
  formSubtitle: {
    ...typography.small,
    color: colors.textSecondary,
    marginTop: 2,
  },
  cardIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerLight,
    borderRadius: radius.sm,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorBoxText: {
    flex: 1,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.lg,
    paddingVertical: 2,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  rememberText: {
    fontSize: 13,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  helperAccountRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.md,
  },
  helperAccountText: {
    ...typography.small,
    color: colors.textSecondary,
  },
  helperAccountLink: {
    ...typography.small,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  quickSwitchSection: {
    marginTop: spacing.lg,
    paddingTop: spacing.lg,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    borderStyle: 'dashed',
    gap: spacing.md,
  },
  quickSwitchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  quickSwitchTitle: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  quickGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickTile: {
    flex: 1,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    gap: 4,
  },
  quickDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  quickRoleName: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  quickRoleSub: {
    fontSize: 10,
    color: colors.textSecondary,
  },
  footer: {
    alignItems: 'center',
    gap: spacing.md,
  },
  securityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.full,
  },
  securityText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  supportBlock: {
    alignItems: 'center',
    gap: 3,
  },
  supportPrompt: {
    ...typography.small,
    color: colors.textSecondary,
  },
  supportLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  supportLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
  },
  statusPingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusPingText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textMuted,
  },
});
