import type { TestLayer, TestPlanIr, TestStep } from "@slopmissle/test-plan";
import type { TestValue } from "./values.js";

/**
 * What a harness observes after a step.
 *
 * Drivers report what happened rather than asserting, so one assertion
 * vocabulary works for every layer and every host. Every field is optional:
 * a driver that cannot observe something leaves it out, and the assertion that
 * needed it is reported as unverified rather than quietly passing.
 */
export interface TestObservation {
  /** Whether the operation was permitted at all. */
  readonly allowed: boolean;
  /** Why it was refused, when it was. */
  readonly denial?: "capability" | "policy" | "anonymous" | "signature" | "replay" | "rateLimit" | "idempotency";
  /** The value the operation produced. */
  readonly result?: TestValue;
  /** How many rows the operation returned, when it returns rows. */
  readonly count?: number;
  /** Error message, when the operation failed. */
  readonly error?: string;
  /** Events emitted while the step ran, in order. */
  readonly events?: readonly string[];
  /** Identifiers of anything the step rendered. */
  readonly rendered?: readonly string[];
  /** Render branch the step exercised, such as a collection's empty state. */
  readonly renderState?: "default" | "loading" | "empty" | "error" | "alternate";
  /** Named measurements the step produced. */
  readonly metrics?: Readonly<Record<string, number>>;

  /** Fixtures that have rows after the step. */
  readonly persisted?: readonly string[];
  /** Transactions the step rolled back. */
  readonly rolledBack?: readonly string[];
  /** Audit records the step wrote. */
  readonly audited?: readonly string[];
  /** Query caches the step invalidated. */
  readonly invalidatedCaches?: readonly string[];
  /** Search or vector indexes the step refreshed. */
  readonly refreshedIndexes?: readonly string[];
  /** Effects that handled an event during the step. */
  readonly effectsHandled?: readonly string[];
  /** Handlers the step invoked, by node id or by declared name. */
  readonly handlersInvoked?: readonly string[];
  /** Jobs the step scheduled, in scheduling order. */
  readonly jobsScheduled?: readonly string[];
  /** Workflows the step ran. */
  readonly workflowsRan?: readonly string[];
  /** The durable process state after the step. */
  readonly processState?: { readonly processId: string; readonly state: string };
  /** Compensations the step ran. */
  readonly compensations?: ReadonlyArray<{ readonly operationId: string; readonly compensatorId: string }>;
  /** Sync conflicts the step resolved. */
  readonly conflictsResolved?: ReadonlyArray<{ readonly syncId: string; readonly strategy: string }>;
  /** Idempotency policies the step deduplicated against. */
  readonly idempotent?: readonly string[];
  /** Rate limits the step tripped. */
  readonly rateLimited?: readonly string[];

  /** Actions the step dispatched. */
  readonly actions?: readonly string[];
  /** State fields the step updated. */
  readonly stateUpdates?: ReadonlyArray<{ readonly stateId: string; readonly field: string }>;
  /** Required fields a form refused to submit without. */
  readonly blockedFields?: readonly string[];
  /** The theme the surface rendered with. */
  readonly theme?: { readonly designSystemId: string; readonly mode: string };

  /** Tools an agent called. */
  readonly toolCalls?: readonly string[];
  /** Entities an agent read. */
  readonly reads?: readonly string[];
  /** Guards an agent stopped at. */
  readonly guardsHonored?: readonly string[];
  /** Handoffs that occurred. */
  readonly handoffs?: ReadonlyArray<{ readonly handoffId: string; readonly toAgentId: string }>;
  /** Rubric score in the range 0 to 1, for scored evaluations. */
  readonly score?: number;
  /** Rubric criteria the run satisfied. */
  readonly criteriaMet?: readonly string[];

  /** Whether an expression the case named held. */
  readonly expressionHeld?: boolean;
  /** Free-form detail an assertion or a report wants to see. */
  readonly detail?: Readonly<Record<string, TestValue>>;
}

export const allowedObservation: TestObservation = { allowed: true };

/**
 * The seam between a generated suite and a real application.
 *
 * A driver executes one step and reports what happened. Every layer shares the
 * interface; a layer that cannot execute a step throws
 * `UnsupportedTestStepError`, and the harness records that as a failure of the
 * case rather than of the run.
 */
export interface TestPlanDriver {
  readonly layer: TestLayer;
  readonly name: string;
  /** Prepares the world for one case. */
  setUp?: (caseId: string) => Promise<void> | void;
  /** Releases anything the case held, whether or not it passed. */
  tearDown?: (caseId: string) => Promise<void> | void;
  /** Runs one step and reports the observation it produced. */
  execute: (step: TestStep, context: TestStepContext) => Promise<TestObservation> | TestObservation;
  /**
   * The key of a row this driver has already seeded for the entity.
   *
   * An operation that looks a record up by key needs a key that exists, which
   * only the stack holding the data can supply. `occurrence` distinguishes the
   * inputs of one step, so an operation comparing two records of the same
   * entity is handed two different rows.
   */
  resolveSeededKey?: (
    entityId: string,
    occurrence: number,
    field?: string,
  ) => string | number | undefined;
}

export interface TestStepContext {
  readonly plan: TestPlanIr;
  readonly caseId: string;
  readonly stepIndex?: number;
  readonly layer: TestLayer;
  /** Input values the harness generated for this step, by name. */
  readonly inputs: Readonly<Record<string, TestValue>>;
  /** Observations from earlier steps of the same case, oldest first. */
  readonly history: readonly TestObservation[];
}

export class UnsupportedTestStepError extends Error {
  constructor(readonly step: TestStep, driver: string) {
    super(`Driver ${driver} cannot execute step ${step.kind}`);
    this.name = "UnsupportedTestStepError";
  }
}

export interface RecordedStep {
  readonly step: TestStep;
  readonly inputs: Readonly<Record<string, TestValue>>;
  readonly observation: TestObservation;
}

export interface RecordingDriver extends TestPlanDriver {
  /** Every step the driver executed, in order. */
  readonly recorded: readonly RecordedStep[];
  readonly setUpCalls: readonly string[];
  readonly tearDownCalls: readonly string[];
}

export interface RecordingDriverOptions {
  readonly layer?: TestLayer;
  readonly name?: string;
  /** Overrides the observation for chosen steps. */
  readonly observe?: (step: TestStep, context: TestStepContext) => TestObservation | undefined;
}

/**
 * A driver that executes nothing and reports only what a step itself declares.
 *
 * It makes a generated suite runnable before any host exists, which is how the
 * suites and the evaluator are tested. It never invents an observation that
 * would satisfy an assertion about application behavior.
 */
export function createRecordingDriver(options: RecordingDriverOptions = {}): RecordingDriver {
  const recorded: RecordedStep[] = [];
  const setUpCalls: string[] = [];
  const tearDownCalls: string[] = [];
  return {
    layer: options.layer ?? "backend",
    name: options.name ?? "recording",
    recorded,
    setUpCalls,
    tearDownCalls,
    setUp(caseId) {
      setUpCalls.push(caseId);
    },
    tearDown(caseId) {
      tearDownCalls.push(caseId);
    },
    execute(step, context) {
      const observation = options.observe?.(step, context) ?? declaredObservation(step);
      recorded.push({ step, inputs: context.inputs, observation });
      return observation;
    },
  };
}

/** What a step declares about itself, with no application behind it. */
function declaredObservation(step: TestStep): TestObservation {
  switch (step.kind) {
    case "receiveWebhook":
      if (step.signature === "invalid") return { allowed: false, denial: "signature" };
      if (step.signature === "replayed") return { allowed: false, denial: "replay" };
      return allowedObservation;
    case "authenticate":
      return { allowed: true, detail: { actorId: step.actorId } };
    case "navigate":
      return { allowed: true, rendered: [step.viewId], detail: { path: step.path } };
    case "render":
      return {
        allowed: true,
        rendered: [step.targetId],
        ...(step.mode ? { detail: { mode: step.mode } } : {}),
      };
    case "seed":
      return { allowed: true, count: step.count, persisted: [step.fixtureId] };
    case "advanceProcess":
      return { allowed: true, processState: { processId: step.processId, state: step.to } };
    case "dispatchAction":
      return { allowed: true, actions: [step.actionId] };
    case "emitEvent":
      return { allowed: true, events: [step.eventId] };
    case "runWorkflow":
      return { allowed: true, workflowsRan: [step.workflowId] };
    default:
      return allowedObservation;
  }
}
