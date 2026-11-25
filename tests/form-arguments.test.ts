import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { createInMemoryRendererTarget, inMemoryRendererHost, mountReactiveRenderer } from "@slopmissle/renderer";

const app = (form: string) => `app Lists
entity Item { listId: string required  label: string required }
persistence Store { stores Item consistency transactional }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
query Lists(limit: integer = 20, offset: integer = 0): page<object { id: string  title: string }> {
  from Item as item
  order by item.label ascending
  limit limit
  offset offset
  select { id: item.listId  title: item.label }
}
mutation AddItem(listId: string, caption: string): string {
  transaction {
    let item = create Item { listId: listId  label: caption }
    return item.id
  }
}
action Add { invokes AddItem }
view Board {
  title "Board"
  data Lists
  stack vertical {
    repeat entry in data.items {
      ${form}
    } empty { text "No lists" }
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

const good = `form NewItem dispatch Add(listId: entry.id) {
        field caption: string required label "Item"
        submit "Add"
      }`;

describe("forms with fixed arguments", () => {
  it("checks each argument like a dispatch argument", () => {
    expect(codes(app(good))).toEqual([]);
    expect(codes(app(good.replace("listId: entry.id", "listId: entry.id, colour: \"red\"")))).toContain("UNKNOWN_ACTION_ARGUMENT");
    expect(codes(app(good.replace("listId: entry.id", "listId: 3")))).toContain("ACTION_ARGUMENT_TYPE_MISMATCH");
    expect(codes(app(good.replace("listId: entry.id", "listId: entry.id, caption: entry.title")))).toContain("DUPLICATE_FORM_INPUT");
    // Without the argument the required input is missing.
    expect(codes(app(good.replace("(listId: entry.id)", "")))).toContain("MISSING_FORM_ACTION_INPUT");
  });

  it("sends the arguments with what the person typed", async () => {
    const ui = lowerToUi(compile(app(good)));
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
    const surface = ui.surfaces.find((candidate) => candidate.name === "Board")!;
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { data: { items: [{ id: "groceries", title: "Groceries" }, { id: "tools", title: "Tools" }], nextOffset: null } },
    });
    const target = createInMemoryRendererTarget();
    const dispatch = vi.fn(async () => undefined);
    mountReactiveRenderer(model, { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch, navigate: vi.fn() });
    const forms: any[] = [];
    const walk = (node: any) => {
      if (node?.kind === "form") forms.push(node);
      for (const value of Object.values(node ?? {})) if (value && typeof value === "object") walk(value);
    };
    walk(target.nodes);
    expect(forms).toHaveLength(2);
    await forms[1].binding.submit({ caption: "Hammer" });
    expect(dispatch).toHaveBeenCalledWith(expect.objectContaining({ action: "Add", input: { caption: "Hammer", listId: "tools" } }));
    model.dispose();
  });
});
