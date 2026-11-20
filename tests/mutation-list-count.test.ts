import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";

const source = `app ListCount
entity Guest { name: string required }
persistence Store {
  stores Guest
  consistency transactional
}
query Guests: many<object { id: string }> {
  from Guest as guest
  select { id: guest.id }
}
mutation SeedOnce: string {
  transaction {
    let guests = query Guests()
    assert guests.count == 0 message "Already seeded"
    create Guest { name: "Ada" }
    create Guest { name: "Grace" }
    return "seeded"
  }
}
mutation Headcount: string {
  transaction {
    let guests = query Guests()
    let mood = if guests.count > 1 then "crowd" else "quiet"
    return mood
  }
}
`;

describe("list count on a mutation local", () => {
  it("binds the list length instead of counting the bound value in SQL", async () => {
    const application = compile(source);
    const relational = lowerToRelational(application);
    const plan = createSqliteDatabasePlan(application, relational, "persistence.store");
    const seed = plan.mutations.find((mutation) => mutation.name === "SeedOnce")!;
    const guard = seed.steps.find((step) => step.kind === "assert")!;
    expect(guard).toMatchObject({ parameters: [{ source: "local", name: "guests", path: ["count"] }] });
    expect(JSON.stringify(guard)).not.toContain("count(");

    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    const adapter = await createSqliteDatabaseAdapter({ client: database, plan });
    await expect(adapter.executeMutation("Headcount", {})).resolves.toBe("quiet");
    await expect(adapter.executeMutation("SeedOnce", {})).resolves.toBe("seeded");
    await expect(adapter.executeMutation("SeedOnce", {})).rejects.toThrow("Already seeded");
    await expect(adapter.executeMutation("Headcount", {})).resolves.toBe("crowd");
  });
});
