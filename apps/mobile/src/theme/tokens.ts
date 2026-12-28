export const colors = {
  primary: '#0051d5',
  primaryHero: '#00288e',
  primaryIndigo: '#1e40af',
  primaryDark: '#003ea8',
  primaryLight: '#dbe1ff',
  primarySoft: '#dde1ff',
  primaryContainer: '#1e293b',
  secondaryContainer: '#316bf3',
  tertiaryAccent: '#4cd7f6',
  accent: '#ea580c',
  accentLight: '#ffedd5',
  background: '#f8f9fc',
  surface: '#ffffff',
  surfaceMuted: '#eff4ff',
  surfaceLow: '#f2f4f6',
  surfaceHigh: '#dce9ff',
  border: '#cbd5e1',
  borderSubtle: '#e2e8f0',
  text: '#191c1e',
  textSecondary: '#444653',
  textMuted: '#757684',
  success: '#047857',
  successLight: '#ecfdf5',
  warning: '#ea580c',
  warningLight: '#fff7ed',
  danger: '#ba1a1a',
  dangerLight: '#ffdad6',
  white: '#ffffff',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  full: 999,
} as const;

export const typography = {
  title: {
    fontSize: 24,
    fontWeight: '700' as const,
    color: colors.text,
  },
  heading: {
    fontSize: 18,
    fontWeight: '700' as const,
    color: colors.text,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '600' as const,
    color: colors.text,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
    color: colors.text,
  },
  caption: {
    fontSize: 13,
    fontWeight: '400' as const,
    color: colors.textSecondary,
  },
  small: {
    fontSize: 12,
    fontWeight: '500' as const,
    color: colors.textSecondary,
  },
} as const;
