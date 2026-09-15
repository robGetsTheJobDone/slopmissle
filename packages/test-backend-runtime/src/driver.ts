import { DatabaseSync } from "node:sqlite";
import type { ApplicationIr } from "@slopmissle/ir";
import { createMemoryQueryCacheAdapter } from "@slopmissle/cache-memory";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";
import { createSqliteOutboxAdapter, sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { lowerToRelational } from "@slopmissle/relational";
import {
  AuthorizationDeniedError,
  createKeyValueRuntime,
  createKeyValueRuntimeIdempotencyCoordinator,
  createKeyValueRuntimeRateLimiter,
  type KeyValueStoreDefinition,
  type RuntimeAuditRecord,
  type RuntimeLifecycleAdapter,
} from "@slopmissle/runtime";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { createSeeder, tableFor, type Seeder } from "@slopmissle/test-backend-sqlite";
import {
  UnsupportedTestStepError,
  generateValue,
  type TestObservation,
  type TestPlanDriver,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import type { TestStep } from "@slopmissle/test-plan";
import { createCapabilityAuthorizer, type RuntimePrincipal } from "./authorize.js";

export class RuntimeBackendDriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeBackendDriverError";
  }
}

/** One entrypoint family of a generated application. */
type Entrypoint = (request: {
  input: unknown;
  principal?: RuntimePrincipal;
  control?: { idempotencyKey?: string };
}) => Promise<unknown>;

export interface GeneratedEntrypoints {
  readonly queries: Readonly<Record<string, Entrypoint>>;
  readonly actions: Readonly<Record<string, Entrypoint>>;
  readonly jobs: Readonly<Record<string, Entrypoint>>;
}

export interface GeneratedRuntimeModules {
  /** `runtimeAssemblyManifest` from the generated bootstrap module. */
  readonly assembly: {
    readonly configurationKeys: readonly string[];
    readonly integrations?: ReadonlyArray<{ readonly name: string; readonly operations: readonly string[] }>;
  };
  /** `createApplicationRuntimeHost` from the generated lifecycle module. */
  createApplicationRuntimeHost(
    candidate: unknown,
    services: unknown,
    lifecycle: unknown,
  ): { readonly runtime: unknown; readonly lifecycle: { start(): Promise<void>; shutdown(): Promise<void> } };
  /** `createApplicationEntrypoints` from the generated entrypoints module. */
  createApplicationEntrypoints(host: unknown, jobs: unknown, options: unknown): GeneratedEntrypoints;
}

export interface RuntimeBackendDriverOptions {
  readonly application: ApplicationIr;
  /** Persistence to bind, when the application declares more than one. */
  readonly persistenceId?: string;
  /**
   * The application's own generated runtime.
   *
   * The stack does not generate anything: what is under test is the code the
   * compiler emitted, so the application hands it over and the driver only
   * wires the platform around it.
   */
  readonly runtime: GeneratedRuntimeModules;
  /** Integration adapters the application declares, by integration name. */
  readonly integrations?: Readonly<Record<string, Readonly<Record<string, (...args: never[]) => unknown>>>>;
  /** Blob stores the application declares, by store name. */
  readonly blobs?: Readonly<Record<string, unknown>>;
  readonly name?: string;
}

const inertLifecycle: RuntimeLifecycleAdapter = {
  start: () => undefined,
  health: () => ({ status: "healthy" }),
  drain: () => undefined,
  stop: () => undefined,
};

/** Principal members the application's authorization predicates read. */
function collectPrincipalMembers(value: unknown): string[] {
  const members: string[] = [];
  const visit = (candidate: unknown): void => {
    if (Array.isArray(candidate)) {
      for (const item of candidate) visit(item);
      return;
    }
    if (!candidate || typeof candidate !== "object") return;
    const node = candidate as { kind?: string; root?: string; segments?: string[] };
    const member = node.kind === "path" && node.root === "principal" ? node.segments?.[0] : undefined;
    if (member !== undefined) members.push(member);
    for (const entry of Object.values(candidate as Record<string, unknown>)) visit(entry);
  };
  visit(value);
  return members;
}

/** A blob store that answers structurally without storing anything. */
function inertBlobStore(): unknown {
  return {
    capabilities: new Set(),
    beginUpload: async () => undefined,
    completeUpload: async () => undefined,
    abortUpload: async () => undefined,
    getMetadata: async () => undefined,
    createDownloadGrant: async () => undefined,
    recordScan: async () => undefined,
    delete: async () => undefined,
  };
}

interface NamedNodes {
  readonly queries: ReadonlyMap<string, string>;
  readonly actionOfMutation: ReadonlyMap<string, string>;
  readonly actions: ReadonlyMap<string, string>;
  readonly jobs: ReadonlyMap<string, string>;
  readonly events: ReadonlyMap<string, string>;
  readonly entities: ReadonlyMap<string, string>;
  readonly roles: ReadonlyMap<string, string>;
  readonly auditsOfMutation: ReadonlyMap<string, readonly string[]>;
}

function namedNodes(application: ApplicationIr): NamedNodes {
  const named = (kind: string) => new Map(application.nodes
    .filter((node) => node.kind === kind)
    .map((node) => [node.id, node.name]));
  const actions = named("action");
  const actionOfMutation = new Map(application.edges
    .filter((edge) => edge.kind === "invokes")
    .flatMap((edge) => {
      const action = actions.get(edge.from);
      return action ? [[edge.to, action] as const] : [];
    }));
  const auditsOfMutation = new Map<string, string[]>();
  for (const edge of application.edges) {
    if (edge.kind !== "audits") continue;
    auditsOfMutation.set(edge.to, [...(auditsOfMutation.get(edge.to) ?? []), edge.from]);
  }
  return {
    queries: named("query"),
    actions,
    actionOfMutation,
    jobs: named("job"),
    events: named("event"),
    entities: named("entity"),
    roles: named("role"),
    auditsOfMutation,
  };
}

/**
 * Executes backend cases through the application's generated entrypoints.
 *
 * This is the stack that can answer what the persistence adapter cannot: the
 * emitted code performs its own capability checks, its own transaction
 * boundaries, and its own event emission, so a case about any of those is
 * decided by the application rather than by the test.
 */
export function createRuntimeBackendTestDriver(
  options: RuntimeBackendDriverOptions,
): TestPlanDriver {
  const { application } = options;
  const persistenceId = options.persistenceId ??
    application.nodes.find((node) => node.kind === "persistence")?.id;
  if (!persistenceId) {
    throw new RuntimeBackendDriverError("Application declares no persistence to bind");
  }
  const relational = lowerToRelational(application, { persistenceId });
  const databasePlan = createSqliteDatabasePlan(application, relational, persistenceId);
  const schema = emitSqlite(relational);
  const names = namedNodes(application);
  const authorizer = createCapabilityAuthorizer(application);
  const eventIdsByName = new Map([...names.events].map(([id, eventName]) => [eventName, id]));
  const principalMembers = [...new Set(collectPrincipalMembers(application.authorization))]
    .filter((member) => member !== "id" && member !== "roles");
  const name = options.name ?? "runtime-backend";

  let database: DatabaseSync | undefined;
  let entrypoints: GeneratedEntrypoints | undefined;
  let lifecycle: { shutdown(): Promise<void> } | undefined;
  let outbox: Awaited<ReturnType<typeof createSqliteOutboxAdapter>> | undefined;
  let audits: RuntimeAuditRecord[] = [];
  let enqueued: string[] = [];
  let jobAttempts = new Map<string, number>();
  let principal: RuntimePrincipal = { id: null, roles: [] };
  /** The write the case has asked to fail, armed by a failOperation step. */
  let failingEntity: string | undefined;
  let seeder: Seeder | undefined;

  const requireEntrypoints = (): GeneratedEntrypoints => {
    if (!entrypoints) throw new RuntimeBackendDriverError("Driver was used before its case set up");
    return entrypoints;
  };
  const requireSeeder = (): Seeder => {
    if (!seeder) throw new RuntimeBackendDriverError("Driver was used before its case set up");
    return seeder;
  };

  /**
   * Every operation an integration declares, answering with nothing.
   *
   * The bootstrap refuses to compose unless each declared operation exists, and
   * a case that cares what an integration returned supplies its own adapter.
   */
  const inertIntegration = (integrationName: string): Record<string, () => Promise<undefined>> => {
    const declared = options.runtime.assembly.integrations
      ?.find((integration) => integration.name === integrationName);
    return Object.fromEntries((declared?.operations ?? []).map((operation) =>
      [operation, async () => undefined]));
  };

  const rowCount = (): number => {
    const client = database;
    if (!client) return 0;
    return relational.databases.flatMap((entry) => entry.tables).reduce((total, table) => {
      const row = client.prepare(`select count(*) as count from ${table.name}`).get() as { count?: number };
      return total + Number(row.count ?? 0);
    }, 0);
  };

  /**
   * Event names sitting in the outbox.
   *
   * An application that declares an outbox writes events there itself rather
   * than through the emit service, so both sources are read.
   */
  const outboxNames = (): string[] => {
    const client = database;
    if (!client) return [];
    try {
      const rows = client.prepare("select event_name from slopmissle_outbox_events order by rowid").all();
      return rows.map((row) => String((row as { event_name?: unknown }).event_name));
    } catch {
      return [];
    }
  };

  const observe = async (
    call: () => Promise<unknown>,
    extra: (result: unknown) => TestObservation,
  ): Promise<TestObservation> => {
    const before = enqueued.length;
    const outboxBefore = outboxNames().length;
    const auditsBefore = audits.length;
    // An application either emits through the platform service or writes the
    // outbox itself; counting both would report every event twice.
    const emitted = (): string[] => {
      const throughService = enqueued.slice(before);
      if (throughService.length > 0) return throughService;
      return outboxNames().slice(outboxBefore).flatMap((eventName) => {
        const eventId = eventIdsByName.get(eventName);
        return eventId ? [eventId] : [];
      });
    };
    try {
      const result = await call();
      return {
        ...extra(result),
        events: emitted(),
        ...(audits.length > auditsBefore ? { audited: auditedIds() } : {}),
      };
    } catch (error) {
      const denied = error instanceof AuthorizationDeniedError;
      const message = error instanceof Error ? error.message : String(error);
      return {
        allowed: false,
        ...(denied ? { denial: "capability" as const } : {}),
        error: message,
        events: emitted(),
        ...(audits.length > auditsBefore ? { audited: auditedIds() } : {}),
      };
    }
  };

  const auditedIds = (): string[] => [...new Set([...names.auditsOfMutation.values()].flat())];

  const rowsOf = (result: unknown): number => {
    if (Array.isArray(result)) return result.length;
    if (result && typeof result === "object" && Array.isArray((result as { items?: unknown[] }).items)) {
      return (result as { items: unknown[] }).items.length;
    }
    return result === null || result === undefined ? 0 : 1;
  };

  return {
    layer: "backend",
    name,
    resolveSeededKey: (entityId, occurrence, field) => seeder?.resolve(entityId, occurrence, field),

    async setUp() {
      audits = [];
      enqueued = [];
      jobAttempts = new Map();
      principal = { id: null, roles: [] };
      failingEntity = undefined;

      database = new DatabaseSync(":memory:");
      database.exec(schema);
      database.exec(sqliteOutboxSchema);
      const client = database;
      seeder = createSeeder({
        relational,
        entityNames: names.entities,
        client: () => database,
      });

      const persistence = createSqliteDatabaseAdapter({ client, plan: databasePlan });
      // A rollback case has to fail after a write, and the adapter is the only
      // seam between the emitted code and the database.
      const guarded = new Proxy(persistence as unknown as Record<string, unknown>, {
        get(target, property) {
          const member = Reflect.get(target, property) as unknown;
          if (typeof member !== "function") return member;
          if (property !== "update" && property !== "create" && property !== "delete") {
            return (member as (...args: unknown[]) => unknown).bind(target);
          }
          return (...args: unknown[]) => {
            const entity = typeof args[0] === "string" ? args[0] : undefined;
            if (failingEntity !== undefined && entity === failingEntity) {
              throw new RuntimeBackendDriverError(`Injected failure writing ${entity}`);
            }
            return (member as (...args: unknown[]) => unknown).apply(target, args);
          };
        },
      });

      outbox = await createSqliteOutboxAdapter({ client, initializeSchema: false, pollIntervalMs: 10 });

      const keyValueAdapter = createMemoryKeyValueAdapter();
      const keyValues = createKeyValueRuntime({
        id: "key-value-store.test",
        kind: "keyValueStore",
        name: "TestState",
        namespaces: ["idempotency", "rateLimits", "webhookReplay"],
        durability: "recoverable",
        operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
      } satisfies KeyValueStoreDefinition, keyValueAdapter);

      const integrationNames = application.nodes
        .filter((node) => node.kind === "integration")
        .map((node) => node.name);
      const blobNames = application.nodes
        .filter((node) => node.kind === "blobStore")
        .map((node) => node.name);
      const cacheNames = application.nodes
        .filter((node) => node.kind === "queryCache")
        .map((node) => node.name);
      const keyValueNames = application.nodes
        .filter((node) => node.kind === "keyValueStore")
        .map((node) => node.name);

      const host = options.runtime.createApplicationRuntimeHost(
        {
          adapters: {
            persistence: guarded,
            integrations: Object.fromEntries(integrationNames.map((integration) => [
              integration,
              { ...inertIntegration(integration), ...options.integrations?.[integration] },
            ])),
            blobs: Object.fromEntries(blobNames.map((store) =>
              [store, options.blobs?.[store] ?? inertBlobStore()])),
            caches: Object.fromEntries(cacheNames.map((cache) => [cache, createMemoryQueryCacheAdapter()])),
            keyValues: Object.fromEntries(keyValueNames.map((store) => [store, keyValueAdapter])),
          },
          configuration: Object.fromEntries(options.runtime.assembly.configurationKeys
            .map((key) => [key, `test-${key}`])),
        },
        {
          authorize: (subject: RuntimePrincipal, capability: string) =>
            authorizer.authorize(subject, capability),
          emit: async (event: string, payload: unknown) => {
            // The application emits by declared name; a case names the node, so
            // the observation is reported in the plan's own vocabulary.
            enqueued.push(eventIdsByName.get(event) ?? event);
            await outbox?.enqueue(event, payload as Record<string, unknown>);
          },
          // Resource authorization asks the host to load the row it guards;
          // the same adapter the operation reads through answers.
          loadAuthorizationResource: async (entity: string, key: unknown) =>
            persistence.get<Record<string, unknown>>(entity, key),
          aggregate: (_operation: string, value: unknown) => value,
          audit: {
            atomicity: "transactional" as const,
            append: (record: RuntimeAuditRecord) => {
              audits.push(record);
            },
          },
        },
        {
          persistence: inertLifecycle,
          integrations: Object.fromEntries(integrationNames.map((integration) =>
            [integration, inertLifecycle])),
          platform: inertLifecycle,
        },
      );
      await host.lifecycle.start();
      lifecycle = host.lifecycle;

      entrypoints = options.runtime.createApplicationEntrypoints(
        host,
        Object.fromEntries([...names.jobs.values()].map((job) => [
          job,
          () => {
            jobAttempts.set(job, (jobAttempts.get(job) ?? 0) + 1);
          },
        ])),
        {
          rateLimiter: createKeyValueRuntimeRateLimiter(keyValues),
          idempotency: createKeyValueRuntimeIdempotencyCoordinator(keyValues),
        },
      );
    },

    async tearDown() {
      await lifecycle?.shutdown();
      await outbox?.close();
      database?.close();
      database = undefined;
      entrypoints = undefined;
      lifecycle = undefined;
      outbox = undefined;
      seeder = undefined;
    },

    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "seed":
          return requireSeeder().seed({
            fixtureId: step.fixtureId,
            count: step.count,
            seed: `${context.caseId}.${step.fixtureId}`,
            violateInvariantId: step.violateInvariantId,
            fieldValues: step.fieldValues,
          }, context.plan);

        case "authenticate": {
          const actor = context.plan.actors.find((candidate) => candidate.id === step.actorId);
          principal = actor && actor.kind !== "anonymous"
            ? {
              id: actor.id,
              roles: actor.roleIds.flatMap((roleId) => {
                const role = names.roles.get(roleId);
                return role ? [role] : [];
              }),
              // A visibility predicate binds whatever it reads off the
              // principal, and an absent member cannot be bound at all.
              ...Object.fromEntries(principalMembers.map((member) =>
                [member, generateValue({ kind: "string" }, `principal.${member}`)])),
            }
            : { id: null, roles: [] };
          return { allowed: true, detail: { actorId: step.actorId } };
        }

        case "invokeQuery": {
          const queryName = names.queries.get(step.queryId);
          const entrypoint = queryName ? requireEntrypoints().queries[queryName] : undefined;
          if (!entrypoint) throw new UnsupportedTestStepError(step, name);
          return observe(
            () => entrypoint({ input: context.inputs, principal }),
            (result) => ({ allowed: true, count: rowsOf(result), result: result as TestValue }),
          );
        }

        case "invokeMutation":
        case "dispatchAction": {
          const actionName = step.kind === "dispatchAction"
            ? names.actions.get(step.actionId)
            : names.actionOfMutation.get(step.mutationId);
          const entrypoint = actionName ? requireEntrypoints().actions[actionName] : undefined;
          if (!entrypoint) throw new UnsupportedTestStepError(step, name);
          const before = rowCount();
          const observation = await observe(
            () => entrypoint({
              input: step.kind === "dispatchAction" ? {} : context.inputs,
              principal,
              control: { idempotencyKey: `${context.caseId}.${step.kind}` },
            }),
            (result) => ({
              allowed: true,
              result: (result ?? null) as TestValue,
              ...(step.kind === "dispatchAction" ? { actions: [step.actionId] } : {}),
            }),
          );
          // A failure that leaves the row count untouched is a rollback: the
          // transaction undid whatever the operation had already written.
          const rolledBack = !observation.allowed && rowCount() === before;
          if (!rolledBack) return observation;
          const transactionIds = application.nodes
            .filter((node) => node.kind === "transaction")
            .map((node) => node.id);
          return {
            ...observation,
            rolledBack: transactionIds.length > 0 ? transactionIds : [step.kind === "invokeMutation" ? step.mutationId : step.actionId],
          };
        }

        case "runJob": {
          const jobName = names.jobs.get(step.jobId);
          const entrypoint = jobName ? requireEntrypoints().jobs[jobName] : undefined;
          if (!entrypoint || !jobName) throw new UnsupportedTestStepError(step, name);
          const observation = await observe(
            () => entrypoint({ input: context.inputs }),
            () => ({ allowed: true }),
          );
          return {
            ...observation,
            metrics: { attempts: jobAttempts.get(jobName) ?? 0 },
            handlersInvoked: [step.jobId],
          };
        }

        case "emitEvent": {
          const eventName = names.events.get(step.eventId);
          if (!eventName) throw new UnsupportedTestStepError(step, name);
          await outbox?.enqueue(eventName, context.inputs);
          return { allowed: true, events: [step.eventId] };
        }

        case "failOperation": {
          if (step.via?.kind !== "write") throw new UnsupportedTestStepError(step, name);
          failingEntity = names.entities.get(step.via.entityId);
          return { allowed: true, detail: { failing: step.via.entityId } };
        }

        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

export { tableFor };
