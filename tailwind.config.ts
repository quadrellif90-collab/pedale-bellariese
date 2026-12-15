import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  safelist: [
    "tone-neutral",
    "tone-ok",
    "tone-warn",
    "tone-danger",
    "tone-info",
    "tone-dark",
    "notice-ok",
    "notice-warn",
    "notice-error",
    "notice-info",
    "aside-link-active",
    "tab-link-active",
  ],
  theme: {
    extend: {
      colors: {
        paper: "#f3eee4",
        cream: "#fbf8f1",
        ink: "#111a22",
        navy: "#19364a",
        sea: "#29566d",
        signal: "#e2402c",
        sand: "#e6dac7",
        moss: "#3d5c46",
      },
      fontFamily: {
        display: ["'Barlow Condensed'", "Impact", "sans-serif"],
        sans: ["'Manrope Variable'", "Manrope", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 18px 40px -28px rgba(17,26,34,.35)",
      },
    },
  },
  plugins: [],
};

export default config;
