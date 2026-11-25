import { z } from "zod";
import { irIdSchema, namedNodeShape } from "../base.js";
import { expressionSchema } from "../expression.js";
import { typeExpressionSchema } from "./domain.js";

const durationSchema = z.object({ value: z.number().positive(), unit: z.enum(["milliseconds", "seconds", "minutes", "hours", "days", "years"]) }).strict();
const referenceSchema = irIdSchema;

export const agentNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("agent"),
  /** `provider:model`, resolved by the agent runtime, such as `anthropic:claude-opus-5-5`. */
  model: z.string().min(1),
  instructions: z.string().min(1),
  /** Events that start or continue the agent; without any, it never runs. */
  triggerEventIds: z.array(referenceSchema).optional(),
  /** Event payload fields holding asset ids the model is shown. */
  attachments: z.array(z.object({ field: z.string().min(1), assetId: referenceSchema }).strict()).optional(),
  /** A structured final answer, validated against the type and given to the action as its input. */
  result: z.object({ valueType: typeExpressionSchema, actionId: referenceSchema }).strict().optional(),
  reads: z.array(referenceSchema),
  tools: z.array(z.string().min(1)),
  toolIds: z.array(referenceSchema),
  memory: z.object({ kind: z.string().min(1), scope: z.string().min(1) }).strict(),
  budget: z.object({ amount: z.number().positive(), currency: z.string().min(1), per: z.string().min(1) }).strict(),
  capabilityId: referenceSchema,
  emits: z.array(referenceSchema),
  guards: z.array(z.object({ policy: z.string().min(1), condition: expressionSchema }).strict()),
}).strict();

export const handoffNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("handoff"),
  fromAgentId: referenceSchema,
  toAgentId: referenceSchema,
  condition: expressionSchema,
  transfer: z.array(z.string().min(1)).min(1),
}).strict();

export const processNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("process"),
  parameters: z.array(z.object({ name: z.string().min(1), valueType: typeExpressionSchema }).strict()),
  states: z.array(z.string().min(1)).min(1),
  start: z.string().min(1),
  transitions: z.array(z.object({
    from: z.string().min(1), to: z.string().min(1), eventId: referenceSchema.optional(),
    condition: expressionSchema.optional(), operation: z.string().min(1).optional(), operationId: referenceSchema.optional(),
  }).strict()),
  timeouts: z.array(z.object({ state: z.string().min(1), after: durationSchema, operation: z.string().min(1), operationId: referenceSchema, goto: z.string().min(1) }).strict()),
  compensations: z.array(z.object({ operation: z.string().min(1), operationId: referenceSchema, compensateWith: z.string().min(1), compensatorId: referenceSchema }).strict()),
}).strict();

export const consistencyNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("consistency"), resourceId: referenceSchema, invariant: expressionSchema,
  concurrency: z.enum(["optimistic", "pessimistic"]), conflictRetries: z.number().int().nonnegative(),
  isolation: z.enum(["serializable", "snapshot", "readCommitted"]), partitionBy: z.string().min(1),
}).strict();

export const sagaNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("saga"),
  steps: z.array(z.object({ operation: z.string().min(1), operationId: referenceSchema, compensateWith: z.string().min(1), compensatorId: referenceSchema }).strict()).min(1),
}).strict();

export const migrationNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("migration"), fromVersion: z.number().int().nonnegative(), toVersion: z.number().int().positive(),
  additions: z.array(z.object({ entityId: referenceSchema, field: z.string().min(1), valueType: typeExpressionSchema, required: z.boolean() }).strict()),
  backfills: z.array(z.object({ entityId: referenceSchema, field: z.string().min(1), value: expressionSchema }).strict()),
  validations: z.array(expressionSchema), strategy: z.enum(["expandContract", "offline", "rolling"]),
}).strict();

export const deprecationNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("deprecation"), entityId: referenceSchema, field: z.string().min(1),
  replacement: z.object({ entityId: referenceSchema, field: z.string().min(1) }).strict(),
  removeAfter: z.string().date(),
}).strict();

export const syncNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("sync"), entityId: referenceSchema,
  direction: z.enum(["bidirectional", "push", "pull"]), local: z.string().min(1), remotePersistenceId: referenceSchema,
  conflict: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("lastWriterWins"), by: z.string().min(1) }).strict(),
    z.object({ kind: z.literal("serverWins") }).strict(), z.object({ kind: z.literal("clientWins") }).strict(),
    z.object({ kind: z.literal("reject") }).strict(),
    z.object({ kind: z.literal("merge"), fields: z.array(z.object({ field: z.string().min(1), strategy: z.enum(["append", "serverWins", "clientWins", "reject"]) }).strict()).min(1) }).strict(),
  ]),
  tombstones: z.object({ retainDays: z.number().int().positive() }).strict(), scope: expressionSchema,
}).strict();

export const collaborationNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("collaboration"), resourceId: referenceSchema,
  presence: z.boolean(), cursors: z.boolean(), historyRetainDays: z.number().int().positive(),
  merge: z.object({ kind: z.enum(["crdt", "ot"]), target: z.string().min(1) }).strict(), permissionId: referenceSchema,
}).strict();

export const specNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("spec"), quantifier: z.literal("forall"), variable: z.string().min(1), entityId: referenceSchema, assertion: expressionSchema,
}).strict();

const semanticTestStatementSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("given"), name: z.string().min(1), factory: z.string().min(1), arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()) }).strict(),
  z.object({ kind: z.literal("when"), name: z.string().min(1), call: z.string().min(1), arguments: z.array(expressionSchema) }).strict(),
  z.object({ kind: z.literal("expect"), assertion: expressionSchema }).strict(),
  z.object({ kind: z.literal("expectEvent"), eventId: referenceSchema, count: z.string().min(1) }).strict(),
]);
export const semanticTestNodeSchema = z.object({ ...namedNodeShape, kind: z.literal("semanticTest"), statements: z.array(semanticTestStatementSchema).min(1) }).strict();

export const propertyNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("property"), generator: z.object({ name: z.string().min(1), count: z.number().int().positive(), concurrent: z.number().int().positive() }).strict(), assertion: expressionSchema,
}).strict();

export const observeNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("observe"), target: z.string().min(1), trace: z.string().min(1),
  metrics: z.array(z.object({ name: z.string().min(1), kind: z.enum(["histogram", "counter", "gauge"]), dimensions: z.array(z.string().min(1)) }).strict()),
  log: z.object({ inputs: z.boolean(), redact: z.array(z.string().min(1)) }).strict(),
  alert: z.object({ metric: z.string().min(1), operator: z.enum(["<", "<=", ">", ">=", "==", "!="]), value: z.number(), unit: z.string().min(1).optional(), for: durationSchema }).strict().optional(),
}).strict();

export const performanceBudgetNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("performanceBudget"),
  constraints: z.array(z.object({ metric: z.string().min(1), percentile: z.string().min(1).optional(), operator: z.enum(["<", "<=", ">", ">=", "==", "!="]), value: z.number().nonnegative(), unit: z.string().min(1).optional(), per: z.string().min(1).optional() }).strict()).min(1),
}).strict();

export const classificationNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("classification"), entityId: referenceSchema, field: z.string().min(1), category: z.string().min(1), residency: z.string().min(1),
  retention: durationSchema, encryptionRequired: z.boolean(), exportable: z.boolean(), erasable: z.boolean(),
}).strict();

export const consentNodeSchema = z.object({
  ...namedNodeShape, kind: z.literal("consent"), principalId: referenceSchema, purpose: z.string().min(1),
  fields: z.array(z.object({ entityId: referenceSchema, field: z.string().min(1) }).strict()).min(1), revocable: z.boolean(),
}).strict();
