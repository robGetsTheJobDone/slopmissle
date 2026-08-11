import { randomUUID } from "node:crypto";

export interface AuditDefinition {
  id: string;
  name: string;
  actor: "principal";
  subjectInput: string;
  retentionSeconds: number;
  redactInputs: readonly string[];
  captureInput: boolean;
  captureResult: boolean;
  unavailable: "allow" | "deny";
  mutations: readonly string[];
}

export interface RuntimeAuditInvocation {
  policy: string;
  action: string;
  actorId: string;
  subjectType: string;
  subjectId: string;
  input: Readonly<Record<string, unknown>>;
}

export interface RuntimeAuditRecord {
  schemaVersion: 1;
  id: string;
  policyId: string;
  policy: string;
  action: string;
  actor: { kind: "principal"; id: string };
  subject: { type: string; id: string };
  authorization: { decision: "allowed" | "denied" };
  outcome: "succeeded" | "failed" | "rejected";
  occurredAt: string;
  completedAt: string;
  retainUntil: string;
  correlationId?: string;
  input?: Readonly<Record<string, unknown>>;
  result?: unknown;
  failure?: { name: string; code?: string };
}

export interface RuntimeAuditSink {
  readonly atomicity: "transactional";
  append(record: Readonly<RuntimeAuditRecord>): void | Promise<void>;
}

export class RuntimeAuditSinkError extends Error {
  constructor(
    readonly record: Readonly<RuntimeAuditRecord>,
    readonly reason: unknown,
    readonly operationFailure?: unknown,
  ) {
    super(`Failed to append required audit record ${record.id}`);
    this.name = "RuntimeAuditSinkError";
  }
}

function auditValue(value: unknown, ancestors = new WeakSet<object>()): unknown {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    if (ancestors.has(value)) return "[Circular]";
    ancestors.add(value);
    const result = value.map((member) => auditValue(member, ancestors));
    ancestors.delete(value);
    return result;
  }
  if (typeof value === "object") {
    if (ancestors.has(value)) return "[Circular]";
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      const constructorDescriptor = Object.getOwnPropertyDescriptor(prototype, "constructor");
      const nameDescriptor = typeof constructorDescriptor?.value === "function"
        ? Object.getOwnPropertyDescriptor(constructorDescriptor.value, "name")
        : undefined;
      const label = typeof nameDescriptor?.value === "string" && nameDescriptor.value
        ? nameDescriptor.value
        : "object";
      return `[Unsupported ${label}]`;
    }
    ancestors.add(value);
    const result = Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(value))
      .filter(([, descriptor]) => descriptor.enumerable)
      .map(([key, descriptor]) => [key, "value" in descriptor ? auditValue(descriptor.value, ancestors) : "[Accessor]"]));
    ancestors.delete(value);
    return result;
  }
  return String(value);
}

function capturedInput(
  input: Readonly<Record<string, unknown>>,
  redact: readonly string[],
): Readonly<Record<string, unknown>> {
  const redacted = new Set(redact);
  return Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(input))
    .filter(([, descriptor]) => descriptor.enumerable)
    .map(([key, descriptor]) => [
      key,
      redacted.has(key)
        ? "[REDACTED]"
        : "value" in descriptor
          ? auditValue(descriptor.value)
          : "[Accessor]",
    ]));
}

function failure(error: unknown): { name: string; code?: string } {
  if (error instanceof Error) {
    const code = (error as Error & { code?: unknown }).code;
    return {
      name: error.name || "Error",
      ...(typeof code === "string" && code.length > 0 ? { code } : {}),
    };
  }
  return { name: "UnknownFailure" };
}

function deepFreeze<TValue>(value: TValue): TValue {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

export function createRuntimeAudit(options: {
  definitions: readonly AuditDefinition[];
  sink: RuntimeAuditSink;
  clock?: () => number;
  id?: () => string;
  context?: () => { correlationId?: string } | undefined;
}) {
  if (options.sink.atomicity !== "transactional") {
    throw new Error("Audit sink must be transactionally enlisted with persistence");
  }
  const definitionIds = new Set<string>();
  const definitionNames = new Set<string>();
  for (const definition of options.definitions) {
    if (!definition.id || !definition.name || definitionIds.has(definition.id) || definitionNames.has(definition.name)) {
      throw new Error(`Duplicate or empty audit policy ${definition.name}`);
    }
    if (!Number.isSafeInteger(definition.retentionSeconds) || definition.retentionSeconds <= 0) {
      throw new Error(`Audit policy ${definition.name} has invalid retention`);
    }
    definitionIds.add(definition.id);
    definitionNames.add(definition.name);
  }
  const clock = options.clock ?? Date.now;
  const nextId = options.id ?? randomUUID;
  const append = async (
    definition: AuditDefinition,
    record: RuntimeAuditRecord,
    operationFailure?: unknown,
  ): Promise<void> => {
    try {
      await options.sink.append(deepFreeze(record));
    } catch (error) {
      if (definition.unavailable === "deny") {
        throw new RuntimeAuditSinkError(record, error, operationFailure);
      }
    }
  };
  return {
    async execute<TResult>(
      invocation: RuntimeAuditInvocation,
      authorize: () => void | Promise<void>,
      mutate: () => TResult | Promise<TResult>,
    ): Promise<TResult> {
      const definition = options.definitions.find(
        (candidate) => candidate.name === invocation.policy,
      );
      if (!definition) throw new Error(`Unknown audit policy ${invocation.policy}`);
      if (!definition.mutations.includes(invocation.action)) {
        throw new Error(`Audit policy ${invocation.policy} does not record ${invocation.action}`);
      }
      if (!invocation.actorId || !invocation.subjectId) {
        throw new Error("Audit invocation requires actor and subject identity");
      }
      const startedAt = clock();
      const runtimeContext = options.context?.();
      const base = () => ({
        schemaVersion: 1 as const,
        id: nextId(),
        policyId: definition.id,
        policy: definition.name,
        action: invocation.action,
        actor: { kind: "principal" as const, id: invocation.actorId },
        subject: { type: invocation.subjectType, id: invocation.subjectId },
        occurredAt: new Date(startedAt).toISOString(),
        completedAt: new Date(clock()).toISOString(),
        retainUntil: new Date(startedAt + definition.retentionSeconds * 1_000).toISOString(),
        ...(runtimeContext?.correlationId
          ? { correlationId: runtimeContext.correlationId }
          : {}),
        ...(definition.captureInput
          ? { input: capturedInput(invocation.input, definition.redactInputs) }
          : {}),
      });
      try {
        await authorize();
      } catch (error) {
        const record: RuntimeAuditRecord = {
          ...base(),
          authorization: { decision: "denied" },
          outcome: "rejected",
          failure: failure(error),
        };
        await append(definition, record, error);
        throw error;
      }
      try {
        const result = await mutate();
        const record: RuntimeAuditRecord = {
          ...base(),
          authorization: { decision: "allowed" },
          outcome: "succeeded",
          ...(definition.captureResult && result !== undefined
            ? { result: auditValue(result) }
            : {}),
        };
        await append(definition, record);
        return result;
      } catch (error) {
        if (error instanceof RuntimeAuditSinkError) throw error;
        const record: RuntimeAuditRecord = {
          ...base(),
          authorization: { decision: "allowed" },
          outcome: "failed",
          failure: failure(error),
        };
        await append(definition, record, error);
        throw error;
      }
    },
  };
}

export function createMemoryRuntimeAuditSink(): RuntimeAuditSink & {
  records(): readonly Readonly<RuntimeAuditRecord>[];
} {
  const values: Readonly<RuntimeAuditRecord>[] = [];
  return {
    atomicity: "transactional",
    append(record) { values.push(record); },
    records: () => [...values],
  };
}
