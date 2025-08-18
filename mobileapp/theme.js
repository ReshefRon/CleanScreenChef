// theme.js — Warm, modern “food app” theme
const theme = {
  colors: {
    // Creamy hero gradient (top -> bottom) + vivid coral accent
    bgTop: "#FFF0E2",   // soft peach-cream
    bgBottom: "#FFE0C7",// deeper warm cream
    primary: "#FF6A3D", // coral
    primaryDark: "#E2572E",
    accent: "#6BBB6B",  // sage/green accent
    text: "#2B2B2B",
    subtext: "#6B7280",
    border: "#E9DED6",
  },
  spacing: { xs: 6, sm: 10, md: 16, lg: 24, xl: 32, xxl: 40 },
  radius: { md: 14, lg: 20, pill: 999 },
  type: {
    // Slightly larger “hero” heading
    heading: { fontSize: 26, fontWeight: "800", lineHeight: 34 },
    button: { fontSize: 16, fontWeight: "700", lineHeight: 20 },
  },
};
export default theme;
