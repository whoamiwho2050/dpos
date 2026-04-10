/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0f766e', dark: '#0d5c56', light: '#14b8a6' },
        accent: { DEFAULT: '#e85d4c', dark: '#c94a3b', muted: '#fdf2f1' },
        surface: '#fafaf9',
        'surface-card': '#ffffff',
        'surface-ink': '#0c0a09',
        sidebar: { DEFAULT: '#111827', hover: '#1f2937', border: '#374151' },
      },
      fontFamily: {
        display: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
