// Generated from canonical design tokens and renderer shell semantics. Do not edit.
export { projectStyles } from "./styles.js";
export const shellStyles = {
  "tabBar": {
    "minHeight": 64,
    "flexDirection": "row",
    "alignItems": "stretch",
    "padding": 6,
    "gap": 4,
    "marginHorizontal": 12,
    "marginVertical": 8,
    "borderRadius": 20,
    "borderWidth": 1,
    "borderColor": "#dedbd0",
    "backgroundColor": "#fffdf8"
  },
  "tab": {
    "flex": 1,
    "minHeight": 50,
    "alignItems": "center",
    "justifyContent": "center",
    "paddingHorizontal": 6,
    "borderRadius": 14
  },
  "tabSelected": {
    "backgroundColor": "#8b2f36"
  },
  "tabText": {
    "color": "#66736c",
    "fontSize": 12,
    "fontWeight": "800"
  },
  "tabTextSelected": {
    "color": "#ffffff"
  },
  "applicationRoot": {
    "flex": 1,
    "backgroundColor": "#f2f0e9"
  },
  "content": {
    "flex": 1
  }
} as const;
export const breakpoints = {
  "desktop": 1200,
  "phone": 0,
  "tablet": 768
} as const;
