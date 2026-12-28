import React, { useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialCommunityIcons, MaterialIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { authApi } from '../api/auth.api';
import { AppButton, AppInput } from '../components';
import { RootStackParamList } from '../navigation/types';
import { colors, radius, spacing, typography } from '../theme/tokens';
import { getFriendlyErrorMessage } from '../utils/error';

type NavProp = NativeStackNavigationProp<RootStackParamList>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface FieldErrors {
  fullName?: string;
  email?: string;
  username?: string;
  phone?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

export function RegisterScreen() {
  const navigation = useNavigation<NavProp>();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);

  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  const passwordStrength = useMemo(() => {
    if (!password) {
      return {
        width: '0%' as const,
        color: colors.border,
        label: 'Minimal 8 karakter',
        labelColor: colors.textSecondary,
      };
    }

    let score = 0;
    if (password.length >= 8) score += 1;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
    if (/[0-9]/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

    if (score <= 1) {
      return {
        width: '33%' as const,
        color: colors.danger,
        label: 'Lemah (Min. 8 karakter)',
        labelColor: colors.danger,
      };
    }
    if (score === 2) {
      return {
        width: '66%' as const,
        color: colors.warning,
        label: 'Sedang',
        labelColor: colors.warning,
      };
    }
    return {
      width: '100%' as const,
      color: colors.success,
      label: 'Kuat',
      labelColor: colors.success,
    };
  }, [password]);

  const clearFieldError = (field: keyof FieldErrors) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      return { ...prev, [field]: undefined };
    });
  };

  const handleRegister = async () => {
    setSubmitError(null);
    const nextErrors: FieldErrors = {};

    if (!fullName.trim()) {
      nextErrors.fullName = 'Nama lengkap wajib diisi.';
    }
    if (!email.trim()) {
      nextErrors.email = 'Email wajib diisi.';
    } else if (!EMAIL_REGEX.test(email.trim())) {
      nextErrors.email = 'Format email tidak valid.';
    }
    if (!username.trim()) {
      nextErrors.username = 'Nama pengguna wajib diisi.';
    }
    if (!phone.trim()) {
      nextErrors.phone = 'Nomor telepon wajib diisi.';
    }
    if (!password) {
      nextErrors.password = 'Kata sandi wajib diisi.';
    } else if (password.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }
    if (!confirmPassword) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi wajib diisi.';
    } else if (password !== confirmPassword) {
      nextErrors.confirmPassword = 'Kata sandi dan konfirmasi tidak cocok.';
    }
    if (!termsAccepted) {
      nextErrors.terms = 'Anda harus menyetujui Syarat dan Ketentuan.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      await authApi.register({
        name: fullName.trim(),
        email: email.trim().toLowerCase(),
        username: username.trim(),
        phone: phone.trim(),
        password,
      });
      setShowSuccessModal(true);
    } catch (err) {
      setSubmitError(
        getFriendlyErrorMessage(err, 'Gagal mendaftarkan akun. Coba lagi.'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseSuccessModal = () => {
    setShowSuccessModal(false);
    setFullName('');
    setEmail('');
    setUsername('');
    setPhone('');
    setPassword('');
    setConfirmPassword('');
    setTermsAccepted(false);
    setErrors({});
    navigation.navigate('Login');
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
          <View style={styles.ambientGlow} pointerEvents="none" />

          {/* 1. Brand Header (selaras dengan LoginScreen) */}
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
            <Text style={styles.pageTitle}>Buat Akun Baru</Text>
            <Text style={styles.subtitle}>
              Daftarkan akun Anda untuk mengakses sistem manajemen bengkel dan
              inventaris.
            </Text>
          </View>

          {/* 2. Registration Card */}
          <View style={styles.card}>
            <View style={styles.topAccentRow}>
              <View style={styles.topAccentLeft} />
              <View style={styles.topAccentRight} />
            </View>

            <View style={styles.cardBody}>
              {submitError ? (
                <View style={styles.errorBox}>
                  <MaterialIcons
                    name="error-outline"
                    size={18}
                    color={colors.danger}
                  />
                  <Text style={styles.errorBoxText}>{submitError}</Text>
                </View>
              ) : null}

              <AppInput
                label="Nama Lengkap"
                leftIcon="person-outline"
                placeholder="Masukkan nama lengkap"
                value={fullName}
                error={errors.fullName}
                onChangeText={(text) => {
                  setFullName(text);
                  clearFieldError('fullName');
                }}
              />

              <AppInput
                label="Email"
                leftIcon="mail-outline"
                placeholder="nama@bengkelku.id"
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                value={email}
                error={errors.email}
                onChangeText={(text) => {
                  setEmail(text);
                  clearFieldError('email');
                }}
              />

              <AppInput
                label="Nama Pengguna"
                leftIcon="badge"
                placeholder="budi_kasir"
                autoCapitalize="none"
                autoCorrect={false}
                value={username}
                error={errors.username}
                onChangeText={(text) => {
                  setUsername(text);
                  clearFieldError('username');
                }}
              />

              <AppInput
                label="Nomor Telepon"
                leftIcon="phone"
                placeholder="+62 812-3456-7890"
                keyboardType="phone-pad"
                value={phone}
                error={errors.phone}
                onChangeText={(text) => {
                  setPhone(text);
                  clearFieldError('phone');
                }}
              />

              <AppInput
                label="Kata Sandi"
                leftIcon="lock-outline"
                placeholder="••••••••••••"
                isPassword
                value={password}
                error={errors.password}
                onChangeText={(text) => {
                  setPassword(text);
                  clearFieldError('password');
                }}
              />

              {/* Password Strength Indicator */}
              <View style={styles.strengthRow}>
                <View style={styles.strengthTrack}>
                  <View
                    style={[
                      styles.strengthFill,
                      {
                        width: passwordStrength.width,
                        backgroundColor: passwordStrength.color,
                      },
                    ]}
                  />
                </View>
                <Text
                  style={[
                    styles.strengthLabel,
                    { color: passwordStrength.labelColor },
                  ]}
                >
                  {passwordStrength.label}
                </Text>
              </View>

              <AppInput
                label="Konfirmasi Kata Sandi"
                leftIcon="lock-outline"
                placeholder="••••••••••••"
                isPassword
                value={confirmPassword}
                error={errors.confirmPassword}
                helperText="Kata sandi dan konfirmasi harus cocok"
                onChangeText={(text) => {
                  setConfirmPassword(text);
                  clearFieldError('confirmPassword');
                }}
              />

              {/* Terms Checkbox */}
              <View style={styles.termsWrapper}>
                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => {
                    setTermsAccepted((v) => !v);
                    clearFieldError('terms');
                  }}
                  style={styles.termsRow}
                >
                  <View
                    style={[
                      styles.checkbox,
                      termsAccepted && styles.checkboxChecked,
                    ]}
                  >
                    {termsAccepted ? (
                      <MaterialIcons
                        name="check"
                        size={14}
                        color={colors.white}
                      />
                    ) : null}
                  </View>
                  <Text style={styles.termsText}>
                    Saya menyetujui{' '}
                    <Text
                      style={styles.termsLink}
                      onPress={() =>
                        Alert.alert(
                          'Syarat & Ketentuan',
                          'Penggunaan akun BengkelKu wajib mengikuti kebijakan operasional bengkel.',
                        )
                      }
                    >
                      Syarat dan Ketentuan
                    </Text>{' '}
                    serta{' '}
                    <Text
                      style={styles.termsLink}
                      onPress={() =>
                        Alert.alert(
                          'Kebijakan Privasi',
                          'Data akun dan riwayat transaksi disimpan aman untuk keperluan audit bengkel.',
                        )
                      }
                    >
                      Kebijakan Privasi
                    </Text>
                    .
                  </Text>
                </TouchableOpacity>
                {errors.terms ? (
                  <Text style={styles.termsError}>{errors.terms}</Text>
                ) : null}
              </View>

              <AppButton
                title="Daftar Akun"
                loadingText="Mendaftarkan Akun..."
                loading={submitting}
                onPress={() => void handleRegister()}
              />
            </View>
          </View>

          {/* Login Navigation */}
          <View style={styles.loginNavRow}>
            <Text style={styles.loginNavText}>Sudah punya akun? </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Login')}>
              <Text style={styles.loginNavLink}>Masuk</Text>
            </TouchableOpacity>
          </View>

          {/* Security Footer */}
          <View style={styles.footer}>
            <MaterialIcons
              name="verified-user"
              size={15}
              color={colors.primary}
            />
            <Text style={styles.footerText}>
              Data Anda dilindungi dengan keamanan sistem.
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success Modal */}
      <Modal
        visible={showSuccessModal}
        transparent
        animationType="fade"
        onRequestClose={handleCloseSuccessModal}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              <MaterialIcons name="check" size={28} color={colors.success} />
            </View>
            <Text style={styles.modalTitle}>Pendaftaran Berhasil!</Text>
            <Text style={styles.modalDesc}>
              Akun BengkelKu Anda telah berhasil dibuat. Silakan masuk
              menggunakan email dan kata sandi Anda.
            </Text>
            <AppButton
              title="Lanjut ke Halaman Masuk"
              onPress={handleCloseSuccessModal}
            />
          </View>
        </View>
      </Modal>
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
  pageTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
  subtitle: {
    ...typography.caption,
    textAlign: 'center',
    maxWidth: 300,
    lineHeight: 19,
    marginTop: 4,
  },
  card: {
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
  strengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: -spacing.xs,
    marginBottom: spacing.md,
  },
  strengthTrack: {
    flex: 1,
    height: 4,
    backgroundColor: colors.borderSubtle,
    borderRadius: radius.full,
    overflow: 'hidden',
  },
  strengthFill: {
    height: '100%',
    borderRadius: radius.full,
  },
  strengthLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  termsWrapper: {
    marginBottom: spacing.lg,
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  checkbox: {
    width: 18,
    height: 18,
    marginTop: 2,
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
  termsText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  termsLink: {
    color: colors.primaryDark,
    fontWeight: '700',
  },
  termsError: {
    ...typography.small,
    color: colors.danger,
    marginTop: spacing.xs,
  },
  loginNavRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginNavText: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  loginNavLink: {
    fontSize: 13,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: spacing.sm,
  },
  footerText: {
    fontSize: 11,
    fontWeight: '500',
    color: colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.xl,
    alignItems: 'center',
    gap: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  modalIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.successLight,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  modalTitle: {
    ...typography.heading,
    textAlign: 'center',
  },
  modalDesc: {
    ...typography.caption,
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: spacing.md,
  },
});

