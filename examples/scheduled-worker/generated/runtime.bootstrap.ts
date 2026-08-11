// Generated from a target-specific runtime assembly. Do not edit.
import { createRuntimeFeatureFlagSnapshot, resolveEnvironmentConfiguration } from "@slopmissle/runtime";
import type { AssetStorageAdapter, KeyValueAdapter as RuntimeKeyValueAdapter, QueryCacheAdapter as RuntimeQueryCacheAdapter, RuntimeFeatureFlagContext, RuntimeFeatureFlagProvider, RuntimeSchedulerAdapter } from "@slopmissle/runtime";
import { createPostgresSchedulerAdapter as createConfiguredSchedulerAdapter } from "@slopmissle/scheduler-postgres";

export const runtimeAssemblyManifest = {
  "schemaVersion": 1,
  "target": {
    "name": "Production"
  },
  "persistence": {
    "id": "persistence.main-store",
    "name": "MainStore",
    "dialect": "postgres",
    "consistency": "transactional",
    "operations": []
  },
  "deployment": {
    "id": "deployment.production-runtime",
    "name": "ProductionRuntime",
    "environment": "production"
  },
  "integrations": [],
  "blobAdapters": [],
  "cacheAdapters": [],
  "keyValueAdapters": [
    {
      "id": "key-value-adapter.runtime-redis",
      "name": "RuntimeRedis",
      "storeId": "key-value-store.runtime-state",
      "storeName": "RuntimeState",
      "protocol": "redis",
      "urlConfigurationKey": "REDIS_URL",
      "prefix": "scheduled-worker",
      "namespaces": [
        "scheduled"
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
  "schedulerAdapter": {
    "id": "scheduler-adapter.durable-scheduler",
    "name": "DurableScheduler",
    "protocol": "postgres",
    "connectionConfigurationKey": "DATABASE_URL",
    "pollIntervalMs": 1000,
    "leaseMs": 300000,
    "batchSize": 32
  },
  "rateLimits": [],
  "idempotencyPolicies": [
    {
      "id": "idempotency-policy.scheduled-sweep",
      "name": "ScheduledSweep",
      "targetId": "job.sweep-expired",
      "targetName": "SweepExpired",
      "targetKind": "job",
      "storeId": "key-value-store.runtime-state",
      "namespace": "scheduled",
      "requirement": "required",
      "retentionSeconds": 604800
    }
  ],
  "webhooks": [],
  "audits": [],
  "searchIndexes": [],
  "vectorIndexes": [],
  "schedules": [
    {
      "id": "schedule.every-hour",
      "name": "EveryHour",
      "timing": "cron",
      "expression": "0 * * * *",
      "timezone": "America/Sao_Paulo",
      "missedRuns": "latest",
      "overlap": "skip",
      "workflowId": "workflow.expiry-sweep",
      "jobs": [
        "SweepExpired"
      ],
      "failurePolicy": "halt"
    }
  ],
  "featureFlags": [],
  "configurations": [
    {
      "id": "configuration.redis-url",
      "name": "RedisUrl",
      "environmentKey": "REDIS_URL",
      "valueKind": "url",
      "secret": true,
      "required": true,
      "environmentScopes": []
    },
    {
      "id": "configuration.database-url",
      "name": "DatabaseUrl",
      "environmentKey": "DATABASE_URL",
      "valueKind": "url",
      "secret": true,
      "required": true,
      "environmentScopes": []
    }
  ],
  "configurationKeys": [
    "REDIS_URL",
    "DATABASE_URL"
  ]
} as const;

export interface RuntimePersistenceAdapter {

}

export interface RuntimeIntegrationAdapters {

}

export type RuntimeBlobAdapter = AssetStorageAdapter;

export interface RuntimeBlobAdapters {

}

export interface RuntimeCacheAdapters {

}

export interface RuntimeKeyValueAdapters {
    "RuntimeState": RuntimeKeyValueAdapter;
}

export interface RuntimeConfiguration {
  "REDIS_URL": string;
  "DATABASE_URL": string;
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


    keyValues: RuntimeKeyValueAdapters;
    scheduler: RuntimeSchedulerAdapter;
  };
  configuration: RuntimeConfiguration;
}

export interface RuntimeSchedulerFactoryOptions {
  instanceId?: string;
  initializeSchema?: boolean;
  onError?: (error: Error) => void;
}

export interface RuntimeBootstrapFactoryInput {
  adapters: Omit<RuntimeBootstrapInput["adapters"], "scheduler">;
  configuration: RuntimeConfiguration;
  scheduler?: RuntimeSchedulerFactoryOptions;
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


  requireRecord(candidate.adapters.keyValues, "adapters.keyValues");
  requireRecord(candidate.adapters.scheduler, "adapters.scheduler");
  requireRecord(candidate.configuration, "configuration");
  const input = candidate as unknown as {
    adapters: {
      persistence: Record<string, unknown>;
      integrations: Record<string, Record<string, unknown>>;


      keyValues: Record<string, Record<string, unknown>>;
      scheduler: Record<string, unknown>;
    };
    configuration: Record<string, unknown>;
  };





  requireRecord(input.adapters.keyValues["RuntimeState"], "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "get", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "set", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "delete", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "setIfAbsent", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "compareAndSet", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "increment", "adapters.keyValues.RuntimeState");
  requireMethod(input.adapters.keyValues["RuntimeState"], "ttl", "adapters.keyValues.RuntimeState");
["register", "start", "health", "drain", "stop"].forEach((method) => requireMethod(input.adapters.scheduler, method, "adapters.scheduler"));
  requireConfiguration(input.configuration, "REDIS_URL", "string");
  requireConfiguration(input.configuration, "DATABASE_URL", "string");
}

export function bootstrapRuntime(candidate: unknown): RuntimeBootstrapInput {
  validateRuntimeBootstrap(candidate);
  return candidate;
}

export async function createRuntimeBootstrap(
  input: RuntimeBootstrapFactoryInput,
): Promise<RuntimeBootstrapInput> {
  const schedulerOptions = input.scheduler;
  const scheduler = await createConfiguredSchedulerAdapter({
    connectionString: input.configuration["DATABASE_URL"],
    pollIntervalMs: 1000,
    leaseMs: 300000,
    batchSize: 32,
    ...(schedulerOptions?.instanceId === undefined ? {} : { instanceId: schedulerOptions.instanceId }),
    ...(schedulerOptions?.initializeSchema === undefined ? {} : { initializeSchema: schedulerOptions.initializeSchema }),
    ...(schedulerOptions?.onError === undefined ? {} : { onError: schedulerOptions.onError }),
  });
  const runtime: RuntimeBootstrapInput = {
    adapters: { ...input.adapters, scheduler },
    configuration: input.configuration,
  };
  validateRuntimeBootstrap(runtime);
  return runtime;
}

