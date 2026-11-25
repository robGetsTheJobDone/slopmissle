import { describe, expect, it, vi } from "vitest";
import { compile, CompileError } from "@slopmissle/dsl";
import { viewRouteParameters } from "@slopmissle/ir";
import { lowerToUi, parseUiIr } from "@slopmissle/ui";
import {
  createRuntimeReactiveViewModel,
  readRuntimeRouteParameters,
  runtimeRouteQueryArguments,
} from "@slopmissle/runtime";
import { createInMemoryRendererTarget, inMemoryRendererHost, mountReactiveRenderer } from "@slopmissle/renderer";

const app = (detail: string, routes = `route home at "/" view NoteListScreen
  route note at "/notes/:id" view NoteScreen`) => `app Notes
entity Note { body: string required }
persistence Store { stores Note consistency transactional }
outbox Events { using Store retries 2 backoff fixed }
designToken Ink { role "content.foreground" category color light "#111111" dark "#eeeeee" }
designToken Space { role "layout.spacing" category spacing light 16 dark 16 }
designToken ListSpace { role "collection.spacing" category spacing light 12 dark 12 }
designToken Brand { role "control.background" category color light "#ff4d2e" dark "#ff6a3d" }
designToken OnBrand { role "control.foreground" category color light "#ffffff" dark "#000000" }
designToken Round { role "control.radius" category radius light 999 dark 999 }
designToken Gap { role "control.spacing" category spacing light 10 dark 12 }
query Notes(limit: integer = 10, offset: integer = 0): page<object { id: string  body: string }> {
  from Note as note
  limit limit
  offset offset
  select { id: note.id  body: note.body }
}
query OneNote(id: string, limit: integer = 1, offset: integer = 0): page<object { id: string  body: string }> {
  from Note as note
  where note.id == id
  limit limit
  offset offset
  select { id: note.id  body: note.body }
}
event NoteChanged { id: string required }
subscription NoteFeed { on NoteChanged }
mutation TouchNote(id: string): string {
  transaction {
    emit NoteChanged { id: id }
    return id
  }
}
action Touch { invokes TouchNote }
serverState NoteList { query Notes refreshOn NoteFeed }
serverState NoteDetail { query OneNote refreshOn NoteFeed }
view NoteListScreen {
  title "Notes"
  data NoteList
  stack vertical {
    repeat note in data.items {
      button "Open" { navigate note(id: note.id) }
      button "Touch" { dispatch Touch(id: note.id) }
    } empty {
      text "Nothing yet"
    }
  }
}
view NoteScreen {
  title "Note"
  data NoteDetail
  stack vertical {
    ${detail}
  }
}
layout Shell { region main place NoteListScreen in main place NoteScreen in main }
navigation Main {
  layout Shell
  start home
  ${routes}
}
`;

const codes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map((diagnostic) => diagnostic.code);
    throw error;
  }
  return [];
};

describe("route parameters in the language", () => {
  it("lets a view read the path parameters of its routes as route.<name>", () => {
    const ir = compile(app(`text route.id`));
    const screen = ir.nodes.find((node) => node.name === "NoteScreen")!;
    expect(viewRouteParameters(screen.id, ir)).toEqual(["id"]);
    const ui = lowerToUi(ir);
    expect(parseUiIr(JSON.parse(JSON.stringify(ui)))).toEqual(ui);
    const surface = ui.surfaces.find((candidate) => candidate.name === "NoteScreen")!;
    expect(surface.roots).toContainEqual({ name: "route", source: "route" });
    expect(ui.surfaces.find((candidate) => candidate.name === "NoteListScreen")!.roots)
      .not.toContainEqual({ name: "route", source: "route" });
  });

  it("rejects a parameter the routes do not declare, and route on a view without one", () => {
    expect(codes(app(`text route.missing`))).toEqual(["UNKNOWN_INTERFACE_PATH"]);
    expect(codes(app(`text route.id`, `route home at "/" view NoteListScreen
  route note at "/notes/:id" view NoteScreen
  route recent at "/recent" view NoteScreen`))).toContain("UNKNOWN_INTERFACE_SYMBOL");
  });
});

describe("route parameters at runtime", () => {
  it("reads parameters out of a pathname", () => {
    expect(readRuntimeRouteParameters("/notes/:id", "/notes/n%201")).toEqual({ id: "n 1" });
    expect(readRuntimeRouteParameters("/notes/:id", "/notes")).toBeUndefined();
    expect(readRuntimeRouteParameters("/notes/:id", "/other/n1")).toBeUndefined();
    expect(readRuntimeRouteParameters("/", "/")).toEqual({});
    expect(readRuntimeRouteParameters("/notes/:id", "/notes/%E0%A4%A")).toBeUndefined();
  });

  it("types parameters as the query arguments they fill", () => {
    expect(runtimeRouteQueryArguments(
      { id: "n1", page: "3", ratio: "0.5", open: "true", other: "x", bad: "3.5" },
      { id: "string", page: "integer", ratio: "decimal", open: "boolean", bad: "integer", absent: "string" },
    )).toEqual({ id: "n1", page: 3, ratio: 0.5, open: true, bad: "3.5" });
    expect(runtimeRouteQueryArguments({ id: "n1" }, undefined)).toEqual({});
  });

  it("evaluates route.<name> from the route root", () => {
    const ui = lowerToUi(compile(app(`text route.id`)));
    const surface = ui.surfaces.find((candidate) => candidate.name === "NoteScreen")!;
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { data: { items: [], nextOffset: null }, route: { id: "n42" } },
    });
    const target = createInMemoryRendererTarget();
    mountReactiveRenderer(model, { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    expect(JSON.stringify(target.nodes)).toContain("n42");
    model.dispose();
  });
});
