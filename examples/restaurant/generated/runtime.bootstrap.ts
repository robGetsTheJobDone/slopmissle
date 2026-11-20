// Generated from a target-specific runtime assembly. Do not edit.
import { createRuntimeFeatureFlagSnapshot, resolveEnvironmentConfiguration } from "@slopmissle/runtime";
import type { AssetStorageAdapter, KeyValueAdapter as RuntimeKeyValueAdapter, QueryCacheAdapter as RuntimeQueryCacheAdapter, RuntimeFeatureFlagContext, RuntimeFeatureFlagProvider, RuntimeSchedulerAdapter } from "@slopmissle/runtime";


export const runtimeAssemblyManifest = {
  "schemaVersion": 1,
  "target": {
    "name": "Production"
  },
  "persistence": {
    "id": "persistence.primary",
    "name": "PrimaryStore",
    "dialect": "postgres",
    "consistency": "transactional",
    "operations": [
      "query",
      "transaction",
      "update"
    ]
  },
  "deployment": {
    "id": "deployment.production-runtime",
    "name": "ProductionRuntime",
    "environment": "production"
  },
  "integrations": [
    {
      "id": "integration.notification-gateway",
      "name": "NotificationGateway",
      "operations": [
        "notifyRestaurantSubscribers"
      ],
      "configurationKey": "NOTIFICATION_ENDPOINT"
    }
  ],
  "blobAdapters": [
    {
      "id": "blob-adapter.production-media",
      "name": "ProductionMedia",
      "storeId": "blob-store.media-store",
      "storeName": "MediaStore",
      "protocol": "s3",
      "regionConfigurationKey": "S3_REGION",
      "bucketConfigurationKey": "S3_BUCKET",
      "accessKeyConfigurationKey": "S3_ACCESS_KEY_ID",
      "secretKeyConfigurationKey": "S3_SECRET_ACCESS_KEY",
      "forcePathStyle": false,
      "capabilities": [
        "checksums",
        "versioning",
        "directUpload",
        "directDownload"
      ]
    }
  ],
  "cacheAdapters": [
    {
      "id": "cache-adapter.production-restaurant",
      "name": "ProductionRestaurantCache",
      "cacheId": "query-cache.restaurant-search",
      "cacheName": "RestaurantSearchCache",
      "queryId": "query.restaurant.search",
      "queryName": "SearchRestaurants",
      "protocol": "redis",
      "urlConfigurationKey": "REDIS_URL",
      "namespace": "bistro-production",
      "keyFields": [
        "search",
        "limit",
        "offset"
      ],
      "ttlSeconds": 60,
      "staleWhileRevalidateSeconds": 30,
      "stampede": "singleFlight",
      "invalidationEvents": [
        "RestaurantActiveChanged"
      ]
    }
  ],
  "keyValueAdapters": [
    {
      "id": "key-value-adapter.production-runtime-state",
      "name": "ProductionRuntimeState",
      "storeId": "key-value-store.runtime-state",
      "storeName": "RuntimeState",
      "protocol": "redis",
      "urlConfigurationKey": "REDIS_URL",
      "prefix": "bistro-production-state",
      "namespaces": [
        "idempotency",
        "rateLimits",
        "webhookReplay"
      ],
      "durability": "recoverable",
      "operations": [
        "get",
        "set",
        "delete",
        "setIfAbsent",
        "compareAndSet",
        "increment",
        "ttl"
      ]
    }
  ],
  "rateLimits": [
    {
      "id": "rate-limit.restaurant-search",
      "name": "RestaurantSearchLimit",
      "targetId": "query.restaurant.search",
      "targetName": "SearchRestaurants",
      "targetKind": "query",
      "storeId": "key-value-store.runtime-state",
      "namespace": "rateLimits",
      "key": "principal",
      "permits": 60,
      "windowSeconds": 60,
      "burst": 20,
      "unavailable": "deny"
    }
  ],
  "idempotencyPolicies": [
    {
      "id": "idempotency-policy.restaurant-toggle",
      "name": "RestaurantToggleIdempotency",
      "targetId": "action.restaurant.toggle-active",
      "targetName": "ToggleRestaurantActive",
      "targetKind": "action",
      "storeId": "key-value-store.runtime-state",
      "namespace": "idempotency",
      "requirement": "required",
      "retentionSeconds": 86400
    }
  ],
  "webhooks": [
    {
      "id": "webhook.restaurant-status-outbound",
      "name": "RestaurantStatusOutbound",
      "direction": "sends",
      "events": [
        "RestaurantActiveChanged"
      ],
      "signing": "hmacSha256",
      "secretConfigurationKeys": [
        "RESTAURANT_WEBHOOK_SECRET",
        "RESTAURANT_WEBHOOK_PREVIOUS_SECRET"
      ],
      "endpointConfigurationKey": "RESTAURANT_WEBHOOK_ENDPOINT",
      "retries": 8,
      "backoff": "exponential",
      "timeoutSeconds": 10,
      "deadLetter": true
    },
    {
      "id": "webhook.partner-status-inbound",
      "name": "PartnerStatusInbound",
      "direction": "receives",
      "events": [
        "RestaurantActiveChanged"
      ],
      "signing": "hmacSha256",
      "secretConfigurationKeys": [
        "PARTNER_WEBHOOK_SECRET",
        "PARTNER_WEBHOOK_PREVIOUS_SECRET"
      ],
      "replayWindowSeconds": 300,
      "replayStoreId": "key-value-store.runtime-state",
      "replayNamespace": "webhookReplay"
    }
  ],
  "audits": [
    {
      "id": "audit.restaurant-administration",
      "name": "RestaurantAdministration",
      "mutations": [
        "SetRestaurantActive"
      ],
      "actor": "principal",
      "subjectInput": "id",
      "retentionSeconds": 220752000,
      "redactInputs": [],
      "captureInput": true,
      "captureResult": false,
      "unavailable": "deny"
    }
  ],
  "searchIndexes": [
    {
      "id": "search-index.restaurant",
      "name": "RestaurantSearchProjection",
      "sourceId": "entity.restaurant",
      "source": "Restaurant",
      "documentId": "id",
      "fields": [
        {
          "name": "name",
          "type": "text",
          "capabilities": [
            "searchable",
            "stored"
          ]
        },
        {
          "name": "capacity",
          "type": "integer",
          "capabilities": [
            "filterable",
            "sortable",
            "stored"
          ]
        },
        {
          "name": "active",
          "type": "boolean",
          "capabilities": [
            "filterable",
            "stored"
          ]
        }
      ],
      "refreshEvents": [
        "RestaurantActiveChanged"
      ],
      "consistency": "eventual",
      "adapter": {
        "id": "search-adapter.production-restaurant",
        "name": "ProductionRestaurantSearch",
        "protocol": "opensearch",
        "urlConfigurationKey": "OPENSEARCH_URL",
        "indexPrefix": "bistro-production",
        "authentication": "basic",
        "usernameConfigurationKey": "OPENSEARCH_USERNAME",
        "passwordConfigurationKey": "OPENSEARCH_PASSWORD"
      }
    }
  ],
  "vectorIndexes": [
    {
      "id": "vector-index.restaurant",
      "name": "RestaurantMeaning",
      "sourceId": "entity.restaurant",
      "source": "Restaurant",
      "documentId": "id",
      "inputFields": [
        "name"
      ],
      "dimensions": 3,
      "metric": "cosine",
      "metadataFields": [
        "active",
        "capacity"
      ],
      "refreshEvents": [
        "RestaurantActiveChanged"
      ],
      "consistency": "eventual",
      "embedding": {
        "id": "embedding-provider.production-restaurant",
        "name": "ProductionRestaurantEmbeddings",
        "protocol": "openai",
        "model": "text-embedding-3-small",
        "dimensions": 3,
        "urlConfigurationKey": "EMBEDDING_URL",
        "authentication": "apiKey",
        "apiKeyConfigurationKey": "EMBEDDING_API_KEY"
      },
      "adapter": {
        "id": "vector-adapter.production-restaurant",
        "name": "ProductionRestaurantVectors",
        "protocol": "pgvector",
        "urlConfigurationKey": "DATABASE_URL",
        "namespace": "bistro-production",
        "authentication": "none"
      }
    }
  ],
  "outbox": {
    "id": "outbox.primary.events",
    "name": "PrimaryEvents",
    "persistenceId": "persistence.primary",
    "retries": 4,
    "backoff": "exponential",
    "events": [
      {
        "id": "event.restaurant.active-changed",
        "name": "RestaurantActiveChanged",
        "workflows": [
          "RestaurantStatusPropagation"
        ],
        "subscriptions": [
          "RestaurantUpdates"
        ],
        "webhooks": [
          "RestaurantStatusOutbound",
          "PartnerStatusInbound"
        ],
        "searchIndexes": [
          "RestaurantSearchProjection"
        ]
      }
    ]
  },
  "featureFlags": [],
  "configurations": [
    {
      "id": "configuration.legacy.notification_endpoint",
      "name": "NOTIFICATION_ENDPOINT",
      "environmentKey": "NOTIFICATION_ENDPOINT",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.s3_region",
      "name": "S3_REGION",
      "environmentKey": "S3_REGION",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.s3_bucket",
      "name": "S3_BUCKET",
      "environmentKey": "S3_BUCKET",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.s3_access_key_id",
      "name": "S3_ACCESS_KEY_ID",
      "environmentKey": "S3_ACCESS_KEY_ID",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.s3_secret_access_key",
      "name": "S3_SECRET_ACCESS_KEY",
      "environmentKey": "S3_SECRET_ACCESS_KEY",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.redis_url",
      "name": "REDIS_URL",
      "environmentKey": "REDIS_URL",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.opensearch_url",
      "name": "OPENSEARCH_URL",
      "environmentKey": "OPENSEARCH_URL",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.opensearch_username",
      "name": "OPENSEARCH_USERNAME",
      "environmentKey": "OPENSEARCH_USERNAME",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.opensearch_password",
      "name": "OPENSEARCH_PASSWORD",
      "environmentKey": "OPENSEARCH_PASSWORD",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.embedding_url",
      "name": "EMBEDDING_URL",
      "environmentKey": "EMBEDDING_URL",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.embedding_api_key",
      "name": "EMBEDDING_API_KEY",
      "environmentKey": "EMBEDDING_API_KEY",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.database_url",
      "name": "DATABASE_URL",
      "environmentKey": "DATABASE_URL",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.restaurant_webhook_secret",
      "name": "RESTAURANT_WEBHOOK_SECRET",
      "environmentKey": "RESTAURANT_WEBHOOK_SECRET",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.restaurant_webhook_previous_secret",
      "name": "RESTAURANT_WEBHOOK_PREVIOUS_SECRET",
      "environmentKey": "RESTAURANT_WEBHOOK_PREVIOUS_SECRET",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.restaurant_webhook_endpoint",
      "name": "RESTAURANT_WEBHOOK_ENDPOINT",
      "environmentKey": "RESTAURANT_WEBHOOK_ENDPOINT",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.partner_webhook_secret",
      "name": "PARTNER_WEBHOOK_SECRET",
      "environmentKey": "PARTNER_WEBHOOK_SECRET",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.legacy.partner_webhook_previous_secret",
      "name": "PARTNER_WEBHOOK_PREVIOUS_SECRET",
      "environmentKey": "PARTNER_WEBHOOK_PREVIOUS_SECRET",
      "valueKind": "string",
      "secret": false,
      "required": true,
      "environmentScopes": []
    }
  ],
  "configurationKeys": [
    "NOTIFICATION_ENDPOINT",
    "S3_REGION",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "REDIS_URL",
    "OPENSEARCH_URL",
    "OPENSEARCH_USERNAME",
    "OPENSEARCH_PASSWORD",
    "EMBEDDING_URL",
    "EMBEDDING_API_KEY",
    "DATABASE_URL",
    "RESTAURANT_WEBHOOK_SECRET",
    "RESTAURANT_WEBHOOK_PREVIOUS_SECRET",
    "RESTAURANT_WEBHOOK_ENDPOINT",
    "PARTNER_WEBHOOK_SECRET",
    "PARTNER_WEBHOOK_PREVIOUS_SECRET"
  ]
} as const;

export interface RuntimePersistenceAdapter {
  query<TResult>(request: { query: string; descriptor: unknown; parameters: Record<string, unknown>; authorization?: { principal: { id: string; roles: string[]; memberships?: Array<{ role: string; resourceId: string }> }; permission: string; predicate: unknown } }): Promise<TResult>;
  transaction<TResult>(work: () => Promise<TResult>): Promise<TResult>;
  update<TEntity>(entity: string, key: unknown, changes: Record<string, unknown>): Promise<TEntity>;
  enqueueOutbox(event: string, payload: unknown, options?: { id?: string; maxAttempts?: number; occurredAt?: Date }): Promise<string>;
}

export interface RuntimeIntegrationAdapters {
    "NotificationGateway": {
      "notifyRestaurantSubscribers"(input: unknown): Promise<unknown>;
    };
}

export type RuntimeBlobAdapter = AssetStorageAdapter;

export interface RuntimeBlobAdapters {
    "MediaStore": RuntimeBlobAdapter;
}

export interface RuntimeCacheAdapters {
    "RestaurantSearchCache": RuntimeQueryCacheAdapter;
}

export interface RuntimeKeyValueAdapters {
    "RuntimeState": RuntimeKeyValueAdapter;
}

export interface RuntimeConfiguration {
  "NOTIFICATION_ENDPOINT": string;
  "S3_REGION": string;
  "S3_BUCKET": string;
  "S3_ACCESS_KEY_ID": string;
  "S3_SECRET_ACCESS_KEY": string;
  "REDIS_URL": string;
  "OPENSEARCH_URL": string;
  "OPENSEARCH_USERNAME": string;
  "OPENSEARCH_PASSWORD": string;
  "EMBEDDING_URL": string;
  "EMBEDDING_API_KEY": string;
  "DATABASE_URL": string;
  "RESTAURANT_WEBHOOK_SECRET": string;
  "RESTAURANT_WEBHOOK_PREVIOUS_SECRET": string;
  "RESTAURANT_WEBHOOK_ENDPOINT": string;
  "PARTNER_WEBHOOK_SECRET": string;
  "PARTNER_WEBHOOK_PREVIOUS_SECRET": string;
}

export interface RuntimeFeatureFlags {

}

export async function resolveRuntimeFeatureFlags(
  provider: RuntimeFeatureFlagProvider,
  context: RuntimeFeatureFlagContext,
): Promise<RuntimeFeatureFlags> {
  const snapshot = await createRuntimeFeatureFlagSnapshot(runtimeAssemblyManifest.featureFlags, provider, context);
  return snapshot.values as unknown as RuntimeFeatureFlags;
}

export interface RuntimeBootstrapInput {
  adapters: {
    persistence: RuntimePersistenceAdapter;
    integrations: RuntimeIntegrationAdapters;
    blobs: RuntimeBlobAdapters;
    caches: RuntimeCacheAdapters;
    keyValues: RuntimeKeyValueAdapters;

  };
  configuration: RuntimeConfiguration;
}



function requireRecord(
  value: unknown,
  path: string,
): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`Missing runtime object: ${path}`);
  }
}

function requireMethod(
  value: Record<string, unknown>,
  method: string,
  path: string,
): void {
  if (typeof value[method] !== "function") {
    throw new Error(`Missing runtime adapter method: ${path}.${method}`);
  }
}

function requireConfiguration(
  configuration: Record<string, unknown>,
  key: string,
  expectedType: "string" | "number" | "boolean",
): void {
  if (typeof configuration[key] !== expectedType || (expectedType === "string" && configuration[key] === "")) {
    throw new Error(`Missing runtime configuration value: ${key}`);
  }
}

export function resolveRuntimeEnvironment(
  environment: Readonly<Record<string, string | undefined>>,
): RuntimeConfiguration {
  return resolveEnvironmentConfiguration(runtimeAssemblyManifest.configurations, environment) as unknown as RuntimeConfiguration;
}

export function validateRuntimeBootstrap(
  candidate: unknown,
): asserts candidate is RuntimeBootstrapInput {
  requireRecord(candidate, "runtime");
  requireRecord(candidate.adapters, "adapters");
  requireRecord(candidate.adapters.persistence, "adapters.persistence");
  requireRecord(candidate.adapters.integrations, "adapters.integrations");
  requireRecord(candidate.adapters.blobs, "adapters.blobs");
  requireRecord(candidate.adapters.caches, "adapters.caches");
  requireRecord(candidate.adapters.keyValues, "adapters.keyValues");

  requireRecord(candidate.configuration, "configuration");
  const input = candidate as unknown as {
    adapters: {
      persistence: Record<string, unknown>;
      integrations: Record<string, Record<string, unknown>>;
      blobs: Record<string, Record<string, unknown>>;
      caches: Record<string, Record<string, unknown>>;
      keyValues: Record<string, Record<string, unknown>>;

    };
    configuration: Record<string, unknown>;
  };
  requireMethod(input.adapters.persistence, "query", "adapters.persistence");
  requireMethod(input.adapters.persistence, "transaction", "adapters.persistence");
  requireMethod(input.adapters.persistence, "update", "adapters.persistence");
  requireMethod(input.adapters.persistence, "enqueueOutbox", "adapters.persistence");
  requireRecord(input.adapters.integrations["NotificationGateway"], "adapters.integrations.NotificationGateway");
  requireMethod(input.adapters.integrations["NotificationGateway"], "notifyRestaurantSubscribers", "adapters.integrations.NotificationGateway");
  requireRecord(input.adapters.blobs["MediaStore"], "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "beginUpload", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "completeUpload", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "abortUpload", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "getMetadata", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "createDownloadGrant", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "recordScan", "adapters.blobs.MediaStore");
  requireMethod(input.adapters.blobs["MediaStore"], "delete", "adapters.blobs.MediaStore");
  requireRecord(input.adapters.caches["RestaurantSearchCache"], "adapters.caches.RestaurantSearchCache");
  requireMethod(input.adapters.caches["RestaurantSearchCache"], "read", "adapters.caches.RestaurantSearchCache");
  requireMethod(input.adapters.caches["RestaurantSearchCache"], "write", "adapters.caches.RestaurantSearchCache");
  requireMethod(input.adapters.caches["RestaurantSearchCache"], "invalidate", "adapters.caches.RestaurantSearchCache");
  requireRecord(input.adapters.keyValues["RuntimeState"], "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "get", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "set", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "delete", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "setIfAbsent", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "compareAndSet", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "increment", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "ttl", "adapters.keyValues.RuntimeState");

  requireConfiguration(input.configuration, "NOTIFICATION_ENDPOINT", "string");
  requireConfiguration(input.configuration, "S3_REGION", "string");
  requireConfiguration(input.configuration, "S3_BUCKET", "string");
  requireConfiguration(input.configuration, "S3_ACCESS_KEY_ID", "string");
  requireConfiguration(input.configuration, "S3_SECRET_ACCESS_KEY", "string");
  requireConfiguration(input.configuration, "REDIS_URL", "string");
  requireConfiguration(input.configuration, "OPENSEARCH_URL", "string");
  requireConfiguration(input.configuration, "OPENSEARCH_USERNAME", "string");
  requireConfiguration(input.configuration, "OPENSEARCH_PASSWORD", "string");
  requireConfiguration(input.configuration, "EMBEDDING_URL", "string");
  requireConfiguration(input.configuration, "EMBEDDING_API_KEY", "string");
  requireConfiguration(input.configuration, "DATABASE_URL", "string");
  requireConfiguration(input.configuration, "RESTAURANT_WEBHOOK_SECRET", "string");
  requireConfiguration(input.configuration, "RESTAURANT_WEBHOOK_PREVIOUS_SECRET", "string");
  requireConfiguration(input.configuration, "RESTAURANT_WEBHOOK_ENDPOINT", "string");
  requireConfiguration(input.configuration, "PARTNER_WEBHOOK_SECRET", "string");
  requireConfiguration(input.configuration, "PARTNER_WEBHOOK_PREVIOUS_SECRET", "string");
}

export function bootstrapRuntime(candidate: unknown): RuntimeBootstrapInput {
  validateRuntimeBootstrap(candidate);
  return candidate;
}

