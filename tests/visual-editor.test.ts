import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { compile } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";
import { createRuntimeActionStateStore, createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { parseSlopmissleApplication } from "../apps/grammar-graph/src/slopmissle-parser.js";
import {
  applySemanticOperations,
  SemanticHistory,
  SemanticOperationError,
  validateSemanticOperation,
  type SemanticOperation,
} from "../apps/grammar-graph/src/semantic-operations.js";

const source = `app Demo
entity Restaurant {
  name: string required
}
query Restaurants(): Restaurant { from Restaurant }
component RestaurantCard identity "component.restaurant-card" {
  stack vertical identity "ui.restaurant-card.root" gap 8 {
    text "Restaurant" identity "ui.restaurant-card.title"
  }
}
view RestaurantList identity "view.restaurant-list" {
  title "Restaurants"
  data Restaurants
  stack vertical gap 12 { text "All restaurants" }
}
`;

const operation = (
  kind: SemanticOperation["kind"],
  targetStableId: string,
  payload: Record<string, unknown>,
  expectedSourceVersion = 0,
): SemanticOperation => ({ operationId: crypto.randomUUID(), kind, targetStableId, expectedSourceVersion, payload });

describe("Slopmissle visual editor source metadata", () => {
  it("provides stable authored identities, complete declaration spans, and editable property paths", () => {
    const graph = parseSlopmissleApplication(source);
    const component = graph.nodes.find((node) => node.name === "RestaurantCard")!;
    expect(component.stableId).toBe("component.restaurant-card");
    expect(source.slice(component.sourceSpan.start, component.sourceSpan.end).trim()).toBe(component.source);
    expect(component.sourceSpan.line).toBe(6);
    expect(component.propertyPaths.map((item) => item.path)).toContain("stack");
  });
});

describe("semantic operation engine", () => {
  it("validates the typed operation contract", () => {
    expect(validateSemanticOperation(operation("updateProperty", "view.restaurant-list", { path: "title", value: '"Places"' })).kind).toBe("updateProperty");
    expect(() => validateSemanticOperation({ kind: "updateProperty" })).toThrowError(SemanticOperationError);
  });

  it("applies minimal property patches and preserves unrelated authored source", () => {
    const result = applySemanticOperations(source, 0, [operation("updateProperty", "view.restaurant-list", { path: "title", value: '"Places"' })]);
    expect(result.source).toContain('title "Places"');
    expect(result.source).toContain('text "All restaurants"');
    expect(result.changes).toHaveLength(1);
    expect(result.changes[0]!.end - result.changes[0]!.start).toBeLessThan(30);
  });

  it("preserves quoted design-token value syntax for AI-style logical color values", () => {
    const application = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
    const result = applySemanticOperations(application, 0, [
      operation("updateProperty", "designToken:ComponentBackground", { path: "light", value: "#22c55e" }),
      operation("updateProperty", "designToken:ComponentBackground", { path: "dark", value: "#166534" }),
    ]);
    expect(result.source).toContain('light "#22c55e"');
    expect(result.source).toContain('dark "#166534"');
    expect(() => compile(result.source)).not.toThrow();
  });

  it("renames declarations and references atomically", () => {
    const result = applySemanticOperations(source, 0, [operation("renameDeclaration", "query:Restaurants", { name: "VisibleRestaurants" })]);
    expect(result.source).toContain("query VisibleRestaurants");
    expect(result.source).toContain("data VisibleRestaurants");
    expect(result.source).not.toContain("query Restaurants");
    expect(result.source).not.toContain("data Restaurants");
    expect(result.source).toContain('title "Restaurants"');
  });

  it("creates, connects, and deletes declarations", () => {
    const created = applySemanticOperations(source, 0, [operation("createDeclaration", "app:Demo", { source: 'action Refresh identity "action.refresh" { invokes Reload }' })]);
    expect(created.graphAfter.nodes.some((node) => node.stableId === "action.refresh")).toBe(true);
    const connected = applySemanticOperations(created.source, 1, [operation("connectDeclarations", "view.restaurant-list", { property: "action", value: "Refresh" }, 1)]);
    expect(connected.source).toContain("action Refresh");
    const deleted = applySemanticOperations(connected.source, 2, [operation("deleteDeclaration", "action.refresh", {}, 2)]);
    expect(deleted.graphAfter.nodes.some((node) => node.stableId === "action.refresh")).toBe(false);
  });

  it("replaces a complete declaration when an AI edit needs a richer render tree", () => {
    const application = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
    const result = applySemanticOperations(application, 0, [operation("replaceDeclaration", "view.restaurant.list", {
      source: `view RestaurantList identity "view.restaurant.list" {
  title "Restaurants"
  data Restaurants
  stack vertical identity "ui.restaurant-list.replacement" gap 12 { text "Reviewed restaurants" }
}`,
    })]);
    expect(result.source).toContain('text "Reviewed restaurants"');
    expect(result.source).not.toContain('text "All restaurants"');
    expect(() => compile(result.source)).not.toThrow();
  });

  it("inserts AI-created declarations before build targets and preserves existing authorization connections", () => {
    const application = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
    const result = applySemanticOperations(application, 0, [
      operation("addField", "entity.restaurant", { name: "rating", type: "optional<integer>" }),
      operation("createDeclaration", "app.bistro", { source: `mutation RateRestaurant identity "mutation.restaurant.rate" (
  id: string,
  rating: integer
) {
  requires ManageRestaurants
  transaction {
    assert id != "" message "Restaurant id is required"
    assert rating >= 1 and rating <= 5 message "Restaurant rating must be between 1 and 5"
    update Restaurant by id { rating: rating }
  }
}` }),
      operation("createDeclaration", "app.bistro", { source: `action SubmitRestaurantRating identity "action.restaurant.submit-rating" {
  invokes RateRestaurant
}` }),
      operation("connectDeclarations", "policy.restaurant.admin-manage", { property: "authorizes", value: "RateRestaurant" }),
    ]);
    expect(result.source.indexOf("mutation RateRestaurant")).toBeLessThan(result.source.indexOf("target Production"));
    expect(result.source).toContain("authorizes SetRestaurantActive, SearchRestaurants, RateRestaurant");
    expect(result.source).toContain("rating: optional<integer>");
    expect(() => compile(result.source)).not.toThrow();
  });

  it("rejects stale edits and supports cross-origin undo and redo history", () => {
    expect(() => applySemanticOperations(source, 2, [operation("updateProperty", "view.restaurant-list", { path: "title", value: '"Old"' }, 1)])).toThrowError(/version 2/);
    const history = new SemanticHistory(source);
    history.apply([operation("updateProperty", "view.restaurant-list", { path: "title", value: '"New"' })]);
    expect(history.source).toContain('title "New"');
    expect(history.undo()).toBe(true);
    expect(history.source).toBe(source);
    expect(history.redo()).toBe(true);
    expect(history.source).toContain('title "New"');
  });

  it("applies operation batches atomically when a later operation is invalid", () => {
    expect(() => applySemanticOperations(source, 0, [
      operation("updateProperty", "view.restaurant-list", { path: "title", value: '"Changed"' }),
      operation("updateProperty", "missing", { path: "title", value: '"Invalid"' }),
    ])).toThrowError(/No declaration/);
    expect(source).toContain('title "Restaurants"');
  });

  it("round-trips layout, token, action, query, and route-visibility edits through the real compiler and UI lowering", () => {
    let application = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
    const edits: Array<[SemanticOperation["kind"], string, Record<string, unknown>]> = [
      ["updateProperty", "component.restaurant.toggle", { path: "renderTree.0.direction", value: "vertical" }],
      ["updateProperty", "component.restaurant.toggle", { path: "renderTree.0.gap", value: "14" }],
      ["applyDesignToken", "component.restaurant.toggle", { token: "card" }],
      ["bindQuery", "view.restaurant.list", { property: "data", value: "Restaurants" }],
      ["setVisibilityPermission", "view.restaurant.list", { value: "ManageRestaurants" }],
    ];
    edits.forEach(([kind, target, payload], index) => {
      application = applySemanticOperations(application, index, [operation(kind, target, payload, index)]).source;
    });
    const ir = compile(application);
    const ui = lowerToUi(ir);
    expect(ui.surfaces.find((surface) => surface.id === "component.restaurant.toggle")).toBeDefined();
    expect(application).toContain("requires ManageRestaurants");
    const surface = ui.surfaces.find((candidate) => candidate.id === "view.restaurant.list")!;
    const components = Object.fromEntries(ui.surfaces.filter((candidate) => candidate.kind === "component").map((candidate) => [candidate.id, candidate.nodes]));
    const model = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { data: { items: [{ id: "r1", name: "Northstar", capacity: 40, active: true, groupName: "City", groupCount: 1 }] }, session: { principal: { roles: ["RestaurantAdmin"] } } },
      components,
      actionState: createRuntimeActionStateStore(),
    });
    const snapshot = JSON.stringify(model.snapshot);
    expect(snapshot).toContain("Northstar restaurant");
    expect(snapshot).toContain("Toggle active");
    model.dispose();
  });

  it("wraps, reorders, moves, extracts, and adds repeat state boundaries by render identity", () => {
    const visual = `app Visual
component Cards identity "component.cards" {
  stack vertical identity "ui.cards.root" gap 8 {
    text "Alpha" identity "ui.cards.alpha"
    text "Beta" identity "ui.cards.beta"
    repeat card in cards identity "ui.cards.list" {
      text card.name identity "ui.cards.name"
    }
  }
}
`;
    const wrapped = applySemanticOperations(visual, 0, [operation("wrapLayout", "ui.cards.alpha", { layout: 'stack horizontal identity "ui.cards.alpha-wrap" gap 4' })]).source;
    expect(wrapped).toContain('stack horizontal identity "ui.cards.alpha-wrap" gap 4');
    const reordered = applySemanticOperations(visual, 0, [operation("moveToSlot", "ui.cards.beta", { beforeStableId: "ui.cards.alpha" })]).source;
    expect(reordered.indexOf("ui.cards.beta")).toBeLessThan(reordered.indexOf("ui.cards.alpha"));
    const slotted = applySemanticOperations(visual, 0, [operation("moveToSlot", "ui.cards.alpha", { slot: "content" })]).source;
    expect(slotted).toContain("slot content {");
    const extracted = applySemanticOperations(visual, 0, [operation("extractComponent", "ui.cards.alpha", { name: "AlphaText" })]).source;
    expect(extracted).toContain("instance AlphaText as alphaText {}");
    expect(extracted).toContain('component AlphaText identity "component.alpha-text"');
    const boundary = applySemanticOperations(visual, 0, [operation("addStateBoundary", "ui.cards.list", { state: "empty", label: "No cards" })]).source;
    expect(boundary).toContain('empty { text "No cards" }');
  });
});

describe("large Atlas applications", () => {
  it("keeps hundreds of declarations and thousands of connections interactive", () => {
    const entities = Array.from({ length: 420 }, (_, index) => `entity Entity${index} { id: string required }`).join("\n");
    const references = Array.from({ length: 42 }, (_, index) => `Entity${index}`).join(" ");
    const behaviors = Array.from({ length: 110 }, (_, index) => `workflow Flow${index} { ${references} }`).join("\n");
    const started = performance.now();
    const large = parseSlopmissleApplication(`app Large\n${entities}\n${behaviors}`);
    const elapsed = performance.now() - started;
    expect(large.nodes.length).toBe(531);
    expect(large.edges.length).toBeGreaterThan(4_500);
    expect(elapsed).toBeLessThan(1_000);
  });
});
