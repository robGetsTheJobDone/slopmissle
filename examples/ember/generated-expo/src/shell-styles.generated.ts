// Generated from canonical design tokens and renderer shell semantics. Do not edit.
import { projectStyles as authoredStyles } from "./styles.js";
type StyleMap = Readonly<Record<string, Readonly<Record<string, unknown>>>>;
type StyleLayer = { ids?: StyleMap; variants?: StyleMap };
type StyleSheet = StyleLayer & { responsive?: Readonly<Record<string, StyleLayer>>; states?: Readonly<Record<string, StyleLayer>>; parts?: Readonly<Record<string, StyleLayer>> };
function layerMaps(base: StyleMap = {}, over: StyleMap = {}): StyleMap {
  const merged: Record<string, Readonly<Record<string, unknown>>> = { ...base };
  for (const [key, style] of Object.entries(over)) merged[key] = { ...merged[key], ...style };
  return merged;
}
function layer(base: StyleLayer = {}, over: StyleLayer = {}): StyleLayer {
  return { ids: layerMaps(base.ids, over.ids), variants: layerMaps(base.variants, over.variants) };
}
function layerGroups(base: Readonly<Record<string, StyleLayer>> = {}, over: Readonly<Record<string, StyleLayer>> = {}) {
  return Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over)])].map((key) => [key, layer(base[key], over[key])]));
}
/** Generated from designStyle declarations. Do not edit: change the .slop source. */
export const designStyles: StyleSheet = {
  "variants": {
    "brand-mark": {
      "color": "#fff3ec",
      "fontWeight": "600",
      "borderRadius": 13,
      "width": 52,
      "height": 52,
      "elevation": 6,
      "shadowColor": "#000000",
      "shadowOpacity": 0.12,
      "shadowRadius": 8,
      "shadowOffset": {
        "width": 0,
        "height": 6
      }
    },
    "brand-name": {
      "color": "#ff6a3d",
      "fontWeight": "800",
      "fontSize": 21,
      "lineHeight": 22,
      "letterSpacing": -1
    },
    "brand-tagline": {
      "color": "#c4a9a6",
      "fontWeight": "400",
      "fontSize": 12
    },
    "bubble": {
      "gap": 16,
      "backgroundColor": "#ff6a3d",
      "borderRadius": 22,
      "borderBottomRightRadius": 6,
      "maxWidth": 380,
      "alignSelf": "flex-end",
      "elevation": 6,
      "shadowColor": "#000000",
      "shadowOpacity": 0.12,
      "shadowRadius": 8,
      "shadowOffset": {
        "width": 0,
        "height": 6
      }
    },
    "bubble-arrow": {
      "color": "#1c0a07",
      "fontWeight": "400",
      "fontSize": 12
    },
    "bubble-author": {
      "color": "#1c0a07",
      "fontWeight": "800",
      "fontSize": 12
    },
    "bubble-body": {
      "color": "#1c0a07",
      "fontWeight": "600",
      "fontSize": 16,
      "lineHeight": 22
    },
    "bubble-time": {
      "color": "#1c0a07",
      "fontWeight": "400",
      "fontSize": 12,
      "opacity": 0.75
    },
    "bubble-to": {
      "color": "#1c0a07",
      "fontWeight": "800",
      "fontSize": 12
    },
    "card-actions": {
      "gap": 16,
      "marginTop": 6,
      "justifyContent": "center"
    },
    "card-age": {
      "color": "#ffffff",
      "fontWeight": "300",
      "fontSize": 21,
      "lineHeight": 30
    },
    "card-bio": {
      "color": "#ffffff",
      "fontWeight": "600",
      "fontSize": 14,
      "lineHeight": 21
    },
    "card-caption": {
      "gap": 16,
      "backgroundColor": "transparent",
      "paddingHorizontal": 22,
      "paddingTop": 72,
      "paddingBottom": 22,
      "alignSelf": "flex-end"
    },
    "card-name": {
      "color": "#ffffff",
      "fontWeight": "800",
      "fontSize": 32,
      "lineHeight": 32,
      "letterSpacing": -1.1
    },
    "card-photo": {
      "width": "100%"
    },
    "chip": {
      "color": "#2a0d05",
      "fontWeight": "800",
      "backgroundColor": "#ff6a3d",
      "borderRadius": 999,
      "paddingHorizontal": 11,
      "paddingVertical": 4,
      "fontSize": 12
    },
    "chip-quiet": {
      "color": "#ffffff",
      "fontWeight": "800",
      "backgroundColor": "#ffffff33",
      "borderRadius": 999,
      "paddingHorizontal": 11,
      "paddingVertical": 4,
      "fontSize": 12
    },
    "composer": {
      "minHeight": 48,
      "paddingHorizontal": 20,
      "paddingVertical": 20,
      "borderRadius": 24,
      "backgroundColor": "#21141b",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "gap": 14,
      "elevation": 8,
      "shadowColor": "#000000",
      "shadowOpacity": 0.16,
      "shadowRadius": 14,
      "shadowOffset": {
        "width": 0,
        "height": 12
      }
    },
    "deck-empty": {
      "gap": 16,
      "backgroundColor": "#21141b",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "borderStyle": "dashed",
      "borderRadius": 30,
      "paddingHorizontal": 26,
      "paddingVertical": 48
    },
    "display": {
      "color": "#ff6a3d",
      "fontWeight": "800",
      "fontSize": 38,
      "lineHeight": 40,
      "letterSpacing": -1.9
    },
    "empty-actions": {
      "gap": 16,
      "marginTop": 6,
      "justifyContent": "center",
      "flexWrap": "wrap"
    },
    "empty-copy": {
      "color": "#c4a9a6",
      "fontWeight": "600",
      "maxWidth": 300,
      "fontSize": 14,
      "lineHeight": 21,
      "textAlign": "center"
    },
    "empty-glyph": {
      "color": "#fff3ec",
      "fontWeight": "600",
      "fontSize": 42,
      "lineHeight": 44
    },
    "empty-title": {
      "color": "#fff3ec",
      "fontWeight": "800",
      "fontSize": 21,
      "letterSpacing": -0.7,
      "textAlign": "center"
    },
    "ghost": {
      "minHeight": 48,
      "paddingHorizontal": 18,
      "paddingVertical": 10,
      "borderRadius": 999,
      "backgroundColor": "transparent",
      "color": "#ff9a76",
      "borderColor": "#43282f",
      "borderWidth": 2,
      "fontSize": 14,
      "fontWeight": "800"
    },
    "hint": {
      "color": "#c4a9a6",
      "fontWeight": "400",
      "fontSize": 12,
      "textAlign": "center"
    },
    "language": {
      "minHeight": 48,
      "paddingHorizontal": 9,
      "paddingVertical": 5,
      "borderRadius": 999,
      "backgroundColor": "transparent",
      "color": "#c4a9a6",
      "fontSize": 12,
      "fontWeight": "800"
    },
    "lede": {
      "color": "#c4a9a6",
      "fontWeight": "400",
      "fontSize": 14
    },
    "pill": {
      "minHeight": 48,
      "paddingHorizontal": 10,
      "paddingVertical": 9,
      "borderRadius": 999,
      "backgroundColor": "#2c1a22",
      "color": "#fff3ec",
      "fontSize": 12,
      "fontWeight": "800"
    },
    "primary": {
      "minHeight": 48,
      "paddingHorizontal": 20,
      "paddingVertical": 12,
      "borderRadius": 999,
      "backgroundColor": "#ff6a3d",
      "color": "#1c0a07",
      "fontSize": 14,
      "fontWeight": "800",
      "elevation": 6,
      "shadowColor": "#000000",
      "shadowOpacity": 0.12,
      "shadowRadius": 8,
      "shadowOffset": {
        "width": 0,
        "height": 6
      }
    },
    "round-like": {
      "minHeight": 48,
      "paddingHorizontal": 0,
      "paddingVertical": 0,
      "borderRadius": 999,
      "backgroundColor": "#21141b",
      "color": "#3ddc97",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "width": 64,
      "height": 64,
      "fontSize": 26,
      "lineHeight": 26,
      "textAlign": "center",
      "justifyContent": "center",
      "elevation": 6,
      "shadowColor": "#000000",
      "shadowOpacity": 0.12,
      "shadowRadius": 8,
      "shadowOffset": {
        "width": 0,
        "height": 6
      }
    },
    "round-pass": {
      "minHeight": 48,
      "paddingHorizontal": 0,
      "paddingVertical": 0,
      "borderRadius": 999,
      "backgroundColor": "#21141b",
      "color": "#ff6b81",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "width": 64,
      "height": 64,
      "fontSize": 26,
      "lineHeight": 26,
      "textAlign": "center",
      "justifyContent": "center",
      "elevation": 6,
      "shadowColor": "#000000",
      "shadowOpacity": 0.12,
      "shadowRadius": 8,
      "shadowOffset": {
        "width": 0,
        "height": 6
      }
    },
    "round-rewind": {
      "minHeight": 48,
      "paddingHorizontal": 0,
      "paddingVertical": 0,
      "borderRadius": 999,
      "backgroundColor": "#21141b",
      "color": "#f2b84b",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "width": 52,
      "height": 52,
      "fontSize": 21,
      "lineHeight": 21,
      "textAlign": "center",
      "justifyContent": "center",
      "elevation": 4,
      "shadowColor": "#000000",
      "shadowOpacity": 0.1,
      "shadowRadius": 3,
      "shadowOffset": {
        "width": 0,
        "height": 2
      }
    },
    "round-super": {
      "minHeight": 48,
      "paddingHorizontal": 0,
      "paddingVertical": 0,
      "borderRadius": 999,
      "backgroundColor": "#21141b",
      "color": "#6aa8ff",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "width": 52,
      "height": 52,
      "fontSize": 21,
      "lineHeight": 21,
      "textAlign": "center",
      "justifyContent": "center",
      "elevation": 4,
      "shadowColor": "#000000",
      "shadowOpacity": 0.1,
      "shadowRadius": 3,
      "shadowOffset": {
        "width": 0,
        "height": 2
      }
    },
    "spark-caption": {
      "gap": 16,
      "backgroundColor": "transparent",
      "paddingHorizontal": 16,
      "paddingTop": 40,
      "paddingBottom": 14,
      "alignSelf": "flex-end"
    },
    "spark-card": {
      "gap": 16,
      "backgroundColor": "#21141b",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "borderRadius": 24,
      "overflow": "hidden",
      "elevation": 8,
      "shadowColor": "#000000",
      "shadowOpacity": 0.16,
      "shadowRadius": 14,
      "shadowOffset": {
        "width": 0,
        "height": 12
      }
    },
    "spark-craft": {
      "color": "#ffffff",
      "fontWeight": "400",
      "fontSize": 12
    },
    "spark-name": {
      "color": "#ffffff",
      "fontWeight": "800",
      "fontSize": 21,
      "lineHeight": 24,
      "letterSpacing": -0.7
    },
    "spark-photo": {
      "width": "100%"
    },
    "stamp-like": {
      "color": "#3ddc97",
      "fontWeight": "800",
      "borderColor": "#3ddc97",
      "borderWidth": 4,
      "borderRadius": 12,
      "paddingHorizontal": 14,
      "paddingVertical": 4,
      "marginHorizontal": 22,
      "marginVertical": 26,
      "alignSelf": "flex-start",
      "flexGrow": 0,
      "marginRight": "auto",
      "fontSize": 32,
      "lineHeight": 36,
      "letterSpacing": 2,
      "transform": [
        {
          "rotate": "-14deg"
        }
      ]
    },
    "stamp-nope": {
      "color": "#ff6b81",
      "fontWeight": "800",
      "borderColor": "#ff6b81",
      "borderWidth": 4,
      "borderRadius": 12,
      "paddingHorizontal": 14,
      "paddingVertical": 4,
      "marginHorizontal": 22,
      "marginVertical": 26,
      "alignSelf": "flex-start",
      "flexGrow": 0,
      "marginLeft": "auto",
      "fontSize": 32,
      "lineHeight": 36,
      "letterSpacing": 2,
      "transform": [
        {
          "rotate": "14deg"
        }
      ]
    },
    "swipe": {
      "gap": 16,
      "backgroundColor": "#1c1014",
      "borderRadius": 30,
      "width": "100%",
      "overflow": "hidden",
      "elevation": 10,
      "shadowColor": "#000000",
      "shadowOpacity": 0.2,
      "shadowRadius": 28,
      "shadowOffset": {
        "width": 0,
        "height": 24
      }
    },
    "tab-bar": {
      "gap": 16,
      "backgroundColor": "#21141b",
      "borderColor": "#43282f",
      "borderWidth": 1,
      "borderRadius": 999,
      "paddingHorizontal": 6,
      "paddingVertical": 6,
      "marginBottom": 18,
      "maxWidth": 360,
      "justifyContent": "space-between",
      "elevation": 8,
      "shadowColor": "#000000",
      "shadowOpacity": 0.16,
      "shadowRadius": 14,
      "shadowOffset": {
        "width": 0,
        "height": 12
      },
      "alignSelf": "center",
      "width": "100%"
    },
    "tab-chat": {
      "minHeight": 44,
      "paddingHorizontal": 14,
      "paddingVertical": 12,
      "borderRadius": 999,
      "color": "#c4a9a6",
      "flexGrow": 1,
      "flexShrink": 1,
      "flexBasis": 0,
      "fontSize": 14,
      "fontWeight": "800",
      "lineHeight": 14,
      "textAlign": "center",
      "justifyContent": "center"
    },
    "tab-deck": {
      "minHeight": 44,
      "paddingHorizontal": 14,
      "paddingVertical": 12,
      "borderRadius": 999,
      "color": "#c4a9a6",
      "flexGrow": 1,
      "flexShrink": 1,
      "flexBasis": 0,
      "fontSize": 14,
      "fontWeight": "800",
      "lineHeight": 14,
      "textAlign": "center",
      "justifyContent": "center"
    },
    "tab-sparks": {
      "minHeight": 44,
      "paddingHorizontal": 14,
      "paddingVertical": 12,
      "borderRadius": 999,
      "color": "#c4a9a6",
      "flexGrow": 1,
      "flexShrink": 1,
      "flexBasis": 0,
      "fontSize": 14,
      "fontWeight": "800",
      "lineHeight": 14,
      "textAlign": "center",
      "justifyContent": "center"
    },
    "timestamp": {
      "color": "#c4a9a6",
      "fontWeight": "400",
      "fontSize": 12
    }
  },
  "states": {
    "hover": {
      "variants": {
        "ghost": {
          "backgroundColor": "#2c1a22"
        },
        "language": {
          "backgroundColor": "#2c1a22",
          "color": "#fff3ec"
        },
        "pill": {
          "backgroundColor": "#ff6a3d",
          "color": "#1c0a07"
        },
        "primary": {
          "elevation": 8,
          "shadowColor": "#000000",
          "shadowOpacity": 0.16,
          "shadowRadius": 14,
          "shadowOffset": {
            "width": 0,
            "height": 12
          }
        },
        "round-like": {
          "backgroundColor": "#3ddc97",
          "color": "#ffffff",
          "elevation": 8,
          "shadowColor": "#000000",
          "shadowOpacity": 0.16,
          "shadowRadius": 14,
          "shadowOffset": {
            "width": 0,
            "height": 12
          },
          "transform": [
            {
              "scale": 1.06
            },
            {
              "translateY": -3
            }
          ]
        },
        "round-pass": {
          "backgroundColor": "#ff6b81",
          "color": "#ffffff",
          "elevation": 8,
          "shadowColor": "#000000",
          "shadowOpacity": 0.16,
          "shadowRadius": 14,
          "shadowOffset": {
            "width": 0,
            "height": 12
          },
          "transform": [
            {
              "scale": 1.06
            },
            {
              "translateY": -3
            }
          ]
        },
        "round-rewind": {
          "backgroundColor": "#f2b84b",
          "color": "#2a0d05",
          "elevation": 8,
          "shadowColor": "#000000",
          "shadowOpacity": 0.16,
          "shadowRadius": 14,
          "shadowOffset": {
            "width": 0,
            "height": 12
          },
          "transform": [
            {
              "scale": 1.06
            },
            {
              "translateY": -3
            }
          ]
        },
        "round-super": {
          "backgroundColor": "#6aa8ff",
          "color": "#ffffff",
          "elevation": 8,
          "shadowColor": "#000000",
          "shadowOpacity": 0.16,
          "shadowRadius": 14,
          "shadowOffset": {
            "width": 0,
            "height": 12
          },
          "transform": [
            {
              "scale": 1.06
            },
            {
              "translateY": -3
            }
          ]
        },
        "tab-chat": {
          "color": "#fff3ec"
        },
        "tab-deck": {
          "color": "#fff3ec"
        },
        "tab-sparks": {
          "color": "#fff3ec"
        }
      }
    },
    "pressed": {
      "variants": {
        "ghost": {
          "opacity": 0.78
        },
        "language": {
          "opacity": 0.78
        },
        "pill": {
          "opacity": 0.78
        },
        "primary": {
          "opacity": 0.78
        },
        "round-like": {
          "opacity": 0.78,
          "transform": [
            {
              "scale": 0.94
            }
          ]
        },
        "round-pass": {
          "opacity": 0.78,
          "transform": [
            {
              "scale": 0.94
            }
          ]
        },
        "round-rewind": {
          "opacity": 0.78,
          "transform": [
            {
              "scale": 0.94
            }
          ]
        },
        "round-super": {
          "opacity": 0.78,
          "transform": [
            {
              "scale": 0.94
            }
          ]
        }
      }
    },
    "focused": {
      "variants": {
        "primary": {
          "borderColor": "#ffb347",
          "borderWidth": 2
        }
      }
    },
    "current": {
      "variants": {
        "tab-chat": {
          "backgroundColor": "#ff6a3d",
          "color": "#1c0a07",
          "elevation": 4,
          "shadowColor": "#000000",
          "shadowOpacity": 0.1,
          "shadowRadius": 3,
          "shadowOffset": {
            "width": 0,
            "height": 2
          }
        },
        "tab-deck": {
          "backgroundColor": "#ff6a3d",
          "color": "#1c0a07",
          "elevation": 4,
          "shadowColor": "#000000",
          "shadowOpacity": 0.1,
          "shadowRadius": 3,
          "shadowOffset": {
            "width": 0,
            "height": 2
          }
        },
        "tab-sparks": {
          "backgroundColor": "#ff6a3d",
          "color": "#1c0a07",
          "elevation": 4,
          "shadowColor": "#000000",
          "shadowOpacity": 0.1,
          "shadowRadius": 3,
          "shadowOffset": {
            "width": 0,
            "height": 2
          }
        }
      }
    }
  },
  "responsive": {},
  "parts": {
    "input": {
      "variants": {
        "composer": {
          "borderColor": "transparent",
          "borderRadius": 16,
          "paddingHorizontal": 16,
          "paddingVertical": 13
        }
      }
    },
    "submit": {
      "variants": {
        "composer": {
          "backgroundColor": "#ff6a3d",
          "color": "#1c0a07",
          "borderRadius": 999,
          "paddingHorizontal": 26,
          "paddingVertical": 12,
          "flexGrow": 0,
          "marginLeft": "auto"
        }
      }
    }
  }
};
const authored: StyleSheet = authoredStyles;
export const projectStyles: StyleSheet = {
  ...layer(designStyles, authored),
  responsive: layerGroups(designStyles.responsive, authored.responsive),
  states: layerGroups(designStyles.states, authored.states),
  parts: layerGroups(designStyles.parts, authored.parts),
};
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
    "borderColor": "#43282f",
    "backgroundColor": "#21141b"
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
    "backgroundColor": "#ff6a3d"
  },
  "tabText": {
    "color": "#c4a9a6",
    "fontSize": 12,
    "fontWeight": "800"
  },
  "tabTextSelected": {
    "color": "#1c0a07"
  },
  "applicationRoot": {
    "flex": 1,
    "backgroundColor": "#140c11"
  },
  "content": {
    "flex": 1,
    "width": "100%",
    "maxWidth": 440,
    "alignSelf": "center"
  }
} as const;
export const breakpoints = {
  "desktop": 1200,
  "phone": 0,
  "tablet": 768
} as const;
