/**
 * Apat-Rakshak Modern Design System
 * ================================
 *
 * A cohesive, accessible, and responsive design system for the disaster intelligence platform.
 * Built for extreme usability under stress and emergency conditions.
 */

// Color Palette (Tailwind-compatible)
export const colors = {
  // Primary emergency colors
  emergency: {
    50: '#fef2f2',
    100: '#fee2e2',
    200: '#fecaca',
    300: '#fca5a5',
    400: '#f87171',
    500: '#ef4444', // Primary red - emergency alerts
    600: '#dc2626',
    700: '#b91c1c',
    800: '#991b1b',
    900: '#7f1d1d',
  },

  // State/jurisdiction colors
  state: {
    50: '#f0fdfa',
    100: '#ccfbf1',
    200: '#aefdfa',
    300: '#7dfedc',
    400: '#5dd9b6',
    500: '#24c2a0', // Teal - verified status
    600: '#206969',
    700: '#1a554f',
    800: '#14433b',
    900: '#0f322f',
  },

  // Warning/critical colors
  warning: {
    50: '#fff7ed',
    100: '#ffedd5',
    200: '#ffdebc',
    300: '#ffddd6',
    400: '#fcd34d', // Amber/yellow - warnings
    500: '#f59e0b',
    600: '#d97706',
    700: '#b45309',
    800: '#92400e',
    900: '#78350f',
  },

  // Action/alert colors
  alert: {
    info: {
      500: '#3b82f6', // Blue - information
      600: '#2563eb',
    },
    success: {
      500: '#22c55e', // Green - success
      600: '#16a34a',
    },
    destructive: {
      500: '#ef4444', // Red - destructive
      600: '#dc2626',
    },
  },
}

// Semantic color mappings
export const semanticColors = {
  // Alert levels
  critical: '#dc2626',    // Red - life-threatening
  high: '#ea580c',        // Orange - severe risk
  moderate: '#f59e0b',    // Amber - moderate risk
  low: '#65a30d',         // Green - low risk
  info: '#3b82f6',        // Blue - informational

  // Status indicators
  verified: '#24c2a0',
  pending: '#f59e0b',
  rejected: '#ef4444',
  resolved: '#22c55e',
  escalated: '#dc2626',
}

// Spacing scale
export const spacing = {
  xs: '0.25rem',   // 4px
  sm: '0.5rem',    // 8px
  md: '0.75rem',   // 12px
  lg: '1rem',      // 16px
  xl: '1.5rem',    // 24px
  '2xl': '2rem',   // 32px
  '3xl': '3rem',   // 48px
  '4xl': '4rem',   // 64px
}

// Border radius scale
export const radius = {
  sm: '0.25rem',   // 4px - small elements
  DEFAULT: '0.5rem', // 8px - cards
  md: '0.75rem',   // 12px - modals
  lg: '1rem',      // 16px - large containers
  xl: '1.5rem',    // 24px - hero sections
  '2xl': '2rem',   // 32px - rounded containers
  '3xl': '3rem',   // 48px - circular elements
}

// Shadow scale
export const shadows = {
  xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
  sm: '0 1px 3px 0 rgba(0, 0, 0, 0.07), 0 1px 2px -1px rgba(0, 0, 0, 0.04)',
  md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.06)',
  lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.05)',
  xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
  '2xl': '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
  inner: 'inset 0 2px 4px 0 rgba(0, 0, 0, 0.06)',
}

// Z-index layers (for proper stacking)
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

// Typography scale (responsive)
export const typography = {
  fontSizes: {
    xs: ['0.75rem', { lineHeight: '1rem' }],       // 12px
    sm: ['0.875rem', { lineHeight: '1.25rem' }],  // 14px
    base: ['1rem', { lineHeight: '1.5rem' }],     // 16px
    lg: ['1.125rem', { lineHeight: '1.75rem' }],  // 18px
    xl: ['1.25rem', { lineHeight: '1.75rem' }],    // 20px
    '2xl': ['1.5rem', { lineHeight: '2rem' }],    // 24px
    '3xl': ['1.875rem', { lineHeight: '2.25rem' }], // 30px
    '4xl': ['2.25rem', { lineHeight: '2.5rem' }],  // 36px
    '5xl': ['3rem', { lineHeight: '1' }],         // 48px
    '6xl': ['3.75rem', { lineHeight: '1.2' }],   // 60px
  },
}

// Component sizes
export const componentSizes = {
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

// Icon sizes
export const iconSizes = {
  xs: 'w-3 h-3',
  sm: 'w-3.5 h-3.5',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
  xl: 'w-6 h-6',
  '2xl': 'w-8 h-8',
}

// Breakpoints (Tailwind default)
export const breakpoints = {
  xs: '375px',    // Small phones
  sm: '640px',    // Mobile
  md: '768px',    // Tablet
  lg: '1024px',   // Laptop
  xl: '1280px',   // Desktop
  '2xl': '1536px', // Large desktop
}

// Accessibility tokens
export const accessibility = {
  focusRing: 'focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-orange-500',
  focusRingColor: '#f97316',
  contrast: {
    minimum: 4.5, // WCAG AA
    enhanced: 7,  // WCAG AAA
  },
  skipLink: {
    top: '-100px',
    focus: 'top-0',
  },
}

// Emergency-specific components
export const emergencyUI = {
  // Hotline banner heights
  hotline: {
    compact: 'h-8 text-xs',
    standard: 'h-10 text-sm',
  } as const,

  // Alert urgency levels
  alertLevels: {
    immediate: {
      bg: 'bg-red-600',
      text: 'text-white',
      animation: 'animate-pulse',
    },
    urgent: {
      bg: 'bg-orange-500',
      text: 'text-white',
      animation: 'animate-pulse',
    },
    routine: {
      bg: 'bg-amber-500',
      text: 'text-black',
      animation: 'animate-pulse',
    },
  } as const,
}