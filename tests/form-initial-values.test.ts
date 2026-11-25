import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import {
  createInMemoryRendererTarget,
  formatMinorUnitsAsMoneyInput,
  formFieldInitialText,
  inMemoryRendererHost,
  mountReactiveRenderer,
} from "@slopmissle/renderer";
import { createReactDomRendererHost } from "@slopmissle/react-dom";
import { createPreactDomRendererHost } from "@slopmissle/preact-dom";

const app = (fields: string) => `app Notes
entity Note { body: string required  cents: integer required  done: boolean required  dueAt: timestamp required }
persistence Store { stores Note consistency transactional }
outbox Events { using Store retries 2 backoff fixed }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
query Notes(limit: integer = 10, offset: integer = 0): page<object { id: string  body: string  cents: integer  done: boolean  dueAt: timestamp }> {
  from Note as note
  limit limit
  offset offset
  select { id: note.id  body: note.body  cents: note.cents  done: note.done  dueAt: note.dueAt }
}
event NoteChanged { id: string required }
subscription NoteFeed { on NoteChanged }
serverState NoteList { query Notes refreshOn NoteFeed }
mutation EditNote(id: string, body: string, cents: integer, done: boolean, dueAt: timestamp): string {
  transaction {
    emit NoteChanged { id: id }
    return id
  }
}
action SaveNote { invokes EditNote }
view Home {
  title "Notes"
  data NoteList
  stack vertical {
    repeat note in data.items {
      form EditOne dispatch SaveNote {
        ${fields}
        submit "Save"
      }
    } empty {
      text "Nothing yet"
    }
  }
}
`;

const editAll = `field id: string required label "Id" initial note.id
        field body: string required label "Text" initial note.body
        field cents: money currency "USD" required label "Price" initial note.cents
        field done: boolean required label "Done" initial note.done
        field dueAt: timestamp required label "Due" initial note.dueAt`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("form initial values in the language", () => {
  it("lowers an initial expression on each field", () => {
    const ir = compile(app(editAll));
    const ui = lowerToUi(ir);
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
    const serialized = JSON.stringify(ui);
    expect(serialized).toContain('"initial"');
  });

  it("checks the initial value against the action input type", () => {
    expect(codes(app(editAll))).toEqual([]);
    expect(codes(app(`field id: string required label "Id" initial note.id
        field body: string required label "Text" initial note.cents
        field cents: money currency "USD" required label "Price"
        field done: boolean required label "Done"
        field dueAt: timestamp required label "Due"`))).toEqual(["FORM_INITIAL_TYPE_MISMATCH"]);
  });
});

describe("form initial values at runtime", () => {
  it("evaluates each initial value against the surrounding item", () => {
    const ui = lowerToUi(compile(app(editAll)));
    const model = createRuntimeReactiveViewModel(ui.surfaces[0]!.nodes, {
      roots: {
        data: {
          items: [{ id: "n1", body: "Buy milk", cents: 1250, done: true, dueAt: "2026-01-02T03:04:00.000Z" }],
          nextOffset: null,
        },
      },
    });
    const target = createInMemoryRendererTarget();
    mountReactiveRenderer(model, { surfaceId: "surface", surfaceName: "Home", capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    const forms: any[] = [];
    const walk = (node: any) => {
      if (node?.kind === "form") forms.push(node);
      for (const child of node?.children ?? []) walk(child);
      for (const child of node?.items ?? []) walk(child);
    };
    target.nodes.forEach(walk);
    const json = JSON.stringify(target.nodes);
    expect(json).toContain('"initial":"Buy milk"');
    expect(json).toContain('"initial":1250');
    expect(json).toContain('"initial":true');
    expect(json).toContain('"initial":"2026-01-02T03:04:00.000Z"');
    model.dispose();
  });
});

describe("form initial values in hosts", () => {
  it("writes money and timestamps as editable text", () => {
    expect(formatMinorUnitsAsMoneyInput(1250, "USD")).toBe("12.50");
    expect(formatMinorUnitsAsMoneyInput(5, "USD")).toBe("0.05");
    expect(formatMinorUnitsAsMoneyInput(-5, "USD")).toBe("-0.05");
    expect(formatMinorUnitsAsMoneyInput(700, "JPY")).toBe("700");
    expect(formFieldInitialText({ input: "money", currency: "USD", initial: 1250 })).toBe("12.50");
    expect(formFieldInitialText({ input: "text" })).toBe("");
    const local = formFieldInitialText({ input: "datetime", initial: "2026-01-02T03:04:00.000Z" }, "local");
    expect(local).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(formFieldInitialText({ input: "datetime", initial: "2026-01-02T03:04:00.000Z" })).toBe("2026-01-02T03:04:00.000Z");
  });

  const semantics = {
    nodeId: "node",
    presentation: { recipe: "control", variant: "form", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
    accessibility: { role: "group", live: "off", focus: "automatic", hidden: false },
    interaction: { focusable: true, operable: true },
    style: { templateId: "template", component: "form", variant: "form", tokenBindings: {}, tokenValues: {}, properties: {} },
  };
  const binding = {
    formId: "form", actionId: "action", action: "SaveNote", submitLabel: "Save", semantics,
    upload: vi.fn(), submit: vi.fn(),
    fields: [
      { name: "body", label: "Text", input: "text", required: true, options: [], initial: "Buy milk" },
      { name: "cents", label: "Price", input: "money", currency: "USD", required: true, options: [], initial: 1250 },
      { name: "done", label: "Done", input: "boolean", required: true, options: [], initial: true },
      { name: "kind", label: "Kind", input: "enum", required: true, options: ["a", "b"], initial: "b" },
      { name: "plain", label: "Plain", input: "text", required: false, options: [] },
    ],
  };

  it.each([
    ["react", () => createReactDomRendererHost() as any],
    ["preact", () => createPreactDomRendererHost() as any],
  ])("prefills %s form fields", (_name, host) => {
    const form = host().createForm(binding);
    const children = [form.props.children].flat(Infinity).filter(Boolean);
    const labels = children.filter((child: any) => child?.props?.["data-slopmissle-form-field"]);
    const control = (name: string) => [labels.find((label: any) => label.props["data-slopmissle-form-field"] === name).props.children].flat()[1];
    expect(control("body").props.defaultValue).toBe("Buy milk");
    expect(control("cents").props.defaultValue).toBe("12.50");
    expect(control("done").props.defaultChecked).toBe(true);
    expect(control("kind").props.defaultValue).toBe("b");
    expect(control("plain").props).not.toHaveProperty("defaultValue");
    // A changed initial value remounts the field so the new default shows.
    expect(labels[0].key).toBe("body:Buy milk");
  });
});
