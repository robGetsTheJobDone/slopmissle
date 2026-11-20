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
    "borderColor": "#dce5dd",
    "backgroundColor": "#ffffff"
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
    "backgroundColor": "#176b45"
  },
  "tabText": {
    "color": "#66736b",
    "fontSize": 12,
    "fontWeight": "800"
  },
  "tabTextSelected": {
    "color": "#ffffff"
  },
  "applicationRoot": {
    "flex": 1,
    "backgroundColor": "#f4f7f3"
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
