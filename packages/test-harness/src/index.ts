import type {
  ApplicationPackageContext,
  ApplicationPackageContribution,
  ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import { lowerToTestPlan, type TestLayer, type TestPlanIr } from "@slopmissle/test-plan";
import {
  emitTestSuiteBundle,
  type TestStackDescriptor,
  type TestSuiteBundleOptions,
} from "./emit.js";
import type { CaseResult } from "./harness.js";

export * from "./values.js";
export * from "./drivers.js";
export * from "./assertions.js";
export * from "./harness.js";
export * from "./emit.js";

/**
 * A one-line report of why a case failed, empty when it passed.
 *
 * Generated suites assert on this string so a failure names the assertion and
 * what the driver actually observed, instead of a bare boolean.
 */
export function describeFailures(result: CaseResult | undefined): string {
  if (!result || result.failures.length === 0) return "";
  return [`${result.caseId} (${result.layer}) failed:`, ...result.failures.map((failure) => `  - ${failure}`)]
    .join("\n");
}

/** Why a case did not run on this stack, for a skip message. */
export function describeUnsupported(result: CaseResult): string {
  return `${result.caseId} needs steps this stack cannot run: ${[...new Set(result.unsupportedSteps)].join(", ")}`;
}

export interface TestHarnessTargetOptions extends TestSuiteBundleOptions {
  /** Restricts the plan to the layers this target verifies. */
  readonly layers?: readonly TestLayer[];
}

export interface TestHarnessTargetDefinition {
  /** Contributor id, unique across selected targets. */
  readonly id: string;
  /** Capabilities the target advertises, such as `tests:frontend`. */
  readonly provides: readonly string[];
  /** Capabilities the target needs from the rest of the package. */
  readonly requires?: readonly string[];
  /** The stacks to emit suites for, given the application being generated. */
  readonly stacks: (plan: TestPlanIr, context: ApplicationPackageContext) => readonly TestStackDescriptor[];
  /** Packages the generated suites import at runtime. */
  readonly devDependencies?: Readonly<Record<string, string>>;
}

/**
 * Builds the application-package contributor for one verification stack.
 *
 * Every combination package (a layer bound to a renderer, host, or model) wraps
 * this, so they all contribute files, scripts, and dependencies identically.
 */
export function createTestHarnessTarget(
  definition: TestHarnessTargetDefinition,
  options: TestHarnessTargetOptions = {},
): ApplicationTargetContributor {
  return {
    id: definition.id,
    role: "verification",
    provides: definition.provides,
    ...(definition.requires ? { requires: definition.requires } : {}),
    emit(context: ApplicationPackageContext): ApplicationPackageContribution {
      const plan = lowerToTestPlan(
        context.application,
        ...(options.layers ? [{ layers: options.layers }] : []),
      );
      const bundle = emitTestSuiteBundle(plan, definition.stacks(plan, context), {
        ...options,
        application: context.application,
      });
      return {
        files: bundle.map((file) => ({
          path: file.path,
          contents: file.contents,
          writeMode: file.writeMode,
        })),
        devDependencies: {
          "@slopmissle/test-harness": "workspace:*",
          vitest: "^3.2.4",
          ...definition.devDependencies,
        },
        scripts: { test: "vitest run" },
      };
    },
  };
}
