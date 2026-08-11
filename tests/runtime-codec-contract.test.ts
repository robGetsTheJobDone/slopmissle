import { describe, expect, it } from "vitest";
import {
  RuntimeCodecError,
  assertRuntimeJsonValue,
  parseRuntimeCodecDocument,
  runtimeCodecDocumentSchema,
  runtimeJsonSchemaSchema,
  serializeRuntimeCodecDocument,
  validateRuntimeJsonValue,
  type RuntimeCodecDocument,
  type RuntimeJsonSchema,
} from "@slopmissle/runtime";

const document = (overrides: Partial<RuntimeCodecDocument> = {}): RuntimeCodecDocument => ({
  schemaVersion: 1,
  target: "contract",
  definitions: { Name: { type: "string" } },
  entrypoints: [{ kind: "query", name: "Read", authenticated: false, input: { type: "unknown" } }],
  ...overrides,
});

describe("runtime JSON codec contracts", () => {
  it("parses strict deterministic documents and all primitive enum schemas", () => {
    for (const schema of [
      { type: "unknown" },
      { type: "null" },
      { type: "string" },
      { type: "string", format: "date" },
      { type: "string", format: "date-time" },
      { type: "string", enum: ["a"] },
      { type: "string", enum: ["a", "b"] },
      { type: "number" },
      { type: "number", enum: [1.5] },
      { type: "number", enum: [1, 2] },
      { type: "integer" },
      { type: "integer", enum: [1] },
      { type: "integer", enum: [1, 2] },
      { type: "boolean" },
      { type: "boolean", enum: [true] },
      { type: "array", items: { type: "string" } },
      { type: "object", properties: { value: { type: "string" } }, required: ["value"], additionalProperties: false },
      { anyOf: [{ type: "string" }, { type: "number" }] },
      { $ref: "#/$defs/Name" },
    ]) expect(runtimeJsonSchemaSchema.parse(schema)).toEqual(schema);
    for (const schema of [
      {},
      { type: "" },
      { type: "string", format: "" },
      { type: "string", format: "time" },
      { type: "string", enum: [] },
      { type: "number", enum: [] },
      { type: "integer", enum: [] },
      { anyOf: [] },
      { $ref: "prefix#/$defs/Name" },
      { $ref: "#/$defs/Name", invented: true },
    ]) expect(runtimeJsonSchemaSchema.safeParse(schema).success).toBe(false);
    expect(runtimeJsonSchemaSchema.safeParse({ type: "integer", enum: [1.5] }).success).toBe(false);
    expect(runtimeJsonSchemaSchema.safeParse({ type: "boolean", enum: [] }).success).toBe(false);
    const malformedReference = runtimeJsonSchemaSchema.safeParse({ $ref: "#/$defs/%E0%A4%A" });
    expect(malformedReference.success).toBe(false);
    if (!malformedReference.success) expect(malformedReference.error.issues).toContainEqual(expect.objectContaining({
      code: "custom",
      message: "Runtime JSON reference must use valid percent encoding",
    }));
    expect(parseRuntimeCodecDocument(document())).toEqual(document());
    expect(serializeRuntimeCodecDocument(document())).toBe(`${JSON.stringify(document(), null, 2)}\n`);
    expect(() => parseRuntimeCodecDocument({ ...document(), invented: true })).toThrow();
    const duplicate = runtimeCodecDocumentSchema.safeParse(document({ entrypoints: [
      { kind: "query", name: "Same", authenticated: false, input: { type: "unknown" } },
      { kind: "query", name: "Same", authenticated: false, input: { type: "unknown" } },
    ] }));
    expect(duplicate.success).toBe(false);
    if (!duplicate.success) expect(duplicate.error.issues).toContainEqual(expect.objectContaining({
      code: "custom",
      message: "Duplicate runtime codec entrypoint: query:Same",
    }));
    const missingPrincipal = runtimeCodecDocumentSchema.safeParse(document({ entrypoints: [
      { kind: "action", name: "Secure", authenticated: true, input: { type: "unknown" } },
    ] }));
    expect(missingPrincipal.success).toBe(false);
    if (!missingPrincipal.success) expect(missingPrincipal.error.issues).toContainEqual(expect.objectContaining({
      code: "custom",
      message: "Authenticated runtime codec entrypoint requires a principal schema: action:Secure",
    }));
    expect(() => parseRuntimeCodecDocument(document({ entrypoints: [
      { kind: "query", name: "Same", authenticated: false, input: { type: "unknown" } },
      { kind: "action", name: "Same", authenticated: false, input: { type: "unknown" } },
      { kind: "job", name: "Same", authenticated: false, input: { type: "unknown" } },
    ] }))).not.toThrow();
    expect(() => parseRuntimeCodecDocument(document({ entrypoints: [
      { kind: "", name: "Invalid", authenticated: false, input: { type: "unknown" } } as never,
    ] }))).toThrow();
  });

  it("validates references, unions, primitives, enums, formats, arrays, and objects", () => {
    const valid: Array<[RuntimeJsonSchema, unknown]> = [
      [{ type: "unknown" }, { anything: true }],
      [{ type: "unknown" }, null],
      [{ type: "unknown" }, "value"],
      [{ type: "unknown" }, false],
      [{ type: "unknown" }, 1.5],
      [{ type: "unknown" }, [null, "value", false, 1.5]],
      [{ type: "null" }, null],
      [{ type: "string" }, "text"],
      [{ type: "string", enum: ["a", "b"] }, "b"],
      [{ type: "string", format: "date" }, "2024-02-29"],
      [{ type: "string", format: "date-time" }, "2024-02-29T12:30:45.123Z"],
      [{ type: "string", format: "date-time" }, "2024-02-29T12:30:45Z"],
      [{ type: "string", format: "date-time" }, "2024-12-31T23:59:59+23:59"],
      [{ type: "number" }, 1.5],
      [{ type: "number", enum: [1.5, 2] }, 1.5],
      [{ type: "integer" }, Number.MAX_SAFE_INTEGER],
      [{ type: "integer", enum: [1, 2] }, 2],
      [{ type: "boolean" }, false],
      [{ type: "boolean", enum: [true] }, true],
      [{ type: "array", items: { type: "integer" } }, [1, 2]],
      [{ type: "array", items: { type: "integer" } }, []],
      [{ anyOf: [{ type: "string" }, { type: "number" }] }, 1],
      [{ $ref: "#/$defs/Name" }, "value"],
      [{ type: "object", properties: { name: { type: "string" } }, required: ["name"], additionalProperties: false }, { name: "value" }],
    ];
    for (const [schema, value] of valid) expect(validateRuntimeJsonValue(schema, value, { Name: { type: "string" } })).toEqual([]);

    const invalid: Array<[RuntimeJsonSchema, unknown, string]> = [
      [{ type: "null" }, false, "null"],
      [{ type: "string" }, 1, "string"],
      [{ type: "string", enum: ["a"] }, "b", "one of a"],
      [{ type: "string", format: "date" }, "2023-02-29", "calendar date"],
      [{ type: "string", format: "date" }, "not-date", "calendar date"],
      [{ type: "string", format: "date-time" }, "2024-01-01T10:00", "timezone"],
      [{ type: "string", format: "date-time" }, "2024-01-01T10:00Z", "timezone"],
      [{ type: "number" }, Number.NaN, "finite number"],
      [{ type: "number", enum: [1] }, 2, "one of 1"],
      [{ type: "integer" }, 1.5, "safe integer"],
      [{ type: "integer", enum: [1] }, 2, "one of 1"],
      [{ type: "boolean" }, 1, "boolean"],
      [{ type: "boolean", enum: [true] }, false, "one of true"],
      [{ type: "array", items: { type: "string" } }, {}, "array"],
      [{ anyOf: [{ type: "string" }, { type: "number" }] }, false, "union member"],
      [{ $ref: "#/$defs/Missing" }, "value", "#/$defs/Missing"],
      [{ $ref: "external" } as RuntimeJsonSchema, "value", "external"],
      [{ type: "object", properties: {}, required: [], additionalProperties: false }, [], "object"],
    ];
    for (const [schema, value, expected] of invalid) {
      const issue = validateRuntimeJsonValue(schema, value, { Name: { type: "string" } })[0];
      expect(issue?.code).toMatch(/^(type|union|reference|format)$/);
      expect(issue?.expected).toContain(expected);
    }

    expect(validateRuntimeJsonValue({ type: "null" }, false)).toEqual([
      { path: "", code: "type", expected: "null" },
    ]);
    expect(validateRuntimeJsonValue({ type: "string" }, false)).toEqual([
      { path: "", code: "type", expected: "string" },
    ]);
    for (const candidate of [undefined, Symbol("value"), 1n, () => undefined, Number.NaN, Infinity]) {
      expect(validateRuntimeJsonValue({ type: "unknown" }, candidate)).toEqual([
        { path: "", code: "type", expected: "JSON value" },
      ]);
    }
    for (const candidate of [
      { nested: undefined },
      { nested: Symbol("value") },
      { nested: 1n },
      { nested: () => undefined },
      { nested: Number.NaN },
      { nested: Infinity },
    ]) expect(validateRuntimeJsonValue({ type: "unknown" }, candidate)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const objectSchema: RuntimeJsonSchema = {
      type: "object",
      properties: {},
      required: [],
      additionalProperties: true,
    };
    for (const candidate of [null, 1, "value", false]) {
      expect(validateRuntimeJsonValue(objectSchema, candidate)).toEqual([
        { path: "", code: "type", expected: "object" },
      ]);
    }

    expect(validateRuntimeJsonValue({ type: "string", enum: ["a", "b"] }, "c")).toEqual([
      { path: "", code: "type", expected: "one of a, b" },
    ]);
    expect(validateRuntimeJsonValue({ type: "number", enum: [1, 2] }, 3)).toEqual([
      { path: "", code: "type", expected: "one of 1, 2" },
    ]);
    expect(validateRuntimeJsonValue({ type: "integer", enum: [1, 2] }, 3)).toEqual([
      { path: "", code: "type", expected: "one of 1, 2" },
    ]);
    expect(validateRuntimeJsonValue({ type: "boolean", enum: [true, false] }, "false")).toEqual([
      { path: "", code: "type", expected: "one of true, false" },
    ]);
    expect(validateRuntimeJsonValue({ anyOf: [{ type: "string" }, { type: "number" }] }, false)).toEqual([
      { path: "", code: "union", expected: "a value matching one union member" },
    ]);

    for (const candidate of [
      "x2024-02-29",
      "2024-02-29x",
      "2023-02-29",
      "2024-02-30",
      "2024-13-01",
      "2024-01-32",
    ]) expect(validateRuntimeJsonValue({ type: "string", format: "date" }, candidate)).toEqual([
      { path: "", code: "format", expected: "ISO 8601 calendar date (YYYY-MM-DD)" },
    ]);
    for (const candidate of [
      "x2024-01-01T10:00:00Z",
      "2024-01-01T10:00:00Zx",
      "2024-01-01T10:00:00",
      "2024-01-01T10:00:00.1234567890Z",
      "2024-01-01T10:00:00+1:00",
      "2024-01-01T10:00:00+a1:00",
      "2024-01-01T10:00:00+01:0",
      "2024-01-01T10:00:00+01:a0",
      "2025-02-29T00:00:00Z",
      "2025-04-31T00:00:00Z",
      "2025-01-01T24:00:00Z",
    ]) expect(validateRuntimeJsonValue({ type: "string", format: "date-time" }, candidate)).toEqual([
      { path: "", code: "format", expected: "RFC 3339 date-time with timezone" },
    ]);

    const issues = validateRuntimeJsonValue({
      type: "object",
      properties: { "a/b~c": { type: "array", items: { type: "integer" } } },
      required: ["a/b~c", "missing"],
      additionalProperties: false,
    }, { "a/b~c": [1, 1.5], extra: true });
    expect(issues).toEqual(expect.arrayContaining([
      { path: "/missing", code: "required", expected: "required property" },
      expect.objectContaining({ path: "/a~1b~0c/1", code: "type" }),
      { path: "/extra", code: "additional_property", expected: "declared property" },
    ]));

    expect(validateRuntimeJsonValue(
      { $ref: "#/$defs/Inherited" },
      "value",
      Object.create({ Inherited: { type: "string" } }),
    )).toEqual([{ path: "", code: "type", expected: "plain data-only runtime JSON schema and value" }]);
    expect(validateRuntimeJsonValue(
      { $ref: "#/$defs/%E0%A4%A" },
      "value",
      { undefined: { type: "string" } },
    )).toContainEqual(expect.objectContaining({ code: "reference", expected: "#/$defs/%E0%A4%A" }));
    expect(validateRuntimeJsonValue(
      { $ref: "external" } as RuntimeJsonSchema,
      "value",
      { "": { type: "string" }, external: { type: "string" } },
    )).toEqual([{ path: "", code: "reference", expected: "external" }]);
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: Object.create({ inherited: { type: "string" } }),
      required: [],
      additionalProperties: false,
    }, { inherited: "value" })).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: true,
    }, { extra: true })).toEqual([]);
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: true,
    }, Object.create(null))).toEqual([]);
  });

  it("fails closed without invoking array or object accessors", () => {
    let reads = 0;
    const forgedDocument = { ...document() } as Record<string, unknown>;
    Object.defineProperty(forgedDocument, "target", {
      enumerable: true,
      get() {
        reads += 1;
        return "forged";
      },
    });
    expect(() => parseRuntimeCodecDocument(forgedDocument)).toThrow(
      "Runtime codec document must contain only plain data properties",
    );
    expect(() => parseRuntimeCodecDocument(new Proxy(document(), {}))).toThrow(
      "Runtime codec document must contain only plain data properties",
    );
    expect(reads).toBe(0);

    const hiddenArray = ["not-an-integer"];
    Object.defineProperty(hiddenArray, "0", { value: "not-an-integer", enumerable: false });
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "integer" } }, hiddenArray)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const hiddenObject: Record<string, unknown> = {};
    Object.defineProperty(hiddenObject, "role", { value: 42, enumerable: false });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: { role: { type: "string" } },
      required: [],
      additionalProperties: false,
    }, hiddenObject)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);

    const accessorArray: unknown[] = [];
    Object.defineProperty(accessorArray, "0", {
      enumerable: true,
      get() {
        reads += 1;
        return "trusted";
      },
    });
    Object.defineProperty(accessorArray, "length", { value: 1 });
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, accessorArray)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    expect(reads).toBe(0);

    const accessorObject = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(accessorObject, "name", {
      enumerable: true,
      get() {
        reads += 1;
        return "trusted";
      },
    });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: { name: { type: "string" } },
      required: ["name"],
      additionalProperties: false,
    }, accessorObject)).toEqual([{ path: "", code: "type", expected: "plain data-only runtime JSON schema and value" }]);
    expect(reads).toBe(0);

    const sparse = new Array(2);
    sparse[1] = "value";
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, sparse)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const extended = ["value"] as unknown[] & { extra?: boolean };
    extended.extra = true;
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, extended)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const disguisedSparse = new Array(2) as unknown[] & { extra?: boolean };
    disguisedSparse[1] = "value";
    disguisedSparse.extra = true;
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, disguisedSparse)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, Object.setPrototypeOf(["value"], null))).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: true,
    }, new (class Custom {})())).toEqual([{ path: "", code: "type", expected: "plain data-only runtime JSON schema and value" }]);
    const symbolObject = { value: "ok", [Symbol("hidden")]: true };
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: { value: { type: "string" } },
      required: ["value"],
      additionalProperties: false,
    }, symbolObject)).toEqual([{ path: "", code: "type", expected: "plain data-only runtime JSON schema and value" }]);
    const throwingArray = new Proxy(["value"], {
      getOwnPropertyDescriptor() {
        throw new Error("descriptor trap");
      },
    });
    expect(validateRuntimeJsonValue({ type: "array", items: { type: "string" } }, throwingArray)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const throwingObject = new Proxy({}, {
      getPrototypeOf() {
        throw new Error("prototype trap");
      },
    });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: {},
      required: [],
      additionalProperties: true,
    }, throwingObject)).toEqual([{ path: "", code: "type", expected: "plain data-only runtime JSON schema and value" }]);
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(validateRuntimeJsonValue({ type: "unknown" }, cyclic)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const shared = { value: "same" };
    expect(validateRuntimeJsonValue({ type: "unknown" }, { left: shared, right: shared })).toEqual([]);

    const definitions = Object.create(null) as Record<string, RuntimeJsonSchema>;
    Object.defineProperty(definitions, "Forged", {
      enumerable: true,
      get() {
        reads += 1;
        return { type: "unknown" };
      },
    });
    expect(validateRuntimeJsonValue({ $ref: "#/$defs/Forged" }, Symbol("secret"), definitions)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);

    const properties = Object.create(null) as Record<string, RuntimeJsonSchema>;
    Object.defineProperty(properties, "role", {
      enumerable: true,
      get() {
        reads += 1;
        return { type: "unknown" };
      },
    });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties,
      required: ["role"],
      additionalProperties: false,
    }, { role: "Admin" })).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);

    const enumValues = ["deny"];
    Object.defineProperty(enumValues, "0", {
      enumerable: true,
      get() {
        reads += 1;
        return "grant";
      },
    });
    expect(validateRuntimeJsonValue({ type: "string", enum: enumValues }, "grant")).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const required = ["role"];
    Object.defineProperty(required, "0", {
      enumerable: true,
      get() {
        reads += 1;
        return "forged";
      },
    });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: {},
      required,
      additionalProperties: true,
    }, {})).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    expect(reads).toBe(0);

    const forgedObject = new Proxy({}, {
      ownKeys: () => ["role"],
      getOwnPropertyDescriptor: (_target, property) => property === "role"
        ? { configurable: true, enumerable: true, writable: true, value: "Admin" }
        : undefined,
    });
    expect(validateRuntimeJsonValue({
      type: "object",
      properties: { role: { type: "string", enum: ["Admin"] } },
      required: ["role"],
      additionalProperties: false,
    }, forgedObject)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);
    const forgedArray = new Proxy(["deny"], {
      getOwnPropertyDescriptor: (target, property) => property === "0"
        ? { configurable: true, enumerable: true, writable: true, value: "grant" }
        : Reflect.getOwnPropertyDescriptor(target, property),
    });
    expect(validateRuntimeJsonValue({
      type: "array",
      items: { type: "string", enum: ["grant"] },
    }, forgedArray)).toEqual([
      { path: "", code: "type", expected: "plain data-only runtime JSON schema and value" },
    ]);

    for (const malformed of [
      null,
      1,
      {},
      { type: "object", properties: {}, additionalProperties: false },
      { type: "array" },
      { $ref: 1 },
      { $ref: "external", invented: true },
    ]) expect(validateRuntimeJsonValue(malformed as RuntimeJsonSchema, null)).toEqual([
      { path: "", code: "type", expected: "valid runtime JSON schema and definitions" },
    ]);
    expect(validateRuntimeJsonValue({ type: "unknown" }, null, {
      Broken: {} as RuntimeJsonSchema,
    })).toEqual([{ path: "", code: "type", expected: "valid runtime JSON schema and definitions" }]);
  });

  it("bounds recursive references and exposes structured assertion errors", () => {
    const recursive: RuntimeJsonSchema = { $ref: "#/$defs/Recursive" };
    expect(validateRuntimeJsonValue(recursive, "value", { Recursive: recursive })).toEqual([
      { path: "", code: "depth", expected: "JSON nesting depth at most 100" },
    ]);
    const recursiveUnion: RuntimeJsonSchema = { $ref: "#/$defs/RecursiveUnion" };
    expect(validateRuntimeJsonValue(recursiveUnion, "value", {
      RecursiveUnion: { anyOf: [recursiveUnion] },
    })).toEqual([{ path: "", code: "union", expected: "a value matching one union member" }]);
    const nested = (depth: number): RuntimeJsonSchema => depth === 0
      ? { type: "string" }
      : { type: "array", items: nested(depth - 1) };
    const nestedValue = (depth: number): unknown => depth === 0 ? "value" : [nestedValue(depth - 1)];
    expect(validateRuntimeJsonValue(nested(100), nestedValue(100))).toEqual([]);
    expect(validateRuntimeJsonValue(nested(101), nestedValue(101))).toEqual([
      { path: "/0".repeat(101), code: "depth", expected: "JSON nesting depth at most 100" },
    ]);
    const nestedObject = (depth: number): RuntimeJsonSchema => depth === 0
      ? { type: "string" }
      : {
          type: "object",
          properties: { value: nestedObject(depth - 1) },
          required: ["value"],
          additionalProperties: false,
        };
    const nestedObjectValue = (depth: number): unknown => depth === 0
      ? "value"
      : { value: nestedObjectValue(depth - 1) };
    expect(validateRuntimeJsonValue(nestedObject(101), nestedObjectValue(101))).toEqual([
      { path: "/value".repeat(101), code: "depth", expected: "JSON nesting depth at most 100" },
    ]);
    expect(validateRuntimeJsonValue({ $ref: "not-local" } as RuntimeJsonSchema, "value")).toEqual([
      { path: "", code: "reference", expected: "not-local" },
    ]);
    const codecDocument = document({ definitions: {} });
    expect(() => assertRuntimeJsonValue({ type: "integer" }, "wrong", codecDocument, {
      code: "invalid_input", kind: "action", entrypoint: "Save",
    })).toThrow(RuntimeCodecError);
    try {
      assertRuntimeJsonValue({ type: "integer" }, "wrong", codecDocument, {
        code: "invalid_result", kind: "query", entrypoint: "Read",
      });
    } catch (error) {
      expect(error).toMatchObject({ name: "RuntimeCodecError", code: "invalid_result", kind: "query", entrypoint: "Read", issues: [expect.objectContaining({ code: "type" })] });
      expect((error as Error).message).toContain("query.Read result failed validation");
    }
    expect(() => assertRuntimeJsonValue({ type: "integer" }, 1, codecDocument, {
      code: "invalid_input", kind: "action", entrypoint: "Save",
    })).not.toThrow();
  });
});
