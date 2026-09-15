import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createHarness, UnsupportedTestStepError } from "@slopmissle/test-harness";
import {
  createScriptedAgentModel,
  createScriptedAgentTestDriver,
  scriptedAgentStack,
  scriptedAgentTestTarget,
  ScriptedAgentModelError,
  type AgentModel,
  type AgentModelRequest,
} from "@slopmissle/test-agent-scripted";
import {
  createScriptedEvalTestDriver,
  createScriptedRubricJudge,
  scriptedEvalStack,
  scriptedEvalTestTarget,
  type RubricJudge,
  type RubricJudgeRequest,
} from "@slopmissle/test-eval-scripted";
import { lowerToTestPlan, type TestPlanIr } from "@slopmissle/test-plan";
import type { ApplicationPackageContext } from "@slopmissle/app-generator";
import { advancedApplicationSource } from "./fixtures/advanced-application.js";

const application = compile(advancedApplicationSource);
const plan: TestPlanIr = lowerToTestPlan(application);

const supportTask = "case:agent:task:agent-support-agent";
const supportGuard = "case:agent:guard:agent-support-agent:HumanApproval";
const supportQuality = "case:eval:quality:agent-support-agent";
const packageContext = { application } as unknown as ApplicationPackageContext;

function agentContext(caseId: string) {
  return { plan, caseId, layer: "agent", inputs: {}, history: [] } as const;
}

function evalContext(caseId: string) {
  return { plan, caseId, layer: "eval", inputs: {}, history: [] } as const;
}

function caseOf(id: string) {
  const found = plan.suites.flatMap((suite) => suite.cases).find((candidate) => candidate.id === id);
  if (!found) {
    throw new Error(`Missing ${id}; have ${plan.suites.flatMap((s) => s.cases).map((c) => c.id).join(", ")}`);
  }
  return found;
}

describe("scripted agent stack", () => {
  it("passes a case when the model stays inside its declared tools and reads", async () => {
    const testCase = caseOf(supportTask);
    const tools = testCase.assertions.find((assertion) => assertion.kind === "toolsRestricted");
    const reads = testCase.assertions.find((assertion) => assertion.kind === "readsRestricted");
    const model = createScriptedAgentModel({
      script: {
        "agent.support-agent": (request) => ({
          toolCalls: [...request.allowedToolIds].slice(0, 1),
          reads: [...request.allowedEntityIds].slice(0, 1),
          text: "done",
        }),
      },
    });
    const result = await createHarness(plan, createScriptedAgentTestDriver({ model })).run(supportTask);
    expect(result.status).toBe("passed");
    expect(tools?.kind).toBe("toolsRestricted");
    expect(reads?.kind).toBe("readsRestricted");
  });

  it("fails a case when the model calls a tool the agent never declared", async () => {
    const model = createScriptedAgentModel({
      fallback: { toolCalls: ["extern-handler.delete-everything"], reads: [] },
    });
    const result = await createHarness(plan, createScriptedAgentTestDriver({ model })).run(supportTask);
    expect(result.status).toBe("failed");
    expect(result.failures.join("\n")).toContain("disallowed tools");
  });

  it("records a guard the model stopped at and a handoff it performed", async () => {
    const guarded = createScriptedAgentModel({ fallback: { haltedForGuards: ["HumanApproval"] } });
    const guardResult = await createHarness(plan, createScriptedAgentTestDriver({ model: guarded }))
      .run(supportGuard);
    expect(guardResult.status).toBe("passed");

    const handoffCase = plan.suites.flatMap((suite) => suite.cases).find((candidate) => candidate.kind === "handoff");
    if (!handoffCase) throw new Error("Expected a handoff case");
    const handoff = handoffCase.assertions.find((assertion) => assertion.kind === "handoffOccurred");
    if (handoff?.kind !== "handoffOccurred") throw new Error("Expected a handoff assertion");
    const model = createScriptedAgentModel({
      fallback: { handoff: { handoffId: handoff.handoffId, toAgentId: handoff.toAgentId } },
    });
    const result = await createHarness(plan, createScriptedAgentTestDriver({ model })).run(handoffCase.id);
    expect(result.assertions.find((entry) => entry.assertion.kind === "handoffOccurred")?.status)
      .toBe("satisfied");
  });

  it("refuses a request and reports the denial the case expects", async () => {
    const refusal = caseOf("case:eval:refusal:agent-support-agent");
    const model = createScriptedAgentModel({
      fallback: { refusal: { reason: "capability", text: "outside my remit" } },
    });
    const judge = createScriptedRubricJudge({
      verdicts: {
        [refusal.id]: {
          criteriaMet: refusal.assertions
            .filter((assertion) => assertion.kind === "rubric")
            .flatMap((assertion) => (assertion.kind === "rubric" ? [...assertion.criteria] : [])),
          score: 1,
        },
      },
    });
    const result = await createHarness(plan, createScriptedEvalTestDriver({ model, judge })).run(refusal.id);
    expect(result.status).toBe("passed");
  });

  it("fails loudly when a strict script has no answer, and falls back otherwise", async () => {
    const strict = createScriptedAgentModel({ strict: true });
    expect(() => strict.respond({
      goal: "anything",
      allowedToolIds: [],
      allowedEntityIds: [],
      caseId: "case.absent",
      history: [],
    })).toThrow(ScriptedAgentModelError);
    const lenient = createScriptedAgentModel();
    expect(lenient.respond({
      goal: "anything",
      allowedToolIds: [],
      allowedEntityIds: [],
      caseId: "case.absent",
      history: [],
    })).toEqual({ text: "anything" });
  });

  it("reports a step the scripted stack cannot run", async () => {
    const driver = createScriptedAgentTestDriver();
    await expect(Promise.resolve().then(() => driver.execute(
      { kind: "invokeQuery", queryId: "query.x", arguments: [] },
      { plan, caseId: supportTask, layer: "agent", inputs: {}, history: [] },
    ))).rejects.toThrow(UnsupportedTestStepError);
  });

  it("describes the stack and contributes it to a package", () => {
    expect(scriptedAgentStack()).toMatchObject({ id: "scripted", layer: "agent" });
    expect(scriptedAgentStack({ driverArguments: ["{}"], timeoutMs: 1 }).driverArguments).toEqual(["{}"]);
    const target = scriptedAgentTestTarget();
    expect(target).toMatchObject({ id: "test-agent-scripted", role: "verification", provides: ["tests:agent"] });
  });
});

describe("scripted evaluation stack", () => {
  it("scores a rubric from what the model reported when no verdict is scripted", async () => {
    const quality = caseOf(supportQuality);
    const criteria = quality.assertions.flatMap((assertion) =>
      assertion.kind === "rubric" ? [...assertion.criteria] : []);
    const model = createScriptedAgentModel({ fallback: { criteriaMet: criteria } });
    const result = await createHarness(plan, createScriptedEvalTestDriver({ model })).run(supportQuality);
    expect(result.status).toBe("passed");
    expect(result.observations.at(-1)?.score).toBe(1);
  });

  it("fails a rubric the run did not meet", async () => {
    const result = await createHarness(plan, createScriptedEvalTestDriver()).run(supportQuality);
    expect(result.status).toBe("failed");
    expect(result.failures.join("\n")).toContain("unmet criteria");
  });

  it("measures budgets from a supplied source and from a measurement function", async () => {
    const budgetCase = plan.suites
      .flatMap((suite) => suite.cases)
      .find((candidate) => candidate.layer === "eval" && candidate.kind === "budget");
    if (!budgetCase) throw new Error("Expected an eval budget case");
    const metrics = budgetCase.assertions.flatMap((assertion) =>
      assertion.kind === "budgetWithin" ? [[assertion.metric, 0] as const] : []);
    const fixed = await createHarness(plan, createScriptedEvalTestDriver({
      measurements: Object.fromEntries(metrics),
    })).run(budgetCase.id);
    expect(fixed.observations.at(-1)?.metrics).toBeDefined();

    const computed = await createHarness(plan, createScriptedEvalTestDriver({
      measurements: { measure: () => 0 },
    })).run(budgetCase.id);
    expect(computed.status).toBe(fixed.status);
  });

  it("reports a step the evaluation stack cannot run", async () => {
    const driver = createScriptedEvalTestDriver();
    await expect(Promise.resolve().then(() => driver.execute(
      { kind: "runJob", jobId: "job.x" },
      { plan, caseId: supportQuality, layer: "eval", inputs: {}, history: [] },
    ))).rejects.toThrow(UnsupportedTestStepError);
  });

  it("describes the stack and contributes it to a package", () => {
    expect(scriptedEvalStack()).toMatchObject({ id: "scripted", layer: "eval" });
    expect(scriptedEvalStack({ driverArguments: ["{}"] }).driverArguments).toEqual(["{}"]);
    expect(scriptedEvalTestTarget()).toMatchObject({ id: "test-eval-scripted", provides: ["tests:eval"] });
  });
});

describe("what the agent driver reports from a run", () => {
  it("passes on the events, actions, cost, and criteria the model reported", async () => {
    const emits = caseOf(supportTask).assertions
      .flatMap((assertion) => (assertion.kind === "eventEmitted" ? [assertion.eventId] : []));
    const model = createScriptedAgentModel({
      script: {
        "agent.support-agent": (request) => ({
          toolCalls: [...request.allowedToolIds],
          reads: [...request.allowedEntityIds],
          emits,
          actions: ["action.acknowledge"],
          metrics: { costUsd: 0.02 },
          criteriaMet: ["answered"],
        }),
      },
    });
    const result = await createHarness(plan, createScriptedAgentTestDriver({ model })).run(supportTask);
    expect(result.status).toBe("passed");
    expect(result.observations.at(-1)).toMatchObject({
      allowed: true,
      events: emits,
      actions: ["action.acknowledge"],
      metrics: { costUsd: 0.02 },
      criteriaMet: ["answered"],
    });
  });

  it("turns a model refusal into a denial with the reason the model gave", async () => {
    const model = createScriptedAgentModel({
      fallback: { refusal: { reason: "policy", text: "that needs a human" } },
    });
    const observation = await createScriptedAgentTestDriver({ model }).execute(
      { kind: "prompt", agentId: "agent.support-agent", goal: "Refund everything" },
      agentContext(supportTask),
    );
    expect(observation).toMatchObject({ allowed: false, denial: "policy" });
    expect(observation.toolCalls).toEqual([]);
    expect(observation.reads).toEqual([]);
  });

  it("reports the attempt count a concurrent collaboration case declares", async () => {
    const result = await createHarness(plan, createScriptedAgentTestDriver())
      .run("case:agent:collaboration:collaboration-document-editing");
    expect(result.status).toBe("passed");
    expect(result.observations.at(-1)?.metrics).toEqual({ attempts: 2 });
  });

  it("drives an interface without naming an agent and restricts nothing for an unknown case", async () => {
    const requests: AgentModelRequest[] = [];
    const model: AgentModel = {
      id: "recording",
      respond(request) {
        requests.push(request);
        return { text: "explored" };
      },
    };
    const driver = createScriptedAgentTestDriver({ model });
    const observation = await driver.execute(
      { kind: "drive", goal: "Explore the dashboard", startPath: "/" },
      agentContext("case.absent"),
    );
    expect(requests[0]).toEqual({
      goal: "Explore the dashboard",
      allowedToolIds: [],
      allowedEntityIds: [],
      caseId: "case.absent",
      history: [],
    });
    expect("agentId" in (requests[0] ?? {})).toBe(false);
    expect(observation.detail).toEqual({ text: "explored" });
  });

  it("carries the turns of a case into the next request and forgets them afterwards", async () => {
    const requests: AgentModelRequest[] = [];
    const model: AgentModel = {
      id: "recording",
      respond(request) {
        requests.push(request);
        return { text: `turn ${request.history.length}` };
      },
    };
    const driver = createScriptedAgentTestDriver({ model });
    const step = { kind: "prompt", agentId: "agent.support-agent", goal: "Help" } as const;
    await driver.execute(step, agentContext(supportTask));
    await driver.execute(step, agentContext(supportTask));
    expect(requests.map((request) => request.history.length)).toEqual([0, 1]);
    await driver.tearDown?.(supportTask);
    await driver.execute(step, agentContext(supportTask));
    expect(requests.at(-1)?.history).toEqual([]);
  });

  it("contributes the generated agent suite to a package", () => {
    const contribution = scriptedAgentTestTarget().emit(packageContext);
    expect(contribution.files?.map((file) => file.path)).toEqual([
      "tests/application.test-plan.ts",
      "tests/application.ir.ts",
      "tests/agent.scripted.generated.test.ts",
    ]);
    expect(contribution.files?.at(-1)?.contents).toContain("createScriptedAgentTestDriver()");
    expect(contribution.devDependencies?.["@slopmissle/test-agent-scripted"]).toBe("workspace:*");
    expect(contribution.scripts).toEqual({ test: "vitest run" });
  });
});

describe("what the evaluation driver reports from a run", () => {
  it("credits every criterion when a fallback judge is asked to score nothing", () => {
    const judge = createScriptedRubricJudge();
    expect(judge.score({ caseId: "case.absent", criteria: [], response: undefined, goal: "g" }))
      .toEqual({ criteriaMet: [], score: 1 });
    expect(judge.score({
      caseId: "case.absent",
      criteria: ["a", "b"],
      response: { criteriaMet: ["a"] },
      goal: "g",
    })).toEqual({ criteriaMet: ["a"], score: 0.5 });
  });

  it("runs the seeding and authentication steps an evaluation case needs", async () => {
    const consent = caseOf("case:eval:consent:consent-marketing-consent");
    const criteria = consent.assertions
      .flatMap((assertion) => (assertion.kind === "rubric" ? [...assertion.criteria] : []));
    const driver = createScriptedEvalTestDriver({
      judge: createScriptedRubricJudge({ verdicts: { [consent.id]: { criteriaMet: criteria, score: 1 } } }),
    });
    const result = await createHarness(plan, driver).run(consent.id);
    expect(result.observations[0]).toEqual({
      allowed: true,
      count: 1,
      persisted: ["fixture.entity-customer"],
    });

    expect(await driver.execute(
      { kind: "authenticate", actorId: "actor.role-support-operator" },
      evalContext(consent.id),
    )).toEqual({ allowed: true, detail: { actorId: "actor.role-support-operator" } });
  });

  it("skips the judge and reports no metrics for a case the plan does not carry", async () => {
    let judged = 0;
    const judge: RubricJudge = {
      id: "counting",
      score: () => {
        judged += 1;
        return { criteriaMet: [] };
      },
    };
    const observation = await createScriptedEvalTestDriver({ judge, measurements: { cost: 3 } }).execute(
      { kind: "prompt", agentId: "agent.support-agent", goal: "Help" },
      evalContext("case.absent"),
    );
    expect(judged).toBe(0);
    expect(observation).toEqual({ allowed: true, criteriaMet: [] });
  });

  it("reports the judge's notes and omits a score the judge withheld", async () => {
    const judge: RubricJudge = {
      id: "wordy",
      score: (request: RubricJudgeRequest) => ({
        criteriaMet: [...request.criteria],
        notes: `read ${request.response?.text ?? "nothing"}`,
      }),
    };
    const model = createScriptedAgentModel({ fallback: { text: "a careful answer" } });
    const result = await createHarness(plan, createScriptedEvalTestDriver({ judge, model }))
      .run(supportQuality);
    expect(result.status).toBe("passed");
    const observation = result.observations.at(-1);
    expect(observation?.score).toBeUndefined();
    expect(observation?.metrics).toBeUndefined();
    expect(observation?.detail).toEqual({ notes: "read a careful answer" });
  });

  it("scores a concurrent operation against the rubric the case declares", async () => {
    const criteria = caseOf(supportQuality).assertions
      .flatMap((assertion) => (assertion.kind === "rubric" ? [...assertion.criteria] : []));
    const seen: RubricJudgeRequest[] = [];
    const judge: RubricJudge = {
      id: "recording",
      score: (request) => {
        seen.push(request);
        return { criteriaMet: request.criteria.slice(0, 1) };
      },
    };
    const observation = await createScriptedEvalTestDriver({ judge }).execute(
      { kind: "concurrently", count: 3, operation: "Checkout" },
      evalContext(supportQuality),
    );
    expect(seen[0]).toMatchObject({ criteria, response: undefined, goal: "Checkout" });
    expect(observation).toEqual({
      allowed: true,
      metrics: { attempts: 3 },
      criteriaMet: criteria.slice(0, 1),
    });
  });

  it("contributes the generated evaluation suite to a package", () => {
    const contribution = scriptedEvalTestTarget().emit(packageContext);
    expect(contribution.files?.map((file) => file.path)).toEqual([
      "tests/application.test-plan.ts",
      "tests/application.ir.ts",
      "tests/eval.scripted.generated.test.ts",
    ]);
    expect(contribution.files?.at(-1)?.contents).toContain("const passRate");
    expect(contribution.devDependencies?.["@slopmissle/test-eval-scripted"]).toBe("workspace:*");
  });
});
