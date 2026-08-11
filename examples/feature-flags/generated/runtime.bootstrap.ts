// Generated from a target-specific runtime assembly. Do not edit.
import { createRuntimeFeatureFlagSnapshot, resolveEnvironmentConfiguration } from "@slopmissle/runtime";
import type { AssetStorageAdapter, KeyValueAdapter as RuntimeKeyValueAdapter, QueryCacheAdapter as RuntimeQueryCacheAdapter, RuntimeFeatureFlagContext, RuntimeFeatureFlagProvider, RuntimeSchedulerAdapter } from "@slopmissle/runtime";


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
  "integrations": [],
  "blobAdapters": [],
  "cacheAdapters": [],
  "keyValueAdapters": [],
  "rateLimits": [],
  "idempotencyPolicies": [],
  "webhooks": [],
  "audits": [],
  "searchIndexes": [],
  "vectorIndexes": [],
  "featureFlags": [
    {
      "id": "feature-flag.new-restaurant-search",
      "name": "NewRestaurantSearch",
      "valueKind": "boolean",
      "defaultValue": true,
      "environments": {
        "staging": true,
        "production": true
      },
      "rolloutPercentage": 10,
      "targeting": "tenant",
      "whenUnavailable": "useDefault"
    },
    {
      "id": "feature-flag.search-variant",
      "name": "SearchVariant",
      "valueKind": "string",
      "defaultValue": "classic",
      "environments": {
        "production": "semantic"
      },
      "rolloutPercentage": 100,
      "targeting": "global",
      "whenUnavailable": "fail"
    }
  ],
  "configurations": [],
  "configurationKeys": []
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

}

export interface RuntimeConfiguration {

}

export interface RuntimeFeatureFlags {
  "NewRestaurantSearch": boolean;
  "SearchVariant": string;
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




  requireRecord(candidate.configuration, "configuration");
  const input = candidate as unknown as {
    adapters: {
      persistence: Record<string, unknown>;
      integrations: Record<string, Record<string, unknown>>;




    };
    configuration: Record<string, unknown>;
  };








}

export function bootstrapRuntime(candidate: unknown): RuntimeBootstrapInput {
  validateRuntimeBootstrap(candidate);
  return candidate;
}

