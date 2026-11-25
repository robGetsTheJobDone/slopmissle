import type { InputOverride, TestCase, TestLayer, TestPlanIr, TestStep } from "@slopmissle/test-plan";
import { evaluateAssertion, type AssertionResult } from "./assertions.js";
import { UnsupportedTestStepError, type TestObservation, type TestPlanDriver, type TestStepContext } from "./drivers.js";
import { generateValue, violatingValue, type TestValue } from "./values.js";

/**
 * How a case ended.
 *
 * `unsupported` is its own outcome because a stack may legitimately be unable
 * to run a step: a database-backed backend driver cannot deliver a webhook. It
 * must not read as a pass, and it must not read as a defect in the application.
 */
export type CaseStatus = "passed" | "failed" | "unsupported";

export interface CaseResult {
  readonly caseId: string;
  readonly name: string;
  readonly layer: TestLayer;
  readonly status: CaseStatus;
  /** True only when the case ran and every assertion it could decide held. */
  readonly passed: boolean;
  /** Steps this stack cannot execute, in the order they were reached. */
  readonly unsupportedSteps: readonly string[];
  readonly observations: readonly TestObservation[];
  readonly assertions: readonly AssertionResult[];
  /** Assertions no driver observation could decide. */
  readonly unverified: readonly AssertionResult[];
  readonly failures: readonly string[];
}

export interface SuiteResult {
  readonly layer: TestLayer;
  readonly passed: boolean;
  readonly cases: readonly CaseResult[];
  /** Cases the stack could not run, which nothing else verified. */
  readonly unsupported: readonly CaseResult[];
}

export interface HarnessOptions {
  /** Treat assertions the driver cannot observe as failures. Defaults to false. */
  readonly strict?: boolean;
  /** Seed prefix for generated input, so a whole run reproduces. */
  readonly seed?: string;
}

export class TestHarnessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestHarnessError";
  }
}

function inputsFor(
  step: TestStep,
  seed: string,
  resolveSeededKey?: (entityId: string, occurrence: number, field?: string) => string | number | undefined,
): Record<string, TestValue> {
  const occurrences = new Map<string, number>();
  const named = (
    values: ReadonlyArray<{ name: string; generator: Parameters<typeof generateValue>[0] }>,
    // Satisfying values come first so a negative case still gets past every
    // guard except the one it means to break.
    ...groups: ReadonlyArray<readonly InputOverride[] | undefined>
  ): Record<string, TestValue> => {
    const overrides = groups.flatMap((group) => [...(group ?? [])]);
    const inputs: Record<string, TestValue> = Object.fromEntries(values.map((value) =>
      [value.name, generateValue(value.generator, `${seed}.${value.name}`)]));
    for (const entry of overrides) {
      const declared = values.find((value) => value.name === entry.name);
      if (!declared) continue;
      // The plan says how to break this input: a value it refuses, another
      // input's value, or, absent both, whatever violates its type's contract.
      const occurrence = entry.seededKeyOf === undefined
        ? 0
        : occurrences.set(entry.seededKeyOf, (occurrences.get(entry.seededKeyOf) ?? 0) + 1)
          .get(entry.seededKeyOf) as number - 1;
      const seededKey = entry.seededKeyOf === undefined
        ? undefined
        : resolveSeededKey?.(entry.seededKeyOf, occurrence, entry.seededField);
      inputs[entry.name] = seededKey !== undefined
        ? seededKey
        : entry.sameAs !== undefined
          ? inputs[entry.sameAs] ?? violatingValue(declared.generator)
          : entry.value !== undefined ? entry.value : violatingValue(declared.generator);
    }
    return inputs;
  };
  switch (step.kind) {
    case "invokeQuery":
      return named(step.arguments, step.satisfyingInputs, step.violatingInputs);
    case "invokeMutation":
      return named(step.inputs, step.satisfyingInputs, step.violatingInputs);
    case "emitEvent":
      return named(step.fields);
    case "interact":
      return step.fields ? named(step.fields) : {};
    case "render":
      return named(step.bindings);
    default:
      return {};
  }
}

export interface Harness {
  readonly plan: TestPlanIr;
  readonly driver: TestPlanDriver;
  run(caseId: string): Promise<CaseResult>;
  runSuite(layer?: TestLayer): Promise<SuiteResult>;
}

export function createHarness(
  plan: TestPlanIr,
  driver: TestPlanDriver,
  options: HarnessOptions = {},
): Harness {
  const cases = new Map<string, { testCase: TestCase; layer: TestLayer }>();
  for (const suite of plan.suites) {
    for (const testCase of suite.cases) cases.set(testCase.id, { testCase, layer: suite.layer });
  }
  const seedPrefix = options.seed ?? plan.application.id;

  const run = async (caseId: string): Promise<CaseResult> => {
    const entry = cases.get(caseId);
    if (!entry) throw new TestHarnessError(`Unknown case ${caseId}`);
    const { testCase, layer } = entry;
    const observationsByStep = new Map<number, TestObservation>();
    const failures: string[] = [];
    const unsupportedSteps: string[] = [];
    await driver.setUp?.(caseId);
    try {
      for (const [index, step] of testCase.steps.entries()) {
        const inputs = inputsFor(
          step,
          `${seedPrefix}.${caseId}.${index}`,
          driver.resolveSeededKey?.bind(driver),
        );
        const context: TestStepContext = { plan, caseId, stepIndex: index, layer, inputs, history: [...observationsByStep.values()] };
        try {
          observationsByStep.set(index, await driver.execute(step, context));
        } catch (error) {
          if (error instanceof UnsupportedTestStepError) {
            unsupportedSteps.push(step.kind);
            continue;
          }
          const message = error instanceof Error ? error.message : String(error);
          observationsByStep.set(index, { allowed: false, error: message });
          failures.push(`step ${index} (${step.kind}) threw: ${message}`);
        }
      }
    } finally {
      await driver.tearDown?.(caseId);
    }

    const observations = [...observationsByStep.values()];
    const assertions = testCase.assertions.map((assertion) => evaluateAssertion(assertion, observations, observationsByStep));
    const incomplete = unsupportedSteps.length > 0;
    for (const result of assertions) {
      if (result.status === "violated" && !incomplete) {
        failures.push(`${result.assertion.kind}: ${result.detail}`);
      }
      if (result.status === "unverified" && (options.strict || testCase.kind === "journey") && !incomplete) {
        failures.push(`${result.assertion.kind} unverified: ${result.detail}`);
      }
    }
    const status: CaseStatus = failures.length > 0 ? "failed" : incomplete ? "unsupported" : "passed";
    return {
      caseId,
      name: testCase.name,
      layer,
      status,
      passed: status === "passed",
      unsupportedSteps,
      observations,
      assertions,
      unverified: assertions.filter((result) => result.status === "unverified"),
      failures,
    };
  };

  return {
    plan,
    driver,
    run,
    async runSuite(layer = driver.layer) {
      const suite = plan.suites.find((candidate) => candidate.layer === layer);
      if (!suite) throw new TestHarnessError(`Plan has no ${layer} suite`);
      const results: CaseResult[] = [];
      for (const testCase of suite.cases) results.push(await run(testCase.id));
      return {
        layer,
        passed: results.every((result) => result.status !== "failed"),
        cases: results,
        unsupported: results.filter((result) => result.status === "unsupported"),
      };
    },
  };
}
