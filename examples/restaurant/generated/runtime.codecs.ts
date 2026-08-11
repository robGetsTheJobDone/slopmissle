// Generated runtime JSON codecs. Do not edit.
import type { RuntimeCodecDocument } from "@slopmissle/runtime";

export const runtimeCodecDocument = {
  "schemaVersion": 1,
  "target": "Production",
  "definitions": {
    "Principal": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "roles": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "memberships": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "role": {
                "type": "string"
              },
              "resourceId": {
                "type": "string"
              }
            },
            "required": [
              "role",
              "resourceId"
            ],
            "additionalProperties": false
          }
        }
      },
      "required": [
        "id",
        "roles"
      ],
      "additionalProperties": true
    },
    "RestaurantName": {
      "type": "string"
    },
    "RestaurantSummary": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "name": {
          "$ref": "#/$defs/RestaurantName"
        },
        "capacity": {
          "type": "integer"
        },
        "active": {
          "type": "boolean"
        },
        "groupName": {
          "type": "string"
        },
        "groupCount": {
          "type": "integer"
        }
      },
      "required": [
        "id",
        "name",
        "capacity",
        "active",
        "groupName",
        "groupCount"
      ],
      "additionalProperties": false
    },
    "RestaurantMetadata": {
      "type": "object",
      "properties": {
        "tags": {
          "type": "array",
          "items": {
            "type": "string"
          }
        },
        "note": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "group": {
          "$ref": "#/$defs/RestaurantGroup"
        },
        "status": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "integer"
            }
          ]
        }
      },
      "required": [
        "tags",
        "note",
        "group",
        "status"
      ],
      "additionalProperties": false
    },
    "RestaurantGroup": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "createdAt": {
          "type": "string",
          "format": "date-time"
        },
        "updatedAt": {
          "type": "string",
          "format": "date-time"
        },
        "name": {
          "type": "string"
        },
        "restaurants": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/Restaurant"
          }
        }
      },
      "required": [
        "id",
        "createdAt",
        "updatedAt",
        "name"
      ],
      "additionalProperties": false
    },
    "Restaurant": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "createdAt": {
          "type": "string",
          "format": "date-time"
        },
        "updatedAt": {
          "type": "string",
          "format": "date-time"
        },
        "name": {
          "$ref": "#/$defs/RestaurantName"
        },
        "capacity": {
          "type": "integer"
        },
        "active": {
          "type": "boolean"
        },
        "metadata": {
          "anyOf": [
            {
              "$ref": "#/$defs/RestaurantMetadata"
            },
            {
              "type": "null"
            }
          ]
        },
        "group": {
          "$ref": "#/$defs/RestaurantGroup"
        }
      },
      "required": [
        "id",
        "createdAt",
        "updatedAt",
        "name",
        "capacity",
        "active",
        "group"
      ],
      "additionalProperties": false
    },
    "RestaurantActiveChangedEvent": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id",
        "active"
      ],
      "additionalProperties": false
    },
    "SearchRestaurantsParameters": {
      "type": "object",
      "properties": {
        "search": {
          "anyOf": [
            {
              "type": "string"
            },
            {
              "type": "null"
            }
          ]
        },
        "limit": {
          "type": "integer"
        },
        "offset": {
          "type": "integer"
        }
      },
      "required": [],
      "additionalProperties": false
    },
    "SearchRestaurantsResult": {
      "type": "object",
      "properties": {
        "items": {
          "type": "array",
          "items": {
            "$ref": "#/$defs/RestaurantSummary"
          }
        },
        "pageInfo": {
          "type": "object",
          "properties": {
            "limit": {
              "type": "integer"
            },
            "offset": {
              "type": "integer"
            },
            "hasMore": {
              "type": "boolean"
            }
          },
          "required": [
            "limit",
            "offset",
            "hasMore"
          ],
          "additionalProperties": false
        }
      },
      "required": [
        "items",
        "pageInfo"
      ],
      "additionalProperties": false
    },
    "SetRestaurantActiveInput": {
      "type": "object",
      "properties": {
        "id": {
          "type": "string"
        },
        "active": {
          "type": "boolean"
        }
      },
      "required": [
        "id",
        "active"
      ],
      "additionalProperties": false
    }
  },
  "entrypoints": [
    {
      "kind": "query",
      "name": "SearchRestaurants",
      "authenticated": true,
      "input": {
        "$ref": "#/$defs/SearchRestaurantsParameters"
      },
      "principal": {
        "$ref": "#/$defs/Principal"
      },
      "result": {
        "$ref": "#/$defs/SearchRestaurantsResult"
      }
    },
    {
      "kind": "job",
      "name": "AuditRestaurantStatus",
      "authenticated": false,
      "input": {
        "$ref": "#/$defs/RestaurantActiveChangedEvent"
      }
    },
    {
      "kind": "job",
      "name": "NotifyRestaurantSubscribers",
      "authenticated": false,
      "input": {
        "$ref": "#/$defs/RestaurantActiveChangedEvent"
      }
    },
    {
      "kind": "action",
      "name": "ToggleRestaurantActive",
      "authenticated": true,
      "input": {
        "$ref": "#/$defs/SetRestaurantActiveInput"
      },
      "principal": {
        "$ref": "#/$defs/Principal"
      }
    }
  ]
} as const satisfies RuntimeCodecDocument;
