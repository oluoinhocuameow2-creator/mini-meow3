/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx,ts,tsx}'],
  theme: {
    extend: {
      colors: {
        rimuru: {
          50: 'rgb(var(--rm-50) / <alpha-value>)',
          100: 'rgb(var(--rm-100) / <alpha-value>)',
          200: 'rgb(var(--rm-200) / <alpha-value>)',
          300: 'rgb(var(--rm-300) / <alpha-value>)',
          400: 'rgb(var(--rm-400) / <alpha-value>)',
          500: 'rgb(var(--rm-500) / <alpha-value>)',
          600: 'rgb(var(--rm-600) / <alpha-value>)',
          700: 'rgb(var(--rm-700) / <alpha-value>)',
          800: 'rgb(var(--rm-800) / <alpha-value>)',
          900: 'rgb(var(--rm-900) / <alpha-value>)',
        },
      },
      borderRadius: {
        card: '3px',
        btn: '3px',
        tag: '2px',
      },
    },
  },
  plugins: [],
};
