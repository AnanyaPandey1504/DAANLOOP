import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        snow: '#F2F6FA',
        surface: '#FFFFFF',
        frost: {
          DEFAULT: '#D7E2EC',
          soft: '#E6EFF7',
          muted: '#556B63',
        },
        pine: {
          DEFAULT: '#102820',
          body: '#2A4038',
          hover: '#0B1D17',
          soft: '#E6EFEA',
        },
        berry: {
          DEFAULT: '#9B2226',
          hover: '#7D1A1D',
          soft: '#FCEEEE',
        },
        brass: {
          DEFAULT: '#9E6D20',
          soft: '#FDF5E6',
        },
        verified: {
          DEFAULT: '#0E6B5E',
          soft: '#E2F5F2',
        },
      },
      fontFamily: {
        display: ['"Fraunces"', 'Georgia', 'serif'],
        sans: ['"Source Sans 3"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        frost: '0 1px 2px rgba(16, 40, 32, 0.04), 0 12px 32px -16px rgba(16, 40, 32, 0.14)',
        pill: '0 4px 20px -6px rgba(16, 40, 32, 0.10)',
      },
    },
  },
  plugins: [],
} satisfies Config;
