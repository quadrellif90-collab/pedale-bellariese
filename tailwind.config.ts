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
        bianco: "#ffffff",
        nero: "#0a0a0a",
        cyano: "#00d4ff",
        "cyano-dark": "#0088cc",
        "cyano-soft": "#e0f7fe",
        ink: "#0a0a0a",
        paper: "#f7f7f7",
        cream: "#fafafa",
        navy: "#0a0a0a",
        sea: "#0088cc",
        signal: "#00d4ff",
        sand: "#e5e5e5",
        moss: "#00d4ff",
      },
      fontFamily: {
        display: ["'Barlow Condensed'", "Impact", "sans-serif"],
        sans: ["'Manrope Variable'", "Manrope", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 20px 40px -24px rgba(10,10,10,.25)",
      },
    },
  },
  plugins: [],
};

export default config;
