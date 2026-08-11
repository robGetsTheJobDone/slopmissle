// Generated SQLite target. Do not edit.
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = {
  "schemaVersion": 1,
  "applicationId": "app.local-bistro",
  "persistenceId": "persistence.local",
  "schemaFingerprint": "6cd8a6f3cea4cf0f",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.restaurant",
      "sourceEntityId": "entity.restaurant",
      "name": "Restaurant",
      "table": "restaurant",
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
          "name": "capacity",
          "column": "capacity",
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
    }
  ],
  "queries": [
    {
      "id": "database-query:query.restaurant.list",
      "sourceQueryId": "query.restaurant.list",
      "name": "ListRestaurants",
      "sql": "select \"restaurant\".\"id\" as \"id\", \"restaurant\".\"name\" as \"name\", \"restaurant\".\"capacity\" as \"capacity\", \"restaurant\".\"active\" as \"active\"\nfrom \"restaurant\" as \"restaurant\"\norder by \"restaurant\".\"name\" asc\nlimit (?1 + 1)\noffset ?2;",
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
        "entity.restaurant"
      ],
      "statementName": "slopmissle_sqlite_query_restaurant_list",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    }
  ],
  "mutations": [
    {
      "id": "database-mutation:mutation.restaurant.add",
      "sourceMutationId": "mutation.restaurant.add",
      "name": "AddRestaurant",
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
          "name": "capacity",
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
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "name",
              "path": []
            }
          ],
          "message": "Restaurant name is required"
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
          "message": "Restaurant capacity must be positive"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"restaurant\" (\"id\", \"name\", \"capacity\", \"active\") values (?1, ?2, ?3, 1) returning *",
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
              "name": "capacity",
              "path": []
            }
          ],
          "assign": "restaurant",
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
                "name": "capacity",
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
          "resultShape": "row"
        },
        {
          "kind": "return",
          "location": "statement.3",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "restaurant",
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
      "id": "database-mutation:mutation.restaurant.set-active",
      "sourceMutationId": "mutation.restaurant.set-active",
      "name": "SetRestaurantActive",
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
          "name": "active",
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
          "sql": "update \"restaurant\" set \"active\" = ?2 where \"id\" = ?1 returning *",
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
              "name": "active",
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
                "name": "capacity",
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
          "resultShape": "row"
        },
        {
          "kind": "outbox",
          "location": "statement.1",
          "event": "RestaurantActiveChanged",
          "maxAttempts": 5,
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
              "name": "active",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "active",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "boolean"
              }
            }
          ]
        }
      ]
    }
  ],
  "outbox": {
    "id": "outbox.local-events",
    "name": "LocalEvents",
    "retries": 4,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;
const schemaSql = "-- Generated from the relational target IR for SQLite. Do not edit.\n\npragma foreign_keys = on;\n\ncreate table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\n\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '6cd8a6f3cea4cf0f') on conflict (id) do update set fingerprint = excluded.fingerprint;\n\ncreate table restaurant (\n  id text primary key,\n  name text not null,\n  capacity integer not null,\n  active integer not null check (active in (0, 1)),\n  constraint restaurant_restaurant_capacity_positive_check check (capacity > 0)\n);\n\nalter table restaurant\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table restaurant\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger restaurant_set_updated_at after update on restaurant\nfor each row when new.updated_at = old.updated_at\nbegin\n  update restaurant set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\n";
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
  
  return {
    persistence,
    location,
    ...(events ? { events } : {}),
    
    close: async () => { if (events) await events.close(); database.close(); },
  };
}
