import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createHttpJsonTransportAdapter, type HttpJsonInvocationShape } from "@slopmissle/http-json";
import {
  AuthenticationRuntimeError,
  RuntimeInvocationError,
  parseRuntimeTransportManifest,
} from "@slopmissle/runtime";
import { UnsupportedTestStepError, createHarness } from "@slopmissle/test-harness";
import { lowerToTestPlan } from "@slopmissle/test-plan";
import {
  createHttpE2eTestDriver,
  httpE2eStack,
  httpE2eTestTarget,
  HttpE2eDriverError,
  type HttpE2eDriverOptions,
} from "@slopmissle/test-e2e-http";

const application = compile(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const plan = lowerToTestPlan(application, { layers: ["e2e"] });

const manifest = parseRuntimeTransportManifest({
  schemaVersion: 1,
  target: "Local",
  entrypoints: [
    { kind: "query", name: "SearchRestaurants", authenticated: true },
    { kind: "action", name: "ToggleRestaurantActive", authenticated: true },
  ],
});

/** A host that serves the action but no query route at all. */
const actionOnlyManifest = parseRuntimeTransportManifest({
  schemaVersion: 1,
  target: "Local",
  entrypoints: [{ kind: "action", name: "ToggleRestaurantActive", authenticated: true }],
});

interface Wire {
  readonly method: string;
  readonly origin: string;
  readonly path: string;
  readonly contentType: string | null;
  readonly actor: string | null;
}

interface HostOptions {
  /** Thrown by the dispatcher instead of answering, so the transport maps it to a status. */
  readonly fail?: () => Error;
  /** The body the dispatcher answers an invocation with. */
  readonly answer?: (invocation: HttpJsonInvocationShape) => unknown;
  readonly manifest?: typeof manifest;
}

/** Stands up the real in-process HTTP/JSON binding a host would hand the driver. */
function host(options: HostOptions = {}) {
  const wire: Wire[] = [];
  const dispatched: HttpJsonInvocationShape[] = [];
  const adapter = createHttpJsonTransportAdapter<HttpJsonInvocationShape>({
    authenticate(request, context) {
      const url = new URL(request.url);
      wire.push({
        method: request.method,
        origin: url.origin,
        path: url.pathname,
        contentType: request.headers.get("content-type"),
        actor: request.headers.get("x-test-actor"),
      });
      void context;
      return request.headers.get("x-test-actor") ?? undefined;
    },
  });
  const binding = adapter.bind({
    manifest: options.manifest ?? manifest,
    dispatcher: {
      async dispatch(invocation) {
        if (options.fail) throw options.fail();
        dispatched.push(invocation);
        if (options.answer) return options.answer(invocation);
        return invocation.kind === "query"
          ? [{ id: "restaurant-1" }, { id: "restaurant-2" }]
          : { toggled: true };
      },
    },
  });
  return { binding, wire, dispatched };
}

function driverOptions(
  binding: HttpE2eDriverOptions["binding"],
  extra: Partial<HttpE2eDriverOptions> = {},
): HttpE2eDriverOptions {
  return {
    application,
    binding,
    principalHeaders: (actor) => ({ "x-test-actor": actor.id }),
    ...extra,
  };
}

const transportCaseId = "case:e2e:transport-action:action-restaurant-toggle-active";
const journeyCaseId = plan.suites[0]!.cases.find((testCase) =>
  testCase.kind === "journey" && testCase.sourceNodeIds.includes("action.restaurant.toggle-active"))!.id;
const adminId = "actor.role-restaurant-admin";

const context = (extra: Record<string, unknown> = {}) => ({
  plan,
  caseId: journeyCaseId,
  layer: "e2e" as const,
  inputs: {},
  history: [],
  ...extra,
});

describe("HTTP end-to-end test driver", () => {
  it("dispatches an action as a real POST through the bound transport", async () => {
    const { binding, wire, dispatched } = host();
    const harness = createHarness(plan, createHttpE2eTestDriver(driverOptions(binding)));
    const result = await harness.run(transportCaseId);

    expect(wire).toEqual([{
      method: "POST",
      origin: "http://transport.test",
      path: "/runtime/actions/ToggleRestaurantActive",
      contentType: "application/json",
      actor: adminId,
    }]);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]?.kind).toBe("action");
    expect(dispatched[0]?.name).toBe("ToggleRestaurantActive");
    expect(dispatched[0]?.request.principal).toBe(adminId);

    const dispatch = result.observations.at(-1);
    expect(dispatch?.allowed).toBe(true);
    expect(dispatch?.actions).toEqual(["action.restaurant.toggle-active"]);
    expect(dispatch?.result).toEqual({ toggled: true });
  });

  it("builds its requests against the origin the host names", async () => {
    const { binding, wire } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, {
      baseUrl: "https://bistro.test",
      name: "e2e(bistro)",
    }));
    expect(driver.name).toBe("e2e(bistro)");

    await driver.execute({ kind: "authenticate", actorId: adminId }, context());
    await driver.execute({ kind: "dispatchAction", actionId: "action.restaurant.toggle-active" }, context());

    expect(wire.map((entry) => entry.origin)).toEqual(["https://bistro.test"]);
  });

  it("reports a refused call as a policy denial when the transport answers 403", async () => {
    const { binding, wire } = host({
      fail: () => new AuthenticationRuntimeError("account_disabled", "Actor may not toggle", 403),
    });
    const harness = createHarness(plan, createHttpE2eTestDriver(driverOptions(binding)));
    const result = await harness.run(transportCaseId);

    expect(wire).toHaveLength(1);
    const dispatch = result.observations.at(-1);
    expect(dispatch?.allowed).toBe(false);
    expect(dispatch?.denial).toBe("policy");
    expect(dispatch?.error).toContain("403");
  });

  it("reports the transport's own 401 when the actor sends no principal headers", async () => {
    const { binding, dispatched } = host();
    const harness = createHarness(
      plan,
      createHttpE2eTestDriver({ application, binding }),
    );
    const result = await harness.run(transportCaseId);

    expect(dispatched).toHaveLength(0);
    const dispatch = result.observations.at(-1);
    expect(dispatch?.allowed).toBe(false);
    expect(dispatch?.denial).toBe("anonymous");
  });

  it("sends no principal at all when the case never authenticated", async () => {
    const { binding, wire, dispatched } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding));
    const observation = await driver.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      context(),
    );

    expect(wire[0]?.actor).toBeNull();
    expect(dispatched).toHaveLength(0);
    expect(observation.allowed).toBe(false);
    expect(observation.denial).toBe("anonymous");
  });

  it("lets a transport failure that is not an HTTP response escape unreported", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, { baseUrl: "not-an-origin" }));
    await expect(driver.execute(
      { kind: "dispatchAction", actionId: "action.restaurant.toggle-active" },
      context(),
    )).rejects.not.toBeInstanceOf(HttpE2eDriverError);
  });

  it("names a rate-limited call a rateLimit denial and leaves other failures unnamed", async () => {
    const scope = { kind: "action" as const, name: "ToggleRestaurantActive" };
    const cases = [
      { error: () => new RuntimeInvocationError("overloaded", scope, "Too many toggles"), denial: "rateLimit", status: "429" },
      { error: () => new RuntimeInvocationError("deadline_exceeded", scope, "Toggle timed out"), denial: undefined, status: "504" },
    ];
    for (const expected of cases) {
      const { binding } = host({ fail: expected.error });
      const harness = createHarness(plan, createHttpE2eTestDriver(driverOptions(binding)));
      const result = await harness.run(transportCaseId);

      const dispatch = result.observations.at(-1);
      expect(dispatch?.allowed).toBe(false);
      expect(dispatch?.denial).toBe(expected.denial);
      expect(dispatch?.error).toContain(expected.status);
      expect(dispatch?.actions).toBeUndefined();
    }
  });

  it("does not substitute an HTTP action for a UI interaction", async () => {
    const { binding, wire } = host();
    const harness = createHarness(plan, createHttpE2eTestDriver(driverOptions(binding)));
    const result = await harness.run(journeyCaseId);

    expect(wire).toEqual([]);
    expect(result.status).toBe("unsupported");
    expect(result.failures).toEqual([]);
    expect(result.unsupportedSteps).toEqual(expect.arrayContaining(["navigate", "interact"]));
  });

  it("runs seeding and navigation only through the capabilities the host supplies", async () => {
    const { binding } = host();
    const seeded: Array<{ fixtureId: string; count: number }> = [];
    const harness = createHarness(plan, createHttpE2eTestDriver(driverOptions(binding, {
      seed: (request) => {
        seeded.push({ fixtureId: request.fixture.id, count: request.count });
        return request.count;
      },
      page: (request) => Promise.resolve(
        request.path === "/restaurants"
          ? new Response("<main/>", { status: 200 })
          : new Response("missing", { status: 404 }),
      ),
    })));
    const result = await harness.run("case:e2e:route-walk:navigation-app");

    expect(seeded.map((entry) => entry.fixtureId)).toEqual([
      "fixture.entity-restaurant-group",
      "fixture.entity-restaurant",
    ]);
    const rendered = result.observations.at(-1);
    expect(rendered?.rendered).toEqual(["view.restaurant.list"]);
    expect(rendered?.detail).toEqual({ path: "/restaurants" });
    expect(result.status).toBe("passed");
  });

  it("refuses an unknown operation with a typed error", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding));
    await expect(driver.execute(
      { kind: "dispatchAction", actionId: "action.missing" },
      { plan, caseId: journeyCaseId, layer: "e2e", inputs: {}, history: [] },
    )).rejects.toBeInstanceOf(HttpE2eDriverError);
  });

  it("describes the stack and the application target it contributes", () => {
    expect(httpE2eStack()).toMatchObject({ id: "http", layer: "e2e", driverFactory: "createHttpE2eTestDriver" });
    expect(httpE2eTestTarget()).toMatchObject({ id: "test-e2e-http", provides: ["tests:e2e"], role: "verification" });
  });
});

describe("HTTP end-to-end driver reading queries and mutations off the wire", () => {
  const authenticated = async (extra: Partial<HttpE2eDriverOptions> = {}, options: HostOptions = {}) => {
    const wired = host(options);
    const driver = createHttpE2eTestDriver(driverOptions(wired.binding, extra));
    await driver.execute({ kind: "authenticate", actorId: adminId }, context());
    return { ...wired, driver };
  };

  it("invokes a query over its own route and counts the rows it answered with", async () => {
    const { driver, wire } = await authenticated();
    const observation = await driver.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      context(),
    );

    expect(wire.map((entry) => entry.path)).toEqual(["/runtime/queries/SearchRestaurants"]);
    expect(wire[0]?.actor).toBe(adminId);
    expect(observation.allowed).toBe(true);
    expect(observation.count).toBe(2);
    expect(observation.result).toEqual([{ id: "restaurant-1" }, { id: "restaurant-2" }]);
  });

  it("counts the page a paged query answered with, and no rows for an empty answer", async () => {
    const paged = await authenticated({}, { answer: () => ({ items: [{ id: "a" }, { id: "b" }, { id: "c" }] }) });
    const pagedObservation = await paged.driver.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      context(),
    );
    expect(pagedObservation.count).toBe(3);

    const empty = await authenticated({}, { answer: () => null });
    const emptyObservation = await empty.driver.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      context(),
    );
    expect(emptyObservation.allowed).toBe(true);
    expect(emptyObservation.count).toBe(0);
  });

  it("refuses a query the application never declared", async () => {
    const { driver } = await authenticated();
    await expect(driver.execute(
      { kind: "invokeQuery", queryId: "query.missing", arguments: [] },
      context(),
    )).rejects.toThrow(HttpE2eDriverError);
  });

  it("marks an entrypoint the host serves no route for as out of the stack's reach", async () => {
    const { driver } = await authenticated({}, { manifest: actionOnlyManifest });
    await expect(driver.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      context(),
    )).rejects.toThrow(/serves no query route SearchRestaurants/);
    await expect(driver.execute(
      { kind: "invokeQuery", queryId: "query.restaurant.search", arguments: [] },
      context(),
    )).rejects.toBeInstanceOf(UnsupportedTestStepError);
  });

  it("drives a mutation through the action that fronts it on the wire", async () => {
    const { driver, wire, dispatched } = await authenticated();
    const observation = await driver.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      context(),
    );

    expect(wire.map((entry) => entry.path)).toEqual(["/runtime/actions/ToggleRestaurantActive"]);
    expect(dispatched[0]?.name).toBe("ToggleRestaurantActive");
    expect(observation.allowed).toBe(true);
    expect(observation.actions).toEqual(["action.restaurant.toggle-active"]);
  });

  it("claims no action ran when the mutation's fronting action was refused", async () => {
    const { driver } = await authenticated({}, {
      fail: () => new AuthenticationRuntimeError("account_disabled", "Actor may not toggle", 403),
    });
    const observation = await driver.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      context(),
    );

    expect(observation.allowed).toBe(false);
    expect(observation.denial).toBe("policy");
    expect(observation.actions).toBeUndefined();
  });

  it("refuses a mutation the application never declared", async () => {
    const { driver } = await authenticated();
    await expect(driver.execute(
      { kind: "invokeMutation", mutationId: "mutation.missing", inputs: [] },
      context(),
    )).rejects.toThrow(HttpE2eDriverError);
  });

  it("marks a mutation no action exposes as out of the stack's reach", async () => {
    const unexposed = {
      ...application,
      edges: application.edges.filter((edge) => edge.kind !== "invokes"),
    };
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, { application: unexposed }));
    await expect(driver.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      context(),
    )).rejects.toBeInstanceOf(UnsupportedTestStepError);
    await expect(driver.execute(
      { kind: "invokeMutation", mutationId: "mutation.restaurant.set-active", inputs: [] },
      context(),
    )).rejects.toThrow(/no action exposes mutation.restaurant.set-active/);
  });

  it("refuses to run a step kind the stack has no answer for", async () => {
    const { driver } = await authenticated();
    await expect(driver.execute(
      { kind: "runJob", jobId: "job.missing" },
      context(),
    )).rejects.toBeInstanceOf(UnsupportedTestStepError);
  });

  it("refuses to authenticate as an actor the plan does not carry", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding));
    await expect(driver.execute(
      { kind: "authenticate", actorId: "actor.nobody" },
      context(),
    )).rejects.toThrow(/no actor actor.nobody/);
  });
});

describe("HTTP end-to-end driver on the host's own seeding and page hooks", () => {
  const navigateStep = {
    kind: "navigate" as const,
    path: "/restaurants",
    routeName: "Restaurants",
    viewId: "view.restaurant.list",
  };
  const seedStep = {
    kind: "seed" as const,
    fixtureId: "fixture.entity-restaurant",
    count: 4,
  };

  it("reports the page fetch's own refusal, naming a denial only when the status says one", async () => {
    for (const [status, denial] of [[403, "policy"], [404, undefined]] as const) {
      const { binding } = host();
      const driver = createHttpE2eTestDriver(driverOptions(binding, {
        page: () => Promise.resolve(new Response("nope", { status })),
      }));
      const observation = await driver.execute(navigateStep, context());

      expect(observation.allowed).toBe(false);
      expect(observation.denial).toBe(denial);
      expect(observation.error).toBe(`${status} fetching /restaurants`);
      expect(observation.detail).toEqual({ path: "/restaurants" });
      expect(observation.rendered).toBeUndefined();
    }
  });

  it("sends the authenticated actor to the page and seeding hooks", async () => {
    const { binding } = host();
    const pages: Array<string | undefined> = [];
    const seeds: Array<string | undefined> = [];
    const driver = createHttpE2eTestDriver(driverOptions(binding, {
      page: (request) => {
        pages.push(request.actor?.id);
        return Promise.resolve(new Response("<main/>", { status: 200 }));
      },
      seed: (request) => {
        seeds.push(request.actor?.id);
        return request.count;
      },
    }));

    await driver.execute(navigateStep, context());
    await driver.execute(seedStep, context());
    await driver.execute({ kind: "authenticate", actorId: adminId }, context());
    await driver.execute(navigateStep, context());
    await driver.execute(seedStep, context());

    expect(pages).toEqual([undefined, adminId]);
    expect(seeds).toEqual([undefined, adminId]);
  });

  it("passes on the invariant a case wants the seeded rows to break", async () => {
    const { binding } = host();
    const requested: Array<string | undefined> = [];
    const driver = createHttpE2eTestDriver(driverOptions(binding, {
      seed: (request) => {
        requested.push(request.violateInvariantId);
        return request.count;
      },
    }));

    await driver.execute(seedStep, context());
    await driver.execute({ ...seedStep, violateInvariantId: "invariant.restaurant.capacity" }, context());

    expect(requested).toEqual([undefined, "invariant.restaurant.capacity"]);
  });

  it("counts the rows the plan asked for when the host reports no count of its own", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, { seed: () => undefined }));
    const observation = await driver.execute(seedStep, context());

    expect(observation.allowed).toBe(true);
    expect(observation.count).toBe(4);
    expect(observation.persisted).toEqual(["fixture.entity-restaurant"]);
  });

  it("reports a failed seeding as a refusal rather than a thrown case", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, {
      seed: () => {
        throw new Error("restaurant table is missing");
      },
    }));
    const observation = await driver.execute(seedStep, context());

    expect(observation.allowed).toBe(false);
    expect(observation.error).toBe("restaurant table is missing");
    expect(observation.persisted).toBeUndefined();

    const thrown = createHttpE2eTestDriver(driverOptions(host().binding, {
      seed: () => {
        throw "restaurant table is missing";
      },
    }));
    expect((await thrown.execute(seedStep, context())).error).toBe("restaurant table is missing");
  });

  it("refuses to seed a fixture the plan does not carry", async () => {
    const { binding } = host();
    const driver = createHttpE2eTestDriver(driverOptions(binding, { seed: () => 1 }));
    await expect(driver.execute(
      { ...seedStep, fixtureId: "fixture.missing" },
      context(),
    )).rejects.toThrow(/no fixture fixture.missing/);
  });

  it("resets the remembered session around every case through the host's own hooks", async () => {
    const { binding } = host();
    const lifecycle: string[] = [];
    const actors: Array<string | undefined> = [];
    const driver = createHttpE2eTestDriver(driverOptions(binding, {
      setUpCase: (caseId) => {
        lifecycle.push(`setUp:${caseId}`);
      },
      tearDownCase: (caseId) => {
        lifecycle.push(`tearDown:${caseId}`);
      },
      page: (request) => {
        actors.push(request.actor?.id);
        return Promise.resolve(new Response("<main/>", { status: 200 }));
      },
    }));

    await driver.setUp?.("case:one");
    await driver.execute({ kind: "authenticate", actorId: adminId }, context());
    await driver.execute(navigateStep, context());
    await driver.tearDown?.("case:one");
    await driver.setUp?.("case:two");
    await driver.execute(navigateStep, context());

    expect(lifecycle).toEqual(["setUp:case:one", "tearDown:case:one", "setUp:case:two"]);
    expect(actors).toEqual([adminId, undefined]);
  });
});

describe("HTTP end-to-end stack description", () => {
  it("names the host module a generated package supplies by default", () => {
    expect(httpE2eStack()).toMatchObject({
      id: "http",
      layer: "e2e",
      driverModuleSpecifier: "@slopmissle/test-e2e-http",
      driverFactory: "createHttpE2eTestDriver",
      driverArguments: ["{ application: applicationIr, ...createHttpE2eTestHost() }"],
    });
    expect(httpE2eStack().imports).toEqual([
      `import { applicationIr } from "../src/generated.js";`,
      `import { createHttpE2eTestHost } from "../src/test-host.js";`,
    ]);
    expect(httpE2eStack().timeoutMs).toBeGreaterThan(0);
  });

  it("imports nothing of its own once the application wires the driver elsewhere", () => {
    const wired = httpE2eStack({
      driverModuleSpecifier: "./e2e-driver.js",
      driverArguments: ["{ application, binding }"],
      timeoutMs: 1234,
    });

    expect(wired).toMatchObject({
      driverModuleSpecifier: "./e2e-driver.js",
      driverArguments: ["{ application, binding }"],
      timeoutMs: 1234,
    });
    expect(wired.imports).toEqual([]);
    expect(httpE2eStack({ imports: [`import { binding } from "./host.js";`] }).imports)
      .toEqual([`import { binding } from "./host.js";`]);
  });

  it("contributes an end-to-end suite file to a generated application package", () => {
    const emitted = httpE2eTestTarget().emit({ application } as never);

    expect((emitted.files ?? []).map((file) => file.path)).toContain("tests/e2e.http.generated.test.ts");
    expect(emitted.devDependencies).toMatchObject({ "@slopmissle/test-e2e-http": "workspace:*" });
    expect(emitted.scripts).toMatchObject({ test: "vitest run" });
  });
});
