import type { ApplicationIr, Node } from "@slopmissle/ir";
import {
  createHttpJsonConformanceDriver,
  HttpJsonResponseError,
  type HttpJsonEntrypointKind,
  type HttpJsonInvocationShape,
  type HttpJsonRoute,
  type HttpJsonTransportBinding,
} from "@slopmissle/http-json";
import {
  UnsupportedTestStepError,
  createTestHarnessTarget,
  defaultSuiteTimeouts,
  type TestHarnessTargetOptions,
  type TestObservation,
  type TestPlanDriver,
  type TestStackDescriptor,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import type { TestActor, TestFixture, TestPlanIr, TestStep } from "@slopmissle/test-plan";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

export class HttpE2eDriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HttpE2eDriverError";
  }
}

/** What the driver asks a host to seed before a case runs. */
export interface HttpE2eSeedRequest {
  readonly caseId: string;
  readonly plan: TestPlanIr;
  readonly fixture: TestFixture;
  readonly count: number;
  /** The actor the case has authenticated as, when it has. */
  readonly actor?: TestActor;
  /** Invariant the seeded rows must break, when the case demands one. */
  readonly violateInvariantId?: string;
}

/** What the driver asks a host to fetch when a case walks a route. */
export interface HttpE2ePageRequest {
  readonly path: string;
  readonly routeName: string;
  readonly viewId: string;
  readonly actor?: TestActor;
}

export interface HttpE2eDriverOptions {
  /** The application whose entrypoint names the steps resolve against. */
  readonly application: ApplicationIr;
  /**
   * The wired HTTP/JSON binding of the application under test.
   *
   * The binding is whatever `createHttpJsonTransportAdapter(...).bind(...)`
   * returned for the host: its routes and its `handle` are the deployed ones,
   * so every call this driver makes travels the real request and response path.
   */
  readonly binding: HttpJsonTransportBinding<HttpJsonInvocationShape>;
  /** Origin the driver builds request URLs against. */
  readonly baseUrl?: string;
  /** Headers that make the host recognise an authenticated actor. */
  readonly principalHeaders?: (actor: TestActor) => HeadersInit;
  /** Seeds fixture rows; without it a seeding step is out of reach. */
  readonly seed?: (request: HttpE2eSeedRequest) => Promise<number | void> | number | void;
  /** Fetches a route as a browser would; without it navigation is out of reach. */
  readonly page?: (request: HttpE2ePageRequest) => Promise<Response>;
  /** Resets host state between cases, so one case cannot see another's writes. */
  readonly setUpCase?: (caseId: string) => Promise<void> | void;
  readonly tearDownCase?: (caseId: string) => Promise<void> | void;
  /** Overrides the driver name that appears in failure messages. */
  readonly name?: string;
}

function namesOf(application: ApplicationIr, kind: Node["kind"]): ReadonlyMap<string, string> {
  return new Map(application.nodes.filter((node) => node.kind === kind).map((node) => [node.id, node.name]));
}

/**
 * The status codes the transport answers a refusal with.
 *
 * A refusal is only named when the response itself says which one it was; any
 * other failure is reported as an error so no assertion about denial passes on
 * a guess.
 */
function denialFor(status: number): TestObservation["denial"] | undefined {
  if (status === 401) return "anonymous";
  if (status === 403) return "policy";
  if (status === 429) return "rateLimit";
  return undefined;
}

function rowsOf(result: unknown): number | undefined {
  if (Array.isArray(result)) return result.length;
  if (result && typeof result === "object" && Array.isArray((result as { items?: unknown[] }).items)) {
    return (result as { items: unknown[] }).items.length;
  }
  return result === null || result === undefined ? 0 : 1;
}

/**
 * Executes end-to-end cases over an application's real HTTP/JSON transport.
 *
 * The driver takes a bound transport rather than assembling one, because every
 * decision that makes a call meaningful — which persistence is attached, how a
 * request becomes a principal, which policies guard an entrypoint — belongs to
 * the application being verified. Building a binding here from a manifest and a
 * dispatcher would leave the driver choosing those on the application's behalf,
 * and an observation drawn from a transport this driver invented would say
 * nothing about the deployed one. Handed a real binding, the driver only builds
 * requests, reads responses, and reports what the wire actually said.
 */
export function createHttpE2eTestDriver(options: HttpE2eDriverOptions): TestPlanDriver {
  const name = options.name ?? "http-e2e";
  const queries = namesOf(options.application, "query");
  const actions = namesOf(options.application, "action");
  const mutations = namesOf(options.application, "mutation");
  const binding = options.binding;

  /** The actor the case authenticated as, resent on every later call. */
  let session: TestActor | undefined;

  const conformance = createHttpJsonConformanceDriver<HttpJsonInvocationShape>({
    ...(options.baseUrl === undefined ? {} : { baseUrl: options.baseUrl }),
    principalHeaders: (principal) => {
      // The only principal handed to the conformance driver is the remembered
      // actor, so identity comparison narrows it without a cast.
      const actor = principal === session ? session : undefined;
      return actor && options.principalHeaders ? options.principalHeaders(actor) : {};
    },
  });

  const routeFor = (kind: HttpJsonEntrypointKind, entrypoint: string): HttpJsonRoute | undefined =>
    binding.routes.find((route) => route.kind === kind && route.name === entrypoint);

  const actorOf = (context: TestStepContext, actorId: string): TestActor => {
    const actor = context.plan.actors.find((candidate) => candidate.id === actorId);
    if (!actor) throw new HttpE2eDriverError(`Plan has no actor ${actorId}`);
    return actor;
  };

  const call = async (
    step: TestStep,
    kind: HttpJsonEntrypointKind,
    entrypoint: string,
    input: Readonly<Record<string, TestValue>>,
  ): Promise<TestObservation> => {
    if (!routeFor(kind, entrypoint)) {
      throw new UnsupportedTestStepError(step, `${name}: host serves no ${kind} route ${entrypoint}`);
    }
    try {
      const result = await conformance.invoke(binding, {
        kind,
        name: entrypoint,
        request: { input, ...(session === undefined ? {} : { principal: session }) },
      });
      const count = rowsOf(result);
      return {
        allowed: true,
        ...(count === undefined ? {} : { count }),
        // The body was parsed from the JSON response, so it is already a
        // test value; nothing is reshaped on the way to the assertion.
        result: result as TestValue,
      };
    } catch (error) {
      if (!(error instanceof HttpJsonResponseError)) throw error;
      const denial = denialFor(error.status);
      return {
        allowed: false,
        ...(denial === undefined ? {} : { denial }),
        error: `${error.status} ${error.code}: ${error.message}`,
      };
    }
  };

  const navigate = async (step: Extract<TestStep, { kind: "navigate" }>): Promise<TestObservation> => {
    if (!options.page) {
      throw new UnsupportedTestStepError(step, `${name}: host serves no pages`);
    }
    const response = await options.page({
      path: step.path,
      routeName: step.routeName,
      viewId: step.viewId,
      ...(session === undefined ? {} : { actor: session }),
    });
    if (!response.ok) {
      const denial = denialFor(response.status);
      return {
        allowed: false,
        ...(denial === undefined ? {} : { denial }),
        error: `${response.status} fetching ${step.path}`,
        detail: { path: step.path },
      };
    }
    return { allowed: true, rendered: [step.viewId], detail: { path: step.path } };
  };

  const seed = async (
    step: Extract<TestStep, { kind: "seed" }>,
    context: TestStepContext,
  ): Promise<TestObservation> => {
    if (!options.seed) {
      throw new UnsupportedTestStepError(step, `${name}: host exposes no seeding`);
    }
    const fixture = context.plan.fixtures.find((candidate) => candidate.id === step.fixtureId);
    if (!fixture) throw new HttpE2eDriverError(`Plan has no fixture ${step.fixtureId}`);
    try {
      const seeded = await options.seed({
        caseId: context.caseId,
        plan: context.plan,
        fixture,
        count: step.count,
        ...(session === undefined ? {} : { actor: session }),
        ...(step.violateInvariantId === undefined ? {} : { violateInvariantId: step.violateInvariantId }),
      });
      return {
        allowed: true,
        count: typeof seeded === "number" ? seeded : step.count,
        persisted: [step.fixtureId],
      };
    } catch (error) {
      return { allowed: false, error: error instanceof Error ? error.message : String(error) };
    }
  };

  return {
    layer: "e2e",
    name,
    async setUp(caseId) {
      session = undefined;
      await options.setUpCase?.(caseId);
    },
    async tearDown(caseId) {
      session = undefined;
      await options.tearDownCase?.(caseId);
    },
    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "authenticate": {
          session = actorOf(context, step.actorId);
          return { allowed: true, detail: { actorId: step.actorId } };
        }
        case "seed":
          return seed(step, context);
        case "navigate":
          return navigate(step);
        case "invokeQuery": {
          const entrypoint = queries.get(step.queryId);
          if (!entrypoint) throw new HttpE2eDriverError(`Unknown query ${step.queryId}`);
          return call(step, "query", entrypoint, context.inputs);
        }
        case "invokeMutation": {
          // Mutations are not transport entrypoints of their own: the runtime
          // exposes the action that invokes one, so a mutation with no action
          // in front of it has no HTTP surface to drive.
          const invoker = options.application.edges.find(
            (edge) => edge.kind === "invokes" && edge.to === step.mutationId && actions.has(edge.from),
          );
          const actionId = invoker?.from;
          const entrypoint = actionId === undefined ? undefined : actions.get(actionId);
          if (actionId === undefined || entrypoint === undefined) {
            if (!mutations.has(step.mutationId)) {
              throw new HttpE2eDriverError(`Unknown mutation ${step.mutationId}`);
            }
            throw new UnsupportedTestStepError(step, `${name}: no action exposes ${step.mutationId}`);
          }
          const observation = await call(step, "action", entrypoint, context.inputs);
          return observation.allowed ? { ...observation, actions: [actionId] } : observation;
        }
        case "dispatchAction": {
          const entrypoint = actions.get(step.actionId);
          if (!entrypoint) throw new HttpE2eDriverError(`Unknown action ${step.actionId}`);
          const observation = await call(step, "action", entrypoint, context.inputs);
          return observation.allowed ? { ...observation, actions: [step.actionId] } : observation;
        }
        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

export interface HttpE2eStackOptions {
  readonly driverModuleSpecifier?: string;
  readonly driverArguments?: readonly string[];
  readonly imports?: readonly string[];
  readonly timeoutMs?: number;
}

/**
 * The stack descriptor a generated end-to-end suite is emitted from.
 *
 * The default arguments name a host module the generated package supplies,
 * because only the package knows how its transport is wired; an application
 * that wires it elsewhere overrides `driverArguments` and `imports`.
 */
export function httpE2eStack(options: HttpE2eStackOptions = {}): TestStackDescriptor {
  return {
    id: "http",
    layer: "e2e",
    driverModuleSpecifier: options.driverModuleSpecifier ?? "@slopmissle/test-e2e-http",
    driverFactory: "createHttpE2eTestDriver",
    driverArguments: options.driverArguments ?? ["{ application: applicationIr, ...createHttpE2eTestHost() }"],
    imports: options.imports ?? (options.driverArguments
      ? []
      : [
        `import { applicationIr } from "../src/generated.js";`,
        `import { createHttpE2eTestHost } from "../src/test-host.js";`,
      ]),
    timeoutMs: options.timeoutMs ?? defaultSuiteTimeouts.e2e,
  };
}

/** Contributes the HTTP-transport end-to-end suite to a generated application package. */
export function httpE2eTestTarget(
  options: TestHarnessTargetOptions & HttpE2eStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: "test-e2e-http",
      provides: ["tests:e2e"],
      stacks: () => [httpE2eStack(options)],
      devDependencies: { "@slopmissle/test-e2e-http": "workspace:*" },
    },
    { layers: ["e2e"], ...options },
  );
}
