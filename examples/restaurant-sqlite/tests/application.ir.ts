// Generated from the Slopmissle test plan. Do not edit.
import type { ApplicationIr } from "@slopmissle/ir";

export const applicationIr = {
  "schemaVersion": 1,
  "root": "app.local-bistro",
  "nodes": [
    {
      "id": "app.local-bistro",
      "kind": "application",
      "name": "LocalBistro"
    },
    {
      "id": "type.restaurant-summary",
      "name": "RestaurantSummary",
      "kind": "type",
      "value": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "valueType": {
              "kind": "primitive",
              "name": "string"
            }
          },
          {
            "name": "name",
            "valueType": {
              "kind": "primitive",
              "name": "string"
            }
          },
          {
            "name": "capacity",
            "valueType": {
              "kind": "primitive",
              "name": "integer"
            }
          },
          {
            "name": "active",
            "valueType": {
              "kind": "primitive",
              "name": "boolean"
            }
          }
        ]
      }
    },
    {
      "id": "design-token.content-foreground",
      "name": "ContentForeground",
      "kind": "designToken",
      "role": "content.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#18211b"
        },
        {
          "mode": "dark",
          "value": "#f4f7f4"
        }
      ]
    },
    {
      "id": "design-token.content-muted",
      "name": "ContentMuted",
      "kind": "designToken",
      "role": "content.muted",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#66736b"
        },
        {
          "mode": "dark",
          "value": "#aeb9b1"
        }
      ]
    },
    {
      "id": "design-token.content-typography",
      "name": "ContentTypography",
      "kind": "designToken",
      "role": "content.typography",
      "category": "typography",
      "values": [
        {
          "mode": "light",
          "value": "Inter"
        },
        {
          "mode": "dark",
          "value": "Inter"
        }
      ]
    },
    {
      "id": "design-token.layout-spacing",
      "name": "LayoutSpacing",
      "kind": "designToken",
      "role": "layout.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 16
        },
        {
          "mode": "dark",
          "value": 16
        }
      ]
    },
    {
      "id": "design-token.collection-spacing",
      "name": "CollectionSpacing",
      "kind": "designToken",
      "role": "collection.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 12
        },
        {
          "mode": "dark",
          "value": 12
        }
      ]
    },
    {
      "id": "design-token.surface-canvas",
      "name": "SurfaceCanvas",
      "kind": "designToken",
      "role": "surface.canvas",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#f4f7f3"
        },
        {
          "mode": "dark",
          "value": "#101512"
        }
      ]
    },
    {
      "id": "design-token.surface-card",
      "name": "SurfaceCard",
      "kind": "designToken",
      "role": "surface.card",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#ffffff"
        },
        {
          "mode": "dark",
          "value": "#171e19"
        }
      ]
    },
    {
      "id": "design-token.surface-subtle",
      "name": "SurfaceSubtle",
      "kind": "designToken",
      "role": "surface.subtle",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#f5f8f5"
        },
        {
          "mode": "dark",
          "value": "#202923"
        }
      ]
    },
    {
      "id": "design-token.border-default",
      "name": "BorderDefault",
      "kind": "designToken",
      "role": "border.default",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#dce5dd"
        },
        {
          "mode": "dark",
          "value": "#344139"
        }
      ]
    },
    {
      "id": "design-token.accent-background",
      "name": "AccentBackground",
      "kind": "designToken",
      "role": "accent.background",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#176b45"
        },
        {
          "mode": "dark",
          "value": "#55c58a"
        }
      ]
    },
    {
      "id": "design-token.control-background",
      "name": "ControlBackground",
      "kind": "designToken",
      "role": "control.background",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#176b45"
        },
        {
          "mode": "dark",
          "value": "#55c58a"
        }
      ]
    },
    {
      "id": "design-token.control-foreground",
      "name": "ControlForeground",
      "kind": "designToken",
      "role": "control.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#ffffff"
        },
        {
          "mode": "dark",
          "value": "#0e1711"
        }
      ]
    },
    {
      "id": "design-token.control-radius",
      "name": "ControlRadius",
      "kind": "designToken",
      "role": "control.radius",
      "category": "radius",
      "values": [
        {
          "mode": "light",
          "value": 10
        },
        {
          "mode": "dark",
          "value": 10
        }
      ]
    },
    {
      "id": "design-token.control-spacing",
      "name": "ControlSpacing",
      "kind": "designToken",
      "role": "control.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 8
        },
        {
          "mode": "dark",
          "value": 8
        }
      ]
    },
    {
      "id": "design-token.component-radius",
      "name": "ComponentRadius",
      "kind": "designToken",
      "role": "component.radius",
      "category": "radius",
      "values": [
        {
          "mode": "light",
          "value": 18
        },
        {
          "mode": "dark",
          "value": 18
        }
      ]
    },
    {
      "id": "design-token.component-background",
      "name": "ComponentBackground",
      "kind": "designToken",
      "role": "component.background",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#ffffff"
        },
        {
          "mode": "dark",
          "value": "#171e19"
        }
      ]
    },
    {
      "id": "design-token.component-foreground",
      "name": "ComponentForeground",
      "kind": "designToken",
      "role": "component.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#18211b"
        },
        {
          "mode": "dark",
          "value": "#f4f7f4"
        }
      ]
    },
    {
      "id": "design-token.link-foreground",
      "name": "LinkForeground",
      "kind": "designToken",
      "role": "link.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#176b45"
        },
        {
          "mode": "dark",
          "value": "#8be5ad"
        }
      ]
    },
    {
      "id": "design-token.focus-ring",
      "name": "FocusRing",
      "kind": "designToken",
      "role": "focus.ring",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#176b45"
        },
        {
          "mode": "dark",
          "value": "#8be5ad"
        }
      ]
    },
    {
      "id": "design-token.phone-breakpoint",
      "name": "PhoneBreakpoint",
      "kind": "designToken",
      "role": "viewport.breakpoint.phone",
      "category": "number",
      "values": [
        {
          "mode": "light",
          "value": 0
        },
        {
          "mode": "dark",
          "value": 0
        }
      ]
    },
    {
      "id": "design-token.tablet-breakpoint",
      "name": "TabletBreakpoint",
      "kind": "designToken",
      "role": "viewport.breakpoint.tablet",
      "category": "number",
      "values": [
        {
          "mode": "light",
          "value": 768
        },
        {
          "mode": "dark",
          "value": 768
        }
      ]
    },
    {
      "id": "design-token.desktop-breakpoint",
      "name": "DesktopBreakpoint",
      "kind": "designToken",
      "role": "viewport.breakpoint.desktop",
      "category": "number",
      "values": [
        {
          "mode": "light",
          "value": 1200
        },
        {
          "mode": "dark",
          "value": 1200
        }
      ]
    },
    {
      "id": "design-asset.local-bistro.mark",
      "name": "LocalBistroMark",
      "kind": "designAsset",
      "assetKind": "logo",
      "source": "./assets/local-bistro-mark.svg",
      "alt": "Local Bistro"
    },
    {
      "id": "design-system.local-bistro",
      "name": "LocalBistroDesign",
      "kind": "designSystem",
      "template": "shadcn",
      "assetIds": [
        "design-asset.local-bistro.mark"
      ],
      "tokenIds": [
        "design-token.content-foreground",
        "design-token.content-muted",
        "design-token.content-typography",
        "design-token.layout-spacing",
        "design-token.collection-spacing",
        "design-token.surface-canvas",
        "design-token.surface-card",
        "design-token.surface-subtle",
        "design-token.border-default",
        "design-token.accent-background",
        "design-token.control-background",
        "design-token.control-foreground",
        "design-token.control-radius",
        "design-token.control-spacing",
        "design-token.component-radius",
        "design-token.component-background",
        "design-token.component-foreground",
        "design-token.link-foreground",
        "design-token.focus-ring",
        "design-token.phone-breakpoint",
        "design-token.tablet-breakpoint",
        "design-token.desktop-breakpoint"
      ],
      "modes": [
        "light",
        "dark"
      ],
      "defaultMode": "light"
    },
    {
      "id": "design-system.local-bistro.native",
      "name": "LocalBistroNativeDesign",
      "kind": "designSystem",
      "template": "expo-native",
      "assetIds": [
        "design-asset.local-bistro.mark"
      ],
      "tokenIds": [
        "design-token.content-foreground",
        "design-token.content-muted",
        "design-token.content-typography",
        "design-token.layout-spacing",
        "design-token.collection-spacing",
        "design-token.surface-canvas",
        "design-token.surface-card",
        "design-token.surface-subtle",
        "design-token.border-default",
        "design-token.accent-background",
        "design-token.control-background",
        "design-token.control-foreground",
        "design-token.control-radius",
        "design-token.control-spacing",
        "design-token.component-radius",
        "design-token.component-background",
        "design-token.component-foreground",
        "design-token.link-foreground",
        "design-token.focus-ring",
        "design-token.phone-breakpoint",
        "design-token.tablet-breakpoint",
        "design-token.desktop-breakpoint"
      ],
      "modes": [
        "light",
        "dark"
      ],
      "defaultMode": "light"
    },
    {
      "id": "entity.restaurant",
      "kind": "entity",
      "name": "Restaurant"
    },
    {
      "id": "field.restaurant.name",
      "kind": "field",
      "name": "name",
      "valueType": {
        "kind": "primitive",
        "name": "string"
      },
      "required": true
    },
    {
      "id": "field.restaurant.capacity",
      "kind": "field",
      "name": "capacity",
      "valueType": {
        "kind": "primitive",
        "name": "integer"
      },
      "required": true
    },
    {
      "id": "field.restaurant.active",
      "kind": "field",
      "name": "active",
      "valueType": {
        "kind": "primitive",
        "name": "boolean"
      },
      "required": true
    },
    {
      "id": "invariant.restaurant.capacity-positive",
      "name": "RestaurantCapacityPositive",
      "kind": "invariant",
      "entityId": "entity.restaurant",
      "condition": {
        "kind": "binary",
        "operator": ">",
        "left": {
          "kind": "path",
          "root": "capacity",
          "segments": [],
          "target": {
            "kind": "local",
            "name": "capacity",
            "ownerId": "invariant.restaurant.capacity-positive"
          }
        },
        "right": {
          "kind": "literal",
          "value": 0
        }
      },
      "message": "Restaurant capacity must be positive"
    },
    {
      "id": "persistence.local",
      "name": "LocalStore",
      "kind": "persistence",
      "consistency": "transactional"
    },
    {
      "id": "outbox.local-events",
      "name": "LocalEvents",
      "kind": "outbox",
      "persistenceId": "persistence.local",
      "retries": 4,
      "backoff": "exponential"
    },
    {
      "id": "query.restaurant.list",
      "name": "ListRestaurants",
      "kind": "query",
      "parameters": [
        {
          "name": "limit",
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "defaultValue": 0
        }
      ],
      "sourceAlias": "restaurant",
      "traversals": [],
      "orderBy": [
        {
          "expression": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "name"
            ],
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            }
          },
          "direction": "ascending"
        }
      ],
      "pagination": {
        "limit": {
          "kind": "path",
          "root": "limit",
          "segments": [],
          "target": {
            "kind": "parameter",
            "name": "limit",
            "ownerId": "query.restaurant.list"
          }
        },
        "offset": {
          "kind": "path",
          "root": "offset",
          "segments": [],
          "target": {
            "kind": "parameter",
            "name": "offset",
            "ownerId": "query.restaurant.list"
          }
        }
      },
      "groupBy": [],
      "selections": [
        {
          "name": "id",
          "expression": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "id"
            ],
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            }
          }
        },
        {
          "name": "name",
          "expression": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "name"
            ],
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            }
          }
        },
        {
          "name": "capacity",
          "expression": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "capacity"
            ],
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            }
          }
        },
        {
          "name": "active",
          "expression": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "active"
            ],
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            }
          }
        }
      ],
      "cardinality": "page",
      "resultType": {
        "kind": "named",
        "typeId": "type.restaurant-summary"
      }
    },
    {
      "id": "mutation.restaurant.add",
      "name": "AddRestaurant",
      "kind": "mutation",
      "operation": "statements",
      "inputs": [
        {
          "name": "name",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "required": true
        },
        {
          "name": "capacity",
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "required": true
        }
      ],
      "transactional": true,
      "resultType": {
        "kind": "primitive",
        "name": "string"
      },
      "statements": [
        {
          "kind": "assert",
          "condition": {
            "kind": "binary",
            "operator": "!=",
            "left": {
              "kind": "path",
              "root": "name",
              "segments": [],
              "target": {
                "kind": "parameter",
                "name": "name",
                "ownerId": "mutation.restaurant.add"
              }
            },
            "right": {
              "kind": "literal",
              "value": ""
            }
          },
          "message": "Restaurant name is required"
        },
        {
          "kind": "assert",
          "condition": {
            "kind": "binary",
            "operator": ">",
            "left": {
              "kind": "path",
              "root": "capacity",
              "segments": [],
              "target": {
                "kind": "parameter",
                "name": "capacity",
                "ownerId": "mutation.restaurant.add"
              }
            },
            "right": {
              "kind": "literal",
              "value": 0
            }
          },
          "message": "Restaurant capacity must be positive"
        },
        {
          "kind": "let",
          "name": "restaurant",
          "value": {
            "kind": "create",
            "entityId": "entity.restaurant",
            "fields": [
              {
                "name": "name",
                "value": {
                  "kind": "path",
                  "root": "name",
                  "segments": [],
                  "target": {
                    "kind": "parameter",
                    "name": "name",
                    "ownerId": "mutation.restaurant.add"
                  }
                }
              },
              {
                "name": "capacity",
                "value": {
                  "kind": "path",
                  "root": "capacity",
                  "segments": [],
                  "target": {
                    "kind": "parameter",
                    "name": "capacity",
                    "ownerId": "mutation.restaurant.add"
                  }
                }
              },
              {
                "name": "active",
                "value": {
                  "kind": "literal",
                  "value": true
                }
              }
            ]
          }
        },
        {
          "kind": "return",
          "value": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "id"
            ],
            "target": {
              "kind": "local",
              "name": "restaurant",
              "ownerId": "mutation.restaurant.add"
            }
          }
        }
      ]
    },
    {
      "id": "event.restaurant.active-changed",
      "name": "RestaurantActiveChanged",
      "kind": "event",
      "fields": [
        {
          "name": "id",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "required": true
        },
        {
          "name": "active",
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "mutation.restaurant.set-active",
      "name": "SetRestaurantActive",
      "kind": "mutation",
      "operation": "statements",
      "inputs": [
        {
          "name": "id",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "required": true
        },
        {
          "name": "active",
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          },
          "required": true
        }
      ],
      "transactional": true,
      "statements": [
        {
          "kind": "update",
          "entityId": "entity.restaurant",
          "key": {
            "kind": "path",
            "root": "id",
            "segments": [],
            "target": {
              "kind": "parameter",
              "name": "id",
              "ownerId": "mutation.restaurant.set-active"
            }
          },
          "fields": [
            {
              "name": "active",
              "value": {
                "kind": "path",
                "root": "active",
                "segments": [],
                "target": {
                  "kind": "parameter",
                  "name": "active",
                  "ownerId": "mutation.restaurant.set-active"
                }
              }
            }
          ]
        },
        {
          "kind": "emit",
          "eventId": "event.restaurant.active-changed",
          "fields": [
            {
              "name": "id",
              "value": {
                "kind": "path",
                "root": "id",
                "segments": [],
                "target": {
                  "kind": "parameter",
                  "name": "id",
                  "ownerId": "mutation.restaurant.set-active"
                }
              }
            },
            {
              "name": "active",
              "value": {
                "kind": "path",
                "root": "active",
                "segments": [],
                "target": {
                  "kind": "parameter",
                  "name": "active",
                  "ownerId": "mutation.restaurant.set-active"
                }
              }
            }
          ]
        }
      ]
    },
    {
      "id": "action.restaurant.create",
      "name": "CreateRestaurant",
      "kind": "action"
    },
    {
      "id": "action.restaurant.toggle-active",
      "name": "ToggleRestaurantActive",
      "kind": "action"
    },
    {
      "id": "subscription.restaurant.updates",
      "name": "RestaurantUpdates",
      "kind": "subscription"
    },
    {
      "id": "server-state.restaurants",
      "name": "Restaurants",
      "kind": "serverState"
    },
    {
      "id": "view.restaurant.list",
      "kind": "view",
      "name": "RestaurantList",
      "title": "Local Bistro",
      "renderTree": [
        {
          "kind": "stack",
          "identity": "ui.restaurant-page",
          "direction": "vertical",
          "gap": 32,
          "appearance": {
            "variant": "page"
          },
          "children": [
            {
              "kind": "stack",
              "identity": "ui.restaurant-navigation",
              "direction": "horizontal",
              "gap": 8,
              "alignment": "center",
              "appearance": {
                "variant": "navigation"
              },
              "children": [
                {
                  "kind": "stack",
                  "identity": "ui.restaurant-navigation-brand",
                  "direction": "horizontal",
                  "gap": 8,
                  "alignment": "center",
                  "appearance": {
                    "variant": "nav-brand"
                  },
                  "children": [
                    {
                      "kind": "asset",
                      "identity": "ui.restaurant-navigation-mark",
                      "assetId": "design-asset.local-bistro.mark",
                      "appearance": {
                        "variant": "nav-mark",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.restaurant-navigation-name",
                      "value": {
                        "kind": "literal",
                        "value": "Local Bistro"
                      },
                      "appearance": {
                        "variant": "nav-name",
                        "emphasis": "high"
                      }
                    }
                  ]
                },
                {
                  "kind": "stack",
                  "identity": "ui.restaurant-navigation-actions",
                  "direction": "horizontal",
                  "gap": 8,
                  "alignment": "center",
                  "appearance": {
                    "variant": "nav-actions"
                  },
                  "children": [
                    {
                      "kind": "button",
                      "identity": "ui.restaurant-navigation-restaurants",
                      "label": "Dining room",
                      "handler": {
                        "kind": "navigate",
                        "route": "restaurants",
                        "arguments": []
                      },
                      "appearance": {
                        "variant": "nav-link"
                      }
                    },
                    {
                      "kind": "button",
                      "identity": "ui.restaurant-navigation-story",
                      "label": "Our approach",
                      "handler": {
                        "kind": "navigate",
                        "route": "story",
                        "arguments": []
                      },
                      "appearance": {
                        "variant": "nav-link"
                      }
                    }
                  ]
                }
              ]
            },
            {
              "kind": "stack",
              "identity": "ui.restaurant-hero",
              "direction": "vertical",
              "gap": 12,
              "appearance": {
                "variant": "hero"
              },
              "children": [
                {
                  "kind": "text",
                  "identity": "ui.restaurant-eyebrow",
                  "value": {
                    "kind": "literal",
                    "value": "Slopmissle · Local operations"
                  },
                  "appearance": {
                    "variant": "eyebrow",
                    "emphasis": "high"
                  }
                },
                {
                  "kind": "text",
                  "identity": "ui.restaurant-title",
                  "value": {
                    "kind": "literal",
                    "value": "Local Bistro"
                  },
                  "appearance": {
                    "variant": "display",
                    "emphasis": "high"
                  }
                },
                {
                  "kind": "text",
                  "identity": "ui.restaurant-lede",
                  "value": {
                    "kind": "literal",
                    "value": "A calm command center for your dining room portfolio."
                  },
                  "appearance": {
                    "variant": "lede",
                    "emphasis": "low"
                  }
                }
              ]
            },
            {
              "kind": "stack",
              "identity": "ui.restaurant-workspace",
              "direction": "horizontal",
              "gap": 24,
              "alignment": "start",
              "appearance": {
                "variant": "workspace"
              },
              "children": [
                {
                  "kind": "stack",
                  "identity": "ui.restaurant-list-card",
                  "direction": "vertical",
                  "gap": 8,
                  "padding": 8,
                  "appearance": {
                    "variant": "card"
                  },
                  "children": [
                    {
                      "kind": "text",
                      "identity": "ui.restaurant-list-heading",
                      "value": {
                        "kind": "literal",
                        "value": "Restaurants"
                      },
                      "appearance": {
                        "variant": "section-heading",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "scroll",
                      "identity": "ui.restaurant-scroll",
                      "axis": "vertical",
                      "children": [
                        {
                          "kind": "repeat",
                          "identity": "ui.restaurant-list",
                          "item": "restaurant",
                          "collection": {
                            "kind": "path",
                            "root": "data",
                            "segments": [
                              "items"
                            ],
                            "target": {
                              "kind": "builtin",
                              "name": "data"
                            }
                          },
                          "children": [
                            {
                              "kind": "stack",
                              "identity": "ui.restaurant-row",
                              "direction": "horizontal",
                              "gap": 14,
                              "padding": 14,
                              "alignment": "center",
                              "appearance": {
                                "variant": "list-row"
                              },
                              "children": [
                                {
                                  "kind": "text",
                                  "identity": "ui.restaurant-name",
                                  "value": {
                                    "kind": "path",
                                    "root": "restaurant",
                                    "segments": [
                                      "name"
                                    ],
                                    "target": {
                                      "kind": "local",
                                      "name": "restaurant",
                                      "ownerId": "view.restaurant.list"
                                    }
                                  },
                                  "appearance": {
                                    "variant": "item-title",
                                    "emphasis": "high"
                                  }
                                },
                                {
                                  "kind": "text",
                                  "identity": "ui.restaurant-capacity",
                                  "value": {
                                    "kind": "path",
                                    "root": "restaurant",
                                    "segments": [
                                      "capacity"
                                    ],
                                    "target": {
                                      "kind": "local",
                                      "name": "restaurant",
                                      "ownerId": "view.restaurant.list"
                                    }
                                  },
                                  "appearance": {
                                    "variant": "numeric",
                                    "emphasis": "high"
                                  }
                                },
                                {
                                  "kind": "conditional",
                                  "identity": "ui.restaurant-active-condition",
                                  "condition": {
                                    "kind": "path",
                                    "root": "restaurant",
                                    "segments": [
                                      "active"
                                    ],
                                    "target": {
                                      "kind": "local",
                                      "name": "restaurant",
                                      "ownerId": "view.restaurant.list"
                                    }
                                  },
                                  "children": [
                                    {
                                      "kind": "text",
                                      "identity": "ui.restaurant-active-status",
                                      "value": {
                                        "kind": "literal",
                                        "value": "Active"
                                      },
                                      "appearance": {
                                        "variant": "badge-positive",
                                        "tone": "positive",
                                        "emphasis": "high",
                                        "density": "compact"
                                      }
                                    },
                                    {
                                      "kind": "button",
                                      "identity": "ui.restaurant-deactivate",
                                      "label": "Deactivate",
                                      "handler": {
                                        "kind": "dispatch",
                                        "actionId": "action.restaurant.toggle-active",
                                        "arguments": [
                                          {
                                            "name": "id",
                                            "value": {
                                              "kind": "path",
                                              "root": "restaurant",
                                              "segments": [
                                                "id"
                                              ],
                                              "target": {
                                                "kind": "local",
                                                "name": "restaurant",
                                                "ownerId": "view.restaurant.list"
                                              }
                                            }
                                          },
                                          {
                                            "name": "active",
                                            "value": {
                                              "kind": "literal",
                                              "value": false
                                            }
                                          }
                                        ]
                                      },
                                      "appearance": {
                                        "variant": "secondary"
                                      }
                                    }
                                  ],
                                  "alternate": [
                                    {
                                      "kind": "text",
                                      "identity": "ui.restaurant-paused-status",
                                      "value": {
                                        "kind": "literal",
                                        "value": "Paused"
                                      },
                                      "appearance": {
                                        "variant": "badge-muted",
                                        "emphasis": "high",
                                        "density": "compact"
                                      }
                                    },
                                    {
                                      "kind": "button",
                                      "identity": "ui.restaurant-activate",
                                      "label": "Activate",
                                      "handler": {
                                        "kind": "dispatch",
                                        "actionId": "action.restaurant.toggle-active",
                                        "arguments": [
                                          {
                                            "name": "id",
                                            "value": {
                                              "kind": "path",
                                              "root": "restaurant",
                                              "segments": [
                                                "id"
                                              ],
                                              "target": {
                                                "kind": "local",
                                                "name": "restaurant",
                                                "ownerId": "view.restaurant.list"
                                              }
                                            }
                                          },
                                          {
                                            "name": "active",
                                            "value": {
                                              "kind": "literal",
                                              "value": true
                                            }
                                          }
                                        ]
                                      },
                                      "appearance": {
                                        "variant": "primary"
                                      }
                                    }
                                  ]
                                }
                              ]
                            }
                          ],
                          "loading": [
                            {
                              "kind": "text",
                              "identity": "ui.restaurant-loading",
                              "value": {
                                "kind": "literal",
                                "value": "Loading restaurants…"
                              },
                              "appearance": {
                                "variant": "empty"
                              }
                            }
                          ],
                          "empty": [
                            {
                              "kind": "text",
                              "identity": "ui.restaurant-empty",
                              "value": {
                                "kind": "literal",
                                "value": "No restaurants yet. Add your first one."
                              },
                              "appearance": {
                                "variant": "empty"
                              }
                            }
                          ],
                          "error": [
                            {
                              "kind": "text",
                              "identity": "ui.restaurant-error",
                              "value": {
                                "kind": "literal",
                                "value": "Restaurants are temporarily unavailable."
                              },
                              "appearance": {
                                "variant": "empty",
                                "tone": "critical"
                              }
                            }
                          ],
                          "retryLabel": "Retry restaurants"
                        }
                      ]
                    }
                  ]
                },
                {
                  "kind": "form",
                  "identity": "ui.restaurant-create-form",
                  "id": "view.restaurant.list.form.create-restaurant-form",
                  "title": "Add a restaurant",
                  "actionId": "action.restaurant.create",
                  "fields": [
                    {
                      "name": "name",
                      "label": "Restaurant name",
                      "input": "text",
                      "required": true,
                      "placeholder": "Casa Verde",
                      "options": []
                    },
                    {
                      "name": "capacity",
                      "label": "Seating capacity",
                      "input": "integer",
                      "required": true,
                      "placeholder": "40",
                      "options": []
                    }
                  ],
                  "submitLabel": "Create restaurant",
                  "appearance": {
                    "variant": "card"
                  }
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "view.bistro.story",
      "kind": "view",
      "name": "BistroStory",
      "title": "Our approach",
      "renderTree": [
        {
          "kind": "stack",
          "identity": "ui.story-page",
          "direction": "vertical",
          "gap": 24,
          "appearance": {
            "variant": "page"
          },
          "children": [
            {
              "kind": "stack",
              "identity": "ui.story-navigation",
              "direction": "horizontal",
              "gap": 8,
              "alignment": "center",
              "appearance": {
                "variant": "navigation"
              },
              "children": [
                {
                  "kind": "stack",
                  "identity": "ui.story-navigation-brand",
                  "direction": "horizontal",
                  "gap": 8,
                  "alignment": "center",
                  "appearance": {
                    "variant": "nav-brand"
                  },
                  "children": [
                    {
                      "kind": "asset",
                      "identity": "ui.story-navigation-mark",
                      "assetId": "design-asset.local-bistro.mark",
                      "appearance": {
                        "variant": "nav-mark",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-navigation-name",
                      "value": {
                        "kind": "literal",
                        "value": "Local Bistro"
                      },
                      "appearance": {
                        "variant": "nav-name",
                        "emphasis": "high"
                      }
                    }
                  ]
                },
                {
                  "kind": "stack",
                  "identity": "ui.story-navigation-actions",
                  "direction": "horizontal",
                  "gap": 8,
                  "alignment": "center",
                  "appearance": {
                    "variant": "nav-actions"
                  },
                  "children": [
                    {
                      "kind": "button",
                      "identity": "ui.story-navigation-restaurants",
                      "label": "Dining room",
                      "handler": {
                        "kind": "navigate",
                        "route": "restaurants",
                        "arguments": []
                      },
                      "appearance": {
                        "variant": "nav-link"
                      }
                    },
                    {
                      "kind": "button",
                      "identity": "ui.story-navigation-story",
                      "label": "Our approach",
                      "handler": {
                        "kind": "navigate",
                        "route": "story",
                        "arguments": []
                      },
                      "appearance": {
                        "variant": "nav-link"
                      }
                    }
                  ]
                }
              ]
            },
            {
              "kind": "stack",
              "identity": "ui.story-hero",
              "direction": "vertical",
              "gap": 16,
              "appearance": {
                "variant": "story-hero"
              },
              "children": [
                {
                  "kind": "text",
                  "identity": "ui.story-eyebrow",
                  "value": {
                    "kind": "literal",
                    "value": "A neighborhood restaurant system"
                  },
                  "appearance": {
                    "variant": "eyebrow",
                    "emphasis": "high"
                  }
                },
                {
                  "kind": "text",
                  "identity": "ui.story-title",
                  "value": {
                    "kind": "literal",
                    "value": "Hospitality should feel human—even when the software is serious."
                  },
                  "appearance": {
                    "variant": "story-title",
                    "emphasis": "high"
                  }
                },
                {
                  "kind": "text",
                  "identity": "ui.story-lede",
                  "value": {
                    "kind": "literal",
                    "value": "Local Bistro keeps service calm, decisions visible, and every dining room in rhythm."
                  },
                  "appearance": {
                    "variant": "story-lede",
                    "emphasis": "low"
                  }
                }
              ]
            },
            {
              "kind": "grid",
              "identity": "ui.story-principles",
              "columns": 3,
              "gap": 14,
              "responsiveColumns": [
                {
                  "breakpoint": "phone",
                  "columns": 1
                },
                {
                  "breakpoint": "tablet",
                  "columns": 2
                },
                {
                  "breakpoint": "desktop",
                  "columns": 3
                }
              ],
              "children": [
                {
                  "kind": "stack",
                  "identity": "ui.story-principle-calm",
                  "direction": "vertical",
                  "gap": 12,
                  "padding": 20,
                  "appearance": {
                    "variant": "principle-card"
                  },
                  "children": [
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-calm-number",
                      "value": {
                        "kind": "literal",
                        "value": "01"
                      },
                      "appearance": {
                        "variant": "principle-number",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-calm-title",
                      "value": {
                        "kind": "literal",
                        "value": "Calm by default"
                      },
                      "appearance": {
                        "variant": "principle-title",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-calm-copy",
                      "value": {
                        "kind": "literal",
                        "value": "The floor stays readable when the room gets loud."
                      },
                      "appearance": {
                        "variant": "principle-copy",
                        "emphasis": "low"
                      }
                    }
                  ]
                },
                {
                  "kind": "stack",
                  "identity": "ui.story-principle-live",
                  "direction": "vertical",
                  "gap": 12,
                  "padding": 20,
                  "appearance": {
                    "variant": "principle-card"
                  },
                  "children": [
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-live-number",
                      "value": {
                        "kind": "literal",
                        "value": "02"
                      },
                      "appearance": {
                        "variant": "principle-number",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-live-title",
                      "value": {
                        "kind": "literal",
                        "value": "Live, not noisy"
                      },
                      "appearance": {
                        "variant": "principle-title",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-live-copy",
                      "value": {
                        "kind": "literal",
                        "value": "Every change lands immediately without stealing attention."
                      },
                      "appearance": {
                        "variant": "principle-copy",
                        "emphasis": "low"
                      }
                    }
                  ]
                },
                {
                  "kind": "stack",
                  "identity": "ui.story-principle-local",
                  "direction": "vertical",
                  "gap": 12,
                  "padding": 20,
                  "appearance": {
                    "variant": "principle-card"
                  },
                  "children": [
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-local-number",
                      "value": {
                        "kind": "literal",
                        "value": "03"
                      },
                      "appearance": {
                        "variant": "principle-number",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-local-title",
                      "value": {
                        "kind": "literal",
                        "value": "Local ownership"
                      },
                      "appearance": {
                        "variant": "principle-title",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-principle-local-copy",
                      "value": {
                        "kind": "literal",
                        "value": "The system adapts to each restaurant—not the reverse."
                      },
                      "appearance": {
                        "variant": "principle-copy",
                        "emphasis": "low"
                      }
                    }
                  ]
                }
              ]
            },
            {
              "kind": "stack",
              "identity": "ui.story-callout",
              "direction": "horizontal",
              "gap": 20,
              "padding": 28,
              "alignment": "center",
              "appearance": {
                "variant": "story-callout"
              },
              "children": [
                {
                  "kind": "stack",
                  "identity": "ui.story-callout-copy",
                  "direction": "vertical",
                  "gap": 6,
                  "appearance": {
                    "variant": "story-callout-copy"
                  },
                  "children": [
                    {
                      "kind": "text",
                      "identity": "ui.story-callout-title",
                      "value": {
                        "kind": "literal",
                        "value": "Ready for service?"
                      },
                      "appearance": {
                        "variant": "callout-title",
                        "emphasis": "high"
                      }
                    },
                    {
                      "kind": "text",
                      "identity": "ui.story-callout-lede",
                      "value": {
                        "kind": "literal",
                        "value": "Return to the live dining room portfolio."
                      },
                      "appearance": {
                        "variant": "callout-lede",
                        "emphasis": "low"
                      }
                    }
                  ]
                },
                {
                  "kind": "button",
                  "identity": "ui.story-callout-action",
                  "label": "Open the dining room",
                  "handler": {
                    "kind": "navigate",
                    "route": "restaurants",
                    "arguments": []
                  },
                  "appearance": {
                    "variant": "primary"
                  }
                }
              ]
            }
          ]
        }
      ]
    },
    {
      "id": "layout.main-shell",
      "name": "MainShell",
      "kind": "layout",
      "layoutType": "shell",
      "regions": [
        "main"
      ]
    },
    {
      "id": "navigation.app",
      "name": "AppNavigation",
      "kind": "navigation",
      "startRoute": "restaurants",
      "presentation": "embedded",
      "placement": "top"
    }
  ],
  "edges": [
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "type.restaurant-summary"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.content-foreground"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.content-muted"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.content-typography"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.layout-spacing"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.collection-spacing"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.surface-canvas"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.surface-card"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.surface-subtle"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.border-default"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.accent-background"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.control-background"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.control-foreground"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.control-radius"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.control-spacing"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.component-radius"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.component-background"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.component-foreground"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.link-foreground"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.focus-ring"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.phone-breakpoint"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.tablet-breakpoint"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-token.desktop-breakpoint"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-asset.local-bistro.mark"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-system.local-bistro"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "design-system.local-bistro.native"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "entity.restaurant"
    },
    {
      "kind": "contains",
      "from": "entity.restaurant",
      "to": "field.restaurant.name"
    },
    {
      "kind": "contains",
      "from": "entity.restaurant",
      "to": "field.restaurant.capacity"
    },
    {
      "kind": "contains",
      "from": "entity.restaurant",
      "to": "field.restaurant.active"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "invariant.restaurant.capacity-positive"
    },
    {
      "kind": "constrains",
      "from": "invariant.restaurant.capacity-positive",
      "to": "field.restaurant.capacity"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "persistence.local"
    },
    {
      "kind": "stores",
      "from": "persistence.local",
      "to": "entity.restaurant"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "outbox.local-events"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "query.restaurant.list"
    },
    {
      "kind": "reads",
      "from": "query.restaurant.list",
      "to": "entity.restaurant"
    },
    {
      "kind": "selects",
      "from": "query.restaurant.list",
      "to": "field.restaurant.name"
    },
    {
      "kind": "selects",
      "from": "query.restaurant.list",
      "to": "field.restaurant.capacity"
    },
    {
      "kind": "selects",
      "from": "query.restaurant.list",
      "to": "field.restaurant.active"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "mutation.restaurant.add"
    },
    {
      "kind": "writes",
      "from": "mutation.restaurant.add",
      "to": "entity.restaurant"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "event.restaurant.active-changed"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "mutation.restaurant.set-active"
    },
    {
      "kind": "writes",
      "from": "mutation.restaurant.set-active",
      "to": "entity.restaurant"
    },
    {
      "kind": "emits",
      "from": "mutation.restaurant.set-active",
      "to": "event.restaurant.active-changed",
      "payload": {
        "id": {
          "kind": "expression",
          "value": {
            "kind": "path",
            "root": "id",
            "segments": [],
            "target": {
              "kind": "parameter",
              "name": "id",
              "ownerId": "mutation.restaurant.set-active"
            }
          }
        },
        "active": {
          "kind": "expression",
          "value": {
            "kind": "path",
            "root": "active",
            "segments": [],
            "target": {
              "kind": "parameter",
              "name": "active",
              "ownerId": "mutation.restaurant.set-active"
            }
          }
        }
      }
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "action.restaurant.create"
    },
    {
      "kind": "invokes",
      "from": "action.restaurant.create",
      "to": "mutation.restaurant.add"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "action.restaurant.toggle-active"
    },
    {
      "kind": "invokes",
      "from": "action.restaurant.toggle-active",
      "to": "mutation.restaurant.set-active"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "subscription.restaurant.updates"
    },
    {
      "kind": "subscribes",
      "from": "subscription.restaurant.updates",
      "to": "event.restaurant.active-changed"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "server-state.restaurants"
    },
    {
      "kind": "binds",
      "from": "server-state.restaurants",
      "to": "query.restaurant.list"
    },
    {
      "kind": "refreshes",
      "from": "subscription.restaurant.updates",
      "to": "server-state.restaurants"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "view.restaurant.list"
    },
    {
      "kind": "binds",
      "from": "view.restaurant.list",
      "to": "server-state.restaurants"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "view.bistro.story"
    },
    {
      "kind": "binds",
      "from": "view.bistro.story",
      "to": "server-state.restaurants"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "layout.main-shell"
    },
    {
      "kind": "places",
      "from": "layout.main-shell",
      "to": "view.restaurant.list",
      "region": "main"
    },
    {
      "kind": "places",
      "from": "layout.main-shell",
      "to": "view.bistro.story",
      "region": "main"
    },
    {
      "kind": "contains",
      "from": "app.local-bistro",
      "to": "navigation.app"
    },
    {
      "kind": "usesLayout",
      "from": "navigation.app",
      "to": "layout.main-shell"
    },
    {
      "kind": "routes",
      "from": "navigation.app",
      "to": "view.restaurant.list",
      "name": "restaurants",
      "path": "/",
      "order": 0,
      "tab": false
    },
    {
      "kind": "routes",
      "from": "navigation.app",
      "to": "view.bistro.story",
      "name": "story",
      "path": "/story",
      "order": 1,
      "tab": false
    }
  ],
  "authorization": {
    "schemaVersion": 1,
    "defaultEffect": "deny",
    "relationships": [],
    "permissions": [],
    "operations": [],
    "visibilityPredicates": []
  },
  "authentication": null,
  "provider": {
    "schemaVersion": 1,
    "applicationId": "app.local-bistro",
    "functions": [],
    "externFunctions": [],
    "expressions": [
      {
        "ownerId": "invariant.restaurant.capacity-positive",
        "ownerKind": "invariant",
        "location": "condition",
        "expression": {
          "kind": "binary",
          "operator": ">",
          "left": {
            "kind": "reference",
            "target": {
              "kind": "local",
              "name": "capacity",
              "ownerId": "invariant.restaurant.capacity-positive"
            },
            "path": [],
            "valueType": {
              "kind": "primitive",
              "name": "integer"
            },
            "origin": "local"
          },
          "right": {
            "kind": "literal",
            "value": 0,
            "valueType": {
              "kind": "primitive",
              "name": "integer"
            }
          },
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "orderBy.0",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "queryAlias"
          },
          "member": "name",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "pagination.limit",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "limit",
            "ownerId": "query.restaurant.list"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "pagination.offset",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "offset",
            "ownerId": "query.restaurant.list"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "selection.id",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "queryAlias"
          },
          "member": "id",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "selection.name",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "queryAlias"
          },
          "member": "name",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "selection.capacity",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "queryAlias"
          },
          "member": "capacity",
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "query.restaurant.list",
        "ownerKind": "query",
        "location": "selection.active",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "queryAlias",
              "name": "restaurant",
              "queryId": "query.restaurant.list",
              "entityId": "entity.restaurant"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "queryAlias"
          },
          "member": "active",
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.0.condition",
        "expression": {
          "kind": "binary",
          "operator": "!=",
          "left": {
            "kind": "reference",
            "target": {
              "kind": "parameter",
              "name": "name",
              "ownerId": "mutation.restaurant.add"
            },
            "path": [],
            "valueType": {
              "kind": "primitive",
              "name": "string"
            },
            "origin": "parameter"
          },
          "right": {
            "kind": "literal",
            "value": "",
            "valueType": {
              "kind": "primitive",
              "name": "string"
            }
          },
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.1.condition",
        "expression": {
          "kind": "binary",
          "operator": ">",
          "left": {
            "kind": "reference",
            "target": {
              "kind": "parameter",
              "name": "capacity",
              "ownerId": "mutation.restaurant.add"
            },
            "path": [],
            "valueType": {
              "kind": "primitive",
              "name": "integer"
            },
            "origin": "parameter"
          },
          "right": {
            "kind": "literal",
            "value": 0,
            "valueType": {
              "kind": "primitive",
              "name": "integer"
            }
          },
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.2.create.name",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "name",
            "ownerId": "mutation.restaurant.add"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.2.create.capacity",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "capacity",
            "ownerId": "mutation.restaurant.add"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "integer"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.2.create.active",
        "expression": {
          "kind": "literal",
          "value": true,
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.add",
        "ownerKind": "mutation",
        "location": "statement.3.return",
        "expression": {
          "kind": "member",
          "object": {
            "kind": "reference",
            "target": {
              "kind": "local",
              "name": "restaurant",
              "ownerId": "mutation.restaurant.add"
            },
            "path": [],
            "valueType": {
              "kind": "reference",
              "entityId": "entity.restaurant"
            },
            "origin": "local"
          },
          "member": "id",
          "valueType": {
            "kind": "primitive",
            "name": "string"
          }
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.set-active",
        "ownerKind": "mutation",
        "location": "statement.0.key",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "id",
            "ownerId": "mutation.restaurant.set-active"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.set-active",
        "ownerKind": "mutation",
        "location": "statement.0.update.active",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "active",
            "ownerId": "mutation.restaurant.set-active"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.set-active",
        "ownerKind": "mutation",
        "location": "statement.1.emit.id",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "id",
            "ownerId": "mutation.restaurant.set-active"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "string"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      },
      {
        "ownerId": "mutation.restaurant.set-active",
        "ownerKind": "mutation",
        "location": "statement.1.emit.active",
        "expression": {
          "kind": "reference",
          "target": {
            "kind": "parameter",
            "name": "active",
            "ownerId": "mutation.restaurant.set-active"
          },
          "path": [],
          "valueType": {
            "kind": "primitive",
            "name": "boolean"
          },
          "origin": "parameter"
        },
        "dependencies": [],
        "requirements": []
      }
    ],
    "requirements": []
  }
} as unknown as ApplicationIr;
