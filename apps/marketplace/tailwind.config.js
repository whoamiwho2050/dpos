/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0f766e', dark: '#0d5c56', light: '#14b8a6' },
        accent: { DEFAULT: '#e85d4c', dark: '#c94a3b', muted: '#fdf2f1' },
        // Flat keys so @apply bg-surface works in index.css (nested DEFAULT is unreliable in @apply)
        surface: '#fafaf9',
        'surface-card': '#ffffff',
        'surface-ink': '#0c0a09',
        nav: { DEFAULT: '#1c1917', border: '#292524' },
      },
      fontFamily: {
        display: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      fontSize: {
        display: ['2.75rem', { lineHeight: '1.1', fontWeight: '700' }],
        'display-sm': ['2rem', { lineHeight: '1.15', fontWeight: '700' }],
      },
      boxShadow: {
        card: '0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.06)',
        'card-hover': '0 10px 40px -10px rgb(0 0 0 / 0.12)',
      },
      maxWidth: {
        content: '80rem',
      },
      borderRadius: {
        '4xl': '2rem',
      },
    },
  },
  plugins: [],
};
