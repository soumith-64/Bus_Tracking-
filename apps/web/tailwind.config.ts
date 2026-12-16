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
      },
      fontFamily: {
        display: ['var(--font-space-grotesk)', 'sans-serif'],
        sans: ['var(--font-inter)', 'sans-serif'],
      },
      spacing: {
        18: '4.5rem',
      },
      borderRadius: {
        card: '12px',
        control: '10px',
      },
    },
  },
  plugins: [],
};

export default config;
