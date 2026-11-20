// Generated SQLite target. Do not edit.
import { existsSync, mkdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { dirname, resolve } from "node:path";
import { createSqliteDatabaseAdapter } from "@slopmissle/sqlite";
import { createSqliteOutboxAdapter } from "@slopmissle/outbox-sqlite";
import type { DatabasePlanManifest } from "@slopmissle/relational";

const databasePlan = {
  "schemaVersion": 1,
  "applicationId": "app.kindred",
  "persistenceId": "persistence.kindred",
  "schemaFingerprint": "c4faf10078a78634",
  "dialect": "sqlite",
  "entities": [
    {
      "id": "database-entity:entity.kindred.profile",
      "sourceEntityId": "entity.kindred.profile",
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
            "name": "joinedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "lastSeenAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          },
          {
            "name": "handle",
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
          "name": "joinedAt",
          "column": "joined_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "lastSeenAt",
          "column": "last_seen_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        },
        {
          "name": "handle",
          "column": "handle",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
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
      "id": "database-entity:entity.kindred.swipe",
      "sourceEntityId": "entity.kindred.swipe",
      "name": "Swipe",
      "table": "swipe",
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
            "name": "swiperHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "candidateHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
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
            "name": "swipedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "fields": [
        {
          "name": "swiperHandle",
          "column": "swiper_handle",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "candidateHandle",
          "column": "candidate_handle",
          "codec": {
            "kind": "scalar",
            "type": "string"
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
          "name": "swipedAt",
          "column": "swiped_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
          },
          "required": true
        }
      ]
    },
    {
      "id": "database-entity:entity.kindred.match",
      "sourceEntityId": "entity.kindred.match",
      "name": "Match",
      "table": "match",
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
            "name": "firstHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "secondHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "matchedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
          "name": "firstHandle",
          "column": "first_handle",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "secondHandle",
          "column": "second_handle",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "matchedAt",
          "column": "matched_at",
          "codec": {
            "kind": "scalar",
            "type": "timestamp"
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
      "id": "database-entity:entity.kindred.message",
      "sourceEntityId": "entity.kindred.message",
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
            "name": "matchId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "senderHandle",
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
          "name": "matchId",
          "column": "match_id",
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "required": true
        },
        {
          "name": "senderHandle",
          "column": "sender_handle",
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
      "id": "database-query:query.kindred.discover",
      "sourceQueryId": "query.kindred.discover",
      "name": "DiscoverProfiles",
      "sql": "select \"profile\".\"id\" as \"id\", \"profile\".\"handle\" as \"handle\", \"profile\".\"display_name\" as \"display_name\", \"profile\".\"age\" as \"age\", \"profile\".\"city\" as \"city\", \"profile\".\"bio\" as \"bio\", \"profile\".\"photo_url\" as \"photo_url\"\nfrom \"profile\" as \"profile\"\nwhere ((\"profile\".\"active\" = 1) and (\"profile\".\"handle\" <> ?1))\norder by \"profile\".\"display_name\" asc\nlimit (?2 + 1)\noffset ?3;",
      "parameters": [
        {
          "name": "viewerHandle",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "defaultValue": "alex"
        },
        {
          "name": "limit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 20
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
            "name": "handle",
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
        "entity.kindred.profile"
      ],
      "statementName": "slopmissle_sqlite_query_kindred_discover",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.kindred.reciprocal",
      "sourceQueryId": "query.kindred.reciprocal",
      "name": "ReciprocalLikes",
      "sql": "select \"swipe\".\"id\" as \"id\"\nfrom \"swipe\" as \"swipe\"\nwhere (((\"swipe\".\"swiper_handle\" = ?2) and (\"swipe\".\"candidate_handle\" = ?1)) and ((\"swipe\".\"verdict\" = 'like') or (\"swipe\".\"verdict\" = 'superLike')));",
      "parameters": [
        {
          "name": "swiperHandle",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "candidateHandle",
          "index": 2,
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
          }
        ]
      },
      "dependencies": [
        "entity.kindred.swipe",
        "function.is-positive-swipe"
      ],
      "statementName": "slopmissle_sqlite_query_kindred_reciprocal"
    },
    {
      "id": "database-query:query.kindred.matches",
      "sourceQueryId": "query.kindred.matches",
      "name": "ListMatches",
      "sql": "select \"match\".\"id\" as \"id\", \"match\".\"first_handle\" as \"first_handle\", \"match\".\"second_handle\" as \"second_handle\", \"match\".\"matched_at\" as \"matched_at\", \"match\".\"active\" as \"active\"\nfrom \"match\" as \"match\"\nwhere ((\"match\".\"active\" = 1) and ((\"match\".\"first_handle\" = ?1) or (\"match\".\"second_handle\" = ?1)))\norder by \"match\".\"matched_at\" desc\nlimit (?2 + 1)\noffset ?3;",
      "parameters": [
        {
          "name": "participant",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "defaultValue": "alex"
        },
        {
          "name": "limit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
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
            "name": "firstHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "secondHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "matchedAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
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
        "entity.kindred.match"
      ],
      "statementName": "slopmissle_sqlite_query_kindred_matches",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.kindred.swipes",
      "sourceQueryId": "query.kindred.swipes",
      "name": "ListSwipes",
      "sql": "select \"swipe\".\"id\" as \"id\", \"swipe\".\"swiper_handle\" as \"swiper_handle\", \"swipe\".\"candidate_handle\" as \"candidate_handle\", \"swipe\".\"verdict\" as \"verdict\", \"swipe\".\"swiped_at\" as \"created_at\"\nfrom \"swipe\" as \"swipe\"\norder by \"swipe\".\"swiped_at\" desc\nlimit (?1 + 1)\noffset ?2;",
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
            "name": "swiperHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "candidateHandle",
            "codec": {
              "kind": "scalar",
              "type": "string"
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
            "name": "createdAt",
            "codec": {
              "kind": "scalar",
              "type": "timestamp"
            }
          }
        ]
      },
      "dependencies": [
        "entity.kindred.swipe"
      ],
      "statementName": "slopmissle_sqlite_query_kindred_swipes",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    },
    {
      "id": "database-query:query.kindred.messages",
      "sourceQueryId": "query.kindred.messages",
      "name": "ListMessages",
      "sql": "select \"message\".\"id\" as \"id\", \"message\".\"match_id\" as \"match_id\", \"message\".\"sender_handle\" as \"sender_handle\", \"message\".\"body\" as \"body\", \"message\".\"sent_at\" as \"sent_at\"\nfrom \"message\" as \"message\"\nwhere (\"message\".\"match_id\" = ?1)\norder by \"message\".\"sent_at\" asc\nlimit (?2 + 1)\noffset ?3;",
      "parameters": [
        {
          "name": "matchId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          },
          "defaultValue": "demo-match"
        },
        {
          "name": "limit",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          },
          "defaultValue": 50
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
            "name": "matchId",
            "codec": {
              "kind": "scalar",
              "type": "string"
            }
          },
          {
            "name": "senderHandle",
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
        "entity.kindred.message"
      ],
      "statementName": "slopmissle_sqlite_query_kindred_messages",
      "page": {
        "limitParameter": "limit",
        "offsetParameter": "offset"
      }
    }
  ],
  "mutations": [
    {
      "id": "database-mutation:mutation.kindred.create-profile",
      "sourceMutationId": "mutation.kindred.create-profile",
      "name": "CreateProfile",
      "transactional": true,
      "inputs": [
        {
          "name": "handle",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "displayName",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "age",
          "index": 3,
          "codec": {
            "kind": "scalar",
            "type": "integer"
          }
        },
        {
          "name": "city",
          "index": 4,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "bio",
          "index": 5,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "photoUrl",
          "index": 6,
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
              "name": "handle",
              "path": []
            }
          ],
          "message": "Handle is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "displayName",
              "path": []
            }
          ],
          "message": "Display name is required"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 > 17) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "age",
              "path": []
            }
          ],
          "message": "Kindred is for adults"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"profile\" (\"id\", \"handle\", \"display_name\", \"age\", \"city\", \"bio\", \"photo_url\", \"active\", \"joined_at\", \"last_seen_at\") values (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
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
              "name": "handle",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "displayName",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "age",
              "path": []
            },
            {
              "index": 5,
              "source": "input",
              "name": "city",
              "path": []
            },
            {
              "index": 6,
              "source": "input",
              "name": "bio",
              "path": []
            },
            {
              "index": 7,
              "source": "input",
              "name": "photoUrl",
              "path": []
            }
          ],
          "assign": "profile",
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
                "name": "joinedAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "lastSeenAt",
                "codec": {
                  "kind": "scalar",
                  "type": "timestamp"
                }
              },
              {
                "name": "handle",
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
          "event": "ProfilesChanged",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "handle",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "handle",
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
              "name": "profile",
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
      "id": "database-mutation:mutation.kindred.submit-swipe",
      "sourceMutationId": "mutation.kindred.submit-swipe",
      "name": "SubmitSwipe",
      "transactional": true,
      "inputs": [
        {
          "name": "swiperHandle",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "candidateHandle",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "verdict",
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
      "dependencies": [
        "function.is-positive-swipe"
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
              "name": "swiperHandle",
              "path": []
            }
          ],
          "message": "Swiper handle is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "candidateHandle",
              "path": []
            }
          ],
          "message": "Candidate handle is required"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 <> ?2) as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "swiperHandle",
              "path": []
            },
            {
              "index": 2,
              "source": "input",
              "name": "candidateHandle",
              "path": []
            }
          ],
          "message": "You cannot swipe yourself"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"swipe\" (\"id\", \"swiper_handle\", \"candidate_handle\", \"verdict\", \"swiped_at\") values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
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
              "name": "swiperHandle",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "candidateHandle",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "verdict",
              "path": []
            }
          ],
          "assign": "recorded",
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
                "name": "swiperHandle",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "candidateHandle",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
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
                "name": "swipedAt",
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
          "location": "statement.4",
          "queryId": "query.kindred.reciprocal",
          "arguments": [
            {
              "parameter": "swiperHandle",
              "source": "input",
              "name": "swiperHandle",
              "path": []
            },
            {
              "parameter": "candidateHandle",
              "source": "input",
              "name": "candidateHandle",
              "path": []
            }
          ],
          "assign": "reciprocal",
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
          "kind": "if",
          "location": "statement.5",
          "sql": "select (((?1 = 'like') or (?1 = 'superLike')) and (?2 > 0)) as \"ok\"",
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
              "name": "reciprocal",
              "path": [
                "count"
              ]
            }
          ],
          "then": [
            {
              "kind": "sql",
              "location": "statement.5.then.0.create",
              "sql": "insert into \"match\" (\"id\", \"first_handle\", \"second_handle\", \"matched_at\", \"active\") values (?1, ?2, ?3, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), 1) returning *",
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
                  "name": "swiperHandle",
                  "path": []
                },
                {
                  "index": 3,
                  "source": "input",
                  "name": "candidateHandle",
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
                    "name": "firstHandle",
                    "codec": {
                      "kind": "scalar",
                      "type": "string"
                    }
                  },
                  {
                    "name": "secondHandle",
                    "codec": {
                      "kind": "scalar",
                      "type": "string"
                    }
                  },
                  {
                    "name": "matchedAt",
                    "codec": {
                      "kind": "scalar",
                      "type": "timestamp"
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
              "location": "statement.5.then.1",
              "event": "MatchOpened",
              "maxAttempts": 5,
              "fields": [
                {
                  "name": "firstHandle",
                  "sql": "select ?1 as \"value\"",
                  "parameters": [
                    {
                      "index": 1,
                      "source": "input",
                      "name": "swiperHandle",
                      "path": []
                    }
                  ],
                  "resultCodec": {
                    "kind": "scalar",
                    "type": "string"
                  }
                },
                {
                  "name": "secondHandle",
                  "sql": "select ?1 as \"value\"",
                  "parameters": [
                    {
                      "index": 1,
                      "source": "input",
                      "name": "candidateHandle",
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
          "location": "statement.6",
          "event": "SwipeRecorded",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "swiperHandle",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "swiperHandle",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "candidateHandle",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "candidateHandle",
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
          "location": "statement.7",
          "sql": "select ?1 as \"value\"",
          "parameters": [
            {
              "index": 1,
              "source": "local",
              "name": "recorded",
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
      "id": "database-mutation:mutation.kindred.send-message",
      "sourceMutationId": "mutation.kindred.send-message",
      "name": "SendMessage",
      "transactional": true,
      "inputs": [
        {
          "name": "matchId",
          "index": 1,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "senderHandle",
          "index": 2,
          "codec": {
            "kind": "scalar",
            "type": "string"
          }
        },
        {
          "name": "body",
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
              "name": "matchId",
              "path": []
            }
          ],
          "message": "Match is required"
        },
        {
          "kind": "assert",
          "location": "statement.1",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "senderHandle",
              "path": []
            }
          ],
          "message": "Sender is required"
        },
        {
          "kind": "assert",
          "location": "statement.2",
          "sql": "select (?1 <> '') as \"ok\"",
          "parameters": [
            {
              "index": 1,
              "source": "input",
              "name": "body",
              "path": []
            }
          ],
          "message": "Message cannot be empty"
        },
        {
          "kind": "sql",
          "location": "statement.3.create",
          "sql": "insert into \"message\" (\"id\", \"match_id\", \"sender_handle\", \"body\", \"sent_at\") values (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) returning *",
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
              "name": "matchId",
              "path": []
            },
            {
              "index": 3,
              "source": "input",
              "name": "senderHandle",
              "path": []
            },
            {
              "index": 4,
              "source": "input",
              "name": "body",
              "path": []
            }
          ],
          "assign": "message",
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
                "name": "matchId",
                "codec": {
                  "kind": "scalar",
                  "type": "string"
                }
              },
              {
                "name": "senderHandle",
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
          "location": "statement.4",
          "event": "MessageSent",
          "maxAttempts": 5,
          "fields": [
            {
              "name": "matchId",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "matchId",
                  "path": []
                }
              ],
              "resultCodec": {
                "kind": "scalar",
                "type": "string"
              }
            },
            {
              "name": "senderHandle",
              "sql": "select ?1 as \"value\"",
              "parameters": [
                {
                  "index": 1,
                  "source": "input",
                  "name": "senderHandle",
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
              "name": "message",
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
    "id": "outbox.kindred.events",
    "name": "KindredEvents",
    "retries": 4,
    "backoff": "exponential"
  },
  "externFunctions": []
} as DatabasePlanManifest;
const schemaSql = "-- Generated from the relational target IR for SQLite. Do not edit.\n\npragma foreign_keys = on;\n\ncreate table if not exists slopmissle_app_schema_metadata (id text primary key, fingerprint text not null);\n\ninsert into slopmissle_app_schema_metadata (id, fingerprint) values ('application', 'c4faf10078a78634') on conflict (id) do update set fingerprint = excluded.fingerprint;\n\ncreate table profile (\n  id text primary key,\n  joined_at text not null check (joined_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (joined_at glob '*Z' or joined_at glob '*+[0-9][0-9]:[0-9][0-9]' or joined_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(joined_at) is not null),\n  last_seen_at text not null check (last_seen_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (last_seen_at glob '*Z' or last_seen_at glob '*+[0-9][0-9]:[0-9][0-9]' or last_seen_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(last_seen_at) is not null),\n  handle text not null,\n  display_name text not null,\n  age integer not null,\n  city text not null,\n  bio text not null,\n  photo_url text not null,\n  active integer not null check (active in (0, 1)),\n  constraint profile_profile_age_check check (age > 17)\n);\n\nalter table profile\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table profile\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger profile_set_updated_at after update on profile\nfor each row when new.updated_at = old.updated_at\nbegin\n  update profile set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table swipe (\n  id text primary key,\n  swiper_handle text not null,\n  candidate_handle text not null,\n  verdict text not null,\n  swiped_at text not null check (swiped_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (swiped_at glob '*Z' or swiped_at glob '*+[0-9][0-9]:[0-9][0-9]' or swiped_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(swiped_at) is not null)\n);\n\nalter table swipe\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table swipe\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger swipe_set_updated_at after update on swipe\nfor each row when new.updated_at = old.updated_at\nbegin\n  update swipe set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table match (\n  id text primary key,\n  first_handle text not null,\n  second_handle text not null,\n  matched_at text not null check (matched_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (matched_at glob '*Z' or matched_at glob '*+[0-9][0-9]:[0-9][0-9]' or matched_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(matched_at) is not null),\n  active integer not null check (active in (0, 1))\n);\n\nalter table match\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table match\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger match_set_updated_at after update on match\nfor each row when new.updated_at = old.updated_at\nbegin\n  update match set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\ncreate table message (\n  id text primary key,\n  match_id text not null,\n  sender_handle text not null,\n  body text not null,\n  sent_at text not null check (sent_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (sent_at glob '*Z' or sent_at glob '*+[0-9][0-9]:[0-9][0-9]' or sent_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(sent_at) is not null)\n);\n\nalter table message\nadd column created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (created_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (created_at glob '*Z' or created_at glob '*+[0-9][0-9]:[0-9][0-9]' or created_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(created_at) is not null);\n\nalter table message\nadd column updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) check (updated_at glob '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]T*' and (updated_at glob '*Z' or updated_at glob '*+[0-9][0-9]:[0-9][0-9]' or updated_at glob '*-[0-9][0-9]:[0-9][0-9]') and datetime(updated_at) is not null);\n\ncreate trigger message_set_updated_at after update on message\nfor each row when new.updated_at = old.updated_at\nbegin\n  update message set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') where rowid = new.rowid;\nend;\n\n";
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
