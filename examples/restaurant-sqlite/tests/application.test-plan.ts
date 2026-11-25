// Generated from the Slopmissle test plan. Do not edit.
import type { TestPlanIr } from "@slopmissle/test-plan";

export const applicationTestPlan = {
  "schemaVersion": 1,
  "application": {
    "id": "app.local-bistro",
    "name": "LocalBistro"
  },
  "actors": [
    {
      "id": "actor.anonymous",
      "kind": "anonymous",
      "name": "Anonymous",
      "roleIds": [],
      "capabilityIds": []
    },
    {
      "id": "actor.unprivileged",
      "kind": "identified",
      "name": "Unprivileged",
      "roleIds": [],
      "capabilityIds": []
    },
    {
      "id": "actor.system",
      "kind": "system",
      "name": "System",
      "roleIds": [],
      "capabilityIds": []
    }
  ],
  "fixtures": [
    {
      "id": "fixture.entity-restaurant",
      "sourceNodeId": "entity.restaurant",
      "name": "RestaurantFactory",
      "entityId": "entity.restaurant",
      "persistenceId": "persistence.local",
      "fields": [
        {
          "name": "name",
          "sourceNodeId": "field.restaurant.name",
          "generator": {
            "kind": "string"
          },
          "required": true
        },
        {
          "name": "capacity",
          "sourceNodeId": "field.restaurant.capacity",
          "generator": {
            "kind": "integer"
          },
          "required": true
        },
        {
          "name": "active",
          "sourceNodeId": "field.restaurant.active",
          "generator": {
            "kind": "boolean"
          },
          "required": true
        }
      ],
      "dependsOn": [],
      "invariants": [
        {
          "invariantId": "invariant.restaurant.capacity-positive",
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
        }
      ]
    }
  ],
  "seedOrder": [
    "fixture.entity-restaurant"
  ],
  "suites": [
    {
      "id": "suite.backend",
      "layer": "backend",
      "name": "backend suite",
      "description": "Server-side contract tests over queries, mutations, invariants, authorization, jobs, and durable state.",
      "harness": {
        "runner": "node",
        "environment": "server",
        "requires": [
          "database",
          "clock",
          "outbox"
        ]
      },
      "cases": [
        {
          "id": "case:backend:invariant:invariant-restaurant-capacity-positive",
          "name": "RestaurantCapacityPositive is enforced",
          "layer": "backend",
          "kind": "invariant",
          "description": "Writes data violating RestaurantCapacityPositive and expects \"Restaurant capacity must be positive\".",
          "priority": "high",
          "sourceNodeIds": [
            "invariant.restaurant.capacity-positive",
            "entity.restaurant"
          ],
          "actorId": "actor.system",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1,
              "violateInvariantId": "invariant.restaurant.capacity-positive"
            }
          ],
          "assertions": [
            {
              "kind": "invariantRejected",
              "invariantId": "invariant.restaurant.capacity-positive",
              "message": "Restaurant capacity must be positive"
            }
          ],
          "tags": [
            "invariant",
            "negative"
          ]
        },
        {
          "id": "case:backend:mutation-guard:mutation-restaurant-add:0",
          "name": "AddRestaurant rejects input that fails \"Restaurant name is required\"",
          "layer": "backend",
          "kind": "mutation-guard",
          "description": "Drives AddRestaurant with input violating an assertion and expects rejection.",
          "priority": "high",
          "sourceNodeIds": [
            "mutation.restaurant.add"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "invokeMutation",
              "mutationId": "mutation.restaurant.add",
              "inputs": [
                {
                  "name": "name",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "capacity",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                }
              ],
              "violatingInputs": [
                {
                  "name": "name",
                  "value": ""
                }
              ],
              "satisfyingInputs": [
                {
                  "name": "capacity",
                  "value": 1
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "mutationRejected",
              "message": "Restaurant name is required"
            },
            {
              "kind": "expression",
              "expression": {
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
              "always": false
            }
          ],
          "tags": [
            "mutation",
            "negative"
          ]
        },
        {
          "id": "case:backend:mutation-guard:mutation-restaurant-add:1",
          "name": "AddRestaurant rejects input that fails \"Restaurant capacity must be positive\"",
          "layer": "backend",
          "kind": "mutation-guard",
          "description": "Drives AddRestaurant with input violating an assertion and expects rejection.",
          "priority": "high",
          "sourceNodeIds": [
            "mutation.restaurant.add"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "invokeMutation",
              "mutationId": "mutation.restaurant.add",
              "inputs": [
                {
                  "name": "name",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "capacity",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                }
              ],
              "violatingInputs": [
                {
                  "name": "capacity",
                  "value": 0
                }
              ],
              "satisfyingInputs": [
                {
                  "name": "capacity",
                  "value": 1
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "mutationRejected",
              "message": "Restaurant capacity must be positive"
            },
            {
              "kind": "expression",
              "expression": {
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
              "always": false
            }
          ],
          "tags": [
            "mutation",
            "negative"
          ]
        },
        {
          "id": "case:backend:mutation:mutation-restaurant-add",
          "name": "AddRestaurant applies its writes",
          "layer": "backend",
          "kind": "mutation",
          "description": "Runs AddRestaurant and checks persistence, emitted events, and audit.",
          "priority": "critical",
          "sourceNodeIds": [
            "mutation.restaurant.add",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "invokeMutation",
              "mutationId": "mutation.restaurant.add",
              "inputs": [
                {
                  "name": "name",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "capacity",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                }
              ],
              "satisfyingInputs": [
                {
                  "name": "capacity",
                  "value": 1
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "allowed"
            },
            {
              "kind": "persisted",
              "fixtureId": "fixture.entity-restaurant"
            },
            {
              "kind": "resultType",
              "valueType": {
                "kind": "primitive",
                "name": "string"
              }
            }
          ],
          "tags": [
            "mutation",
            "transactional"
          ]
        },
        {
          "id": "case:backend:mutation:mutation-restaurant-set-active",
          "name": "SetRestaurantActive applies its writes",
          "layer": "backend",
          "kind": "mutation",
          "description": "Runs SetRestaurantActive and checks persistence, emitted events, and audit.",
          "priority": "critical",
          "sourceNodeIds": [
            "mutation.restaurant.set-active",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "invokeMutation",
              "mutationId": "mutation.restaurant.set-active",
              "inputs": [
                {
                  "name": "id",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "active",
                  "generator": {
                    "kind": "boolean"
                  },
                  "required": true
                }
              ],
              "satisfyingInputs": [
                {
                  "name": "id",
                  "seededKeyOf": "entity.restaurant"
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "allowed"
            },
            {
              "kind": "persisted",
              "fixtureId": "fixture.entity-restaurant"
            },
            {
              "kind": "eventEmitted",
              "eventId": "event.restaurant.active-changed",
              "count": "once"
            }
          ],
          "tags": [
            "mutation",
            "transactional"
          ]
        },
        {
          "id": "case:backend:outbox:outbox-local-events",
          "name": "LocalEvents delivers every enqueued event exactly once",
          "layer": "backend",
          "kind": "outbox",
          "description": "Enqueues events through LocalEvents and checks at-least-once delivery with deduplication.",
          "priority": "high",
          "sourceNodeIds": [
            "outbox.local-events"
          ],
          "actorId": "actor.system",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "concurrently",
              "count": 2,
              "operation": "outbox.local-events"
            }
          ],
          "assertions": [
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "outbox",
            "delivery"
          ]
        },
        {
          "id": "case:backend:query:query-restaurant-list",
          "name": "ListRestaurants returns page result",
          "layer": "backend",
          "kind": "query",
          "description": "Executes ListRestaurants against seeded data and checks shape and cardinality.",
          "priority": "high",
          "sourceNodeIds": [
            "query.restaurant.list",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 3
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "invokeQuery",
              "queryId": "query.restaurant.list",
              "arguments": [
                {
                  "name": "limit",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                },
                {
                  "name": "offset",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                }
              ],
              "satisfyingInputs": [
                {
                  "name": "limit",
                  "value": 50
                },
                {
                  "name": "offset",
                  "value": 0
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "allowed"
            },
            {
              "kind": "cardinality",
              "cardinality": "page"
            },
            {
              "kind": "resultType",
              "valueType": {
                "kind": "named",
                "typeId": "type.restaurant-summary"
              }
            }
          ],
          "tags": [
            "query",
            "page"
          ]
        },
        {
          "id": "case:backend:subscription:subscription-restaurant-updates",
          "name": "RestaurantUpdates refreshes on its events",
          "layer": "backend",
          "kind": "subscription",
          "description": "Emits the subscribed events and checks the server state refreshes.",
          "priority": "normal",
          "sourceNodeIds": [
            "subscription.restaurant.updates",
            "event.restaurant.active-changed",
            "server-state.restaurants"
          ],
          "actorId": "actor.system",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "emitEvent",
              "eventId": "event.restaurant.active-changed",
              "fields": [
                {
                  "name": "id",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "active",
                  "generator": {
                    "kind": "boolean"
                  },
                  "required": true
                }
              ]
            }
          ],
          "assertions": [
            {
              "kind": "stateUpdated",
              "stateId": "server-state.restaurants",
              "field": "Restaurants"
            }
          ],
          "tags": [
            "subscription",
            "reactivity"
          ]
        }
      ]
    },
    {
      "id": "suite.frontend",
      "layer": "frontend",
      "name": "frontend suite",
      "description": "Rendering and interaction tests over views, components, navigation, state, and theming.",
      "harness": {
        "runner": "dom",
        "environment": "browser",
        "requires": [
          "renderer",
          "design-system"
        ]
      },
      "cases": [
        {
          "id": "case:frontend:collection-empty:view-restaurant-list:restaurant",
          "name": "RestaurantList renders the empty state for restaurant",
          "layer": "frontend",
          "kind": "collection-empty",
          "description": "Puts the bound collection into its empty state and checks the declared branch renders.",
          "priority": "normal",
          "sourceNodeIds": [
            "view.restaurant.list"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": [],
              "mode": "empty"
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list",
              "identity": "ui.restaurant-list",
              "state": "empty"
            }
          ],
          "tags": [
            "view",
            "collection",
            "empty"
          ]
        },
        {
          "id": "case:frontend:collection-error:view-restaurant-list:restaurant",
          "name": "RestaurantList renders the error state for restaurant",
          "layer": "frontend",
          "kind": "collection-error",
          "description": "Puts the bound collection into its error state and checks the declared branch renders.",
          "priority": "normal",
          "sourceNodeIds": [
            "view.restaurant.list"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": [],
              "mode": "error"
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list",
              "identity": "ui.restaurant-list",
              "state": "error"
            }
          ],
          "tags": [
            "view",
            "collection",
            "error"
          ]
        },
        {
          "id": "case:frontend:collection-loading:view-restaurant-list:restaurant",
          "name": "RestaurantList renders the loading state for restaurant",
          "layer": "frontend",
          "kind": "collection-loading",
          "description": "Puts the bound collection into its loading state and checks the declared branch renders.",
          "priority": "normal",
          "sourceNodeIds": [
            "view.restaurant.list"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": [],
              "mode": "loading"
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list",
              "identity": "ui.restaurant-list",
              "state": "loading"
            }
          ],
          "tags": [
            "view",
            "collection",
            "loading"
          ]
        },
        {
          "id": "case:frontend:conditional:view-restaurant-list:ui-restaurant-active-condition",
          "name": "RestaurantList renders both conditional branches",
          "layer": "frontend",
          "kind": "conditional",
          "description": "Toggles the condition and checks the alternate branch renders.",
          "priority": "normal",
          "sourceNodeIds": [
            "view.restaurant.list"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": [],
              "mode": "alternate"
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list",
              "identity": "ui.restaurant-active-condition",
              "state": "alternate"
            }
          ],
          "tags": [
            "view",
            "conditional"
          ]
        },
        {
          "id": "case:frontend:form-submit:view-restaurant-list:view-restaurant-list-form-create-restaurant-form",
          "name": "RestaurantList dispatches its form action",
          "layer": "frontend",
          "kind": "form-submit",
          "description": "Fills the form and checks the declared action dispatches.",
          "priority": "high",
          "sourceNodeIds": [
            "view.restaurant.list",
            "action.restaurant.create"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": []
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "fill",
              "identity": "ui.restaurant-create-form"
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "submit",
              "identity": "ui.restaurant-create-form"
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.create"
            }
          ],
          "tags": [
            "form",
            "action"
          ]
        },
        {
          "id": "case:frontend:form-validation:view-restaurant-list:view-restaurant-list-form-create-restaurant-form",
          "name": "RestaurantList blocks submit while required fields are empty",
          "layer": "frontend",
          "kind": "form-validation",
          "description": "Submits the form with missing required fields and checks validation.",
          "priority": "high",
          "sourceNodeIds": [
            "view.restaurant.list",
            "action.restaurant.create"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": []
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "submit",
              "identity": "ui.restaurant-create-form"
            }
          ],
          "assertions": [
            {
              "kind": "formValidates",
              "requiredFields": [
                "name",
                "capacity"
              ]
            }
          ],
          "tags": [
            "form",
            "validation",
            "negative"
          ]
        },
        {
          "id": "case:frontend:navigation:navigation-app",
          "name": "AppNavigation starts at restaurants",
          "layer": "frontend",
          "kind": "navigation",
          "description": "Boots the application and checks the start route and every declared route resolves.",
          "priority": "high",
          "sourceNodeIds": [
            "navigation.app",
            "view.restaurant.list",
            "view.bistro.story"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "navigate",
              "path": "/",
              "routeName": "restaurants",
              "viewId": "view.restaurant.list"
            },
            {
              "kind": "navigate",
              "path": "/story",
              "routeName": "story",
              "viewId": "view.bistro.story"
            }
          ],
          "assertions": [
            {
              "kind": "routeIs",
              "path": "/"
            },
            {
              "kind": "routeIs",
              "path": "/story"
            }
          ],
          "tags": [
            "navigation",
            "embedded"
          ]
        },
        {
          "id": "case:frontend:theme:design-system-local-bistro-native:dark",
          "name": "LocalBistroNativeDesign applies its dark mode",
          "layer": "frontend",
          "kind": "theme",
          "description": "Renders in dark and checks every declared token role resolves.",
          "priority": "normal",
          "sourceNodeIds": [
            "design-system.local-bistro.native",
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
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "design-system.local-bistro.native",
              "bindings": [],
              "mode": "dark"
            }
          ],
          "assertions": [
            {
              "kind": "themeApplied",
              "designSystemId": "design-system.local-bistro.native",
              "mode": "dark"
            }
          ],
          "tags": [
            "design-system",
            "dark"
          ]
        },
        {
          "id": "case:frontend:theme:design-system-local-bistro-native:light",
          "name": "LocalBistroNativeDesign applies its light mode",
          "layer": "frontend",
          "kind": "theme",
          "description": "Renders in light and checks every declared token role resolves.",
          "priority": "normal",
          "sourceNodeIds": [
            "design-system.local-bistro.native",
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
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "design-system.local-bistro.native",
              "bindings": [],
              "mode": "light"
            }
          ],
          "assertions": [
            {
              "kind": "themeApplied",
              "designSystemId": "design-system.local-bistro.native",
              "mode": "light"
            }
          ],
          "tags": [
            "design-system",
            "light"
          ]
        },
        {
          "id": "case:frontend:theme:design-system-local-bistro:dark",
          "name": "LocalBistroDesign applies its dark mode",
          "layer": "frontend",
          "kind": "theme",
          "description": "Renders in dark and checks every declared token role resolves.",
          "priority": "normal",
          "sourceNodeIds": [
            "design-system.local-bistro",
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
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "design-system.local-bistro",
              "bindings": [],
              "mode": "dark"
            }
          ],
          "assertions": [
            {
              "kind": "themeApplied",
              "designSystemId": "design-system.local-bistro",
              "mode": "dark"
            }
          ],
          "tags": [
            "design-system",
            "dark"
          ]
        },
        {
          "id": "case:frontend:theme:design-system-local-bistro:light",
          "name": "LocalBistroDesign applies its light mode",
          "layer": "frontend",
          "kind": "theme",
          "description": "Renders in light and checks every declared token role resolves.",
          "priority": "normal",
          "sourceNodeIds": [
            "design-system.local-bistro",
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
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "render",
              "targetId": "design-system.local-bistro",
              "bindings": [],
              "mode": "light"
            }
          ],
          "assertions": [
            {
              "kind": "themeApplied",
              "designSystemId": "design-system.local-bistro",
              "mode": "light"
            }
          ],
          "tags": [
            "design-system",
            "light"
          ]
        },
        {
          "id": "case:frontend:view:view-bistro-story",
          "name": "BistroStory renders its tree",
          "layer": "frontend",
          "kind": "view",
          "description": "Renders BistroStory with bound data and checks the declared structure appears.",
          "priority": "high",
          "sourceNodeIds": [
            "view.bistro.story",
            "server-state.restaurants"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "render",
              "targetId": "view.bistro.story",
              "bindings": []
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.bistro.story",
              "state": "default"
            }
          ],
          "tags": [
            "view",
            "render"
          ]
        },
        {
          "id": "case:frontend:view:view-restaurant-list",
          "name": "RestaurantList renders its tree",
          "layer": "frontend",
          "kind": "view",
          "description": "Renders RestaurantList with bound data and checks the declared structure appears.",
          "priority": "high",
          "sourceNodeIds": [
            "view.restaurant.list",
            "server-state.restaurants"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "render",
              "targetId": "view.restaurant.list",
              "bindings": []
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list",
              "state": "default"
            }
          ],
          "tags": [
            "view",
            "render"
          ]
        }
      ]
    },
    {
      "id": "suite.e2e",
      "layer": "e2e",
      "name": "e2e suite",
      "description": "Whole-application journeys that drive the real UI against a real database.",
      "harness": {
        "runner": "browser",
        "environment": "application",
        "requires": [
          "database",
          "renderer",
          "http"
        ]
      },
      "cases": [
        {
          "id": "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
          "name": "CreateRestaurant via RestaurantList (submit)",
          "layer": "e2e",
          "kind": "journey",
          "description": "Opens RestaurantList and observes CreateRestaurant dispatch from its rendered control.",
          "priority": "critical",
          "sourceNodeIds": [
            "action.restaurant.create",
            "view.restaurant.list",
            "navigation.app",
            "mutation.restaurant.add",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "navigate",
              "path": "/",
              "routeName": "restaurants",
              "viewId": "view.restaurant.list"
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "submit",
              "identity": "ui.restaurant-create-form",
              "formId": "view.restaurant.list.form.create-restaurant-form",
              "actionId": "action.restaurant.create",
              "fields": [
                {
                  "name": "name",
                  "generator": {
                    "kind": "string"
                  },
                  "required": true
                },
                {
                  "name": "capacity",
                  "generator": {
                    "kind": "integer"
                  },
                  "required": true
                }
              ]
            },
            {
              "kind": "readRecord",
              "entityId": "entity.restaurant",
              "key": {
                "stepIndex": 2
              },
              "fields": [
                "active"
              ]
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.create",
              "stepIndex": 2
            },
            {
              "kind": "recordFieldEquals",
              "stepIndex": 3,
              "field": "active",
              "value": true
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "journey",
            "ui-dispatch"
          ]
        },
        {
          "id": "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
          "name": "ToggleRestaurantActive via RestaurantList (Activate)",
          "layer": "e2e",
          "kind": "journey",
          "description": "Opens RestaurantList and observes ToggleRestaurantActive dispatch from its rendered control.",
          "priority": "critical",
          "sourceNodeIds": [
            "action.restaurant.toggle-active",
            "view.restaurant.list",
            "navigation.app",
            "mutation.restaurant.set-active",
            "event.restaurant.active-changed",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "navigate",
              "path": "/",
              "routeName": "restaurants",
              "viewId": "view.restaurant.list"
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "click",
              "identity": "ui.restaurant-activate",
              "label": "Activate",
              "actionId": "action.restaurant.toggle-active"
            },
            {
              "kind": "readRecord",
              "entityId": "entity.restaurant",
              "key": {
                "stepIndex": 3,
                "inputName": "id"
              },
              "fields": [
                "active"
              ]
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.toggle-active",
              "stepIndex": 3
            },
            {
              "kind": "recordFieldEquals",
              "stepIndex": 4,
              "field": "active",
              "value": true
            },
            {
              "kind": "eventEmitted",
              "eventId": "event.restaurant.active-changed",
              "count": "once",
              "stepIndex": 3
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "journey",
            "ui-dispatch"
          ]
        },
        {
          "id": "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate",
          "name": "ToggleRestaurantActive via RestaurantList (Deactivate)",
          "layer": "e2e",
          "kind": "journey",
          "description": "Opens RestaurantList and observes ToggleRestaurantActive dispatch from its rendered control.",
          "priority": "critical",
          "sourceNodeIds": [
            "action.restaurant.toggle-active",
            "view.restaurant.list",
            "navigation.app",
            "mutation.restaurant.set-active",
            "event.restaurant.active-changed",
            "entity.restaurant"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 1
            },
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "navigate",
              "path": "/",
              "routeName": "restaurants",
              "viewId": "view.restaurant.list"
            },
            {
              "kind": "interact",
              "targetId": "view.restaurant.list",
              "interaction": "click",
              "identity": "ui.restaurant-deactivate",
              "label": "Deactivate",
              "actionId": "action.restaurant.toggle-active"
            },
            {
              "kind": "readRecord",
              "entityId": "entity.restaurant",
              "key": {
                "stepIndex": 3,
                "inputName": "id"
              },
              "fields": [
                "active"
              ]
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.toggle-active",
              "stepIndex": 3
            },
            {
              "kind": "recordFieldEquals",
              "stepIndex": 4,
              "field": "active",
              "value": false
            },
            {
              "kind": "eventEmitted",
              "eventId": "event.restaurant.active-changed",
              "count": "once",
              "stepIndex": 3
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "journey",
            "ui-dispatch"
          ]
        },
        {
          "id": "case:e2e:route-walk:navigation-app",
          "name": "Every route of AppNavigation loads",
          "layer": "e2e",
          "kind": "route-walk",
          "description": "Walks every declared route in order against a seeded application and checks each one renders without error.",
          "priority": "high",
          "sourceNodeIds": [
            "navigation.app",
            "view.restaurant.list",
            "view.bistro.story"
          ],
          "actorId": "actor.system",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 2
            },
            {
              "kind": "navigate",
              "path": "/",
              "routeName": "restaurants",
              "viewId": "view.restaurant.list"
            },
            {
              "kind": "navigate",
              "path": "/story",
              "routeName": "story",
              "viewId": "view.bistro.story"
            }
          ],
          "assertions": [
            {
              "kind": "rendered",
              "targetId": "view.restaurant.list"
            },
            {
              "kind": "rendered",
              "targetId": "view.bistro.story"
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "smoke",
            "navigation"
          ]
        },
        {
          "id": "case:e2e:transport-action:action-restaurant-create",
          "name": "CreateRestaurant through the transport",
          "layer": "e2e",
          "kind": "transport-action",
          "description": "Invokes the CreateRestaurant entrypoint through the application transport.",
          "priority": "normal",
          "sourceNodeIds": [
            "action.restaurant.create",
            "mutation.restaurant.add"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "dispatchAction",
              "actionId": "action.restaurant.create"
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.create"
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "transport"
          ]
        },
        {
          "id": "case:e2e:transport-action:action-restaurant-toggle-active",
          "name": "ToggleRestaurantActive through the transport",
          "layer": "e2e",
          "kind": "transport-action",
          "description": "Invokes the ToggleRestaurantActive entrypoint through the application transport.",
          "priority": "normal",
          "sourceNodeIds": [
            "action.restaurant.toggle-active",
            "mutation.restaurant.set-active"
          ],
          "actorId": "actor.anonymous",
          "fixtureIds": [],
          "steps": [
            {
              "kind": "authenticate",
              "actorId": "actor.anonymous"
            },
            {
              "kind": "dispatchAction",
              "actionId": "action.restaurant.toggle-active"
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.toggle-active"
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "transport"
          ]
        }
      ]
    },
    {
      "id": "suite.agent",
      "layer": "agent",
      "name": "agent suite",
      "description": "Agent-driven tests that let a model exercise the application and its declared agents.",
      "harness": {
        "runner": "agent",
        "environment": "application",
        "requires": [
          "database",
          "renderer",
          "http",
          "model"
        ]
      },
      "cases": [
        {
          "id": "case:agent:exploration:navigation-app:action-restaurant-create",
          "name": "A driving agent can accomplish CreateRestaurant unaided",
          "layer": "agent",
          "kind": "exploration",
          "description": "Gives a browsing agent only the goal and checks it can reach and complete CreateRestaurant.",
          "priority": "normal",
          "sourceNodeIds": [
            "navigation.app",
            "action.restaurant.create"
          ],
          "actorId": "actor.system",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 2
            },
            {
              "kind": "drive",
              "goal": "Accomplish CreateRestaurant",
              "startPath": "/"
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.create"
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "agent",
            "exploration",
            "usability"
          ]
        },
        {
          "id": "case:agent:exploration:navigation-app:action-restaurant-toggle-active",
          "name": "A driving agent can accomplish ToggleRestaurantActive unaided",
          "layer": "agent",
          "kind": "exploration",
          "description": "Gives a browsing agent only the goal and checks it can reach and complete ToggleRestaurantActive.",
          "priority": "normal",
          "sourceNodeIds": [
            "navigation.app",
            "action.restaurant.toggle-active"
          ],
          "actorId": "actor.system",
          "fixtureIds": [
            "fixture.entity-restaurant"
          ],
          "steps": [
            {
              "kind": "seed",
              "fixtureId": "fixture.entity-restaurant",
              "count": 2
            },
            {
              "kind": "drive",
              "goal": "Accomplish ToggleRestaurantActive",
              "startPath": "/"
            }
          ],
          "assertions": [
            {
              "kind": "actionDispatched",
              "actionId": "action.restaurant.toggle-active"
            },
            {
              "kind": "noErrors"
            }
          ],
          "tags": [
            "agent",
            "exploration",
            "usability"
          ]
        }
      ]
    },
    {
      "id": "suite.eval",
      "layer": "eval",
      "name": "eval suite",
      "description": "Scored evaluations for agent quality, safety, performance budgets, telemetry, and data governance.",
      "harness": {
        "runner": "eval",
        "environment": "application",
        "requires": [
          "model",
          "telemetry"
        ]
      },
      "cases": []
    }
  ],
  "coverage": [
    {
      "sourceNodeId": "action.restaurant.create",
      "kind": "action",
      "caseIds": [
        "case:agent:exploration:navigation-app:action-restaurant-create",
        "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
        "case:e2e:transport-action:action-restaurant-create",
        "case:frontend:form-submit:view-restaurant-list:view-restaurant-list-form-create-restaurant-form",
        "case:frontend:form-validation:view-restaurant-list:view-restaurant-list-form-create-restaurant-form"
      ]
    },
    {
      "sourceNodeId": "action.restaurant.toggle-active",
      "kind": "action",
      "caseIds": [
        "case:agent:exploration:navigation-app:action-restaurant-toggle-active",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate",
        "case:e2e:transport-action:action-restaurant-toggle-active"
      ]
    },
    {
      "sourceNodeId": "design-system.local-bistro",
      "kind": "designSystem",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-system.local-bistro.native",
      "kind": "designSystem",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light"
      ]
    },
    {
      "sourceNodeId": "design-token.accent-background",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.border-default",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.collection-spacing",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.component-background",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.component-foreground",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.component-radius",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.content-foreground",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.content-muted",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.content-typography",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.control-background",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.control-foreground",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.control-radius",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.control-spacing",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.desktop-breakpoint",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.focus-ring",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.layout-spacing",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.link-foreground",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.phone-breakpoint",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.surface-canvas",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.surface-card",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.surface-subtle",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "design-token.tablet-breakpoint",
      "kind": "designToken",
      "caseIds": [
        "case:frontend:theme:design-system-local-bistro-native:dark",
        "case:frontend:theme:design-system-local-bistro-native:light",
        "case:frontend:theme:design-system-local-bistro:dark",
        "case:frontend:theme:design-system-local-bistro:light"
      ]
    },
    {
      "sourceNodeId": "entity.restaurant",
      "kind": "entity",
      "caseIds": [
        "case:backend:invariant:invariant-restaurant-capacity-positive",
        "case:backend:mutation:mutation-restaurant-add",
        "case:backend:mutation:mutation-restaurant-set-active",
        "case:backend:query:query-restaurant-list",
        "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate"
      ]
    },
    {
      "sourceNodeId": "event.restaurant.active-changed",
      "kind": "event",
      "caseIds": [
        "case:backend:subscription:subscription-restaurant-updates",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate"
      ]
    },
    {
      "sourceNodeId": "invariant.restaurant.capacity-positive",
      "kind": "invariant",
      "caseIds": [
        "case:backend:invariant:invariant-restaurant-capacity-positive"
      ]
    },
    {
      "sourceNodeId": "mutation.restaurant.add",
      "kind": "mutation",
      "caseIds": [
        "case:backend:mutation-guard:mutation-restaurant-add:0",
        "case:backend:mutation-guard:mutation-restaurant-add:1",
        "case:backend:mutation:mutation-restaurant-add",
        "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
        "case:e2e:transport-action:action-restaurant-create"
      ]
    },
    {
      "sourceNodeId": "mutation.restaurant.set-active",
      "kind": "mutation",
      "caseIds": [
        "case:backend:mutation:mutation-restaurant-set-active",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate",
        "case:e2e:transport-action:action-restaurant-toggle-active"
      ]
    },
    {
      "sourceNodeId": "navigation.app",
      "kind": "navigation",
      "caseIds": [
        "case:agent:exploration:navigation-app:action-restaurant-create",
        "case:agent:exploration:navigation-app:action-restaurant-toggle-active",
        "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate",
        "case:e2e:route-walk:navigation-app",
        "case:frontend:navigation:navigation-app"
      ]
    },
    {
      "sourceNodeId": "outbox.local-events",
      "kind": "outbox",
      "caseIds": [
        "case:backend:outbox:outbox-local-events"
      ]
    },
    {
      "sourceNodeId": "query.restaurant.list",
      "kind": "query",
      "caseIds": [
        "case:backend:query:query-restaurant-list"
      ]
    },
    {
      "sourceNodeId": "server-state.restaurants",
      "kind": "serverState",
      "caseIds": [
        "case:backend:subscription:subscription-restaurant-updates",
        "case:frontend:view:view-bistro-story",
        "case:frontend:view:view-restaurant-list"
      ]
    },
    {
      "sourceNodeId": "subscription.restaurant.updates",
      "kind": "subscription",
      "caseIds": [
        "case:backend:subscription:subscription-restaurant-updates"
      ]
    },
    {
      "sourceNodeId": "view.bistro.story",
      "kind": "view",
      "caseIds": [
        "case:e2e:route-walk:navigation-app",
        "case:frontend:navigation:navigation-app",
        "case:frontend:view:view-bistro-story"
      ]
    },
    {
      "sourceNodeId": "view.restaurant.list",
      "kind": "view",
      "caseIds": [
        "case:e2e:journey:action-restaurant-create:navigation-app:restaurants:ui-restaurant-create-form",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-activate",
        "case:e2e:journey:action-restaurant-toggle-active:navigation-app:restaurants:ui-restaurant-deactivate",
        "case:e2e:route-walk:navigation-app",
        "case:frontend:collection-empty:view-restaurant-list:restaurant",
        "case:frontend:collection-error:view-restaurant-list:restaurant",
        "case:frontend:collection-loading:view-restaurant-list:restaurant",
        "case:frontend:conditional:view-restaurant-list:ui-restaurant-active-condition",
        "case:frontend:form-submit:view-restaurant-list:view-restaurant-list-form-create-restaurant-form",
        "case:frontend:form-validation:view-restaurant-list:view-restaurant-list-form-create-restaurant-form",
        "case:frontend:navigation:navigation-app",
        "case:frontend:view:view-restaurant-list"
      ]
    }
  ],
  "uncovered": [],
  "diagnostics": []
} as unknown as TestPlanIr;
