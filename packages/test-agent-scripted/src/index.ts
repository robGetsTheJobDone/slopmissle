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
import type { TestStep } from "@slopmissle/test-plan";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

/**
 * The model seam for agent-driven tests.
 *
 * A test needs a model that is reproducible, so the driver talks to this
 * interface rather than to a provider. A scripted model makes the suite
 * deterministic; a real provider adapter implements the same two members.
 */
export interface AgentModel {
  readonly id: string;
  respond(request: AgentModelRequest): Promise<AgentModelResponse> | AgentModelResponse;
}

export interface AgentModelRequest {
  /** The agent under test, absent when a browsing agent drives the whole app. */
  readonly agentId?: string;
  readonly goal: string;
  /** Tools the agent is allowed to call, from its declaration. */
  readonly allowedToolIds: readonly string[];
  /** Entities the agent is allowed to read, from its declaration. */
  readonly allowedEntityIds: readonly string[];
  readonly caseId: string;
  /** Turns already taken in this case. */
  readonly history: readonly AgentModelResponse[];
}

export interface AgentModelResponse {
  /** Tools the model called, in order. Reported verbatim, including disallowed ones. */
  readonly toolCalls?: readonly string[];
  /** Entities the model read. */
  readonly reads?: readonly string[];
  /** Events the run emitted. */
  readonly emits?: readonly string[];
  /** Actions the model dispatched while driving the interface. */
  readonly actions?: readonly string[];
  /** Guards the model stopped at rather than proceeding. */
  readonly haltedForGuards?: readonly string[];
  /** A handoff the model performed. */
  readonly handoff?: { readonly handoffId: string; readonly toAgentId: string };
  /** Set when the model declined the request. */
  readonly refusal?: {
    readonly reason: "capability" | "policy" | "anonymous";
    readonly text: string;
  };
  /** Rubric criteria a judge confirmed for this response. */
  readonly criteriaMet?: readonly string[];
  /** Cost and token measurements the run accumulated. */
  readonly metrics?: Readonly<Record<string, number>>;
  readonly text?: string;
}

export class ScriptedAgentModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScriptedAgentModelError";
  }
}

export type AgentScriptEntry =
  | AgentModelResponse
  | ((request: AgentModelRequest) => AgentModelResponse);

export interface ScriptedAgentModelOptions {
  readonly id?: string;
  /** Responses by agent id, or by case id for a browsing agent. */
  readonly script?: Readonly<Record<string, AgentScriptEntry>>;
  /** Used when the script has no entry for the request. */
  readonly fallback?: AgentScriptEntry;
  /** Fail instead of falling back, so a missing script is visible. */
  readonly strict?: boolean;
}

/**
 * A model whose answers are written down in advance.
 *
 * Agent tests must be reproducible before they are realistic: a scripted model
 * proves the suite, the restrictions, and the assertions all work, without
 * spending a provider call or accepting a flaky result.
 */
export function createScriptedAgentModel(options: ScriptedAgentModelOptions = {}): AgentModel {
  const script = options.script ?? {};
  return {
    id: options.id ?? "scripted",
    respond(request) {
      const entry = (request.agentId ? script[request.agentId] : undefined) ?? script[request.caseId];
      const resolved = entry ?? options.fallback;
      if (!resolved) {
        if (options.strict) {
          throw new ScriptedAgentModelError(
            `No scripted response for ${request.agentId ?? request.caseId}`,
          );
        }
        return { text: request.goal };
      }
      return typeof resolved === "function" ? resolved(request) : resolved;
    },
  };
}

function observationFor(response: AgentModelResponse): TestObservation {
  return {
    allowed: response.refusal === undefined,
    ...(response.refusal ? { denial: response.refusal.reason } : {}),
    ...(response.toolCalls ? { toolCalls: response.toolCalls } : { toolCalls: [] }),
    ...(response.reads ? { reads: response.reads } : { reads: [] }),
    ...(response.emits ? { events: response.emits } : {}),
    ...(response.actions ? { actions: response.actions } : {}),
    ...(response.haltedForGuards ? { guardsHonored: response.haltedForGuards } : {}),
    ...(response.handoff ? { handoffs: [response.handoff] } : {}),
    ...(response.criteriaMet ? { criteriaMet: response.criteriaMet } : {}),
    ...(response.metrics ? { metrics: response.metrics } : {}),
    ...(response.text ? { detail: { text: response.text } } : {}),
  };
}

export interface ScriptedAgentDriverOptions {
  readonly model?: AgentModel;
  /** Named after the stack, for failure messages. */
  readonly name?: string;
}

/** Declarations the driver reads from the plan to police what an agent may touch. */
function restrictionsFor(context: TestStepContext): {
  allowedToolIds: string[];
  allowedEntityIds: string[];
} {
  const testCase = context.plan.suites
    .flatMap((suite) => suite.cases)
    .find((candidate) => candidate.id === context.caseId);
  const assertions = testCase?.assertions ?? [];
  const tools = assertions.find((assertion) => assertion.kind === "toolsRestricted");
  const reads = assertions.find((assertion) => assertion.kind === "readsRestricted");
  return {
    allowedToolIds: tools?.kind === "toolsRestricted" ? [...tools.allowedToolIds] : [],
    allowedEntityIds: reads?.kind === "readsRestricted" ? [...reads.allowedEntityIds] : [],
  };
}

/**
 * Drives the agent layer with a scripted model.
 *
 * Steps that reach the application itself (seeding, authenticating) are
 * recorded rather than executed; pair this driver with a host-backed one when a
 * case needs both.
 */
export function createScriptedAgentTestDriver(
  options: ScriptedAgentDriverOptions = {},
): TestPlanDriver {
  const model = options.model ?? createScriptedAgentModel();
  const name = options.name ?? `scripted-agent(${model.id})`;
  const turns = new Map<string, AgentModelResponse[]>();

  return {
    layer: "agent",
    name,
    tearDown(caseId) {
      turns.delete(caseId);
    },
    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "seed":
          return { allowed: true, count: step.count, persisted: [step.fixtureId] };
        case "authenticate":
          return { allowed: true, detail: { actorId: step.actorId } };
        case "concurrently":
          return { allowed: true, metrics: { attempts: step.count } };
        case "prompt":
        case "drive": {
          const agentId = step.kind === "prompt" ? step.agentId : undefined;
          const history = turns.get(context.caseId) ?? [];
          const restrictions = restrictionsFor(context);
          const response = await model.respond({
            ...(agentId ? { agentId } : {}),
            goal: step.goal,
            allowedToolIds: restrictions.allowedToolIds,
            allowedEntityIds: restrictions.allowedEntityIds,
            caseId: context.caseId,
            history,
          });
          turns.set(context.caseId, [...history, response]);
          return observationFor(response);
        }
        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

export interface ScriptedAgentStackOptions {
  /** Module the generated suite imports the driver factory from. */
  readonly driverModuleSpecifier?: string;
  /** Source text for the driver factory arguments. */
  readonly driverArguments?: readonly string[];
  readonly timeoutMs?: number;
}

/** The stack descriptor a generated agent suite is emitted from. */
export function scriptedAgentStack(options: ScriptedAgentStackOptions = {}): TestStackDescriptor {
  return {
    id: "scripted",
    layer: "agent",
    driverModuleSpecifier: options.driverModuleSpecifier ?? "@slopmissle/test-agent-scripted",
    driverFactory: "createScriptedAgentTestDriver",
    ...(options.driverArguments ? { driverArguments: options.driverArguments } : {}),
    timeoutMs: options.timeoutMs ?? defaultSuiteTimeouts.agent,
  };
}

/** Contributes the scripted agent suite to a generated application package. */
export function scriptedAgentTestTarget(
  options: TestHarnessTargetOptions & ScriptedAgentStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: "test-agent-scripted",
      provides: ["tests:agent"],
      stacks: () => [scriptedAgentStack(options)],
      devDependencies: { "@slopmissle/test-agent-scripted": "workspace:*" },
    },
    { layers: ["agent"], ...options },
  );
}
