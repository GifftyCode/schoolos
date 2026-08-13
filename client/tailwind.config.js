/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        // Design system per spec — deep navy + ivory + a restrained champagne
        // accent used sparingly (never as a dominant color).
        navy: {
          50: "#eef1f5",
          100: "#d7dee8",
          300: "#8fa0bd",
          500: "#3d5273",
          700: "#1f2f47",
          900: "#0f1a2b",
          950: "#0a1220",
        },
        ivory: {
          50: "#fdfcfa",
          100: "#faf7f1",
          200: "#f2ede2",
        },
        champagne: {
          400: "#cbaa6e",
          500: "#b8965a",
          600: "#9c7d47",
        },
        charcoal: "#23262b",
      },
      fontFamily: {
        display: ["'Fraunces'", "Georgia", "serif"],
        sans: ["'Inter'", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
