import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        vk: {
          teal: "#163b2b",
          tealDark: "#0b2419",
          tealLight: "#237a57",
          lime: "#3ecf8e",
          limeHover: "#34c783",
          sage: "#e4f7ed",
          stone: "#f1f3f5",
          surface: "#FFFFFF",
          ink: "#1c1c1c",
          muted: "#565d66",
          border: "#e5e7eb",
          ok: "#15803D",
          err: "#DC2626",
          warn: "#D97706"
        }
      },
      borderRadius: {
        card: "8px",
        hero: "10px",
        pill: "9999px"
      },
      fontFamily: {
        sans: ["Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "monospace"]
      }
    }
  },
  plugins: []
};
export default config;
