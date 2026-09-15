import { DatabaseSync } from "node:sqlite";
import type { ApplicationIr, Node } from "@slopmissle/ir";
import { lowerToRelational, type RelationalIr, type RelationalTable } from "@slopmissle/relational";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { createSeeder, tableFor } from "./seed.js";
import {
  UnsupportedTestStepError,
  createTestHarnessTarget,
  defaultSuiteTimeouts,
  generateValue,
  type TestHarnessTargetOptions,
  type TestObservation,
  type TestPlanDriver,
  type TestStackDescriptor,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import type { TestPlanIr, TestStep } from "@slopmissle/test-plan";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

export * from "./seed.js";

export class SqliteBackendDriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SqliteBackendDriverError";
  }
}

export interface SqliteBackendDriverOptions {
  /** The application whose operations the suite executes. */
  readonly application: ApplicationIr;
  /** Persistence to bind, when the application declares more than one. */
  readonly persistenceId?: string;
  /** Extra schema statements, beyond the application's own. */
  readonly additionalSchema?: readonly string[];
  /** Overrides the driver name that appears in failure messages. */
  readonly name?: string;
}

interface OperationNames {
  readonly queries: ReadonlyMap<string, string>;
  readonly mutations: ReadonlyMap<string, string>;
  readonly entities: ReadonlyMap<string, string>;
  readonly events: ReadonlyMap<string, string>;
}

function operationNames(application: ApplicationIr): OperationNames {
  const named = (kind: Node["kind"]) => new Map(application.nodes
    .filter((node) => node.kind === kind)
    .map((node) => [node.id, node.name]));
  return {
    queries: named("query"),
    mutations: named("mutation"),
    entities: named("entity"),
    events: named("event"),
  };
}

/** Principal members an authorization predicate reads. */
function principalMembers(predicate: unknown): string[] {
  const members: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const candidate = value as { kind?: string; root?: string; segments?: string[] };
    const member = candidate.kind === "path" && candidate.root === "principal"
      ? candidate.segments?.[0]
      : undefined;
    if (member !== undefined) members.push(member);
    for (const entry of Object.values(value as Record<string, unknown>)) visit(entry);
  };
  visit(predicate);
  return members;
}

/**
 * Executes backend cases against an in-memory SQLite database.
 *
 * The database is real: the schema comes from relational lowering, seeding
 * writes rows, and queries and mutations run through the same persistence
 * adapter a generated application uses. Nothing about the result is simulated.
 */
export function createSqliteBackendTestDriver(
  options: SqliteBackendDriverOptions,
): TestPlanDriver {
  const relational = lowerToRelational(
    options.application,
    ...(options.persistenceId ? [{ persistenceId: options.persistenceId }] : []),
  );
  const persistenceId = options.persistenceId ??
    options.application.nodes.find((node) => node.kind === "persistence")?.id;
  if (!persistenceId) {
    throw new SqliteBackendDriverError("Application declares no persistence to bind");
  }
  const names = operationNames(options.application);
  const tablesById = new Map(relational.databases
    .flatMap((database_) => database_.tables)
    .map((table) => [table.id, table]));
  const name = options.name ?? "sqlite-backend";
  const schema = emitSqlite(relational);
  // Emitted events land in a table the relational schema does not describe, so
  // the driver adds it rather than asking every generated suite to remember.
  // Any application that emits needs it, declared outbox or not.
  const emitsEvents = options.application.nodes.some((node) => node.kind === "outbox") ||
    options.application.edges.some((edge) => edge.kind === "emits");
  const outboxSchema = emitsEvents ? [sqliteOutboxSchema] : [];
  const plan = createSqliteDatabasePlan(options.application, relational, persistenceId);

  const roleNames = new Map(options.application.nodes
    .filter((node) => node.kind === "role")
    .map((node) => [node.id, node.name]));

  let database: DatabaseSync | undefined;
  let principal: { id: string; roles: string[] } | undefined;
  let adapter: ReturnType<typeof createSqliteDatabaseAdapter> | undefined;
  const seeder = createSeeder({
    relational,
    entityNames: names.entities,
    client: () => database,
  });

  const requireAdapter = () => {
    if (!adapter) throw new SqliteBackendDriverError("Driver was used before its case set up");
    return adapter;
  };

  /**
   * Capability and policy checks live in the generated runtime, not in the
   * persistence adapter, so a case that expects one is out of this stack's
   * reach rather than something it may declare allowed.
   */
  const expectsDenial = (context: TestStepContext): boolean => {
    const testCase = context.plan.suites
      .flatMap((suite) => suite.cases)
      .find((candidate) => candidate.id === context.caseId);
    return (testCase?.assertions ?? []).some((assertion) =>
      assertion.kind === "denied" && (assertion.reason === "capability" || assertion.reason === "policy"));
  };

  /**
   * The authorization a secured query needs.
   *
   * A query with a visibility predicate is refused outright without one, so the
   * driver hands the adapter the predicate from the database plan and the
   * principal the case authenticated as.
   */
  const authorizationFor = (queryName: string) => {
    const queryPlan = plan.queries.find((candidate) => candidate.name === queryName);
    if (!queryPlan?.authorization) return {};
    const actor = principal ?? { id: "", roles: [] };
    // The predicate binds whatever it reads off the principal, and an absent
    // member cannot be bound at all, so every path it names is filled.
    const subject: Record<string, unknown> = { ...actor, memberships: [] };
    for (const member of principalMembers(queryPlan.authorization.predicate)) {
      if (subject[member] === undefined) {
        subject[member] = generateValue({ kind: "string" }, `principal.${member}`);
      }
    }
    return {
      authorization: {
        principal: subject as { id: string; roles: string[] },
        permission: queryPlan.authorization.permissionName,
        predicate: { id: queryPlan.authorization.id },
      },
    };
  };

  const rowsOf = (result: unknown): number => {
    if (Array.isArray(result)) return result.length;
    if (result && typeof result === "object" && Array.isArray((result as { items?: unknown[] }).items)) {
      return (result as { items: unknown[] }).items.length;
    }
    return result === null || result === undefined ? 0 : 1;
  };

  /**
   * Event names sitting in the outbox, or undefined when the application has no
   * outbox table. The distinction matters: with no table the driver has not
   * observed an absence of events, it has observed nothing.
   */
  const outboxEventNames = (): string[] | undefined => {
    const client = database;
    if (!client) return undefined;
    try {
      const rows = client.prepare("select event_name from slopmissle_outbox_events order by rowid").all();
      return rows.map((row) => String((row as { event_name?: unknown }).event_name));
    } catch {
      return undefined;
    }
  };

  const eventIdsByName = new Map([...names.events].map(([id, eventName]) => [eventName, id]));

  return {
    layer: "backend",
    name,
    resolveSeededKey: (entityId, occurrence, field) => seeder.resolve(entityId, occurrence, field),
    setUp() {
      principal = undefined;
      database = new DatabaseSync(":memory:");
      database.exec(schema);
      for (const statement of [...outboxSchema, ...options.additionalSchema ?? []]) {
        database.exec(statement);
      }
      adapter = createSqliteDatabaseAdapter({ client: database, plan });
      seeder.reset();
    },
    tearDown() {
      database?.close();
      database = undefined;
      adapter = undefined;
    },
    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "seed":
          try {
            return seeder.seed({
              fixtureId: step.fixtureId,
              count: step.count,
              seed: `${context.caseId}.${step.fixtureId}`,
              violateInvariantId: step.violateInvariantId,
              fieldValues: step.fieldValues,
            }, context.plan);
          } catch (error) {
            // An invariant the schema does not enforce is out of this stack's
            // reach; anything else the seeder refuses is a driver misuse.
            const message = error instanceof Error ? error.message : String(error);
            if (message.includes("not enforced by the schema")) {
              throw new UnsupportedTestStepError(step, name);
            }
            throw new SqliteBackendDriverError(message);
          }
        case "authenticate": {
          const actor = context.plan.actors.find((candidate) => candidate.id === step.actorId);
          principal = actor
            ? {
              id: actor.kind === "anonymous" ? "" : actor.id,
              roles: actor.roleIds.flatMap((roleId) => {
                const roleName = roleNames.get(roleId);
                return roleName ? [roleName] : [];
              }),
            }
            : undefined;
          return { allowed: true, detail: { actorId: step.actorId } };
        }
        case "invokeQuery": {
          if (expectsDenial(context)) throw new UnsupportedTestStepError(step, name);
          const queryName = names.queries.get(step.queryId);
          if (!queryName) throw new SqliteBackendDriverError(`Unknown query ${step.queryId}`);
          try {
            const result = await requireAdapter().query({
              query: queryName,
              descriptor: null,
              parameters: context.inputs,
              ...authorizationFor(queryName),
            });
            return { allowed: true, count: rowsOf(result), result: result as TestValue };
          } catch (error) {
            return failure(error as Error);
          }
        }
        case "invokeMutation": {
          if (expectsDenial(context)) throw new UnsupportedTestStepError(step, name);
          const mutationName = names.mutations.get(step.mutationId);
          if (!mutationName) throw new SqliteBackendDriverError(`Unknown mutation ${step.mutationId}`);
          // Event emission belongs to the generated runtime, not to the
          // persistence adapter, so this driver reports no events here and the
          // assertion is left unverified rather than wrongly refuted.
          try {
            const result = await requireAdapter().executeMutation(mutationName, context.inputs);
            return {
              allowed: true,
              result: (result ?? null) as TestValue,
              persisted: [...new Set(seeder.rows().map((row) => row.table))],
            };
          } catch (error) {
            return failure(error as Error);
          }
        }
        case "emitEvent": {
          const eventName = names.events.get(step.eventId);
          if (!eventName) throw new SqliteBackendDriverError(`Unknown event ${step.eventId}`);
          const enqueue = requireAdapter();
          const before = outboxEventNames();
          try {
            await enqueue.enqueueOutbox(eventName, context.inputs);
          } catch (error) {
            return failure(error as Error);
          }
          const after = outboxEventNames();
          // The reported events are the ones actually enqueued, read back from
          // the outbox, so the assertion is decided by the database.
          if (before === undefined || after === undefined) return { allowed: true };
          return {
            allowed: true,
            events: after.slice(before.length)
              .flatMap((enqueued) => {
                const eventId = eventIdsByName.get(enqueued);
                return eventId ? [eventId] : [];
              }),
          };
        }
        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

/**
 * Turns a thrown persistence error into the observation an assertion reads.
 *
 * The adapter performs no authorization, so a failure here is always a database
 * refusal and never a denial; a denial is the runtime's to report.
 */
function failure(error: Error): TestObservation {
  return { allowed: false, error: error.message };
}

export interface SqliteBackendStackOptions {
  readonly driverModuleSpecifier?: string;
  readonly driverArguments?: readonly string[];
  readonly timeoutMs?: number;
}

/** The stack descriptor a generated backend suite is emitted from. */
export function sqliteBackendStack(options: SqliteBackendStackOptions = {}): TestStackDescriptor {
  return {
    id: "sqlite",
    layer: "backend",
    driverModuleSpecifier: options.driverModuleSpecifier ?? "@slopmissle/test-backend-sqlite",
    driverFactory: "createSqliteBackendTestDriver",
    driverArguments: options.driverArguments ?? ["{ application: applicationIr }"],
    imports: options.driverArguments
      ? []
      : [`import { applicationIr } from "./application.ir.js";`],
    timeoutMs: options.timeoutMs ?? defaultSuiteTimeouts.backend,
  };
}

/** Contributes the SQLite-backed backend suite to a generated application package. */
export function sqliteBackendTestTarget(
  options: TestHarnessTargetOptions & SqliteBackendStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: "test-backend-sqlite",
      provides: ["tests:backend"],
      stacks: () => [sqliteBackendStack(options)],
      devDependencies: { "@slopmissle/test-backend-sqlite": "workspace:*" },
    },
    { layers: ["backend"], ...options },
  );
}
