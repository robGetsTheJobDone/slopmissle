import { z } from "zod";
import { namedNodeShape } from "../base.js";
import { irIdSchema } from "../base.js";
import { typeExpressionSchema } from "./domain.js";

export const runtimeStubKinds = [] as const;

export const runtimeStubNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.enum(runtimeStubKinds),
});

export const persistenceNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("persistence"),
  consistency: z.literal("transactional"),
});

export const jobNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("job"),
  handlerId: irIdSchema.optional(),
  handler: z.string().min(1).optional(),
  execution: z.literal("background"),
  retry: z.object({
    retries: z.number().int().nonnegative(),
    backoff: z.enum(["fixed", "exponential"]),
  }),
});

export const integrationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("integration"),
  operations: z.array(z.object({
    name: z.string().min(1),
    parameters: z.array(z.object({ name: z.string().min(1), valueType: typeExpressionSchema })),
    resultType: typeExpressionSchema,
    legacy: z.boolean().optional(),
  })).min(1),
});

export const externHandlerNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("externHandler"),
  parameters: z.array(z.object({ name: z.string().min(1), valueType: typeExpressionSchema })),
  resultType: typeExpressionSchema,
});

export const externFunctionNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("externFunction"),
  parameters: z.array(z.object({ name: z.string().min(1), valueType: typeExpressionSchema })),
  resultType: typeExpressionSchema,
  purity: z.enum(["pure", "readonly"]),
  determinism: z.enum(["deterministic", "nondeterministic"]),
});

export type ExternFunctionDeclaration = z.infer<typeof externFunctionNodeSchema>;
export type ExternHandlerDeclaration = z.infer<typeof externHandlerNodeSchema>;
export type ExternDeclaration =
  | ExternFunctionDeclaration
  | ExternHandlerDeclaration;

export const scheduleNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("schedule"),
  timing: z.enum(["cron", "interval"]),
  expression: z.string().min(1),
  timezone: z.string().min(1),
  missedRuns: z.enum(["skip", "latest", "all"]),
  overlap: z.enum(["skip", "queue"]),
});

export const configurationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("configuration"),
  valueKind: z.enum(["string", "boolean", "integer", "url", "duration"]),
  environmentKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  secret: z.boolean(),
  required: z.boolean(),
  defaultValue: z.union([z.string(), z.number(), z.boolean()]).optional(),
  environmentScopes: z.array(z.string().min(1)).default([]),
});

export const featureFlagNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("featureFlag"),
  valueKind: z.enum(["boolean", "string", "integer"]),
  defaultValue: z.union([z.string(), z.number(), z.boolean()]),
  environments: z.record(z.string().min(1), z.union([z.string(), z.number(), z.boolean()])),
  rolloutPercentage: z.number().int().min(0).max(100),
  targeting: z.enum(["global", "principal", "tenant"]),
  whenUnavailable: z.enum(["useDefault", "fail"]),
});

/** The languages an application is offered in. */
export const localizationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("localization"),
  defaultLocale: z.string().min(1),
  locales: z.array(z.string().min(1)).min(1),
});

/** One language: the default-language text of the screens, and what it says there. */
export const translationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("translation"),
  locale: z.string().min(1),
  entries: z.array(z.object({ source: z.string().min(1), target: z.string().min(1) }).strict()),
});

/** What an AI client is told about the application as a whole. */
export const mcpServerNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("mcpServer"),
  title: z.string().min(1).optional(),
  instructions: z.string().min(1).optional(),
});

export const outboxNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("outbox"),
  persistenceId: z.string().min(1),
  retries: z.number().int().nonnegative(),
  backoff: z.enum(["fixed", "exponential"]),
});

export const deploymentNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("deployment"),
  environment: z.string().min(1),
});

export const assetNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("asset"),
  content: z.enum(["image", "video", "audio", "document", "binary"]),
  mediaTypes: z.array(z.string().regex(/^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/i)).min(1),
  maximumBytes: z.number().int().positive(),
  access: z.enum(["public", "authenticated", "owner"]),
  ownership: z.enum(["uploader", "none"]),
  scan: z.enum(["required", "optional", "disabled"]),
  retention: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("permanent") }),
    z.object({ kind: z.literal("temporary"), seconds: z.number().int().positive() }),
  ]),
});

export const blobStoreNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("blobStore"),
  encryption: z.enum(["none", "managed", "required"]),
  versioning: z.enum(["enabled", "disabled"]),
  transfer: z.enum(["proxy", "direct"]),
  capabilities: z.array(z.enum([
    "checksums",
    "encryption",
    "versioning",
    "directUpload",
    "directDownload",
    "lifecycleExpiration",
    "eventNotification",
  ])),
});

export const blobAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("blobAdapter"),
  /** `s3` needs region, bucket and keys; `filesystem` needs a directory. */
  protocol: z.enum(["s3", "filesystem"]),
  endpointConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  regionConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  bucketConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  accessKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  secretKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  forcePathStyle: z.boolean().optional(),
  directoryConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
});

export const queryCacheNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("queryCache"),
  keyFields: z.array(z.string().min(1)),
  ttlSeconds: z.number().int().positive(),
  staleWhileRevalidateSeconds: z.number().int().nonnegative().optional(),
  stampede: z.enum(["singleFlight", "none"]),
});

export const cacheAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("cacheAdapter"),
  protocol: z.literal("redis"),
  urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  namespace: z.string().regex(/^[a-zA-Z0-9._-]+$/),
});

export const searchAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("searchAdapter"),
  protocol: z.literal("opensearch"),
  urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  indexPrefix: z.string().regex(/^[a-z0-9][a-z0-9._-]*$/),
  authentication: z.enum(["none", "basic"]),
  usernameConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  passwordConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
});

export const embeddingProviderNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("embeddingProvider"),
  protocol: z.enum(["local", "http", "openai"]),
  model: z.string().min(1),
  dimensions: z.number().int().positive(),
  urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  authentication: z.enum(["none", "apiKey"]),
  apiKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
});

export const vectorAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("vectorAdapter"),
  protocol: z.enum(["qdrant", "pgvector", "opensearch"]),
  urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  namespace: z.string().regex(/^[a-zA-Z0-9._-]+$/),
  authentication: z.enum(["none", "apiKey"]),
  apiKeyConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
});

export const keyValueStoreNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("keyValueStore"),
  namespaces: z.array(z.string().regex(/^[a-zA-Z][a-zA-Z0-9_-]*$/)).min(1),
  durability: z.enum(["ephemeral", "recoverable"]),
  operations: z.array(z.enum([
    "get",
    "set",
    "delete",
    "setIfAbsent",
    "compareAndSet",
    "increment",
    "ttl",
  ])),
});

export const keyValueAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("keyValueAdapter"),
  protocol: z.literal("redis"),
  urlConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  prefix: z.string().regex(/^[a-zA-Z0-9._-]+$/),
});

export const schedulerAdapterNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("schedulerAdapter"),
  protocol: z.enum(["postgres", "sqlite"]),
  connectionConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/),
  pollIntervalMs: z.number().int().positive(),
  leaseMs: z.number().int().positive(),
  batchSize: z.number().int().positive(),
});

export const rateLimitNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("rateLimit"),
  namespace: z.string().min(1),
  key: z.enum(["principal", "global"]),
  permits: z.number().int().positive(),
  windowSeconds: z.number().int().positive(),
  burst: z.number().int().nonnegative(),
  unavailable: z.enum(["allow", "deny"]),
});

export const idempotencyPolicyNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("idempotencyPolicy"),
  namespace: z.string().min(1),
  requirement: z.enum(["optional", "required"]),
  retentionSeconds: z.number().int().positive(),
});

export const webhookNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("webhook"),
  direction: z.enum(["sends", "receives"]),
  signing: z.literal("hmacSha256"),
  secretConfigurationKeys: z.array(z.string().regex(/^[A-Z][A-Z0-9_]*$/)).min(1),
  endpointConfigurationKey: z.string().regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  retries: z.number().int().nonnegative().optional(),
  backoff: z.enum(["fixed", "exponential"]).optional(),
  timeoutSeconds: z.number().int().positive().optional(),
  deadLetter: z.boolean().optional(),
  replayWindowSeconds: z.number().int().positive().optional(),
  replayNamespace: z.string().min(1).optional(),
});

export const auditNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("audit"),
  actor: z.literal("principal"),
  subjectInput: z.string().min(1),
  retentionSeconds: z.number().int().positive(),
  redactInputs: z.array(z.string().min(1)),
  captureInput: z.boolean(),
  captureResult: z.boolean(),
  unavailable: z.enum(["allow", "deny"]),
});
