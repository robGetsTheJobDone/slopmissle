import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { compile } from "@slopmissle/dsl";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { lowerToRelational, type RelationalIr } from "@slopmissle/relational";
import { emitSqlite } from "@slopmissle/sqlite";
import {
  createHarness,
  defaultSuiteTimeouts,
  UnsupportedTestStepError,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import {
  createSeeder,
  createSqliteBackendTestDriver,
  SeedError,
  sqlColumnName,
  SqliteBackendDriverError,
  sqliteBackendStack,
  sqliteBackendTestTarget,
  tableFor,
} from "@slopmissle/test-backend-sqlite";
import { lowerToTestPlan, type TestPlanIr, type TestStep } from "@slopmissle/test-plan";

const application = compile(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const plan = lowerToTestPlan(application, { layers: ["backend"] });

function driver() {
  return createSqliteBackendTestDriver({ application, additionalSchema: [sqliteOutboxSchema] });
}

describe("SQLite-backed backend test driver", () => {
  it("runs every backend case of the example against a real database", async () => {
    const harness = createHarness(plan, driver());
    const suite = await harness.runSuite("backend");
    const report = suite.cases
      .filter((result) => result.status === "failed")
      .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
      .join("\n");
    expect(report, report).toBe("");
    expect(suite.cases.length).toBeGreaterThan(10);
  });

  it("seeds rows and reads them back through the persistence adapter", async () => {
    const harness = createHarness(plan, driver());
    const result = await harness.run("case:backend:query:query-restaurant-search");
    const seeded = result.observations.filter((observation) => observation.persisted !== undefined);
    expect(seeded.length).toBeGreaterThan(0);
    const queried = result.observations.at(-1);
    expect(queried?.allowed).toBe(true);
    expect(queried?.count).toBeGreaterThanOrEqual(0);
  });

  it("reports which assertions the driver cannot observe rather than passing them", async () => {
    const harness = createHarness(plan, driver());
    const result = await harness.run("case:backend:workflow:workflow-restaurant-status-propagation");
    expect(result.status).toBe("unsupported");
    expect(result.unsupportedSteps).toContain("runWorkflow");
  });

  it("fails a case whose assertions are unverified when the harness is strict", async () => {
    const harness = createHarness(plan, driver(), { strict: true });
    const result = await harness.run("case:backend:mutation:mutation-restaurant-set-active");
    expect(result.status).toBe("failed");
    expect(result.failures.join("\n")).toContain("unverified");
  });

  it("refuses an application with no persistence to bind", () => {
    expect(() => createSqliteBackendTestDriver({
      application: { ...application, nodes: application.nodes.filter((node) => node.kind !== "persistence") },
    })).toThrow(SqliteBackendDriverError);
  });
});
const probeSource = `app CoverageProbe identity "app.probe"

type ReadingSummary identity "type.probe.reading-summary" = object {
  id: string
  label: string
  headroom: integer
  ceiling: integer
  active: boolean
}

type Envelope identity "type.probe.envelope" = object {
  channel: string
}

entity Reading identity "entity.probe.reading" {
  label: string required identity "field.probe.reading.label"
  temperature: optional<decimal> identity "field.probe.reading.temperature"
  measuredOn: optional<date> identity "field.probe.reading.measured-on"
  headroom: integer required identity "field.probe.reading.headroom"
  ceiling: integer required identity "field.probe.reading.ceiling"
  active: boolean required identity "field.probe.reading.active"
  envelope: optional<Envelope> identity "field.probe.reading.envelope"
}

entity Archive identity "entity.probe.archive" {
  note: string required identity "field.probe.archive.note"
}

entity Gauge identity "entity.probe.gauge" {
  value: integer required identity "field.probe.gauge.value"
}

invariant GaugeBeyondGeneratedRange identity "invariant.probe.gauge" {
  on Gauge.value
  check greaterThan 100000
  message "Gauge value must exceed one hundred thousand"
}

invariant HeadroomBelowLimit identity "invariant.probe.headroom" {
  on Reading.headroom
  check lessThan 100000
  message "Headroom must stay under the limit"
}

invariant CeilingAtMost identity "invariant.probe.ceiling" {
  on Reading.ceiling
  check lessThanOrEqual 100000
  message "Ceiling may not exceed fifty"
}

invariant CeilingNotNegative identity "invariant.probe.floor" {
  on Reading.ceiling
  check greaterThanOrEqual 0
  message "Ceiling may not be negative"
}

persistence Readings identity "persistence.probe" {
  stores Reading, Gauge
  consistency transactional
}

outbox ProbeEvents identity "outbox.probe" {
  using Readings
  retries 2
  backoff exponential
}

query ListReadings identity "query.probe.list" (
  limit: integer = 50
): page<ReadingSummary> {
  from Reading as reading
  order by reading.label ascending
  limit limit
  select {
    id: reading.id
    label: reading.label
    headroom: reading.headroom
    ceiling: reading.ceiling
    active: reading.active
  }
}

query FirstReading identity "query.probe.first" (
  ceiling: integer = 100000
): optionalOne<object { id: string label: string }> {
  from Reading as reading
  where reading.ceiling <= ceiling
  order by reading.label ascending
  limit 1
  select {
    id: reading.id
    label: reading.label
  }
}

query AllReadingIds identity "query.probe.all" (
  ceiling: integer = 100000
): many<object { id: string }> {
  from Reading as reading
  where reading.ceiling <= ceiling
  select {
    id: reading.id
  }
}

event ReadingRecorded identity "event.probe.recorded" {
  id: string required
}

subscription ReadingUpdates identity "subscription.probe.updates" {
  on ReadingRecorded
}

serverState Readings2 identity "server-state.probe.readings" {
  query ListReadings
  refreshOn ReadingUpdates
}

mutation RecordReading identity "mutation.probe.record" (
  readingLabel: string,
  readingHeadroom: integer
): string {
  transaction {
    let reading = create Reading {
      label: readingLabel
      headroom: readingHeadroom
      ceiling: 10
      active: true
    }
    emit ReadingRecorded { id: reading.id }
    return reading.id
  }
}

target Production { persistence Readings dialect sqlite }
`;

const probeApplication = compile(probeSource);
const probePlan = lowerToTestPlan(probeApplication, { layers: ["backend"] });

function probeDriver(overrides: Partial<Parameters<typeof createSqliteBackendTestDriver>[0]> = {}) {
  return createSqliteBackendTestDriver({
    application: probeApplication,
    additionalSchema: [sqliteOutboxSchema],
    ...overrides,
  });
}

function probeContext(caseId: string, inputs: Record<string, TestValue> = {}): TestStepContext {
  return { plan: probePlan, caseId, layer: "backend", inputs, history: [] };
}

describe("SQLite-backed seeding of every storage type", () => {
  it("runs every backend case of an application whose columns span the storage types", async () => {
    const harness = createHarness(probePlan, probeDriver());
    const suite = await harness.runSuite("backend");
    const report = suite.cases
      .filter((result) => result.status === "failed")
      .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
      .join("\n");
    expect(report, report).toBe("");
    expect(suite.cases.length).toBeGreaterThan(5);
  });

  it("writes a value of the declared storage type into every column", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.storage-types");
    const seeded = await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-reading", count: 2 },
      probeContext("case.storage-types"),
    );
    expect(seeded).toEqual({ allowed: true, count: 2, persisted: ["fixture.entity-probe-reading"] });
    const listed = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.list", arguments: [] },
      probeContext("case.storage-types", { limit: 10 }),
    );
    expect(listed.allowed).toBe(true);
    expect(listed.count).toBe(2);
    const rows = (listed.result as { items: Array<Record<string, unknown>> }).items;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(typeof row.label).toBe("string");
      expect(typeof row.headroom).toBe("number");
      expect(typeof row.active).toBe("boolean");
      expect(row.ceiling).toBeLessThanOrEqual(100000);
    }
    await instance.tearDown?.("case.storage-types");
  });

  it("counts the rows of a page, a list, a single row and a missing row alike", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.row-counts");
    await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-reading", count: 3 },
      probeContext("case.row-counts"),
    );
    const list = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.all", arguments: [] },
      probeContext("case.row-counts", { ceiling: 100000 }),
    );
    expect(Array.isArray(list.result)).toBe(true);
    expect(list.count).toBe(3);
    const found = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.first", arguments: [] },
      probeContext("case.row-counts", { ceiling: 100000 }),
    );
    expect(typeof (found.result as { id: string }).id).toBe("string");
    expect(found.count).toBe(1);
    await instance.tearDown?.("case.row-counts");

    await instance.setUp?.("case.row-counts.empty");
    const missing = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.first", arguments: [] },
      probeContext("case.row-counts.empty", { ceiling: 100000 }),
    );
    expect(missing.result).toBe(null);
    expect(missing.count).toBe(0);
    await instance.tearDown?.("case.row-counts.empty");
  });

  it("reports the invariant's own message when a seed deliberately breaks it", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.invariant");
    const observation = await instance.execute(
      {
        kind: "seed",
        fixtureId: "fixture.entity-probe-reading",
        count: 1,
        violateInvariantId: "invariant.probe.headroom",
      },
      probeContext("case.invariant"),
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toBe("Headroom must stay under the limit");
    await instance.tearDown?.("case.invariant");
  });

  it("reports the database's own message when a seed trips a check it did not aim at", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.unintended-check");
    const observation = await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-gauge", count: 1 },
      probeContext("case.unintended-check"),
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toContain("CHECK constraint failed");
    await instance.tearDown?.("case.unintended-check");
  });

  it("seeds nothing for a fixture whose entity has no table in the bound persistence", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.unstored");
    const observation = await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-archive", count: 4 },
      probeContext("case.unstored"),
    );
    expect(observation).toEqual({
      allowed: true,
      count: 0,
      error: "Entity Archive has no table in this persistence",
    });
    await instance.tearDown?.("case.unstored");
  });

  it("refuses a seed for a fixture the plan never declared", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.absent-fixture");
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "seed", fixtureId: "fixture.absent", count: 1 },
      probeContext("case.absent-fixture"),
    ))).rejects.toThrow(SqliteBackendDriverError);
    await instance.tearDown?.("case.absent-fixture");
  });

  it("reports a seed as unsupported when the named invariant is not a schema check", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.unenforced");
    await expect(Promise.resolve().then(() => instance.execute(
      {
        kind: "seed",
        fixtureId: "fixture.entity-probe-reading",
        count: 1,
        violateInvariantId: "invariant.probe.absent",
      },
      probeContext("case.unenforced"),
    ))).rejects.toThrow(UnsupportedTestStepError);
    await instance.tearDown?.("case.unenforced");
  });
});

describe("SQLite-backed driver operations", () => {
  it("binds the persistence the options name and reports the name they give it", async () => {
    const instance = createSqliteBackendTestDriver({
      application: probeApplication,
      persistenceId: "persistence.probe",
      name: "probe-backend",
    });
    expect(instance.name).toBe("probe-backend");
    await instance.setUp?.("case.bound");
    const seeded = await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-reading", count: 1 },
      probeContext("case.bound"),
    );
    expect(seeded.allowed).toBe(true);
    await instance.tearDown?.("case.bound");
  });

  it("enqueues an emitted event onto the outbox the application declares", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.outbox");
    const emitted = await instance.execute(
      { kind: "emitEvent", eventId: "event.probe.recorded", fields: [] },
      probeContext("case.outbox", { id: "reading-1" }),
    );
    expect(emitted).toEqual({ allowed: true, events: ["event.probe.recorded"] });
    await instance.tearDown?.("case.outbox");
  });

  it("refuses an emitted event when the application neither declares an outbox nor emits", async () => {
    const instance = createSqliteBackendTestDriver({
      application: {
        ...probeApplication,
        nodes: probeApplication.nodes.filter((node) => node.kind !== "outbox"),
        edges: probeApplication.edges.filter((edge) => edge.kind !== "emits"),
      },
    });
    await instance.setUp?.("case.no-outbox");
    const emitted = await instance.execute(
      { kind: "emitEvent", eventId: "event.probe.recorded", fields: [] },
      probeContext("case.no-outbox", { id: "reading-2" }),
    );
    expect(emitted).toMatchObject({ allowed: false });
    expect((emitted as { error?: string }).error).toContain("slopmissle_outbox_events");
    await instance.tearDown?.("case.no-outbox");
  });

  it("hands an operation the key of a row it actually seeded", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.keys");
    const fixture = probePlan.fixtures[0];
    if (!fixture) throw new Error("Expected the probe plan to declare a fixture");
    expect(instance.resolveSeededKey?.(fixture.entityId, 0)).toBeUndefined();
    expect(instance.resolveSeededKey?.(fixture.entityId, 0, "label")).toBeUndefined();

    await instance.execute(
      { kind: "seed", fixtureId: fixture.id, count: 2 },
      probeContext("case.keys"),
    );
    const first = instance.resolveSeededKey?.(fixture.entityId, 0);
    const second = instance.resolveSeededKey?.(fixture.entityId, 1);
    expect(typeof first).toBe("string");
    expect(second).not.toBe(first);
    // A third request wraps rather than running out of rows.
    expect(instance.resolveSeededKey?.(fixture.entityId, 2)).toBe(first);
    expect(instance.resolveSeededKey?.("entity.absent", 0)).toBeUndefined();
    expect(instance.resolveSeededKey?.(fixture.entityId, 0, "label")).toBeTypeOf("string");
    expect(instance.resolveSeededKey?.(fixture.entityId, 0, "noSuchField")).toBeUndefined();

    const found = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.all", arguments: [] },
      probeContext("case.keys", { ceiling: 100000 }),
    );
    expect((found.result as Array<{ id: string }>).map((row) => row.id)).toContain(first);
    await instance.tearDown?.("case.keys");
  });

  it("applies the outbox schema itself for an application that emits events", async () => {
    const instance = probeDriver({ additionalSchema: [] });
    await instance.setUp?.("case.own-outbox");
    const emitted = await instance.execute(
      { kind: "emitEvent", eventId: "event.probe.recorded", fields: [] },
      probeContext("case.own-outbox", { id: "reading-3" }),
    );
    expect(emitted).toEqual({ allowed: true, events: ["event.probe.recorded"] });
    await instance.tearDown?.("case.own-outbox");
  });

  it("refuses a query, a mutation or an event the application does not declare", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.unknown-ids");
    const steps: readonly TestStep[] = [
      { kind: "invokeQuery", queryId: "query.absent", arguments: [] },
      { kind: "invokeMutation", mutationId: "mutation.absent", inputs: [] },
      { kind: "emitEvent", eventId: "event.absent", fields: [] },
    ];
    for (const step of steps) {
      await expect(Promise.resolve().then(() => instance.execute(step, probeContext("case.unknown-ids"))))
        .rejects.toThrow(SqliteBackendDriverError);
    }
    await instance.tearDown?.("case.unknown-ids");
  });

  it("refuses to seed or emit an event before its case set the database up", async () => {
    const instance = probeDriver();
    const seeded = await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-reading", count: 1 },
      probeContext("case.unprepared"),
    );
    expect(seeded).toEqual({ allowed: false, error: "Seeding ran before the database was set up" });
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "emitEvent", eventId: "event.probe.recorded", fields: [] },
      probeContext("case.unprepared"),
    ))).rejects.toThrow(SqliteBackendDriverError);
  });

  it("reports a persistence failure as a refused observation rather than throwing", async () => {
    const instance = probeDriver({ additionalSchema: [sqliteOutboxSchema, "drop table reading"] });
    await instance.setUp?.("case.broken-schema");
    const queried = await instance.execute(
      { kind: "invokeQuery", queryId: "query.probe.list", arguments: [] },
      probeContext("case.broken-schema", { limit: 5 }),
    );
    expect(queried.allowed).toBe(false);
    expect(queried.denial).toBeUndefined();
    expect(queried.error).toContain("no such table");
    const mutated = await instance.execute(
      { kind: "invokeMutation", mutationId: "mutation.probe.record", inputs: [] },
      probeContext("case.broken-schema", { readingLabel: "probe", readingHeadroom: 5 }),
    );
    expect(mutated.allowed).toBe(false);
    expect(mutated.error).toContain("no such table");
    await instance.tearDown?.("case.broken-schema");
  });

  it("runs a mutation through the adapter and names the tables the case has rows in", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.mutation");
    await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-probe-reading", count: 1 },
      probeContext("case.mutation"),
    );
    const mutated = await instance.execute(
      { kind: "invokeMutation", mutationId: "mutation.probe.record", inputs: [] },
      probeContext("case.mutation", { readingLabel: "probe", readingHeadroom: 7 }),
    );
    expect(mutated.allowed).toBe(true);
    expect(typeof mutated.result).toBe("string");
    expect(mutated.persisted).toEqual(["reading"]);
    await instance.tearDown?.("case.mutation");
  });

  it("leaves a case that expects a capability or policy denial to another stack", async () => {
    const harness = createHarness(plan, driver());
    const denied = plan.suites
      .flatMap((suite) => suite.cases)
      .find((testCase) => testCase.assertions.some((assertion) =>
        assertion.kind === "denied" && (assertion.reason === "capability" || assertion.reason === "policy")));
    expect(denied).toBeDefined();
    const result = await harness.run(denied?.id ?? "");
    expect(result.status).toBe("unsupported");
  });

  it("refuses an unsupported step kind outright", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.unsupported-step");
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "runWorkflow", workflowId: "workflow.absent" } as never,
      probeContext("case.unsupported-step"),
    ))).rejects.toThrow(UnsupportedTestStepError);
    await instance.tearDown?.("case.unsupported-step");
  });

  it("records the actor an authenticate step names", async () => {
    const instance = probeDriver();
    await instance.setUp?.("case.authenticate");
    const observation = await instance.execute(
      { kind: "authenticate", actorId: "actor.probe" },
      probeContext("case.authenticate"),
    );
    expect(observation).toEqual({ allowed: true, detail: { actorId: "actor.probe" } });
    await instance.tearDown?.("case.authenticate");
  });
});

describe("the SQLite backend driver against a application with lookups and row authorization", () => {
  const club = compile(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
  const clubPlan = lowerToTestPlan(club, { layers: ["backend"] });

  it("runs every backend case of the club application without a failure", async () => {
    const suite = await createHarness(clubPlan, createSqliteBackendTestDriver({ application: club }))
      .runSuite("backend");
    const report = suite.cases
      .filter((result) => result.status === "failed")
      .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
      .join("\n");
    expect(report, report).toBe("");
    expect(suite.cases.filter((result) => result.status === "passed").length).toBeGreaterThan(50);
  }, 60_000);

  it("finds the row a lookup names by matching the field the query filters on", async () => {
    const harness = createHarness(clubPlan, createSqliteBackendTestDriver({ application: club }));
    const result = await harness.run("case:backend:query:query-club-household-by-email");
    expect(result.status).toBe("passed");
    expect(result.observations.at(-1)?.count).toBe(1);
  });

  it("hands a secured query the principal and predicate its plan requires", async () => {
    const harness = createHarness(clubPlan, createSqliteBackendTestDriver({ application: club }));
    const secured = await harness.run("case:backend:query:query-club-billing-statements");
    expect(secured.status).toBe("passed");
    expect(secured.observations.at(-1)?.allowed).toBe(true);
  });

  it("seeds the row an operation reads with the values its guards require", async () => {
    const harness = createHarness(clubPlan, createSqliteBackendTestDriver({ application: club }));
    const result = await harness.run("case:backend:mutation:mutation-club-approve-membership-application");
    expect(result.status).toBe("passed");
    const seeded = result.observations.filter((observation) => observation.persisted !== undefined);
    expect(seeded.length).toBeGreaterThan(0);
  });
});

describe("the SQLite backend stack descriptor", () => {
  it("describes the suite a generated package emits", () => {
    expect(sqliteBackendStack()).toEqual({
      id: "sqlite",
      layer: "backend",
      driverModuleSpecifier: "@slopmissle/test-backend-sqlite",
      driverFactory: "createSqliteBackendTestDriver",
      driverArguments: ["{ application: applicationIr }"],
      imports: [`import { applicationIr } from "./application.ir.js";`],
      timeoutMs: defaultSuiteTimeouts.backend,
    });
  });

  it("drops the application import when the caller supplies its own driver arguments", () => {
    const stack = sqliteBackendStack({
      driverModuleSpecifier: "./local-driver.js",
      driverArguments: ["{ application, additionalSchema }"],
      timeoutMs: 1234,
    });
    expect(stack.driverModuleSpecifier).toBe("./local-driver.js");
    expect(stack.imports).toEqual([]);
    expect(stack.timeoutMs).toBe(1234);
  });

  it("contributes the generated backend suite to an application package", () => {
    const contribution = sqliteBackendTestTarget().emit({ application } as never);
    expect((contribution.files ?? []).map((file) => file.path)).toContain("tests/backend.sqlite.generated.test.ts");
    expect(contribution.devDependencies?.["@slopmissle/test-backend-sqlite"]).toBe("workspace:*");
    const suite = (contribution.files ?? []).find((file) => file.path.endsWith("backend.sqlite.generated.test.ts"));
    expect(suite?.contents).toContain("createSqliteBackendTestDriver");
  });
});

const probeRelational = lowerToRelational(probeApplication, { persistenceId: "persistence.probe" });
const probeEntityNames = new Map(probeApplication.nodes
  .filter((node) => node.kind === "entity")
  .map((node) => [node.id, node.name]));

/** The same plan with nothing declared about any field's shape. */
const undeclaredPlan: TestPlanIr = {
  ...probePlan,
  fixtures: probePlan.fixtures.map((fixture) => ({
    ...fixture,
    fields: fixture.fields.map((field) => ({
      name: field.name,
      generator: field.generator,
      required: field.required,
    })),
  })),
};

function probeSeeding(relational: RelationalIr = probeRelational) {
  const database = new DatabaseSync(":memory:");
  database.exec(emitSqlite(probeRelational));
  return {
    database,
    seeder: createSeeder({ relational, entityNames: probeEntityNames, client: () => database }),
  };
}

describe("the seeder that writes a case's world", () => {
  it("writes a value of the column's own storage type when the fixture declares no shape", () => {
    const { database, seeder } = probeSeeding();
    const observation = seeder.seed(
      { fixtureId: "fixture.entity-probe-reading", count: 2, seed: "storage" },
      undeclaredPlan,
    );
    expect(observation).toEqual({ allowed: true, count: 2, persisted: ["fixture.entity-probe-reading"] });

    const written = database.prepare("select active from reading").all() as Array<{ active: number }>;
    expect(new Set(written.map((entry) => entry.active))).toEqual(new Set([0, 1]));
    const row = database.prepare("select * from reading").get() as Record<string, unknown>;
    expect(typeof row["id"]).toBe("string");
    expect(typeof row["label"]).toBe("string");
    expect(typeof row["temperature"]).toBe("number");
    expect(row["measured_on"]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(Number.isInteger(row["headroom"])).toBe(true);
    expect([0, 1]).toContain(row["active"]);
    expect(JSON.parse(String(row["envelope"]))).toBeTypeOf("object");
    expect(row["created_at"]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    database.close();
  });

  it("writes a json column with the object shape the fixture declares rather than a blob", () => {
    const { database, seeder } = probeSeeding();
    seeder.seed({ fixtureId: "fixture.entity-probe-reading", count: 1, seed: "declared" }, probePlan);

    const row = database.prepare("select * from reading").get() as Record<string, unknown>;
    expect(JSON.parse(String(row["envelope"]))).toEqual({ channel: expect.any(String) });
    expect(typeof row["label"]).toBe("string");
    expect(Number.isInteger(row["headroom"])).toBe(true);
    expect([0, 1]).toContain(row["active"]);
    database.close();
  });

  it("writes the values a case pins and generates the ones it leaves null", () => {
    const { database, seeder } = probeSeeding();
    seeder.seed({
      fixtureId: "fixture.entity-probe-reading",
      count: 1,
      seed: "pinned",
      fieldValues: [
        { name: "label", value: "Pinned" },
        { name: "active", value: true },
        { name: "temperature", value: null },
      ],
    }, probePlan);

    const row = database.prepare("select * from reading").get() as Record<string, unknown>;
    expect(row["label"]).toBe("Pinned");
    expect(row["active"]).toBe(1);
    expect(typeof row["temperature"]).toBe("number");

    seeder.seed({
      fixtureId: "fixture.entity-probe-reading",
      count: 1,
      seed: "pinned-off",
      fieldValues: [{ name: "label", value: "Off" }, { name: "active", value: false }],
    }, probePlan);
    const off = database.prepare("select active from reading where label = 'Off'").get() as { active: number };
    expect(off.active).toBe(0);
    database.close();
  });

  it("breaks the check an invariant lowered to, whichever way the check compares", () => {
    const breaks: ReadonlyArray<readonly [string, string, string]> = [
      ["invariant.probe.headroom", "fixture.entity-probe-reading", "Headroom must stay under the limit"],
      ["invariant.probe.ceiling", "fixture.entity-probe-reading", "Ceiling may not exceed fifty"],
      ["invariant.probe.floor", "fixture.entity-probe-reading", "Ceiling may not be negative"],
      ["invariant.probe.gauge", "fixture.entity-probe-gauge", "Gauge value must exceed one hundred thousand"],
    ];
    for (const [invariantId, fixtureId, message] of breaks) {
      const { database, seeder } = probeSeeding();
      const observation = seeder.seed(
        { fixtureId, count: 1, seed: `violate.${invariantId}`, violateInvariantId: invariantId },
        probePlan,
      );
      expect(observation, invariantId).toEqual({ allowed: false, error: message });
      database.close();
    }
  });

  it("refuses to seed against an invariant the schema does not enforce as a check", () => {
    const { database, seeder } = probeSeeding();
    expect(() => seeder.seed(
      {
        fixtureId: "fixture.entity-probe-reading",
        count: 1,
        seed: "unenforced",
        violateInvariantId: "invariant.probe.absent",
      },
      probePlan,
    )).toThrow(SeedError);
    database.close();
  });

  it("refuses a fixture the plan never declared and seeds nothing for an entity with no table", () => {
    const { database, seeder } = probeSeeding();
    expect(() => seeder.seed({ fixtureId: "fixture.absent", count: 1, seed: "absent" }, probePlan))
      .toThrow(SeedError);
    expect(seeder.seed({ fixtureId: "fixture.entity-probe-archive", count: 2, seed: "unstored" }, probePlan))
      .toEqual({ allowed: true, count: 0, error: "Entity Archive has no table in this persistence" });
    expect(seeder.rows()).toEqual([]);
    database.close();
  });

  it("names an entity it was given no name for by its identifier", () => {
    const seeder = createSeeder({
      relational: probeRelational,
      entityNames: new Map(),
      client: () => undefined,
    });
    expect(seeder.seed({ fixtureId: "fixture.entity-probe-archive", count: 1, seed: "nameless" }, probePlan))
      .toEqual({
        allowed: true,
        count: 0,
        error: "Entity entity.probe.archive has no table in this persistence",
      });
  });

  it("reports a write the database refused instead of throwing out of the seed", () => {
    const { database, seeder } = probeSeeding();
    const observation = seeder.seed(
      { fixtureId: "fixture.entity-probe-gauge", count: 1, seed: "unaimed" },
      probePlan,
    );
    expect(observation.allowed).toBe(false);
    expect(observation.error).toContain("CHECK constraint failed");
    database.close();
  });

  it("refuses to seed before a database exists to seed into", () => {
    const seeder = createSeeder({
      relational: probeRelational,
      entityNames: probeEntityNames,
      client: () => undefined,
    });
    expect(seeder.seed({ fixtureId: "fixture.entity-probe-reading", count: 1, seed: "early" }, probePlan))
      .toEqual({ allowed: false, error: "Seeding ran before the database was set up" });
  });

  it("finds a seeded row by its key, by a field, and neither for what it never wrote", () => {
    const { database, seeder } = probeSeeding();
    expect(seeder.resolve("entity.probe.reading", 0)).toBeUndefined();
    seeder.seed({ fixtureId: "fixture.entity-probe-reading", count: 2, seed: "resolve" }, probePlan);

    const first = seeder.resolve("entity.probe.reading", 0);
    expect(typeof first).toBe("string");
    expect(seeder.resolve("entity.probe.reading", 1)).not.toBe(first);
    expect(seeder.resolve("entity.probe.reading", 2)).toBe(first);
    expect(seeder.resolve("entity.probe.reading", 0, "measuredOn")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(seeder.resolve("entity.probe.reading", 0, "noSuchField")).toBeUndefined();
    expect(seeder.resolve("entity.absent", 0)).toBeUndefined();

    expect(seeder.rows()).toHaveLength(2);
    expect(seeder.rows()[0]?.table).toBe("reading");
    seeder.reset();
    expect(seeder.rows()).toEqual([]);
    expect(seeder.resolve("entity.probe.reading", 0)).toBeUndefined();
    database.close();
  });

  it("gives a declared field the column name relational lowering gave it", () => {
    expect(sqlColumnName("measuredOn")).toBe("measured_on");
    expect(sqlColumnName("label")).toBe("label");
    expect(tableFor(probeRelational, "entity.probe.reading")?.name).toBe("reading");
    expect(tableFor(probeRelational, "entity.probe.archive")).toBeUndefined();
  });
});

describe("the seeder following a foreign key", () => {
  const restaurantRelational = lowerToRelational(application, { persistenceId: "persistence.primary" });
  const restaurantEntityNames = new Map(application.nodes
    .filter((node) => node.kind === "entity")
    .map((node) => [node.id, node.name]));
  const restaurantFixture = plan.fixtures.find((fixture) => fixture.entityId === "entity.restaurant");
  if (!restaurantFixture) throw new Error("The restaurant plan declares no fixture for Restaurant");

  function restaurantSeeding(relational: RelationalIr) {
    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(restaurantRelational));
    return {
      database,
      seeder: createSeeder({ relational, entityNames: restaurantEntityNames, client: () => database }),
    };
  }

  it("seeds the row a foreign key points at first, then reuses it", () => {
    const { database, seeder } = restaurantSeeding(restaurantRelational);
    seeder.seed({ fixtureId: restaurantFixture.id, count: 2, seed: "cascade" }, plan);

    const groups = seeder.rows().filter((row) => row.table === "restaurant_group");
    expect(groups).toHaveLength(1);
    const restaurants = database.prepare("select group_id from restaurant").all() as Array<{ group_id: string }>;
    expect(restaurants).toHaveLength(2);
    expect(new Set(restaurants.map((row) => row.group_id))).toEqual(new Set([groups[0]?.key]));
    database.close();
  });

  it("refuses a foreign key whose target table the relational lowering does not hold", () => {
    const orphaned: RelationalIr = {
      ...restaurantRelational,
      databases: restaurantRelational.databases.map((entry) => ({
        ...entry,
        tables: entry.tables.filter((table) => table.name !== "restaurant_group"),
      })),
    };
    const { database, seeder } = restaurantSeeding(orphaned);
    const observation = seeder.seed({ fixtureId: restaurantFixture.id, count: 1, seed: "orphan" }, plan);
    expect(observation.allowed).toBe(false);
    expect(observation.error).toContain("targets an unknown table");
    database.close();
  });
});
