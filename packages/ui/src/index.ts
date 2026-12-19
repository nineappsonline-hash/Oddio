export const colors = {
  background: '#111416',
  surface: '#1B2023',
  surfaceRaised: '#252D30',
  border: '#344044',
  primary: '#427F87',
  primaryStrong: '#5B9AA2',
  accentCoral: '#B7A79C',
  accentCyan: '#78A8AD',
  textPrimary: '#F5F7F7',
  textMuted: '#A3AFB2',
  success: '#69D4A3',
  warning: '#E9B76C',
  danger: '#F17E8F',
} as const;

export const radii = { sm: '12px', md: '16px', lg: '20px', pill: '999px' } as const;
export const fonts = { latin: 'var(--font-inter)', arabic: 'var(--font-cairo)' } as const;
export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
} as const;
export type ColorToken = keyof typeof colors;
export type RadiusToken = keyof typeof radii;
export const tokens = { colors, radii, fonts, breakpoints } as const;
