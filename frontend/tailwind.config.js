/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#fff3e8',
          100: '#ffe6ce',
          200: '#ffc697',
          300: '#ffa465',
          400: '#fa7838',
          500: '#ed5b1e',
          600: '#cb430c',
          700: '#ac350c',
          800: '#8b310f',
          900: '#692c11',
        },
        gray: {
          50: '#fcfaf6',
          100: '#f4efe8',
          200: '#e9e1d7',
          300: '#d6cabd',
          400: '#97877b',
          500: '#78695f',
          600: '#655449',
          700: '#554034',
          800: '#412d21',
          900: '#342115',
          950: '#2a190e',
        },
        accent: {
          coral: '#c95325',
          mint: '#30765d',
          gold: '#ffd93d',
          purple: '#a855f7',
          pink: '#ec4899',
        },
        surface: {
          50: '#fafafa',
          100: '#f5f5f5',
          200: '#e5e5e5',
          300: '#d4d4d4',
          800: '#262626',
          900: '#171717',
        },
      },
      fontFamily: {
        sans: [
          'Noto Sans TC',
          'PingFang TC',
          'Microsoft JhengHei',
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          'Segoe UI',
          'Roboto',
          'sans-serif',
        ],
      },
      boxShadow: {
        soft: '0 8px 28px -12px rgb(94 51 16 / 12%)',
        card: '0 3px 9px -5px rgb(94 51 16 / 12%)',
        'card-hover': '0 9px 20px -8px rgb(94 51 16 / 15%)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.5rem',
        '4xl': '2rem',
      },
      animation: {
        'fade-in': 'fadeIn 0.5s ease-out',
        'slide-up': 'slideUp 0.5s ease-out',
        'pulse-soft': 'pulseSoft 2s ease-in-out infinite',
        float: 'float 3s ease-in-out infinite',
      },
      keyframes: {
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        pulseSoft: {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.7' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
      },
      backgroundImage: {
        'gradient-radial': 'radial-gradient(var(--tw-gradient-stops))',
        'gradient-conic': 'conic-gradient(from 180deg at 50% 50%, var(--tw-gradient-stops))',
      },
    },
  },
  plugins: [],
};
