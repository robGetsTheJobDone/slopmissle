import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToTestPlan, summarizeTestPlan, type TestCase, type TestPlanIr } from "@slopmissle/test-plan";
import { advancedApplicationSource } from "./fixtures/advanced-application.js";

const plan: TestPlanIr = lowerToTestPlan(compile(advancedApplicationSource));

function cases(layer: TestCase["layer"], kind?: string): TestCase[] {
  return plan.suites
    .filter((suite) => suite.layer === layer)
    .flatMap((suite) => suite.cases)
    .filter((testCase) => kind === undefined || testCase.kind === kind);
}

function only(layer: TestCase["layer"], kind: string): TestCase {
  const matches = cases(layer, kind);
  if (matches.length === 0) throw new Error(`No ${layer} case of kind ${kind}`);
  return matches[0] as TestCase;
}

describe("test-plan lowering across every advanced node family", () => {
  it("plans durable process, saga, consistency, and sync verification", () => {
    expect(cases("backend", "process-transition").length).toBeGreaterThan(0);
    expect(only("backend", "process-transition").steps[0]).toMatchObject({ kind: "advanceProcess" });
    expect(cases("backend", "process-transition").flatMap((testCase) => testCase.steps)
      .map((step) => (step.kind === "advanceProcess" ? step.via.kind : step.kind)))
      .toEqual(expect.arrayContaining(["event", "operation"]));
    expect(only("backend", "process-timeout").steps).toMatchObject([
      { kind: "advanceProcess", via: { kind: "timeout", after: { value: 24, unit: "hours" } } },
    ]);
    expect(only("backend", "process-compensation").assertions[0]).toMatchObject({ kind: "compensated" });
    expect(cases("backend", "saga-compensation")).toHaveLength(3);
    expect(only("backend", "consistency").assertions[0]).toMatchObject({ kind: "expression", always: true });
    expect(cases("backend", "sync-conflict").map((testCase) => testCase.assertions[0]))
      .toMatchObject([
        { kind: "conflictResolved", strategy: "merge" },
        { kind: "conflictResolved", strategy: "lastWriterWins" },
      ]);
  });

  it("plans evolution, spec, property, and declared scenario verification", () => {
    expect(only("backend", "migration")).toMatchObject({
      priority: "critical",
      tags: ["migration", "expandContract"],
    });
    expect(only("backend", "spec").steps).toMatchObject([{ kind: "seed", count: 25 }]);
    expect(only("backend", "property").steps).toMatchObject([{ kind: "concurrently", count: 50 }]);
    const scenario = only("backend", "scenario");
    expect(scenario.steps.map((step) => step.kind)).toEqual(["callFactory", "callFactory", "call"]);
    expect(scenario.assertions).toContainEqual({
      kind: "eventEmitted",
      eventId: "event.payment-captured",
      count: "once",
    });
  });

  it("plans agent behavior, guards, budgets, handoffs, and collaboration", () => {
    const task = cases("agent", "task").find((testCase) => testCase.name.startsWith("SupportAgent"));
    expect(task?.assertions).toContainEqual({
      kind: "toolsRestricted",
      allowedToolIds: ["extern-handler.find-order", "extern-handler.refund-order", "extern-handler.escalate-ticket"],
    });
    expect(task?.assertions.some((assertion) => assertion.kind === "readsRestricted")).toBe(true);
    expect(only("agent", "guard")).toMatchObject({
      priority: "critical",
      assertions: [{ kind: "guardHonored", policy: "HumanApproval" }],
    });
    expect(only("agent", "budget").assertions[0]).toMatchObject({
      kind: "budgetWithin",
      metric: "cost",
      value: 1,
      unit: "usd",
      per: "conversation",
    });
    expect(only("agent", "handoff").assertions[0]).toMatchObject({
      kind: "handoffOccurred",
      toAgentId: "agent.billing-agent",
    });
    expect(only("agent", "collaboration").tags).toContain("crdt");
  });

  it("plans scored evaluations for agents, budgets, telemetry, and governance", () => {
    expect(cases("eval", "quality")).toHaveLength(2);
    expect(only("eval", "quality").scoring).toEqual({ samples: 20, passThreshold: 0.9 });
    expect(only("eval", "refusal").assertions[0]).toEqual({ kind: "denied", reason: "capability" });
    expect(cases("eval", "budget").map((testCase) => testCase.assertions.length)).toEqual([4, 3]);
    expect(only("eval", "observability").assertions).toContainEqual({
      kind: "budgetWithin",
      metric: "failureRate",
      operator: ">",
      value: 5,
      unit: "percent",
    });
    expect(only("eval", "governance").assertions[0]).toMatchObject({
      kind: "rubric",
      criteria: expect.arrayContaining(["data stays in brazil", "retained for 5 years", "stored encrypted"]),
    });
    expect(only("eval", "consent").assertions[0]).toMatchObject({
      kind: "rubric",
      criteria: ["no marketing use without consent", "revocation takes effect immediately"],
    });
  });

  it("covers every verifiable node and reports the rest as diagnostics", () => {
    const summary = summarizeTestPlan(plan);
    expect(summary.totalCases).toBeGreaterThan(30);
    expect(summary.byLayer.agent).toBeGreaterThan(0);
    expect(summary.byLayer.eval).toBeGreaterThan(0);
    expect(plan.coverage.every((entry) => entry.caseIds.length > 0)).toBe(true);
    expect(plan.uncovered).toEqual([]);
    expect(plan.diagnostics).toEqual([]);
  });
});
