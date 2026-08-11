// Generated Slopmissle SQLite database bootstrap. Do not edit.
import { DatabaseSync } from "node:sqlite";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = {
  "schemaVersion": 1,
  "applicationId": "app.outbox-worker",
  "persistenceId": "persistence.main-store",
  "schemaFingerprint": "fcfd677571cd1059",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.outbox-record",
      "sourceEntityId": "entity.outbox-record",
      "name": "OutboxRecord",
      "table": "outbox_record",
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
            "name": "value",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "value",
          "column": "value",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        }
      ]
    }
  ],
  "queries": [],
  "mutations": [
    {
      "id": "database-mutation:mutation.update-record",
      "sourceMutationId": "mutation.update-record",
      "name": "UpdateRecord",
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
          "name": "value",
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
          "kind": "sql",
          "location": "statement.0",
          "sql": "update \"outbox_record\" set \"value\" = ?2 where \"id\" = ?1 returning *",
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
              "name": "value",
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
                "name": "value",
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
          "event": "RecordChanged",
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
            }
          ]
        }
      ]
    }
  ],
  "outbox": {
    "id": "outbox.durable-events",
    "name": "DurableEvents",
    "retries": 8,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;

export async function createDatabaseBootstrap(options: {
  path?: string;
  onQuery?: (event: { statement: string; durationMs: number; rowCount?: number; error?: string }) => void;
} = {}) {
  const path = options.path ?? process.env["DATABASE_PATH"];
  if (!path) throw new Error("Missing SQLite database path (DATABASE_PATH)");
  const database = new DatabaseSync(path);
  const persistence = createSqliteDatabaseAdapter({ client: database, plan: databasePlan, ...(options.onQuery ? { onQuery: options.onQuery } : {}) });
  try {
    await persistence.verifySchema();
  } catch (error) {
    database.close();
    throw error;
  }
  const outbox = databasePlan.outbox
    ? await createSqliteOutboxAdapter({
        client: database,
        maxAttempts: databasePlan.outbox.retries + 1,
        backoff: databasePlan.outbox.backoff,
      })
    : undefined;
  return {
    persistence,
    ...(outbox ? { outbox } : {}),
    health: () => persistence.health(),
    close: async () => { await outbox?.close(); database.close(); },
  };
}
