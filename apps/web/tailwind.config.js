/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#f5f3ff',
          100: '#ede9fe',
          200: '#ddd6fe',
          300: '#c4b5fd',
          400: '#a78bfa',
          500: '#8b5cf6',
          600: '#667eea',
          700: '#764ba2',
          800: '#5b21b6',
          900: '#4c1d95',
        },
        success: {
          50: '#ecfdf5',
          100: '#d1fae5',
          500: '#10b981',
          600: '#059669',
        },
        warning: {
          50: '#fffbeb',
          100: '#fef3c7',
          500: '#f59e0b',
          600: '#d97706',
        },
        danger: {
          50: '#fef2f2',
          100: '#fee2e2',
          500: '#ef4444',
          600: '#dc2626',
        },
        info: {
          50: '#eff6ff',
          100: '#dbeafe',
          500: '#3b82f6',
          600: '#2563eb',
        },
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'Oxygen', 'Ubuntu', 'Cantarell', 'Fira Sans', 'Droid Sans', 'Helvetica Neue', 'sans-serif'],
      },
      boxShadow: {
        'soft': '0 2px 8px rgba(0, 0, 0, 0.06)',
        'medium': '0 4px 16px rgba(0, 0, 0, 0.10)',
        'large': '0 8px 30px rgba(0, 0, 0, 0.14)',
        'glow': '0 0 20px rgba(102, 126, 234, 0.25)',
        'card-hover': '0 8px 25px rgba(0, 0, 0, 0.1)',
        'top': '0 -2px 10px rgba(0, 0, 0, 0.05)',
      },
      borderRadius: {
        'card': '16px',
        'modal': '24px',
        '4xl': '2rem',
      },
      screens: {
        'xs': '475px',
      },
      keyframes: {
        'sheet-up': {
          '0%': { transform: 'translateY(100%)', opacity: '0' },
          '60%': { transform: 'translateY(-2%)', opacity: '1' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        'scale-in': {
          '0%': { transform: 'scale(0.92)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
        'pulse-glow': {
          '0%, 100%': { boxShadow: '0 0 0 0 rgba(102, 126, 234, 0.4)' },
          '50%': { boxShadow: '0 0 0 10px rgba(102, 126, 234, 0)' },
        },
        'badge-pop': {
          '0%': { transform: 'scale(0)' },
          '60%': { transform: 'scale(1.2)' },
          '100%': { transform: 'scale(1)' },
        },
        'float': {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-4px)' },
        },
      },
      animation: {
        'sheet-up': 'sheet-up 0.4s cubic-bezier(0.32, 0.72, 0, 1)',
        'scale-in': 'scale-in 0.25s ease-out',
        'pulse-glow': 'pulse-glow 2s ease-in-out infinite',
        'badge-pop': 'badge-pop 0.3s ease-out',
        'float': 'float 3s ease-in-out infinite',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
}
