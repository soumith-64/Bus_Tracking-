import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './student/**/*.{ts,tsx}',
    './parent/**/*.{ts,tsx}',
    './driver/**/*.{ts,tsx}',
    './admin/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
    '../../packages/ui/src/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // WOwBus / PSGiTech Figma Make palette
        burgundy: '#6c1d45',
        'burgundy-light': '#8d285b',
        'psg-gold': '#e7b343',
        'psg-gold-soft': '#f2c966',
        'mint-canvas': '#f1f6f4',
        'map-canvas': '#eef3f1',
        'shell-canvas': '#f5f8f7',
        // Existing semantic tokens mapped harmoniously
        'amber-bus': '#e7b343',
        'amber-bus-hover': '#d49e2a',
        'amber-bus-soft': '#FEF6E1',
        charcoal: '#0f172a',
        asphalt: '#1e293b',
        'asphalt-deep': '#020617',
        'road-white': '#FFFFFF',
        surface: '#FFFFFF',
        'warm-grey': '#f5f8f7',
        'border-warm': '#e2e8f0',
        'ink-muted': '#64748b',
        'status-ontime': '#059669',
        'status-delayed': '#d97706',
        'status-alert': '#e11d48',
      },
      fontFamily: {
        display: ['var(--font-jakarta)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['var(--font-jakarta)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
      spacing: {
        13: '3.25rem',
        18: '4.5rem',
      },
      borderRadius: {
        card: '24px',
        sheet: '28px',
        control: '14px',
      },
    },
  },
  plugins: [],
};

export default config;
