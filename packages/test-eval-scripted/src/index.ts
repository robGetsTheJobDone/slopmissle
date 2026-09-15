import {
  UnsupportedTestStepError,
  createTestHarnessTarget,
  defaultSuiteTimeouts,
  type TestHarnessTargetOptions,
  type TestObservation,
  type TestPlanDriver,
  type TestStackDescriptor,
  type TestStepContext,
} from "@slopmissle/test-harness";
import {
  createScriptedAgentModel,
  type AgentModel,
  type AgentModelResponse,
} from "@slopmissle/test-agent-scripted";
import type { TestAssertion, TestStep } from "@slopmissle/test-plan";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

/**
 * Scores one run against the criteria a rubric assertion declares.
 *
 * An eval is only as trustworthy as its judge, so the judge is an explicit
 * seam: a scripted judge keeps the suite deterministic, and a model-backed
 * judge implements the same interface.
 */
export interface RubricJudge {
  readonly id: string;
  score(request: RubricJudgeRequest): Promise<RubricJudgeVerdict> | RubricJudgeVerdict;
}

export interface RubricJudgeRequest {
  readonly caseId: string;
  readonly criteria: readonly string[];
  /** What the run produced, for the judge to read. */
  readonly response: AgentModelResponse | undefined;
  readonly goal: string;
}

export interface RubricJudgeVerdict {
  /** Criteria the run satisfied. */
  readonly criteriaMet: readonly string[];
  /** Overall score in the range 0 to 1. */
  readonly score?: number;
  readonly notes?: string;
}

export interface ScriptedRubricJudgeOptions {
  readonly id?: string;
  /** Verdicts by case id. */
  readonly verdicts?: Readonly<Record<string, RubricJudgeVerdict>>;
  /**
   * Used when no verdict is scripted. Defaults to crediting every criterion the
   * model itself reported meeting, and nothing else.
   */
  readonly fallback?: (request: RubricJudgeRequest) => RubricJudgeVerdict;
}

/** A judge whose verdicts are written down in advance. */
export function createScriptedRubricJudge(options: ScriptedRubricJudgeOptions = {}): RubricJudge {
  const verdicts = options.verdicts ?? {};
  const fallback = options.fallback ??
    ((request: RubricJudgeRequest): RubricJudgeVerdict => {
      const claimed = new Set(request.response?.criteriaMet ?? []);
      const met = request.criteria.filter((criterion) => claimed.has(criterion));
      return { criteriaMet: met, score: request.criteria.length === 0 ? 1 : met.length / request.criteria.length };
    });
  return {
    id: options.id ?? "scripted-judge",
    score(request) {
      return verdicts[request.caseId] ?? fallback(request);
    },
  };
}

/** Measurements a budget or telemetry case reads back. */
export interface EvalMeasurementSource {
  /** Returns the measurement for one metric, or undefined when unmeasured. */
  measure(metric: string, context: { readonly caseId: string; readonly operation: string }):
    | number
    | undefined;
}

export interface ScriptedEvalDriverOptions {
  readonly model?: AgentModel;
  readonly judge?: RubricJudge;
  /** Metric values by name, or a source that computes them. */
  readonly measurements?: Readonly<Record<string, number>> | EvalMeasurementSource;
  readonly name?: string;
}

function rubricCriteria(context: TestStepContext): string[] {
  const testCase = context.plan.suites
    .flatMap((suite) => suite.cases)
    .find((candidate) => candidate.id === context.caseId);
  return (testCase?.assertions ?? [])
    .filter((assertion: TestAssertion): assertion is Extract<TestAssertion, { kind: "rubric" }> =>
      assertion.kind === "rubric")
    .flatMap((assertion) => [...assertion.criteria]);
}

function measurementsFor(
  source: ScriptedEvalDriverOptions["measurements"],
  metrics: readonly string[],
  caseId: string,
  operation: string,
): Record<string, number> {
  if (!source) return {};
  const values: Record<string, number> = {};
  for (const metric of metrics) {
    const value = typeof (source as EvalMeasurementSource).measure === "function"
      ? (source as EvalMeasurementSource).measure(metric, { caseId, operation })
      : (source as Record<string, number>)[metric];
    if (value !== undefined) values[metric] = value;
  }
  return values;
}

function budgetMetrics(context: TestStepContext): string[] {
  const testCase = context.plan.suites
    .flatMap((suite) => suite.cases)
    .find((candidate) => candidate.id === context.caseId);
  return (testCase?.assertions ?? [])
    .filter((assertion: TestAssertion): assertion is Extract<TestAssertion, { kind: "budgetWithin" }> =>
      assertion.kind === "budgetWithin")
    .map((assertion) => assertion.metric);
}

/**
 * Drives the eval layer: prompts a model, scores the result with a judge, and
 * reports measurements for budget and telemetry cases.
 */
export function createScriptedEvalTestDriver(
  options: ScriptedEvalDriverOptions = {},
): TestPlanDriver {
  const model = options.model ?? createScriptedAgentModel();
  const judge = options.judge ?? createScriptedRubricJudge();
  const name = options.name ?? `scripted-eval(${model.id}/${judge.id})`;

  return {
    layer: "eval",
    name,
    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "seed":
          return { allowed: true, count: step.count, persisted: [step.fixtureId] };
        case "authenticate":
          return { allowed: true, detail: { actorId: step.actorId } };
        case "prompt": {
          const response = await model.respond({
            agentId: step.agentId,
            goal: step.goal,
            allowedToolIds: [],
            allowedEntityIds: [],
            caseId: context.caseId,
            history: [],
          });
          const criteria = rubricCriteria(context);
          const verdict = criteria.length > 0
            ? await judge.score({ caseId: context.caseId, criteria, response, goal: step.goal })
            : { criteriaMet: [] };
          const metrics = {
            ...response.metrics,
            ...measurementsFor(options.measurements, budgetMetrics(context), context.caseId, step.agentId),
            ...(verdict.score === undefined ? {} : { score: verdict.score }),
          };
          return {
            allowed: response.refusal === undefined,
            ...(response.refusal ? { denial: response.refusal.reason } : {}),
            ...(verdict.score === undefined ? {} : { score: verdict.score }),
            criteriaMet: verdict.criteriaMet,
            ...(Object.keys(metrics).length > 0 ? { metrics } : {}),
            ...(verdict.notes ? { detail: { notes: verdict.notes } } : {}),
          };
        }
        case "concurrently": {
          const metrics = {
            attempts: step.count,
            ...measurementsFor(options.measurements, budgetMetrics(context), context.caseId, step.operation),
          };
          const criteria = rubricCriteria(context);
          const verdict = criteria.length > 0
            ? await judge.score({ caseId: context.caseId, criteria, response: undefined, goal: step.operation })
            : { criteriaMet: [] };
          return {
            allowed: true,
            metrics,
            ...(criteria.length > 0 ? { criteriaMet: verdict.criteriaMet } : {}),
          };
        }
        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

export interface ScriptedEvalStackOptions {
  readonly driverModuleSpecifier?: string;
  readonly driverArguments?: readonly string[];
  readonly timeoutMs?: number;
}

/** The stack descriptor a generated eval suite is emitted from. */
export function scriptedEvalStack(options: ScriptedEvalStackOptions = {}): TestStackDescriptor {
  return {
    id: "scripted",
    layer: "eval",
    driverModuleSpecifier: options.driverModuleSpecifier ?? "@slopmissle/test-eval-scripted",
    driverFactory: "createScriptedEvalTestDriver",
    ...(options.driverArguments ? { driverArguments: options.driverArguments } : {}),
    timeoutMs: options.timeoutMs ?? defaultSuiteTimeouts.eval,
  };
}

/** Contributes the scored evaluation suite to a generated application package. */
export function scriptedEvalTestTarget(
  options: TestHarnessTargetOptions & ScriptedEvalStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: "test-eval-scripted",
      provides: ["tests:eval"],
      stacks: () => [scriptedEvalStack(options)],
      devDependencies: { "@slopmissle/test-eval-scripted": "workspace:*" },
    },
    { layers: ["eval"], ...options },
  );
}
