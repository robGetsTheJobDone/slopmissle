import { describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { compile } from "@slopmissle/dsl";
import type { ApplicationIr, AuthorizationPredicate, TypeExpression } from "@slopmissle/ir";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan } from "@slopmissle/sqlite";
import {
  applyDatabaseAuthorization,
  databaseCodecForType,
  databaseEntityPlanSchema,
  databaseMutationPlanSchema,
  databasePlanManifestSchema,
  databaseQueryPlanSchema,
  databaseValueCodecSchema,
  decodeDatabaseRowValue,
  decodeDatabaseValue,
  encodeDatabaseValue,
  executeDatabaseMutationPlan,
  lowerToRelational,
  materializeDatabaseQueryResult,
  parseDatabasePlanManifest,
  serializeDatabasePlanManifest,
  type DatabaseQueryPlan,
  type DatabaseMutationPlan,
  type DatabaseValueCodec,
} from "@slopmissle/relational";

const typeApplication = {
  schemaVersion: 1,
  root: "app.codec",
  nodes: [
    { id: "app.codec", kind: "application", name: "Codec" },
    { id: "type.identifier", kind: "type", name: "Identifier", value: { kind: "primitive", name: "string" } },
    { id: "type.person-reference", kind: "type", name: "PersonReference", value: { kind: "reference", entityId: "entity.person" } },
    { id: "type.cycle-a", kind: "type", name: "CycleA", value: { kind: "named", typeId: "type.cycle-b" } },
    { id: "type.cycle-b", kind: "type", name: "CycleB", value: { kind: "named", typeId: "type.cycle-a" } },
    { id: "entity.person", kind: "entity", name: "Person" },
    { id: "field.person-name", kind: "field", name: "displayName", valueType: { kind: "primitive", name: "string" }, required: true },
    { id: "field.person-age", kind: "field", name: "age", valueType: { kind: "optional", value: { kind: "primitive", name: "integer" } }, required: false },
  ],
  edges: [
    { kind: "contains", from: "app.codec", to: "type.identifier" },
    { kind: "contains", from: "app.codec", to: "entity.person" },
    { kind: "contains", from: "entity.person", to: "field.person-name" },
    { kind: "contains", from: "entity.person", to: "field.person-age" },
  ],
  authorization: { roles: [], permissions: [], grants: [], policies: [], visibilityPredicates: [], relationships: [], defaultEffect: "deny" },
  authentication: null,
} as unknown as ApplicationIr;

describe("database value codec contracts", () => {
  it.each<[string, TypeExpression, DatabaseValueCodec]>([
    ["primitive", { kind: "primitive", name: "decimal" }, { kind: "scalar", type: "decimal" }],
    ["literal", { kind: "literal", value: "ready" }, { kind: "literal", value: "ready" }],
    ["optional", { kind: "optional", value: { kind: "primitive", name: "boolean" } }, { kind: "nullable", value: { kind: "scalar", type: "boolean" } }],
    ["list", { kind: "list", item: { kind: "primitive", name: "integer" } }, { kind: "list", item: { kind: "scalar", type: "integer" } }],
    ["object", { kind: "object", fields: [{ name: "name", valueType: { kind: "primitive", name: "string" } }] }, { kind: "object", fields: [{ name: "name", codec: { kind: "scalar", type: "string" } }] }],
    ["union", { kind: "union", members: [{ kind: "literal", value: "auto" }, { kind: "primitive", name: "integer" }] }, { kind: "union", members: [{ kind: "literal", value: "auto" }, { kind: "scalar", type: "integer" }] }],
    ["named", { kind: "named", typeId: "type.identifier" }, { kind: "scalar", type: "string" }],
    ["reference", { kind: "reference", entityId: "entity.person" }, {
      kind: "object",
      fields: [
        { name: "id", codec: { kind: "scalar", type: "string" } },
        { name: "displayName", codec: { kind: "scalar", type: "string" } },
        { name: "age", codec: { kind: "nullable", value: { kind: "scalar", type: "integer" } } },
      ],
    }],
  ])("lowers the %s TypeExpression variant", (_name, type, expected) => {
    expect(databaseCodecForType(type, typeApplication)).toEqual(expected);
  });

  it("rejects unknown and cyclic named/reference types", () => {
    expect(() => databaseCodecForType({ kind: "named", typeId: "type.missing" }, typeApplication))
      .toThrow("Unknown database codec type type.missing");
    expect(() => databaseCodecForType({ kind: "named", typeId: "type.cycle-a" }, typeApplication))
      .toThrow("Cyclic database codec type type.cycle-a");
    expect(() => databaseCodecForType({ kind: "reference", entityId: "entity.missing" }, typeApplication))
      .toThrow("Unknown database codec entity entity.missing");
  });

  it("separates parameter/storage reference IDs from result entity rows through named aliases", () => {
    const direct = { kind: "reference", entityId: "entity.person" } as const;
    const named = { kind: "named", typeId: "type.person-reference" } as const;
    const scalar = { kind: "scalar", type: "string" };
    expect(databaseCodecForType(direct, typeApplication, "parameter")).toEqual(scalar);
    expect(databaseCodecForType(named, typeApplication, "parameter")).toEqual(scalar);
    expect(databaseCodecForType(direct, typeApplication, "storage")).toEqual(scalar);
    expect(databaseCodecForType(named, typeApplication, "storage")).toEqual(scalar);
    expect(databaseCodecForType(direct, typeApplication, "result")).toMatchObject({ kind: "object" });
    expect(databaseCodecForType(named, typeApplication, "result")).toEqual(databaseCodecForType(direct, typeApplication, "result"));
  });

  it("expands only the root entity row while self, mutual, and acyclic reference fields remain stored IDs", () => {
    const application = {
      ...typeApplication,
      nodes: [
        { id: "app.codec", kind: "application", name: "Codec" },
        { id: "entity.user", kind: "entity", name: "User" },
        { id: "field.user-manager", kind: "field", name: "manager", valueType: { kind: "reference", entityId: "entity.user" }, required: true },
        { id: "entity.team", kind: "entity", name: "Team" },
        { id: "field.team-owner", kind: "field", name: "owner", valueType: { kind: "reference", entityId: "entity.user" }, required: true },
        { id: "field.user-team", kind: "field", name: "team", valueType: { kind: "reference", entityId: "entity.team" }, required: true },
        { id: "entity.company", kind: "entity", name: "Company" },
        { id: "field.company-team", kind: "field", name: "team", valueType: { kind: "reference", entityId: "entity.team" }, required: true },
      ],
      edges: [
        { kind: "contains", from: "entity.user", to: "field.user-manager" },
        { kind: "contains", from: "entity.user", to: "field.user-team" },
        { kind: "contains", from: "entity.team", to: "field.team-owner" },
        { kind: "contains", from: "entity.company", to: "field.company-team" },
      ],
    } as unknown as ApplicationIr;
    const row = (entityId: string) => databaseCodecForType({ kind: "reference", entityId }, application);
    expect(row("entity.user")).toEqual({
      kind: "object",
      fields: [
        { name: "id", codec: { kind: "scalar", type: "string" } },
        { name: "manager", codec: { kind: "scalar", type: "string" } },
        { name: "team", codec: { kind: "scalar", type: "string" } },
      ],
    });
    expect(row("entity.team")).toEqual({
      kind: "object",
      fields: [
        { name: "id", codec: { kind: "scalar", type: "string" } },
        { name: "owner", codec: { kind: "scalar", type: "string" } },
      ],
    });
    expect(row("entity.company")).toEqual({
      kind: "object",
      fields: [
        { name: "id", codec: { kind: "scalar", type: "string" } },
        { name: "team", codec: { kind: "scalar", type: "string" } },
      ],
    });
    expect(encodeDatabaseValue({ id: "u1", manager: "u2", team: "t1" }, row("entity.user"), "postgres"))
      .toBe('{"id":"u1","manager":"u2","team":"t1"}');
  });

  it.each<[string, unknown, DatabaseValueCodec, "postgres" | "sqlite", unknown]>([
    ["string", "hello", { kind: "scalar", type: "string" }, "postgres", "hello"],
    ["integer", 4, { kind: "scalar", type: "integer" }, "postgres", 4],
    ["decimal", 4.5, { kind: "scalar", type: "decimal" }, "postgres", 4.5],
    ["PostgreSQL boolean", true, { kind: "scalar", type: "boolean" }, "postgres", true],
    ["SQLite boolean", true, { kind: "scalar", type: "boolean" }, "sqlite", 1],
    ["date", "2026-08-09", { kind: "scalar", type: "date" }, "sqlite", "2026-08-09"],
    ["timestamp", "2026-08-09T13:00:00-03:00", { kind: "scalar", type: "timestamp" }, "postgres", "2026-08-09T13:00:00-03:00"],
    ["literal", "ready", { kind: "literal", value: "ready" }, "postgres", "ready"],
    ["nullable", null, { kind: "nullable", value: { kind: "scalar", type: "string" } }, "postgres", null],
    ["list", [1, 2], { kind: "list", item: { kind: "scalar", type: "integer" } }, "postgres", "[1,2]"],
    ["object", { enabled: true }, { kind: "object", fields: [{ name: "enabled", codec: { kind: "scalar", type: "boolean" } }] }, "sqlite", "{\"enabled\":true}"],
    ["union", [1, 2], { kind: "union", members: [{ kind: "scalar", type: "string" }, { kind: "list", item: { kind: "scalar", type: "integer" } }] }, "postgres", "[1,2]"],
  ])("encodes a valid %s value", (_name, value, codec, dialect, expected) => {
    expect(encodeDatabaseValue(value, codec, dialect)).toEqual(expected);
  });

  it("recursively rejects invalid nested list, object, optional, and union data with a path", () => {
    const codec: DatabaseValueCodec = {
      kind: "object",
      fields: [{
        name: "profile",
        codec: {
          kind: "object",
          fields: [
            { name: "scores", codec: { kind: "list", item: { kind: "scalar", type: "integer" } } },
            { name: "nickname", codec: { kind: "nullable", value: { kind: "scalar", type: "string" } } },
          ],
        },
      }],
    };

    expect(() => encodeDatabaseValue({ profile: { scores: [1, "two"], nickname: null } }, codec, "postgres"))
      .toThrow("Database parameter at $.profile.scores[1] is not a valid integer");
    expect(() => encodeDatabaseValue({ profile: { scores: [1], nickname: 2 } }, codec, "postgres"))
      .toThrow("Database parameter at $.profile.nickname must be a string");
    expect(() => encodeDatabaseValue({ profile: null }, codec, "postgres"))
      .toThrow("Database parameter at $.profile is unexpectedly null");

    const union: DatabaseValueCodec = {
      kind: "union",
      members: [
        { kind: "object", fields: [{ name: "count", codec: { kind: "scalar", type: "integer" } }] },
        { kind: "list", item: { kind: "scalar", type: "boolean" } },
      ],
    };
    expect(() => encodeDatabaseValue({ count: "many" }, union, "postgres"))
      .toThrow(/does not match its union codec.*\$\.count.*member 2/s);
  });

  it.each<[unknown, DatabaseValueCodec, string]>([
    [undefined, { kind: "scalar", type: "string" }, "must be a string"],
    [1.2, { kind: "scalar", type: "integer" }, "integer parameter is invalid"],
    [Number.NaN, { kind: "scalar", type: "decimal" }, "decimal parameter is invalid"],
    ["yes", { kind: "scalar", type: "boolean" }, "must be boolean"],
    ["other", { kind: "literal", value: "ready" }, "must equal"],
    [null, { kind: "scalar", type: "string" }, "unexpectedly null"],
    [{}, { kind: "list", item: { kind: "scalar", type: "string" } }, "must be a list"],
    [[], { kind: "object", fields: [] }, "must be a plain object"],
  ])("rejects an invalid top-level value", (value, codec, message) => {
    expect(() => encodeDatabaseValue(value, codec, "postgres")).toThrow(message);
  });

  it("canonicalizes objects to declared fields so extra data cannot leak", () => {
    const value = { name: "Ada", metadata: { source: "import" } };
    expect(encodeDatabaseValue(value, {
      kind: "object",
      fields: [{ name: "name", codec: { kind: "scalar", type: "string" } }],
    }, "postgres")).toBe('{"name":"Ada"}');
    expect(decodeDatabaseValue(value, {
      kind: "object",
      fields: [{ name: "name", codec: { kind: "scalar", type: "string" } }],
    }, "postgres")).toEqual({ name: "Ada" });
  });

  it("recursively validates values encoded through named and entity-reference types", () => {
    const named = databaseCodecForType({ kind: "named", typeId: "type.identifier" }, typeApplication);
    const reference = databaseCodecForType({ kind: "reference", entityId: "entity.person" }, typeApplication);
    expect(encodeDatabaseValue("person-1", named, "postgres")).toBe("person-1");
    expect(encodeDatabaseValue({ id: "person-1", displayName: "Ada", age: null }, reference, "postgres"))
      .toBe('{"id":"person-1","displayName":"Ada","age":null}');
    expect(() => encodeDatabaseValue({ id: "person-1", displayName: "Ada", age: "old" }, reference, "postgres"))
      .toThrow("Database parameter at $.age is not a valid integer");
  });

  it("decodes scalar, nullable, list, object, snake-case, and union results", () => {
    expect(decodeDatabaseValue(1, { kind: "scalar", type: "boolean" }, "sqlite")).toBe(true);
    expect(decodeDatabaseValue("42", { kind: "scalar", type: "integer" }, "postgres")).toBe(42);
    expect(decodeDatabaseValue("4.25", { kind: "scalar", type: "decimal" }, "postgres")).toBe(4.25);
    expect(decodeDatabaseValue(null, { kind: "nullable", value: { kind: "scalar", type: "string" } }, "postgres")).toBeNull();
    expect(decodeDatabaseValue("[1,2]", { kind: "list", item: { kind: "scalar", type: "integer" } }, "sqlite")).toEqual([1, 2]);
    expect(decodeDatabaseValue('{"display_name":"Ada"}', {
      kind: "object",
      fields: [{ name: "displayName", codec: { kind: "scalar", type: "string" } }],
    }, "postgres")).toEqual({ displayName: "Ada" });
    expect(decodeDatabaseValue("ready", {
      kind: "union",
      members: [{ kind: "literal", value: "pending" }, { kind: "scalar", type: "string" }],
    }, "postgres")).toBe("ready");
  });

  it("supports null-bearing unions with explicit JSON storage in both dialects", () => {
    const codec: DatabaseValueCodec = {
      kind: "union",
      members: [{ kind: "literal", value: null }, { kind: "scalar", type: "string" }],
    };
    expect(encodeDatabaseValue(null, codec, "postgres")).toBe("null");
    expect(decodeDatabaseValue(null, codec, "postgres")).toBeNull();
    expect(encodeDatabaseValue("ready", codec, "postgres")).toBe('"ready"');
    expect(decodeDatabaseValue("ready", codec, "postgres")).toBe("ready");
    expect(encodeDatabaseValue(null, codec, "sqlite")).toBe("null");
    expect(decodeDatabaseValue("null", codec, "sqlite")).toBeNull();
    expect(encodeDatabaseValue("ready", codec, "sqlite")).toBe('"ready"');
    expect(decodeDatabaseValue('"ready"', codec, "sqlite")).toBe("ready");
  });

  it.each(["postgres", "sqlite"] as const)("round-trips string/object and string/list unions independent of member order in %s", (dialect) => {
    const object: DatabaseValueCodec = { kind: "object", fields: [{ name: "count", codec: { kind: "scalar", type: "integer" } }] };
    const list: DatabaseValueCodec = { kind: "list", item: { kind: "scalar", type: "integer" } };
    const string: DatabaseValueCodec = { kind: "scalar", type: "string" };
    for (const members of [[string, object], [object, string], [string, list], [list, string]]) {
      const codec: DatabaseValueCodec = { kind: "union", members };
      for (const value of members.some((member) => member.kind === "object")
        ? ["plain", { count: 2 }]
        : ["plain", [1, 2]]) {
        const encoded = encodeDatabaseValue(value, codec, dialect);
        const driverValue = dialect === "sqlite" ? encoded : JSON.parse(String(encoded));
        expect(decodeDatabaseValue(driverValue, codec, dialect)).toEqual(value);
      }
    }
  });

  it.each(["postgres", "sqlite"] as const)("preserves numeric-looking JSON strings in scalar unions independent of member order in %s", (dialect) => {
    const integer: DatabaseValueCodec = { kind: "scalar", type: "integer" };
    const decimal: DatabaseValueCodec = { kind: "scalar", type: "decimal" };
    const string: DatabaseValueCodec = { kind: "scalar", type: "string" };
    for (const numeric of [integer, decimal]) {
      for (const members of [[numeric, string], [string, numeric]]) {
        const union: DatabaseValueCodec = { kind: "union", members };
        for (const value of ["123", 123]) {
          const encoded = encodeDatabaseValue(value, union, dialect);
          const driverValue = dialect === "sqlite" ? encoded : JSON.parse(String(encoded));
          expect(decodeDatabaseValue(driverValue, union, dialect)).toBe(value);
          expect(decodeDatabaseRowValue({ value: driverValue }, {
            kind: "object",
            fields: [{ name: "value", codec: union }],
          }, dialect)).toEqual({ value });
          expect(decodeDatabaseValue(JSON.stringify({ value }), {
            kind: "object",
            fields: [{ name: "value", codec: union }],
          }, dialect)).toEqual({ value });
        }
      }
    }
    expect(decodeDatabaseValue("123", integer, dialect)).toBe(123);
  });

  it("distinguishes a SQLite row column from a nested JSON-document field", () => {
    const union: DatabaseValueCodec = {
      kind: "union",
      members: [
        { kind: "scalar", type: "string" },
        { kind: "object", fields: [{ name: "label", codec: { kind: "scalar", type: "string" } }] },
      ],
    };
    const rowCodec: DatabaseValueCodec = { kind: "object", fields: [{ name: "payload", codec: union }] };
    const documentCodec: DatabaseValueCodec = {
      kind: "object",
      fields: [{ name: "payload", codec: union }],
    };
    expect(decodeDatabaseRowValue({ payload: '{"label":"row"}' }, rowCodec, "sqlite"))
      .toEqual({ payload: { label: "row" } });
    expect(decodeDatabaseValue('{"payload":"{\\"label\\":\\"document-string\\"}"}', documentCodec, "sqlite"))
      .toEqual({ payload: '{"label":"document-string"}' });
  });

  it("normalizes a missing nullable object field to explicit null and rejects explicit undefined", () => {
    const codec: DatabaseValueCodec = {
      kind: "object",
      fields: [
        { name: "name", codec: { kind: "scalar", type: "string" } },
        { name: "nickname", codec: { kind: "nullable", value: { kind: "scalar", type: "string" } } },
      ],
    };
    expect(encodeDatabaseValue({ name: "Ada" }, codec, "postgres")).toBe('{"name":"Ada","nickname":null}');
    expect(decodeDatabaseValue({ name: "Ada" }, codec, "postgres")).toEqual({ name: "Ada", nickname: null });
    expect(() => encodeDatabaseValue({ name: "Ada", nickname: undefined }, codec, "postgres"))
      .toThrow("Database parameter at $.nickname must be a string");
  });

  it("uses an own camel-case result even when null before considering a snake-case alias", () => {
    expect(decodeDatabaseValue({ displayName: null, display_name: "must-not-win" }, {
      kind: "object",
      fields: [{ name: "displayName", codec: { kind: "nullable", value: { kind: "scalar", type: "string" } } }],
    }, "postgres")).toEqual({ displayName: null });
  });

  it("rejects class instances and records whose values are inherited", () => {
    class Row { name = "Ada"; }
    const inherited = Object.create({ name: "Ada" }) as Record<string, unknown>;
    const codec: DatabaseValueCodec = {
      kind: "object",
      fields: [{ name: "name", codec: { kind: "scalar", type: "string" } }],
    };
    expect(() => encodeDatabaseValue(new Row(), codec, "postgres")).toThrow("plain object");
    expect(() => decodeDatabaseValue(new Row(), codec, "postgres")).toThrow("plain object");
    expect(() => encodeDatabaseValue(inherited, codec, "postgres")).toThrow("plain object");
    expect(() => decodeDatabaseValue(inherited, codec, "postgres")).toThrow("plain object");
  });

  it("rejects Date instances for plain strings while preserving temporal driver decoding", () => {
    const value = new Date("2026-08-09T12:30:00.000Z");
    expect(() => decodeDatabaseValue(value, { kind: "scalar", type: "string" }, "postgres"))
      .toThrow("Database result is not string");
    expect(decodeDatabaseValue(value, { kind: "scalar", type: "date" }, "postgres")).toBe("2026-08-09");
    expect(decodeDatabaseValue(value, { kind: "scalar", type: "timestamp" }, "postgres")).toBe("2026-08-09T12:30:00.000Z");
  });

  it("reports decoder paths and malformed JSON without exposing the raw value", () => {
    expect(() => decodeDatabaseValue('[1,"wrong"]', { kind: "list", item: { kind: "scalar", type: "integer" } }, "postgres"))
      .toThrow("Database result at $[1] is not integer");
    expect(() => decodeDatabaseValue('{"secret":', { kind: "object", fields: [] }, "postgres"))
      .toThrow("Database result contains malformed JSON");
    try {
      decodeDatabaseValue('{"secret":', { kind: "object", fields: [] }, "postgres");
    } catch (error) {
      expect(String(error)).not.toContain('"secret":');
    }
  });

  it("rejects duplicate object codec fields at the serialized plan boundary", () => {
    const result = databaseValueCodecSchema.safeParse({
      kind: "object",
      fields: [
        { name: "token", codec: { kind: "scalar", type: "string" } },
        { name: "token", codec: { kind: "scalar", type: "integer" } },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ["fields", 1, "name"],
        message: "Duplicate database object codec field token",
      }));
    }
  });

  it("contextualizes JSON serialization failures", () => {
    const stringify = vi.spyOn(JSON, "stringify").mockImplementationOnce(() => {
      throw new TypeError("synthetic serialization failure");
    });
    try {
      expect(() => encodeDatabaseValue({ name: "Ada" }, {
        kind: "object",
        fields: [{ name: "name", codec: { kind: "scalar", type: "string" } }],
      }, "postgres")).toThrow("Database parameter could not be serialized as JSON: synthetic serialization failure");
    } finally {
      stringify.mockRestore();
    }
  });

  it("round-trips nested JSON canonically without SQLite boolean widening or extra fields", () => {
    const codec: DatabaseValueCodec = {
      kind: "object",
      fields: [
        { name: "enabled", codec: { kind: "scalar", type: "boolean" } },
        { name: "optionalEnabled", codec: { kind: "nullable", value: { kind: "scalar", type: "boolean" } } },
        { name: "values", codec: { kind: "list", item: { kind: "union", members: [{ kind: "scalar", type: "integer" }, { kind: "literal", value: null }] } } },
      ],
    };
    const encoded = encodeDatabaseValue({ enabled: true, optionalEnabled: true, values: [1, null], secret: "drop-me" }, codec, "sqlite");
    expect(encoded).toBe('{"enabled":true,"optionalEnabled":true,"values":[1,null]}');
    expect(decodeDatabaseValue(encoded, codec, "sqlite")).toEqual({ enabled: true, optionalEnabled: true, values: [1, null] });
  });

  it.each<[unknown, DatabaseValueCodec, string]>([
    [2, { kind: "scalar", type: "boolean" }, "not boolean"],
    ["1.5", { kind: "scalar", type: "integer" }, "not integer"],
    [null, { kind: "scalar", type: "string" }, "unexpectedly null"],
    [{}, { kind: "list", item: { kind: "scalar", type: "string" } }, "not a list"],
    [[], { kind: "object", fields: [] }, "not a plain object"],
    ["other", { kind: "union", members: [{ kind: "literal", value: "one" }, { kind: "literal", value: "two" }] }, "union codec"],
  ])("rejects an invalid database result", (value, codec, message) => {
    expect(() => decodeDatabaseValue(value, codec, "postgres")).toThrow(message);
  });
});

describe("SQLite union column adapter contract", () => {
  it("round-trips string/reference IDs, objects, lists, and JSON null in either member order", async () => {
    const database = new DatabaseSync(":memory:");
    try {
      database.exec("create table record_forward (id text primary key, payload text not null); create table record_reverse (id text primary key, payload text not null);");
      const members: DatabaseValueCodec[] = [
        { kind: "scalar", type: "string" },
        { kind: "scalar", type: "integer" },
        { kind: "object", fields: [{ name: "label", codec: { kind: "scalar", type: "string" } }] },
        { kind: "list", item: { kind: "scalar", type: "integer" } },
        { kind: "literal", value: null },
      ];
      const entity = (name: string, table: string, unionMembers: DatabaseValueCodec[]) => ({
        id: `database-entity:${name.toLowerCase()}`,
        sourceEntityId: `entity.${name.toLowerCase()}`,
        name,
        table,
        codec: {
          kind: "object" as const,
          fields: [
            { name: "id", codec: { kind: "scalar" as const, type: "string" as const } },
            { name: "payload", codec: { kind: "union" as const, members: unionMembers } },
          ],
        },
        fields: [{ name: "payload", column: "payload", codec: { kind: "union" as const, members: unionMembers }, required: true }],
      });
      const plan = {
        schemaVersion: 1 as const,
        applicationId: "app.codec",
        persistenceId: "persistence.codec",
        schemaFingerprint: "0000000000000000",
        dialect: "sqlite" as const,
        entities: [entity("Forward", "record_forward", members), entity("Reverse", "record_reverse", [...members].reverse())],
        queries: [],
        mutations: [],
        externFunctions: [],
      };
      const adapter = createSqliteDatabaseAdapter({ client: database, plan });
      const values: unknown[] = ["entity.reference-id", "123", 123, { label: "object" }, [1, 2], null];
      for (const entityName of ["Forward", "Reverse"]) {
        for (const [index, value] of values.entries()) {
          const id = `${entityName.toLowerCase()}-${index}`;
          await expect(adapter.create(entityName, { id, payload: value })).resolves.toEqual({ id, payload: value });
          await expect(adapter.get(entityName, id)).resolves.toEqual({ id, payload: value });
        }
      }
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-0")?.payload).toBe('"entity.reference-id"');
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-1")?.payload).toBe('"123"');
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-2")?.payload).toBe("123");
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-3")?.payload).toBe('{"label":"object"}');
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-4")?.payload).toBe("[1,2]");
      expect(database.prepare("select payload from record_forward where id = ?").get("forward-5")?.payload).toBe("null");
    } finally {
      database.close();
    }
  });
});

describe("database manifest row-shape trust boundaries", () => {
  const validEntity = {
    id: "database-entity:record",
    sourceEntityId: "entity.record",
    name: "Record",
    table: "record",
    codec: {
      kind: "object" as const,
      fields: [
        { name: "id", codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "title", codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "note", codec: { kind: "nullable" as const, value: { kind: "scalar" as const, type: "string" as const } } },
      ],
    },
    fields: [
      { name: "title", column: "title", codec: { kind: "scalar" as const, type: "string" as const }, required: true },
      { name: "note", column: "note", codec: { kind: "nullable" as const, value: { kind: "scalar" as const, type: "string" as const } }, required: false },
    ],
  };

  it("accepts an exact object row codec with reserved id and matching field requiredness", () => {
    expect(databaseEntityPlanSchema.parse(validEntity)).toEqual(validEntity);
  });

  it.each([
    ["non-object row codec", { ...validEntity, codec: { kind: "scalar", type: "string" } }, "row codec must be an object"],
    ["missing id", { ...validEntity, codec: { ...validEntity.codec, fields: validEntity.codec.fields.slice(1) } }, "requires a scalar string id"],
    ["wrong id", { ...validEntity, codec: { ...validEntity.codec, fields: [{ name: "id", codec: { kind: "scalar", type: "integer" } }, ...validEntity.codec.fields.slice(1)] } }, "requires a scalar string id"],
    ["duplicate field name", { ...validEntity, fields: [...validEntity.fields, { ...validEntity.fields[0], column: "other_title" }] }, "Duplicate database entity field name title"],
    ["duplicate column", { ...validEntity, fields: [...validEntity.fields, { name: "other", column: "title", codec: { kind: "scalar", type: "string" }, required: true }] }, "Duplicate database entity field column title"],
    ["reserved id name", { ...validEntity, fields: [{ name: "id", column: "entity_id", codec: { kind: "scalar", type: "string" }, required: true }, ...validEntity.fields] }, "id is represented only"],
    ["reserved id column", { ...validEntity, fields: [{ name: "otherId", column: "id", codec: { kind: "scalar", type: "string" }, required: true }, ...validEntity.fields] }, "id is represented only"],
    ["required nullable", { ...validEntity, fields: [validEntity.fields[0], { ...validEntity.fields[1], required: true }] }, "requiredness does not match"],
    ["optional non-null", { ...validEntity, fields: [{ ...validEntity.fields[0], required: false }, validEntity.fields[1]] }, "requiredness does not match"],
    ["missing row field", { ...validEntity, codec: { ...validEntity.codec, fields: validEntity.codec.fields.filter((field) => field.name !== "title") } }, "row codec is missing field title"],
    ["extra row field", { ...validEntity, codec: { ...validEntity.codec, fields: [...validEntity.codec.fields, { name: "secret", codec: { kind: "scalar", type: "string" } }] } }, "row codec has undeclared field secret"],
    ["mismatched codec", { ...validEntity, fields: [{ ...validEntity.fields[0], codec: { kind: "scalar", type: "integer" } }, validEntity.fields[1]] }, "codec does not match its row codec"],
  ] as const)("rejects an entity plan with %s", (_name, candidate, message) => {
    const result = databaseEntityPlanSchema.safeParse(candidate);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => issue.message.includes(message))).toBe(true);
  });

  it("makes real SQLite adapter construction reject malformed entity and query row codecs", () => {
    const database = new DatabaseSync(":memory:");
    const manifest = {
      schemaVersion: 1 as const,
      applicationId: "app.boundary",
      persistenceId: "persistence.boundary",
      schemaFingerprint: "0000000000000000",
      dialect: "sqlite" as const,
      entities: [validEntity],
      queries: [],
      mutations: [],
      externFunctions: [],
    };
    try {
      expect(() => createSqliteDatabaseAdapter({ client: database, plan: {
        ...manifest,
        entities: [{ ...validEntity, codec: { kind: "scalar", type: "string" } }],
      } as never })).toThrow("row codec must be an object");
      expect(() => createSqliteDatabaseAdapter({ client: database, plan: {
        ...manifest,
        queries: [{ ...queryPlan("many"), resultCodec: { kind: "scalar", type: "string" } }],
      } as never })).toThrow("query row result codec must be an object");
    } finally {
      database.close();
    }
  });

  it.each([
    ["entities", "id"], ["entities", "sourceEntityId"], ["entities", "name"], ["entities", "table"],
    ["queries", "id"], ["queries", "sourceQueryId"], ["queries", "name"], ["queries", "statementName"],
    ["mutations", "id"], ["mutations", "sourceMutationId"], ["mutations", "name"],
    ["externFunctions", "id"], ["externFunctions", "sqlName"],
  ] as const)("rejects a duplicate manifest %s.%s at the second occurrence", (collection, property) => {
    const entity2 = { ...validEntity, id: "database-entity:other", sourceEntityId: "entity.other", name: "Other", table: "other" };
    const query1 = queryPlan("many");
    const query2 = { ...query1, id: "database-query:other", sourceQueryId: "query.other", name: "Other", statementName: "slopmissle_other" };
    const mutation1 = { id: "database-mutation:first", sourceMutationId: "mutation.first", name: "First", transactional: true as const, inputs: [], dependencies: [], steps: [] };
    const mutation2 = { ...mutation1, id: "database-mutation:second", sourceMutationId: "mutation.second", name: "Second" };
    const extern1 = { id: "extern.first", sqlName: "first_sql", purity: "pure" as const, determinism: "deterministic" as const };
    const extern2 = { ...extern1, id: "extern.second", sqlName: "second_sql" };
    const manifest = {
      schemaVersion: 1 as const, applicationId: "app.unique", persistenceId: "persistence.unique",
      schemaFingerprint: "0000000000000000", dialect: "sqlite" as const,
      entities: [validEntity, entity2], queries: [query1, query2], mutations: [mutation1, mutation2], externFunctions: [extern1, extern2],
    };
    const values = manifest[collection] as Array<Record<string, unknown>>;
    values[1] = { ...values[1], [property]: values[0]![property] };
    const result = databasePlanManifestSchema.safeParse(manifest);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
      path: [collection, 1, property],
      message: expect.stringContaining(`Duplicate database ${collection} ${property}`),
    }));
  });

  it.each([
    ["entities", "sourceEntityId"],
    ["queries", "sourceQueryId"],
    ["mutations", "sourceMutationId"],
  ] as const)("rejects a cross-field %s lookup collision", (collection, sourceProperty) => {
    const entity2 = { ...validEntity, id: "database-entity:other", sourceEntityId: "entity.other", name: "Other", table: "other" };
    const query1 = queryPlan("many");
    const query2 = { ...query1, id: "database-query:other", sourceQueryId: "query.other", name: "Other", statementName: "slopmissle_other" };
    const mutation1 = { id: "database-mutation:first", sourceMutationId: "mutation.first", name: "First", transactional: true as const, inputs: [], dependencies: [], steps: [] };
    const mutation2 = { ...mutation1, id: "database-mutation:second", sourceMutationId: "mutation.second", name: "Second" };
    const manifest = {
      schemaVersion: 1 as const, applicationId: "app.unique", persistenceId: "persistence.unique",
      schemaFingerprint: "0000000000000000", dialect: "sqlite" as const,
      entities: [validEntity, entity2], queries: [query1, query2], mutations: [mutation1, mutation2], externFunctions: [],
    };
    const values = manifest[collection] as Array<Record<string, unknown>>;
    values[1] = { ...values[1], name: values[0]![sourceProperty] };
    const result = databasePlanManifestSchema.safeParse(manifest);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
      path: [collection, 1, "name"],
      message: expect.stringContaining("Ambiguous database"),
    }));
  });

  it("prevents a real adapter from accepting ambiguous public lookup identifiers", () => {
    const database = new DatabaseSync(":memory:");
    try {
      expect(() => createSqliteDatabaseAdapter({ client: database, plan: {
        schemaVersion: 1, applicationId: "app.ambiguous", persistenceId: "persistence.ambiguous",
        schemaFingerprint: "0000000000000000", dialect: "sqlite", queries: [], mutations: [], externFunctions: [],
        entities: [validEntity, { ...validEntity, id: "database-entity:other", sourceEntityId: "entity.other", name: validEntity.sourceEntityId, table: "other" }],
      } as never })).toThrow("Ambiguous database entities lookup identifier");
    } finally {
      database.close();
    }
  });

  it("requires every mutation query step to resolve a manifest query lookup identifier", () => {
    const mutation = {
      id: "database-mutation:query", sourceMutationId: "mutation.query", name: "QueryMutation",
      transactional: true as const, inputs: [], dependencies: [],
      steps: [{ kind: "query" as const, location: "query", queryId: "query.missing", arguments: [] }],
    };
    const manifest = {
      schemaVersion: 1 as const, applicationId: "app.query", persistenceId: "persistence.query",
      schemaFingerprint: "0000000000000000", dialect: "sqlite" as const,
      entities: [], queries: [queryPlan("many")], mutations: [mutation], externFunctions: [],
    };
    const missing = databasePlanManifestSchema.safeParse(manifest);
    expect(missing.success).toBe(false);
    if (!missing.success) expect(missing.error.issues).toContainEqual(expect.objectContaining({
      path: ["mutations", 0, "steps", 0, "queryId"],
      message: "Mutation query step references unknown manifest query query.missing",
    }));
    expect(databasePlanManifestSchema.safeParse({
      ...manifest,
      mutations: [{ ...mutation, steps: [{ ...mutation.steps[0], queryId: "query.values" }] }],
    }).success).toBe(true);
    expect(databasePlanManifestSchema.safeParse({
      ...manifest,
      mutations: [{ ...mutation, steps: [{ ...mutation.steps[0], queryId: "Values" }] }],
    }).success).toBe(true);
    const database = new DatabaseSync(":memory:");
    try {
      expect(() => createSqliteDatabaseAdapter({ client: database, plan: manifest as never }))
        .toThrow("references unknown manifest query query.missing");
    } finally {
      database.close();
    }
  });

  it("closes mutation query arguments over target parameters while allowing omitted defaults", () => {
    const target = {
      ...queryPlan("many"),
      parameters: [
        { name: "required", index: 1, codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "optional", index: 2, codec: { kind: "scalar" as const, type: "integer" as const }, defaultValue: 10 },
      ],
    };
    const mutation = (arguments_: Array<{ parameter: string; source: "input"; name: string; path: string[] }>) => ({
      id: "database-mutation:query", sourceMutationId: "mutation.query", name: "QueryMutation",
      transactional: true as const,
      inputs: [
        { name: "required", index: 1, codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "other", index: 2, codec: { kind: "scalar" as const, type: "string" as const } },
      ], dependencies: [],
      steps: [{ kind: "query" as const, location: "query", queryId: target.sourceQueryId, arguments: arguments_ }],
    });
    const manifest = (arguments_: Parameters<typeof mutation>[0]) => ({
      schemaVersion: 1 as const, applicationId: "app.query", persistenceId: "persistence.query",
      schemaFingerprint: "0000000000000000", dialect: "sqlite" as const,
      entities: [], queries: [target], mutations: [mutation(arguments_)], externFunctions: [],
    });
    const valid = manifest([{ parameter: "required", source: "input", name: "required", path: [] }]);
    expect(databasePlanManifestSchema.safeParse(valid).success).toBe(true);
    const invalidArguments: Array<[Array<{ parameter: string; source: "input"; name: string; path: string[] }>, string]> = [
      [[], "missing required argument required"],
      [[{ parameter: "unknown", source: "input", name: "other", path: [] }], "unknown argument unknown"],
    ];
    for (const [arguments_, message] of invalidArguments) {
      const result = databasePlanManifestSchema.safeParse(manifest(arguments_));
      expect(result.success).toBe(false);
      if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
        path: ["mutations", 0, "steps", 0, "arguments"], message: `Mutation query step ${message}`,
      }));
    }
  });

  it.each([
    ["one", { kind: "scalar", type: "string" }],
    ["optionalOne", { kind: "scalar", type: "string" }],
    ["many", { kind: "scalar", type: "string" }],
    ["page", { kind: "scalar", type: "string" }],
  ] as const)("rejects a %s mutation-query assignment codec that is not cardinality-derived", (cardinality, wrongCodec) => {
    const target = queryPlan(cardinality);
    const mutation = {
      id: "database-mutation:query", sourceMutationId: "mutation.query", name: "QueryMutation",
      transactional: true as const, inputs: [], dependencies: [],
      steps: [{ kind: "query" as const, location: "query", queryId: target.sourceQueryId, arguments: [], assign: "rows", resultCodec: wrongCodec }],
    };
    const result = databasePlanManifestSchema.safeParse({
      schemaVersion: 1, applicationId: "app.query", persistenceId: "persistence.query",
      schemaFingerprint: "0000000000000000", dialect: "sqlite",
      entities: [], queries: [target], mutations: [mutation], externFunctions: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
      path: ["mutations", 0, "steps", 0, "resultCodec"],
      message: "Mutation query step assigned result codec does not match target query cardinality",
    }));
  });

  it("rejects duplicate authorization relationship ids at schema and execution boundaries", () => {
    const relationship = { id: "relationship.owner", fieldName: "owner", targetTable: "person", cardinality: "one" as const };
    const authorized = {
      ...queryPlan("many"),
      authorization: {
        id: "predicate.values", permissionId: "permission.read", permissionName: "Read",
        sourceAlias: "values", predicate: { kind: "constant" as const, value: true },
        relationships: [relationship, { ...relationship, fieldName: "reviewer" }],
      },
    };
    const parsed = databaseQueryPlanSchema.safeParse(authorized);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues).toContainEqual(expect.objectContaining({
      path: ["authorization", "relationships", 1, "id"],
      message: "Duplicate database authorization relationship id relationship.owner",
    }));
    expect(() => applyDatabaseAuthorization(authorized as DatabaseQueryPlan, {
      principal: { id: "user-1", roles: [] }, permission: "permission.read", predicate: null,
    }, { name: "sqlite", boolean: (value) => value ? "1" : "0", parameter: () => "?" }, 0))
      .toThrow("duplicate authorization relationship id relationship.owner");
  });
});

describe("database mutation row decoding", () => {
  it.each([
    ["sql", { kind: "sql", location: "sql", sql: "select ?, ?", parameters: [
      { index: 1, source: "input", name: "first", path: [] },
      { index: 1, source: "input", name: "second", path: [] },
    ] }, ["steps", 0, "parameters", 1, "index"]],
    ["assert", { kind: "assert", location: "assert", sql: "select ? as ok", parameters: [
      { index: 2, source: "input", name: "first", path: [] },
    ], message: "no" }, ["steps", 0, "parameters", 0, "index"]],
    ["return", { kind: "return", location: "return", sql: "select ? as value", parameters: [
      { index: 2, source: "input", name: "first", path: [] },
      { index: 1, source: "input", name: "second", path: [] },
    ], resultCodec: { kind: "scalar", type: "string" } }, ["steps", 0, "parameters", 0, "index"]],
    ["outbox", { kind: "outbox", location: "outbox", event: "Changed", maxAttempts: 3, fields: [{
      name: "value", sql: "select ? as value", parameters: [{ index: 3, source: "input", name: "first", path: [] }],
      resultCodec: { kind: "scalar", type: "string" },
    }] }, ["steps", 0, "fields", 0, "parameters", 0, "index"]],
  ] as const)("rejects non-unique or binding-inconsistent %s physical parameter indices", (_kind, step, path) => {
    const result = databaseMutationPlanSchema.safeParse({
      id: "database-mutation:bindings", sourceMutationId: "mutation.bindings", name: "Bindings",
      transactional: true, inputs: [
        { name: "first", index: 1, codec: { kind: "scalar", type: "string" } },
        { name: "second", index: 2, codec: { kind: "scalar", type: "string" } },
      ], dependencies: [],
      ...(step.kind === "return" ? { resultCodec: { kind: "scalar", type: "string" } } : {}),
      steps: [step],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({ path: [...path] }));
  });

  it("rejects duplicate query arguments and outbox field names at schema and direct execution boundaries", async () => {
    const queryStep = {
      kind: "query" as const, location: "query", queryId: "query.values", arguments: [
        { parameter: "value", source: "input" as const, name: "first", path: [] },
        { parameter: "value", source: "input" as const, name: "second", path: [] },
      ],
    };
    const outboxStep = {
      kind: "outbox" as const, location: "outbox", event: "Changed", maxAttempts: 3, fields: [
        { name: "value", sql: "select 1 as value", parameters: [], resultCodec: { kind: "scalar" as const, type: "integer" as const } },
        { name: "value", sql: "select 2 as value", parameters: [], resultCodec: { kind: "scalar" as const, type: "integer" as const } },
      ],
    };
    const base = {
      id: "database-mutation:duplicates", sourceMutationId: "mutation.duplicates", name: "Duplicates",
      transactional: true as const,
      inputs: [
        { name: "first", index: 1, codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "second", index: 2, codec: { kind: "scalar" as const, type: "string" as const } },
      ], dependencies: [],
    };
    const queryParsed = databaseMutationPlanSchema.safeParse({ ...base, steps: [queryStep] });
    expect(queryParsed.success).toBe(false);
    if (!queryParsed.success) expect(queryParsed.error.issues).toContainEqual(expect.objectContaining({
      path: ["steps", 0, "arguments", 1, "parameter"],
      message: "Duplicate mutation query argument parameter value",
    }));
    const outboxParsed = databaseMutationPlanSchema.safeParse({ ...base, steps: [outboxStep] });
    expect(outboxParsed.success).toBe(false);
    if (!outboxParsed.success) expect(outboxParsed.error.issues).toContainEqual(expect.objectContaining({
      path: ["steps", 0, "fields", 1, "name"],
      message: "Duplicate mutation outbox field name value",
    }));

    const runner = { all: vi.fn(), executeQuery: vi.fn(), generateId: vi.fn(), enqueueOutbox: vi.fn() };
    await expect(executeDatabaseMutationPlan({ ...base, steps: [queryStep] }, { first: "a", second: "b" }, "sqlite", runner))
      .rejects.toThrow("duplicate argument parameter value");
    await expect(executeDatabaseMutationPlan({ ...base, steps: [outboxStep] }, { first: "a", second: "b" }, "sqlite", runner))
      .rejects.toThrow("duplicate field name value");
    const badBindings = { ...base, steps: [{ kind: "sql" as const, location: "sql", sql: "select ?", parameters: [{ index: 2, source: "input" as const, name: "first", path: [] }] }] };
    await expect(executeDatabaseMutationPlan(badBindings, { first: "a", second: "b" }, "sqlite", runner))
      .rejects.toThrow("must use binding index 1; received 2");
    expect(runner.all).not.toHaveBeenCalled();
    expect(runner.executeQuery).not.toHaveBeenCalled();
    expect(runner.enqueueOutbox).not.toHaveBeenCalled();
  });

  it("validates resolved query invocation arguments and result shape before direct executor side effects", async () => {
    const target: DatabaseQueryPlan = {
      ...queryPlan("many"),
      parameters: [
        { name: "required", index: 1, codec: { kind: "scalar", type: "string" } },
        { name: "optional", index: 2, codec: { kind: "scalar", type: "integer" }, defaultValue: 10 },
      ],
    };
    const base: DatabaseMutationPlan = {
      id: "database-mutation:query-contract", sourceMutationId: "mutation.query-contract", name: "QueryContract",
      transactional: true, inputs: [{ name: "value", index: 1, codec: { kind: "scalar", type: "string" } }], dependencies: [], steps: [],
    };
    const runner = {
      all: vi.fn(), executeQuery: vi.fn(async () => []), generateId: vi.fn(),
      resolveQuery: vi.fn(() => target),
    };
    const step = (overrides: Record<string, unknown>) => ({
      kind: "query" as const, location: "query", queryId: target.sourceQueryId,
      arguments: [{ parameter: "required", source: "input" as const, name: "value", path: [] }],
      ...overrides,
    });
    for (const [candidate, message] of [
      [step({ arguments: [] }), "missing required argument required"],
      [step({ arguments: [{ parameter: "unknown", source: "input", name: "value", path: [] }] }), "unknown argument unknown"],
      [step({ assign: "rows", resultCodec: { kind: "scalar", type: "string" } }), "assigned result codec does not match"],
    ] as const) {
      await expect(executeDatabaseMutationPlan({ ...base, steps: [candidate] } as DatabaseMutationPlan, { value: "x" }, "sqlite", runner))
        .rejects.toThrow(message);
    }
    expect(runner.executeQuery).not.toHaveBeenCalled();
    expect(runner.all).not.toHaveBeenCalled();

    await expect(executeDatabaseMutationPlan({ ...base, steps: [step({})] }, { value: "x" }, "sqlite", runner)).resolves.toBeUndefined();
    expect(runner.executeQuery).toHaveBeenCalledWith(target.sourceQueryId, { required: "x" });
  });

  it("rejects malformed and identity-confused query resolvers before direct executor side effects", async () => {
    const target = queryPlan("many");
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:resolver", sourceMutationId: "mutation.resolver", name: "Resolver",
      transactional: true, inputs: [], dependencies: [],
      steps: [{ kind: "query", location: "query", queryId: target.sourceQueryId, arguments: [] }],
    };
    for (const [resolved, message] of [
      [{ ...target, resultCodec: { kind: "scalar", type: "string" } }, "resolved an invalid query plan"],
      [{ ...target, id: "database-query:other", sourceQueryId: "query.other", name: "Other", statementName: "slopmissle_other" }, "resolver returned mismatched query query.other"],
    ] as const) {
      const runner = { all: vi.fn(), executeQuery: vi.fn(), generateId: vi.fn(), resolveQuery: vi.fn(() => resolved as never) };
      await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner)).rejects.toThrow(message);
      expect(runner.all).not.toHaveBeenCalled();
      expect(runner.executeQuery).not.toHaveBeenCalled();
      expect(runner.generateId).not.toHaveBeenCalled();
    }
  });

  it("decodes a SQLite union assignment as a row before resolving a second-step local binding", async () => {
    const database = new DatabaseSync(":memory:");
    database.exec("create table records (payload text not null); insert into records values ('\"123\"');");
    const union: DatabaseValueCodec = {
      kind: "union",
      members: [{ kind: "scalar", type: "integer" }, { kind: "scalar", type: "string" }],
    };
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:copy-payload",
      sourceMutationId: "mutation.copy-payload",
      name: "CopyPayload",
      transactional: true,
      inputs: [],
      resultCodec: union,
      steps: [
        {
          kind: "sql",
          location: "load payload",
          sql: "select payload from records",
          parameters: [],
          assign: "loaded",
          resultCodec: { kind: "object", fields: [{ name: "payload", codec: union }] },
          resultShape: "row",
        },
        {
          kind: "return",
          location: "return payload",
          sql: "select ? as value",
          parameters: [{ index: 1, source: "local", name: "loaded", path: ["payload"] }],
          resultCodec: union,
        },
      ],
      dependencies: [],
    };
    const calls: unknown[][] = [];
    try {
      const result = await executeDatabaseMutationPlan(plan, {}, "sqlite", {
        all: vi.fn(async (sql: string, values: unknown[]) => {
          calls.push(values);
          const sqlValues = values.map((value) => {
            if (typeof value !== "string") throw new TypeError("Test query expected string SQL bindings");
            return value;
          });
          return database.prepare(sql).all(...sqlValues) as Array<Record<string, unknown>>;
        }),
        executeQuery: vi.fn(),
        generateId: vi.fn(() => "generated-id"),
      });
      expect(result).toBe("123");
      expect(calls).toEqual([[], ['"123"']]);
    } finally {
      database.close();
    }
  });

  it("decodes an object-returning SQL extern from the value column rather than treating it as a row", async () => {
    const database = new DatabaseSync(":memory:");
    const resultCodec: DatabaseValueCodec = {
      kind: "object",
      fields: [{ name: "normalized", codec: { kind: "scalar", type: "string" } }],
    };
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:extern-object",
      sourceMutationId: "mutation.extern-object",
      name: "ExternObject",
      transactional: true,
      inputs: [],
      resultCodec: { kind: "scalar", type: "string" },
      steps: [
        {
          kind: "sql",
          location: "extern result",
          sql: `select '{"normalized":"ready"}' as value`,
          parameters: [],
          assign: "external",
          resultCodec,
          resultShape: "value",
        },
        {
          kind: "return",
          location: "return extern field",
          sql: "select ? as value",
          parameters: [{ index: 1, source: "local", name: "external", path: ["normalized"] }],
          resultCodec: { kind: "scalar", type: "string" },
        },
      ],
      dependencies: [],
    };
    try {
      await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", {
        all: async (sql, values) => database.prepare(sql).all(...values.map((value) => {
          if (typeof value !== "string") throw new TypeError("Test query expected string SQL bindings");
          return value;
        })) as Array<Record<string, unknown>>,
        executeQuery: vi.fn(),
        generateId: vi.fn(() => "generated-id"),
      })).resolves.toBe("ready");
    } finally {
      database.close();
    }
  });

  it("requires explicit and coherent result representations for SQL steps", () => {
    const base = {
      id: "database-mutation:invalid-shape",
      sourceMutationId: "mutation.invalid-shape",
      name: "InvalidShape",
      transactional: true,
      inputs: [],
      dependencies: [],
    };
    const missing = databaseMutationPlanSchema.safeParse({
      ...base,
      steps: [{ kind: "sql", location: "missing", sql: "select 1 as value", parameters: [], assign: "result", resultCodec: { kind: "scalar", type: "integer" } }],
    });
    expect(missing.success).toBe(false);
    if (!missing.success) expect(missing.error.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ message: "SQL mutation step with a result codec requires an explicit result shape", path: ["steps", 0, "resultShape"] }),
    ]));
    const orphan = databaseMutationPlanSchema.safeParse({
      ...base,
      steps: [{ kind: "sql", location: "orphan", sql: "delete from records", parameters: [], resultShape: "row" }],
    });
    expect(orphan.success).toBe(false);
    const scalarRow = databaseMutationPlanSchema.safeParse({
      ...base,
      steps: [{ kind: "sql", location: "scalar row", sql: "select 1 as value", parameters: [], assign: "result", resultShape: "row", resultCodec: { kind: "scalar", type: "integer" } }],
    });
    expect(scalarRow.success).toBe(false);
    if (!scalarRow.success) expect(scalarRow.error.issues).toContainEqual(expect.objectContaining({
      message: "SQL mutation row result shape requires an object codec",
      path: ["steps", 0, "resultCodec"],
    }));
  });

  it("rejects duplicate mutation input names and indices at schema and execution boundaries", async () => {
    const duplicate = {
      id: "database-mutation:duplicate-inputs",
      sourceMutationId: "mutation.duplicate-inputs",
      name: "DuplicateInputs",
      transactional: true as const,
      inputs: [
        { name: "value", index: 1, codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "value", index: 2, codec: { kind: "scalar" as const, type: "string" as const } },
        { name: "other", index: 1, codec: { kind: "scalar" as const, type: "string" as const } },
      ],
      dependencies: [],
      steps: [],
    };
    const parsed = databaseMutationPlanSchema.safeParse(duplicate);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(parsed.error.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ message: "Duplicate database mutation input name value", path: ["inputs", 1, "name"] }),
      expect.objectContaining({ message: "Duplicate database mutation input index 1", path: ["inputs", 2, "index"] }),
    ]));
    await expect(executeDatabaseMutationPlan(duplicate as DatabaseMutationPlan, { value: "x", other: "y" }, "sqlite", {
      all: vi.fn(), executeQuery: vi.fn(), generateId: vi.fn(),
    })).rejects.toThrow("duplicate input name value");
  });

  it("normalizes declared inputs and encodes nested path values for their derived codecs", async () => {
    const configCodec: DatabaseValueCodec = {
      kind: "object",
      fields: [
        { name: "enabled", codec: { kind: "scalar", type: "boolean" } },
        { name: "metadata", codec: { kind: "object", fields: [{ name: "tag", codec: { kind: "scalar", type: "string" } }] } },
      ],
    };
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:normalized-input",
      sourceMutationId: "mutation.normalized-input",
      name: "NormalizedInput",
      transactional: true,
      inputs: [{ name: "config", index: 1, codec: configCodec }],
      resultCodec: configCodec,
      dependencies: [],
      steps: [{
        kind: "return",
        location: "return config",
        sql: "select ?1 as value",
        parameters: [{ index: 1, source: "input", name: "config", path: [] }],
        resultCodec: configCodec,
      }],
    };
    const calls: unknown[][] = [];
    const result = await executeDatabaseMutationPlan(plan, {
      config: { enabled: true, metadata: { tag: "safe", secret: "strip" }, secret: "strip" },
    }, "sqlite", {
      all: vi.fn(async (_sql, values) => {
        calls.push([...values]);
        return [{ value: values[0] }];
      }),
      executeQuery: vi.fn(),
      generateId: vi.fn(),
    });
    expect(calls).toEqual([['{"enabled":true,"metadata":{"tag":"safe"}}']]);
    expect(result).toEqual({ enabled: true, metadata: { tag: "safe" } });

    const booleanPlan: DatabaseMutationPlan = {
      ...plan,
      resultCodec: { kind: "scalar", type: "boolean" },
      steps: [{
        kind: "return",
        location: "return enabled",
        sql: "select ?1 as value",
        parameters: [{ index: 1, source: "input", name: "config", path: ["enabled"] }],
        resultCodec: { kind: "scalar", type: "boolean" },
      }],
    };
    await expect(executeDatabaseMutationPlan(booleanPlan, { config: { enabled: true, metadata: { tag: "safe" } } }, "sqlite", {
      all: vi.fn(async (_sql, values) => [{ value: values[0] }]), executeQuery: vi.fn(), generateId: vi.fn(),
    })).resolves.toBe(true);
  });

  it("rejects missing, unknown, inherited, and invalid raw mutation inputs before SQL", async () => {
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:input-boundary",
      sourceMutationId: "mutation.input-boundary",
      name: "InputBoundary",
      transactional: true,
      inputs: [{ name: "count", index: 1, codec: { kind: "scalar", type: "integer" } }],
      dependencies: [],
      steps: [],
    };
    const runner = { all: vi.fn(), executeQuery: vi.fn(), generateId: vi.fn() };
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", runner)).rejects.toThrow("Missing mutation input value count");
    await expect(executeDatabaseMutationPlan(plan, { count: 1, extra: true }, "sqlite", runner)).rejects.toThrow("received unknown input extra");
    await expect(executeDatabaseMutationPlan(plan, { count: "1" }, "sqlite", runner)).rejects.toThrow("not a valid integer");
    await expect(executeDatabaseMutationPlan(plan, Object.create({ count: 1 }) as Record<string, unknown>, "sqlite", runner)).rejects.toThrow("input must be a plain object");
    expect(runner.all).not.toHaveBeenCalled();
  });

  it.each([
    ["missing return", { resultCodec: { kind: "scalar", type: "string" }, steps: [] }, "requires exactly one return step"],
    ["return without declaration", { steps: [{ kind: "return", location: "return", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } }] }, "without a declared result cannot contain a return"],
    ["mismatched return", { resultCodec: { kind: "scalar", type: "integer" }, steps: [{ kind: "return", location: "return", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } }] }, "must exactly match"],
    ["multiple returns", { resultCodec: { kind: "scalar", type: "string" }, steps: [
      { kind: "return", location: "first", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } },
      { kind: "return", location: "second", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } },
    ] }, "requires exactly one return step"],
    ["nonterminal return", { resultCodec: { kind: "scalar", type: "string" }, steps: [
      { kind: "return", location: "return", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } },
      { kind: "sql", location: "unreachable", sql: "delete from records", parameters: [] },
    ] }, "must be terminal"],
  ] as const)("rejects mutation result closure violation: %s", (_name, shape, message) => {
    const result = databaseMutationPlanSchema.safeParse({
      id: "database-mutation:closure", sourceMutationId: "mutation.closure", name: "Closure",
      transactional: true, inputs: [], dependencies: [], ...shape,
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => issue.message.includes(message))).toBe(true);
  });

  it("enforces mutation result closure before direct executor SQL", async () => {
    const runner = { all: vi.fn(), executeQuery: vi.fn(), generateId: vi.fn() };
    const invalid = {
      id: "database-mutation:closure", sourceMutationId: "mutation.closure", name: "Closure",
      transactional: true as const, inputs: [], dependencies: [], resultCodec: { kind: "scalar" as const, type: "integer" as const },
      steps: [{ kind: "return" as const, location: "return", sql: "select 'x' as value", parameters: [], resultCodec: { kind: "scalar" as const, type: "string" as const } }],
    };
    await expect(executeDatabaseMutationPlan(invalid, {}, "sqlite", runner)).rejects.toThrow("return codec does not match");
    expect(runner.all).not.toHaveBeenCalled();
  });

  it("compares direct executor codecs structurally rather than by object key insertion order", async () => {
    const plan: DatabaseMutationPlan = {
      id: "database-mutation:ordered-codec", sourceMutationId: "mutation.ordered-codec", name: "OrderedCodec",
      transactional: true, inputs: [], dependencies: [],
      resultCodec: { type: "string", kind: "scalar" },
      steps: [{ kind: "return", location: "return", sql: "select 'ok' as value", parameters: [], resultCodec: { kind: "scalar", type: "string" } }],
    };
    await expect(executeDatabaseMutationPlan(plan, {}, "sqlite", {
      all: vi.fn(async () => [{ value: "ok" }]), executeQuery: vi.fn(), generateId: vi.fn(),
    })).resolves.toBe("ok");
  });
});

const queryPlan = (
  cardinality: DatabaseQueryPlan["cardinality"],
  page?: DatabaseQueryPlan["page"],
): DatabaseQueryPlan => ({
  id: "database-query:values",
  sourceQueryId: "query.values",
  name: "Values",
  sql: "select value from values",
  parameters: [],
  cardinality,
  resultCodec: { kind: "object", fields: [{ name: "value", codec: { kind: "scalar", type: "integer" } }] },
  dependencies: [],
  statementName: "slopmissle_values",
  ...(cardinality === "page" ? { page: page ?? { literalLimit: 100 } } : page ? { page } : {}),
});

describe("database query materialization contracts", () => {
  const rows = [{ value: 1 }, { value: 2 }, { value: 3 }];

  it("enforces one and optional-one cardinality", () => {
    expect(materializeDatabaseQueryResult(queryPlan("one"), [rows[0]!], {}, "sqlite")).toEqual({ value: 1 });
    expect(() => materializeDatabaseQueryResult(queryPlan("one"), [], {}, "sqlite")).toThrow("expected exactly one row, received 0");
    expect(() => materializeDatabaseQueryResult(queryPlan("one"), rows.slice(0, 2), {}, "sqlite")).toThrow("expected exactly one row, received 2");
    expect(materializeDatabaseQueryResult(queryPlan("optionalOne"), [], {}, "sqlite")).toBeNull();
    expect(materializeDatabaseQueryResult(queryPlan("optionalOne"), [rows[0]!], {}, "sqlite")).toEqual({ value: 1 });
    expect(() => materializeDatabaseQueryResult(queryPlan("optionalOne"), rows.slice(0, 2), {}, "sqlite")).toThrow("expected at most one row, received 2");
  });

  it("materializes many and page cardinalities with explicit literal and parameter pagination", () => {
    expect(materializeDatabaseQueryResult(queryPlan("many"), rows, {}, "postgres")).toEqual(rows);
    expect(materializeDatabaseQueryResult(queryPlan("page", { literalLimit: 2, literalOffset: 4 }), rows, {}, "postgres")).toEqual({
      items: rows.slice(0, 2), pageInfo: { limit: 2, offset: 4, hasMore: true },
    });
    expect(materializeDatabaseQueryResult(queryPlan("page", { limitParameter: "take", offsetParameter: "skip" }), rows, { take: 1, skip: 2 }, "postgres")).toEqual({
      items: rows.slice(0, 1), pageInfo: { limit: 1, offset: 2, hasMore: true },
    });
  });

  it.each([
    ["missing limit", { limitParameter: "take" }, {}, "requires page limit parameter take"],
    ["missing offset", { offsetParameter: "skip" }, {}, "requires page offset parameter skip"],
    ["zero limit", { limitParameter: "take" }, { take: 0 }, "page limit must be a positive integer"],
    ["negative limit", { limitParameter: "take" }, { take: -1 }, "page limit must be a positive integer"],
    ["fractional limit", { limitParameter: "take" }, { take: 1.5 }, "page limit must be a positive integer"],
    ["string limit", { limitParameter: "take" }, { take: "1" }, "page limit must be a positive integer"],
    ["infinite limit", { limitParameter: "take" }, { take: Number.POSITIVE_INFINITY }, "page limit must be a positive integer"],
    ["negative offset", { offsetParameter: "skip" }, { skip: -1 }, "page offset must be a nonnegative integer"],
    ["fractional offset", { offsetParameter: "skip" }, { skip: 1.5 }, "page offset must be a nonnegative integer"],
    ["string offset", { offsetParameter: "skip" }, { skip: "1" }, "page offset must be a nonnegative integer"],
    ["NaN offset", { offsetParameter: "skip" }, { skip: Number.NaN }, "page offset must be a nonnegative integer"],
  ] as const)("rejects %s pagination", (_name, page, parameters, message) => {
    expect(() => materializeDatabaseQueryResult(queryPlan("page", page), rows, parameters, "postgres"))
      .toThrow(message);
  });

  it("does not accept inherited pagination parameters or invalid literals", () => {
    const inherited = Object.create({ take: 1 }) as Record<string, unknown>;
    expect(() => materializeDatabaseQueryResult(queryPlan("page", { limitParameter: "take" }), rows, inherited, "postgres"))
      .toThrow("requires page limit parameter take");
    expect(() => materializeDatabaseQueryResult(
      queryPlan("page", { literalLimit: 0 } as DatabaseQueryPlan["page"]),
      rows,
      {},
      "postgres",
    )).toThrow("page limit must be a positive integer");
  });

  it.each([
    ["missing page metadata", { ...queryPlan("many"), cardinality: "page", page: undefined }, "requires page metadata"],
    ["missing limit", { ...queryPlan("many"), cardinality: "page", page: {} }, "exactly one limit source"],
    ["two limits", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take", literalLimit: 2 }, parameters: [{ name: "take", index: 1, codec: { kind: "scalar", type: "integer" } }] }, "exactly one limit source"],
    ["two offsets", { ...queryPlan("many"), cardinality: "page", page: { literalLimit: 2, offsetParameter: "skip", literalOffset: 0 }, parameters: [{ name: "skip", index: 1, codec: { kind: "scalar", type: "integer" } }] }, "at most one offset source"],
    ["unknown limit parameter", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" } }, "Unknown page limit parameter take"],
    ["unknown offset parameter", { ...queryPlan("many"), cardinality: "page", page: { literalLimit: 2, offsetParameter: "skip" } }, "Unknown page offset parameter skip"],
    ["string limit parameter", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "scalar", type: "string" } }] }, "Page limit parameter take must use an integer-compatible codec"],
    ["decimal offset parameter", { ...queryPlan("many"), cardinality: "page", page: { literalLimit: 2, offsetParameter: "skip" }, parameters: [{ name: "skip", index: 1, codec: { kind: "scalar", type: "decimal" } }] }, "Page offset parameter skip must use an integer-compatible codec"],
    ["JSON union limit parameter", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "union", members: [{ kind: "scalar", type: "integer" }, { kind: "literal", value: null }] } }] }, "Page limit parameter take must use an integer-compatible codec"],
    ["zero literal limit parameter", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "literal", value: 0 } }] }, "Page limit parameter take must use an integer-compatible codec"],
    ["negative literal offset parameter", { ...queryPlan("many"), cardinality: "page", page: { literalLimit: 2, offsetParameter: "skip" }, parameters: [{ name: "skip", index: 1, codec: { kind: "literal", value: -1 } }] }, "Page offset parameter skip must use an integer-compatible codec"],
    ["zero limit default", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "scalar", type: "integer" }, defaultValue: 0 }] }, "Page limit parameter take default must be a positive integer"],
    ["negative offset default", { ...queryPlan("many"), cardinality: "page", page: { literalLimit: 2, offsetParameter: "skip" }, parameters: [{ name: "skip", index: 1, codec: { kind: "scalar", type: "integer" }, defaultValue: -1 }] }, "Page offset parameter skip default must be a nonnegative integer"],
    ["null limit default", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "nullable", value: { kind: "scalar", type: "integer" } }, defaultValue: null }] }, "Page limit parameter take default must be a positive integer"],
    ["literal limit default mismatches codec", { ...queryPlan("many"), cardinality: "page", page: { limitParameter: "take" }, parameters: [{ name: "take", index: 1, codec: { kind: "literal", value: 1 }, defaultValue: 2 }] }, "Database parameter default does not match its codec"],
    ["page metadata on many", { ...queryPlan("many"), page: { literalLimit: 2 } }, "Only page-cardinality queries"],
  ] as const)("rejects query-plan pagination invariant: %s", (_name, candidate, message) => {
    const result = databaseQueryPlanSchema.safeParse(candidate);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((issue) => issue.message.includes(message))).toBe(true);
  });

  it("accepts exactly one limit source, an optional single offset source, and declared parameters", () => {
    const literal = databaseQueryPlanSchema.parse(queryPlan("page", { literalLimit: 2, literalOffset: 0 }));
    const parameterized = databaseQueryPlanSchema.parse({
      ...queryPlan("page", { limitParameter: "take", offsetParameter: "skip" }),
      parameters: [
        { name: "take", index: 1, codec: { kind: "scalar", type: "integer" }, defaultValue: 1 },
        { name: "skip", index: 2, codec: { kind: "scalar", type: "integer" }, defaultValue: 0 },
      ],
    });
    expect(literal.page).toEqual({ literalLimit: 2, literalOffset: 0 });
    expect(parameterized.page).toEqual({ limitParameter: "take", offsetParameter: "skip" });
    expect(parameterized.parameters.map((parameter) => parameter.defaultValue)).toEqual([1, 0]);
  });

  it("rejects duplicate query parameter names and indices at their exact locations", () => {
    const result = databaseQueryPlanSchema.safeParse({
      ...queryPlan("many"),
      parameters: [
        { name: "value", index: 1, codec: { kind: "scalar", type: "integer" } },
        { name: "value", index: 2, codec: { kind: "scalar", type: "integer" } },
        { name: "other", index: 1, codec: { kind: "scalar", type: "integer" } },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ message: "Duplicate database query parameter name value", path: ["parameters", 1, "name"] }),
        expect.objectContaining({ message: "Duplicate database query parameter index 1", path: ["parameters", 2, "index"] }),
      ]));
    }
  });

  it("preserves scalar query defaults through plan parsing and serialization", () => {
    const manifest = parseDatabasePlanManifest({
      schemaVersion: 1,
      applicationId: "app.codec",
      persistenceId: "persistence.codec",
      schemaFingerprint: "0000000000000000",
      dialect: "sqlite",
      entities: [],
      queries: [{ ...queryPlan("many"), parameters: [{ name: "limit", index: 1, codec: { kind: "nullable", value: { kind: "scalar", type: "integer" } }, defaultValue: null }] }],
      mutations: [],
      externFunctions: [],
    });
    expect(manifest.queries[0]?.parameters[0]?.defaultValue).toBeNull();
    expect(parseDatabasePlanManifest(JSON.parse(serializeDatabasePlanManifest(manifest)))).toEqual(manifest);
    expect(() => parseDatabasePlanManifest({
      ...manifest,
      queries: [{ ...manifest.queries[0], parameters: [{ ...manifest.queries[0]!.parameters[0], defaultValue: { invalid: true } }] }],
    })).toThrow();
  });

  it.each([
    ["literal mismatch", { kind: "literal", value: 1 }, 2],
    ["integer mismatch", { kind: "scalar", type: "integer" }, "2"],
    ["string mismatch", { kind: "scalar", type: "string" }, 2],
    ["boolean mismatch", { kind: "scalar", type: "boolean" }, 1],
    ["date mismatch", { kind: "scalar", type: "date" }, "2026-02-30"],
    ["union mismatch", { kind: "union", members: [{ kind: "literal", value: "one" }, { kind: "literal", value: "two" }] }, "three"],
  ] as const)("rejects a database parameter default with a %s", (_name, codec, defaultValue) => {
    const result = databaseQueryPlanSchema.safeParse({
      ...queryPlan("many"),
      parameters: [{ name: "value", index: 1, codec, defaultValue }],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
      message: expect.stringContaining("Database parameter default does not match its codec"),
      path: ["parameters", 0, "defaultValue"],
    }));
  });

  it("applies codec validation to mutation input defaults through the shared parameter schema", () => {
    const result = databaseMutationPlanSchema.safeParse({
      id: "database-mutation:bad-default",
      sourceMutationId: "mutation.bad-default",
      name: "BadDefault",
      transactional: true,
      inputs: [{ name: "mode", index: 1, codec: { kind: "literal", value: 1 }, defaultValue: 2 }],
      dependencies: [],
      steps: [],
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues).toContainEqual(expect.objectContaining({
      path: ["inputs", 0, "defaultValue"],
    }));
  });
});

describe("database authorization SQL and remaining codec boundaries", () => {
  const dialect = {
    name: "postgres" as const,
    boolean: (value: boolean) => value ? "true" : "false",
    parameter: (index: number) => `$${index}`,
  };
  const authorization = {
    principal: {
      id: "user-1",
      roles: ["Member"],
      memberships: [{ role: "Editor", resourceId: "project-1" }],
      tags: ["trusted"],
      label: "trusted-member",
    },
    permission: "permission.read",
    predicate: { id: "predicate.read" },
  };
  const plan = (predicate: AuthorizationPredicate, sql = 'select * from "resource" as "resource"') => ({
    ...queryPlan("many"),
    sql,
    authorization: {
      id: "predicate.read",
      permissionId: "permission.read",
      permissionName: "Read",
      sourceAlias: "resource",
      predicate,
      relationships: [{
        id: "relationship.owner",
        fieldName: "ownerId",
        targetTable: "person",
        cardinality: "one" as const,
      }],
    },
  });
  const expression = (value: unknown, sql?: string) => applyDatabaseAuthorization(
    plan({ kind: "expression", expression: value } as AuthorizationPredicate, sql),
    authorization,
    dialect,
    2,
  );

  it("rejects missing or mismatched authorization envelopes", () => {
    expect(applyDatabaseAuthorization(queryPlan("many"), undefined, dialect, 0)).toEqual({
      sql: queryPlan("many").sql,
      values: [],
    });
    expect(() => applyDatabaseAuthorization(plan({ kind: "constant", value: true }), undefined, dialect, 0))
      .toThrow("requires database authorization");
    expect(() => applyDatabaseAuthorization(plan({ kind: "constant", value: true }), {
      ...authorization, permission: "permission.other",
    }, dialect, 0)).toThrow("permission does not match");
    expect(() => applyDatabaseAuthorization(plan({ kind: "constant", value: true }), {
      ...authorization, predicate: { id: "predicate.other" },
    }, dialect, 0)).toThrow("predicate does not match");
    for (const predicate of [{}, null, "predicate.read", Object.create({ id: "predicate.read" })] as unknown[]) {
      expect(() => applyDatabaseAuthorization(plan({ kind: "constant", value: true }), {
        ...authorization, predicate,
      }, dialect, 0)).toThrow("predicate does not match");
    }
    let getterReads = 0;
    const accessor = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(accessor, "id", { enumerable: true, get() { getterReads += 1; return "predicate.read"; } });
    expect(() => applyDatabaseAuthorization(plan({ kind: "constant", value: true }), {
      ...authorization, predicate: accessor,
    }, dialect, 0)).toThrow("predicate does not match");
    expect(getterReads).toBe(0);
  });

  it("lowers expression variants, strict nulls, collections, and clause placement", () => {
    expect(expression({ kind: "literal", value: true })).toMatchObject({ values: [true] });
    expect(expression({ kind: "path", root: "resource", segments: ["ownerId"] }).sql).toContain('"resource"."owner_id"');
    expect(expression({ kind: "path", root: "principal", segments: ["id"] })).toMatchObject({ values: ["user-1"] });
    expect(() => expression({ kind: "path", root: "context", segments: ["tenant"] }))
      .toThrow("Authorization context path context cannot be lowered");
    expect(() => expression({ kind: "path", root: "resource", segments: ["owner", "id"] }))
      .toThrow("Nested resource authorization paths");
    expect(() => expression({ kind: "binary", operator: "append", left: { kind: "literal", value: "a" }, right: { kind: "literal", value: "b" } }))
      .toThrow("operator append cannot be lowered");

    for (const operator of ["contains", "has"] as const) {
      expect(expression({
        kind: "binary", operator,
        left: { kind: "path", root: "principal", segments: ["tags"] },
        right: { kind: "literal", value: "trusted" },
      })).toMatchObject({ values: [true] });
      expect(expression({
        kind: "binary", operator,
        left: { kind: "path", root: "principal", segments: ["label"] },
        right: { kind: "path", root: "principal", segments: ["roles", "0"] },
      })).toMatchObject({ values: [false] });
      expect(() => expression({
        kind: "binary", operator,
        left: { kind: "path", root: "principal", segments: ["tags"] },
        right: { kind: "path", root: "resource", segments: ["id"] },
      })).toThrow("non-contextual member");
    }

    for (const operator of ["==", "!="] as const) {
      expect(expression({ kind: "binary", operator, left: { kind: "path", root: "resource", segments: ["deletedAt"] }, right: { kind: "literal", value: null } }).sql)
        .toContain(operator === "!=" ? "is not null" : "is null");
      expect(expression({ kind: "binary", operator, left: { kind: "literal", value: null }, right: { kind: "path", root: "resource", segments: ["deletedAt"] } }).sql)
        .toContain(operator === "!=" ? "is not null" : "is null");
    }
    expect(() => expression({ kind: "binary", operator: "has", left: { kind: "path", root: "resource", segments: ["tags"] }, right: { kind: "literal", value: "x" } }))
      .toThrow("operator has cannot be lowered");
    expect(expression({ kind: "binary", operator: "contains", left: { kind: "path", root: "resource", segments: ["name"] }, right: { kind: "literal", value: "Ada" } }).sql)
      .toContain(" like ");
    for (const operator of ["or", "and", "==", "!=", "<", "<=", ">", ">=", "+", "-", "*", "/"] as const) {
      expect(expression({ kind: "binary", operator, left: { kind: "literal", value: 2 }, right: { kind: "literal", value: 1 } }).sql)
        .toContain("where");
    }
    expect(expression({ kind: "unary", operator: "not", operand: { kind: "literal", value: false } }).sql).toContain("not");
    expect(expression({ kind: "unary", operator: "negate", operand: { kind: "literal", value: 1 } }).sql).toContain("(-");
    expect(expression({ kind: "conditional", condition: { kind: "literal", value: true }, whenTrue: { kind: "literal", value: 1 }, whenFalse: { kind: "literal", value: 0 } }).sql)
      .toContain("case when");
    expect(() => expression({ kind: "list", items: [] })).toThrow("expression list cannot be lowered");
    expect(expression({ kind: "literal", value: true }, 'select * from "resource" as "resource"\nwhere "active" = true\norder by "id";').sql)
      .toContain('where "active" = true and $3\norder by');
  });

  it("lowers authorization predicate variants and relationship errors", () => {
    for (const predicate of [
      { kind: "constant", value: true },
      { kind: "constant", value: false },
      { kind: "not", predicate: { kind: "constant", value: false } },
      { kind: "all", predicates: [] },
      { kind: "any", predicates: [] },
      { kind: "all", predicates: [{ kind: "constant", value: true }, { kind: "constant", value: false }] },
      { kind: "any", predicates: [{ kind: "constant", value: true }, { kind: "constant", value: false }] },
      { kind: "scopedRole", roleName: "Missing", fieldName: "ownerId" },
      { kind: "scopedRole", roleName: "Editor", fieldName: "ownerId" },
    ] as AuthorizationPredicate[]) {
      expect(applyDatabaseAuthorization(plan(predicate), authorization, dialect, 0).sql).toContain("where");
    }
    const related: AuthorizationPredicate = {
      kind: "related", relationshipId: "relationship.owner",
      predicate: { kind: "constant", value: true },
    };
    expect(applyDatabaseAuthorization(plan(related), authorization, dialect, 0).sql).toContain("exists (select 1");
    expect(() => applyDatabaseAuthorization(plan({ ...related, relationshipId: "relationship.missing" }), authorization, dialect, 0))
      .toThrow("has no planned SQL relationship");
    const onePlan = plan(related);
    const manyPlan = {
      ...onePlan,
      authorization: {
        ...onePlan.authorization,
        relationships: [{ ...onePlan.authorization.relationships[0]!, cardinality: "many" as const }],
      },
    } as DatabaseQueryPlan;
    expect(() => applyDatabaseAuthorization(manyPlan, authorization, dialect, 0)).toThrow("unsupported many cardinality");
    expect(() => applyDatabaseAuthorization(plan({ kind: "owner", fieldName: "ownerId" } as unknown as AuthorizationPredicate), authorization, dialect, 0))
      .toThrow("predicate owner cannot be lowered");
  });

  it("covers temporal, missing-field, odd-path, and malformed-union codec failures", () => {
    expect(() => encodeDatabaseValue("2026-08-09", { kind: "scalar", type: "timestamp" }, "postgres"))
      .toThrow("RFC 3339");
    expect(() => encodeDatabaseValue({}, { kind: "object", fields: [{ name: "odd-name", codec: { kind: "scalar", type: "string" } }] }, "postgres"))
      .toThrow('$["odd-name"] is missing');
    expect(() => decodeDatabaseValue("not-json", { kind: "union", members: [{ kind: "literal", value: 1 }, { kind: "literal", value: 2 }] }, "sqlite"))
      .toThrow("malformed union JSON");
    expect(decodeDatabaseValue(1, { kind: "literal", value: 1 }, "postgres")).toBe(1);
    expect(() => decodeDatabaseValue({}, { kind: "scalar", type: "date" }, "postgres")).toThrow("not date");
    expect(() => decodeDatabaseValue("2026-02-30", { kind: "scalar", type: "date" }, "postgres")).toThrow("calendar date");
    expect(() => decodeDatabaseValue("2026-08-09", { kind: "scalar", type: "timestamp" }, "postgres")).toThrow("RFC 3339");
  });

  it("derives every mutation-query cardinality codec and nested provider dependency", () => {
    const application = compile(`app QueryMutations
entity Item { name: string required }
persistence Main { stores Item consistency transactional }
query One(id:string): one<object { name:string }> { from Item as item where item.id == id select { name:item.name } }
query Optional(id:string): optionalOne<object { name:string }> { from Item as item where item.id == id select { name:item.name } }
query Many(id:string): many<object { name:string }> { from Item as item where item.id == id select { name:item.name } }
query Page(id:string): page<object { name:string }> { from Item as item where item.id == id limit 10 select { name:item.name } }
mutation UseOne(id:string) { transaction { let value = query One(id) } }
mutation UseOptional(id:string) { transaction { let value = query Optional(id) } }
mutation UseMany(id:string) { transaction { let value = query Many(id) } }
mutation UsePage(id:string) { transaction { let value = query Page(id) } }
target Local { persistence Main dialect sqlite }`);
    const query = application.nodes.find((node) => node.kind === "query" && node.name === "One")!;
    const integerType = { kind: "primitive" as const, name: "integer" as const };
    const literal = { kind: "literal" as const, value: 1, valueType: integerType };
    const collection = { kind: "list" as const, items: [literal], valueType: { kind: "list" as const, item: integerType } };
    application.provider!.expressions.push(
      {
        ownerId: query.id, ownerKind: "query", location: "coverage.project", dependencies: [], requirements: [],
        expression: { kind: "project", collection, member: "value", nulls: "preserve", valueType: collection.valueType },
      },
      {
        ownerId: query.id, ownerKind: "query", location: "coverage.conditional", dependencies: [], requirements: [],
        expression: {
          kind: "conditional", condition: { kind: "literal", value: true, valueType: { kind: "primitive", name: "boolean" } },
          whenTrue: literal, whenFalse: literal, valueType: integerType,
        },
      },
      {
        ownerId: query.id, ownerKind: "query", location: "coverage.object", dependencies: [], requirements: [],
        expression: {
          kind: "object", fields: [{ name: "value", value: literal }],
          valueType: { kind: "object", fields: [{ name: "value", valueType: integerType }] },
        },
      },
      { ownerId: query.id, ownerKind: "query", location: "coverage.list", dependencies: [], requirements: [], expression: collection },
    );
    const persistence = application.nodes.find((node) => node.kind === "persistence")!;
    const manifest = createSqliteDatabasePlan(application, lowerToRelational(application), persistence.id);
    const codecKinds = Object.fromEntries(manifest.mutations.map((mutation) => {
      const step = mutation.steps[0];
      return [mutation.name, step?.kind === "query" ? step.resultCodec?.kind : undefined];
    }));
    expect(codecKinds).toEqual({ UseOne: "object", UseOptional: "nullable", UseMany: "list", UsePage: "object" });
  });
});
