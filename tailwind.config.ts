import type { Config } from "tailwindcss";

/**
 * HORRIFY AI design tokens.
 * Documented in docs/DESIGN-SYSTEM.md — change values here, never inline.
 */
const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: "#0A0B0D", soft: "#0E1013" },
        panel: { DEFAULT: "#121417", raised: "#171A1E", sunken: "#0D0F12" },
        line: { DEFAULT: "#24272C", strong: "#33373E" },
        content: { DEFAULT: "#E9E7E4", muted: "#9CA0A6", faint: "#6B7078" },
        ember: { DEFAULT: "#C2453D", bright: "#E05B4F", deep: "#7E2A25" },
        forest: { DEFAULT: "#1E3A31", bright: "#2C5A4A", pale: "#8FB5A6" },
        signal: { success: "#4C9A72", warning: "#C9A227", danger: "#C2453D", info: "#5B8DB8" },
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        display: ["var(--font-display)"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        "2xs": ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.04em" }],
      },
      borderRadius: { xl: "0.875rem", "2xl": "1.125rem" },
      boxShadow: {
        panel: "0 1px 0 0 rgba(255,255,255,0.03) inset, 0 12px 32px -18px rgba(0,0,0,0.9)",
        focus: "0 0 0 2px #0A0B0D, 0 0 0 4px #C2453D",
      },
      transitionTimingFunction: { smooth: "cubic-bezier(0.22, 0.61, 0.36, 1)" },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(4px)" }, to: { opacity: "1", transform: "none" } },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: {
        "fade-up": "fade-up 180ms cubic-bezier(0.22,0.61,0.36,1) both",
        shimmer: "shimmer 1.4s infinite",
      },
    },
  },
  plugins: [],
};

export default config;
