import { expressionSchema, irIdSchema, typeExpressionSchema } from "@slopmissle/ir";
import { z } from "zod";

/**
 * Test-plan IR.
 *
 * The test plan is a lowering of the canonical application graph into the
 * verification work an application needs: backend contract tests, frontend
 * rendering tests, end-to-end journeys, agent-driven exploration, and evals.
 * It describes *what* must be exercised and *how* a harness would do it; it
 * deliberately does not emit any executable test code.
 */

export const testLayerSchema = z.enum(["backend", "frontend", "e2e", "agent", "eval"]);
export type TestLayer = z.infer<typeof testLayerSchema>;

export const testPrioritySchema = z.enum(["critical", "high", "normal"]);
export type TestPriority = z.infer<typeof testPrioritySchema>;

const id = z.string().min(1);

/** How a harness should synthesize a value of a given canonical type. */
export type TestValueGenerator =
  | { kind: "string" }
  | { kind: "integer" }
  | { kind: "decimal" }
  | { kind: "boolean" }
  | { kind: "date" }
  | { kind: "timestamp" }
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "reference"; entityId: string; fixtureId?: string | undefined }
  | { kind: "optional"; value: TestValueGenerator }
  | { kind: "list"; item: TestValueGenerator }
  | { kind: "object"; fields: Array<{ name: string; generator: TestValueGenerator }> }
  | { kind: "union"; members: TestValueGenerator[] }
  | { kind: "json" };

export const testValueGeneratorSchema: z.ZodType<TestValueGenerator> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("string") }).strict(),
    z.object({ kind: z.literal("integer") }).strict(),
    z.object({ kind: z.literal("decimal") }).strict(),
    z.object({ kind: z.literal("boolean") }).strict(),
    z.object({ kind: z.literal("date") }).strict(),
    z.object({ kind: z.literal("timestamp") }).strict(),
    z.object({ kind: z.literal("literal"), value: z.union([z.string(), z.number(), z.boolean(), z.null()]) }).strict(),
    z.object({ kind: z.literal("reference"), entityId: irIdSchema, fixtureId: id.optional() }).strict(),
    z.object({ kind: z.literal("optional"), value: testValueGeneratorSchema }).strict(),
    z.object({ kind: z.literal("list"), item: testValueGeneratorSchema }).strict(),
    z.object({
      kind: z.literal("object"),
      fields: z.array(z.object({ name: z.string().min(1), generator: testValueGeneratorSchema }).strict()),
    }).strict(),
    z.object({ kind: z.literal("union"), members: z.array(testValueGeneratorSchema).min(2) }).strict(),
    z.object({ kind: z.literal("json") }).strict(),
  ]),
);

export const testArgumentSchema = z.object({
  name: z.string().min(1),
  generator: testValueGeneratorSchema,
  required: z.boolean(),
}).strict();
export type TestArgument = z.infer<typeof testArgumentSchema>;

/** A principal a test runs as. */
export const testActorSchema = z.object({
  id,
  kind: z.enum(["anonymous", "identified", "role", "system"]),
  name: z.string().min(1),
  sourceNodeId: irIdSchema.optional(),
  roleIds: z.array(irIdSchema),
  capabilityIds: z.array(irIdSchema),
  identityId: irIdSchema.optional(),
  sessionStateId: irIdSchema.optional(),
}).strict();
export type TestActor = z.infer<typeof testActorSchema>;

export const testFixtureFieldSchema = z.object({
  name: z.string().min(1),
  sourceNodeId: irIdSchema.optional(),
  generator: testValueGeneratorSchema,
  required: z.boolean(),
  referenceFixtureId: id.optional(),
}).strict();
export type TestFixtureField = z.infer<typeof testFixtureFieldSchema>;

/** Seed data a harness must be able to build for an entity. */
export const testFixtureSchema = z.object({
  id,
  sourceNodeId: irIdSchema,
  name: z.string().min(1),
  entityId: irIdSchema,
  persistenceId: irIdSchema.optional(),
  fields: z.array(testFixtureFieldSchema),
  dependsOn: z.array(id),
  invariants: z.array(z.object({
    invariantId: irIdSchema,
    condition: expressionSchema,
    message: z.string().min(1),
  }).strict()),
}).strict();
export type TestFixture = z.infer<typeof testFixtureSchema>;

const namedArguments = z.array(testArgumentSchema);

/** A value a case pins for one input: a fixed value, or another input's. */
export const inputOverrideSchema = z.object({
  name: z.string().min(1),
  value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
  /** Copies another input's value, for a guard comparing two inputs. */
  sameAs: z.string().min(1).optional(),
  /**
   * Takes the key of a row already seeded for this entity.
   *
   * An operation that looks a record up by key can only do its work when the
   * key belongs to a row that exists, which no generated value ever does.
   */
  seededKeyOf: irIdSchema.optional(),
  /** The field of that row to take, when the lookup is not by primary key. */
  seededField: z.string().min(1).optional(),
}).strict();
export type InputOverride = z.infer<typeof inputOverrideSchema>;
export const violatingInputSchema = inputOverrideSchema;
export type ViolatingInput = InputOverride;

export const testStepSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("seed"),
    fixtureId: id,
    count: z.number().int().positive(),
    violateInvariantId: irIdSchema.optional(),
    /**
     * Field values the rows must carry.
     *
     * An operation that guards on a stored field only does its work when the
     * row it reads holds a value that guard accepts, which no generated value
     * ever does.
     */
    fieldValues: z.array(z.object({
      name: z.string().min(1),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
    }).strict()).optional(),
  }).strict(),
  z.object({ kind: z.literal("authenticate"), actorId: id }).strict(),
  z.object({ kind: z.literal("navigate"), path: z.string().min(1), routeName: z.string().min(1), viewId: irIdSchema }).strict(),
  z.object({ kind: z.literal("render"), targetId: irIdSchema, bindings: namedArguments, variant: z.string().min(1).optional(), mode: z.string().min(1).optional() }).strict(),
  z.object({
    kind: z.literal("interact"),
    targetId: irIdSchema,
    interaction: z.enum(["click", "submit", "fill", "drag", "swipe"]),
    identity: z.string().min(1).optional(),
    label: z.string().min(1).optional(),
    formId: irIdSchema.optional(),
    actionId: irIdSchema.optional(),
    inputFromResult: z.object({ name: z.string().min(1), stepIndex: z.number().int().nonnegative() }).strict().optional(),
    componentInstanceIds: z.array(irIdSchema).min(1).optional(),
    gestureRelease: z.object({
      index: z.number().int().nonnegative(),
      source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
      operator: z.enum(["==", "!=", "<", "<=", ">", ">="]),
      threshold: z.number(),
    }).strict().optional(),
    fields: namedArguments.optional(),
  }).strict(),
  z.object({
    kind: z.literal("invokeQuery"),
    queryId: irIdSchema,
    arguments: namedArguments,
    /**
     * Inputs the case deliberately sends a refused value, and the value to
     * send. Naming the value keeps a negative case pointed at one guard rather
     * than tripping whichever guard happens to run first.
     */
    violatingInputs: z.array(inputOverrideSchema).optional(),
    /** Values the declaration requires, so a positive case reaches the work. */
    satisfyingInputs: z.array(inputOverrideSchema).optional(),
  }).strict(),
  z.object({
    kind: z.literal("invokeMutation"),
    mutationId: irIdSchema,
    inputs: namedArguments,
    violatingInputs: z.array(inputOverrideSchema).optional(),
    satisfyingInputs: z.array(inputOverrideSchema).optional(),
  }).strict(),
  z.object({ kind: z.literal("dispatchAction"), actionId: irIdSchema }).strict(),
  z.object({
    kind: z.literal("readRecord"),
    entityId: irIdSchema,
    key: z.object({
      stepIndex: z.number().int().nonnegative(),
      inputName: z.string().min(1).optional(),
    }).strict(),
    fields: z.array(z.string().min(1)).min(1),
  }).strict(),
  z.object({ kind: z.literal("emitEvent"), eventId: irIdSchema, fields: namedArguments }).strict(),
  z.object({ kind: z.literal("runJob"), jobId: irIdSchema }).strict(),
  z.object({ kind: z.literal("runWorkflow"), workflowId: irIdSchema }).strict(),
  z.object({ kind: z.literal("triggerSchedule"), scheduleId: irIdSchema }).strict(),
  z.object({ kind: z.literal("receiveWebhook"), webhookId: irIdSchema, signature: z.enum(["valid", "invalid", "replayed"]) }).strict(),
  z.object({
    kind: z.literal("advanceProcess"),
    processId: irIdSchema,
    from: z.string().min(1),
    to: z.string().min(1),
    via: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("event"), eventId: irIdSchema }).strict(),
      z.object({ kind: z.literal("operation"), operationId: irIdSchema }).strict(),
      z.object({ kind: z.literal("timeout"), after: z.object({ value: z.number().positive(), unit: z.string().min(1) }).strict() }).strict(),
      z.object({ kind: z.literal("unconditional") }).strict(),
    ]),
  }).strict(),
  z.object({
    kind: z.literal("failOperation"),
    operationId: irIdSchema,
    /**
     * Where the failure is injected.
     *
     * "Fail this operation" is not actionable on its own: a stack has to know
     * which call to make throw. A case that cannot name one is not emitted.
     */
    via: z.discriminatedUnion("kind", [
      z.object({ kind: z.literal("integration"), integrationId: irIdSchema, operation: z.string().min(1) }).strict(),
      z.object({ kind: z.literal("handler"), handlerId: irIdSchema }).strict(),
      z.object({ kind: z.literal("write"), entityId: irIdSchema }).strict(),
    ]).optional(),
  }).strict(),
  z.object({ kind: z.literal("concurrently"), count: z.number().int().positive(), operation: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("callFactory"), name: z.string().min(1), factory: z.string().min(1), arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()) }).strict(),
  z.object({ kind: z.literal("call"), name: z.string().min(1), call: z.string().min(1), arguments: z.array(expressionSchema) }).strict(),
  z.object({ kind: z.literal("prompt"), agentId: irIdSchema, goal: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("drive"), goal: z.string().min(1), startPath: z.string().min(1).optional() }).strict(),
]);
export type TestStep = z.infer<typeof testStepSchema>;

const comparisonOperator = z.enum(["<", "<=", ">", ">=", "==", "!="]);

export const testAssertionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("allowed") }).strict(),
  z.object({ kind: z.literal("denied"), reason: z.enum(["capability", "policy", "anonymous", "signature", "replay", "rateLimit", "idempotency"]) }).strict(),
  z.object({ kind: z.literal("resultType"), valueType: typeExpressionSchema }).strict(),
  z.object({ kind: z.literal("cardinality"), cardinality: z.enum(["one", "optionalOne", "many", "page"]) }).strict(),
  z.object({
    kind: z.literal("recordFieldEquals"),
    stepIndex: z.number().int().nonnegative(),
    field: z.string().min(1),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }).strict(),
  z.object({ kind: z.literal("persisted"), fixtureId: id }).strict(),
  z.object({ kind: z.literal("invariantHolds"), invariantId: irIdSchema }).strict(),
  z.object({ kind: z.literal("invariantRejected"), invariantId: irIdSchema, message: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("mutationRejected"), message: z.string().min(1) }).strict(),
  z.object({
    kind: z.literal("eventEmitted"),
    eventId: irIdSchema,
    count: z.string().min(1),
    stepIndex: z.number().int().nonnegative().optional(),
  }).strict(),
  z.object({ kind: z.literal("effectHandled"), effectId: irIdSchema }).strict(),
  z.object({ kind: z.literal("jobsScheduled"), jobIds: z.array(irIdSchema).min(1) }).strict(),
  z.object({ kind: z.literal("handlerInvoked"), handlerId: irIdSchema.optional(), handler: z.string().min(1).optional() }).strict(),
  z.object({ kind: z.literal("retried"), retries: z.number().int().nonnegative(), backoff: z.enum(["fixed", "exponential"]) }).strict(),
  z.object({ kind: z.literal("workflowRan"), workflowId: irIdSchema }).strict(),
  z.object({ kind: z.literal("processState"), processId: irIdSchema, state: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("compensated"), operationId: irIdSchema, compensatorId: irIdSchema }).strict(),
  z.object({ kind: z.literal("audited"), auditId: irIdSchema }).strict(),
  z.object({ kind: z.literal("cacheInvalidated"), queryCacheId: irIdSchema }).strict(),
  z.object({ kind: z.literal("indexRefreshed"), indexId: irIdSchema }).strict(),
  z.object({
    kind: z.literal("rolledBack"),
    /** The declared transaction, when the operation runs inside a named one. */
    transactionId: irIdSchema.optional(),
  }).strict(),
  z.object({ kind: z.literal("idempotent"), idempotencyPolicyId: irIdSchema }).strict(),
  z.object({ kind: z.literal("rateLimited"), rateLimitId: irIdSchema, permits: z.number().int().positive() }).strict(),
  z.object({ kind: z.literal("rendered"), targetId: irIdSchema, identity: z.string().min(1).optional(), state: z.enum(["default", "loading", "empty", "error", "alternate"]).optional() }).strict(),
  z.object({ kind: z.literal("routeIs"), path: z.string().min(1) }).strict(),
  z.object({
    kind: z.literal("actionDispatched"),
    actionId: irIdSchema,
    stepIndex: z.number().int().nonnegative().optional(),
  }).strict(),
  z.object({ kind: z.literal("stateUpdated"), stateId: irIdSchema, field: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("formValidates"), requiredFields: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ kind: z.literal("themeApplied"), designSystemId: irIdSchema, mode: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("expression"), expression: expressionSchema, always: z.boolean() }).strict(),
  z.object({ kind: z.literal("budgetWithin"), metric: z.string().min(1), percentile: z.string().min(1).optional(), operator: comparisonOperator, value: z.number(), unit: z.string().min(1).optional(), per: z.string().min(1).optional() }).strict(),
  z.object({ kind: z.literal("guardHonored"), policy: z.string().min(1), condition: expressionSchema }).strict(),
  z.object({ kind: z.literal("toolsRestricted"), allowedToolIds: z.array(irIdSchema) }).strict(),
  z.object({ kind: z.literal("readsRestricted"), allowedEntityIds: z.array(irIdSchema) }).strict(),
  z.object({ kind: z.literal("handoffOccurred"), handoffId: irIdSchema, toAgentId: irIdSchema }).strict(),
  z.object({ kind: z.literal("conflictResolved"), syncId: irIdSchema, strategy: z.string().min(1) }).strict(),
  z.object({ kind: z.literal("rubric"), criteria: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ kind: z.literal("noErrors") }).strict(),
]);
export type TestAssertion = z.infer<typeof testAssertionSchema>;

export const testCaseSchema = z.object({
  id,
  name: z.string().min(1),
  layer: testLayerSchema,
  kind: z.string().min(1),
  description: z.string().min(1),
  priority: testPrioritySchema,
  sourceNodeIds: z.array(irIdSchema).min(1),
  actorId: id,
  fixtureIds: z.array(id),
  steps: z.array(testStepSchema),
  assertions: z.array(testAssertionSchema).min(1),
  tags: z.array(z.string().min(1)),
  scoring: z.object({ samples: z.number().int().positive(), passThreshold: z.number().min(0).max(1) }).strict().optional(),
}).strict();
export type TestCase = z.infer<typeof testCaseSchema>;

/** How a layer's suite is expected to be executed. */
export const testHarnessSchema = z.object({
  runner: z.string().min(1),
  environment: z.string().min(1),
  requires: z.array(z.string().min(1)),
}).strict();
export type TestHarness = z.infer<typeof testHarnessSchema>;

export const testSuiteSchema = z.object({
  id,
  layer: testLayerSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  harness: testHarnessSchema,
  cases: z.array(testCaseSchema),
}).strict();
export type TestSuite = z.infer<typeof testSuiteSchema>;

export const testCoverageEntrySchema = z.object({
  sourceNodeId: irIdSchema,
  kind: z.string().min(1),
  caseIds: z.array(id),
}).strict();
export type TestCoverageEntry = z.infer<typeof testCoverageEntrySchema>;

export const testPlanDiagnosticSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  targetId: irIdSchema.optional(),
}).strict();
export type TestPlanDiagnostic = z.infer<typeof testPlanDiagnosticSchema>;

export const testPlanIrSchema = z.object({
  schemaVersion: z.literal(1),
  application: z.object({ id: irIdSchema, name: z.string().min(1) }).strict(),
  actors: z.array(testActorSchema),
  fixtures: z.array(testFixtureSchema),
  seedOrder: z.array(id),
  suites: z.array(testSuiteSchema),
  coverage: z.array(testCoverageEntrySchema),
  uncovered: z.array(z.object({ sourceNodeId: irIdSchema, kind: z.string().min(1) }).strict()),
  diagnostics: z.array(testPlanDiagnosticSchema),
}).strict().superRefine((plan, context) => {
  const duplicateIssue = (values: readonly string[], label: string, path: (string | number)[]): void => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) {
        context.addIssue({ code: "custom", message: `Duplicate ${label} ${value}`, path: [...path, index] });
      }
      seen.add(value);
    });
  };

  const actorIds = new Set(plan.actors.map((actor) => actor.id));
  const fixtureIds = new Set(plan.fixtures.map((fixture) => fixture.id));
  duplicateIssue(plan.actors.map((actor) => actor.id), "actor ID", ["actors"]);
  duplicateIssue(plan.fixtures.map((fixture) => fixture.id), "fixture ID", ["fixtures"]);
  duplicateIssue(plan.suites.map((suite) => suite.id), "suite ID", ["suites"]);
  duplicateIssue(plan.suites.map((suite) => suite.layer), "suite layer", ["suites"]);
  duplicateIssue(plan.suites.flatMap((suite) => suite.cases.map((testCase) => testCase.id)), "case ID", ["suites"]);
  duplicateIssue(plan.coverage.map((entry) => entry.sourceNodeId), "coverage node", ["coverage"]);

  plan.fixtures.forEach((fixture, fixtureIndex) => {
    fixture.dependsOn.forEach((dependency, dependencyIndex) => {
      if (!fixtureIds.has(dependency)) context.addIssue({
        code: "custom",
        message: `Fixture ${fixture.id} depends on unknown fixture ${dependency}`,
        path: ["fixtures", fixtureIndex, "dependsOn", dependencyIndex],
      });
    });
  });
  plan.seedOrder.forEach((fixtureId, index) => {
    if (!fixtureIds.has(fixtureId)) context.addIssue({
      code: "custom",
      message: `Seed order references unknown fixture ${fixtureId}`,
      path: ["seedOrder", index],
    });
  });

  const caseIds = new Set<string>();
  plan.suites.forEach((suite, suiteIndex) => {
    suite.cases.forEach((testCase, caseIndex) => {
      caseIds.add(testCase.id);
      const casePath = ["suites", suiteIndex, "cases", caseIndex];
      if (testCase.layer !== suite.layer) context.addIssue({
        code: "custom",
        message: `Case ${testCase.id} layer ${testCase.layer} does not match suite layer ${suite.layer}`,
        path: [...casePath, "layer"],
      });
      if (!actorIds.has(testCase.actorId)) context.addIssue({
        code: "custom",
        message: `Case ${testCase.id} references unknown actor ${testCase.actorId}`,
        path: [...casePath, "actorId"],
      });
      testCase.fixtureIds.forEach((fixtureId, fixtureIndex) => {
        if (!fixtureIds.has(fixtureId)) context.addIssue({
          code: "custom",
          message: `Case ${testCase.id} references unknown fixture ${fixtureId}`,
          path: [...casePath, "fixtureIds", fixtureIndex],
        });
      });
      testCase.steps.forEach((step, stepIndex) => {
        if (step.kind === "seed" && !fixtureIds.has(step.fixtureId)) context.addIssue({
          code: "custom",
          message: `Case ${testCase.id} seeds unknown fixture ${step.fixtureId}`,
          path: [...casePath, "steps", stepIndex, "fixtureId"],
        });
        if (step.kind === "authenticate" && !actorIds.has(step.actorId)) context.addIssue({
          code: "custom",
          message: `Case ${testCase.id} authenticates unknown actor ${step.actorId}`,
          path: [...casePath, "steps", stepIndex, "actorId"],
        });
      });
    });
  });
  plan.coverage.forEach((entry, entryIndex) => {
    entry.caseIds.forEach((caseId, caseIndex) => {
      if (!caseIds.has(caseId)) context.addIssue({
        code: "custom",
        message: `Coverage for ${entry.sourceNodeId} references unknown case ${caseId}`,
        path: ["coverage", entryIndex, "caseIds", caseIndex],
      });
    });
  });
});

export type TestPlanIr = z.infer<typeof testPlanIrSchema>;
