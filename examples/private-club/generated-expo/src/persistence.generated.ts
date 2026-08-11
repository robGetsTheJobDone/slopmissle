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
  "applicationId": "app.alder-club",
  "persistenceId": "persistence.club.local",
  "schemaFingerprint": "9d68f90ad43ee166",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.club.household",
      "sourceEntityId": "entity.club.household",
      "name": "Household",
      "table": "household",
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
            "name": "primaryEmail",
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
          "name": "primaryEmail",
          "column": "primary_email",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.membership-plan",
      "sourceEntityId": "entity.club.membership-plan",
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
            "name": "monthlyFeeCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "guestAllowance",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "active",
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
          "name": "monthlyFeeCents",
          "column": "monthly_fee_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "guestAllowance",
          "column": "guest_allowance",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "active",
          "column": "active",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.membership-account",
      "sourceEntityId": "entity.club.membership-account",
      "name": "MembershipAccount",
      "table": "membership_account",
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
            "name": "householdId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "householdName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberName",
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
            "name": "planName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "monthlyFeeCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "balanceCents",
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
            "name": "autoPay",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          },
          {
            "name": "active",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "householdId",
          "column": "household_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "householdName",
          "column": "household_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "memberName",
          "column": "member_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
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
          "name": "planName",
          "column": "plan_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "monthlyFeeCents",
          "column": "monthly_fee_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "balanceCents",
          "column": "balance_cents",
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
          "name": "autoPay",
          "column": "auto_pay",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        },
        {
          "name": "active",
          "column": "active",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.family-member",
      "sourceEntityId": "entity.club.family-member",
      "name": "FamilyMember",
      "table": "family_member",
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
            "name": "householdId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "fullName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "relationship",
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
            "name": "active",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "householdId",
          "column": "household_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "fullName",
          "column": "full_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "relationship",
          "column": "relationship",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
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
          "name": "active",
          "column": "active",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.payment",
      "sourceEntityId": "entity.club.payment",
      "name": "Payment",
      "table": "payment",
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
            "name": "accountId",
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
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "providerReference",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "fields": [
        {
          "name": "accountId",
          "column": "account_id",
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
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "providerReference",
          "column": "provider_reference",
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "string"
            }
          },
          "required": false
        }
      ]
    },
    {
      "id": "database-entity:entity.club.billing-statement",
      "sourceEntityId": "entity.club.billing-statement",
      "name": "BillingStatement",
      "table": "billing_statement",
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
            "name": "accountId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberEmail",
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
            "name": "billingPeriod",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "issuedAt",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          },
          {
            "name": "dueAt",
            "codec": {
              "kind": "scalar",
              "type": "date"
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
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "paidAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          }
        ]
      },
      "fields": [
        {
          "name": "accountId",
          "column": "account_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "memberName",
          "column": "member_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "memberEmail",
          "column": "member_email",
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
          "name": "billingPeriod",
          "column": "billing_period",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "issuedAt",
          "column": "issued_at",
          "codec": {
            "kind": "scalar",
            "type": "date"
          },
          "required": true
        },
        {
          "name": "dueAt",
          "column": "due_at",
          "codec": {
            "kind": "scalar",
            "type": "date"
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
          "name": "status",
          "column": "status",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "paidAt",
          "column": "paid_at",
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          "required": false
        }
      ]
    },
    {
      "id": "database-entity:entity.club.venue",
      "sourceEntityId": "entity.club.venue",
      "name": "Venue",
      "table": "venue",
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
            "name": "capacity",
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
          "name": "capacity",
          "column": "capacity",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.event",
      "sourceEntityId": "entity.club.event",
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
            "name": "eventName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventCategory",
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
            "name": "venueName",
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
            "name": "endsAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
            "name": "booked",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "ticketPriceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "salesOpen",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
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
          "name": "eventName",
          "column": "event_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "eventCategory",
          "column": "event_category",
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
          "name": "venueName",
          "column": "venue_name",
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
          "name": "endsAt",
          "column": "ends_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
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
          "name": "booked",
          "column": "booked",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "ticketPriceCents",
          "column": "ticket_price_cents",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "salesOpen",
          "column": "sales_open",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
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
      "id": "database-entity:entity.club.event-reservation",
      "sourceEntityId": "entity.club.event-reservation",
      "name": "EventReservation",
      "table": "event_reservation",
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
            "name": "eventName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberEmail",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "seats",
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
            "name": "purchasedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
          "name": "eventId",
          "column": "event_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "eventName",
          "column": "event_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "memberEmail",
          "column": "member_email",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "seats",
          "column": "seats",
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
          "name": "purchasedAt",
          "column": "purchased_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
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
      "id": "database-entity:entity.club.feed-post",
      "sourceEntityId": "entity.club.feed-post",
      "name": "FeedPost",
      "table": "feed_post",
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
            "name": "headline",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "postCopy",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "authorName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "publishedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "pinned",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "headline",
          "column": "headline",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "postCopy",
          "column": "post_copy",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "authorName",
          "column": "author_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "publishedAt",
          "column": "published_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "pinned",
          "column": "pinned",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.club.membership-application",
      "sourceEntityId": "entity.club.membership-application",
      "name": "MembershipApplication",
      "table": "membership_application",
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
            "name": "applicantName",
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
            "name": "planName",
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
            "name": "submittedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "reviewedAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          },
          {
            "name": "reviewedBy",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "fields": [
        {
          "name": "applicantName",
          "column": "applicant_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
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
          "name": "planName",
          "column": "plan_name",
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
          "name": "submittedAt",
          "column": "submitted_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "reviewedAt",
          "column": "reviewed_at",
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          "required": false
        },
        {
          "name": "reviewedBy",
          "column": "reviewed_by",
          "codec": {
            "kind": "nullable",
            "value": {
              "kind": "scalar",
              "type": "string"
            }
          },
          "required": false
        }
      ]
    }
  ],
  "queries": [
    {
      "id": "database-query:query.club.member-accounts",
      "sourceQueryId": "query.club.member-accounts",
      "name": "ListMemberAccounts",
      "sql": "select \"account\".\"id\" as \"id\", \"account\".\"household_id\" as \"household_id\", \"account\".\"household_name\" as \"household_name\", \"account\".\"member_name\" as \"member_name\", \"account\".\"email\" as \"email\", \"account\".\"plan_name\" as \"plan_name\", \"account\".\"monthly_fee_cents\" as \"monthly_fee_cents\", \"account\".\"balance_cents\" as \"balance_cents\", \"account\".\"status\" as \"status\", \"account\".\"auto_pay\" as \"auto_pay\", \"account\".\"active\" as \"active\"\nfrom \"membership_account\" as \"account\"\norder by \"account\".\"member_name\" asc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "householdId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "householdName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberName",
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
            "name": "planName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "monthlyFeeCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "balanceCents",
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
            "name": "autoPay",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          },
          {
            "name": "active",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.membership-account"
      ],
      "statementName": "slopmissle_sqlite_query_club_member_accounts",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.household-by-email",
      "sourceQueryId": "query.club.household-by-email",
      "name": "FindHouseholdByEmail",
      "sql": "select \"household\".\"id\" as \"id\", \"household\".\"name\" as \"name\"\nfrom \"household\" as \"household\"\nwhere (\"household\".\"primary_email\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "email",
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
          }
        ]
      },
      "dependencies": [
        "entity.club.household"
      ],
      "statementName": "slopmissle_sqlite_query_club_household_by_email"
    },
    {
      "id": "database-query:query.club.member-account-by-id",
      "sourceQueryId": "query.club.member-account-by-id",
      "name": "FindMemberAccountById",
      "sql": "select \"account\".\"id\" as \"id\", \"account\".\"member_name\" as \"member_name\", \"account\".\"email\" as \"email\"\nfrom \"membership_account\" as \"account\"\nwhere (\"account\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "id",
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
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberName",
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
          }
        ]
      },
      "dependencies": [
        "entity.club.membership-account"
      ],
      "statementName": "slopmissle_sqlite_query_club_member_account_by_id"
    },
    {
      "id": "database-query:query.club.family-members",
      "sourceQueryId": "query.club.family-members",
      "name": "ListFamilyMembers",
      "sql": "select \"family_member\".\"id\" as \"id\", \"family_member\".\"household_id\" as \"household_id\", \"family_member\".\"full_name\" as \"full_name\", \"family_member\".\"relationship\" as \"relationship\", \"family_member\".\"email\" as \"email\", \"family_member\".\"active\" as \"active\"\nfrom \"family_member\" as \"family_member\"\norder by \"family_member\".\"full_name\" asc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "householdId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "fullName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "relationship",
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
            "name": "active",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.family-member"
      ],
      "statementName": "slopmissle_sqlite_query_club_family_members",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.events",
      "sourceQueryId": "query.club.events",
      "name": "ListClubEvents",
      "sql": "select \"event\".\"id\" as \"id\", \"event\".\"event_name\" as \"event_name\", \"event\".\"event_category\" as \"event_category\", \"event\".\"description\" as \"description\", \"event\".\"venue_name\" as \"venue_name\", \"event\".\"starts_at\" as \"starts_at\", \"event\".\"ends_at\" as \"ends_at\", \"event\".\"capacity\" as \"capacity\", \"event\".\"booked\" as \"booked\", \"event\".\"ticket_price_cents\" as \"ticket_price_cents\", \"event\".\"sales_open\" as \"sales_open\", \"event\".\"published\" as \"published\"\nfrom \"club_event\" as \"event\"\norder by \"event\".\"starts_at\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 30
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
            "name": "eventName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventCategory",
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
            "name": "venueName",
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
            "name": "endsAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
            "name": "booked",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "ticketPriceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "salesOpen",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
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
      "dependencies": [
        "entity.club.event"
      ],
      "statementName": "slopmissle_sqlite_query_club_events",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.event-by-id",
      "sourceQueryId": "query.club.event-by-id",
      "name": "FindClubEventById",
      "sql": "select \"event\".\"id\" as \"id\", \"event\".\"event_name\" as \"event_name\", \"event\".\"booked\" as \"booked\", \"event\".\"capacity\" as \"capacity\", \"event\".\"ticket_price_cents\" as \"ticket_price_cents\", \"event\".\"sales_open\" as \"sales_open\", \"event\".\"published\" as \"published\"\nfrom \"club_event\" as \"event\"\nwhere (\"event\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "id",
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
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "booked",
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
            "name": "ticketPriceCents",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "salesOpen",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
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
      "dependencies": [
        "entity.club.event"
      ],
      "statementName": "slopmissle_sqlite_query_club_event_by_id"
    },
    {
      "id": "database-query:query.club.ticket-sales",
      "sourceQueryId": "query.club.ticket-sales",
      "name": "ListTicketSales",
      "sql": "select \"ticket\".\"id\" as \"id\", \"ticket\".\"event_id\" as \"event_id\", \"ticket\".\"event_name\" as \"event_name\", \"ticket\".\"member_email\" as \"member_email\", \"ticket\".\"seats\" as \"seats\", \"ticket\".\"total_cents\" as \"total_cents\", \"ticket\".\"purchased_at\" as \"purchased_at\", \"ticket\".\"status\" as \"status\"\nfrom \"event_reservation\" as \"ticket\"\norder by \"ticket\".\"purchased_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "eventId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "eventName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberEmail",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "seats",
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
            "name": "purchasedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
        "entity.club.event-reservation"
      ],
      "statementName": "slopmissle_sqlite_query_club_ticket_sales",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.billing-statements",
      "sourceQueryId": "query.club.billing-statements",
      "name": "ListBillingStatements",
      "sql": "select \"statement\".\"id\" as \"id\", \"statement\".\"account_id\" as \"account_id\", \"statement\".\"member_name\" as \"member_name\", \"statement\".\"member_email\" as \"member_email\", \"statement\".\"description\" as \"description\", \"statement\".\"billing_period\" as \"billing_period\", \"statement\".\"issued_at\" as \"issued_at\", \"statement\".\"due_at\" as \"due_at\", \"statement\".\"amount_cents\" as \"amount_cents\", \"statement\".\"status\" as \"status\", \"statement\".\"paid_at\" as \"paid_at\"\nfrom \"billing_statement\" as \"statement\"\norder by \"statement\".\"due_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "accountId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "memberEmail",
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
            "name": "billingPeriod",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "issuedAt",
            "codec": {
              "kind": "scalar",
              "type": "date"
            }
          },
          {
            "name": "dueAt",
            "codec": {
              "kind": "scalar",
              "type": "date"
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
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "paidAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.billing-statement"
      ],
      "statementName": "slopmissle_sqlite_query_club_billing_statements",
      "authorization": {
        "id": "visibility.visible-billing-statements",
        "permissionId": "permission.view-billing-statement",
        "permissionName": "ViewBillingStatement",
        "sourceAlias": "statement",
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
                        "memberEmail"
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
                      "value": "FinanceOfficer"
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
                      "value": "ClubAdministrator"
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
      "id": "database-query:query.club.billing-statement-by-id",
      "sourceQueryId": "query.club.billing-statement-by-id",
      "name": "FindBillingStatementById",
      "sql": "select \"statement\".\"id\" as \"id\", \"statement\".\"account_id\" as \"account_id\", \"statement\".\"amount_cents\" as \"amount_cents\", \"statement\".\"status\" as \"status\"\nfrom \"billing_statement\" as \"statement\"\nwhere (\"statement\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "id",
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
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "accountId",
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
            "name": "status",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.billing-statement"
      ],
      "statementName": "slopmissle_sqlite_query_club_billing_statement_by_id"
    },
    {
      "id": "database-query:query.club.feed",
      "sourceQueryId": "query.club.feed",
      "name": "ListFeedPosts",
      "sql": "select \"post\".\"id\" as \"id\", \"post\".\"headline\" as \"headline\", \"post\".\"post_copy\" as \"post_copy\", \"post\".\"author_name\" as \"author_name\", \"post\".\"published_at\" as \"published_at\", \"post\".\"pinned\" as \"pinned\"\nfrom \"feed_post\" as \"post\"\norder by \"post\".\"published_at\" desc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 30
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
            "name": "headline",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "postCopy",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "authorName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "publishedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "pinned",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.feed-post"
      ],
      "statementName": "slopmissle_sqlite_query_club_feed",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.membership-applications",
      "sourceQueryId": "query.club.membership-applications",
      "name": "ListMembershipApplications",
      "sql": "select \"application\".\"id\" as \"id\", \"application\".\"applicant_name\" as \"applicant_name\", \"application\".\"email\" as \"email\", \"application\".\"plan_name\" as \"plan_name\", \"application\".\"status\" as \"status\", \"application\".\"submitted_at\" as \"submitted_at\", \"application\".\"reviewed_at\" as \"reviewed_at\", \"application\".\"reviewed_by\" as \"reviewed_by\"\nfrom \"membership_application\" as \"application\"\norder by \"application\".\"submitted_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "applicantName",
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
            "name": "planName",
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
            "name": "submittedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "reviewedAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          },
          {
            "name": "reviewedBy",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.membership-application"
      ],
      "statementName": "slopmissle_sqlite_query_club_membership_applications",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.club.my-membership-applications",
      "sourceQueryId": "query.club.my-membership-applications",
      "name": "ListMyMembershipApplications",
      "sql": "select \"application\".\"id\" as \"id\", \"application\".\"applicant_name\" as \"applicant_name\", \"application\".\"email\" as \"email\", \"application\".\"plan_name\" as \"plan_name\", \"application\".\"status\" as \"status\", \"application\".\"submitted_at\" as \"submitted_at\", \"application\".\"reviewed_at\" as \"reviewed_at\", \"application\".\"reviewed_by\" as \"reviewed_by\"\nfrom \"membership_application\" as \"application\"\norder by \"application\".\"submitted_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "applicantName",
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
            "name": "planName",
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
            "name": "submittedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "reviewedAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          },
          {
            "name": "reviewedBy",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.membership-application"
      ],
      "statementName": "slopmissle_sqlite_query_club_my_membership_applications",
      "authorization": {
        "id": "visibility.visible-membership-applications",
        "permissionId": "permission.view-own-membership-application",
        "permissionName": "ViewOwnMembershipApplication",
        "sourceAlias": "application",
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
                      "value": "MembershipManager"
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
                      "value": "ClubAdministrator"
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
      "id": "database-query:query.club.membership-application-by-id",
      "sourceQueryId": "query.club.membership-application-by-id",
      "name": "FindMembershipApplicationById",
      "sql": "select \"application\".\"id\" as \"id\", \"application\".\"applicant_name\" as \"applicant_name\", \"application\".\"email\" as \"email\", \"application\".\"plan_name\" as \"plan_name\", \"application\".\"status\" as \"status\", \"application\".\"submitted_at\" as \"submitted_at\", \"application\".\"reviewed_at\" as \"reviewed_at\", \"application\".\"reviewed_by\" as \"reviewed_by\"\nfrom \"membership_application\" as \"application\"\nwhere (\"application\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "id",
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
            "name": "id",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "applicantName",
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
            "name": "planName",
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
            "name": "submittedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "reviewedAt",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "timestamp"
              }
            }
          },
          {
            "name": "reviewedBy",
            "codec": {
              "kind": "nullable",
              "value": {
                "kind": "scalar",
                "type": "string"
              }
            }
          }
        ]
      },
      "dependencies": [
        "entity.club.membership-application"
      ],
      "statementName": "slopmissle_sqlite_query_club_membership_application_by_id"
    }
  ],
  "mutations": [
    {
      "id": "database-mutation:mutation.club.add-member",
      "sourceMutationId": "mutation.club.add-member",
      "name": "AddMemberAccount",
      "transactional": true,
      "inputs": [
        {
          "name": "householdName",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "memberName",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "email",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "planName",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "monthlyFeeCents",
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
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "householdName",
              "path": []
            }
          ],
          "message": "Household name is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "memberName",
              "path": []
            }
          ],
          "message": "Member name is required"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "email",
              "path": []
            }
          ],
          "message": "Member email is required"
        },
        {
          "kind": "assert",
          "location": "statement.3",
          "sql": "select (((?1 = 'Founding Household') or (?1 = 'Resident')) or (?1 = 'Non-resident')) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "planName",
              "path": []
            }
          ],
          "message": "Membership plan is invalid"
        },
        {
          "kind": "assert",
          "location": "statement.4",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "monthlyFeeCents",
              "path": []
            }
          ],
          "message": "Monthly fee must be positive"
        },
        {
          "kind": "sql",
          "location": "statement.5.create",
          "sql": "insert into \"household\" (\"id\", \"name\", \"primary_email\") values (?1, ?2, ?3) returning *",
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
              "name": "householdName",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "email",
              "path": []
            }
          ],
          "assign": "household",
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
                "name": "primaryEmail",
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
          "location": "statement.6.create",
          "sql": "insert into \"membership_account\" (\"id\", \"household_id\", \"household_name\", \"member_name\", \"email\", \"plan_name\", \"monthly_fee_cents\", \"balance_cents\", \"status\", \"auto_pay\", \"active\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'due', 0, 1) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "household",
              "path": [
                "id"
              ]
            },
            {
              "index": 3,
              "source": "input",
              "name": "householdName",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "memberName",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "email",
              "path": []
            },
            {
              "index": 6,
              "source": "input",
              "name": "planName",
              "path": []
            },
            {
              "index": 7,
              "source": "input",
              "name": "monthlyFeeCents",
              "path": []
            },
            {
              "index": 8,
              "source": "input",
              "name": "monthlyFeeCents",
              "path": []
            }
          ],
          "assign": "account",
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
                "name": "householdId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "householdName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberName",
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
                "name": "planName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "monthlyFeeCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "balanceCents",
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
                "name": "autoPay",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "active",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.7",
          "event": "MemberAccountChanged",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "account",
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
              "name": "changeKind",
              "sql": "select 'created' as \"value\"",
              "parameters": [],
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
              "name": "account",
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
      "id": "database-mutation:mutation.club.add-family-member",
      "sourceMutationId": "mutation.club.add-family-member",
      "name": "AddFamilyMember",
      "transactional": true,
      "inputs": [
        {
          "name": "householdEmail",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "fullName",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "relationName",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "email",
          "index": 4,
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
              "name": "householdEmail",
              "path": []
            }
          ],
          "message": "Primary member email is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "fullName",
              "path": []
            }
          ],
          "message": "Family member name is required"
        },
        {
          "kind": "query",
          "location": "statement.2",
          "queryId": "query.club.household-by-email",
          "arguments": [
            {
              "parameter": "email",
              "source": "input",
              "name": "householdEmail",
              "path": []
            }
          ],
          "assign": "household",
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
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"family_member\" (\"id\", \"household_id\", \"full_name\", \"relationship\", \"email\", \"active\") values (?1, ?2, ?3, ?4, ?5, 1) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "household",
              "path": [
                "id"
              ]
            },
            {
              "index": 3,
              "source": "input",
              "name": "fullName",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "relationName",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "email",
              "path": []
            }
          ],
          "assign": "familyMember",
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
                "name": "householdId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "fullName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "relationship",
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
                "name": "active",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "FamilyMemberChanged",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "familyMember",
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
              "name": "householdId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "household",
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
          "location": "statement.5",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "familyMember",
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
      "id": "database-mutation:mutation.club.set-auto-pay",
      "sourceMutationId": "mutation.club.set-auto-pay",
      "name": "SetMemberAutoPay",
      "transactional": true,
      "inputs": [
        {
          "name": "id",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "autoPayValue",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          }
        }
      ],
      "dependencies": [],
      "steps": [
        {
          "kind": "sql",
          "location": "statement.0",
          "sql": "update \"membership_account\" set \"auto_pay\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "id",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "autoPayValue",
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
                "name": "householdId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "householdName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberName",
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
                "name": "planName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "monthlyFeeCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "balanceCents",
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
                "name": "autoPay",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "active",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "MemberAccountChanged",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "id",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "changeKind",
              "sql": "select 'auto-pay' as \"value\"",
              "parameters": [],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        }
      ]
    },
    {
      "id": "database-mutation:mutation.club.record-payment",
      "sourceMutationId": "mutation.club.record-payment",
      "name": "RecordMemberPayment",
      "transactional": true,
      "inputs": [
        {
          "name": "id",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "amountCents",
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
          "message": "Payment amount must be positive"
        },
        {
          "kind": "sql",
          "location": "statement.1.create",
          "sql": "insert into \"payment\" (\"id\", \"account_id\", \"amount_cents\", \"status\", \"provider_reference\") values (?1, ?2, ?3, 'settled', null) returning *",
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
              "name": "id",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "amountCents",
              "path": []
            }
          ],
          "assign": "payment",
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
                "name": "accountId",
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
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "providerReference",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.2",
          "sql": "update \"membership_account\" set \"balance_cents\" = 0, \"status\" = 'current' where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "id",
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
                "name": "householdId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "householdName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberName",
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
                "name": "planName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "monthlyFeeCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "balanceCents",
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
                "name": "autoPay",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "active",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "PaymentRecorded",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "accountId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "id",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "paymentId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "payment",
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
              "name": "amountCents",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "amountCents",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "integer"
              }
            }
          ]
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "MemberAccountChanged",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "id",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "changeKind",
              "sql": "select 'payment' as \"value\"",
              "parameters": [],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.5",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "payment",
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
      "id": "database-mutation:mutation.club.add-event",
      "sourceMutationId": "mutation.club.add-event",
      "name": "AddClubEvent",
      "transactional": true,
      "inputs": [
        {
          "name": "eventName",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "eventCategory",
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
          "name": "venueName",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "startsAt",
          "index": 5,
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          }
        },
        {
          "name": "endsAt",
          "index": 6,
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          }
        },
        {
          "name": "capacity",
          "index": 7,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        },
        {
          "name": "ticketPriceCents",
          "index": 8,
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
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "eventName",
              "path": []
            }
          ],
          "message": "Event name is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "capacity",
              "path": []
            }
          ],
          "message": "Event capacity must be positive"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 >= 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "ticketPriceCents",
              "path": []
            }
          ],
          "message": "Ticket price cannot be negative"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"club_event\" (\"id\", \"event_name\", \"event_category\", \"description\", \"venue_name\", \"starts_at\", \"ends_at\", \"capacity\", \"booked\", \"ticket_price_cents\", \"sales_open\", \"published\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, ?9, 1, 1) returning *",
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
              "name": "eventName",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "eventCategory",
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
              "name": "venueName",
              "path": []
            },
            {
              "index": 6,
              "source": "input",
              "name": "startsAt",
              "path": []
            },
            {
              "index": 7,
              "source": "input",
              "name": "endsAt",
              "path": []
            },
            {
              "index": 8,
              "source": "input",
              "name": "capacity",
              "path": []
            },
            {
              "index": 9,
              "source": "input",
              "name": "ticketPriceCents",
              "path": []
            }
          ],
          "assign": "event",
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
                "name": "eventName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventCategory",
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
                "name": "venueName",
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
                "name": "endsAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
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
                "name": "booked",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "ticketPriceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "salesOpen",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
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
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "ClubEventPublished",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "event",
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
              "name": "eventName",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "eventName",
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
          "location": "statement.5",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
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
      "id": "database-mutation:mutation.club.purchase-ticket",
      "sourceMutationId": "mutation.club.purchase-ticket",
      "name": "PurchaseEventTicket",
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
          "name": "memberEmail",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "seats",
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
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "memberEmail",
              "path": []
            }
          ],
          "message": "Member email is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "seats",
              "path": []
            }
          ],
          "message": "Ticket quantity must be positive"
        },
        {
          "kind": "query",
          "location": "statement.2",
          "queryId": "query.club.event-by-id",
          "arguments": [
            {
              "parameter": "id",
              "source": "input",
              "name": "eventId",
              "path": []
            }
          ],
          "assign": "event",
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
                "name": "eventName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "booked",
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
                "name": "ticketPriceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "salesOpen",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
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
          }
        },
        {
          "kind": "assert",
          "location": "statement.3",
          "sql": "select ?1 as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
              "path": [
                "salesOpen"
              ]
            }
          ],
          "message": "Ticket sales are closed"
        },
        {
          "kind": "assert",
          "location": "statement.4",
          "sql": "select ?1 as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
              "path": [
                "published"
              ]
            }
          ],
          "message": "Event is not published"
        },
        {
          "kind": "assert",
          "location": "statement.5",
          "sql": "select ((?1 + ?2) <= ?3) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
              "path": [
                "booked"
              ]
            },
            {
              "index": 2,
              "source": "input",
              "name": "seats",
              "path": []
            },
            {
              "index": 3,
              "source": "local",
              "name": "event",
              "path": [
                "capacity"
              ]
            }
          ],
          "message": "Not enough tickets remain"
        },
        {
          "kind": "sql",
          "location": "statement.6",
          "sql": "select (?1 + ?2) as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
              "path": [
                "booked"
              ]
            },
            {
              "index": 2,
              "source": "input",
              "name": "seats",
              "path": []
            }
          ],
          "assign": "updatedBooked",
          "resultCodec": {
            "kind": "scalar",
            "type": "integer"
          },
          "resultShape": "value"
        },
        {
          "kind": "sql",
          "location": "statement.7.create",
          "sql": "insert into \"event_reservation\" (\"id\", \"event_id\", \"event_name\", \"member_email\", \"seats\", \"total_cents\", \"purchased_at\", \"status\") values (?1, ?2, ?3, ?4, ?5, (?6 * ?7), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 'confirmed') returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "event",
              "path": [
                "id"
              ]
            },
            {
              "index": 3,
              "source": "local",
              "name": "event",
              "path": [
                "eventName"
              ]
            },
            {
              "index": 4,
              "source": "input",
              "name": "memberEmail",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "seats",
              "path": []
            },
            {
              "index": 6,
              "source": "local",
              "name": "event",
              "path": [
                "ticketPriceCents"
              ]
            },
            {
              "index": 7,
              "source": "input",
              "name": "seats",
              "path": []
            }
          ],
          "assign": "ticket",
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
                "name": "eventName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberEmail",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "seats",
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
                "name": "purchasedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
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
          "location": "statement.8",
          "sql": "update \"club_event\" set \"booked\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "event",
              "path": [
                "id"
              ]
            },
            {
              "index": 2,
              "source": "local",
              "name": "updatedBooked",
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
                "name": "eventName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "eventCategory",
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
                "name": "venueName",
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
                "name": "endsAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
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
                "name": "booked",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "ticketPriceCents",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "salesOpen",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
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
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.9",
          "event": "EventTicketPurchased",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "eventId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "event",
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
              "name": "ticketId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "ticket",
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
              "name": "memberEmail",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "memberEmail",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "seats",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "seats",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "integer"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.10",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "ticket",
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
      "id": "database-mutation:mutation.club.issue-billing-statement",
      "sourceMutationId": "mutation.club.issue-billing-statement",
      "name": "IssueBillingStatement",
      "transactional": true,
      "inputs": [
        {
          "name": "accountId",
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
          "name": "billingPeriod",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "issuedAt",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "date"
          }
        },
        {
          "name": "dueAt",
          "index": 5,
          "codec": {
            "kind": "scalar",
            "type": "date"
          }
        },
        {
          "name": "amountCents",
          "index": 6,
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
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "accountId",
              "path": []
            }
          ],
          "message": "Member account ID is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 > 0) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "amountCents",
              "path": []
            }
          ],
          "message": "Bill amount must be positive"
        },
        {
          "kind": "query",
          "location": "statement.2",
          "queryId": "query.club.member-account-by-id",
          "arguments": [
            {
              "parameter": "id",
              "source": "input",
              "name": "accountId",
              "path": []
            }
          ],
          "assign": "account",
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
                "name": "memberName",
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
              }
            ]
          }
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"billing_statement\" (\"id\", \"account_id\", \"member_name\", \"member_email\", \"description\", \"billing_period\", \"issued_at\", \"due_at\", \"amount_cents\", \"status\", \"paid_at\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'upcoming', null) returning *",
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
              "name": "accountId",
              "path": []
            },
            {
              "index": 3,
              "source": "local",
              "name": "account",
              "path": [
                "memberName"
              ]
            },
            {
              "index": 4,
              "source": "local",
              "name": "account",
              "path": [
                "email"
              ]
            },
            {
              "index": 5,
              "source": "input",
              "name": "description",
              "path": []
            },
            {
              "index": 6,
              "source": "input",
              "name": "billingPeriod",
              "path": []
            },
            {
              "index": 7,
              "source": "input",
              "name": "issuedAt",
              "path": []
            },
            {
              "index": 8,
              "source": "input",
              "name": "dueAt",
              "path": []
            },
            {
              "index": 9,
              "source": "input",
              "name": "amountCents",
              "path": []
            }
          ],
          "assign": "statement",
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
                "name": "accountId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberEmail",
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
                "name": "billingPeriod",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "issuedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "date"
                }
              },
              {
                "name": "dueAt",
                "codec": {
                  "kind": "scalar",
                  "type": "date"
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
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "paidAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "BillingStatementIssued",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "statement",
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
              "name": "accountId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "accountId",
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
          "location": "statement.5",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "statement",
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
      "id": "database-mutation:mutation.club.pay-billing-statement",
      "sourceMutationId": "mutation.club.pay-billing-statement",
      "name": "PayBillingStatement",
      "transactional": true,
      "inputs": [
        {
          "name": "id",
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
          "queryId": "query.club.billing-statement-by-id",
          "arguments": [
            {
              "parameter": "id",
              "source": "input",
              "name": "id",
              "path": []
            }
          ],
          "assign": "statement",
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
                "name": "accountId",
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
          "sql": "select (?1 <> 'paid') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "statement",
              "path": [
                "status"
              ]
            }
          ],
          "message": "Billing statement is already paid"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"payment\" (\"id\", \"account_id\", \"amount_cents\", \"status\", \"provider_reference\") values (?1, ?2, ?3, 'settled', null) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "statement",
              "path": [
                "accountId"
              ]
            },
            {
              "index": 3,
              "source": "local",
              "name": "statement",
              "path": [
                "amountCents"
              ]
            }
          ],
          "assign": "payment",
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
                "name": "accountId",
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
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "providerReference",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "sql",
          "location": "statement.3",
          "sql": "update \"billing_statement\" set \"status\" = 'paid', \"paid_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "statement",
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
                "name": "accountId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "memberEmail",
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
                "name": "billingPeriod",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "issuedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "date"
                }
              },
              {
                "name": "dueAt",
                "codec": {
                  "kind": "scalar",
                  "type": "date"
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
                "name": "status",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "paidAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "PaymentRecorded",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "accountId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "statement",
                  "path": [
                    "accountId"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "paymentId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "payment",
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
              "name": "amountCents",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "statement",
                  "path": [
                    "amountCents"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "integer"
              }
            }
          ]
        },
        {
          "kind": "outbox",
          "location": "statement.5",
          "event": "BillingStatementPaid",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "statement",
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
              "name": "accountId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "statement",
                  "path": [
                    "accountId"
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
          "location": "statement.6",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "payment",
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
      "id": "database-mutation:mutation.club.add-feed-post",
      "sourceMutationId": "mutation.club.add-feed-post",
      "name": "AddFeedPost",
      "transactional": true,
      "inputs": [
        {
          "name": "headline",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "postCopy",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "authorName",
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
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "headline",
              "path": []
            }
          ],
          "message": "Post headline is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "postCopy",
              "path": []
            }
          ],
          "message": "Post content is required"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"feed_post\" (\"id\", \"headline\", \"post_copy\", \"author_name\", \"published_at\", \"pinned\") values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 0) returning *",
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
              "name": "headline",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "postCopy",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "authorName",
              "path": []
            }
          ],
          "assign": "post",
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
                "name": "headline",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "postCopy",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "authorName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "publishedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "pinned",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "FeedPostPublished",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "post",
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
              "name": "headline",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "headline",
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
              "name": "post",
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
      "id": "database-mutation:mutation.club.submit-membership-application",
      "sourceMutationId": "mutation.club.submit-membership-application",
      "name": "SubmitMembershipApplication",
      "transactional": true,
      "inputs": [
        {
          "name": "applicantName",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "email",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "planName",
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
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "applicantName",
              "path": []
            }
          ],
          "message": "Applicant name is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "email",
              "path": []
            }
          ],
          "message": "Applicant email is required"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (((?1 = 'Founding Household') or (?1 = 'Resident')) or (?1 = 'Non-resident')) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "planName",
              "path": []
            }
          ],
          "message": "Membership plan is invalid"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"membership_application\" (\"id\", \"applicant_name\", \"email\", \"plan_name\", \"status\", \"submitted_at\", \"reviewed_at\", \"reviewed_by\") values (?1, ?2, ?3, ?4, 'pending', strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), null, null) returning *",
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
              "name": "applicantName",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "email",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "planName",
              "path": []
            }
          ],
          "assign": "application",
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
                "name": "applicantName",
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
                "name": "planName",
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
                "name": "submittedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "reviewedAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              },
              {
                "name": "reviewedBy",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "MembershipApplicationSubmitted",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "application",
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
              "name": "email",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "email",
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
          "location": "statement.5",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "application",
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
      "id": "database-mutation:mutation.club.approve-membership-application",
      "sourceMutationId": "mutation.club.approve-membership-application",
      "name": "ApproveMembershipApplication",
      "transactional": true,
      "inputs": [
        {
          "name": "id",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "reviewedBy",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.club.membership-application-by-id",
          "arguments": [
            {
              "parameter": "id",
              "source": "input",
              "name": "id",
              "path": []
            }
          ],
          "assign": "application",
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
                "name": "applicantName",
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
                "name": "planName",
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
                "name": "submittedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "reviewedAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              },
              {
                "name": "reviewedBy",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          }
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 = 'pending') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "application",
              "path": [
                "status"
              ]
            }
          ],
          "message": "Only pending membership applications can be approved"
        },
        {
          "kind": "sql",
          "location": "statement.2",
          "sql": "update \"membership_application\" set \"status\" = 'approved', \"reviewed_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), \"reviewed_by\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "application",
              "path": [
                "id"
              ]
            },
            {
              "index": 2,
              "source": "input",
              "name": "reviewedBy",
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
                "name": "applicantName",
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
                "name": "planName",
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
                "name": "submittedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "reviewedAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              },
              {
                "name": "reviewedBy",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "MembershipApplicationApproved",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "application",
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
              "name": "email",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "application",
                  "path": [
                    "email"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "reviewedBy",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "reviewedBy",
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
      ]
    },
    {
      "id": "database-mutation:mutation.club.reject-membership-application",
      "sourceMutationId": "mutation.club.reject-membership-application",
      "name": "RejectMembershipApplication",
      "transactional": true,
      "inputs": [
        {
          "name": "id",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "reviewedBy",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ],
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.club.membership-application-by-id",
          "arguments": [
            {
              "parameter": "id",
              "source": "input",
              "name": "id",
              "path": []
            }
          ],
          "assign": "application",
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
                "name": "applicantName",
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
                "name": "planName",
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
                "name": "submittedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "reviewedAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              },
              {
                "name": "reviewedBy",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          }
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 = 'pending') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "application",
              "path": [
                "status"
              ]
            }
          ],
          "message": "Only pending membership applications can be rejected"
        },
        {
          "kind": "sql",
          "location": "statement.2",
          "sql": "update \"membership_application\" set \"status\" = 'rejected', \"reviewed_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), \"reviewed_by\" = ?2 where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "application",
              "path": [
                "id"
              ]
            },
            {
              "index": 2,
              "source": "input",
              "name": "reviewedBy",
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
                "name": "applicantName",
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
                "name": "planName",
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
                "name": "submittedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "reviewedAt",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "timestamp"
                  }
                }
              },
              {
                "name": "reviewedBy",
                "codec": {
                  "kind": "nullable",
                  "value": {
                    "kind": "scalar",
                    "type": "string"
                  }
                }
              }
            ]
          },
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.3",
          "event": "MembershipApplicationRejected",
          "maxAttempts": 9,
          "fields": [
            {
              "name": "id",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "application",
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
              "name": "email",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "application",
                  "path": [
                    "email"
                  ]
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "reviewedBy",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "reviewedBy",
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
      ]
    }
  ],
  "outbox": {
    "id": "outbox.club.events",
    "name": "ClubEvents",
    "retries": 8,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;
const schemaSql = "-- Generated from the relational target IR for SQLite. Do not edit.\n\npragma foreign_keys = on;\n\ncreate table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\n\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '9d68f90ad43ee166') on conflict (id) do update set fingerprint = excluded.fingerprint;\n\ncreate table household (\n  id text primary key,\n  name text not null,\n  primary_email text not null\n);\n\nalter table household\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table household\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger household_set_updated_at after update on household\nfor each row when new.updated_at = old.updated_at\nbegin\n  update household set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table membership_plan (\n  id text primary key,\n  name text not null,\n  monthly_fee_cents integer not null,\n  guest_allowance integer not null,\n  active integer not null check (active in (0, 1))\n);\n\nalter table membership_plan\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table membership_plan\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger membership_plan_set_updated_at after update on membership_plan\nfor each row when new.updated_at = old.updated_at\nbegin\n  update membership_plan set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table membership_account (\n  id text primary key,\n  household_id text not null,\n  household_name text not null,\n  member_name text not null,\n  email text not null,\n  plan_name text not null,\n  monthly_fee_cents integer not null,\n  balance_cents integer not null,\n  status text not null,\n  auto_pay integer not null check (auto_pay in (0, 1)),\n  active integer not null check (active in (0, 1)),\n  household_link_id text,\n  constraint membership_account_household_link_fk foreign key (household_link_id) references household (id),\n  constraint membership_account_membership_fee_positive_check check (monthly_fee_cents > 0),\n  constraint membership_account_membership_balance_nonnegative_check check (balance_cents >= 0)\n);\n\nalter table membership_account\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table membership_account\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index membership_account_household_link_idx on membership_account (household_link_id);\n\ncreate trigger membership_account_set_updated_at after update on membership_account\nfor each row when new.updated_at = old.updated_at\nbegin\n  update membership_account set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table family_member (\n  id text primary key,\n  household_id text not null,\n  full_name text not null,\n  relationship text not null,\n  email text not null,\n  active integer not null check (active in (0, 1)),\n  household_link_id text,\n  constraint family_member_household_link_fk foreign key (household_link_id) references household (id)\n);\n\nalter table family_member\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table family_member\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index family_member_household_link_idx on family_member (household_link_id);\n\ncreate trigger family_member_set_updated_at after update on family_member\nfor each row when new.updated_at = old.updated_at\nbegin\n  update family_member set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table payment (\n  id text primary key,\n  account_id text not null,\n  amount_cents integer not null,\n  status text not null,\n  provider_reference text,\n  ledger_account_id text,\n  constraint payment_ledger_account_fk foreign key (ledger_account_id) references membership_account (id),\n  constraint payment_payment_amount_positive_check check (amount_cents > 0)\n);\n\nalter table payment\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table payment\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index payment_ledger_account_idx on payment (ledger_account_id);\n\ncreate trigger payment_set_updated_at after update on payment\nfor each row when new.updated_at = old.updated_at\nbegin\n  update payment set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table billing_statement (\n  id text primary key,\n  account_id text not null,\n  member_name text not null,\n  member_email text not null,\n  description text not null,\n  billing_period text not null,\n  issued_at text not null check (issued_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(issued_at) = issued_at),\n  due_at text not null check (due_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' and date(due_at) = due_at),\n  amount_cents integer not null,\n  status text not null,\n  paid_at text check (paid_at is null or paid_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (paid_at glob '*Z' or paid_at glob '*+[0-9][0-9]:[0-9][0-9]' or paid_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(paid_at) is not null),\n  billed_account_id text,\n  constraint billing_statement_billed_account_fk foreign key (billed_account_id) references membership_account (id),\n  constraint billing_statement_billing_statement_amount_positive_check check (amount_cents > 0)\n);\n\nalter table billing_statement\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table billing_statement\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index billing_statement_billed_account_idx on billing_statement (billed_account_id);\n\ncreate trigger billing_statement_set_updated_at after update on billing_statement\nfor each row when new.updated_at = old.updated_at\nbegin\n  update billing_statement set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table venue (\n  id text primary key,\n  name text not null,\n  capacity integer not null\n);\n\nalter table venue\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table venue\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger venue_set_updated_at after update on venue\nfor each row when new.updated_at = old.updated_at\nbegin\n  update venue set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table club_event (\n  id text primary key,\n  event_name text not null,\n  event_category text not null,\n  description text not null,\n  venue_name text not null,\n  starts_at text not null check (starts_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (starts_at glob '*Z' or starts_at glob '*+[0-9][0-9]:[0-9][0-9]' or starts_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(starts_at) is not null),\n  ends_at text not null check (ends_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (ends_at glob '*Z' or ends_at glob '*+[0-9][0-9]:[0-9][0-9]' or ends_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(ends_at) is not null),\n  capacity integer not null,\n  booked integer not null,\n  ticket_price_cents integer not null,\n  sales_open integer not null check (sales_open in (0, 1)),\n  published integer not null check (published in (0, 1)),\n  venue_id text,\n  constraint club_event_venue_fk foreign key (venue_id) references venue (id),\n  constraint club_event_event_capacity_positive_check check (capacity > 0),\n  constraint club_event_event_ticket_price_nonnegative_check check (ticket_price_cents >= 0)\n);\n\nalter table club_event\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table club_event\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index club_event_venue_idx on club_event (venue_id);\n\ncreate trigger club_event_set_updated_at after update on club_event\nfor each row when new.updated_at = old.updated_at\nbegin\n  update club_event set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table event_reservation (\n  id text primary key,\n  event_id text not null,\n  event_name text not null,\n  member_email text not null,\n  seats integer not null,\n  total_cents integer not null,\n  purchased_at text not null check (purchased_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (purchased_at glob '*Z' or purchased_at glob '*+[0-9][0-9]:[0-9][0-9]' or purchased_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(purchased_at) is not null),\n  status text not null,\n  club_program_id text,\n  constraint event_reservation_club_program_fk foreign key (club_program_id) references club_event (id),\n  constraint event_reservation_reservation_seats_positive_check check (seats > 0)\n);\n\nalter table event_reservation\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table event_reservation\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate index event_reservation_club_program_idx on event_reservation (club_program_id);\n\ncreate trigger event_reservation_set_updated_at after update on event_reservation\nfor each row when new.updated_at = old.updated_at\nbegin\n  update event_reservation set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table feed_post (\n  id text primary key,\n  headline text not null,\n  post_copy text not null,\n  author_name text not null,\n  published_at text not null check (published_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (published_at glob '*Z' or published_at glob '*+[0-9][0-9]:[0-9][0-9]' or published_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(published_at) is not null),\n  pinned integer not null check (pinned in (0, 1))\n);\n\nalter table feed_post\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table feed_post\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger feed_post_set_updated_at after update on feed_post\nfor each row when new.updated_at = old.updated_at\nbegin\n  update feed_post set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table membership_application (\n  id text primary key,\n  applicant_name text not null,\n  email text not null,\n  plan_name text not null,\n  status text not null,\n  submitted_at text not null check (submitted_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (submitted_at glob '*Z' or submitted_at glob '*+[0-9][0-9]:[0-9][0-9]' or submitted_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(submitted_at) is not null),\n  reviewed_at text check (reviewed_at is null or reviewed_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (reviewed_at glob '*Z' or reviewed_at glob '*+[0-9][0-9]:[0-9][0-9]' or reviewed_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(reviewed_at) is not null),\n  reviewed_by text\n);\n\nalter table membership_application\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table membership_application\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger membership_application_set_updated_at after update on membership_application\nfor each row when new.updated_at = old.updated_at\nbegin\n  update membership_application set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\n";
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
