import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { postgresIt, withPostgresApplication } from "./support-postgres.js";

// A generic owned-record shape: any app where a signed-in person makes
// records that belong to them.
const app = (body: { mutations?: string; authorizations?: string } = {}) => `app Notebook
identity Person {
  claim email: string
  claim roles: string many
}
capability Write
role Writer { grants Write }
authentication SignIn {
  principal Person
  provider password Password {
    identifier email
    input email
    minimumLength 12
    maximumLength 128
  }
  session Session {
    transport bearer
    sameSite lax
    idleTimeoutSeconds 3600
    absoluteTimeoutSeconds 86400
    rotateOn login
  }
}
sessionState People { principal Person roles Writer }
entity Note {
  ownerId: string required
  body: string required
  signedBy: string required
}
persistence Store { stores Note consistency transactional }
relationship OwnedBy {
  resource Note
  subject principal Person
  field ownerId
  cardinality one
  mutability immutable
  onCreate principal
}
permission OwnNote on Note {
  allow relationship OwnedBy
}
query Mine(limit: integer = 20, offset: integer = 0): page<object { id: string  body: string }> {
  requires Write
  from Note as note
  order by note.body ascending
  limit limit
  offset offset
  select { id: note.id  body: note.body }
}
query ByOwner(ownerId: string): many<object { id: string }> {
  from Note as note
  where note.ownerId == ownerId
  select { id: note.id }
}
authorization SeeMine {
  operation Mine
  permission OwnNote
  collection Note
}
${body.mutations ?? `mutation Jot(body: string): string {
  requires Write
  transaction {
    let note = create Note { body: body  signedBy: principal.email }
    return note.id
  }
}
mutation CountMine: integer {
  requires Write
  transaction {
    let mine = query ByOwner(principal.id)
    return mine.count
  }
}`}
${body.authorizations ?? `authorization JotOwn {
  operation Jot
  permission OwnNote
  create Note
  assign OwnedBy from principal
}`}
policy Writers {
  principal Person
  role Writer
  authorizes Mine, Jot, CountMine
}
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("the caller inside a mutation", () => {
  it("compiles a create that stamps its owner and reads the caller", () => {
    expect(codes(app())).toEqual([]);
    const ir = compile(app());
    expect(ir.authorization.operations.find((operation) => operation.name === "JotOwn")!.resource)
      .toEqual({ kind: "create", entityId: "entity.note" });
  });

  it("only lets a mutation that always has a caller read principal", () => {
    expect(codes(app({ mutations: `mutation Jot(body: string): string {
  requires Write
  transaction {
    let note = create Note { body: body  signedBy: principal.email }
    return note.id
  }
}
mutation CountMine: integer {
  requires Write
  transaction {
    return 0
  }
}
mutation WhoAmI: string {
  transaction {
    return principal.email
  }
}` }))).toContain("MUTATION_PRINCIPAL_UNAVAILABLE");
  });

  it("rejects a create authorization on an operation that creates nothing", () => {
    expect(codes(app({ authorizations: `authorization JotOwn {
  operation CountMine
  permission OwnNote
  create Note
}` }))).toContain("CREATE_AUTHORIZATION_WITHOUT_CREATE");
  });

  it("fills the owner from the caller and reads caller claims at runtime", async () => {
    const application = compile(app());
    const relational = lowerToRelational(application);
    const plan = createSqliteDatabasePlan(application, relational, "persistence.store");
    const jot = plan.mutations.find((mutation) => mutation.name === "Jot")!;
    expect(jot.principalCodec).toBeDefined();
    expect(JSON.stringify(jot.steps)).toContain('"source":"principal","name":"principal","path":["id"]');
    expect(JSON.stringify(jot.steps)).toContain('"source":"principal","name":"principal","path":["email"]');

    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    const adapter = await createSqliteDatabaseAdapter({ client: database, plan });
    const ada = { id: "user-ada", email: "ada@example.com", roles: ["Writer"] };
    const grace = { id: "user-grace", email: "grace@example.com", roles: ["Writer"] };
    await adapter.executeMutation("Jot", { body: "first" }, { principal: ada });
    await adapter.executeMutation("Jot", { body: "second" }, { principal: ada });
    await adapter.executeMutation("Jot", { body: "hers" }, { principal: grace });
    const rows = database.prepare("select * from note order by body").all() as Array<Record<string, unknown>>;
    expect(rows.map((row) => [row.body, row.owner_id, row.signed_by])).toEqual([
      ["first", "user-ada", "ada@example.com"],
      ["hers", "user-grace", "grace@example.com"],
      ["second", "user-ada", "ada@example.com"],
    ]);
    await expect(adapter.executeMutation("CountMine", {}, { principal: ada })).resolves.toBe(2);
    await expect(adapter.executeMutation("Jot", { body: "nobody" })).rejects.toThrow(/needs a signed-in caller/);
  });

  postgresIt("does the same on PostgreSQL", async () => {
    const application = compile(app());
    const relational = lowerToRelational(application);
    await withPostgresApplication(application, relational, "persistence.store", async ({ adapter, rows }) => {
      const ada = { id: "user-ada", email: "ada@example.com", roles: ["Writer"] };
      const grace = { id: "user-grace", email: "grace@example.com", roles: ["Writer"] };
      await adapter.executeMutation("Jot", { body: "first" }, { principal: ada });
      await adapter.executeMutation("Jot", { body: "second" }, { principal: ada });
      await adapter.executeMutation("Jot", { body: "hers" }, { principal: grace });
      expect((await rows("select body, owner_id, signed_by from note order by body")).map((row) => [row.body, row.owner_id, row.signed_by])).toEqual([
        ["first", "user-ada", "ada@example.com"],
        ["hers", "user-grace", "grace@example.com"],
        ["second", "user-ada", "ada@example.com"],
      ]);
      await expect(adapter.executeMutation("CountMine", {}, { principal: ada })).resolves.toBe(2);
      await expect(adapter.executeMutation("Jot", { body: "nobody" })).rejects.toThrow(/needs a signed-in caller/);
    });
  });
});
