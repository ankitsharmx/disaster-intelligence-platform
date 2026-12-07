/**
 * Apat-Rakshak Design Tokens - CSS-in-JS
 * ======================================
 * Exported tokens for use in styled components and CSS-in-JS
 */

// Color palette - emergency themed
export const colors = {
  // Emergency/Critical
  emergency: {
    50: '#fef2f2',
    100: '#fee2e2',
    200: '#fecaca',
    300: '#fca5a5',
    400: '#f87171',
    500: '#ef4444', // Critical red
    600: '#dc2626',
    700: '#b91c1c',
    800: '#991b1b',
    900: '#7f1d1d',
    950: '#451a1a',
  },

  // State/jurisdiction
  state: {
    50: '#f0fdfa',
    100: '#ccfbf1',
    200: '#aefdfa',
    300: '#7dfedc',
    400: '#5dd9b6',
    500: '#24c2a0', // Verified/emerald
    600: '#206969',
    700: '#1a554f',
    800: '#14433b',
    900: '#0f322f',
    950: '#052f1d',
  },

  // Warning
  warning: {
    50: '#fff7ed',
    100: '#ffedd5',
    200: '#fef3c7',
    300: '#fde68a',
    400: '#fcd34d',
    500: '#f59e0b', // Orange/amber warning
    600: '#d97706',
    700: '#b45309',
    800: '#92400e',
    900: '#78350f',
    950: '#3c2a1a',
  },

  // Primary action color
  primary: {
    50: '#fff7ed',
    100: '#ffedd5',
    200: '#fef3c7',
    300: '#fde68a',
    400: '#fcd34d',
    500: '#f97316', // Orange - primary action
    600: '#ea580c',
    700: '#c2410c',
    800: '#9a3412',
    900: '#7c2d12',
    950: '#581c1c',
  },

  // Neutral slate
  slate: {
    50: '#f8fafc',
    100: '#f1f5f9',
    200: '#e2e8f0',
    300: '#cbd5e1',
    400: '#94a3b8',
    500: '#64748b',
    600: '#475569',
    700: '#334155',
    800: '#1e293b',
    900: '#0f172a',
    950: '#020617',
  },
}

// Semantic status colors
export const statusColors = {
  critical: '#dc2626',
  high: '#ea580c',
  moderate: '#f59e0b',
  low: '#24c2a0',
  verified: '#24c2a0',
  pending: '#f59e0b',
  rejected: '#ef4444',
  resolved: '#22c55e',
  escalated: '#dc2626',
}

// Background colors
export const backgrounds = {
  main: '#020617', // --background
  card: '#0f172a', // Slate 900
  elevated: '#1e293b', // Slate 800
  input: '#0f172a', // Slate 900
  overlay: 'rgba(2, 6, 23, 0.8)',
}

// Text colors
export const text = {
  primary: '#f8fafc', // --foreground
  secondary: '#cbd5e1',
  muted: '#94a3b8',
  inverse: '#020617',
}

// Borders
export const borders = {
  main: '#334155',
  muted: '#475569',
  accent: '#475569',
  focus: '#f97316',
}

// Shadows
export const shadows = {
  xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  sm: '0 1px 3px 0 rgba(0, 0, 0, 0.07), 0 1px 2px -1px rgba(0, 0, 0, 0.04)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.06)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.05)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
  '2xl': '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
  inner: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.06)',
}

// Z-index layers
export const zIndices = {
  dropdown: 10,
  sticky: 20,
  modal: 50,
  popover: 100,
  tooltip: 200,
  overlay: 1000,
  max: 2147483647,
}

// Animations
export const animations = {
  duration: {
    xs: '75ms',
    sm: '100ms',
    md: '150ms',
    lg: '200ms',
    xl: '300ms',
  },
  easing: {
    enter: 'cubic-bezier(0.4, 0, 0.2, 1)',
    exit: 'cubic-bezier(0.4, 0, 0.2, 1)',
    bounce: 'cubic-bezier(0.34, 1.56, 0.69, 1)',
  },
}

// Responsive breakpoints
export const breakpoints = {
  xs: '375px',
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
}

// Component sizes
export const sizes = {
  button: {
    xs: 'h-6 px-3 text-xs',
    sm: 'h-8 px-4 text-sm',
    md: 'h-10 px-4 py-2',
    lg: 'h-12 px-6 text-base',
  },
  input: {
    sm: 'h-8 px-3 text-sm',
    md: 'h-10 px-4 py-2',
    lg: 'h-12 px-4 text-base',
  },
  card: {
    sm: 'p-3',
    md: 'p-4',
    lg: 'p-6',
    xl: 'p-8',
  },
}