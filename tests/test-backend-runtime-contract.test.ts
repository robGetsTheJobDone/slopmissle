import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import type { ApplicationIr } from "@slopmissle/ir";
import {
  createHarness,
  UnsupportedTestStepError,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import {
  createCapabilityAuthorizer,
  createRuntimeBackendTestDriver,
  RuntimeBackendDriverError,
  type GeneratedEntrypoints,
  type RuntimePrincipal,
} from "@slopmissle/test-backend-runtime";
import { lowerToTestPlan, type TestPlanIr, type TestStep } from "@slopmissle/test-plan";
import { runtimeAssemblyManifest } from "../examples/restaurant/generated/runtime.sqlite.bootstrap.js";
import { createApplicationRuntimeHost } from "../examples/restaurant/generated/runtime.sqlite.lifecycle.js";
import { createApplicationEntrypoints } from "../examples/restaurant/generated/runtime.sqlite.entrypoints.js";

const project = compileProject(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const application = project.application;
const target = project.targets.find((candidate) => candidate.name === "Local");
if (!target) throw new Error("The restaurant example declares no Local target");
const persistenceId = target.persistenceId;
const plan: TestPlanIr = lowerToTestPlan(application, { layers: ["backend"] });

function driver() {
  return createRuntimeBackendTestDriver({
    application,
    persistenceId,
    runtime: {
      assembly: runtimeAssemblyManifest,
      createApplicationRuntimeHost: createApplicationRuntimeHost as never,
      createApplicationEntrypoints: createApplicationEntrypoints as never,
    },
    integrations: { NotificationGateway: { notifyRestaurantSubscribers: async () => undefined } },
  });
}

describe("capability decisions taken from the graph", () => {
  it("grants a capability only to the roles that were declared to grant it", async () => {
    const authorizer = createCapabilityAuthorizer(application);
    expect(authorizer.holds({ id: "user", roles: ["RestaurantAdmin"] }, "ManageRestaurants")).toBe(true);
    expect(authorizer.holds({ id: "user", roles: ["Bystander"] }, "ManageRestaurants")).toBe(false);
    await expect(authorizer.authorize({ id: null, roles: [] }, "ManageRestaurants"))
      .rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
    await expect(authorizer.authorize({ id: "user", roles: ["RestaurantAdmin"] }, "ManageRestaurants"))
      .resolves.toBeUndefined();
  });

  it("holds nothing for a role that grants nothing and for a capability nobody declared", async () => {
    const authorizer = createCapabilityAuthorizer(application);
    expect(authorizer.holds({ id: "user", roles: [] }, "ManageRestaurants")).toBe(false);
    expect(authorizer.holds({ id: "user", roles: ["RestaurantAdmin"] }, "RunTheKitchen")).toBe(false);
    expect(authorizer.holds({ id: "user", roles: ["RestaurantAdmin"] }, "capability.restaurant.manage"))
      .toBe(false);
    await expect(authorizer.authorize({ id: "user", roles: ["RestaurantAdmin"] }, "RunTheKitchen"))
      .rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
  });

  it("separates holding a capability from being allowed to use it while anonymous", async () => {
    const authorizer = createCapabilityAuthorizer(application);
    expect(authorizer.holds({ id: null, roles: ["RestaurantAdmin"] }, "ManageRestaurants")).toBe(true);
    await expect(authorizer.authorize({ id: null, roles: ["RestaurantAdmin"] }, "ManageRestaurants"))
      .rejects.toMatchObject({ code: "AUTHORIZATION_DENIED" });
  });

  it("ignores a grant whose ends are not a declared role and capability", () => {
    const authorizer = createCapabilityAuthorizer({
      ...application,
      edges: [
        ...application.edges,
        { kind: "grants", from: "role.absent", to: "capability.restaurant.manage" },
        { kind: "grants", from: "role.restaurant-admin", to: "capability.absent" },
      ],
    });
    expect(authorizer.holds({ id: "user", roles: ["RestaurantAdmin"] }, "ManageRestaurants")).toBe(true);
    expect(authorizer.holds({ id: "user", roles: ["RestaurantAdmin"] }, "capability.absent")).toBe(false);
  });
});

describe("the generated runtime as a backend stack", () => {
  it("runs a query through the emitted entrypoint against a real database", async () => {
    const result = await createHarness(plan, driver()).run("case:backend:query:query-restaurant-search");
    expect(result.status).toBe("passed");
    const queried = result.observations.at(-1);
    expect(queried?.allowed).toBe(true);
    expect(queried?.count).toBeGreaterThan(0);
  }, 30_000);

  it("decides a capability denial from the emitted code's own check", async () => {
    const result = await createHarness(plan, driver())
      .run("case:backend:authorization:query-restaurant-search");
    expect(result.status).toBe("passed");
    expect(result.observations.at(-1)).toMatchObject({ allowed: false, denial: "capability" });
  }, 30_000);

  it("reports the events a mutation emitted and the audit it wrote", async () => {
    const result = await createHarness(plan, driver())
      .run("case:backend:mutation:mutation-restaurant-set-active");
    expect(result.status).toBe("passed");
    const mutated = result.observations.at(-1);
    expect(mutated?.events).toContain("event.restaurant.active-changed");
    expect(mutated?.audited).toContain("audit.restaurant-administration");
  }, 30_000);

  it("runs a job through its entrypoint and counts the attempts it made", async () => {
    const result = await createHarness(plan, driver())
      .run("case:backend:job-retry:job-restaurant-audit-status");
    const ran = result.observations.at(-1);
    expect(ran?.metrics?.["attempts"]).toBe(1);
    expect(ran?.handlersInvoked).toContain("job.restaurant.audit-status");
  }, 30_000);

  it("leaves a step the stack cannot run unsupported rather than failing it", async () => {
    const result = await createHarness(plan, driver())
      .run("case:backend:webhook-signature:webhook-partner-status-inbound");
    expect(result.status).toBe("unsupported");
    expect(result.unsupportedSteps).toContain("receiveWebhook");
  }, 30_000);

  it("refuses an application with no persistence to bind", () => {
    expect(() => createRuntimeBackendTestDriver({
      application: { ...application, nodes: application.nodes.filter((node) => node.kind !== "persistence") },
      runtime: {
        assembly: runtimeAssemblyManifest,
        createApplicationRuntimeHost: createApplicationRuntimeHost as never,
        createApplicationEntrypoints: createApplicationEntrypoints as never,
      },
    })).toThrow(RuntimeBackendDriverError);
  });
});

interface InertLifecycleAdapter {
  start(): unknown;
  health(): { status: string };
  drain(): unknown;
  stop(): unknown;
}

interface CapturedCandidate {
  readonly adapters: {
    readonly persistence: {
      create(entity: string, values: Record<string, unknown>): Promise<unknown>;
      delete(entity: unknown, key: unknown): Promise<void>;
      enqueueOutbox(event: string, payload: unknown): Promise<string>;
      readonly [member: string]: unknown;
    };
    readonly integrations: Record<string, Record<string, () => Promise<unknown>>>;
    readonly blobs: Record<string, Record<string, unknown>>;
    readonly caches: Record<string, unknown>;
    readonly keyValues: Record<string, unknown>;
  };
  readonly configuration: Record<string, string>;
}

interface CapturedServices {
  authorize(principal: RuntimePrincipal, capability: string): Promise<void>;
  emit(event: string, payload: Record<string, unknown>): Promise<void>;
  loadAuthorizationResource(entity: string, key: unknown): Promise<unknown>;
  aggregate(operation: string, value: unknown): unknown;
  readonly audit: { readonly atomicity: string; append(record: { id: string }): void };
}

interface CapturedWiring {
  candidate?: CapturedCandidate;
  services?: CapturedServices;
  lifecycle?: {
    readonly persistence: InertLifecycleAdapter;
    readonly platform: InertLifecycleAdapter;
    readonly integrations: Record<string, InertLifecycleAdapter>;
  } | undefined;
  jobs?: Record<string, () => void>;
  started: number;
  stopped: number;
}

/**
 * A stand-in for the generated modules that records what the driver handed it.
 *
 * The driver's own contract is the wiring: which adapters, services and
 * lifecycle a generated application is given, and what it sees back from a
 * step. A recorded stand-in states that without asking the restaurant example
 * to declare an operation it does not have.
 */
function stubbedRuntime(entrypoints: Partial<GeneratedEntrypoints> = {}) {
  const wiring: CapturedWiring = { started: 0, stopped: 0 };
  const runtime = {
    assembly: {
      configurationKeys: ["DATABASE_URL"],
      integrations: [{ name: "NotificationGateway", operations: ["notifyRestaurantSubscribers", "ping"] }],
    },
    createApplicationRuntimeHost(candidate: unknown, services: unknown, lifecycle: unknown) {
      wiring.candidate = candidate as CapturedCandidate;
      wiring.services = services as CapturedServices;
      wiring.lifecycle = lifecycle as CapturedWiring["lifecycle"];
      return {
        runtime: candidate,
        lifecycle: {
          start: async () => {
            wiring.started += 1;
          },
          shutdown: async () => {
            wiring.stopped += 1;
          },
        },
      };
    },
    createApplicationEntrypoints(_host: unknown, jobs: unknown): GeneratedEntrypoints {
      wiring.jobs = jobs as Record<string, () => void>;
      return { queries: {}, actions: {}, jobs: {}, ...entrypoints };
    },
  };
  return { wiring, runtime };
}

function stubbedDriver(
  entrypoints: Partial<GeneratedEntrypoints> = {},
  bound: ApplicationIr = application,
) {
  const { wiring, runtime } = stubbedRuntime(entrypoints);
  return { wiring, instance: createRuntimeBackendTestDriver({ application: bound, persistenceId, runtime }) };
}

function stepContext(
  caseId: string,
  inputs: Record<string, TestValue> = {},
  testPlan: TestPlanIr = plan,
): TestStepContext {
  return { plan: testPlan, caseId, layer: "backend", inputs, history: [] };
}

const restaurantFixture = plan.fixtures.find((fixture) => fixture.entityId === "entity.restaurant");
if (!restaurantFixture) throw new Error("The restaurant plan declares no fixture for Restaurant");

const withTransaction: ApplicationIr = {
  ...application,
  nodes: [
    ...application.nodes,
    { kind: "transaction", id: "transaction.restaurant.toggle", name: "ToggleRestaurantActiveTransaction" },
  ],
};

describe("the platform the driver wires around a generated application", () => {
  it("supplies an adapter for every store the application declares", async () => {
    const { wiring, runtime } = stubbedRuntime();
    const instance = createRuntimeBackendTestDriver({
      application,
      persistenceId,
      runtime,
      name: "bistro-runtime",
    });
    expect(instance.name).toBe("bistro-runtime");

    await instance.setUp?.("case.wiring");
    const candidate = wiring.candidate;
    expect(Object.keys(candidate?.adapters.blobs ?? {})).toEqual(["MediaStore"]);
    expect(Object.keys(candidate?.adapters.caches ?? {})).toEqual(["RestaurantSearchCache"]);
    expect(Object.keys(candidate?.adapters.keyValues ?? {})).toEqual(["RuntimeState"]);
    expect(candidate?.configuration).toEqual({ DATABASE_URL: "test-DATABASE_URL" });
    expect(wiring.started).toBe(1);

    const media = candidate?.adapters.blobs["MediaStore"] ?? {};
    expect(media["capabilities"]).toEqual(new Set());
    for (const operation of [
      "beginUpload",
      "completeUpload",
      "abortUpload",
      "getMetadata",
      "createDownloadGrant",
      "recordScan",
      "delete",
    ]) {
      await expect((media[operation] as () => Promise<unknown>)()).resolves.toBeUndefined();
    }

    const gateway = candidate?.adapters.integrations["NotificationGateway"] ?? {};
    expect(Object.keys(gateway).sort()).toEqual(["notifyRestaurantSubscribers", "ping"]);
    await expect(gateway["ping"]?.()).resolves.toBeUndefined();

    expect(wiring.lifecycle?.platform.health()).toEqual({ status: "healthy" });
    expect(wiring.lifecycle?.platform.start()).toBeUndefined();
    expect(wiring.lifecycle?.platform.drain()).toBeUndefined();
    expect(wiring.lifecycle?.platform.stop()).toBeUndefined();
    expect(Object.keys(wiring.lifecycle?.integrations ?? {})).toEqual(["NotificationGateway"]);

    expect(wiring.services?.aggregate("count", 7)).toBe(7);
    expect(wiring.services?.audit.atomicity).toBe("transactional");

    await instance.tearDown?.("case.wiring");
    expect(wiring.stopped).toBe(1);
  });

  it("prefers the integration and blob store the options supply over the inert ones", async () => {
    const notified: unknown[] = [];
    const store = { capabilities: new Set(["read"]) };
    const { wiring, runtime } = stubbedRuntime();
    const instance = createRuntimeBackendTestDriver({
      application,
      persistenceId,
      runtime,
      integrations: {
        NotificationGateway: {
          notifyRestaurantSubscribers: ((payload: unknown) => {
            notified.push(payload);
            return Promise.resolve();
          }) as never,
        },
      },
      blobs: { MediaStore: store },
    });

    await instance.setUp?.("case.overrides");
    expect(wiring.candidate?.adapters.blobs["MediaStore"]).toBe(store);
    const gateway = wiring.candidate?.adapters.integrations["NotificationGateway"] ?? {};
    await (gateway["notifyRestaurantSubscribers"] as (payload: unknown) => Promise<void>)({ id: "restaurant-1" });
    expect(notified).toEqual([{ id: "restaurant-1" }]);
    expect(typeof gateway["ping"]).toBe("function");
    await instance.tearDown?.("case.overrides");
  });
});

describe("steps the runtime backend driver runs", () => {
  it("drives an action through the entrypoint generated for it", async () => {
    const requests: unknown[] = [];
    const { instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async (request) => {
          requests.push(request);
          return { toggled: true };
        },
      },
    });

    await instance.setUp?.("case.action");
    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.action", { id: "restaurant-1" }),
    );
    expect(observation).toEqual({
      allowed: true,
      result: { toggled: true },
      actions: ["action.restaurant.toggle-active"],
      events: [],
    });
    expect(requests).toEqual([{
      input: {},
      principal: { id: null, roles: [] },
      control: { idempotencyKey: "case.action.dispatchAction" },
    }]);
    await instance.tearDown?.("case.action");
  });

  it("sends a mutation's own inputs to the action that invokes it", async () => {
    const requests: Array<{ input: unknown }> = [];
    const { instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async (request) => {
          requests.push(request);
          return null;
        },
      },
    });

    await instance.setUp?.("case.mutation-input");
    const observation = await instance.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      stepContext("case.mutation-input", { id: "restaurant-1", active: false }),
    );
    expect(observation).toEqual({ allowed: true, result: null, events: [] });
    expect(requests[0]?.input).toEqual({ id: "restaurant-1", active: false });
    await instance.tearDown?.("case.mutation-input");
  });

  it("reports an emitted event by the node the plan names and an undeclared one by its name", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          await wiring.services?.emit("RestaurantActiveChanged", { id: "restaurant-1" });
          await wiring.services?.emit("SomethingUndeclared", { id: "restaurant-1" });
          wiring.services?.audit.append({ id: "audit-record-1" });
          return null;
        },
      },
    });

    await instance.setUp?.("case.emissions");
    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.emissions"),
    );
    expect(observation.events).toEqual(["event.restaurant.active-changed", "SomethingUndeclared"]);
    expect(observation.audited).toEqual(["audit.restaurant-administration"]);
    await instance.tearDown?.("case.emissions");
  });

  it("enqueues an event a case emits on its own onto the outbox", async () => {
    const { instance } = stubbedDriver();
    await instance.setUp?.("case.emit");
    const observation = await instance.execute(
      { kind: "emitEvent", eventId: "event.restaurant.active-changed", fields: [] },
      stepContext("case.emit", { id: "restaurant-1" }),
    );
    expect(observation).toEqual({ allowed: true, events: ["event.restaurant.active-changed"] });
    await instance.tearDown?.("case.emit");
  });

  it("counts the attempts a job's handler made and reports none when it never ran", async () => {
    const { wiring, instance } = stubbedDriver({
      jobs: {
        AuditRestaurantStatus: async () => {
          wiring.jobs?.["AuditRestaurantStatus"]?.();
          wiring.jobs?.["AuditRestaurantStatus"]?.();
          return null;
        },
        NotifyRestaurantSubscribers: async () => null,
      },
    });

    await instance.setUp?.("case.jobs");
    const audited = await instance.execute(
      { kind: "runJob", jobId: "job.restaurant.audit-status" },
      stepContext("case.jobs"),
    );
    expect(audited).toEqual({
      allowed: true,
      events: [],
      metrics: { attempts: 2 },
      handlersInvoked: ["job.restaurant.audit-status"],
    });
    const notified = await instance.execute(
      { kind: "runJob", jobId: "job.restaurant.notify-subscribers" },
      stepContext("case.jobs"),
    );
    expect(notified.metrics).toEqual({ attempts: 0 });
    await instance.tearDown?.("case.jobs");
  });

  it("hands each entrypoint the principal the authenticated actor stands for", async () => {
    const seen: Array<RuntimePrincipal | undefined> = [];
    const { instance } = stubbedDriver({
      queries: {
        SearchRestaurants: async (request) => {
          seen.push(request.principal);
          return [];
        },
      },
    });
    const query: TestStep = { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] };

    await instance.setUp?.("case.principal");
    const authenticated = await instance.execute(
      { kind: "authenticate", actorId: "actor.role-restaurant-admin" },
      stepContext("case.principal"),
    );
    expect(authenticated).toEqual({ allowed: true, detail: { actorId: "actor.role-restaurant-admin" } });
    await instance.execute(query, stepContext("case.principal"));
    await instance.execute({ kind: "authenticate", actorId: "actor.anonymous" }, stepContext("case.principal"));
    await instance.execute(query, stepContext("case.principal"));
    await instance.execute({ kind: "authenticate", actorId: "actor.absent" }, stepContext("case.principal"));
    await instance.execute(query, stepContext("case.principal"));
    expect(seen).toEqual([
      { id: "actor.role-restaurant-admin", roles: ["RestaurantAdmin"] },
      { id: null, roles: [] },
      { id: null, roles: [] },
    ]);
    await instance.tearDown?.("case.principal");
  });

  it("drops a role the graph does not declare from the principal it builds", async () => {
    const seen: Array<RuntimePrincipal | undefined> = [];
    const { instance } = stubbedDriver({
      queries: {
        SearchRestaurants: async (request) => {
          seen.push(request.principal);
          return [];
        },
      },
    });
    const ghosted: TestPlanIr = {
      ...plan,
      actors: [
        ...plan.actors,
        {
          id: "actor.ghost",
          kind: "identified",
          name: "Ghost",
          roleIds: ["role.absent", "role.restaurant-admin"],
          capabilityIds: [],
        },
      ],
    };

    await instance.setUp?.("case.ghost-role");
    await instance.execute(
      { kind: "authenticate", actorId: "actor.ghost" },
      stepContext("case.ghost-role", {}, ghosted),
    );
    await instance.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      stepContext("case.ghost-role", {}, ghosted),
    );
    expect(seen).toEqual([{ id: "actor.ghost", roles: ["RestaurantAdmin"] }]);
    await instance.tearDown?.("case.ghost-role");
  });

  it("counts the rows of a page, a list, a single result and an empty one alike", async () => {
    let result: unknown = [{ id: "a" }, { id: "b" }];
    const { instance } = stubbedDriver({ queries: { SearchRestaurants: async () => result } });
    const query: TestStep = { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] };

    await instance.setUp?.("case.counts");
    expect((await instance.execute(query, stepContext("case.counts"))).count).toBe(2);
    result = { items: [{ id: "a" }] };
    expect((await instance.execute(query, stepContext("case.counts"))).count).toBe(1);
    result = { id: "a" };
    expect((await instance.execute(query, stepContext("case.counts"))).count).toBe(1);
    result = null;
    expect((await instance.execute(query, stepContext("case.counts"))).count).toBe(0);
    await instance.tearDown?.("case.counts");
  });
});

describe("steps the runtime backend driver refuses", () => {
  it("leaves an operation the application never declared unsupported", async () => {
    const { instance } = stubbedDriver();
    const steps: readonly TestStep[] = [
      { kind: "invokeQuery", queryId: "query.absent", arguments: [] },
      { kind: "invokeMutation", mutationId: "mutation.absent", inputs: [] },
      { kind: "dispatchAction", actionId: "action.absent" },
      { kind: "runJob", jobId: "job.absent" },
      { kind: "emitEvent", eventId: "event.absent", fields: [] },
      { kind: "runWorkflow", workflowId: "workflow.restaurant.status-propagation" },
    ];
    for (const step of steps) {
      await expect(instance.execute(step, stepContext("case.unknown"))).rejects.toThrow(UnsupportedTestStepError);
    }
  });

  it("leaves a failure it cannot inject unsupported rather than pretending to arm it", async () => {
    const { instance } = stubbedDriver();
    await expect(instance.execute({
      kind: "failOperation",
      operationId: "mutation.restaurant.set-active",
      via: {
        kind: "integration",
        integrationId: "integration.notification-gateway",
        operation: "notifyRestaurantSubscribers",
      },
    }, stepContext("case.fail"))).rejects.toThrow(UnsupportedTestStepError);
    await expect(instance.execute(
      { kind: "failOperation", operationId: "job.restaurant.audit-status" },
      stepContext("case.fail"),
    )).rejects.toThrow(UnsupportedTestStepError);
  });

  it("refuses to seed or invoke anything before its case set up", async () => {
    const { instance } = stubbedDriver({ queries: { SearchRestaurants: async () => [] } });
    expect(instance.resolveSeededKey?.("entity.restaurant", 0)).toBeUndefined();
    await expect(instance.execute(
      { kind: "seed", fixtureId: restaurantFixture.id, count: 1 },
      stepContext("case.unprepared"),
    )).rejects.toThrow(RuntimeBackendDriverError);
    await expect(instance.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      stepContext("case.unprepared"),
    )).rejects.toThrow(RuntimeBackendDriverError);
  });
});

describe("the rollback a failed write leaves behind", () => {
  it("names the transactions the application declares when the write never landed", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          await wiring.candidate?.adapters.persistence.create("RestaurantGroup", { name: "Probe" });
          return null;
        },
      },
    }, withTransaction);

    await instance.setUp?.("case.rollback");
    const armed = await instance.execute(
      {
        kind: "failOperation",
        operationId: "mutation.restaurant.set-active",
        via: { kind: "write", entityId: "entity.restaurant-group" },
      },
      stepContext("case.rollback"),
    );
    expect(armed).toEqual({ allowed: true, detail: { failing: "entity.restaurant-group" } });

    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.rollback"),
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toBe("Injected failure writing RestaurantGroup");
    expect(observation.rolledBack).toEqual(["transaction.restaurant.toggle"]);
    await instance.tearDown?.("case.rollback");
  });

  it("reports no rollback when the failure came after a write that landed", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          await wiring.candidate?.adapters.persistence.create("RestaurantGroup", { name: "Probe" });
          throw new Error("failed after the write");
        },
      },
    }, withTransaction);

    await instance.setUp?.("case.no-rollback");
    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.no-rollback"),
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toBe("failed after the write");
    expect(observation.rolledBack).toBeUndefined();
    await instance.tearDown?.("case.no-rollback");
  });
});

describe("what the runtime backend driver observes around an operation", () => {
  it("reads events the application wrote straight to its outbox", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          await wiring.candidate?.adapters.persistence.enqueueOutbox("RestaurantActiveChanged", { id: "r1" });
          await wiring.candidate?.adapters.persistence.enqueueOutbox("SomethingUndeclared", { id: "r1" });
          return null;
        },
      },
    });

    await instance.setUp?.("case.outbox-events");
    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.outbox-events"),
    );
    expect(observation.events).toEqual(["event.restaurant.active-changed"]);
    await instance.tearDown?.("case.outbox-events");
  });

  it("loads the row a resource authorization guards through the operation's own adapter", async () => {
    const { wiring, instance } = stubbedDriver();
    await instance.setUp?.("case.resource");
    await instance.execute(
      { kind: "seed", fixtureId: restaurantFixture.id, count: 1 },
      stepContext("case.resource"),
    );
    const key = instance.resolveSeededKey?.("entity.restaurant", 0);
    const row = await wiring.services?.loadAuthorizationResource("Restaurant", key);
    expect(row).toMatchObject({ id: key });
    await instance.tearDown?.("case.resource");
  });

  it("reports an audit written before a failure and a thrown value that is not an error", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          wiring.services?.audit.append({ id: "audit-record-1" });
          throw "the kitchen is closed";
        },
      },
    });

    await instance.setUp?.("case.thrown-string");
    const observation = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.thrown-string"),
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toBe("the kitchen is closed");
    expect(observation.audited).toEqual(["audit.restaurant-administration"]);
    await instance.tearDown?.("case.thrown-string");
  });

  it("injects the failure only into writes of the entity the step named", async () => {
    const { wiring, instance } = stubbedDriver();
    await instance.setUp?.("case.injection-scope");
    await instance.execute(
      {
        kind: "failOperation",
        operationId: "mutation.restaurant.set-active",
        via: { kind: "write", entityId: "entity.restaurant-group" },
      },
      stepContext("case.injection-scope"),
    );

    const persistence = wiring.candidate?.adapters.persistence;
    expect(persistence?.["notAMember"]).toBeUndefined();
    await expect(persistence?.delete(7, "key")).rejects.toThrow(/7/);
    expect(() => persistence?.create("RestaurantGroup", { name: "Probe" }))
      .toThrow("Injected failure writing RestaurantGroup");
    await instance.tearDown?.("case.injection-scope");
  });

  it("falls back to the operation's own id when the application names no transaction", async () => {
    const { wiring, instance } = stubbedDriver({
      actions: {
        ToggleRestaurantActive: async () => {
          await wiring.candidate?.adapters.persistence.create("RestaurantGroup", { name: "Probe" });
          return null;
        },
      },
    });

    await instance.setUp?.("case.untransacted");
    await instance.execute(
      {
        kind: "failOperation",
        operationId: "mutation.restaurant.set-active",
        via: { kind: "write", entityId: "entity.restaurant-group" },
      },
      stepContext("case.untransacted"),
    );
    const dispatched = await instance.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      stepContext("case.untransacted"),
    );
    expect(dispatched.rolledBack).toEqual(["action.restaurant.toggle-active"]);
    const mutated = await instance.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      stepContext("case.untransacted"),
    );
    expect(mutated.rolledBack).toEqual(["mutation.restaurant.set-active"]);
    await instance.tearDown?.("case.untransacted");
  });
});

describe("what the runtime backend driver reads off the graph it was given", () => {
  it("fills the principal with every member the visibility predicates read", async () => {
    const club = compileProject(readFileSync(resolve("examples/private-club/app.slop"), "utf8")).application;
    const clubPlan: TestPlanIr = lowerToTestPlan(club, { layers: ["backend"] });
    const seen: Array<RuntimePrincipal | undefined> = [];
    const { wiring, runtime } = stubbedRuntime({
      queries: {
        ListMemberAccounts: async (request) => {
          seen.push(request.principal);
          return [];
        },
      },
    });
    const instance = createRuntimeBackendTestDriver({ application: club, runtime });
    const member = clubPlan.actors.find((actor) => actor.kind === "role");
    if (!member) throw new Error("The club plan declares no role actor");

    await instance.setUp?.("case.club-principal");
    await instance.execute(
      { kind: "authenticate", actorId: member.id },
      { plan: clubPlan, caseId: "case.club-principal", layer: "backend", inputs: {}, history: [] },
    );
    await instance.execute(
      { kind: "invokeQuery", queryId: "query.club.member-accounts", arguments: [] },
      { plan: clubPlan, caseId: "case.club-principal", layer: "backend", inputs: {}, history: [] },
    );
    expect(seen[0]).toMatchObject({ id: member.id });
    expect(typeof (seen[0] as Record<string, unknown> | undefined)?.["email"]).toBe("string");
    expect(Object.keys(wiring.candidate?.adapters.blobs ?? {})).toEqual([]);
    await instance.tearDown?.("case.club-principal");
  });

  it("claims a mutation for an action only when the invoking node is one", async () => {
    const requests: unknown[] = [];
    const miswired: ApplicationIr = {
      ...application,
      edges: [
        ...application.edges,
        { kind: "invokes", from: "job.restaurant.audit-status", to: "mutation.restaurant.set-active" },
      ],
    };
    const { instance } = stubbedDriver({
      actions: { ToggleRestaurantActive: async (request) => {
        requests.push(request);
        return null;
      } },
    }, miswired);

    await instance.setUp?.("case.miswired");
    const observation = await instance.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      stepContext("case.miswired"),
    );
    expect(observation.allowed).toBe(true);
    expect(requests).toHaveLength(1);
    await instance.tearDown?.("case.miswired");
  });

  it("gives an integration the assembly does not describe no operations at all", async () => {
    const { wiring, runtime } = stubbedRuntime();
    const bare = { ...runtime, assembly: { configurationKeys: [] } };
    const instance = createRuntimeBackendTestDriver({ application, persistenceId, runtime: bare });

    await instance.setUp?.("case.bare-assembly");
    expect(wiring.candidate?.adapters.integrations["NotificationGateway"]).toEqual({});
    expect(wiring.candidate?.configuration).toEqual({});
    await instance.tearDown?.("case.bare-assembly");
  });
});
