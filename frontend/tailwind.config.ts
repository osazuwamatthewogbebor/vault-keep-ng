import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        sb: {
          bg: "var(--sb-bg)",
          bgAlt: "var(--sb-bg-200)",
          surface100: "var(--sb-surface-100)",
          surface200: "var(--sb-surface-200)",
          surface300: "var(--sb-surface-300)",
          border: "var(--sb-border)",
          borderStrong: "var(--sb-border-strong)",
          fg: "var(--sb-fg)",
          fgLight: "var(--sb-fg-light)",
          fgMuted: "var(--sb-fg-muted)",
          brand: "var(--sb-brand)",
          brandHover: "var(--sb-brand-hover)",
          brandText: "var(--sb-brand-text)",
          brand600: "var(--sb-brand-600)",
          brandSurface: "var(--sb-brand-200)",
          brandBorder: "var(--sb-brand-border)",
          ok: "var(--sb-brand-text)",
          err: "var(--sb-danger)",
          warn: "var(--sb-warn)",
        },
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        pill: "9999px",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "Source Code Pro", "monospace"],
      },
      boxShadow: {
        "sb-card": "0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 6px 20px -4px rgba(15, 23, 42, 0.06)",
        "sb-glow": "0 0 0 1px rgba(62, 207, 142, 0.35), 0 12px 32px -8px rgba(62, 207, 142, 0.18)",
      },
    },
  },
  plugins: [],
};
export default config;
