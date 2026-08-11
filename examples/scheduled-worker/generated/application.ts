// Generated from the semantic application IR. Do not edit.

export interface Principal {
  id: string;
  roles: string[];
}

export interface AuthorizationContext {
  relatedResources?: globalThis.Record<string, globalThis.Record<string, unknown>>;
  [key: string]: unknown;
}

export interface QueryAuthorization {
  principal: Principal;
  permission: string;
  predicate: unknown;
}

export interface ApplicationAuditInvocation {
  policy: string;
  action: string;
  actorId: string;
  subjectType: string;
  subjectId: string;
  input: Readonly<globalThis.Record<string, unknown>>;
}

export interface ApplicationRuntime {
  authorize(principal: Principal, capability: string): Promise<void>;
  authorizeResource(principal: Principal, permission: string, resource: globalThis.Record<string, unknown>, context?: AuthorizationContext): Promise<void>;
  loadAuthorizationResource(entity: string, key: unknown): Promise<globalThis.Record<string, unknown>>;
  audit<TResult>(invocation: ApplicationAuditInvocation, authorize: () => void | Promise<void>, mutate: () => TResult | Promise<TResult>): Promise<TResult>;
  query<TResult>(
    query: string,
    descriptor: unknown,
    parameters: globalThis.Record<string, unknown>,
    authorization?: QueryAuthorization,
  ): Promise<TResult>;
  transaction<TResult>(
    persistence: string,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
  create<TEntity>(entity: string, values: globalThis.Record<string, unknown>): Promise<TEntity>;
  update<TEntity>(
    entity: string,
    key: unknown,
    changes: globalThis.Record<string, unknown>,
  ): Promise<TEntity>;
  delete(entity: string, key: unknown): Promise<void>;
  invoke<TResult>(
    integration: string,
    operation: string,
    input: globalThis.Record<string, unknown>,
  ): Promise<TResult>;
  aggregate(operation: string, value: unknown): unknown;
  emit<TEvent extends object>(
    event: string,
    payload: TEvent,
  ): Promise<void>;
}

export interface Principal {
  memberships?: Array<{ role: string; resourceId: string }>;
}

export const applicationAuthorization = {
  "schemaVersion": 1,
  "defaultEffect": "deny",
  "relationships": [],
  "permissions": [],
  "operations": [],
  "visibilityPredicates": []
} as const;

export const applicationAuthentication = null;

export type AuthenticationProviderName = never;
export type PasswordAuthenticationProviderName = never;
export type OidcAuthenticationProviderName = never;

export const applicationAssets = [] as const;
export const applicationBlobStores = [] as const;
export const applicationAssetManifest = {
  "definitions": [],
  "stores": [],
  "bindings": []
} as const;

export type ApplicationAssetName = never;

export const applicationQueryCacheManifest = {
  "caches": []
} as const;

export const applicationKeyValueStores = [
  {
    "id": "key-value-store.runtime-state",
    "name": "RuntimeState",
    "kind": "keyValueStore",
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
] as const;
export const applicationRateLimits = [] as const;
export const applicationIdempotencyPolicies = [
  {
    "id": "idempotency-policy.scheduled-sweep",
    "name": "ScheduledSweep",
    "kind": "idempotencyPolicy",
    "namespace": "scheduled",
    "requirement": "required",
    "retentionSeconds": 604800,
    "targetId": "job.sweep-expired",
    "targetName": "SweepExpired"
  }
] as const;
export const applicationWebhooks = [] as const;
export const applicationAudits = [] as const;
export const applicationSearchIndexes = [] as const;
export const applicationVectorIndexes = [] as const;

export type ApplicationAgentName = never;
export const applicationAgents = [] as const;
export const applicationAgentHandoffs = [] as const;
export const applicationProcesses = [] as const;
export const applicationConsistencyPolicies = [] as const;
export const applicationSagas = [] as const;
export const applicationEvolution = [] as const;
export const applicationSyncPolicies = [] as const;
export const applicationCollaborationPolicies = [] as const;
export const applicationSpecifications = [] as const;
export const applicationObservability = [] as const;
export const applicationPerformanceBudgets = [] as const;
export const applicationDataGovernance = [] as const;

export interface SweepRecord {
  id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  occurrenceId: string;
}

export type sweepExpiredHandler = () => Promise<boolean>;
export interface ExternHandlers { sweepExpired(): Promise<boolean>; }

export const sweepExpiredJob = {
  execution: "background",
  handler: "sweepExpired",
  calls: [],
  retry: { retries: 2, backoff: "exponential" },
} as const;

export const expirySweepWorkflow = {
  trigger: "EveryHour",
  steps: ["SweepExpired"],
  failurePolicy: "halt",
} as const;

export const everyHourSchedule = {
  timing: "cron",
  expression: "0 * * * *",
  timezone: "America/Sao_Paulo",
  missedRuns: "latest",
  overlap: "skip",
  workflow: "ExpirySweep",
} as const;

export const productionRuntimeDeployment = {
  environment: "production",
  bindings: [],
} as const;

