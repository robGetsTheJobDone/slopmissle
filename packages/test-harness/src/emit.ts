import type { ApplicationIr } from "@slopmissle/ir";
import type { TestCase, TestLayer, TestPlanIr, TestSuite } from "@slopmissle/test-plan";

const banner = "// Generated from the Slopmissle test plan. Do not edit.";

/** Files a target writes but never overwrites, because a person owns them. */
export type TestSuiteWriteMode = "overwrite" | "preserve";

export interface GeneratedTestFile {
  readonly path: string;
  readonly contents: string;
  readonly writeMode: TestSuiteWriteMode;
}

export class TestHarnessEmitterError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(issues.join("\n"));
    this.name = "TestHarnessEmitterError";
  }
}

/**
 * One layer of the plan bound to one concrete stack.
 *
 * A combination package (frontend on react-dom, backend on node, and so on)
 * declares a descriptor and the shared emitter turns it into a suite, so every
 * stack produces the same suite shape and differs only where it must.
 */
export interface TestStackDescriptor {
  /** Stack identity, used in file names and suite titles. */
  readonly id: string;
  readonly layer: TestLayer;
  /** Module the generated suite imports its driver factory from. */
  readonly driverModuleSpecifier: string;
  /** Exported factory that builds the driver. */
  readonly driverFactory: string;
  /** Vitest environment the suite needs, when it is not the default. */
  readonly environment?: string;
  /** Per-case timeout in milliseconds. */
  readonly timeoutMs?: number;
  /** Arguments passed to the driver factory, as source text. */
  readonly driverArguments?: readonly string[];
  /** Extra import statements the driver factory call needs. */
  readonly imports?: readonly string[];
  /** Lines placed inside the describe block before the cases. */
  readonly preamble?: readonly string[];
}

export interface TestSuiteEmitterOptions {
  /** Module the generated suite imports its plan from. */
  readonly planModuleSpecifier?: string;
  /** Fail a case whose assertions the driver cannot observe. */
  readonly strict?: boolean;
  /** Overrides the descriptor's per-case timeout. */
  readonly timeoutMs?: number;
}

const quote = (value: string): string => JSON.stringify(value);

function indent(value: string, spaces: number): string {
  const prefix = " ".repeat(spaces);
  return value.split("\n").map((line) => (line === "" ? line : `${prefix}${line}`)).join("\n");
}

export const defaultSuiteTimeouts: Record<TestLayer, number> = {
  backend: 15_000,
  frontend: 15_000,
  e2e: 60_000,
  agent: 180_000,
  eval: 300_000,
};

function caseTitle(testCase: TestCase): string {
  return `${testCase.name} [${testCase.priority}]`;
}

function caseBlock(testCase: TestCase, timeoutMs: number): string {
  return [
    `it(${quote(caseTitle(testCase))}, async (context) => {`,
    `  const result = await harness.run(${quote(testCase.id)});`,
    `  if (result.status === "unsupported") context.skip(describeUnsupported(result));`,
    `  expect(describeFailures(result), describeFailures(result)).toBe("");`,
    `}, ${timeoutMs});`,
  ].join("\n");
}

/** An eval case is scored over repeated samples rather than passed or failed once. */
function scoredCaseBlock(testCase: TestCase, timeoutMs: number): string {
  const scoring = testCase.scoring ?? { samples: 1, passThreshold: 1 };
  return [
    `it(${quote(caseTitle(testCase))}, async () => {`,
    `  const outcomes = [];`,
    `  for (let sample = 0; sample < ${scoring.samples}; sample += 1) {`,
    `    outcomes.push(await harness.run(${quote(testCase.id)}));`,
    `  }`,
    `  const passRate = outcomes.filter((outcome) => outcome.passed).length / outcomes.length;`,
    `  expect(passRate, describeFailures(outcomes.find((outcome) => !outcome.passed)))`,
    `    .toBeGreaterThanOrEqual(${scoring.passThreshold});`,
    `}, ${timeoutMs});`,
  ].join("\n");
}

function suiteFor(plan: TestPlanIr, layer: TestLayer): TestSuite {
  const suite = plan.suites.find((candidate) => candidate.layer === layer);
  if (!suite) throw new TestHarnessEmitterError([`Plan has no ${layer} suite`]);
  return suite;
}

/** Emits the vitest suite for one layer of the plan on one stack. */
export function emitStackTestSuite(
  plan: TestPlanIr,
  stack: TestStackDescriptor,
  options: TestSuiteEmitterOptions = {},
): string {
  const suite = suiteFor(plan, stack.layer);
  const timeoutMs = options.timeoutMs ?? stack.timeoutMs ?? defaultSuiteTimeouts[stack.layer];
  const blocks = suite.cases.map((testCase) =>
    stack.layer === "eval" ? scoredCaseBlock(testCase, timeoutMs) : caseBlock(testCase, timeoutMs));
  const body = blocks.length > 0
    ? blocks.join("\n\n")
    : `it.skip(${quote(`has no ${stack.layer} cases`)}, () => {});`;
  const driverCall = `${stack.driverFactory}(${(stack.driverArguments ?? []).join(", ")})`;

  return [
    ...(stack.environment ? [`// @vitest-environment ${stack.environment}`] : []),
    banner,
    `// ${suite.description}`,
    `// Stack: ${stack.id}. Harness: ${suite.harness.runner} runner in a ${suite.harness.environment} environment` +
      (suite.harness.requires.length > 0 ? `, requires ${suite.harness.requires.join(", ")}.` : "."),
    "",
    `import { describe, expect, it } from "vitest";`,
    `import { createHarness, describeFailures, describeUnsupported } from "@slopmissle/test-harness";`,
    `import { applicationTestPlan } from ${quote(options.planModuleSpecifier ?? "./application.test-plan.js")};`,
    `import { ${stack.driverFactory} } from ${quote(stack.driverModuleSpecifier)};`,
    ...(stack.imports ?? []),
    "",
    `describe(${quote(`${plan.application.name} ${stack.layer} suite on ${stack.id}`)}, () => {`,
    ...(stack.preamble ?? []).map((line) => indent(line, 2)),
    `  const harness = createHarness(applicationTestPlan, ${driverCall}, { strict: ${options.strict === true} });`,
    "",
    indent(body, 2),
    `});`,
    "",
  ].join("\n");
}

/** Emits the application graph as a typed module the drivers execute against. */
export function emitApplicationIrModule(application: ApplicationIr): string {
  return [
    banner,
    `import type { ApplicationIr } from "@slopmissle/ir";`,
    "",
    `export const applicationIr = ${JSON.stringify(application, null, 2)} as unknown as ApplicationIr;`,
    "",
  ].join("\n");
}

/** Emits the plan itself as a typed module the suites import. */
export function emitTestPlanModule(plan: TestPlanIr): string {
  return [
    banner,
    `import type { TestPlanIr } from "@slopmissle/test-plan";`,
    "",
    `export const applicationTestPlan = ${JSON.stringify(plan, null, 2)} as unknown as TestPlanIr;`,
    "",
  ].join("\n");
}

export interface TestSuiteBundleOptions extends TestSuiteEmitterOptions {
  /** Directory the files are written under, relative to the package root. */
  readonly directory?: string;
  /**
   * The application graph, emitted beside the plan.
   *
   * Drivers execute against the canonical graph, and a generated package does
   * not otherwise export it, so the bundle carries its own copy.
   */
  readonly application?: ApplicationIr;
}

export function suiteFileName(stack: TestStackDescriptor): string {
  return `${stack.layer}.${stack.id}.generated.test.ts`;
}

/**
 * Emits the plan module plus one suite per stack.
 *
 * Every stack in one bundle shares the plan module, so a package can verify the
 * same application across several renderers or hosts without duplicating it.
 */
export function emitTestSuiteBundle(
  plan: TestPlanIr,
  stacks: readonly TestStackDescriptor[],
  options: TestSuiteBundleOptions = {},
): GeneratedTestFile[] {
  if (stacks.length === 0) throw new TestHarnessEmitterError(["At least one stack is required"]);
  const duplicates = stacks
    .map((stack) => suiteFileName(stack))
    .filter((name, index, names) => names.indexOf(name) !== index);
  if (duplicates.length > 0) {
    throw new TestHarnessEmitterError([...new Set(duplicates)].map((name) => `Stacks both emit ${name}`));
  }
  const directory = (options.directory ?? "tests").replace(/\/+$/, "");
  const path = (name: string) => (directory === "" ? name : `${directory}/${name}`);
  return [
    { path: path("application.test-plan.ts"), contents: emitTestPlanModule(plan), writeMode: "overwrite" },
    ...(options.application
      ? [{
        path: path("application.ir.ts"),
        contents: emitApplicationIrModule(options.application),
        writeMode: "overwrite" as const,
      }]
      : []),
    ...stacks.map((stack): GeneratedTestFile => ({
      path: path(suiteFileName(stack)),
      contents: emitStackTestSuite(plan, stack, options),
      writeMode: "overwrite",
    })),
  ];
}
