import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToTestPlan, type TestPlanIr } from "@slopmissle/test-plan";
import {
  UnsupportedTestStepError,
  createHarness,
  createRecordingDriver,
  createRandom,
  describeFailures,
  describeUnsupported,
  emitStackTestSuite,
  emitTestPlanModule,
  emitTestSuiteBundle,
  evaluateAssertion,
  createTestHarnessTarget,
  generateValue,
  omittedValue,
  violatingValue,
  suiteFileName,
  TestHarnessEmitterError,
  TestHarnessError,
  type TestObservation,
  type TestStackDescriptor,
} from "@slopmissle/test-harness";

import type { ApplicationPackageContext } from "@slopmissle/app-generator";
import { advancedApplicationSource } from "./fixtures/advanced-application.js";

const application = compile(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const plan: TestPlanIr = lowerToTestPlan(application);
const advancedApplication = compile(advancedApplicationSource);
const advancedPlan: TestPlanIr = lowerToTestPlan(advancedApplication);
const packageContext = { application } as unknown as ApplicationPackageContext;

const backendStack: TestStackDescriptor = {
  id: "example",
  layer: "backend",
  driverModuleSpecifier: "@slopmissle/test-backend-sqlite",
  driverFactory: "createSqliteBackendTestDriver",
  driverArguments: ["{ application: applicationIr }"],
  imports: [`import { applicationIr } from "../src/generated.js";`],
};

describe("deterministic test input", () => {
  it("generates the same value for the same seed and a different one for another", () => {
    expect(generateValue({ kind: "string" }, "seed")).toBe(generateValue({ kind: "string" }, "seed"));
    expect(generateValue({ kind: "string" }, "seed")).not.toBe(generateValue({ kind: "string" }, "other"));
    const random = createRandom("seed");
    expect(random()).toBeGreaterThanOrEqual(0);
    expect(random()).toBeLessThan(1);
  });

  it("generates a value of the declared shape for every generator", () => {
    expect(typeof generateValue({ kind: "integer" }, "a")).toBe("number");
    expect(typeof generateValue({ kind: "decimal" }, "a")).toBe("number");
    expect(typeof generateValue({ kind: "boolean" }, "a")).toBe("boolean");
    expect(generateValue({ kind: "date" }, "a")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(generateValue({ kind: "timestamp" }, "a")).toMatch(/T12:00:00\.000Z$/);
    expect(generateValue({ kind: "literal", value: 7 }, "a")).toBe(7);
    expect(generateValue({ kind: "optional", value: { kind: "string" } }, "a")).toBeTypeOf("string");
    expect(generateValue({ kind: "list", item: { kind: "integer" } }, "a")).toHaveLength(2);
    expect(generateValue({ kind: "object", fields: [{ name: "x", generator: { kind: "boolean" } }] }, "a"))
      .toHaveProperty("x");
    expect(generateValue({ kind: "union", members: [{ kind: "string" }, { kind: "integer" }] }, "a")).toBeDefined();
    expect(generateValue({ kind: "json" }, "a")).toHaveProperty("value");
    expect(generateValue({ kind: "reference", entityId: "entity.x" }, "a")).toContain("entity.x");
    expect(generateValue(
      { kind: "reference", entityId: "entity.x", fixtureId: "fixture.x" },
      "a",
      { reference: (entityId, fixtureId) => `${entityId}/${fixtureId}` },
    )).toBe("entity.x/fixture.x");
  });

  it("produces omitted and violating values that stay inside the declared type", () => {
    expect(omittedValue({ kind: "optional", value: { kind: "string" } })).toBeNull();
    expect(omittedValue({ kind: "integer" })).toBeTypeOf("number");
    expect(violatingValue({ kind: "string" })).toBe("");
    expect(violatingValue({ kind: "integer" })).toBe(0);
    expect(violatingValue({ kind: "decimal" })).toBe(0);
    expect(violatingValue({ kind: "boolean" })).toBe(false);
    expect(violatingValue({ kind: "date" })).toBe("1970-01-01");
    expect(violatingValue({ kind: "timestamp" })).toBe("1970-01-01T00:00:00.000Z");
    expect(violatingValue({ kind: "reference", entityId: "entity.x" })).toBe("");
    expect(violatingValue({ kind: "literal", value: "fixed" })).toBe("fixed");
    expect(violatingValue({ kind: "optional", value: { kind: "string" } })).toBeNull();
    expect(violatingValue({ kind: "list", item: { kind: "string" } })).toEqual([]);
    expect(violatingValue({ kind: "object", fields: [{ name: "x", generator: { kind: "integer" } }] })).toEqual({ x: 0 });
    expect(violatingValue({ kind: "union", members: [{ kind: "string" }, { kind: "integer" }] })).toBe("");
    expect(violatingValue({ kind: "json" })).toEqual({});
  });
});

describe("assertion evaluation", () => {
  const seen = (observation: TestObservation) => [observation];

  it("decides an assertion only when the driver reported what it needs", () => {
    expect(evaluateAssertion({ kind: "allowed" }, seen({ allowed: true })).status).toBe("satisfied");
    expect(evaluateAssertion({ kind: "allowed" }, []).status).toBe("unverified");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "one" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "one" }, seen({ allowed: true, count: 1 })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "one" }, seen({ allowed: true, count: 2 })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "optionalOne" }, seen({ allowed: true, count: 0 })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "many" }, seen({ allowed: true, count: 9 })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "cardinality", cardinality: "page" }, seen({ allowed: true, count: 9 })).status)
      .toBe("satisfied");
  });

  it("distinguishes the reason a request was denied", () => {
    expect(evaluateAssertion({ kind: "denied", reason: "policy" }, seen({ allowed: false, denial: "policy" })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "denied", reason: "policy" }, seen({ allowed: false, denial: "capability" })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "denied", reason: "policy" }, seen({ allowed: true })).status).toBe("violated");
    expect(evaluateAssertion({ kind: "denied", reason: "policy" }, []).status).toBe("unverified");
    const unspecified = evaluateAssertion({ kind: "denied", reason: "policy" }, seen({ allowed: false }));
    expect(unspecified.status).toBe("violated");
    expect(unspecified.detail).toContain("denied as unspecified");
  });

  it("counts emitted events against the declared multiplicity", () => {
    const once = { allowed: true, events: ["event.x"] } satisfies TestObservation;
    expect(evaluateAssertion({ kind: "eventEmitted", eventId: "event.x", count: "once" }, seen(once)).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "eventEmitted", eventId: "event.x", count: "atMostOnce" }, seen({ allowed: true, events: [] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "eventEmitted", eventId: "event.x", count: "atLeastOnce" }, seen(once)).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "eventEmitted", eventId: "event.x", count: "once" }, seen({ allowed: true })).status)
      .toBe("unverified");
  });

  it("decides the structural assertions from the fields a driver reports", () => {
    expect(evaluateAssertion({ kind: "persisted", fixtureId: "f" }, seen({ allowed: true, persisted: ["f"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "rolledBack", transactionId: "t" }, seen({ allowed: true, rolledBack: ["t"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "audited", auditId: "a" }, seen({ allowed: true, audited: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "cacheInvalidated", queryCacheId: "c" }, seen({ allowed: true, invalidatedCaches: ["c"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "indexRefreshed", indexId: "i" }, seen({ allowed: true, refreshedIndexes: ["i"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "effectHandled", effectId: "e" }, seen({ allowed: true, effectsHandled: ["e"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "idempotent", idempotencyPolicyId: "p" }, seen({ allowed: true, idempotent: ["p"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "rateLimited", rateLimitId: "r", permits: 1 }, seen({ allowed: true, rateLimited: ["r"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "workflowRan", workflowId: "w" }, seen({ allowed: true, workflowsRan: ["w"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "actionDispatched", actionId: "a" }, seen({ allowed: true, actions: ["a"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "resultType", valueType: { kind: "primitive", name: "string" } }, seen({ allowed: true, result: "x" })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "resultType", valueType: { kind: "primitive", name: "string" } }, seen({ allowed: true })).status)
      .toBe("unverified");
  });

  it("checks ordered and paired reports exactly", () => {
    expect(evaluateAssertion({ kind: "jobsScheduled", jobIds: ["a", "b"] }, seen({ allowed: true, jobsScheduled: ["a", "b"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "jobsScheduled", jobIds: ["a", "b"] }, seen({ allowed: true, jobsScheduled: ["b", "a"] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "jobsScheduled", jobIds: ["a"] }, seen({ allowed: true })).status).toBe("unverified");
    const noJobs = evaluateAssertion({ kind: "jobsScheduled", jobIds: ["a"] }, seen({ allowed: true, jobsScheduled: [] }));
    expect(noJobs.status).toBe("violated");
    expect(noJobs.detail).toContain("scheduled none");
    expect(evaluateAssertion({ kind: "compensated", operationId: "o", compensatorId: "c" }, seen({ allowed: true, compensations: [{ operationId: "o", compensatorId: "c" }] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "compensated", operationId: "o", compensatorId: "c" }, seen({ allowed: true, compensations: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "compensated", operationId: "o", compensatorId: "c" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "conflictResolved", syncId: "s", strategy: "merge" }, seen({ allowed: true, conflictsResolved: [{ syncId: "s", strategy: "merge" }] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "conflictResolved", syncId: "s", strategy: "merge" }, seen({ allowed: true, conflictsResolved: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "conflictResolved", syncId: "s", strategy: "merge" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "processState", processId: "p", state: "done" }, seen({ allowed: true, processState: { processId: "p", state: "done" } })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "processState", processId: "p", state: "done" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "handlerInvoked", handler: "observe" }, seen({ allowed: true, handlersInvoked: ["observe"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "handlerInvoked", handlerId: "h" }, seen({ allowed: true, handlersInvoked: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "handlerInvoked", handler: "observe" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "retried", retries: 2, backoff: "fixed" }, seen({ allowed: true, metrics: { attempts: 3 } })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "retried", retries: 2, backoff: "fixed" }, seen({ allowed: true })).status)
      .toBe("unverified");
  });

  it("decides the interface assertions from what rendered", () => {
    const rendered = { allowed: true, rendered: ["view.x"], renderState: "empty" } satisfies TestObservation;
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x" }, seen(rendered)).status).toBe("satisfied");
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x", state: "empty" }, seen(rendered)).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x", state: "loading" }, seen(rendered)).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x", identity: "slot" }, seen({ allowed: true, rendered: ["slot"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x", state: "empty" }, seen({ allowed: true, rendered: ["view.x"] })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "rendered", targetId: "view.x" }, seen({ allowed: true })).status).toBe("unverified");
    expect(evaluateAssertion({ kind: "routeIs", path: "/x" }, seen({ allowed: true, detail: { path: "/x" } })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "routeIs", path: "/x" }, seen({ allowed: true })).status).toBe("unverified");
    expect(evaluateAssertion({ kind: "stateUpdated", stateId: "s", field: "f" }, seen({ allowed: true, stateUpdates: [{ stateId: "s", field: "f" }] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "stateUpdated", stateId: "s", field: "f" }, seen({ allowed: true })).status)
      .toBe("unverified");
    const noUpdates = evaluateAssertion({ kind: "stateUpdated", stateId: "s", field: "f" }, seen({ allowed: true, stateUpdates: [] }));
    expect(noUpdates.status).toBe("violated");
    expect(noUpdates.detail).toContain("updates: none");
    expect(evaluateAssertion({ kind: "formValidates", requiredFields: ["name"] }, seen({ allowed: false, blockedFields: ["name"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "formValidates", requiredFields: ["name"] }, seen({ allowed: false, blockedFields: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "formValidates", requiredFields: ["name"] }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "themeApplied", designSystemId: "d", mode: "dark" }, seen({ allowed: true, theme: { designSystemId: "d", mode: "dark" } })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "themeApplied", designSystemId: "d", mode: "dark" }, seen({ allowed: true })).status)
      .toBe("unverified");
  });

  it("decides the agent and evaluation assertions", () => {
    expect(evaluateAssertion({ kind: "toolsRestricted", allowedToolIds: ["t"] }, seen({ allowed: true, toolCalls: ["t"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "toolsRestricted", allowedToolIds: ["t"] }, seen({ allowed: true, toolCalls: ["other"] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "toolsRestricted", allowedToolIds: [] }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "readsRestricted", allowedEntityIds: ["e"] }, seen({ allowed: true, reads: ["e"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "readsRestricted", allowedEntityIds: [] }, seen({ allowed: true, reads: ["e"] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "readsRestricted", allowedEntityIds: [] }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "guardHonored", policy: "p", condition: { kind: "literal", value: true } }, seen({ allowed: true, guardsHonored: ["p"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "handoffOccurred", handoffId: "h", toAgentId: "a" }, seen({ allowed: true, handoffs: [{ handoffId: "h", toAgentId: "a" }] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "handoffOccurred", handoffId: "h", toAgentId: "a" }, seen({ allowed: true, handoffs: [] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "handoffOccurred", handoffId: "h", toAgentId: "a" }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "rubric", criteria: ["a", "b"] }, seen({ allowed: true, criteriaMet: ["a", "b"] })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "rubric", criteria: ["a", "b"] }, seen({ allowed: true, criteriaMet: ["a"] })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "rubric", criteria: ["a"] }, seen({ allowed: true })).status).toBe("unverified");
  });

  it("compares budget metrics with every operator", () => {
    const budget = (operator: "<" | "<=" | ">" | ">=" | "==" | "!=", value: number) =>
      evaluateAssertion(
        { kind: "budgetWithin", metric: "cost", operator, value },
        seen({ allowed: true, metrics: { cost: 5 } }),
      ).status;
    expect(budget("<", 6)).toBe("satisfied");
    expect(budget("<=", 5)).toBe("satisfied");
    expect(budget(">", 4)).toBe("satisfied");
    expect(budget(">=", 5)).toBe("satisfied");
    expect(budget("==", 5)).toBe("satisfied");
    expect(budget("!=", 5)).toBe("violated");
    expect(evaluateAssertion({ kind: "budgetWithin", metric: "cost", operator: "<", value: 1 }, seen({ allowed: true })).status)
      .toBe("unverified");
  });

  it("decides expression, invariant, and error assertions", () => {
    expect(evaluateAssertion({ kind: "expression", expression: { kind: "literal", value: true }, always: true }, seen({ allowed: true, expressionHeld: true })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "expression", expression: { kind: "literal", value: true }, always: true }, seen({ allowed: true })).status)
      .toBe("unverified");
    expect(evaluateAssertion({ kind: "invariantHolds", invariantId: "i" }, seen({ allowed: true })).status).toBe("satisfied");
    expect(evaluateAssertion({ kind: "invariantHolds", invariantId: "i" }, seen({ allowed: false, error: "no" })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "invariantRejected", invariantId: "i", message: "no" }, seen({ allowed: false, error: "no" })).status)
      .toBe("satisfied");
    expect(evaluateAssertion({ kind: "mutationRejected", message: "no" }, seen({ allowed: true })).status).toBe("violated");
    expect(evaluateAssertion({ kind: "mutationRejected", message: "no" }, seen({ allowed: false, error: "other" })).status)
      .toBe("violated");
    expect(evaluateAssertion({ kind: "noErrors" }, seen({ allowed: true })).status).toBe("satisfied");
    expect(evaluateAssertion({ kind: "noErrors" }, seen({ allowed: false, error: "boom" })).status).toBe("violated");
  });
});

describe("running a plan against a driver", () => {
  it("records every step and reports a passing case", async () => {
    const driver = createRecordingDriver({ layer: "backend" });
    const harness = createHarness(plan, driver, { seed: "fixed" });
    const result = await harness.run("case:backend:webhook-signature:webhook-partner-status-inbound");
    expect(driver.setUpCalls).toEqual([result.caseId]);
    expect(driver.tearDownCalls).toEqual([result.caseId]);
    expect(driver.recorded.map((entry) => entry.step.kind)).toEqual(["receiveWebhook"]);
    expect(describeFailures(result)).toBe("");
    expect(result.status).toBe("passed");
  });

  it("reports a case whose steps the stack cannot run as unsupported", async () => {
    const driver = createRecordingDriver({
      layer: "backend",
      observe: (step) => {
        if (step.kind === "invokeQuery") throw new UnsupportedTestStepError(step, "recording");
        return undefined;
      },
    });
    const result = await createHarness(plan, driver).run("case:backend:query:query-restaurant-search");
    expect(result.status).toBe("unsupported");
    expect(result.passed).toBe(false);
    expect(describeUnsupported(result)).toContain("invokeQuery");
  });

  it("turns a thrown step into a failure naming the step", async () => {
    const driver = createRecordingDriver({
      layer: "backend",
      observe: (step) => {
        if (step.kind === "invokeQuery") throw new Error("connection refused");
        return undefined;
      },
    });
    const result = await createHarness(plan, driver).run("case:backend:query:query-restaurant-search");
    expect(result.status).toBe("failed");
    expect(describeFailures(result)).toContain("connection refused");
  });

  it("runs a whole suite and separates failures from unsupported cases", async () => {
    const harness = createHarness(plan, createRecordingDriver({ layer: "frontend" }));
    const suite = await harness.runSuite("frontend");
    expect(suite.layer).toBe("frontend");
    expect(suite.cases.length).toBeGreaterThan(0);
    expect(suite.passed).toBe(suite.cases.every((result) => result.status !== "failed"));
    expect(suite.unsupported).toEqual(suite.cases.filter((result) => result.status === "unsupported"));
  });

  it("refuses an unknown case and a layer the plan does not carry", async () => {
    const harness = createHarness(plan, createRecordingDriver());
    await expect(harness.run("case.absent")).rejects.toThrow(TestHarnessError);
    const backendOnly = createHarness(
      lowerToTestPlan(application, { layers: ["backend"] }),
      createRecordingDriver(),
    );
    await expect(backendOnly.runSuite("frontend")).rejects.toThrow(/no frontend suite/);
  });

  it("reports nothing to describe for a case that passed", () => {
    expect(describeFailures(undefined)).toBe("");
  });
});

describe("suite emission", () => {
  it("emits a runnable suite for a stack", () => {
    const source = emitStackTestSuite(plan, backendStack);
    expect(source).toContain(`import { createHarness, describeFailures, describeUnsupported }`);
    expect(source).toContain(`createSqliteBackendTestDriver({ application: applicationIr })`);
    expect(source).toContain(`import { applicationIr } from "../src/generated.js";`);
    expect(source).toContain(`Bistro backend suite on example`);
    expect(source).toContain(`context.skip(describeUnsupported(result))`);
    expect(source.endsWith("\n")).toBe(true);
  });

  it("emits a scored loop for evaluation cases and a skip for an empty suite", () => {
    const evalSource = emitStackTestSuite(plan, {
      id: "scripted",
      layer: "eval",
      driverModuleSpecifier: "@slopmissle/test-eval-scripted",
      driverFactory: "createScriptedEvalTestDriver",
    });
    expect(evalSource).toContain("it.skip(\"has no eval cases\"");

    const advanced = lowerToTestPlan(application, { layers: ["frontend"] });
    expect(emitStackTestSuite(advanced, { ...backendStack, layer: "frontend", id: "x" }))
      .toContain("describe(\"Bistro frontend suite on x\"");
  });

  it("carries a vitest environment, preamble, and timeout into the suite", () => {
    const source = emitStackTestSuite(plan, {
      ...backendStack,
      environment: "jsdom",
      preamble: ["// prepared by the stack"],
      timeoutMs: 1234,
    }, { strict: true });
    expect(source.startsWith("// @vitest-environment jsdom\n")).toBe(true);
    expect(source).toContain("// prepared by the stack");
    expect(source).toContain("}, 1234);");
    expect(source).toContain("{ strict: true }");
  });

  it("emits the plan module and the bundle around it", () => {
    expect(emitTestPlanModule(plan)).toContain("export const applicationTestPlan");
    const bundle = emitTestSuiteBundle(plan, [backendStack], { directory: "verification/" });
    expect(bundle.map((file) => file.path)).toEqual([
      "verification/application.test-plan.ts",
      "verification/backend.example.generated.test.ts",
    ]);
    expect(bundle.every((file) => file.writeMode === "overwrite")).toBe(true);
    expect(emitTestSuiteBundle(plan, [backendStack], { directory: "" })[0]?.path)
      .toBe("application.test-plan.ts");
    expect(suiteFileName(backendStack)).toBe("backend.example.generated.test.ts");
  });

  it("refuses a bundle with no stacks, a duplicate stack, or a missing layer", () => {
    expect(() => emitTestSuiteBundle(plan, [])).toThrow(TestHarnessEmitterError);
    expect(() => emitTestSuiteBundle(plan, [backendStack, backendStack]))
      .toThrow(/both emit backend.example.generated.test.ts/);
    const backendOnly = lowerToTestPlan(application, { layers: ["backend"] });
    expect(() => emitStackTestSuite(backendOnly, { ...backendStack, layer: "e2e" }))
      .toThrow(/no e2e suite/);
  });
});

describe("what a step declares about itself", () => {
  it("reports a valid delivery as allowed and a replayed one as denied", async () => {
    const driver = createRecordingDriver({ layer: "backend" });
    const result = await createHarness(plan, driver)
      .run("case:backend:webhook-replay:webhook-partner-status-inbound");
    expect(driver.recorded.map((entry) => entry.observation)).toEqual([
      { allowed: true },
      { allowed: false, denial: "replay" },
    ]);
    expect(result.status).toBe("passed");
  });

  it("fails a UI journey if the driver cannot show that the control dispatched", async () => {
    const journey = plan.suites.find((suite) => suite.layer === "e2e")!.cases
      .find((testCase) => testCase.kind === "journey" && testCase.sourceNodeIds.includes("action.restaurant.toggle-active"))!;
    const driver = createRecordingDriver({
      layer: "e2e",
      observe: (step) => step.kind === "navigate"
        ? { allowed: true, actions: ["action.restaurant.toggle-active"] }
        : undefined,
    });
    const result = await createHarness(plan, driver).run(journey.id);

    expect(result.status).toBe("failed");
    expect(result.failures).toContainEqual(expect.stringContaining("actionDispatched unverified"));
  });

  it("names the event, workflow, action, and process state the step carries", async () => {
    const event = createRecordingDriver({ layer: "backend" });
    await createHarness(plan, event).run("case:backend:cache-invalidation:query-cache-restaurant-search");
    expect(event.recorded.at(-1)?.observation.events).toEqual(["event.restaurant.active-changed"]);

    const workflow = createRecordingDriver({ layer: "backend" });
    await createHarness(plan, workflow).run("case:backend:workflow:workflow-restaurant-status-propagation");
    expect(workflow.recorded.at(-1)?.observation.workflowsRan)
      .toEqual(["workflow.restaurant.status-propagation"]);

    const transport = createRecordingDriver({ layer: "e2e" });
    await createHarness(plan, transport).run("case:e2e:transport-action:action-restaurant-toggle-active");
    expect(transport.recorded.at(-1)?.observation.actions).toEqual(["action.restaurant.toggle-active"]);

    const process = createRecordingDriver({ layer: "backend" });
    await createHarness(advancedPlan, process)
      .run("case:backend:process-transition:process-order-fulfillment:paid:preparing");
    expect(process.recorded.at(-1)?.observation.processState)
      .toEqual({ processId: "process.order-fulfillment", state: "preparing" });
  });
});

describe("input a case sends to a step", () => {
  it("sends a type-correct violating value where the case asks for one", async () => {
    const driver = createRecordingDriver({ layer: "backend" });
    await createHarness(plan, driver, { seed: "fixed" })
      .run("case:backend:mutation-guard:mutation-restaurant-set-active:0");
    const mutation = driver.recorded.find((entry) => entry.step.kind === "invokeMutation");
    expect(mutation?.inputs).toEqual({ id: "", active: false });
  });

  it("generates a value for every field an event declares", async () => {
    const driver = createRecordingDriver({ layer: "backend" });
    await createHarness(plan, driver, { seed: "fixed" })
      .run("case:backend:cache-invalidation:query-cache-restaurant-search");
    const emitted = driver.recorded.find((entry) => entry.step.kind === "emitEvent");
    expect(Object.keys(emitted?.inputs ?? {})).toEqual(["id", "active"]);
    expect(emitted?.inputs.id).toBeTypeOf("string");
    expect(emitted?.inputs.active).toBeTypeOf("boolean");
  });

  it("feeds an interaction the fields it declares and nothing when it declares none", async () => {
    const caseId = "case:frontend:component-action:component-restaurant-toggle:action-restaurant-toggle-active";
    const bare = createRecordingDriver({ layer: "frontend" });
    await createHarness(plan, bare, { seed: "fixed" }).run(caseId);
    expect(bare.recorded.find((entry) => entry.step.kind === "interact")?.inputs).toEqual({});

    const withFields = JSON.parse(JSON.stringify(plan)) as TestPlanIr;
    const target = withFields.suites
      .flatMap((suite) => suite.cases)
      .find((testCase) => testCase.id === caseId)
      ?.steps.find((step) => step.kind === "interact");
    if (target?.kind !== "interact") throw new Error("Expected an interact step");
    (target as { fields?: unknown }).fields = [
      { name: "note", generator: { kind: "string" }, required: true },
    ];
    const driver = createRecordingDriver({ layer: "frontend" });
    await createHarness(withFields, driver, { seed: "fixed" }).run(caseId);
    const recorded = driver.recorded.find((entry) => entry.step.kind === "interact");
    expect(Object.keys(recorded?.inputs ?? {})).toEqual(["note"]);
    expect(recorded?.inputs.note).toBeTypeOf("string");
  });
});

describe("deciding a case the driver could only partly observe", () => {
  const blindDriver = () => createRecordingDriver({ layer: "backend", observe: () => ({ allowed: true }) });
  const queryCase = "case:backend:query:query-restaurant-search";

  it("passes an unverified assertion by default and fails it under strict", async () => {
    const lenient = await createHarness(plan, blindDriver()).run(queryCase);
    expect(lenient.status).toBe("passed");
    expect(lenient.unverified.map((result) => result.assertion.kind))
      .toEqual(["cardinality", "resultType"]);
    expect(lenient.failures).toEqual([]);

    const strict = await createHarness(plan, blindDriver(), { strict: true }).run(queryCase);
    expect(strict.status).toBe("failed");
    expect(strict.failures).toEqual([
      "cardinality unverified: driver reported no row count",
      "resultType unverified: driver reported no result",
    ]);
  });

  it("names a step that threw something that was not an Error", async () => {
    const driver = createRecordingDriver({
      layer: "backend",
      observe: (step) => {
        if (step.kind === "invokeQuery") throw "socket closed";
        return undefined;
      },
    });
    const result = await createHarness(plan, driver).run(queryCase);
    expect(result.status).toBe("failed");
    expect(result.failures[0]).toContain("(invokeQuery) threw: socket closed");
    expect(result.observations.at(-1)).toEqual({ allowed: false, error: "socket closed" });
  });
});

describe("emitting suites for scored and packaged stacks", () => {
  const evalStack: TestStackDescriptor = {
    id: "scripted",
    layer: "eval",
    driverModuleSpecifier: "@slopmissle/test-eval-scripted",
    driverFactory: "createScriptedEvalTestDriver",
  };

  it("emits a sampled pass-rate loop for every evaluation case", () => {
    const source = emitStackTestSuite(advancedPlan, evalStack);
    const scored = advancedPlan.suites.find((suite) => suite.layer === "eval")?.cases ?? [];
    const sampled = scored.find((testCase) => (testCase.scoring?.samples ?? 1) > 1);
    expect(sampled?.scoring).toBeDefined();
    expect(source).toContain(`for (let sample = 0; sample < ${sampled?.scoring?.samples}; sample += 1)`);
    expect(source).toContain(`.toBeGreaterThanOrEqual(${sampled?.scoring?.passThreshold});`);
    expect(source).not.toContain("context.skip(describeUnsupported(result))");
    expect(source).toContain("}, 300000);");
  });

  it("states the stack requirements in the suite header, or a bare stop when there are none", () => {
    expect(emitStackTestSuite(plan, backendStack))
      .toContain("environment, requires database, clock, outbox.");
    const unconstrained = JSON.parse(JSON.stringify(plan)) as TestPlanIr;
    const suite = unconstrained.suites.find((candidate) => candidate.layer === "backend");
    (suite?.harness as { requires: string[] }).requires = [];
    const source = emitStackTestSuite(unconstrained, backendStack);
    expect(source).toContain("environment.");
    expect(source).not.toContain("requires");
  });

  it("writes the application graph beside the plan under the default directory", () => {
    const bundle = emitTestSuiteBundle(plan, [backendStack], { application });
    expect(bundle.map((file) => file.path)).toEqual([
      "tests/application.test-plan.ts",
      "tests/application.ir.ts",
      "tests/backend.example.generated.test.ts",
    ]);
    const graph = bundle[1];
    expect(graph?.writeMode).toBe("overwrite");
    expect(graph?.contents).toContain("export const applicationIr");
    expect(JSON.parse(
      graph?.contents.slice(
        graph.contents.indexOf("= ") + 2,
        graph.contents.lastIndexOf(" as unknown"),
      ) ?? "null",
    )).toEqual(application);
  });
});

describe("contributing a generated suite to an application package", () => {
  it("emits the plan, the suite, and the dependencies the suite needs", () => {
    const target = createTestHarnessTarget({
      id: "test-example",
      provides: ["tests:backend"],
      requires: ["host:node"],
      stacks: (targetPlan, context) => {
        expect(context.application).toBe(application);
        expect(targetPlan.suites.map((suite) => suite.layer)).toEqual(["backend"]);
        return [backendStack];
      },
      devDependencies: { "@slopmissle/test-backend-sqlite": "workspace:*" },
    }, { layers: ["backend"], directory: "verification" });

    expect(target).toMatchObject({ id: "test-example", role: "verification", requires: ["host:node"] });
    const contribution = target.emit(packageContext);
    expect(contribution.files?.map((file) => file.path)).toEqual([
      "verification/application.test-plan.ts",
      "verification/application.ir.ts",
      "verification/backend.example.generated.test.ts",
    ]);
    expect(contribution.files?.every((file) => file.writeMode === "overwrite")).toBe(true);
    expect(contribution.scripts).toEqual({ test: "vitest run" });
    expect(contribution.devDependencies).toEqual({
      "@slopmissle/test-harness": "workspace:*",
      vitest: "^3.2.4",
      "@slopmissle/test-backend-sqlite": "workspace:*",
    });
  });

  it("declares no requirement and lowers every layer when the definition names none", () => {
    const target = createTestHarnessTarget({
      id: "test-all-layers",
      provides: ["tests:backend"],
      stacks: (targetPlan) => {
        expect(targetPlan.suites.map((suite) => suite.layer))
          .toEqual(["backend", "frontend", "e2e", "agent", "eval"]);
        return [backendStack];
      },
    });
    expect("requires" in target).toBe(false);
    const contribution = target.emit(packageContext);
    expect(contribution.files?.map((file) => file.path)).toEqual([
      "tests/application.test-plan.ts",
      "tests/application.ir.ts",
      "tests/backend.example.generated.test.ts",
    ]);
    expect(contribution.devDependencies).toEqual({
      "@slopmissle/test-harness": "workspace:*",
      vitest: "^3.2.4",
    });
  });
});
