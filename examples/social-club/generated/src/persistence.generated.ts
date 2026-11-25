// Generated SQLite target. Do not edit.
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";
import { createGeneratedAuthentication } from "./authentication.generated.js";
const databasePlan = {
  "schemaVersion": 1,
  "applicationId": "app.commons",
  "persistenceId": "persistence.commons",
  "schemaFingerprint": "c4408b2555f15921",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.commons.event",
      "sourceEntityId": "entity.commons.event",
      "name": "ClubEvent",
      "table": "club_event",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "title",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "summary",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "startsAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "venue",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "ticketCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "budgetCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "published",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "title",
          "column": "title",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "summary",
          "column": "summary",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "startsAt",
          "column": "starts_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "venue",
          "column": "venue",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "ticketCents",
          "column": "ticket_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "budgetCents",
          "column": "budget_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "published",
          "column": "published",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.class",
      "sourceEntityId": "entity.commons.class",
      "name": "ClassOffering",
      "table": "class_offering",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "title",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "ageGroup",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "timeslot",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "priceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "memberPriceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "capacity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "published",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "title",
          "column": "title",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "ageGroup",
          "column": "age_group",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "timeslot",
          "column": "timeslot",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "priceCents",
          "column": "price_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "memberPriceCents",
          "column": "member_price_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "capacity",
          "column": "capacity",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "published",
          "column": "published",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.plan",
      "sourceEntityId": "entity.commons.plan",
      "name": "MembershipPlan",
      "table": "membership_plan",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "monthlyCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "perks",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "published",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "name",
          "column": "name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "monthlyCents",
          "column": "monthly_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "perks",
          "column": "perks",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "published",
          "column": "published",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.membership",
      "sourceEntityId": "entity.commons.membership",
      "name": "Membership",
      "table": "membership",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "planId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "renewsOn",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "email",
          "column": "email",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "planId",
          "column": "plan_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "renewsOn",
          "column": "renews_on",
          "codec": {
            "kind": "scalar",
            "type": "date"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.child",
      "sourceEntityId": "entity.commons.child",
      "name": "Child",
      "table": "child",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "guardianId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "birthDate",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "guardianId",
          "column": "guardian_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "name",
          "column": "name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "birthDate",
          "column": "birth_date",
          "codec": {
            "kind": "scalar",
            "type": "date"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.enrollment",
      "sourceEntityId": "entity.commons.enrollment",
      "name": "Enrollment",
      "table": "enrollment",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "classId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "childId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "guardianId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "enrolledAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "classId",
          "column": "class_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "childId",
          "column": "child_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "guardianId",
          "column": "guardian_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "enrolledAt",
          "column": "enrolled_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.product",
      "sourceEntityId": "entity.commons.product",
      "name": "Product",
      "table": "product",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "unit",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "priceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "onHand",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "reorderAt",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "name",
          "column": "name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "unit",
          "column": "unit",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "priceCents",
          "column": "price_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "onHand",
          "column": "on_hand",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "reorderAt",
          "column": "reorder_at",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.stock-movement",
      "sourceEntityId": "entity.commons.stock-movement",
      "name": "StockMovement",
      "table": "stock_movement",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "productId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "quantity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "reason",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "sourceId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "movedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "productId",
          "column": "product_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "quantity",
          "column": "quantity",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "reason",
          "column": "reason",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "sourceId",
          "column": "source_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "movedAt",
          "column": "moved_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.sale",
      "sourceEntityId": "entity.commons.sale",
      "name": "Sale",
      "table": "sale",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "productId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "quantity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "soldBy",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "soldAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "productId",
          "column": "product_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "quantity",
          "column": "quantity",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "totalCents",
          "column": "total_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "soldBy",
          "column": "sold_by",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "soldAt",
          "column": "sold_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.vendor",
      "sourceEntityId": "entity.commons.vendor",
      "name": "Vendor",
      "table": "vendor",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "contact",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "trade",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "name",
          "column": "name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "contact",
          "column": "contact",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "trade",
          "column": "trade",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.receipt",
      "sourceEntityId": "entity.commons.receipt",
      "name": "Receipt",
      "table": "receipt",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "vendorId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "imageId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventId",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "uploadedBy",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "uploadedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "vendorId",
          "column": "vendor_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "imageId",
          "column": "image_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "eventId",
          "column": "event_id",
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "string"
            }
          },
          "required": false
        },
        {
          "name": "totalCents",
          "column": "total_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "uploadedBy",
          "column": "uploaded_by",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "uploadedAt",
          "column": "uploaded_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.receipt-line",
      "sourceEntityId": "entity.commons.receipt-line",
      "name": "ReceiptLine",
      "table": "receipt_line",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "receiptId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "description",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "productId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "quantity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "receiptId",
          "column": "receipt_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "description",
          "column": "description",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "productId",
          "column": "product_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "quantity",
          "column": "quantity",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "totalCents",
          "column": "total_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.receipt-question",
      "sourceEntityId": "entity.commons.receipt-question",
      "name": "ReceiptQuestion",
      "table": "receipt_question",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "receiptId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "lineId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "question",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "answer",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "askedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "receiptId",
          "column": "receipt_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "lineId",
          "column": "line_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "question",
          "column": "question",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "answer",
          "column": "answer",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "askedAt",
          "column": "asked_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.event-cost",
      "sourceEntityId": "entity.commons.event-cost",
      "name": "EventCost",
      "table": "event_cost",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "vendorId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "description",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "amountCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "receiptId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "spentAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "eventId",
          "column": "event_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "vendorId",
          "column": "vendor_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "description",
          "column": "description",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "amountCents",
          "column": "amount_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "receiptId",
          "column": "receipt_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "spentAt",
          "column": "spent_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.commons.shift",
      "sourceEntityId": "entity.commons.shift",
      "name": "Shift",
      "table": "shift",
      "codec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "employeeId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "startedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "endedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "open",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          },
          {
            "name": "minutes",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "employeeId",
          "column": "employee_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "startedAt",
          "column": "started_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "endedAt",
          "column": "ended_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "open",
          "column": "open",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        },
        {
          "name": "minutes",
          "column": "minutes",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        }
      ]
    }
  ],
  "queries": [
    {
      "id": "database-query:query.commons.upcoming-events",
      "sourceQueryId": "query.commons.upcoming-events",
      "name": "UpcomingEvents",
      "sql": "select \"happening\".\"id\" as \"id\", \"happening\".\"title\" as \"title\", \"happening\".\"summary\" as \"summary\", \"happening\".\"starts_at\" as \"starts_at\", \"happening\".\"venue\" as \"venue\", \"happening\".\"ticket_cents\" as \"ticket_cents\"\nfrom \"club_event\" as \"happening\"\nwhere ((\"happening\".\"published\" = 1) and (\"happening\".\"starts_at\" >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))\norder by \"happening\".\"starts_at\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 20
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "title",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "summary",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "startsAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "venue",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "ticketCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.event"
      ],
      "statementName": "slopmissle_sqlite_query_commons_upcoming_events",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.class-catalog",
      "sourceQueryId": "query.commons.class-catalog",
      "name": "ClassCatalog",
      "sql": "select \"offering\".\"id\" as \"id\", \"offering\".\"title\" as \"title\", \"offering\".\"age_group\" as \"age_group\", \"offering\".\"timeslot\" as \"timeslot\", \"offering\".\"price_cents\" as \"price_cents\", \"offering\".\"member_price_cents\" as \"member_price_cents\", \"offering\".\"capacity\" as \"capacity\"\nfrom \"class_offering\" as \"offering\"\nwhere (\"offering\".\"published\" = 1)\norder by \"offering\".\"title\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "title",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "ageGroup",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "timeslot",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "priceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "memberPriceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "capacity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.class"
      ],
      "statementName": "slopmissle_sqlite_query_commons_class_catalog",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.plans",
      "sourceQueryId": "query.commons.plans",
      "name": "Plans",
      "sql": "select \"plan\".\"id\" as \"id\", \"plan\".\"name\" as \"name\", \"plan\".\"monthly_cents\" as \"monthly_cents\", \"plan\".\"perks\" as \"perks\"\nfrom \"membership_plan\" as \"plan\"\nwhere (\"plan\".\"published\" = 1)\norder by \"plan\".\"monthly_cents\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 10
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "monthlyCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "perks",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.plan"
      ],
      "statementName": "slopmissle_sqlite_query_commons_plans",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.my-membership",
      "sourceQueryId": "query.commons.my-membership",
      "name": "MyMembership",
      "sql": "select \"membership\".\"id\" as \"id\", \"membership\".\"plan_id\" as \"plan_id\", \"membership\".\"status\" as \"status\", \"membership\".\"renews_on\" as \"renews_on\"\nfrom \"membership\" as \"membership\"\norder by \"membership\".\"renews_on\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 5
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "planId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "renewsOn",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.membership"
      ],
      "statementName": "slopmissle_sqlite_query_commons_my_membership",
      "authorization": {
        "id": "visibility.see-own-membership",
        "permissionId": "permission.commons.own-membership",
        "permissionName": "OwnMembership",
        "sourceAlias": "membership",
        "predicate": {
          "kind": "all",
          "predicates": [
            {
              "kind": "any",
              "predicates": [
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "==",
                    "left": {
                      "kind": "path",
                      "root": "resource",
                      "segments": [
                        "email"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "resource"
                      }
                    },
                    "right": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "email"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    }
                  }
                },
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "contains",
                    "left": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "roles"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    },
                    "right": {
                      "kind": "literal",
                      "value": "Manager"
                    }
                  }
                }
              ]
            },
            {
              "kind": "not",
              "predicate": {
                "kind": "any",
                "predicates": []
              }
            }
          ]
        },
        "relationships": []
      },
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.my-children",
      "sourceQueryId": "query.commons.my-children",
      "name": "MyChildren",
      "sql": "select \"child\".\"id\" as \"id\", \"child\".\"name\" as \"name\", \"child\".\"birth_date\" as \"birth_date\"\nfrom \"child\" as \"child\"\norder by \"child\".\"name\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 20
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "birthDate",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.child"
      ],
      "statementName": "slopmissle_sqlite_query_commons_my_children",
      "authorization": {
        "id": "visibility.see-own-children",
        "permissionId": "permission.commons.own-child",
        "permissionName": "OwnChild",
        "sourceAlias": "child",
        "predicate": {
          "kind": "all",
          "predicates": [
            {
              "kind": "any",
              "predicates": [
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "==",
                    "left": {
                      "kind": "path",
                      "root": "resource",
                      "segments": [
                        "guardianId"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "resource"
                      }
                    },
                    "right": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "id"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    }
                  }
                },
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "contains",
                    "left": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "roles"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    },
                    "right": {
                      "kind": "literal",
                      "value": "Manager"
                    }
                  }
                }
              ]
            },
            {
              "kind": "not",
              "predicate": {
                "kind": "any",
                "predicates": []
              }
            }
          ]
        },
        "relationships": []
      },
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.my-enrollments",
      "sourceQueryId": "query.commons.my-enrollments",
      "name": "MyEnrollments",
      "sql": "select \"enrollment\".\"id\" as \"id\", \"enrollment\".\"class_id\" as \"class_id\", \"enrollment\".\"child_id\" as \"child_id\", \"enrollment\".\"status\" as \"status\", \"enrollment\".\"enrolled_at\" as \"enrolled_at\"\nfrom \"enrollment\" as \"enrollment\"\nwhere (\"enrollment\".\"status\" <> 'cancelled')\norder by \"enrollment\".\"enrolled_at\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "classId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "childId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "enrolledAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.enrollment"
      ],
      "statementName": "slopmissle_sqlite_query_commons_my_enrollments",
      "authorization": {
        "id": "visibility.see-own-enrollments",
        "permissionId": "permission.commons.own-enrollment",
        "permissionName": "OwnEnrollment",
        "sourceAlias": "enrollment",
        "predicate": {
          "kind": "all",
          "predicates": [
            {
              "kind": "any",
              "predicates": [
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "==",
                    "left": {
                      "kind": "path",
                      "root": "resource",
                      "segments": [
                        "guardianId"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "resource"
                      }
                    },
                    "right": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "id"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    }
                  }
                },
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "contains",
                    "left": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "roles"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    },
                    "right": {
                      "kind": "literal",
                      "value": "Manager"
                    }
                  }
                }
              ]
            },
            {
              "kind": "not",
              "predicate": {
                "kind": "any",
                "predicates": []
              }
            }
          ]
        },
        "relationships": []
      },
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.seats-taken",
      "sourceQueryId": "query.commons.seats-taken",
      "name": "SeatsTaken",
      "sql": "select coalesce(count(\"enrollment\".\"id\"), 0) as \"taken\"\nfrom \"enrollment\" as \"enrollment\"\nwhere ((\"enrollment\".\"class_id\" = ?1) and (\"enrollment\".\"status\" = 'enrolled'))\nlimit 1;",
      "parameters": [
        {
          "name": "classId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "taken",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.enrollment"
      ],
      "statementName": "slopmissle_sqlite_query_commons_seats_taken"
    },
    {
      "id": "database-query:query.commons.class-capacity",
      "sourceQueryId": "query.commons.class-capacity",
      "name": "ClassCapacity",
      "sql": "select \"offering\".\"capacity\" as \"capacity\"\nfrom \"class_offering\" as \"offering\"\nwhere (\"offering\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "classId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "capacity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.class"
      ],
      "statementName": "slopmissle_sqlite_query_commons_class_capacity"
    },
    {
      "id": "database-query:query.commons.stock",
      "sourceQueryId": "query.commons.stock",
      "name": "Stock",
      "sql": "select \"product\".\"id\" as \"id\", \"product\".\"name\" as \"name\", \"product\".\"unit\" as \"unit\", \"product\".\"price_cents\" as \"price_cents\", \"product\".\"on_hand\" as \"on_hand\", \"product\".\"reorder_at\" as \"reorder_at\"\nfrom \"product\" as \"product\"\norder by \"product\".\"name\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 100
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "unit",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "priceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "onHand",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "reorderAt",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.product"
      ],
      "statementName": "slopmissle_sqlite_query_commons_stock",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.product-on-hand",
      "sourceQueryId": "query.commons.product-on-hand",
      "name": "ProductOnHand",
      "sql": "select \"product\".\"on_hand\" as \"on_hand\", \"product\".\"price_cents\" as \"price_cents\"\nfrom \"product\" as \"product\"\nwhere (\"product\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "productId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "onHand",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "priceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.product"
      ],
      "statementName": "slopmissle_sqlite_query_commons_product_on_hand"
    },
    {
      "id": "database-query:query.commons.sales-today",
      "sourceQueryId": "query.commons.sales-today",
      "name": "SalesToday",
      "sql": "select \"sale\".\"id\" as \"id\", \"sale\".\"product_id\" as \"product_id\", \"sale\".\"quantity\" as \"quantity\", \"sale\".\"total_cents\" as \"total_cents\", \"sale\".\"sold_at\" as \"sold_at\"\nfrom \"sale\" as \"sale\"\nwhere (\"sale\".\"sold_at\" >= strftime('%Y-%m-%dT00:00:00.000Z', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))\norder by \"sale\".\"sold_at\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 100
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "productId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "quantity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "soldAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.sale"
      ],
      "statementName": "slopmissle_sqlite_query_commons_sales_today",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.open-receipts",
      "sourceQueryId": "query.commons.open-receipts",
      "name": "OpenReceipts",
      "sql": "select \"receipt\".\"id\" as \"id\", \"receipt\".\"vendor_id\" as \"vendor_id\", \"receipt\".\"total_cents\" as \"total_cents\", \"receipt\".\"status\" as \"status\", \"receipt\".\"uploaded_at\" as \"uploaded_at\"\nfrom \"receipt\" as \"receipt\"\nwhere (\"receipt\".\"status\" <> 'done')\norder by \"receipt\".\"uploaded_at\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "vendorId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "uploadedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.receipt"
      ],
      "statementName": "slopmissle_sqlite_query_commons_open_receipts",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.open-questions",
      "sourceQueryId": "query.commons.open-questions",
      "name": "OpenQuestions",
      "sql": "select \"question\".\"id\" as \"id\", \"question\".\"receipt_id\" as \"receipt_id\", \"question\".\"line_id\" as \"line_id\", \"question\".\"question\" as \"question\", \"question\".\"asked_at\" as \"asked_at\"\nfrom \"receipt_question\" as \"question\"\nwhere (\"question\".\"answer\" = '')\norder by \"question\".\"asked_at\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "receiptId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "lineId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "question",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "askedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.receipt-question"
      ],
      "statementName": "slopmissle_sqlite_query_commons_open_questions",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.receipt-lines",
      "sourceQueryId": "query.commons.receipt-lines",
      "name": "ReceiptLines",
      "sql": "select \"line\".\"id\" as \"id\", \"line\".\"description\" as \"description\", \"line\".\"product_id\" as \"product_id\", \"line\".\"quantity\" as \"quantity\", \"line\".\"total_cents\" as \"total_cents\", \"line\".\"status\" as \"status\"\nfrom \"receipt_line\" as \"line\"\nwhere (\"line\".\"receipt_id\" = ?1)\norder by \"line\".\"description\" asc\nlimit (?2 + 1)\noffset ?3;",
      "parameters": [
        {
          "name": "receiptId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "limit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 100
        },
        {
          "name": "offset",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "description",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "productId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "quantity",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "totalCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.receipt-line"
      ],
      "statementName": "slopmissle_sqlite_query_commons_receipt_lines",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.line-status",
      "sourceQueryId": "query.commons.line-status",
      "name": "LineStatus",
      "sql": "select \"line\".\"status\" as \"status\"\nfrom \"receipt_line\" as \"line\"\nwhere (\"line\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "lineId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.receipt-line"
      ],
      "statementName": "slopmissle_sqlite_query_commons_line_status"
    },
    {
      "id": "database-query:query.commons.question-receipt",
      "sourceQueryId": "query.commons.question-receipt",
      "name": "QuestionReceipt",
      "sql": "select \"question\".\"receipt_id\" as \"receipt_id\"\nfrom \"receipt_question\" as \"question\"\nwhere (\"question\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "questionId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "receiptId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.receipt-question"
      ],
      "statementName": "slopmissle_sqlite_query_commons_question_receipt"
    },
    {
      "id": "database-query:query.commons.vendors",
      "sourceQueryId": "query.commons.vendors",
      "name": "Vendors",
      "sql": "select \"vendor\".\"id\" as \"id\", \"vendor\".\"name\" as \"name\", \"vendor\".\"contact\" as \"contact\", \"vendor\".\"trade\" as \"trade\"\nfrom \"vendor\" as \"vendor\"\norder by \"vendor\".\"name\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 100
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "name",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "contact",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "trade",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.vendor"
      ],
      "statementName": "slopmissle_sqlite_query_commons_vendors",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.vendor-spend",
      "sourceQueryId": "query.commons.vendor-spend",
      "name": "VendorSpend",
      "sql": "select \"cost\".\"vendor_id\" as \"vendor_id\", coalesce(sum(\"cost\".\"amount_cents\"), 0) as \"spent_cents\"\nfrom \"event_cost\" as \"cost\"\ngroup by \"cost\".\"vendor_id\"\norder by coalesce(sum(\"cost\".\"amount_cents\"), 0) desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "vendorId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "spentCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.event-cost"
      ],
      "statementName": "slopmissle_sqlite_query_commons_vendor_spend",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.event-budgets",
      "sourceQueryId": "query.commons.event-budgets",
      "name": "EventBudgets",
      "sql": "select \"cost\".\"event_id\" as \"event_id\", coalesce(sum(\"cost\".\"amount_cents\"), 0) as \"spent_cents\"\nfrom \"event_cost\" as \"cost\"\ngroup by \"cost\".\"event_id\"\norder by \"cost\".\"event_id\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "eventId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "spentCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.event-cost"
      ],
      "statementName": "slopmissle_sqlite_query_commons_event_budgets",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.event-costs",
      "sourceQueryId": "query.commons.event-costs",
      "name": "EventCosts",
      "sql": "select \"cost\".\"id\" as \"id\", \"cost\".\"description\" as \"description\", \"cost\".\"amount_cents\" as \"amount_cents\", \"cost\".\"spent_at\" as \"spent_at\"\nfrom \"event_cost\" as \"cost\"\nwhere (\"cost\".\"event_id\" = ?1)\norder by \"cost\".\"spent_at\" desc\nlimit (?2 + 1)\noffset ?3;",
      "parameters": [
        {
          "name": "eventId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "limit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 100
        },
        {
          "name": "offset",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "description",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "amountCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "spentAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.event-cost"
      ],
      "statementName": "slopmissle_sqlite_query_commons_event_costs",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.my-shifts",
      "sourceQueryId": "query.commons.my-shifts",
      "name": "MyShifts",
      "sql": "select \"shift\".\"id\" as \"id\", \"shift\".\"started_at\" as \"started_at\", \"shift\".\"ended_at\" as \"ended_at\", \"shift\".\"open\" as \"open\", \"shift\".\"minutes\" as \"minutes\"\nfrom \"shift\" as \"shift\"\norder by \"shift\".\"started_at\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 60
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "startedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "endedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "open",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          },
          {
            "name": "minutes",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.shift"
      ],
      "statementName": "slopmissle_sqlite_query_commons_my_shifts",
      "authorization": {
        "id": "visibility.see-own-shifts",
        "permissionId": "permission.commons.own-shift",
        "permissionName": "OwnShift",
        "sourceAlias": "shift",
        "predicate": {
          "kind": "all",
          "predicates": [
            {
              "kind": "any",
              "predicates": [
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "==",
                    "left": {
                      "kind": "path",
                      "root": "resource",
                      "segments": [
                        "employeeId"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "resource"
                      }
                    },
                    "right": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "id"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    }
                  }
                },
                {
                  "kind": "expression",
                  "expression": {
                    "kind": "binary",
                    "operator": "contains",
                    "left": {
                      "kind": "path",
                      "root": "principal",
                      "segments": [
                        "roles"
                      ],
                      "target": {
                        "kind": "builtin",
                        "name": "principal"
                      }
                    },
                    "right": {
                      "kind": "literal",
                      "value": "Manager"
                    }
                  }
                }
              ]
            },
            {
              "kind": "not",
              "predicate": {
                "kind": "any",
                "predicates": []
              }
            }
          ]
        },
        "relationships": []
      },
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.hours-by-employee",
      "sourceQueryId": "query.commons.hours-by-employee",
      "name": "HoursByEmployee",
      "sql": "select \"shift\".\"employee_id\" as \"employee_id\", coalesce(sum(\"shift\".\"minutes\"), 0) as \"minutes\"\nfrom \"shift\" as \"shift\"\nwhere (\"shift\".\"started_at\" >= strftime('%Y-%m-%dT%H:%M:%fZ', strftime('%Y-%m-%dT00:00:00.000Z', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')), (-14) || ' days'))\ngroup by \"shift\".\"employee_id\"\norder by \"shift\".\"employee_id\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
        },
        {
          "name": "offset",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 0
        }
      ],
      "cardinality": "page",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "employeeId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "minutes",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.shift"
      ],
      "statementName": "slopmissle_sqlite_query_commons_hours_by_employee",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.commons.open-shift-for",
      "sourceQueryId": "query.commons.open-shift-for",
      "name": "OpenShiftFor",
      "sql": "select \"shift\".\"id\" as \"id\", \"shift\".\"started_at\" as \"started_at\"\nfrom \"shift\" as \"shift\"\nwhere ((\"shift\".\"employee_id\" = ?1) and (\"shift\".\"open\" = 1));",
      "parameters": [
        {
          "name": "employeeId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "many",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "startedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.shift"
      ],
      "statementName": "slopmissle_sqlite_query_commons_open_shift_for"
    },
    {
      "id": "database-query:query.commons.shift-start",
      "sourceQueryId": "query.commons.shift-start",
      "name": "ShiftStart",
      "sql": "select \"shift\".\"started_at\" as \"started_at\"\nfrom \"shift\" as \"shift\"\nwhere (\"shift\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "shiftId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "cardinality": "one",
      "resultCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "startedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.commons.shift"
      ],
      "statementName": "slopmissle_sqlite_query_commons_shift_start"
    }
  ],
  "mutations": [
    {
      "id": "database-mutation:mutation.commons.add-child",
      "sourceMutationId": "mutation.commons.add-child",
      "name": "AddChild",
      "transactional": true,
      "inputs": [
        {
          "name": "name",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "birthDate",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "date"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "principalCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "roles",
            "codec": {
              "kind": "list",
              "item": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "name",
              "path": []
            }
          ],
          "message": "Your child needs a name"
        },
        {
          "kind": "sql",
          "location": "statement.1.create",
          "sql": "insert into \"child\" (\"id\", \"name\", \"birth_date\", \"guardian_id\") values (?1, ?2, ?3, ?4) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "name",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "birthDate",
              "path": []
            },
            {
              "index": 4,
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "child",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "guardianId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "birthDate",
                "codec": {
                  "kind": "scalar",
                  "type": "date"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.2",
          "event": "ChildAdded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "childId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "child",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.3",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "child",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.enroll-child",
      "sourceMutationId": "mutation.commons.enroll-child",
      "name": "EnrollChild",
      "transactional": true,
      "inputs": [
        {
          "name": "classId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "childId",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "principalCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "roles",
            "codec": {
              "kind": "list",
              "item": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.commons.seats-taken",
          "arguments": [
            {
              "parameter": "classId",
              "source": "input",
              "name": "classId",
              "path": []
            }
          ],
          "assign": "seats",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "taken",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          }
        },
        {
          "kind": "query",
          "location": "statement.1",
          "queryId": "query.commons.class-capacity",
          "arguments": [
            {
              "parameter": "classId",
              "source": "input",
              "name": "classId",
              "path": []
            }
          ],
          "assign": "offering",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "capacity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"enrollment\" (\"id\", \"class_id\", \"child_id\", \"status\", \"enrolled_at\", \"guardian_id\") values (?1, ?2, ?3, (case when (?4 >= ?5) then 'waitlisted' else 'enrolled' end), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?6) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "classId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "childId",
              "path": []
            },
            {
              "index": 4,
              "source": "local",
              "name": "seats",
              "path": [
                "taken"
              ]
            },
            {
              "index": 5,
              "source": "local",
              "name": "offering",
              "path": [
                "capacity"
              ]
            },
            {
              "index": 6,
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "enrollment",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "classId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "childId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "guardianId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "enrolledAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "ChildEnrolled",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "enrollmentId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "enrollment",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "enrollment",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.cancel-enrollment",
      "sourceMutationId": "mutation.commons.cancel-enrollment",
      "name": "CancelEnrollment",
      "transactional": true,
      "inputs": [
        {
          "name": "enrollmentId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0",
          "sql": "update \"enrollment\" set \"status\" = 'cancelled' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "enrollmentId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "classId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "childId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "guardianId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "enrolledAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "ChildEnrolled",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "enrollmentId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "enrollmentId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.2",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "enrollmentId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.record-sale",
      "sourceMutationId": "mutation.commons.record-sale",
      "name": "RecordSale",
      "transactional": true,
      "inputs": [
        {
          "name": "productId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "quantity",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "principalCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "roles",
            "codec": {
              "kind": "list",
              "item": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "quantity",
              "path": []
            }
          ],
          "message": "Sell at least one"
        },
        {
          "kind": "query",
          "location": "statement.1",
          "queryId": "query.commons.product-on-hand",
          "arguments": [
            {
              "parameter": "productId",
              "source": "input",
              "name": "productId",
              "path": []
            }
          ],
          "assign": "product",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          }
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 >= ?2) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "product",
              "path": [
                "onHand"
              ]
            },
            {
              "index": 2,
              "source": "input",
              "name": "quantity",
              "path": []
            }
          ],
          "message": "Not enough in stock"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"sale\" (\"id\", \"product_id\", \"quantity\", \"total_cents\", \"sold_at\", \"sold_by\") values (?1, ?2, ?3, (?4 * ?5), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?6) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            },
            {
              "index": 4,
              "source": "local",
              "name": "product",
              "path": [
                "priceCents"
              ]
            },
            {
              "index": 5,
              "source": "input",
              "name": "quantity",
              "path": []
            },
            {
              "index": 6,
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "sale",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "soldBy",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "soldAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.4",
          "sql": "update \"product\" set \"on_hand\" = (?3 - ?3) where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "product",
              "path": [
                "onHand"
              ]
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "unit",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reorderAt",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.5.create",
          "sql": "insert into \"stock_movement\" (\"id\", \"product_id\", \"quantity\", \"reason\", \"source_id\", \"moved_at\") values (?1, ?2, (0 - ?3), 'sale', ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            },
            {
              "index": 4,
              "source": "local",
              "name": "sale",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reason",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "sourceId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "movedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.6",
          "event": "SaleRecorded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "saleId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "sale",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "outbox",
          "location": "statement.7",
          "event": "StockMoved",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "productId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "productId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.8",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "sale",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.count-stock",
      "sourceMutationId": "mutation.commons.count-stock",
      "name": "CountStock",
      "transactional": true,
      "inputs": [
        {
          "name": "productId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "counted",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.commons.product-on-hand",
          "arguments": [
            {
              "parameter": "productId",
              "source": "input",
              "name": "productId",
              "path": []
            }
          ],
          "assign": "product",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.1",
          "sql": "update \"product\" set \"on_hand\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "counted",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "unit",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reorderAt",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"stock_movement\" (\"id\", \"product_id\", \"quantity\", \"reason\", \"source_id\", \"moved_at\") values (?1, ?2, (?3 - ?4), 'count', '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "counted",
              "path": []
            },
            {
              "index": 4,
              "source": "local",
              "name": "product",
              "path": [
                "onHand"
              ]
            }
          ],
          "assign": "movement",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reason",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "sourceId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "movedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "StockMoved",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "productId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "productId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "movement",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.add-product",
      "sourceMutationId": "mutation.commons.add-product",
      "name": "AddProduct",
      "transactional": true,
      "inputs": [
        {
          "name": "name",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "unit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "priceCents",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        },
        {
          "name": "reorderAt",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0.create",
          "sql": "insert into \"product\" (\"id\", \"name\", \"unit\", \"price_cents\", \"on_hand\", \"reorder_at\") values (?1, ?2, ?3, ?4, 0, ?5) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "name",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "unit",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "priceCents",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "reorderAt",
              "path": []
            }
          ],
          "assign": "product",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "unit",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reorderAt",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "StockMoved",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "productId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "product",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.2",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "product",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.upload-receipt",
      "sourceMutationId": "mutation.commons.upload-receipt",
      "name": "UploadReceipt",
      "transactional": true,
      "inputs": [
        {
          "name": "vendorId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "photo",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "eventId",
          "index": 3,
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "string"
            }
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "principalCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "roles",
            "codec": {
              "kind": "list",
              "item": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0.create",
          "sql": "insert into \"receipt\" (\"id\", \"vendor_id\", \"image_id\", \"event_id\", \"total_cents\", \"status\", \"uploaded_at\", \"uploaded_by\") values (?1, ?2, ?3, ?4, 0, 'reading', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), ?5) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "vendorId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "photo",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "eventId",
              "path": []
            },
            {
              "index": 5,
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "receipt",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "vendorId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "imageId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventId",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedBy",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "ReceiptUploaded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "receiptId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "receipt",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "imageId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "photo",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.2",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "receipt",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.add-receipt-line",
      "sourceMutationId": "mutation.commons.add-receipt-line",
      "name": "AddReceiptLine",
      "transactional": true,
      "inputs": [
        {
          "name": "receiptId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "description",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "productId",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "quantity",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        },
        {
          "name": "totalCents",
          "index": 5,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0.create",
          "sql": "insert into \"receipt_line\" (\"id\", \"receipt_id\", \"description\", \"product_id\", \"quantity\", \"total_cents\", \"status\") values (?1, ?2, ?3, ?4, ?5, ?6, 'matched') returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "receiptId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "description",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "quantity",
              "path": []
            },
            {
              "index": 6,
              "source": "input",
              "name": "totalCents",
              "path": []
            }
          ],
          "assign": "line",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "description",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "return",
          "location": "statement.1",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "line",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.ask-about-line",
      "sourceMutationId": "mutation.commons.ask-about-line",
      "name": "AskAboutLine",
      "transactional": true,
      "inputs": [
        {
          "name": "receiptId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "lineId",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "question",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0",
          "sql": "update \"receipt_line\" set \"status\" = 'unclear' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "lineId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "description",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.1",
          "sql": "update \"receipt\" set \"status\" = 'needs-answers' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "receiptId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "vendorId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "imageId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventId",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedBy",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"receipt_question\" (\"id\", \"receipt_id\", \"line_id\", \"question\", \"answer\", \"asked_at\") values (?1, ?2, ?3, ?4, '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "receiptId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "lineId",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "question",
              "path": []
            }
          ],
          "assign": "asked",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "lineId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "question",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "answer",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "askedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "QuestionAsked",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "questionId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "asked",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "asked",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.confirm-line",
      "sourceMutationId": "mutation.commons.confirm-line",
      "name": "ConfirmLine",
      "transactional": true,
      "inputs": [
        {
          "name": "lineId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "productId",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "quantity",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.commons.line-status",
          "arguments": [
            {
              "parameter": "lineId",
              "source": "input",
              "name": "lineId",
              "path": []
            }
          ],
          "assign": "line",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          }
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> 'confirmed') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "line",
              "path": [
                "status"
              ]
            }
          ],
          "message": "This line is already confirmed"
        },
        {
          "kind": "query",
          "location": "statement.2",
          "queryId": "query.commons.product-on-hand",
          "arguments": [
            {
              "parameter": "productId",
              "source": "input",
              "name": "productId",
              "path": []
            }
          ],
          "assign": "product",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.3",
          "sql": "update \"receipt_line\" set \"product_id\" = ?2, \"quantity\" = ?3, \"status\" = 'confirmed' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "lineId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "description",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.4",
          "sql": "update \"product\" set \"on_hand\" = (?3 + ?3) where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "product",
              "path": [
                "onHand"
              ]
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "unit",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "priceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "onHand",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reorderAt",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.5.create",
          "sql": "insert into \"stock_movement\" (\"id\", \"product_id\", \"quantity\", \"reason\", \"source_id\", \"moved_at\") values (?1, ?2, ?3, 'receipt', ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "productId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "quantity",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "lineId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "productId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "quantity",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "reason",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "sourceId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "movedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.6",
          "event": "StockMoved",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "productId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "productId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.7",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "lineId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.finish-receipt",
      "sourceMutationId": "mutation.commons.finish-receipt",
      "name": "FinishReceipt",
      "transactional": true,
      "inputs": [
        {
          "name": "receiptId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "totalCents",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0",
          "sql": "update \"receipt\" set \"total_cents\" = ?2, \"status\" = 'done' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "receiptId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "totalCents",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "vendorId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "imageId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventId",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              },
              {
                "name": "totalCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedBy",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "uploadedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "ReceiptRead",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "receiptId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "receiptId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.2",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "receiptId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.answer-question",
      "sourceMutationId": "mutation.commons.answer-question",
      "name": "AnswerQuestion",
      "transactional": true,
      "inputs": [
        {
          "name": "questionId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "answer",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "answer",
              "path": []
            }
          ],
          "message": "Write an answer first"
        },
        {
          "kind": "query",
          "location": "statement.1",
          "queryId": "query.commons.question-receipt",
          "arguments": [
            {
              "parameter": "questionId",
              "source": "input",
              "name": "questionId",
              "path": []
            }
          ],
          "assign": "asked",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.2",
          "sql": "update \"receipt_question\" set \"answer\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "questionId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "answer",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "lineId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "question",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "answer",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "askedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "QuestionAnswered",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "questionId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "questionId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "receiptId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "asked",
                  "path": [
                    "receiptId"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "answer",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "answer",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "questionId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.add-vendor",
      "sourceMutationId": "mutation.commons.add-vendor",
      "name": "AddVendor",
      "transactional": true,
      "inputs": [
        {
          "name": "name",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "contact",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "trade",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0.create",
          "sql": "insert into \"vendor\" (\"id\", \"name\", \"contact\", \"trade\") values (?1, ?2, ?3, ?4) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "name",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "contact",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "trade",
              "path": []
            }
          ],
          "assign": "vendor",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "name",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "contact",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "trade",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "VendorAdded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "vendorId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "vendor",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.2",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "vendor",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.record-cost",
      "sourceMutationId": "mutation.commons.record-cost",
      "name": "RecordCost",
      "transactional": true,
      "inputs": [
        {
          "name": "eventId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "vendorId",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "description",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "amountCents",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "amountCents",
              "path": []
            }
          ],
          "message": "A cost must be more than zero"
        },
        {
          "kind": "sql",
          "location": "statement.1.create",
          "sql": "insert into \"event_cost\" (\"id\", \"event_id\", \"vendor_id\", \"description\", \"amount_cents\", \"receipt_id\", \"spent_at\") values (?1, ?2, ?3, ?4, ?5, '', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "eventId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "vendorId",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "description",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "amountCents",
              "path": []
            }
          ],
          "assign": "cost",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "vendorId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "description",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "amountCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "receiptId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "spentAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.2",
          "event": "CostRecorded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "eventId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "eventId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.3",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "cost",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.clock-in",
      "sourceMutationId": "mutation.commons.clock-in",
      "name": "ClockIn",
      "transactional": true,
      "inputs": [],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "principalCodec": {
        "kind": "object",
        "fields": [
          {
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "email",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "roles",
            "codec": {
              "kind": "list",
              "item": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.commons.open-shift-for",
          "arguments": [
            {
              "parameter": "employeeId",
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "open",
          "resultCodec": {
            "kind": "list",
            "item": {
              "kind": "object",
              "fields": [
                {
                  "name": "id",
                  "codec": {
                    "kind": "scalar",
                    "type": "string"
                  }
                },
                {
                  "name": "startedAt",
                  "codec": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              ]
            }
          }
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 = 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "open",
              "path": [
                "count"
              ]
            }
          ],
          "message": "You are already clocked in"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"shift\" (\"id\", \"started_at\", \"ended_at\", \"open\", \"minutes\", \"employee_id\") values (?1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 1, 0, ?2) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "principal",
              "name": "principal",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "shift",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "employeeId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "startedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "endedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "open",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "minutes",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "ShiftChanged",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "shiftId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "shift",
                  "path": [
                    "id"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "shift",
              "path": [
                "id"
              ]
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.commons.clock-out",
      "sourceMutationId": "mutation.commons.clock-out",
      "name": "ClockOut",
      "transactional": true,
      "inputs": [
        {
          "name": "shiftId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.commons.shift-start",
          "arguments": [
            {
              "parameter": "shiftId",
              "source": "input",
              "name": "shiftId",
              "path": []
            }
          ],
          "assign": "shift",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "startedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.1",
          "sql": "update \"shift\" set \"ended_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), \"open\" = 0, \"minutes\" = (cast(round((julianday(strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) - julianday(?2)) * 86400000) as integer) / 60000) where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "shiftId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "shift",
              "path": [
                "startedAt"
              ]
            }
          ],
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "employeeId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "startedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "endedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "open",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "minutes",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.2",
          "event": "ShiftChanged",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "shiftId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "shiftId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.3",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "shiftId",
              "path": []
            }
          ],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    }
  ],
  "outbox": {
    "id": "outbox.commons.events",
    "name": "CommonsEvents",
    "retries": 4,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;
const schemaSql = "-- Generated from the relational target IR for SQLite. Do not edit.\n\npragma foreign_keys = on;\n\ncreate table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\n\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', 'c4408b2555f15921') on conflict (id) do update set fingerprint = excluded.fingerprint;\n\ncreate table club_event (\n  id text primary key,\n  title text not null,\n  summary text not null,\n  starts_at text not null check (starts_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (starts_at glob '*Z' or starts_at glob '*+[0-9][0-9]:[0-9][0-9]' or starts_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(starts_at) is not null),\n  venue text not null,\n  ticket_cents integer not null,\n  budget_cents integer not null,\n  published integer not null check (published in (0, 1))\n);\n\nalter table club_event\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table club_event\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger club_event_set_updated_at after update on club_event\nfor each row when new.updated_at = old.updated_at\nbegin\n  update club_event set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table class_offering (\n  id text primary key,\n  title text not null,\n  age_group text not null,\n  timeslot text not null,\n  price_cents integer not null,\n  member_price_cents integer not null,\n  capacity integer not null,\n  published integer not null check (published in (0, 1))\n);\n\nalter table class_offering\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table class_offering\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger class_offering_set_updated_at after update on class_offering\nfor each row when new.updated_at = old.updated_at\nbegin\n  update class_offering set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table membership_plan (\n  id text primary key,\n  name text not null,\n  monthly_cents integer not null,\n  perks text not null,\n  published integer not null check (published in (0, 1))\n);\n\nalter table membership_plan\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table membership_plan\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger membership_plan_set_updated_at after update on membership_plan\nfor each row when new.updated_at = old.updated_at\nbegin\n  update membership_plan set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table membership (\n  id text primary key,\n  email text not null,\n  plan_id text not null,\n  status text not null,\n  renews_on text not null check (renews_on glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(renews_on) = renews_on)\n);\n\nalter table membership\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table membership\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger membership_set_updated_at after update on membership\nfor each row when new.updated_at = old.updated_at\nbegin\n  update membership set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table child (\n  id text primary key,\n  guardian_id text not null,\n  name text not null,\n  birth_date text not null check (birth_date glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(birth_date) = birth_date)\n);\n\nalter table child\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table child\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger child_set_updated_at after update on child\nfor each row when new.updated_at = old.updated_at\nbegin\n  update child set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table enrollment (\n  id text primary key,\n  class_id text not null,\n  child_id text not null,\n  guardian_id text not null,\n  status text not null,\n  enrolled_at text not null check (enrolled_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (enrolled_at glob '*Z' or enrolled_at glob '*+[0-9][0-9]:[0-9][0-9]' or enrolled_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(enrolled_at) is not null)\n);\n\nalter table enrollment\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table enrollment\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger enrollment_set_updated_at after update on enrollment\nfor each row when new.updated_at = old.updated_at\nbegin\n  update enrollment set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table product (\n  id text primary key,\n  name text not null,\n  unit text not null,\n  price_cents integer not null,\n  on_hand integer not null,\n  reorder_at integer not null\n);\n\nalter table product\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table product\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger product_set_updated_at after update on product\nfor each row when new.updated_at = old.updated_at\nbegin\n  update product set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table stock_movement (\n  id text primary key,\n  product_id text not null,\n  quantity integer not null,\n  reason text not null,\n  source_id text not null,\n  moved_at text not null check (moved_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (moved_at glob '*Z' or moved_at glob '*+[0-9][0-9]:[0-9][0-9]' or moved_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(moved_at) is not null)\n);\n\nalter table stock_movement\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table stock_movement\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger stock_movement_set_updated_at after update on stock_movement\nfor each row when new.updated_at = old.updated_at\nbegin\n  update stock_movement set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table sale (\n  id text primary key,\n  product_id text not null,\n  quantity integer not null,\n  total_cents integer not null,\n  sold_by text not null,\n  sold_at text not null check (sold_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (sold_at glob '*Z' or sold_at glob '*+[0-9][0-9]:[0-9][0-9]' or sold_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(sold_at) is not null)\n);\n\nalter table sale\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table sale\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger sale_set_updated_at after update on sale\nfor each row when new.updated_at = old.updated_at\nbegin\n  update sale set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table vendor (\n  id text primary key,\n  name text not null,\n  contact text not null,\n  trade text not null\n);\n\nalter table vendor\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table vendor\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger vendor_set_updated_at after update on vendor\nfor each row when new.updated_at = old.updated_at\nbegin\n  update vendor set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table receipt (\n  id text primary key,\n  vendor_id text not null,\n  image_id text not null,\n  event_id text,\n  total_cents integer not null,\n  status text not null,\n  uploaded_by text not null,\n  uploaded_at text not null check (uploaded_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (uploaded_at glob '*Z' or uploaded_at glob '*+[0-9][0-9]:[0-9][0-9]' or uploaded_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(uploaded_at) is not null)\n);\n\nalter table receipt\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table receipt\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger receipt_set_updated_at after update on receipt\nfor each row when new.updated_at = old.updated_at\nbegin\n  update receipt set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table receipt_line (\n  id text primary key,\n  receipt_id text not null,\n  description text not null,\n  product_id text not null,\n  quantity integer not null,\n  total_cents integer not null,\n  status text not null\n);\n\nalter table receipt_line\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table receipt_line\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger receipt_line_set_updated_at after update on receipt_line\nfor each row when new.updated_at = old.updated_at\nbegin\n  update receipt_line set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table receipt_question (\n  id text primary key,\n  receipt_id text not null,\n  line_id text not null,\n  question text not null,\n  answer text not null,\n  asked_at text not null check (asked_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (asked_at glob '*Z' or asked_at glob '*+[0-9][0-9]:[0-9][0-9]' or asked_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(asked_at) is not null)\n);\n\nalter table receipt_question\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table receipt_question\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger receipt_question_set_updated_at after update on receipt_question\nfor each row when new.updated_at = old.updated_at\nbegin\n  update receipt_question set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table event_cost (\n  id text primary key,\n  event_id text not null,\n  vendor_id text not null,\n  description text not null,\n  amount_cents integer not null,\n  receipt_id text not null,\n  spent_at text not null check (spent_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (spent_at glob '*Z' or spent_at glob '*+[0-9][0-9]:[0-9][0-9]' or spent_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(spent_at) is not null)\n);\n\nalter table event_cost\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table event_cost\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger event_cost_set_updated_at after update on event_cost\nfor each row when new.updated_at = old.updated_at\nbegin\n  update event_cost set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table shift (\n  id text primary key,\n  employee_id text not null,\n  started_at text not null check (started_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (started_at glob '*Z' or started_at glob '*+[0-9][0-9]:[0-9][0-9]' or started_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(started_at) is not null),\n  ended_at text not null check (ended_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (ended_at glob '*Z' or ended_at glob '*+[0-9][0-9]:[0-9][0-9]' or ended_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(ended_at) is not null),\n  open integer not null check (open in (0, 1)),\n  minutes integer not null\n);\n\nalter table shift\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table shift\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger shift_set_updated_at after update on shift\nfor each row when new.updated_at = old.updated_at\nbegin\n  update shift set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\n";
const outboxSql = "-- Slopmissle SQLite transactional outbox.\ncreate table if not exists slopmissle_outbox_events (\n  id text primary key,\n  event_name text not null,\n  payload text not null check (json_valid(payload)),\n  status text not null default 'pending' check (status in ('pending', 'running', 'succeeded', 'dead')),\n  attempts integer not null default 0,\n  max_attempts integer not null,\n  next_attempt_at text not null,\n  occurred_at text not null,\n  lease_owner text,\n  lease_until text,\n  last_error text,\n  completed_at text,\n  created_at text not null default current_timestamp,\n  updated_at text not null default current_timestamp\n);\ncreate index if not exists slopmissle_outbox_pending_idx\n  on slopmissle_outbox_events (next_attempt_at, id) where status = 'pending';\n\ncreate table if not exists slopmissle_outbox_attempts (\n  event_id text not null references slopmissle_outbox_events(id) on delete cascade,\n  attempt integer not null,\n  worker_id text not null,\n  status text not null check (status in ('running', 'succeeded', 'failed')),\n  started_at text not null,\n  completed_at text,\n  error text,\n  primary key (event_id, attempt)\n);\n";
export async function createGeneratedPersistence(directory: string) {
  const location = resolve(process.env.DATABASE_PATH ?? resolve(directory, ".data/application.sqlite"));
  mkdirSync(dirname(location), { recursive: true });
  const fresh = !existsSync(location);
  const database = new DatabaseSync(location);
  if (fresh) database.exec(schemaSql); else database.exec("pragma foreign_keys = on");
  if (outboxSql) database.exec(outboxSql);
  const persistence = createSqliteDatabaseAdapter({ client: database, plan: databasePlan });
  await persistence.verifySchema();
  const events = databasePlan.outbox
    ? await createSqliteOutboxAdapter({ client: database, initializeSchema: false, pollIntervalMs: 50, maxAttempts: databasePlan.outbox.retries + 1, backoff: databasePlan.outbox.backoff })
    : undefined;
  const authentication = await createGeneratedAuthentication(location);
  return {
    persistence,
    location,
    ...(events ? { events } : {}),
    authentication,
    close: async () => { authentication.close(); if (events) await events.close(); database.close(); },
  };
}
