import type { Config } from 'tailwindcss';

export const BUS_TRACK_COLORS = {
  'amber-bus': '#F2B01E',
  'amber-bus-hover': '#D99B12',
  'amber-bus-soft': '#FEF6E1',
  charcoal: '#1F2328',
  asphalt: '#2A2E35',
  'asphalt-deep': '#181B20',
  'road-white': '#FFFFFF',
  surface: '#FFFFFF',
  'warm-grey': '#F6F5F2',
  'border-warm': '#E4E2DD',
  'ink-muted': '#57606A',
  'status-ontime': '#2E7D4F',
  'status-delayed': '#C2410C',
  'status-alert': '#B42318',
} as const;

export const busTrackTailwindPreset: Partial<Config> = {
  darkMode: 'class',
  theme: {
    extend: {
      colors: { ...BUS_TRACK_COLORS },
      fontFamily: {
        display: ['var(--font-space-grotesk)', 'Space Grotesk', 'system-ui', 'sans-serif'],
        sans: ['var(--font-inter)', 'Inter', 'system-ui', 'sans-serif'],
      },
      spacing: {
        18: '4.5rem',
      },
      borderRadius: {
        card: '12px',
        control: '10px',
      },
      transitionTimingFunction: {
        bus: 'cubic-bezier(0.22, 1, 0.36, 1)',
      },
    },
  },
};

export default busTrackTailwindPreset;
