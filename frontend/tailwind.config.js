/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Instrument Sans"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', "monospace"],
      },
      colors: {
        canvas: "rgb(var(--bg-canvas) / <alpha-value>)",
        surface: "rgb(var(--bg-surface) / <alpha-value>)",
        elevated: "rgb(var(--bg-elevated) / <alpha-value>)",
        ink: "rgb(var(--text-ink) / <alpha-value>)",
        muted: "rgb(var(--text-muted) / <alpha-value>)",
        line: "rgb(var(--border-line) / <alpha-value>)",
        ember: "rgb(var(--accent-ember) / <alpha-value>)",
        copper: "rgb(var(--accent-copper) / <alpha-value>)",
        plum: "rgb(var(--accent-plum) / <alpha-value>)",
      },
    },
  },
  plugins: [],
};
