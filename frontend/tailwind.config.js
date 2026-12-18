/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        frost: {
          50: '#F8FAFC',
          100: '#F1F5F9',
          200: '#E2E8F0',
        },
      },
      boxShadow: {
        soft: '0 8px 30px -12px rgba(15, 23, 42, 0.08)',
        card: '0 2px 12px -4px rgba(15, 23, 42, 0.06)',
      },
    },
  },
  plugins: [],
};
