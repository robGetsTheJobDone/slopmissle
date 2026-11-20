// Generated SQLite target. Do not edit.
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = {
  "schemaVersion": 1,
  "applicationId": "app.ember",
  "persistenceId": "persistence.ember",
  "schemaFingerprint": "2d82737eca42cc6a",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.ember.profile",
      "sourceEntityId": "entity.ember.profile",
      "name": "Profile",
      "table": "profile",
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
            "name": "displayName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "age",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "city",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "craft",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "bio",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "photoUrl",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "rank",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "likesYou",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          },
          {
            "name": "verdict",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "decidedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "displayName",
          "column": "display_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "age",
          "column": "age",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "city",
          "column": "city",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "craft",
          "column": "craft",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "bio",
          "column": "bio",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "photoUrl",
          "column": "photo_url",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "rank",
          "column": "rank",
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "required": true
        },
        {
          "name": "likesYou",
          "column": "likes_you",
          "codec": {
            "kind": "scalar",
            "type": "boolean"
          },
          "required": true
        },
        {
          "name": "verdict",
          "column": "verdict",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "decidedAt",
          "column": "decided_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.ember.message",
      "sourceEntityId": "entity.ember.message",
      "name": "Message",
      "table": "message",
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
            "name": "withName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "author",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "body",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "sentAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "withName",
          "column": "with_name",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "author",
          "column": "author",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "body",
          "column": "body",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "sentAt",
          "column": "sent_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    }
  ],
  "queries": [
    {
      "id": "database-query:query.ember.deck",
      "sourceQueryId": "query.ember.deck",
      "name": "Deck",
      "sql": "select \"profile\".\"id\" as \"id\", \"profile\".\"display_name\" as \"display_name\", \"profile\".\"age\" as \"age\", \"profile\".\"city\" as \"city\", \"profile\".\"craft\" as \"craft\", \"profile\".\"bio\" as \"bio\", \"profile\".\"photo_url\" as \"photo_url\"\nfrom \"profile\" as \"profile\"\nwhere (\"profile\".\"verdict\" = 'unseen')\norder by \"profile\".\"rank\" asc\nlimit (?1 + 1)\noffset ?2;",
      "parameters": [
        {
          "name": "limit",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 1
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
            "name": "displayName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "age",
            "codec": {
              "kind": "scalar",
              "type": "integer"
            }
          },
          {
            "name": "city",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "craft",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "bio",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "photoUrl",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          }
        ]
      },
      "dependencies": [
        "entity.ember.profile"
      ],
      "statementName": "slopmissle_sqlite_query_ember_deck",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.ember.sparks",
      "sourceQueryId": "query.ember.sparks",
      "name": "Sparks",
      "sql": "select \"profile\".\"id\" as \"id\", \"profile\".\"display_name\" as \"display_name\", \"profile\".\"city\" as \"city\", \"profile\".\"craft\" as \"craft\", \"profile\".\"photo_url\" as \"photo_url\", \"profile\".\"decided_at\" as \"sparked_at\"\nfrom \"profile\" as \"profile\"\nwhere ((\"profile\".\"likes_you\" = 1) and ((\"profile\".\"verdict\" = 'like') or (\"profile\".\"verdict\" = 'superLike')))\norder by \"profile\".\"decided_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "displayName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "city",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "craft",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "photoUrl",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "sparkedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.ember.profile",
        "function.is-like"
      ],
      "statementName": "slopmissle_sqlite_query_ember_sparks",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.ember.chat",
      "sourceQueryId": "query.ember.chat",
      "name": "Chat",
      "sql": "select \"message\".\"id\" as \"id\", \"message\".\"with_name\" as \"with_name\", \"message\".\"author\" as \"author\", \"message\".\"body\" as \"body\", \"message\".\"sent_at\" as \"sent_at\"\nfrom \"message\" as \"message\"\norder by \"message\".\"sent_at\" asc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "withName",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "author",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "body",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "sentAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.ember.message"
      ],
      "statementName": "slopmissle_sqlite_query_ember_chat",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.ember.last-decided",
      "sourceQueryId": "query.ember.last-decided",
      "name": "LastDecided",
      "sql": "select \"profile\".\"id\" as \"id\"\nfrom \"profile\" as \"profile\"\nwhere (\"profile\".\"verdict\" <> 'unseen')\norder by \"profile\".\"decided_at\" desc\nlimit max(min(1, 1), 0);",
      "parameters": [],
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
          }
        ]
      },
      "dependencies": [
        "entity.ember.profile"
      ],
      "statementName": "slopmissle_sqlite_query_ember_last_decided"
    },
    {
      "id": "database-query:query.ember.everyone",
      "sourceQueryId": "query.ember.everyone",
      "name": "Everyone",
      "sql": "select \"profile\".\"id\" as \"id\"\nfrom \"profile\" as \"profile\";",
      "parameters": [],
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
          }
        ]
      },
      "dependencies": [
        "entity.ember.profile"
      ],
      "statementName": "slopmissle_sqlite_query_ember_everyone"
    },
    {
      "id": "database-query:query.ember.signal",
      "sourceQueryId": "query.ember.signal",
      "name": "Signal",
      "sql": "select \"profile\".\"likes_you\" as \"likes_you\"\nfrom \"profile\" as \"profile\"\nwhere (\"profile\".\"id\" = ?1)\nlimit 1;",
      "parameters": [
        {
          "name": "profileId",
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
            "name": "likesYou",
            "codec": {
              "kind": "scalar",
              "type": "boolean"
            }
          }
        ]
      },
      "dependencies": [
        "entity.ember.profile"
      ],
      "statementName": "slopmissle_sqlite_query_ember_signal"
    }
  ],
  "mutations": [
    {
      "id": "database-mutation:mutation.ember.invite-crowd",
      "sourceMutationId": "mutation.ember.invite-crowd",
      "name": "InviteCrowd",
      "transactional": true,
      "inputs": [],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.ember.everyone",
          "arguments": [],
          "assign": "crowd",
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
              "name": "crowd",
              "path": [
                "count"
              ]
            }
          ],
          "message": "The crowd is already here"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Mara', 29, 'Lisbon', 'Ceramicist', 'Wheel-thrown mugs, cold-water swims, and a strict no-small-talk policy after 10pm.', 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=720&h=900&fit=crop&crop=faces&q=80', 1, 1, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.3.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Theo', 31, 'Porto', 'Sound designer', 'I record rain for a living. Will absolutely make you a playlist too early.', 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=720&h=900&fit=crop&crop=faces&q=80', 2, 0, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.4.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Inès', 27, 'Marseille', 'Pastry chef', 'Croissants at 4am, naps at 2pm. Looking for someone who orders dessert first.', 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=720&h=900&fit=crop&crop=faces&q=80', 3, 1, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.5.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Jonah', 33, 'Berlin', 'Bike mechanic', 'Fixes anything with two wheels. Slow mornings, fast descents, terrible puns.', 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=720&h=900&fit=crop&crop=faces&q=80', 4, 1, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.6.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Sofia', 30, 'Barcelona', 'Marine biologist', 'Counts octopuses for science. Will explain bioluminescence on the first date.', 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=720&h=900&fit=crop&crop=faces&q=80', 5, 0, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.7.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Kai', 28, 'Copenhagen', 'Furniture maker', 'Dovetails, sourdough, and sauna. My love language is building you a shelf.', 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=720&h=900&fit=crop&crop=faces&q=80', 6, 1, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.8.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Noor', 26, 'Amsterdam', 'Illustrator', 'Draws strangers on trains. Museum sprinter, canal dawdler, dumpling completist.', 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=720&h=900&fit=crop&crop=faces&q=80', 7, 0, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.9.create",
          "sql": "insert into \"profile\" (\"id\", \"display_name\", \"age\", \"city\", \"craft\", \"bio\", \"photo_url\", \"rank\", \"likes_you\", \"verdict\", \"decided_at\") values (?1, 'Luca', 32, 'Milan', 'Espresso roaster', 'Up before the city. Ask me about beans at your own risk.', 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=720&h=900&fit=crop&crop=faces&q=80', 8, 1, 'unseen', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "$generatedId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "location": "statement.10",
          "event": "CrowdArrived",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "count",
              "sql": "select 8 as \"value\"",
              "parameters": [],
              "resultCodec": {
                "kind": "scalar",
                "type": "integer"
              }
            }
          ]
        },
        {
          "kind": "return",
          "location": "statement.11",
          "sql": "select 'ready' as \"value\"",
          "parameters": [],
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          }
        }
      ]
    },
    {
      "id": "database-mutation:mutation.ember.decide",
      "sourceMutationId": "mutation.ember.decide",
      "name": "Decide",
      "transactional": true,
      "inputs": [
        {
          "name": "profileId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "verdict",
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
      "dependencies": [
        "function.is-like"
      ],
      "steps": [
        {
          "kind": "assert",
          "location": "statement.0",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "profileId",
              "path": []
            }
          ],
          "message": "Pick someone first"
        },
        {
          "kind": "sql",
          "location": "statement.1",
          "sql": "update \"profile\" set \"verdict\" = ?2, \"decided_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "profileId",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "verdict",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "kind": "query",
          "location": "statement.2",
          "queryId": "query.ember.signal",
          "arguments": [
            {
              "parameter": "profileId",
              "source": "input",
              "name": "profileId",
              "path": []
            }
          ],
          "assign": "them",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              }
            ]
          }
        },
        {
          "kind": "if",
          "location": "statement.3",
          "sql": "select (((?1 = 'like') or (?1 = 'superLike')) and ?2) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "verdict",
              "path": []
            },
            {
              "index": 2,
              "source": "local",
              "name": "them",
              "path": [
                "likesYou"
              ]
            }
          ],
          "then": [
            {
              "kind": "outbox",
              "location": "statement.3.then.0",
              "event": "Sparked",
              "maxAttempts": 5,
              "fields": [
                {
                  "name": "profileId",
                  "sql": "select ?1 as \"value\"",
                  "parameters": [
                    {
                      "index": 1,
                      "source": "input",
                      "name": "profileId",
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
          "otherwise": []
        },
        {
          "kind": "outbox",
          "location": "statement.4",
          "event": "Swiped",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "profileId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "profileId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "verdict",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "verdict",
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
              "source": "input",
              "name": "profileId",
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
      "id": "database-mutation:mutation.ember.rewind",
      "sourceMutationId": "mutation.ember.rewind",
      "name": "Rewind",
      "transactional": true,
      "inputs": [],
      "resultCodec": {
        "kind": "scalar",
        "type": "string"
      },
      "dependencies": [],
      "steps": [
        {
          "kind": "query",
          "location": "statement.0",
          "queryId": "query.ember.last-decided",
          "arguments": [],
          "assign": "last",
          "resultCodec": {
            "kind": "object",
            "fields": [
              {
                "name": "id",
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
          "location": "statement.1",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "last",
              "path": [
                "id"
              ]
            }
          ],
          "assign": "lastId",
          "resultCodec": {
            "kind": "scalar",
            "type": "string"
          },
          "resultShape": "value"
        },
        {
          "kind": "sql",
          "location": "statement.2",
          "sql": "update \"profile\" set \"verdict\" = 'unseen', \"decided_at\" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where \"id\" = ?1 returning *",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "lastId",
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
                "name": "displayName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "age",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "city",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "craft",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "bio",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "photoUrl",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "rank",
                "codec": {
                  "kind": "scalar",
                  "type": "integer"
                }
              },
              {
                "name": "likesYou",
                "codec": {
                  "kind": "scalar",
                  "type": "boolean"
                }
              },
              {
                "name": "verdict",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "decidedAt",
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
          "event": "Swiped",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "profileId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "local",
                  "name": "lastId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "verdict",
              "sql": "select 'unseen' as \"value\"",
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
          "location": "statement.4",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "lastId",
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
      "id": "database-mutation:mutation.ember.send-message",
      "sourceMutationId": "mutation.ember.send-message",
      "name": "SendMessage",
      "transactional": true,
      "inputs": [
        {
          "name": "withName",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "body",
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
              "name": "withName",
              "path": []
            }
          ],
          "message": "Who is this for?"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "body",
              "path": []
            }
          ],
          "message": "Say something first"
        },
        {
          "kind": "sql",
          "location": "statement.2.create",
          "sql": "insert into \"message\" (\"id\", \"with_name\", \"author\", \"body\", \"sent_at\") values (?1, ?2, 'You', ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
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
              "name": "withName",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "body",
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
                "name": "withName",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "author",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "body",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "sentAt",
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
          "event": "MessageSent",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "withName",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "withName",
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
    }
  ],
  "outbox": {
    "id": "outbox.ember.events",
    "name": "EmberEvents",
    "retries": 4,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;
const schemaSql = "-- Generated from the relational target IR for SQLite. Do not edit.\n\npragma foreign_keys = on;\n\ncreate table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\n\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', '2d82737eca42cc6a') on conflict (id) do update set fingerprint = excluded.fingerprint;\n\ncreate table profile (\n  id text primary key,\n  display_name text not null,\n  age integer not null,\n  city text not null,\n  craft text not null,\n  bio text not null,\n  photo_url text not null,\n  rank integer not null,\n  likes_you integer not null check (likes_you in (0, 1)),\n  verdict text not null,\n  decided_at text not null check (decided_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (decided_at glob '*Z' or decided_at glob '*+[0-9][0-9]:[0-9][0-9]' or decided_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(decided_at) is not null),\n  constraint profile_adults_only_check check (age > 17)\n);\n\nalter table profile\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table profile\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger profile_set_updated_at after update on profile\nfor each row when new.updated_at = old.updated_at\nbegin\n  update profile set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table message (\n  id text primary key,\n  with_name text not null,\n  author text not null,\n  body text not null,\n  sent_at text not null check (sent_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (sent_at glob '*Z' or sent_at glob '*+[0-9][0-9]:[0-9][0-9]' or sent_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(sent_at) is not null)\n);\n\nalter table message\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table message\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger message_set_updated_at after update on message\nfor each row when new.updated_at = old.updated_at\nbegin\n  update message set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\n";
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
