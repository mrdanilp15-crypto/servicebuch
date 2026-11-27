/** @type {import('tailwindcss').Config} */
// Design "Werkstatt": warmes Papier, fast schwarzes Anthrazit, Signal-Orange.
module.exports = {
  content: ['./src/app/**/*.{js,jsx}', './src/components/**/*.{js,jsx}'],
  theme: {
    extend: {
      // Querformat auf dem Handy (wenig Höhe): feste Leisten sparen Platz.
      screens: { short: { raw: '(max-height: 500px)' } },
      colors: {
        // Orange: 500 für Flächen/Akzente, 600 für Buttons und Links (mehr Kontrast).
        brand: { 50: '#fff1ea', 100: '#ffe0d1', 500: '#ff5a1f', 600: '#d9440c', 700: '#a83408' },
        ink: '#1c1917',
        paper: '#f4f1ea',
        surface: '#fffdf8',
        // Warme Grautöne statt der kühlen Tailwind-Standardwerte.
        gray: {
          50: '#faf8f3',
          100: '#f1ede4',
          200: '#e4ded1',
          300: '#d6cfc0',
          400: '#8f887e',
          500: '#6f685f',
          600: '#57514a',
          700: '#44403a',
          800: '#2b2723',
          900: '#1c1917',
        },
      },
    },
  },
  plugins: [],
};
