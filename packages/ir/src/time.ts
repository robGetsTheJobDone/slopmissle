import type { TypeExpression } from "./layers/domain.js";

/**
 * Built-in functions over time. Timestamps are ISO-8601 instants and every
 * function works in UTC, so a query, a mutation and a screen agree on what
 * "today" is. Spans are whole units, truncated toward zero.
 */
export const builtinFunctions = {
  now: { parameters: [], result: "timestamp" },
  minutesBetween: { parameters: ["timestamp", "timestamp"], result: "integer" },
  daysBetween: { parameters: ["timestamp", "timestamp"], result: "integer" },
  startOfDay: { parameters: ["timestamp"], result: "timestamp" },
  addDays: { parameters: ["timestamp", "integer"], result: "timestamp" },
  addMinutes: { parameters: ["timestamp", "integer"], result: "timestamp" },
} as const satisfies Record<string, { parameters: readonly ("timestamp" | "integer")[]; result: "timestamp" | "integer" }>;

export type BuiltinFunctionName = keyof typeof builtinFunctions;

export const builtinFunctionNames = Object.keys(builtinFunctions) as BuiltinFunctionName[];

export function isBuiltinFunction(name: string): name is BuiltinFunctionName {
  return Object.prototype.hasOwnProperty.call(builtinFunctions, name);
}

/** The result type of a built-in call, or undefined for an unknown name or arity. */
export function builtinFunctionResultType(name: string, argumentCount: number): TypeExpression | undefined {
  if (!isBuiltinFunction(name)) return undefined;
  const signature = builtinFunctions[name];
  return signature.parameters.length === argumentCount
    ? { kind: "primitive", name: signature.result }
    : undefined;
}

const MINUTE = 60_000;
const DAY = 86_400_000;

function instant(value: unknown): number {
  const parsed = value instanceof Date ? value.getTime() : Date.parse(String(value));
  if (Number.isNaN(parsed)) throw new Error(`Not a timestamp: ${String(value)}`);
  return parsed;
}

/**
 * The reference implementation every host follows. Any null argument gives
 * null, as it does in SQL.
 */
export function evaluateBuiltinFunction(name: BuiltinFunctionName, values: readonly unknown[], clock: () => Date = () => new Date()): unknown {
  if (name === "now") return clock().toISOString();
  if (values.some((value) => value === null || value === undefined)) return null;
  switch (name) {
    case "minutesBetween": return Math.trunc((instant(values[1]) - instant(values[0])) / MINUTE);
    case "daysBetween": return Math.trunc((instant(values[1]) - instant(values[0])) / DAY);
    case "startOfDay": {
      const date = new Date(instant(values[0]));
      return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())).toISOString();
    }
    case "addDays": return new Date(instant(values[0]) + Number(values[1]) * DAY).toISOString();
    case "addMinutes": return new Date(instant(values[0]) + Number(values[1]) * MINUTE).toISOString();
  }
}
