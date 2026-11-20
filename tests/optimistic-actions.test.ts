import { describe, expect, it } from "vitest";
import { compile, compileProject, CompileError } from "@slopmissle/dsl";
import { beginRuntimeOptimisticHide, createRuntimePaginatedCollection } from "@slopmissle/runtime";
import { generateApplicationPackage } from "@slopmissle/app-generator";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabasePlan, emitSqlite, sqliteNodeApplicationTarget } from "@slopmissle/sqlite";
import { reactDomApplicationTarget } from "@slopmissle/react-dom";
import { localNodeHostTarget } from "@slopmissle/http-json";

const source = (optimistic: string) => `app Inbox
entity Note { title: string required }
persistence Store { stores Note consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
event Removed { id: string required }
subscription RemovedFeed { on Removed }
query Notes(limit: integer = 20, offset: integer = 0): page<object { id: string title: string }> {
  from Note as note
  limit limit
  offset offset
  select { id: note.id title: note.title }
}
serverState NoteList { query Notes refreshOn RemovedFeed }
mutation Remove(noteId: string): string {
  transaction {
    delete Note by noteId
    emit Removed { id: noteId }
    return noteId
  }
}
action RemoveNote {
  invokes Remove
  ${optimistic}
}
view Home {
  title "Notes"
  data NoteList
  stack vertical {
    repeat note in data.items {
      button "Remove" { dispatch RemoveNote(noteId: note.id) }
    }
  }
}
target Local {
  persistence Store
  dialect sqlite
  renderer "react-dom"
  host "local-node"
}
`;

const codes = (text: string): string[] => {
  try { compile(text); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("optimistic actions", () => {
  it("lowers the clause onto the action", () => {
    const ir = compile(source("optimistic hide NoteList where id == noteId"));
    expect(ir.nodes.find((node) => node.kind === "action")).toMatchObject({
      name: "RemoveNote",
      optimistic: { kind: "hide", serverStateId: "server-state.note-list", itemField: "id", inputName: "noteId" },
    });
    expect(ir.nodes.find((node) => node.kind === "action")).not.toHaveProperty("optimistic", undefined);
    expect(compile(source("")).nodes.find((node) => node.kind === "action")).not.toHaveProperty("optimistic");
  });

  it("checks the list, the item field and the input", () => {
    expect(codes(source("optimistic hide NoteList where slug == noteId"))).toEqual(["INVALID_OPTIMISTIC_TARGET"]);
    expect(codes(source("optimistic hide NoteList where id == noteKey"))).toEqual(["INVALID_OPTIMISTIC_TARGET"]);
    // `hide` remains an ordinary field name.
    expect(codes(`app Words\nentity Thing { hide: boolean required }\n`)).toEqual([]);
  });

  it("publishes the promise in the application manifest", () => {
    const project = compileProject(source("optimistic hide NoteList where id == noteId"));
    const target = project.targets.find((candidate) => candidate.name === "Local")!;
    const relational = lowerToRelational(project.application, { persistenceId: target.persistenceId });
    const files = generateApplicationPackage({
      application: project.application,
      targetName: target.name,
      targets: [
        reactDomApplicationTarget(),
        sqliteNodeApplicationTarget({
          databasePlan: createSqliteDatabasePlan(project.application, relational, target.persistenceId),
          schemaSql: emitSqlite(relational),
        }),
        localNodeHostTarget(),
        // The manifest is what matters here; a template would demand a full theme.
        { id: "stub-template", role: "template", provides: ["template:dom", "template:react-dom"], requires: ["renderer:react"], emit: () => ({}) },
      ],
    });
    const generated = files.find((file) => file.path === "src/generated.ts")!.contents;
    expect(generated).toContain('"optimisticActions": {\n    "RemoveNote": {\n      "query": "Notes",\n      "itemField": "id",\n      "inputName": "noteId"\n    }\n  }');
  });
});

describe("beginRuntimeOptimisticHide", () => {
  const collection = async (items: Array<Record<string, unknown>>) => {
    let served = items;
    const value = createRuntimePaginatedCollection<Record<string, unknown>>({
      id: "notes",
      pageSize: 10,
      load: async ({ limit, offset }) => ({ items: served, pageInfo: { limit, offset, total: served.length, hasMore: false } }),
    });
    await value.loadInitial();
    return { value, serve: (next: Array<Record<string, unknown>>) => { served = next; } };
  };
  const hide = { query: "Notes", itemField: "id", inputName: "noteId" };

  it("removes the matching item from every loaded list of that query at once", async () => {
    const notes = await collection([{ id: "a" }, { id: "b" }]);
    const other = await collection([{ id: "a" }]);
    beginRuntimeOptimisticHide([{ query: "Notes", collection: notes.value }, { query: "Other", collection: other.value }], hide, { noteId: "a" });
    expect(notes.value.snapshot.page.items).toEqual([{ id: "b" }]);
    expect(notes.value.snapshot.optimism).toEqual({ pending: 1, replaying: false });
    expect(other.value.snapshot.page.items).toEqual([{ id: "a" }]);
  });

  it("restores the list from the server when the action fails", async () => {
    const notes = await collection([{ id: "a" }, { id: "b" }]);
    const pending = beginRuntimeOptimisticHide([{ query: "Notes", collection: notes.value }], hide, { noteId: "a" });
    expect(notes.value.snapshot.page.items).toEqual([{ id: "b" }]);
    await pending.rollback();
    expect(notes.value.snapshot.page.items).toEqual([{ id: "a" }, { id: "b" }]);
    expect(notes.value.snapshot.optimism).toBeUndefined();
  });

  it("does nothing without a promise, an input, or a loaded list", async () => {
    const notes = await collection([{ id: "a" }]);
    const unloaded = createRuntimePaginatedCollection<Record<string, unknown>>({ id: "later", pageSize: 10, load: async ({ limit, offset }) => ({ items: [{ id: "a" }], pageInfo: { limit, offset, total: 1, hasMore: false } }) });
    for (const [promise, input] of [[undefined, { noteId: "a" }], [hide, null], [hide, "a"]] as const) {
      await beginRuntimeOptimisticHide([{ query: "Notes", collection: notes.value }], promise, input).rollback();
    }
    beginRuntimeOptimisticHide([{ query: "Notes", collection: unloaded }], hide, { noteId: "a" });
    expect(notes.value.snapshot.page.items).toEqual([{ id: "a" }]);
    expect(unloaded.snapshot.loaded).toBe(false);
  });
});
