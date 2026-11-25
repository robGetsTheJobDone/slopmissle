import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { lowerToRelational } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite } from "@slopmissle/sqlite";
import { postgresIt, withPostgresApplication } from "./support-postgres.js";
import { compile, CompileError } from "@slopmissle/dsl";
import { createReactDomRendererHost } from "@slopmissle/react-dom";
import { createPreactDomRendererHost } from "@slopmissle/preact-dom";

const app = (input: string, field: string) => `app Notes
entity Note { body: string required  pages: integer }
persistence Store { stores Note consistency transactional }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
mutation AddNote(body: string, ${input}): string {
  transaction {
    let note = create Note { body: body  pages: pages }
    return note.id
  }
}
action Add { invokes AddNote }
component Composer {
  stack vertical {
    form NewNote dispatch Add {
      field body: string required label "Text"
      ${field}
      submit "Save"
    }
  }
}
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("optional form fields in the language", () => {
  it("lets a field be left empty when its input is optional", () => {
    expect(codes(app("pages: optional<integer>", `field pages: integer label "Pages"`))).toEqual([]);
    const form = (compile(app("pages: optional<integer>", `field pages: integer label "Pages"`)).nodes
      .find((node) => node.name === "Composer") as any).renderTree[0].children[0];
    expect(form.fields.map((field: any) => [field.name, field.required])).toEqual([["body", true], ["pages", false]]);
  });

  it("stores null when the field was left empty", async () => {
    const application = compile(app("pages: optional<integer>", `field pages: integer label "Pages"`));
    const relational = lowerToRelational(application);
    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    const adapter = await createSqliteDatabaseAdapter({ client: database, plan: createSqliteDatabasePlan(application, relational, "persistence.store") });
    await adapter.executeMutation("AddNote", { body: "empty", pages: null });
    await adapter.executeMutation("AddNote", { body: "full", pages: 3 });
    expect(database.prepare("select body, pages from note order by body").all()).toEqual([
      { body: "empty", pages: null },
      { body: "full", pages: 3 },
    ]);
  });

  postgresIt("stores null on PostgreSQL too", async () => {
    const application = compile(app("pages: optional<integer>", `field pages: integer label "Pages"`));
    await withPostgresApplication(application, lowerToRelational(application), "persistence.store", async ({ adapter, rows }) => {
      await adapter.executeMutation("AddNote", { body: "empty", pages: null });
      await adapter.executeMutation("AddNote", { body: "full", pages: 3 });
      expect(await rows("select body, pages from note order by body")).toEqual([
        { body: "empty", pages: null },
        { body: "full", pages: 3 },
      ]);
    });
  });

  it("rejects an empty-able field for a required input", () => {
    expect(codes(app("pages: integer", `field pages: integer label "Pages"`))).toContain("FORM_OPTIONAL_FIELD_REQUIRED_INPUT");
  });
});

describe("optional form fields in hosts", () => {
  afterEach(() => vi.unstubAllGlobals());
  const semantics = {
    nodeId: "node",
    presentation: { recipe: "control", variant: "form", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "group", live: "off", focus: "automatic", hidden: false },
    interaction: { focusable: true, operable: true },
    style: { templateId: "template", component: "form", variant: "form", tokenBindings: {}, tokenValues: {}, properties: {} },
  };

  it.each([
    ["react", () => createReactDomRendererHost() as any],
    ["preact", () => createPreactDomRendererHost() as any],
  ])("sends null for a %s field left empty", async (_name, host) => {
    vi.stubGlobal("FormData", class {
      constructor(private readonly form: { values: Record<string, string> }) {}
      get(name: string) { return this.form.values[name] ?? null; }
      has(name: string) { return name in this.form.values; }
    });
    const submit = vi.fn(async () => undefined);
    const form = host().createForm({
      formId: "form", actionId: "action", action: "Add", submitLabel: "Save", semantics,
      upload: vi.fn(), submit,
      fields: [
        { name: "body", label: "Text", input: "text", required: true, options: [] },
        { name: "pages", label: "Pages", input: "integer", required: false, options: [] },
        { name: "price", label: "Price", input: "money", currency: "USD", required: false, options: [] },
      ],
    });
    const element = { values: { body: "hello", pages: "", price: " " }, reset: vi.fn() };
    form.props.onSubmit({ preventDefault: vi.fn(), currentTarget: element });
    await vi.waitFor(() => expect(submit).toHaveBeenCalled());
    expect(submit).toHaveBeenCalledWith({ body: "hello", pages: null, price: null });
    element.values = { body: "again", pages: "7", price: "1.50" };
    form.props.onSubmit({ preventDefault: vi.fn(), currentTarget: element });
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit).toHaveBeenLastCalledWith({ body: "again", pages: 7, price: 150 });
  });
});
