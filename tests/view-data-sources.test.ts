import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import { createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { createInMemoryRendererTarget, inMemoryRendererHost, mountReactiveRenderer } from "@slopmissle/renderer";

const app = (more: string, body = `text tags.items.count
    form Tag dispatch Label {
      field tagId: lookup from tags.items select id fields name where name required label "Tag"
      submit "Label"
    }`) => `app Notes
entity Note { body: string required  tagId: string required }
entity Tag { name: string required }
persistence Store { stores Note, Tag consistency transactional }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
query Notes(limit: integer = 20, offset: integer = 0): page<object { id: string  body: string }> {
  from Note as note
  order by note.body ascending
  limit limit
  offset offset
  select { id: note.id  body: note.body }
}
query Tags(limit: integer = 50, offset: integer = 0): page<object { id: string  name: string }> {
  from Tag as tag
  order by tag.name ascending
  limit limit
  offset offset
  select { id: tag.id  name: tag.name }
}
mutation LabelNote(tagId: string): string {
  transaction {
    let note = create Note { body: "labelled"  tagId: tagId }
    return note.id
  }
}
action Label { invokes LabelNote }
view Desk {
  title "Desk"
  data Notes
  ${more}
  stack vertical {
    repeat note in data.items { text note.body } empty { text "No notes" }
    ${body}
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

describe("a view reading more than one list", () => {
  it("names each further list and lets lookups search it", () => {
    expect(codes(app("data Tags as tags"))).toEqual([]);
    const ir = compile(app("data Tags as tags"));
    expect(ir.nodes.find((node) => node.name === "Desk")).toMatchObject({ additionalData: [{ name: "tags", sourceId: "query.tags" }] });
    const ui = lowerToUi(ir);
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
    expect(ui.surfaces.find((surface) => surface.name === "Desk")!.roots).toContainEqual({ name: "tags", source: "data" });
  });

  it("rejects reserved, repeated and unknown names", () => {
    expect(codes(app("data Tags as resource"))).toContain("INVALID_VIEW_DATA_NAME");
    expect(codes(app("data Tags as tags\n  data Notes as tags"))).toContain("INVALID_VIEW_DATA_NAME");
    expect(codes(app("", "text tags.items.count"))).not.toEqual([]);
  });

  it("evaluates each list from its own root", () => {
    const ui = lowerToUi(compile(app("data Tags as tags", "text tags.items.count")));
    const surface = ui.surfaces.find((candidate) => candidate.name === "Desk")!;
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: {
        data: { items: [{ id: "n1", body: "first" }], nextOffset: null },
        tags: { items: [{ id: "t1", name: "red" }, { id: "t2", name: "blue" }], nextOffset: null },
      },
    });
    const target = createInMemoryRendererTarget();
    mountReactiveRenderer(model, { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    const json = JSON.stringify(target.nodes);
    expect(json).toContain("first");
    // Two tags, counted from the second list.
    expect(json).toContain('"value":2');
    model.dispose();
  });
});
