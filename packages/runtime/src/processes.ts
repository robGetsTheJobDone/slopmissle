import type { ApplicationIr, Expression, Node, TypeExpression } from "@slopmissle/ir";
import { createRuntimeWorkRunner, executeRuntimeClaimedWork, RuntimeWorkLeaseLostError, type RuntimeClaimedWork } from "./work-runner.js";

export type RuntimeProcessDefinition = Extract<Node, { kind: "process" }>;
export type RuntimeProcessStatus = "running" | "completed" | "compensating" | "compensated" | "failed";

export interface RuntimeProcessTimeout {
  id: string;
  state: string;
  dueAt: number;
  operation: string;
  operationId: string;
  goto: string;
}

export interface RuntimeProcessActivity {
  id: string;
  kind: "operation" | "compensation";
  operation: string;
  operationId: string;
  sourceActivityId?: string | undefined;
  event?: { id: string; payload: unknown } | undefined;
}

export interface RuntimeProcessCompletedOperation {
  activityId: string;
  operation: string;
  operationId: string;
  completedAt: number;
  compensatedAt?: number | undefined;
}

export interface RuntimeProcessHistoryEntry {
  sequence: number;
  at: number;
  kind:
    | "started"
    | "transitioned"
    | "timeoutFired"
    | "operationCompleted"
    | "compensationStarted"
    | "compensationCompleted"
    | "completed"
    | "failed";
  state: string;
  detail?: Readonly<Record<string, unknown>> | undefined;
}

export interface RuntimeProcessInstance {
  id: string;
  processId: string;
  processName: string;
  state: string;
  status: RuntimeProcessStatus;
  input: Readonly<Record<string, unknown>>;
  version: number;
  createdAt: number;
  updatedAt: number;
  runnableAt?: number | undefined;
  timeout?: RuntimeProcessTimeout | undefined;
  pendingActivity?: RuntimeProcessActivity | undefined;
  completedOperations: readonly RuntimeProcessCompletedOperation[];
  history: readonly RuntimeProcessHistoryEntry[];
  failure?: string | undefined;
}

export function validateRuntimeProcessInstance(value: unknown): RuntimeProcessInstance {
  const invalid = (detail: string): never => { throw new Error(`Stored process record is invalid: ${detail}`); };
  if (!value || typeof value !== "object" || Array.isArray(value) ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)) invalid("expected a plain object");
  const record = value as Partial<RuntimeProcessInstance>;
  for (const [name, member] of [["id", record.id], ["processId", record.processId], ["processName", record.processName], ["state", record.state]] as const) {
    if (typeof member !== "string" || !member) invalid(`${name} must be a non-empty string`);
  }
  if (!["running", "completed", "compensating", "compensated", "failed"].includes(record.status ?? "")) invalid("status is unknown");
  if (!Number.isSafeInteger(record.version) || record.version! < 0) invalid("version must be a nonnegative integer");
  if (!Number.isFinite(record.createdAt) || !Number.isFinite(record.updatedAt)) invalid("timestamps must be finite");
  if (record.runnableAt !== undefined && !Number.isFinite(record.runnableAt)) invalid("runnableAt must be finite");
  if (!record.input || typeof record.input !== "object" || Array.isArray(record.input) ||
    (Object.getPrototypeOf(record.input) !== Object.prototype && Object.getPrototypeOf(record.input) !== null)) invalid("input must be a plain object");
  if (!Array.isArray(record.completedOperations) || !Array.isArray(record.history)) invalid("history arrays are required");
  const completedOperations = record.completedOperations as readonly RuntimeProcessCompletedOperation[];
  const processHistory = record.history as readonly RuntimeProcessHistoryEntry[];
  for (const operation of completedOperations) {
    if (!operation || typeof operation !== "object" || !operation.activityId || !operation.operation || !operation.operationId || !Number.isFinite(operation.completedAt)) {
      invalid("completed operation is malformed");
    }
  }
  for (const entry of processHistory) {
    if (!entry || typeof entry !== "object" || !Number.isSafeInteger(entry.sequence) || entry.sequence <= 0 ||
      !Number.isFinite(entry.at) || typeof entry.state !== "string" || !entry.state) invalid("history entry is malformed");
  }
  if (record.timeout !== undefined && (!record.timeout || typeof record.timeout !== "object" ||
    !record.timeout.id || !record.timeout.state || !record.timeout.operation || !record.timeout.operationId || !record.timeout.goto || !Number.isFinite(record.timeout.dueAt))) {
    invalid("timeout is malformed");
  }
  if (record.pendingActivity !== undefined && (!record.pendingActivity || typeof record.pendingActivity !== "object" ||
    !record.pendingActivity.id || !record.pendingActivity.operation || !record.pendingActivity.operationId ||
    (record.pendingActivity.kind !== "operation" && record.pendingActivity.kind !== "compensation"))) invalid("pending activity is malformed");
  return record as RuntimeProcessInstance;
}

export interface RuntimeProcessStore {
  insert(instance: RuntimeProcessInstance): Promise<boolean>;
  load(id: string): Promise<RuntimeProcessInstance | undefined>;
  compareAndSet(id: string, expectedVersion: number, instance: RuntimeProcessInstance): Promise<boolean>;
  listRecoverable(limit: number): Promise<readonly RuntimeProcessInstance[]>;
  listDueTimeouts(through: number, limit: number): Promise<readonly RuntimeProcessInstance[]>;
  listRunnable(through: number, limit: number): Promise<readonly RuntimeProcessInstance[]>;
}

export interface RuntimeLeasedProcessStore extends RuntimeProcessStore {
  claimRecoverable(through: number, leaseMs: number, limit: number): Promise<readonly RuntimeProcessInstance[]>;
  claimDueTimeouts(through: number, leaseMs: number, limit: number): Promise<readonly RuntimeProcessInstance[]>;
  claimRunnable(through: number, leaseMs: number, limit: number): Promise<readonly RuntimeProcessInstance[]>;
  renewLease(id: string, leaseUntil: number): Promise<boolean>;
  releaseLease(id: string): Promise<void>;
}

export interface RuntimeProcessOperationInvocation {
  processId: string;
  processName: string;
  instanceId: string;
  activityId: string;
  idempotencyKey: string;
  operationId: string;
  operation: string;
  kind: "operation" | "compensation";
  input: Readonly<Record<string, unknown>>;
  event?: { id: string; payload: unknown };
}

export interface RuntimeProcessOperationDispatcher {
  dispatch(invocation: RuntimeProcessOperationInvocation): void | Promise<void>;
}

export interface RuntimeProcessEngineOptions {
  now?: () => number;
  maximumConflicts?: number;
  leaseMs?: number;
}

export interface RuntimeProcessEngine {
  start(process: string, instanceId: string, input: Readonly<Record<string, unknown>>): Promise<RuntimeProcessInstance>;
  signal(instanceId: string, event: string, payload: unknown): Promise<RuntimeProcessInstance>;
  fail(instanceId: string, failure: string | Error): Promise<RuntimeProcessInstance>;
  recover(limit?: number): Promise<readonly RuntimeProcessInstance[]>;
  runDueTimeouts(through?: number, limit?: number): Promise<readonly RuntimeProcessInstance[]>;
  claimRunnable(through: number, limit: number): Promise<readonly RuntimeClaimedWork[]>;
  get(instanceId: string): Promise<RuntimeProcessInstance | undefined>;
}

export interface RuntimeProcessWorkerOptions {
  name?: string;
  pollIntervalMs?: number;
  batchSize?: number;
  now?: () => number;
  onError?: (error: Error) => void;
}

export interface RuntimeProcessWorker {
  readonly name: string;
  start(): Promise<void>;
  health(): { status: "healthy" | "degraded"; message?: string };
  drain(): Promise<void>;
  stop(): Promise<void>;
}

export function createRuntimeProcessWorker(
  engine: RuntimeProcessEngine,
  options: RuntimeProcessWorkerOptions = {},
): RuntimeProcessWorker {
  const now = options.now ?? Date.now;
  return createRuntimeWorkRunner({
    name: options.name ?? "durable-process-worker",
    source: { claim: ({ limit, now: through }) => engine.claimRunnable(through, limit) },
    ...(options.pollIntervalMs === undefined ? {} : { pollIntervalMs: options.pollIntervalMs }),
    ...(options.batchSize === undefined ? {} : { batchSize: options.batchSize, maxConcurrency: options.batchSize }),
    now,
    ...(options.onError ? { onError: options.onError } : {}),
  });
}

function leasedStore(store: RuntimeProcessStore): RuntimeLeasedProcessStore | undefined {
  const candidate = store as Partial<RuntimeLeasedProcessStore>;
  return candidate.claimRecoverable && candidate.claimDueTimeouts && candidate.claimRunnable && candidate.renewLease && candidate.releaseLease
    ? store as RuntimeLeasedProcessStore
    : undefined;
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

export function createMemoryRuntimeProcessStore(): RuntimeProcessStore {
  const records = new Map<string, RuntimeProcessInstance>();
  return {
    async insert(instance) {
      if (records.has(instance.id)) return false;
      records.set(instance.id, copy(instance));
      return true;
    },
    async load(id) {
      const record = records.get(id);
      return record ? copy(record) : undefined;
    },
    async compareAndSet(id, expectedVersion, instance) {
      const current = records.get(id);
      if (!current || current.version !== expectedVersion) return false;
      records.set(id, copy(instance));
      return true;
    },
    async listRecoverable(limit) {
      return [...records.values()]
        .filter((record) => record.status === "running" || record.status === "compensating")
        .sort((left, right) => left.updatedAt - right.updatedAt || left.id.localeCompare(right.id))
        .slice(0, limit)
        .map(copy);
    },
    async listDueTimeouts(through, limit) {
      return [...records.values()]
        .filter((record) => record.status === "running" && record.timeout !== undefined && record.timeout.dueAt <= through)
        .sort((left, right) => left.timeout!.dueAt - right.timeout!.dueAt || left.id.localeCompare(right.id))
        .slice(0, limit)
        .map(copy);
    },
    async listRunnable(through, limit) {
      return [...records.values()]
        .filter((record) => record.runnableAt !== undefined && record.runnableAt <= through)
        .sort((left, right) => left.runnableAt! - right.runnableAt! || left.id.localeCompare(right.id))
        .slice(0, limit)
        .map(copy);
    },
  };
}

function durationMilliseconds(duration: { value: number; unit: string }): number {
  const factors: Readonly<Record<string, number>> = {
    milliseconds: 1,
    seconds: 1_000,
    minutes: 60_000,
    hours: 3_600_000,
    days: 86_400_000,
    years: 31_536_000_000,
  };
  const factor = factors[duration.unit];
  if (!factor) throw new Error(`Unsupported process duration unit: ${duration.unit}`);
  return duration.value * factor;
}

function pathValue(root: unknown, segments: readonly string[]): unknown {
  let value = root;
  for (const segment of segments) {
    if (typeof value !== "object" || value === null) return undefined;
    value = (value as Readonly<Record<string, unknown>>)[segment];
  }
  return value;
}

function evaluateProcessExpression(expression: Expression, roots: Readonly<Record<string, unknown>>): unknown {
  switch (expression.kind) {
    case "literal": return expression.value;
    case "path": return pathValue(roots[expression.root], expression.segments);
    case "binary": {
      const left = evaluateProcessExpression(expression.left, roots);
      if (expression.operator === "and") return Boolean(left) && Boolean(evaluateProcessExpression(expression.right, roots));
      if (expression.operator === "or") return Boolean(left) || Boolean(evaluateProcessExpression(expression.right, roots));
      const right = evaluateProcessExpression(expression.right, roots);
      switch (expression.operator) {
        case "==": return left === right;
        case "!=": return left !== right;
        case "<": return Number(left) < Number(right);
        case "<=": return Number(left) <= Number(right);
        case ">": return Number(left) > Number(right);
        case ">=": return Number(left) >= Number(right);
        case "contains": return Array.isArray(left) ? left.includes(right) : String(left).includes(String(right));
        case "has": return typeof left === "object" && left !== null && typeof right === "string" && Object.hasOwn(left, right);
        case "append": return Array.isArray(left) ? [...left, ...(Array.isArray(right) ? right : [right])] : String(left) + String(right);
        case "+": return Number(left) + Number(right);
        case "-": return Number(left) - Number(right);
        case "*": return Number(left) * Number(right);
        case "/": return Number(left) / Number(right);
      }
    }
    case "unary": {
      const value = evaluateProcessExpression(expression.operand, roots);
      return expression.operator === "not" ? !Boolean(value) : -Number(value);
    }
    case "conditional": return evaluateProcessExpression(
      Boolean(evaluateProcessExpression(expression.condition, roots)) ? expression.whenTrue : expression.whenFalse,
      roots,
    );
    case "object": return Object.fromEntries(expression.fields.map((field) => [field.name, evaluateProcessExpression(field.value, roots)]));
    case "list": return expression.items.map((item) => evaluateProcessExpression(item, roots));
    case "aggregate": {
      const raw = evaluateProcessExpression(expression.operand, roots);
      const values = (Array.isArray(raw) ? raw : [raw]).map(Number);
      if (expression.function === "count") return values.length;
      if (values.length === 0) return 0;
      if (expression.function === "sum") return values.reduce((total, value) => total + value, 0);
      if (expression.function === "average") return values.reduce((total, value) => total + value, 0) / values.length;
      return expression.function === "minimum" ? Math.min(...values) : Math.max(...values);
    }
    case "call": throw new Error("Function calls are not supported in process guards");
  }
}

function processInputMatches(
  expression: TypeExpression,
  value: unknown,
  application: ApplicationIr,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  switch (expression.kind) {
    case "primitive":
      if (expression.name === "string" || expression.name === "date" || expression.name === "timestamp") return typeof value === "string";
      if (expression.name === "boolean") return typeof value === "boolean";
      return typeof value === "number" && Number.isFinite(value) && (expression.name !== "integer" || Number.isInteger(value));
    case "literal": return value === expression.value;
    case "optional": return value === undefined || value === null || processInputMatches(expression.value, value, application, seen);
    case "list": return Array.isArray(value) && value.every((item) => processInputMatches(expression.item, item, application, seen));
    case "reference": return typeof value === "string";
    case "object": return typeof value === "object" && value !== null && expression.fields.every((field) =>
      Object.hasOwn(value, field.name) && processInputMatches(field.valueType, (value as Readonly<Record<string, unknown>>)[field.name], application, seen),
    ) && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null) &&
      Object.keys(value).every((key) => expression.fields.some((field) => field.name === key));
    case "union": return expression.members.some((member) => processInputMatches(member, value, application, seen));
    case "named": {
      if (seen.has(expression.typeId)) return false;
      const declaration = application.nodes.find((node) => node.kind === "type" && node.id === expression.typeId);
      if (!declaration || declaration.kind !== "type") return false;
      const nextSeen = new Set(seen); nextSeen.add(expression.typeId);
      return processInputMatches(declaration.value, value, application, nextSeen);
    }
  }
}

function history(
  instance: RuntimeProcessInstance,
  at: number,
  kind: RuntimeProcessHistoryEntry["kind"],
  detail?: Readonly<Record<string, unknown>>,
): RuntimeProcessHistoryEntry {
  return {
    sequence: instance.history.length + 1,
    at,
    kind,
    state: instance.state,
    ...(detail ? { detail } : {}),
  };
}

export function createRuntimeProcessEngine(
  application: ApplicationIr,
  store: RuntimeProcessStore,
  dispatcher: RuntimeProcessOperationDispatcher,
  options: RuntimeProcessEngineOptions = {},
): RuntimeProcessEngine {
  const definitions = application.nodes.filter((node): node is RuntimeProcessDefinition => node.kind === "process");
  const byId = new Map(definitions.map((definition) => [definition.id, definition]));
  const byName = new Map(definitions.map((definition) => [definition.name, definition]));
  const now = options.now ?? Date.now;
  const maximumConflicts = options.maximumConflicts ?? 25;
  const leaseMs = options.leaseMs ?? 30_000;
  if (!Number.isSafeInteger(leaseMs) || leaseMs < 300) throw new Error("Process leaseMs must be an integer of at least 300");
  if (!Number.isSafeInteger(maximumConflicts) || maximumConflicts <= 0) throw new Error("Process maximumConflicts must be a positive integer");
  const leases = leasedStore(store);

  for (const definition of definitions) {
    const timeoutStates = new Set<string>();
    for (const timeout of definition.timeouts) {
      if (timeoutStates.has(timeout.state)) throw new Error(`Process ${definition.name} has multiple timeouts for state ${timeout.state}`);
      timeoutStates.add(timeout.state);
    }
  }
  if (byId.size !== definitions.length || byName.size !== definitions.length) {
    throw new Error("Process definitions must have unique ids and names");
  }

  const definitionFor = (instance: RuntimeProcessInstance): RuntimeProcessDefinition => {
    const definition = byId.get(instance.processId);
    if (!definition) throw new Error(`Unknown process definition: ${instance.processId}`);
    return definition;
  };
  const timeoutFor = (definition: RuntimeProcessDefinition, state: string, enteredAt: number, instanceId: string): RuntimeProcessTimeout | undefined => {
    const timeout = definition.timeouts.find((candidate) => candidate.state === state);
    return timeout ? {
      id: `${instanceId}:timeout:${state}:${enteredAt}`,
      state,
      dueAt: enteredAt + durationMilliseconds(timeout.after),
      operation: timeout.operation,
      operationId: timeout.operationId,
      goto: timeout.goto,
    } : undefined;
  };
  const terminal = (definition: RuntimeProcessDefinition, state: string): boolean =>
    !definition.transitions.some((transition) => transition.from === state) &&
    !definition.timeouts.some((timeout) => timeout.state === state);

  const projectRunnable = (instance: RuntimeProcessInstance): RuntimeProcessInstance => {
    const definition = definitionFor(instance);
    const immediate = instance.pendingActivity !== undefined || instance.status === "compensating" || (
      instance.status === "running" && definition.transitions.some((transition) => transition.from === instance.state && !transition.eventId)
    );
    const runnableAt = immediate
      ? instance.updatedAt
      : instance.status === "running"
        ? instance.timeout?.dueAt
        : undefined;
    const { runnableAt: _previous, ...withoutProjection } = instance;
    return runnableAt === undefined ? withoutProjection : { ...withoutProjection, runnableAt };
  };

  const commit = async (
    current: RuntimeProcessInstance,
    change: Omit<RuntimeProcessInstance, "version">,
  ): Promise<RuntimeProcessInstance | undefined> => {
    const next = projectRunnable({ ...change, version: current.version + 1 });
    return await store.compareAndSet(current.id, current.version, next) ? next : undefined;
  };

  const loadRequired = async (id: string): Promise<RuntimeProcessInstance> => {
    const instance = await store.load(id);
    if (!instance) throw new Error(`Unknown process instance: ${id}`);
    return instance;
  };
  const withLeaseRelease = async <T>(id: string, operation: () => Promise<T>): Promise<T> => {
    let primaryFailure: unknown;
    let failed = false;
    try {
      return await operation();
    } catch (error) {
      failed = true;
      primaryFailure = error;
      throw error;
    } finally {
      try { await leases?.releaseLease(id); }
      catch (releaseFailure) { if (!failed) throw releaseFailure; }
    }
  };
  const releaseClaimed = async (ids: readonly string[], failed: boolean, primaryFailure?: unknown): Promise<void> => {
    const results = await Promise.allSettled(ids.map((id) => leases!.releaseLease(id)));
    if (failed) throw primaryFailure;
    const rejected = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
    if (rejected) throw rejected.reason;
  };

  const setCompensating = async (id: string, failure: string): Promise<RuntimeProcessInstance> => {
    for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
      const current = await loadRequired(id);
      if (current.status === "compensating" || current.status === "compensated" || current.status === "failed") return current;
      if (current.pendingActivity) throw new Error(`Process ${id} has a pending activity and cannot begin compensation`);
      const at = now();
      const compensatable = current.completedOperations.some((completed) =>
        completed.compensatedAt === undefined && definitionFor(current).compensations.some((item) => item.operationId === completed.operationId),
      );
      const status: RuntimeProcessStatus = compensatable ? "compensating" : "failed";
      const event = history(current, at, status === "compensating" ? "compensationStarted" : "failed", { failure });
      const next = await commit(current, { ...current, status, updatedAt: at, failure, timeout: undefined, history: [...current.history, event] });
      if (next) return next;
    }
    throw new Error(`Process ${id} exceeded optimistic conflict retries`);
  };

  let drive: (id: string, heartbeatLease?: boolean) => Promise<RuntimeProcessInstance>;

  const executePending = async (instance: RuntimeProcessInstance, heartbeatLease = true, signal?: AbortSignal): Promise<RuntimeProcessInstance> => {
    const pending = instance.pendingActivity;
    if (!pending) return instance;
    if (leases && heartbeatLease) {
      let result: RuntimeProcessInstance | undefined;
      await executeRuntimeClaimedWork({
        id: instance.id,
        lease: { durationMs: leaseMs, renew: (until) => leases.renewLease(instance.id, until) },
        async execute(leaseSignal) { result = await executePending(instance, false, leaseSignal); },
      }, { now });
      return result!;
    }
    if (leases && !(await leases.renewLease(instance.id, now() + leaseMs))) {
      throw new RuntimeWorkLeaseLostError(instance.id);
    }
    await dispatcher.dispatch({
        processId: instance.processId,
        processName: instance.processName,
        instanceId: instance.id,
        activityId: pending.id,
        idempotencyKey: pending.id,
        operationId: pending.operationId,
        operation: pending.operation,
        kind: pending.kind,
        input: instance.input,
        ...(pending.event ? { event: pending.event } : {}),
    });
    if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : new Error("Process lease was lost during activity");
    for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
      const current = await loadRequired(instance.id);
      if (current.pendingActivity?.id !== pending.id) return current;
      const at = now();
      if (pending.kind === "compensation") {
        const completedOperations = current.completedOperations.map((completed) =>
          completed.activityId === pending.sourceActivityId ? { ...completed, compensatedAt: at } : completed,
        );
        const event = history(current, at, "compensationCompleted", { operation: pending.operation, activityId: pending.id });
        const next = await commit(current, { ...current, pendingActivity: undefined, completedOperations, updatedAt: at, history: [...current.history, event] });
        if (next) return drive(next.id, heartbeatLease);
      } else {
        const completedOperations = [...current.completedOperations, {
          activityId: pending.id,
          operation: pending.operation,
          operationId: pending.operationId,
          completedAt: at,
        }];
        const definition = definitionFor(current);
        const isTerminal = terminal(definition, current.state);
        const event = history(current, at, "operationCompleted", { operation: pending.operation, activityId: pending.id });
        const completion = isTerminal ? history({ ...current, history: [...current.history, event] }, at, "completed") : undefined;
        const next = await commit(current, {
          ...current,
          pendingActivity: undefined,
          completedOperations,
          status: isTerminal ? "completed" : "running",
          updatedAt: at,
          ...(isTerminal ? { timeout: undefined } : { timeout: timeoutFor(definition, current.state, at, current.id) }),
          history: [...current.history, event, ...(completion ? [completion] : [])],
        });
        if (next) return drive(next.id, heartbeatLease);
      }
    }
    throw new Error(`Process ${instance.id} exceeded optimistic conflict retries`);
  };

  const driveCompensation = async (instance: RuntimeProcessInstance, heartbeatLease = true): Promise<RuntimeProcessInstance> => {
    if (instance.pendingActivity) return executePending(instance, heartbeatLease);
    const definition = definitionFor(instance);
    const completed = [...instance.completedOperations].reverse().find((candidate) =>
      candidate.compensatedAt === undefined && definition.compensations.some((item) => item.operationId === candidate.operationId),
    );
    if (!completed) {
      for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
        const current = await loadRequired(instance.id);
        if (current.status !== "compensating") return current;
        const at = now();
        const event = history(current, at, "completed", { compensated: true });
        const next = await commit(current, { ...current, status: "compensated", updatedAt: at, history: [...current.history, event] });
        if (next) return next;
      }
      throw new Error(`Process ${instance.id} exceeded optimistic conflict retries`);
    }
    const compensation = definition.compensations.find((item) => item.operationId === completed.operationId)!;
    for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
      const current = await loadRequired(instance.id);
      if (current.pendingActivity) return executePending(current, heartbeatLease);
      const activity: RuntimeProcessActivity = {
        id: `${current.id}:compensate:${completed.activityId}`,
        kind: "compensation",
        operation: compensation.compensateWith,
        operationId: compensation.compensatorId,
        sourceActivityId: completed.activityId,
      };
      const at = now();
      const next = await commit(current, { ...current, pendingActivity: activity, updatedAt: at });
      if (next) return executePending(next, heartbeatLease);
    }
    throw new Error(`Process ${instance.id} exceeded optimistic conflict retries`);
  };

  const applyTransition = async (
    instanceId: string,
    transition: RuntimeProcessDefinition["transitions"][number],
    event?: { id: string; payload: unknown },
    heartbeatLease = true,
  ): Promise<RuntimeProcessInstance> => {
    for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
      const current = await loadRequired(instanceId);
      if (current.status !== "running" || current.pendingActivity || current.state !== transition.from) return current;
      const at = now();
      const activity = transition.operation && transition.operationId ? {
        id: `${current.id}:operation:${current.history.length + 1}:${transition.operationId}`,
        kind: "operation" as const,
        operation: transition.operation,
        operationId: transition.operationId,
        ...(event ? { event } : {}),
      } : undefined;
      const nextTimeout = activity ? undefined : timeoutFor(definitionFor(current), transition.to, at, current.id);
      const isTerminal = !activity && terminal(definitionFor(current), transition.to);
      const transitionEvent = history(current, at, "transitioned", { from: transition.from, to: transition.to, ...(event ? { event: event.id } : {}) });
      const moved = { ...current, state: transition.to };
      const completion = isTerminal ? history({ ...moved, history: [...current.history, transitionEvent] }, at, "completed") : undefined;
      const next = await commit(current, {
        ...current,
        state: transition.to,
        status: isTerminal ? "completed" : "running",
        updatedAt: at,
        timeout: nextTimeout,
        ...(activity ? { pendingActivity: activity } : { pendingActivity: undefined }),
        history: [...current.history, transitionEvent, ...(completion ? [completion] : [])],
      });
      if (next) return activity ? executePending(next, heartbeatLease) : drive(next.id, heartbeatLease);
    }
    throw new Error(`Process ${instanceId} exceeded optimistic conflict retries`);
  };

  drive = async (id: string, heartbeatLease = true): Promise<RuntimeProcessInstance> => {
    const instance = await loadRequired(id);
    if (instance.pendingActivity) return executePending(instance, heartbeatLease);
    if (instance.status === "compensating") return driveCompensation(instance, heartbeatLease);
    if (instance.status !== "running") return instance;
    const automatic = definitionFor(instance).transitions.find((transition) => transition.from === instance.state && !transition.eventId);
    return automatic ? applyTransition(id, automatic, undefined, heartbeatLease) : instance;
  };

  const fireTimeout = async (instanceId: string, timeoutId: string, through: number, heartbeatLease = true): Promise<RuntimeProcessInstance> => {
    for (let conflict = 0; conflict < maximumConflicts; conflict += 1) {
      const current = await loadRequired(instanceId);
      const timeout = current.timeout;
      if (!timeout || timeout.id !== timeoutId || timeout.dueAt > through || current.status !== "running") return current;
      const at = now();
      const activity: RuntimeProcessActivity = {
        id: `${current.id}:timeout-operation:${timeout.id}:${timeout.operationId}`,
        kind: "operation",
        operation: timeout.operation,
        operationId: timeout.operationId,
      };
      const event = history(current, at, "timeoutFired", { state: timeout.state, goto: timeout.goto, timeoutId: timeout.id });
      const next = await commit(current, { ...current, state: timeout.goto, timeout: undefined, pendingActivity: activity, updatedAt: at, history: [...current.history, event] });
      if (next) return executePending(next, heartbeatLease);
    }
    throw new Error(`Process ${instanceId} exceeded optimistic conflict retries`);
  };

  const claimRunnableCandidates = (through: number, limit: number): Promise<readonly RuntimeProcessInstance[]> => leases
    ? leases.claimRunnable(through, leaseMs, limit)
    : store.listRunnable(through, limit);
  const executeRunnable = async (candidate: RuntimeProcessInstance, through: number): Promise<RuntimeProcessInstance> => {
    const current = await loadRequired(candidate.id);
    if (current.timeout && current.timeout.dueAt <= through && current.status === "running") {
      return fireTimeout(current.id, current.timeout.id, through, false);
    }
    return drive(current.id, false);
  };

  return {
    async start(process, instanceId, input) {
      const definition = byId.get(process) ?? byName.get(process);
      if (!definition) throw new Error(`Unknown process: ${process}`);
      if (!instanceId) throw new Error("Process instance id is required");
      if (!input || typeof input !== "object" || Array.isArray(input) ||
        (Object.getPrototypeOf(input) !== Object.prototype && Object.getPrototypeOf(input) !== null)) {
        throw new Error(`Process ${definition.name} input must be a plain object`);
      }
      const parameterNames = new Set(definition.parameters.map((parameter) => parameter.name));
      for (const parameter of definition.parameters) {
        if (!Object.hasOwn(input, parameter.name) && parameter.valueType.kind !== "optional") throw new Error(`Process ${definition.name} is missing input ${parameter.name}`);
        if (!processInputMatches(parameter.valueType, input[parameter.name], application)) throw new Error(`Process ${definition.name} input ${parameter.name} has the wrong type`);
      }
      for (const key of Object.keys(input)) if (!parameterNames.has(key)) throw new Error(`Process ${definition.name} received unknown input ${key}`);
      const at = now();
      const base: RuntimeProcessInstance = {
        id: instanceId,
        processId: definition.id,
        processName: definition.name,
        state: definition.start,
        status: "running",
        input: copy(input),
        version: 0,
        createdAt: at,
        updatedAt: at,
        completedOperations: [],
        history: [],
      };
      const started = projectRunnable({
        ...base,
        timeout: timeoutFor(definition, definition.start, at, instanceId),
        history: [history(base, at, "started")],
      });
      if (!await store.insert(started)) throw new Error(`Process instance already exists: ${instanceId}`);
      return withLeaseRelease(instanceId, () => drive(instanceId));
    },
    async signal(instanceId, event, payload) {
      const instance = await loadRequired(instanceId);
      if (instance.status !== "running" || instance.pendingActivity) return instance;
      const definition = definitionFor(instance);
      const transition = definition.transitions.find((candidate) => {
        if (candidate.from !== instance.state || !candidate.eventId) return false;
        const eventNode = application.nodes.find((node) => node.kind === "event" && node.id === candidate.eventId);
        if (candidate.eventId !== event && eventNode?.name !== event) return false;
        return !candidate.condition || Boolean(evaluateProcessExpression(candidate.condition, { ...instance.input, input: instance.input, event: payload }));
      });
      if (!transition) throw new Error(`Process ${instance.processName} cannot handle ${event} in state ${instance.state}`);
      return withLeaseRelease(instanceId, () => applyTransition(instanceId, transition, { id: event, payload }));
    },
    async fail(instanceId, failure) {
      const message = failure instanceof Error ? failure.message : failure;
      return withLeaseRelease(instanceId, async () => {
        const instance = await setCompensating(instanceId, message);
        return await drive(instance.id);
      });
    },
    async recover(limit = 100) {
      if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("Process recovery limit must be a positive integer");
      const recovered: RuntimeProcessInstance[] = [];
      const candidates = leases
        ? await leases.claimRecoverable(now(), leaseMs, limit)
        : await store.listRecoverable(limit);
      let failure: unknown;
      let failed = false;
      try {
        for (const candidate of candidates) recovered.push(await drive(candidate.id));
      } catch (error) {
        failed = true;
        failure = error;
      }
      if (leases) await releaseClaimed(candidates.map((candidate) => candidate.id), failed, failure);
      if (failed) throw failure;
      return recovered;
    },
    async runDueTimeouts(through = now(), limit = 100) {
      if (!Number.isFinite(through)) throw new Error("Process timeout boundary must be finite");
      if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("Process timeout limit must be a positive integer");
      const fired: RuntimeProcessInstance[] = [];
      const candidates = leases
        ? await leases.claimDueTimeouts(through, leaseMs, limit)
        : await store.listDueTimeouts(through, limit);
      let failure: unknown;
      let failed = false;
      try {
        for (const candidate of candidates) {
          if (candidate.timeout) fired.push(await fireTimeout(candidate.id, candidate.timeout.id, through));
        }
      } catch (error) {
        failed = true;
        failure = error;
      }
      if (leases) await releaseClaimed(candidates.map((candidate) => candidate.id), failed, failure);
      if (failed) throw failure;
      return fired;
    },
    async claimRunnable(through, limit) {
      if (!Number.isFinite(through)) throw new Error("Process runnable boundary must be finite");
      if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("Process runnable limit must be a positive integer");
      const candidates = await claimRunnableCandidates(through, limit);
      return candidates.map((candidate): RuntimeClaimedWork => ({
        id: candidate.id,
        ...(leases ? {
          lease: {
            durationMs: leaseMs,
            renew: (leaseUntil: number) => leases.renewLease(candidate.id, leaseUntil),
          },
        } : {}),
        execute: async (signal: AbortSignal) => {
          return withLeaseRelease(candidate.id, async () => {
            if (!signal.aborted) await executeRunnable(candidate, through);
          });
        },
      }));
    },
    get: (instanceId) => store.load(instanceId),
  };
}
