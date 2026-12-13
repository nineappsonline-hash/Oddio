export const colors = {
  background: '#15151F',
  surface: '#202035',
  surfaceRaised: '#343353',
  border: '#42425D',
  primary: '#D0FA52',
  primaryStrong: '#E0FF85',
  accentCoral: '#B4A9E8',
  accentCyan: '#A9BCFA',
  textPrimary: '#F5F5FA',
  textMuted: '#A5A5BB',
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
