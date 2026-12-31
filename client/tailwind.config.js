/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        obsidian: '#0A0708',
        surface: '#150F11',
        crimson: {
          DEFAULT: '#FF2E4D',
          red: '#EF4444',
          orange: '#F97316',
          border: '#2A161A',
          card: '#150F11',
        },
        neon: {
          DEFAULT: '#10B981',
          bright: '#34D399',
          glow: '#00F5A0',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        crimson: '0 0 28px -4px rgba(255, 46, 77, 0.5)',
        'crimson-sm': '0 0 16px -3px rgba(255, 46, 77, 0.38)',
        'crimson-lg': '0 14px 40px -10px rgba(255, 46, 77, 0.45)',
        emerald: '0 0 24px -4px rgba(16, 185, 129, 0.45)',
        'emerald-sm': '0 0 14px -3px rgba(16, 185, 129, 0.35)',
        glass: '0 10px 36px rgba(0, 0, 0, 0.5)',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(15px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'live-pulse': {
          '0%, 100%': { opacity: '0.8', transform: 'scale(0.95)' },
          '50%': { opacity: '1', transform: 'scale(1.05)' },
        },
        'pulse-ring': {
          '0%': { boxShadow: '0 0 0 0 rgba(255, 46, 77, 0.55)' },
          '70%': { boxShadow: '0 0 0 10px rgba(255, 46, 77, 0)' },
          '100%': { boxShadow: '0 0 0 0 rgba(255, 46, 77, 0)' },
        },
        'modal-bounce': {
          '0%': { opacity: '0', transform: 'scale(0.92) translateY(18px)' },
          '65%': { opacity: '1', transform: 'scale(1.02) translateY(-2px)' },
          '100%': { opacity: '1', transform: 'scale(1) translateY(0)' },
        },
        'balance-pop': {
          '0%': { transform: 'scale(1)' },
          '40%': { transform: 'scale(1.08)', color: '#34D399' },
          '100%': { transform: 'scale(1)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 0.4s ease-in-out both',
        'live-pulse': 'live-pulse 1.5s ease-in-out infinite',
        'pulse-ring': 'pulse-ring 2.2s ease-out infinite',
        'modal-bounce': 'modal-bounce 0.32s cubic-bezier(0.22, 1, 0.36, 1) both',
        'balance-pop': 'balance-pop 0.45s ease-out',
        shimmer: 'shimmer 2.8s linear infinite',
      },
    },
  },
  plugins: [],
};
