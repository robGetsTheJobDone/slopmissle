import { parseDurationExpression } from "@slopmissle/ir";

export type RuntimeConfigurationValue = string | number | boolean;

export interface RuntimeConfigurationDescriptor {
  id: string;
  name: string;
  environmentKey: string;
  valueKind: "string" | "boolean" | "integer" | "url" | "duration";
  secret: boolean;
  required: boolean;
  defaultValue?: RuntimeConfigurationValue;
}

export class RuntimeConfigurationError extends Error {
  constructor(readonly key: string, reason: string) {
    super(`Invalid runtime configuration ${key}: ${reason}`);
    this.name = "RuntimeConfigurationError";
  }
}

function parseEnvironmentValue(
  descriptor: RuntimeConfigurationDescriptor,
  raw: string,
): RuntimeConfigurationValue {
  switch (descriptor.valueKind) {
    case "string":
      if (raw.length === 0) throw new RuntimeConfigurationError(descriptor.environmentKey, "must not be empty");
      return raw;
    case "url":
      try {
        const parsed = new URL(raw);
        if (!parsed.protocol || !parsed.host) throw new Error("not absolute");
      } catch {
        throw new RuntimeConfigurationError(descriptor.environmentKey, "must be an absolute URL");
      }
      return raw;
    case "boolean":
      if (raw === "true") return true;
      if (raw === "false") return false;
      throw new RuntimeConfigurationError(descriptor.environmentKey, "must be true or false");
    case "integer": {
      if (!/^-?\d+$/.test(raw)) throw new RuntimeConfigurationError(descriptor.environmentKey, "must be an integer");
      const value = Number(raw);
      if (!Number.isSafeInteger(value)) throw new RuntimeConfigurationError(descriptor.environmentKey, "must be a safe integer");
      return value;
    }
    case "duration":
      try { return parseDurationExpression(raw); } catch {
        throw new RuntimeConfigurationError(descriptor.environmentKey, "must be a positive duration such as 15m");
      }
  }
}

export function resolveEnvironmentConfiguration(
  descriptors: readonly RuntimeConfigurationDescriptor[],
  environment: Readonly<Record<string, string | undefined>>,
): Record<string, RuntimeConfigurationValue> {
  const output: Record<string, RuntimeConfigurationValue> = {};
  const keys = new Set<string>();
  for (const descriptor of descriptors) {
    if (!descriptor.environmentKey || descriptor.environmentKey === "__proto__") {
      throw new RuntimeConfigurationError(descriptor.environmentKey, "must be a safe non-empty key");
    }
    if (keys.has(descriptor.environmentKey)) throw new RuntimeConfigurationError(descriptor.environmentKey, "is declared more than once");
    keys.add(descriptor.environmentKey);
    const raw = Object.prototype.hasOwnProperty.call(environment, descriptor.environmentKey)
      ? environment[descriptor.environmentKey]
      : undefined;
    if (raw === undefined) {
      if (descriptor.defaultValue !== undefined) {
        const defaultValue = descriptor.defaultValue;
        const valid = descriptor.valueKind === "boolean" ? typeof defaultValue === "boolean"
          : descriptor.valueKind === "integer" || descriptor.valueKind === "duration" ? typeof defaultValue === "number" && Number.isSafeInteger(defaultValue) && (descriptor.valueKind !== "duration" || defaultValue > 0)
            : typeof defaultValue === "string" && defaultValue.length > 0;
        if (!valid) throw new RuntimeConfigurationError(descriptor.environmentKey, `default does not match ${descriptor.valueKind}`);
        if (descriptor.valueKind === "url") parseEnvironmentValue(descriptor, defaultValue as string);
        output[descriptor.environmentKey] = defaultValue;
        continue;
      }
      if (descriptor.required) throw new RuntimeConfigurationError(descriptor.environmentKey, "is required");
      continue;
    }
    output[descriptor.environmentKey] = parseEnvironmentValue(descriptor, raw);
  }
  return output;
}

export function redactRuntimeConfiguration(
  descriptors: readonly RuntimeConfigurationDescriptor[],
  configuration: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const secrets = new Set(descriptors.filter((descriptor) => descriptor.secret).map((descriptor) => descriptor.environmentKey));
  return Object.fromEntries(Object.entries(configuration).map(([key, value]) => [
    key,
    secrets.has(key) && value !== undefined ? "[REDACTED]" : value,
  ]));
}
