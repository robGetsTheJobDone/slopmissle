import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { assertDatabasePlanOutbox, lowerToRelational, MissingOutboxError } from "@slopmissle/relational";
import { createSqliteDatabasePlan } from "@slopmissle/sqlite";

const application = (outbox: string) => `app OutboxGuard
entity Note { body: string required }
persistence Store {
  stores Note
  consistency transactional
}
${outbox}
event NoteAdded { id: string required }
query Notes: many<object { id: string }> {
  from Note as note
  select { id: note.id }
}
subscription NoteFeed { on NoteAdded }
serverState NoteList { query Notes refreshOn NoteFeed }
mutation AddNote(body: string): string {
  transaction {
    let note = create Note { body: body }
    emit NoteAdded { id: note.id }
    return note.id
  }
}
`;

describe("emitting without an outbox", () => {
  it("is a compile error that names the mutation, the event, and the fix", () => {
    expect(() => compile(application(""))).toThrow(
      "MISSING_OUTBOX: Mutation AddNote emits NoteAdded, but persistence Store has no outbox. "
      + "Declare one: outbox <Name> { using Store retries 4 backoff exponential }",
    );
  });

  it("compiles once an outbox is declared, and plans the emit as an outbox step", () => {
    const ir = compile(application("outbox Events { using Store retries 2 backoff fixed }"));
    const plan = createSqliteDatabasePlan(ir, lowerToRelational(ir), "persistence.store");
    expect(() => assertDatabasePlanOutbox(plan, "persistence.store")).not.toThrow();
    expect(plan.outbox).toMatchObject({ name: "Events", retries: 2 });
    expect(plan.mutations[0]!.steps).toContainEqual(expect.objectContaining({ kind: "outbox", event: "NoteAdded", maxAttempts: 3 }));
  });

  it("still refuses a hand-built plan that emits with no outbox", () => {
    const ir = compile(application("outbox Events { using Store retries 2 backoff fixed }"));
    const plan = createSqliteDatabasePlan(ir, lowerToRelational(ir), "persistence.store");
    const { outbox: _outbox, ...withoutOutbox } = plan;
    expect(() => assertDatabasePlanOutbox(withoutOutbox, "persistence.store")).toThrow(MissingOutboxError);
  });
});
