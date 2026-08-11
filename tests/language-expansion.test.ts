import { describe, expect, it } from "vitest";
import { compile, compileProject } from "@slopmissle/dsl";
import { lowerToRelational } from "@slopmissle/relational";
import { emitPostgres } from "@slopmissle/postgres";
import { emitAdapterConformanceHarness, emitRuntimeBootstrap, emitRuntimeLifecycleHost, emitTypeScript } from "@slopmissle/typescript";
import { assembleRuntime, createInProcessSchedulerAdapter, createRuntimeLifecycleController, createRuntimeSchedulerParticipant, type RuntimeScheduleDefinition, type RuntimeScheduleOccurrence, type RuntimeSchedulerAdapter } from "@slopmissle/runtime";

const expanded = `app Expanded

type Status = union<"draft", "review", "published">

entity User { name: string required }
entity Project { status: Status required budget: decimal due: date expiresAt: timestamp }
entity Membership { role: string required }

relation ProjectMembers {
  from Project
  to User
  as members
  inverse projects
  cardinality manyToMany
  through Membership
}

invariant PositiveBudget {
  on Project
  check budget > 0.0
  message "Budget must be positive"
}

query UserProjects {
  from User as user
  traverse user.projects as project
  select { status: project.status }
}

extern handler sweepExpired(\`now\`: timestamp): boolean

job SweepExpired {
  handler sweepExpired
  retries 2
  backoff fixed
}

workflow ExpirySweep {
  steps SweepExpired
  failure halt
}

schedule EveryHour {
  interval 1 hours
  overlap queue
  timezone "UTC"
  missedRuns all
  fires ExpirySweep
}

persistence MainStore {
  stores User, Project, Membership
  consistency transactional
}

schedulerAdapter ProductionScheduler {
  protocol postgres
  url "DATABASE_URL"
  batchSize 16
  lease 10 minutes
  pollInterval 2 seconds
}

keyValueStore RuntimeState {
  namespace scheduled
  durability recoverable
}

keyValueAdapter RuntimeRedis {
  for RuntimeState
  protocol redis
  url "REDIS_URL"
  prefix "expanded"
}

idempotencyPolicy ScheduledSweep {
  on SweepExpired
  store RuntimeState.scheduled
  requirement required
  retention 1 days
}

deployment ProductionRuntime {
  environment production
  bindScheduler ProductionScheduler
  bindKeyValue RuntimeRedis
}

target Production {
  persistence MainStore
  dialect postgres
  deployment ProductionRuntime
}`;

describe("expanded language", () => {
  it("wires literal, temporal, decimal, many-to-many, inverse, invariant, schedule, and extern types", () => {
    const project = compileProject(expanded);
    const relation = project.application.nodes.find((node) => node.kind === "relation");
    expect(relation).toMatchObject({ relationType: "manyToMany", property: "members", inverse: "projects", joinEntityId: "entity.membership" });
    expect(project.application.nodes).toContainEqual(expect.objectContaining({ kind: "query", name: "UserProjects", traversals: [expect.objectContaining({ alias: "project" })] }));
    const status = project.application.nodes.find((node) => node.kind === "type");
    expect(status).toMatchObject({ value: { kind: "union", members: [{ kind: "literal", value: "draft" }, { kind: "literal", value: "review" }, { kind: "literal", value: "published" }] } });
    const relational = lowerToRelational(project.application);
    const join = relational.databases[0]!.tables.find((table) => table.sourceNodeId === "entity.membership");
    expect(join?.foreignKeys).toHaveLength(2);
    expect(join?.columns).toContainEqual(expect.objectContaining({ name: "role" }));
    expect(relational.databases[0]!.tables.filter((table) => table.name === "membership")).toHaveLength(1);
    expect(emitPostgres(relational)).toContain("budget decimal");
    expect(emitPostgres(relational)).toContain("created_at timestamptz not null default current_timestamp");
    expect(emitPostgres(relational)).toContain("check (budget > 0)");
    expect(emitTypeScript(project.application)).toContain('export type Status = "draft" | "review" | "published";');
    expect(emitTypeScript(project.application)).toContain("sweepExpired(now: string): Promise<boolean>");
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.schedules).toMatchObject([{ timing: "interval", expression: "1h", timezone: "UTC", missedRuns: "all", overlap: "queue", workflowId: "workflow.expiry-sweep", jobs: ["SweepExpired"], failurePolicy: "halt" }]);
    expect(assembly.schedulerAdapter).toMatchObject({ protocol: "postgres", connectionConfigurationKey: "DATABASE_URL", pollIntervalMs: 2_000, leaseMs: 600_000, batchSize: 16 });
    expect(emitRuntimeBootstrap(assembly)).toContain("scheduler: RuntimeSchedulerAdapter");
    expect(emitRuntimeBootstrap(assembly)).toContain("createPostgresSchedulerAdapter as createConfiguredSchedulerAdapter");
    expect(emitRuntimeBootstrap(assembly)).toContain('connectionString: input.configuration["DATABASE_URL"]');
    expect(emitRuntimeBootstrap(assembly)).not.toContain("@slopmissle/scheduler-sqlite");
    expect(emitRuntimeBootstrap(assembly)).toContain("export async function createRuntimeBootstrap");
    expect(emitRuntimeBootstrap(assembly)).toContain('["register", "start", "health", "drain", "stop"]');
    expect(emitAdapterConformanceHarness(assembly)).toContain('kind: "scheduler" as const');
    expect(emitAdapterConformanceHarness(assembly)).toContain("probes.scheduler(");
    expect(emitRuntimeLifecycleHost(assembly)).toContain("createRuntimeSchedulerParticipant");
    expect(emitRuntimeLifecycleHost(assembly)).toContain("workers?: readonly RuntimeLifecycleParticipant[]");
    expect(emitRuntimeLifecycleHost(assembly)).toContain("...(lifecycle.workers ?? [])");
    expect(emitRuntimeLifecycleHost(assembly)).toContain("createKeyValueRuntimeIdempotencyCoordinator");
    expect(emitRuntimeLifecycleHost(assembly)).toContain("input.idempotencyKey");
    expect(emitRuntimeLifecycleHost(assembly)).toContain('export type ApplicationScheduledJobName = "SweepExpired"');
  });

  it("selects SQLite through the same scheduler contract without PostgreSQL-shaped IR", () => {
    const source = expanded
      .replace("protocol postgres\n  url \"DATABASE_URL\"", "protocol sqlite\n  path \"SCHEDULER_PATH\"")
      .replace("dialect postgres", "dialect sqlite");
    const project = compileProject(source);
    const adapter = project.application.nodes.find((node) => node.kind === "schedulerAdapter");
    expect(adapter).toMatchObject({
      protocol: "sqlite",
      connectionConfigurationKey: "SCHEDULER_PATH",
    });
    expect(adapter).not.toHaveProperty("urlConfigurationKey");
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.schedulerAdapter).toMatchObject({
      protocol: "sqlite",
      connectionConfigurationKey: "SCHEDULER_PATH",
    });
    const generated = emitRuntimeBootstrap(assembly);
    expect(generated).toContain("createSqliteSchedulerAdapter as createConfiguredSchedulerAdapter");
    expect(generated).toContain('path: input.configuration["SCHEDULER_PATH"]');
    expect(generated).not.toContain("@slopmissle/scheduler-postgres");
  });

  it("registers schedules with lifecycle and dispatches workflow jobs in order", async () => {
    const callbacks = new Map<string, (occurrence: RuntimeScheduleOccurrence) => Promise<void>>();
    const lifecycle: string[] = [];
    const adapter: RuntimeSchedulerAdapter = {
      register(schedule, fire) {
        callbacks.set(schedule.id, fire);
        return { unregister: () => { callbacks.delete(schedule.id); lifecycle.push(`unregister:${schedule.id}`); } };
      },
      start: () => { lifecycle.push("start"); },
      health: () => ({ status: "healthy" }),
      drain: () => { lifecycle.push("drain"); },
      stop: () => { lifecycle.push("stop"); },
    };
    const schedule: RuntimeScheduleDefinition = {
      id: "schedule.hourly",
      name: "Hourly",
      timing: "interval",
      expression: "1h",
      timezone: "UTC",
      missedRuns: "latest",
      overlap: "skip",
      workflowId: "workflow.hourly",
      jobs: ["First", "Second"],
      failurePolicy: "halt",
    };
    const dispatched: string[] = [];
    const participant = createRuntimeSchedulerParticipant([schedule], adapter, {
      dispatch: async (job, input) => {
        expect(input.idempotencyKey).toBe(input.occurrenceId);
        dispatched.push(`${job}:${input.occurrenceId}`);
      },
    });
    const controller = createRuntimeLifecycleController("Production", [participant]);
    await controller.start();
    await callbacks.get(schedule.id)!({ occurrenceId: "tick-1", firedAt: "2026-08-05T12:00:00.000Z" });
    expect(dispatched).toEqual(["First:tick-1", "Second:tick-1"]);
    expect((await controller.readiness()).ready).toBe(true);
    await controller.drain();
    await callbacks.get(schedule.id)!({ occurrenceId: "tick-2", firedAt: "2026-08-05T13:00:00.000Z" });
    expect(dispatched).toHaveLength(2);
    await controller.shutdown();
    expect(lifecycle).toEqual(["start", "drain", "stop", "unregister:schedule.hourly"]);
    expect(callbacks.size).toBe(0);
  });

  it("executes interval and cron registrations with the in-process scheduler", async () => {
    const timers: Array<{ callback: () => void; delayMs: number; cleared: boolean }> = [];
    const adapter = createInProcessSchedulerAdapter({
      now: () => new Date("2026-08-05T12:00:00.000Z"),
      setTimer(callback, delayMs) {
        const timer = { callback, delayMs, cleared: false };
        timers.push(timer);
        return timer;
      },
      clearTimer(timer) {
        (timer as (typeof timers)[number]).cleared = true;
      },
    });
    const occurrences: RuntimeScheduleOccurrence[] = [];
    const interval = await adapter.register({
      id: "schedule.interval",
      name: "Interval",
      timing: "interval",
      expression: "1h",
      timezone: "UTC",
      missedRuns: "latest",
      overlap: "skip",
      workflowId: "workflow.interval",
      jobs: ["Run"],
      failurePolicy: "halt",
    }, async (occurrence) => { occurrences.push(occurrence); });
    await adapter.register({
      id: "schedule.cron",
      name: "Cron",
      timing: "cron",
      expression: "0 * * * *",
      timezone: "UTC",
      missedRuns: "latest",
      overlap: "skip",
      workflowId: "workflow.cron",
      jobs: ["Run"],
      failurePolicy: "halt",
    }, async (occurrence) => { occurrences.push(occurrence); });
    await adapter.start();
    expect(timers.slice(0, 2).map((timer) => timer.delayMs)).toEqual([3_600_000, 3_600_000]);
    timers[0]!.callback();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(occurrences).toEqual([expect.objectContaining({ firedAt: "2026-08-05T13:00:00.000Z" })]);
    expect(occurrences[0]!.occurrenceId).toContain("schedule.interval:");
    await adapter.drain();
    expect(timers.some((timer) => timer.cleared)).toBe(true);
    await interval.unregister();
    await adapter.stop();
  });

  it("honors workflow halt and continue failure policies", async () => {
    const callbacks = new Map<string, (occurrence: RuntimeScheduleOccurrence) => Promise<void>>();
    const adapter: RuntimeSchedulerAdapter = {
      register(schedule, fire) { callbacks.set(schedule.id, fire); return { unregister() {} }; },
      start() {}, health: () => ({ status: "healthy" }), drain() {}, stop() {},
    };
    const base = { timing: "cron" as const, expression: "0 * * * *", timezone: "UTC", missedRuns: "latest" as const, overlap: "skip" as const, jobs: ["Fail", "After"] };
    const dispatched: string[] = [];
    const dispatch = async (job: string) => { dispatched.push(job); if (job === "Fail") throw new Error("boom"); };
    const continuing = createRuntimeSchedulerParticipant([{ ...base, id: "schedule.continue", name: "Continue", workflowId: "workflow.continue", failurePolicy: "continue" }], adapter, { dispatch });
    await continuing.start();
    await callbacks.get("schedule.continue")!({ occurrenceId: "c1", firedAt: "2026-08-05T12:00:00Z" });
    expect(dispatched).toEqual(["Fail", "After"]);
    await continuing.stop();
    dispatched.length = 0;
    const halting = createRuntimeSchedulerParticipant([{ ...base, id: "schedule.halt", name: "Halt", workflowId: "workflow.halt", failurePolicy: "halt" }], adapter, { dispatch });
    await halting.start();
    await expect(callbacks.get("schedule.halt")!({ occurrenceId: "h1", firedAt: "2026-08-05T12:00:00Z" })).rejects.toThrow("boom");
    expect(dispatched).toEqual(["Fail"]);
    await halting.stop();
  });

  it("requires a selected deployment scheduler for scheduled targets", () => {
    const withoutProvider = expanded
      .replace(/schedulerAdapter ProductionScheduler \{[\s\S]*?\n\}\n\n/, "")
      .replace("  bindScheduler ProductionScheduler\n", "");
    const project = compileProject(withoutProvider);
    expect(() => assembleRuntime(project.application, project.targets[0]!)).toThrow(
      "UNBOUND_RUNTIME_SCHEDULER",
    );
    expect(() => compileProject(expanded.replace("pollInterval 2 seconds", "pollInterval 0 seconds"))).toThrow(
      "INVALID_SCHEDULER_ADAPTER",
    );
    expect(() => compileProject(expanded.replace("lease 10 minutes", "lease 2 seconds"))).toThrow(
      "UNSAFE_SCHEDULER_LEASE",
    );
  });

  it("validates schedule semantics during compilation", () => {
    for (const missedRuns of ["skip", "latest", "all"] as const) {
      expect(compileProject(expanded.replace("missedRuns all", `missedRuns ${missedRuns}`)).application.nodes)
        .toContainEqual(expect.objectContaining({ kind: "schedule", missedRuns }));
    }
    for (const overlap of ["skip", "queue"] as const) {
      expect(compileProject(expanded.replace("overlap queue", `overlap ${overlap}`)).application.nodes)
        .toContainEqual(expect.objectContaining({ kind: "schedule", overlap }));
    }
    expect(() => compileProject(expanded.replace("interval 1 hours", 'cron "61 * * * *"'))).toThrow(
      "INVALID_CRON_EXPRESSION",
    );
    expect(() => compileProject(expanded.replace("interval 1 hours", "interval 0 hours"))).toThrow(
      "INVALID_INTERVAL_EXPRESSION",
    );
    expect(() => compileProject(expanded.replace('timezone "UTC"', 'timezone "Mars/Olympus"'))).toThrow(
      "INVALID_SCHEDULE_TIMEZONE",
    );
    expect(() => compileProject(expanded.replace("missedRuns all", "missedRuns all\n  missedRuns skip"))).toThrow(
      "DUPLICATE_SCHEDULE_OPTION",
    );
    expect(() => compileProject(expanded.replace("batchSize 16", "batchSize 16\n  batchSize 8"))).toThrow(
      "DUPLICATE_SCHEDULER_ADAPTER_OPTION",
    );
  });

  it("namespaces declarations in imported modules and rejects missing imports", () => {
    const ir = compile(`app Modular
import Shared
module Shared {
  type State = union<"open", "closed">
}
entity Ticket { state: State required }
persistence Main { stores Ticket consistency transactional }`);
    expect(ir.nodes).toContainEqual(expect.objectContaining({ id: "module.shared.type-declaration.state", kind: "type" }));
    expect(() => compile("app Broken import Missing")).toThrow("UNKNOWN_MODULE_IMPORT");
    expect(() => compile(`app Hidden
module Shared { type State = string }
entity Ticket { state: State required }
persistence Main { stores Ticket consistency transactional }`)).toThrow("UNIMPORTED_MODULE_REFERENCE");
  });

  it("types integration inputs and outputs at mutation call sites", () => {
    const source = `app TypedFfi
entity Order { total: decimal required }
integration Payments { operation charge(order: reference<Order>, amount: decimal): string }
deployment Production { environment production bind Payments using "PAYMENTS_URL" }
mutation Charge(order: reference<Order>, amount: decimal): string {
  transaction { let receipt = invoke Payments.charge { order: order amount: amount } return receipt }
}
persistence Main { stores Order consistency transactional }`;
    expect(compile(source).nodes).toContainEqual(expect.objectContaining({ kind: "integration", operations: [expect.objectContaining({ name: "charge", resultType: { kind: "primitive", name: "string" } })] }));
    expect(() => compile(source.replace("amount: amount", "amount: \"wrong\""))).toThrow("INTEGRATION_ARGUMENT_MISMATCH");
  });

  it("uses the shared expression algebra for invariants, derivations, and aggregate operands", () => {
    const ir = compile(`app Expressions
type TotalRow = object { total: decimal }
entity Item { price: decimal required quantity: decimal required }
invariant PositiveTotal { on Item check price * quantity > 0.0 message "positive" }
query Totals: many<TotalRow> {
  from Item as item
  select { total: sum(item.price * item.quantity) }
}
component Calculator { text "calculator" }
localState CalculatorInput {
  owner Calculator
  field price: decimal
  field quantity: decimal
}
derivedState CalculatedTotal {
  from CalculatorInput
  compute state.price * state.quantity
  exposeTo Calculator
}
persistence Main { stores Item consistency transactional }`);
    expect(ir.nodes).toContainEqual(expect.objectContaining({ kind: "derivedState", valueType: { kind: "primitive", name: "decimal" }, expression: expect.objectContaining({ kind: "binary", operator: "*" }) }));
    const query = ir.nodes.find((node) => node.kind === "query");
    expect(query?.kind === "query" ? query.selections[0]?.expression : undefined).toMatchObject({ kind: "aggregate", operand: { kind: "binary", operator: "*" } });
  });
});
