import type { TestValueGenerator } from "@slopmissle/test-plan";

/**
 * Values a harness feeds into the application under test.
 *
 * Generation is deterministic in the seed, so a failing case reproduces from
 * its identifier alone and two runs of the same suite send the same input.
 */
export type TestValue =
  | string
  | number
  | boolean
  | null
  | TestValue[]
  | { [key: string]: TestValue };

export interface TestValueContext {
  /** Resolves a reference generator to the key of an already-seeded row. */
  readonly reference?: (entityId: string, fixtureId: string | undefined) => TestValue;
}

function hash(seed: string): number {
  let value = 0x811c9dc5;
  for (let index = 0; index < seed.length; index += 1) {
    value = Math.imul(value ^ seed.charCodeAt(index), 0x01000193) >>> 0;
  }
  return value >>> 0;
}

/** A small deterministic generator; test input needs repeatability, not entropy. */
export function createRandom(seed: string): () => number {
  let state = hash(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next = (next + Math.imul(next ^ (next >>> 7), 61 | next)) ^ next;
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

const alphabet = "abcdefghijklmnopqrstuvwxyz";

function word(random: () => number): string {
  const length = 4 + Math.floor(random() * 5);
  let value = "";
  for (let index = 0; index < length; index += 1) {
    value += alphabet.charAt(Math.floor(random() * alphabet.length));
  }
  return value;
}

function isoDate(random: () => number): string {
  const day = 1 + Math.floor(random() * 28);
  const month = 1 + Math.floor(random() * 12);
  const year = 2020 + Math.floor(random() * 6);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function generateValue(
  generator: TestValueGenerator,
  seed: string,
  context: TestValueContext = {},
): TestValue {
  const random = createRandom(seed);
  switch (generator.kind) {
    case "string":
      return word(random);
    case "integer":
      return Math.floor(random() * 1000);
    case "decimal":
      return Math.round(random() * 100000) / 100;
    case "boolean":
      return random() < 0.5;
    case "date":
      return isoDate(random);
    case "timestamp":
      return `${isoDate(random)}T12:00:00.000Z`;
    case "literal":
      return generator.value;
    case "reference":
      return context.reference
        ? context.reference(generator.entityId, generator.fixtureId)
        : `${generator.entityId}:${word(random)}`;
    case "optional":
      return generateValue(generator.value, `${seed}.value`, context);
    case "list":
      return [0, 1].map((index) => generateValue(generator.item, `${seed}.${index}`, context));
    case "object":
      return Object.fromEntries(generator.fields.map((field) =>
        [field.name, generateValue(field.generator, `${seed}.${field.name}`, context)]));
    case "union":
      return generateValue(
        generator.members[Math.floor(random() * generator.members.length)] as TestValueGenerator,
        `${seed}.member`,
        context,
      );
    case "json":
      return { value: word(random) };
  }
}

/** The value a case sends when it deliberately omits an optional input. */
export function omittedValue(generator: TestValueGenerator): TestValue {
  return generator.kind === "optional" ? null : generateValue(generator, "omitted");
}

/**
 * A value that stays inside the declared type but violates what a guard asks
 * for: the empty string, zero, false, an absent optional, an empty collection.
 *
 * A negative case must exercise the application's own assertion, not the
 * codec's type check, so this never returns a value of the wrong type.
 */
export function violatingValue(generator: TestValueGenerator): TestValue {
  switch (generator.kind) {
    case "string":
    case "reference":
      return "";
    // A date has no empty form, so the earliest representable one stands in:
    // it stays a valid date while failing any guard that expects a real one.
    case "date":
      return "1970-01-01";
    case "timestamp":
      return "1970-01-01T00:00:00.000Z";
    case "integer":
    case "decimal":
      return 0;
    case "boolean":
      return false;
    case "literal":
      return generator.value;
    case "optional":
      return null;
    case "list":
      return [];
    case "object":
      return Object.fromEntries(generator.fields.map((field) =>
        [field.name, violatingValue(field.generator)]));
    case "union":
      return violatingValue(generator.members[0] as TestValueGenerator);
    case "json":
      return {};
  }
}
