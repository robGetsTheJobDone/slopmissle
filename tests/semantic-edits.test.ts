import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  applySemanticEdit,
  applySemanticEdits,
  buildWorkspaceModel,
  compile,
  parseSemanticEditRequest,
  semanticEditKinds,
  SemanticEditError,
  type SemanticEditKind,
  type SemanticEditRequest,
} from "@slopmissle/dsl";

const restaurant = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
const privateClub = readFileSync(new URL("../examples/private-club/app.slop", import.meta.url), "utf8");

let sequence = 0;
const edit = (
  kind: SemanticEditKind,
  targetStableId: string,
  payload: Record<string, unknown> = {},
  expectedSourceVersion = 0,
): SemanticEditRequest => ({ operationId: `op-${sequence++}`, kind, targetStableId, expectedSourceVersion, payload });

/** Applies the edit, then its inverse, and asserts the original text comes back byte-for-byte. */
function roundTrip(source: string, request: SemanticEditRequest) {
  const result = applySemanticEdit(source, request);
  expect(result.source).not.toBe(source);
  expect(result.inverse.length).toBeGreaterThan(0);
  expect(buildWorkspaceModel(result.source).diagnostics).toEqual([]);
  const restored = applySemanticEdits(result.source, result.inverse);
  expect(restored.source).toBe(source);
  return result;
}

const failure = (fn: () => unknown): SemanticEditError => {
  try {
    fn();
  } catch (error) {
    if (error instanceof SemanticEditError) return error;
    throw error;
  }
  throw new Error("expected a SemanticEditError");
};

const demo = `app Demo
entity Restaurant {
  name: string required
}
query Restaurants(): many<Restaurant> { from Restaurant select name }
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

describe("parseSemanticEditRequest", () => {
  it("accepts every declared kind and rejects malformed requests", () => {
    expect(semanticEditKinds).toHaveLength(22);
    for (const kind of semanticEditKinds) {
      expect(parseSemanticEditRequest({ operationId: "x", kind, targetStableId: "t", expectedSourceVersion: 3, payload: {} }).kind).toBe(kind);
    }
    const cases: unknown[] = [
      null,
      "text",
      { kind: "updateProperty" },
      { operationId: "", kind: "updateProperty", targetStableId: "t", expectedSourceVersion: 0, payload: {} },
      { operationId: "x", kind: "nope", targetStableId: "t", expectedSourceVersion: 0, payload: {} },
      { operationId: "x", kind: "updateProperty", targetStableId: "", expectedSourceVersion: 0, payload: {} },
      { operationId: "x", kind: "updateProperty", targetStableId: "t", expectedSourceVersion: -1, payload: {} },
      { operationId: "x", kind: "updateProperty", targetStableId: "t", expectedSourceVersion: 1.5, payload: {} },
      { operationId: "x", kind: "updateProperty", targetStableId: "t", expectedSourceVersion: 0, payload: [] },
      { operationId: "x", kind: "updateProperty", targetStableId: "t", expectedSourceVersion: 0, payload: {}, extra: 1 },
    ];
    for (const value of cases) {
      expect(failure(() => parseSemanticEditRequest(value)).code).toBe("INVALID_OPERATION");
    }
  });
});

describe("declaration edits", () => {
  it("updateProperty patches one token and inverts to the previous value", () => {
    const result = roundTrip(demo, edit("updateProperty", "view.restaurant-list", { path: "title", value: '"Places"' }));
    expect(result.source).toContain('title "Places"');
    expect(result.source).toContain('text "All restaurants"');
    expect(result.edits).toEqual([{ start: demo.indexOf('"Restaurants"'), end: demo.indexOf('"Restaurants"') + '"Restaurants"'.length, text: '"Places"' }]);
    expect(result.changedStableIds).toEqual(["view.restaurant-list"]);
    expect(result.inverse[0]).toMatchObject({ kind: "updateProperty", targetStableId: "view.restaurant-list", payload: { path: "title", value: '"Restaurants"' } });
  });

  it("updateProperty preserves quoting for design-token values in both multi-line and single-line declarations", () => {
    const multi = applySemanticEdits(restaurant, [
      edit("updateProperty", "designToken:ComponentBackground", { path: "light", value: "#22c55e" }),
      edit("updateProperty", "designToken:ComponentBackground", { path: "dark", value: "#166534" }),
    ]);
    expect(multi.source).toContain('light "#22c55e"');
    expect(multi.source).toContain('dark "#166534"');
    expect(multi.edits).toHaveLength(1);
    expect(() => compile(multi.source)).not.toThrow();

    const single = roundTrip(privateClub, edit("updateProperty", "design-token.content-foreground", { path: "light", value: "#22c55e" }));
    expect(single.source.split("\n")[85]).toBe('designToken ContentForeground { role "content.foreground" category color light "#22c55e" dark "#f7f3e9" }');
    expect(single.edits[0]!.end - single.edits[0]!.start).toBe('"#17231e"'.length);
  });

  it("updateProperty inserts absent properties where the grammar expects them", () => {
    const result = roundTrip(restaurant, edit("updateProperty", "target:Production", { path: "renderer", value: "react-dom" }));
    expect(result.source).toContain('  deployment ProductionRuntime\n  renderer "react-dom"\n}');
    expect(() => compile(result.source)).not.toThrow();
    expect(result.inverse[0]).toMatchObject({ kind: "replaceDeclaration", targetStableId: "target.production" });

    const identity = roundTrip(restaurant, edit("updateProperty", "designToken:ContentForeground", { path: "identity", value: "design-token.custom" }));
    expect(identity.source).toContain('designToken ContentForeground identity "design-token.custom" {');
    expect(identity.inverse[0]?.targetStableId).toBe("design-token.custom");
    expect(identity.changedStableIds).toEqual(["design-token.content-foreground", "design-token.custom"]);
  });

  it("renames declarations and their references atomically", () => {
    const result = roundTrip(demo, edit("renameDeclaration", "query:Restaurants", { name: "VisibleRestaurants" }));
    expect(result.source).toContain("query VisibleRestaurants");
    expect(result.source).toContain("data VisibleRestaurants");
    expect(result.source).not.toContain("query Restaurants");
    expect(result.source).toContain('title "Restaurants"');
    expect(result.changedStableIds).toEqual(["query.restaurants", "view.restaurant-list", "query.visible-restaurants"]);
    expect(result.inverse[0]).toMatchObject({ kind: "renameDeclaration", targetStableId: "query.visible-restaurants", payload: { name: "Restaurants" } });
    expect(failure(() => applySemanticEdit(demo, edit("renameDeclaration", "query:Restaurants", { name: "9lives" }))).code).toBe("INVALID_NAME");
  });

  it("creates declarations before build targets, connects them, and deletes them", () => {
    const created = roundTrip(restaurant, edit("createDeclaration", "app.bistro", {
      source: `mutation RateRestaurant identity "mutation.restaurant.rate" (
  id: string,
  rating: integer
) {
  requires ManageRestaurants
  transaction {
    assert id != "" message "Restaurant id is required"
    update Restaurant by id { active: true }
  }
}`,
    }));
    expect(created.source.indexOf("mutation RateRestaurant")).toBeLessThan(created.source.indexOf("target Production"));
    expect(created.changedStableIds).toEqual(["mutation.restaurant.rate"]);
    expect(created.inverse[0]).toMatchObject({ kind: "deleteDeclaration", targetStableId: "mutation.restaurant.rate" });

    const connected = roundTrip(created.source, edit("connectDeclarations", "policy.restaurant.admin-manage", { property: "authorizes", value: "RateRestaurant" }));
    expect(connected.source).toContain("authorizes SetRestaurantActive, SearchRestaurants, RateRestaurant");
    expect(() => compile(connected.source)).not.toThrow();
    expect(applySemanticEdit(connected.source, edit("connectDeclarations", "policy.restaurant.admin-manage", { property: "authorizes", value: "RateRestaurant" })).edits).toEqual([]);

    const deleted = roundTrip(connected.source, edit("deleteDeclaration", "mutation.restaurant.rate"));
    expect(deleted.source).not.toContain("mutation RateRestaurant");
    expect(deleted.inverse[0]).toMatchObject({ kind: "createDeclaration", payload: { beforeStableId: expect.any(String) } });
  });

  it("deletes the last declaration and appends at end of file when there are no targets", () => {
    const last = roundTrip(restaurant, edit("deleteDeclaration", "target:Local"));
    expect(last.source.endsWith("deployment ProductionRuntime\n}\n")).toBe(true);
    expect(last.inverse[0]?.payload).toMatchObject({ afterStableId: "target.production" });

    const appended = roundTrip(demo, edit("createDeclaration", "app:Demo", { source: 'action Refresh identity "action.refresh" { invokes Reload }' }));
    expect(appended.source.endsWith('\naction Refresh identity "action.refresh" { invokes Reload }\n')).toBe(true);
  });

  it("disconnects single and list-valued connections with exact inverses", () => {
    const middle = roundTrip(restaurant, edit("disconnectDeclarations", "persistence.primary", { property: "stores", value: "Restaurant" }));
    expect(middle.source).toContain("stores RestaurantGroup\n");
    expect(middle.inverse[0]?.payload).toEqual({ property: "stores", value: "Restaurant", index: 0 });

    const only = roundTrip(restaurant, edit("disconnectDeclarations", "workflow.restaurant.status-propagation", { property: "on", value: "RestaurantActiveChanged" }));
    expect(only.source).toContain('identity "workflow.restaurant.status-propagation" {\n  steps AuditRestaurantStatus');
    expect(failure(() => applySemanticEdit(restaurant, edit("disconnectDeclarations", "persistence.primary", { property: "stores", value: "Missing" }))).code).toBe("MISSING_CONNECTION");
  });

  it("replaces whole declarations and adds fields to entities and component props", () => {
    const replaced = roundTrip(restaurant, edit("replaceDeclaration", "view.restaurant.list", {
      source: `view RestaurantList identity "view.restaurant.list" {
  title "Restaurants"
  data Restaurants
  stack vertical identity "ui.restaurant-list.replacement" gap 12 { text "Reviewed restaurants" }
}`,
    }));
    expect(replaced.source).toContain('text "Reviewed restaurants"');
    expect(() => compile(replaced.source)).not.toThrow();

    const field = roundTrip(restaurant, edit("addField", "entity.restaurant", { name: "rating", type: "optional<integer>" }));
    expect(field.source).toContain('  metadata: optional<RestaurantMetadata> identity "field.restaurant.metadata"\n  rating: optional<integer>\n}');
    expect(() => compile(field.source)).not.toThrow();

    const prop = roundTrip(restaurant, edit("addField", "component.restaurant.toggle", { name: "dense", type: "boolean" }));
    expect(prop.source).toContain("(restaurant: RestaurantSummary, dense: boolean)");
    expect(failure(() => applySemanticEdit(restaurant, edit("addField", "query.restaurant.search", { name: "x", type: "string" }))).code).toBe("INCOMPATIBLE_TARGET");
  });

  it("binds queries, deployment bindings, and route visibility through the CST", () => {
    expect(applySemanticEdit(restaurant, edit("bindQuery", "view.restaurant.list", { property: "data", value: "Restaurants" })).edits).toEqual([]);
    const binding = roundTrip(restaurant, edit("createDeploymentBinding", "deployment.local-runtime", { property: "bindCache", value: "ProductionRestaurantCache" }));
    expect(binding.source).toContain("  bindCache ProductionRestaurantCache\n  bindKeyValue LocalRuntimeState");

    const visibility = roundTrip(restaurant, edit("setVisibilityPermission", "view.restaurant.list", { value: "ManageRestaurants" }));
    expect(visibility.source).toContain('route restaurants at "/restaurants" view RestaurantList requires ManageRestaurants');
    expect(visibility.changedStableIds).toEqual(["view.restaurant.list", "navigation.app"]);
    const replacedCapability = applySemanticEdit(visibility.source, edit("setVisibilityPermission", "component.restaurant.toggle", { value: "OtherCapability" }));
    expect(replacedCapability.source).toContain("view RestaurantList requires OtherCapability");
    expect(failure(() => applySemanticEdit(restaurant, edit("setVisibilityPermission", "entity.restaurant", { value: "ManageRestaurants" }))).code).toBe("INCOMPATIBLE_TARGET");
  });

  it("changes component variants", () => {
    const result = roundTrip(restaurant, edit("changeVariant", "component.restaurant.toggle", { value: "dense" }));
    expect(result.source).toContain("  variant dense\n  emits RestaurantActiveChanged");
  });
});

describe("render tree edits", () => {
  it("wraps, reorders, slots, extracts, and adds repeat boundaries by render identity", () => {
    const wrapped = roundTrip(visual, edit("wrapLayout", "ui.cards.alpha", { layout: 'stack horizontal identity "ui.cards.alpha-wrap" gap 4' }));
    expect(wrapped.source).toContain('    stack horizontal identity "ui.cards.alpha-wrap" gap 4 {\n      text "Alpha" identity "ui.cards.alpha"\n    }\n');

    const reordered = roundTrip(visual, edit("moveToSlot", "ui.cards.beta", { beforeStableId: "ui.cards.alpha" }));
    expect(reordered.source.indexOf("ui.cards.beta")).toBeLessThan(reordered.source.indexOf("ui.cards.alpha"));
    expect(reordered.inverse[0]).toMatchObject({ kind: "moveToSlot", targetStableId: "ui.cards.beta", payload: { beforeStableId: "ui.cards.list" } });

    const slotted = roundTrip(visual, edit("moveToSlot", "ui.cards.alpha", { slot: "header" }));
    expect(slotted.source).toContain('    slot header {\n      text "Alpha" identity "ui.cards.alpha"\n    }\n');

    const extracted = roundTrip(visual, edit("extractComponent", "ui.cards.alpha", { name: "AlphaText" }));
    expect(extracted.source).toContain("instance AlphaText as alphaText {}");
    expect(extracted.source).toContain('component AlphaText identity "component.alpha-text" {\n  text "Alpha" identity "ui.cards.alpha"\n}');
    expect(extracted.inverse.map((request) => request.kind)).toEqual(["deleteDeclaration", "replaceDeclaration"]);

    const boundary = roundTrip(visual, edit("addStateBoundary", "ui.cards.list", { state: "empty", label: "No cards" }));
    expect(boundary.source).toContain('    }\n    empty { text "No cards" }\n  }');
    const ordered = applySemanticEdit(boundary.source, edit("addStateBoundary", "ui.cards.list", { state: "loading" }));
    expect(ordered.source).toContain('    loading { text "loading" }\n    empty { text "No cards" }');
    expect(failure(() => applySemanticEdit(visual, edit("addStateBoundary", "ui.cards.alpha", { state: "empty" }))).code).toBe("INCOMPATIBLE_TARGET");
    expect(failure(() => applySemanticEdit(visual, edit("addStateBoundary", "ui.cards.list", { state: "busy" }))).code).toBe("INVALID_PAYLOAD");
  });

  it("supports the legacy renderTree.0 property paths, design tokens, and bound actions", () => {
    let application = restaurant;
    const steps: Array<[SemanticEditKind, string, Record<string, unknown>]> = [
      ["updateProperty", "component.restaurant.toggle", { path: "renderTree.0.direction", value: "vertical" }],
      ["updateProperty", "component.restaurant.toggle", { path: "renderTree.0.gap", value: "14" }],
      ["applyDesignToken", "component.restaurant.toggle", { token: "card" }],
    ];
    for (const [kind, target, payload] of steps) {
      application = roundTrip(application, edit(kind, target, payload)).source;
    }
    expect(application).toContain('stack vertical gap 14 padding 4 align center style "card" {');
    expect(() => compile(application)).not.toThrow();
    // The legacy bindAction shape appends a root-level dispatch button (argument binding is left to the author).
    const bound = roundTrip(application, edit("bindAction", "component.restaurant.toggle", { value: "ToggleRestaurantActive", label: "Toggle" }));
    expect(bound.source).toContain('  button "Toggle" dispatches ToggleRestaurantActive\n}');
    expect(bound.inverse[0]).toMatchObject({ kind: "deleteRenderNode", targetStableId: "component.restaurant.toggle#renderTree.1" });
  });

  it("sets, orders, and clears render properties including emphasis inside a component stack", () => {
    const club = buildWorkspaceModel(privateClub);
    const navigationName = club.declarations.find((declaration) => declaration.id === "component:ClubNavigation")!.ui[0]!.children[0]!.children[1]!;
    expect(navigationName.stableId).toBe("ui.club.navigation-name");

    const tone = roundTrip(privateClub, edit("setRenderProperty", "ui.club.navigation-name", { property: "tone", value: "accent" }));
    expect(tone.source).toContain('text "Alder Club" identity "ui.club.navigation-name" style "nav-name" tone accent emphasis high');
    expect(tone.inverse[0]).toMatchObject({ kind: "setRenderProperty", targetStableId: "ui.club.navigation-name", payload: { property: "tone" } });

    const cleared = roundTrip(privateClub, edit("setRenderProperty", "ui.club.navigation-name", { property: "emphasis" }));
    expect(cleared.source).toContain('identity "ui.club.navigation-name" style "nav-name"\n');
    expect(cleared.inverse[0]?.payload).toEqual({ property: "emphasis", value: "high" });

    const stacked = `app Emphasis
component Hero identity "component.hero" {
  stack vertical identity "ui.hero.root" gap 12 {
    text "Welcome" identity "ui.hero.title" style "display"
    text "Plain" identity "ui.hero.copy"
  }
}
`;
    const emphasized = roundTrip(stacked, edit("setRenderProperty", "ui.hero.title", { property: "emphasis", value: "high" }));
    expect(emphasized.source).toContain('text "Welcome" identity "ui.hero.title" style "display" emphasis high\n');
    expect(emphasized.changedStableIds).toEqual(["component.hero", "ui.hero.title"]);
    const styled = roundTrip(stacked, edit("setRenderProperty", "ui.hero.copy", { property: "style", value: "lede" }));
    expect(styled.source).toContain('text "Plain" identity "ui.hero.copy" style "lede"\n');
    const chained = applySemanticEdits(stacked, [
      edit("setRenderProperty", "ui.hero.copy", { property: "style", value: "lede" }),
      edit("setRenderProperty", "ui.hero.copy", { property: "emphasis", value: "low" }),
      edit("setRenderProperty", "ui.hero.root", { property: "gap", value: 4 }),
      edit("setRenderProperty", "ui.hero.root", { property: "padding", value: 8 }),
      edit("setRenderProperty", "ui.hero.title", { property: "text", value: "Hello" }),
    ]);
    expect(chained.source).toContain('  stack vertical identity "ui.hero.root" gap 4 padding 8 {\n    text "Hello" identity "ui.hero.title" style "display"\n    text "Plain" identity "ui.hero.copy" style "lede" emphasis low\n');
    expect(chained.edits).toHaveLength(1);
    expect(applySemanticEdits(chained.source, chained.inverse).source).toBe(stacked);
    expect(failure(() => applySemanticEdit(stacked, edit("setRenderProperty", "ui.hero.copy", { property: "emphasis", value: "high" }))).code).toBe("INVALID_PAYLOAD");
    expect(failure(() => applySemanticEdit(stacked, edit("setRenderProperty", "ui.hero.root", { property: "direction" }))).code).toBe("INVALID_PAYLOAD");
    expect(failure(() => applySemanticEdit(stacked, edit("setRenderProperty", "ui.hero.root", { property: "columns", value: 2 }))).code).toBe("INVALID_PAYLOAD");
  });

  it("inserts, deletes, and reorders render nodes with derived or authored ids", () => {
    const inserted = roundTrip(visual, edit("insertRenderNode", "ui.cards.root", { index: 1, source: 'text "Middle" identity "ui.cards.middle"' }));
    expect(inserted.source).toContain('    text "Alpha" identity "ui.cards.alpha"\n    text "Middle" identity "ui.cards.middle"\n    text "Beta"');
    expect(inserted.changedStableIds).toEqual(["component.cards", "ui.cards.root", "ui.cards.middle"]);
    expect(inserted.inverse[0]).toMatchObject({ kind: "deleteRenderNode", targetStableId: "ui.cards.middle" });

    const appended = roundTrip(visual, edit("insertRenderNode", "component.cards", { parentStableId: "ui.cards.list", source: 'text "Tail"' }));
    expect(appended.source).toContain('      text card.name identity "ui.cards.name"\n      text "Tail"\n    }');
    expect(appended.inverse[0]?.targetStableId).toBe("ui.cards.list#renderTree.0.children.2.children.1".replace("ui.cards.list#", "component.cards#"));

    const emptyParent = roundTrip(demo, edit("insertRenderNode", "component.restaurant-card", { source: "stack horizontal {\n  text \"Nested\"\n}" }));
    expect(emptyParent.source).toContain('  }\n  stack horizontal {\n    text "Nested"\n  }\n}');

    const deleted = roundTrip(visual, edit("deleteRenderNode", "ui.cards.beta"));
    expect(deleted.source).not.toContain("ui.cards.beta");
    expect(deleted.inverse[0]).toMatchObject({ kind: "insertRenderNode", targetStableId: "component.cards", payload: { parentStableId: "ui.cards.root", index: 1, source: 'text "Beta" identity "ui.cards.beta"' } });

    const reordered = roundTrip(visual, edit("reorderRenderNode", "ui.cards.alpha", { index: 2 }));
    expect(reordered.source).toContain('    }\n    text "Alpha" identity "ui.cards.alpha"\n  }');
    expect(reordered.inverse[0]).toMatchObject({ kind: "reorderRenderNode", targetStableId: "ui.cards.alpha", payload: { index: 0 } });
    expect(applySemanticEdit(visual, edit("reorderRenderNode", "ui.cards.alpha", { index: 0 })).edits).toEqual([]);

    const derived = roundTrip(demo, edit("insertRenderNode", "view.restaurant-list#renderTree.0", { index: 0, source: 'text "First"' }));
    expect(derived.source).toContain('  stack vertical gap 12 { text "First" text "All restaurants" }');
    expect(derived.inverse[0]).toMatchObject({ kind: "deleteRenderNode", targetStableId: "view.restaurant-list#renderTree.0.children.0" });
    expect(applySemanticEdit(demo, edit("reorderRenderNode", "view.restaurant-list#renderTree.0.children.0", { index: 0 })).edits).toEqual([]);
  });
});

describe("safety and batching", () => {
  it("rejects unknown targets and invalid payloads without touching the source", () => {
    expect(failure(() => applySemanticEdit(demo, edit("updateProperty", "missing", { path: "title", value: "x" }))).code).toBe("UNKNOWN_TARGET");
    expect(failure(() => applySemanticEdit(demo, edit("updateProperty", "view.restaurant-list", {}))).code).toBe("INVALID_PAYLOAD");
    expect(failure(() => applySemanticEdit(demo, edit("insertRenderNode", "ui.restaurant-card.root", { source: "text \"x\"", index: -1 }))).code).toBe("INVALID_PAYLOAD");
    expect(failure(() => applySemanticEdit(demo, { ...edit("updateProperty", "view.restaurant-list", { path: "title", value: "x" }), kind: "explode" as SemanticEditKind })).code).toBe("INVALID_OPERATION");
    expect(failure(() => applySemanticEdit(demo, edit("wrapLayout", "entity.restaurant", {}))).code).toBe("INCOMPATIBLE_TARGET");
  });

  it("refuses edits that would leave the source unparsable", () => {
    const broken = failure(() => applySemanticEdit(demo, edit("replaceDeclaration", "view.restaurant-list", { source: "view Broken {" })));
    expect(broken.code).toBe("BROKEN_SOURCE");
    expect(broken.message).toContain("replaceDeclaration");
    expect(failure(() => applySemanticEdit(demo, edit("connectDeclarations", "view.restaurant-list", { property: "action", value: "Refresh" }))).code).toBe("BROKEN_SOURCE");
    expect(failure(() => applySemanticEdit(visual, edit("moveToSlot", "ui.cards.alpha", { slot: "content" }))).code).toBe("BROKEN_SOURCE");
    expect(failure(() => applySemanticEdit(visual, edit("deleteRenderNode", "ui.cards.name"))).code).toBe("BROKEN_SOURCE");
  });

  it("still edits sources that already carry syntax errors elsewhere", () => {
    const damaged = `${demo}\nview Dangling {\n  title "Oops"\n`;
    const result = applySemanticEdit(damaged, edit("updateProperty", "view.restaurant-list", { path: "title", value: '"Places"' }));
    expect(result.source).toContain('title "Places"');
    expect(result.source).toContain("view Dangling");
  });

  it("applies batches sequentially and atomically", () => {
    expect(failure(() => applySemanticEdits(demo, [
      edit("updateProperty", "view.restaurant-list", { path: "title", value: '"Changed"' }),
      edit("updateProperty", "missing", { path: "title", value: '"Invalid"' }),
    ])).code).toBe("UNKNOWN_TARGET");

    const batch = applySemanticEdits(demo, [
      edit("updateProperty", "view.restaurant-list", { path: "title", value: '"Changed"' }),
      edit("renameDeclaration", "query:Restaurants", { name: "AllRestaurants" }),
    ]);
    expect(batch.source).toContain('title "Changed"');
    expect(batch.source).toContain("data AllRestaurants");
    expect(batch.changedStableIds).toEqual(["view.restaurant-list", "query.restaurants", "query.all-restaurants"]);
    expect(batch.inverse.map((request) => request.kind)).toEqual(["renameDeclaration", "updateProperty"]);
    expect(batch.edits).toHaveLength(1);
    expect(applySemanticEdits(batch.source, batch.inverse).source).toBe(demo);
    expect(applySemanticEdits(demo, [])).toEqual({ source: demo, edits: [], changedStableIds: [], inverse: [] });
  });
});
