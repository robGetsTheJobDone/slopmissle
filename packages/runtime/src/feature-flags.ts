export type RuntimeFeatureFlagValue = string | number | boolean;
export type RuntimeFeatureFlagKind = "boolean" | "string" | "integer";

export interface RuntimeFeatureFlagDefinition {
  id: string;
  name: string;
  valueKind: RuntimeFeatureFlagKind;
  defaultValue: RuntimeFeatureFlagValue;
  environments: Readonly<Record<string, RuntimeFeatureFlagValue>>;
  rolloutPercentage: number;
  targeting: "global" | "principal" | "tenant";
  whenUnavailable: "useDefault" | "fail";
}

export interface RuntimeFeatureFlagContext {
  environment: string;
  principalId?: string;
  tenantId?: string;
}

export interface RuntimeFeatureFlagProvider {
  get(flag: string, environment: string): Promise<RuntimeFeatureFlagValue | undefined>;
}

export interface RuntimeMutableFeatureFlagProvider extends RuntimeFeatureFlagProvider {
  set(flag: string, environment: string, value: RuntimeFeatureFlagValue): Promise<void>;
  delete(flag: string, environment: string): Promise<void>;
}

export class RuntimeFeatureFlagError extends Error {
  constructor(message: string) { super(message); this.name = "RuntimeFeatureFlagError"; }
}

const valueMatches = (kind: RuntimeFeatureFlagKind, value: RuntimeFeatureFlagValue): boolean =>
  kind === "boolean" ? typeof value === "boolean"
    : kind === "integer" ? typeof value === "number" && Number.isSafeInteger(value)
      : typeof value === "string";

function stableBucket(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 100;
}

function targetSubject(definition: RuntimeFeatureFlagDefinition, context: RuntimeFeatureFlagContext): string {
  if (definition.targeting === "global") return "global";
  const value = definition.targeting === "principal" ? context.principalId : context.tenantId;
  if (!value) throw new RuntimeFeatureFlagError(`Feature ${definition.name} requires ${definition.targeting} targeting context`);
  return value;
}

export function createMemoryFeatureFlagProvider(
  initial: Readonly<Record<string, RuntimeFeatureFlagValue>> = {},
): RuntimeMutableFeatureFlagProvider {
  const values = new Map(Object.entries(initial));
  const key = (flag: string, environment: string) => `${environment}:${flag}`;
  return {
    async get(flag, environment) { return values.get(key(flag, environment)); },
    async set(flag, environment, value) { values.set(key(flag, environment), value); },
    async delete(flag, environment) { values.delete(key(flag, environment)); },
  };
}

export interface RuntimeFeatureFlagSnapshot {
  readonly values: Readonly<Record<string, RuntimeFeatureFlagValue>>;
  get<T extends RuntimeFeatureFlagValue>(name: string): T;
}

export async function createRuntimeFeatureFlagSnapshot(
  definitions: readonly RuntimeFeatureFlagDefinition[],
  provider: RuntimeFeatureFlagProvider,
  context: RuntimeFeatureFlagContext,
): Promise<RuntimeFeatureFlagSnapshot> {
  const values = Object.create(null) as Record<string, RuntimeFeatureFlagValue>;
  const names = new Set<string>();
  const ids = new Set<string>();
  for (const definition of definitions) {
    if (!definition.name || names.has(definition.name)) throw new RuntimeFeatureFlagError(`Duplicate or empty feature flag name: ${definition.name}`);
    if (!definition.id || ids.has(definition.id)) throw new RuntimeFeatureFlagError(`Duplicate or empty feature flag id: ${definition.id}`);
    if (!Number.isInteger(definition.rolloutPercentage) || definition.rolloutPercentage < 0 || definition.rolloutPercentage > 100) {
      throw new RuntimeFeatureFlagError(`Feature ${definition.name} has an invalid rollout percentage`);
    }
    names.add(definition.name);
    ids.add(definition.id);
    const environmentValue = Object.prototype.hasOwnProperty.call(definition.environments, context.environment)
      ? definition.environments[context.environment]
      : undefined;
    let selected: RuntimeFeatureFlagValue = environmentValue ?? definition.defaultValue;
    try {
      const override = await provider.get(definition.name, context.environment);
      if (override !== undefined) selected = override;
    } catch (error) {
      if (definition.whenUnavailable === "fail") throw new RuntimeFeatureFlagError(`Feature provider unavailable for ${definition.name}`);
    }
    if (!valueMatches(definition.valueKind, selected)) throw new RuntimeFeatureFlagError(`Feature ${definition.name} has an invalid ${definition.valueKind} value`);
    if (definition.valueKind === "boolean" && selected && definition.rolloutPercentage < 100) {
      const subject = targetSubject(definition, context);
      selected = stableBucket(`${definition.id}\u0000${subject}`) < definition.rolloutPercentage;
    }
    values[definition.name] = selected;
  }
  const captured = Object.freeze(Object.assign(Object.create(null), values)) as Readonly<Record<string, RuntimeFeatureFlagValue>>;
  return {
    values: captured,
    get<T extends RuntimeFeatureFlagValue>(name: string): T {
      if (!Object.prototype.hasOwnProperty.call(captured, name)) throw new RuntimeFeatureFlagError(`Unknown feature flag: ${name}`);
      return captured[name] as T;
    },
  };
}
