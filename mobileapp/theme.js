// theme.js — Pink/Coral warm theme inspired by the reference
const theme = {
  colors: {
    // Background gradient
    bgTop:    "#FFF1F1",
    bgBottom: "#FFE4D9",

    // Brand
    primary:      "#FF6A78",  // rosy-coral
    primaryDark:  "#E55764",
    accent:       "#FFA79B",  // soft peach
    surface:      "#FFFFFF",  // cards/sheets
    text:         "#2B2B2B",
    subtext:      "#7A808A",
    border:       "#F2D7D2",
    shadow:       "rgba(0,0,0,0.12)",
  },
  spacing: { xs: 6, sm: 10, md: 16, lg: 24, xl: 32, xxl: 40 },
  radius:  { sm: 12, md: 16, lg: 24, xl: 28, pill: 999 },

  type: {
    heading: { fontSize: 26, fontWeight: "800", lineHeight: 34 },
    button:  { fontSize: 16, fontWeight: "700", lineHeight: 20 },
    body:    { fontSize: 16, fontWeight: "500", lineHeight: 22 },
  },

  shadow: {
    soft: {
      shadowColor: "#000",
      shadowOpacity: 0.10,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 4,
    }
  }
};
export default theme;
