import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        bianco: "#ffffff",
        nero: "#001319",
        cyano: "#1DBECF",
        "cyano-dark": "#0066B3",
        "cyano-soft": "#e0f7fe",
        ink: "#001319",
        paper: "#eef3f5",
        cream: "#f7fafb",
        navy: "#001319",
        sea: "#1DBECF",
        signal: "#1DBECF",
        sand: "#dde5e8",
        moss: "#00FABC",
        verde: "#00FABC",
        turchese: "#1DBECF",
        danger: "#c0392b",
      },
      fontFamily: {
        display: ["'Barlow Condensed'", "Impact", "sans-serif"],
        sans: ["'Manrope Variable'", "Manrope", "system-ui", "sans-serif"],
      },
      boxShadow: {
        card: "0 18px 40px -24px rgba(0, 19, 25, 0.3)",
      },
    },
  },
  plugins: [],
};

export default config;
