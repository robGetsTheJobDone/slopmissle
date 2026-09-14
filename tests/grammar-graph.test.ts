import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, type WorkspaceModel } from "@slopmissle/dsl";
import { canvasSurfaces, nodeSummary, reorderOperation } from "../apps/grammar-graph/src/canvas-model.js";
import { defaultStyleVariant, resolveOperations, styleDependentProperties } from "../apps/grammar-graph/src/edit-resolution.js";
import { annotateForTarget, connectedIds, graphCoordinate, graphFromModel, graphNodeRadius, graphSelectionState, isTargetScoped } from "../apps/grammar-graph/src/graph-model.js";
import { inspectorPresentation, propertyEditOperations, renderNodeSchema, targetPresentation } from "../apps/grammar-graph/src/inspector-model.js";
import { completionSuggestions, declarationAt, definitionAt, diagnosticMarkers, formatSource, hoverAt, languageKeywords, referencesAt } from "../apps/grammar-graph/src/language-support.js";
import { createPreviewRendererPackage } from "../apps/grammar-graph/src/preview-package.js";
import { declarationAtOffset, findDeclaration, findUiNode, ownerDeclaration, selectionAtOffset, walkUi } from "../apps/grammar-graph/src/store.js";

const clubSource = readFileSync("examples/private-club/app.slop", "utf8");
const restaurantSource = readFileSync("examples/restaurant/app.slop", "utf8");
const club = buildWorkspaceModel(clubSource);
const restaurant = buildWorkspaceModel(restaurantSource);
const toggleTitle = "component.restaurant.toggle#renderTree.0.children.0";

const selection = (model: WorkspaceModel, stableId: string | undefined) => ({ model, selection: { stableId, origin: "graph" as const } });

describe("workspace graph adapter", () => {
  it("projects declarations, aggregated references, and containment edges", () => {
    const graph = graphFromModel(restaurant);
    expect(graph.name).toBe(restaurant.app!.name);
    expect(graph.nodes.some((node) => node.kind === "app")).toBe(true);
    expect(graph.nodes.map((node) => node.name)).toEqual(expect.arrayContaining(["Restaurant", "Restaurants", "RestaurantToggle"]));
    expect(graph.edges.every((edge) => edge.count >= 1)).toBe(true);
    expect(graph.edges.some((edge) => edge.kind === "contains")).toBe(true);
    const entity = graph.nodes.find((node) => node.name === "Restaurant")!;
    expect(connectedIds(graph, entity.id).size).toBeGreaterThan(0);
    expect(connectedIds(graph, undefined).size).toBe(0);
    expect(graphSelectionState(entity, undefined, graph)).toEqual({ selected: false, muted: false });
    expect(graphSelectionState(entity, entity.stableId, graph)).toEqual({ selected: true, muted: false });
    const unrelated = graph.nodes.find((node) => node.kind === "designToken")!;
    expect(graphSelectionState(unrelated, entity.stableId, graph).muted).toBe(true);
    expect(graphNodeRadius("application")).toBe(12);
    expect(graphNodeRadius("runtime")).toBe(8);
    expect(graphCoordinate(undefined)).toBe(0);
    expect(graphCoordinate(-2)).toBe(-2);
  });

  it("filters by query without leaving dangling edges", () => {
    const filtered = graphFromModel(restaurant, { query: "restaurant" });
    expect(filtered.nodes.length).toBeGreaterThan(0);
    expect(filtered.nodes.length).toBeLessThan(graphFromModel(restaurant).nodes.length);
    const ids = new Set(filtered.nodes.map((node) => node.id));
    for (const edge of filtered.edges) {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    }
    expect(filtered.edges.some((edge) => edge.kind === "contains")).toBe(false);
  });

  it("annotates declarations against the selected build target", () => {
    expect(club.targets.map((target) => target.name)).toEqual(["Local", "Expo", "PostgresReact", "PostgresExpo"]);
    const annotation = annotateForTarget(club, "PostgresExpo");
    expect(annotation.targetName).toBe("PostgresExpo");
    expect(annotation.boundIds).toContain("target:PostgresExpo");
    expect(annotation.boundIds).toContain("deployment:ProductionClubRuntime");
    expect(annotation.boundIds).toContain("integration:PaymentGateway");
    expect(annotation.dimmedIds).toContain("deployment:LocalClubRuntime");
    expect(annotation.dimmedIds).toContain("target:Local");
    expect(annotation.boundIds.has("deployment:LocalClubRuntime")).toBe(false);

    const graph = graphFromModel(club, { targetName: "PostgresExpo" });
    expect(graph.nodes.find((node) => node.id === "target:PostgresExpo")!.state).toBe("bound");
    expect(graph.nodes.find((node) => node.id === "deployment:LocalClubRuntime")!.state).toBe("dimmed");
    expect(graph.nodes.find((node) => node.id === "deployment:ProductionClubRuntime")!.state).toBe("bound");
    expect(graph.nodes.find((node) => node.kind === "entity")!.state).toBe("normal");

    expect(annotateForTarget(club, "Nope")).toEqual({ targetName: undefined, boundIds: new Set(), dimmedIds: new Set() });
    expect(isTargetScoped("target")).toBe(true);
    expect(isTargetScoped("searchAdapter")).toBe(true);
    expect(isTargetScoped("entity")).toBe(false);
  });
});

describe("workspace selection helpers", () => {
  it("resolves declarations, render nodes, and offsets to stable ids", () => {
    const component = findDeclaration(restaurant, "component.restaurant.toggle")!;
    expect(component.kind).toBe("component");
    expect(findDeclaration(restaurant, component.id)).toBe(component);
    expect(findDeclaration(restaurant, undefined)).toBeUndefined();
    expect(findUiNode(restaurant, "missing")).toBeUndefined();
    const located = findUiNode(restaurant, toggleTitle)!;
    expect(located.declaration).toBe(component);
    expect(located.node.kind).toBe("text");
    expect(located.parent?.kind).toBe("stack");
    expect(located.index).toBe(0);
    expect(ownerDeclaration(restaurant, toggleTitle)).toBe(component);
    expect(ownerDeclaration(restaurant, component.stableId)).toBe(component);
    expect(declarationAtOffset(restaurant, component.span.start + 1)).toBe(component);
    expect(declarationAtOffset(restaurant, -1)).toBeUndefined();
    expect(selectionAtOffset(restaurant, located.node.span.start + 1)).toBe(toggleTitle);
    expect(selectionAtOffset(restaurant, component.span.start)).toBe(component.stableId);
    expect(selectionAtOffset(restaurant, -1)).toBeUndefined();
    const visited: string[] = [];
    walkUi(component.ui, (node) => visited.push(node.stableId));
    expect(visited[0]).toBe(component.ui[0]!.stableId);
    expect(visited).toContain(toggleTitle);
  });
});

describe("canvas model", () => {
  it("flattens render trees into depth-ordered rows with readable summaries", () => {
    const surfaces = canvasSurfaces(restaurant);
    expect(surfaces.length).toBeGreaterThan(0);
    const toggle = surfaces.find((surface) => surface.declaration.stableId === "component.restaurant.toggle")!;
    expect(toggle.rows[0]!.depth).toBe(0);
    expect(toggle.rows.some((row) => row.depth === 1)).toBe(true);
    expect(toggle.rows.every((row) => row.derived)).toBe(true);
    expect(nodeSummary(toggle.rows[0]!.node)).toContain("direction horizontal");
    expect(nodeSummary({ ...toggle.rows[1]!.node, properties: { text: "Hi", style: "title", emphasis: "high" } })).toBe('Hi · style "title" · emphasis high');
  });

  it("reorders siblings only, and never across parents or onto itself", () => {
    const source = 'app Order\ncomponent Cards identity "component.cards" {\n  stack vertical identity "ui.root" {\n    text "A" identity "ui.a"\n    text "B" identity "ui.b"\n    stack vertical identity "ui.nested" { text "C" identity "ui.c" }\n  }\n}\n';
    const model = buildWorkspaceModel(source);
    expect(reorderOperation(model, "ui.b", "ui.a", 3)).toMatchObject({ kind: "reorderRenderNode", targetStableId: "ui.b", expectedSourceVersion: 3, payload: { index: 0 } });
    expect(reorderOperation(model, "ui.a", "ui.a", 0)).toBeUndefined();
    expect(reorderOperation(model, "ui.a", "ui.c", 0)).toBeUndefined();
    expect(reorderOperation(model, "ui.missing", "ui.a", 0)).toBeUndefined();
  });
});

describe("inspector model", () => {
  it("presents declarations, render nodes, and unknown selections", () => {
    expect(inspectorPresentation(selection(restaurant, undefined))).toEqual({ empty: true, fields: [], connections: [] });
    const declaration = inspectorPresentation(selection(restaurant, "component.restaurant.toggle"));
    expect(declaration).toMatchObject({ empty: false, name: "RestaurantToggle", kind: "component · interface" });
    expect(declaration.location).toContain("component.restaurant.toggle");
    expect(declaration.connections.length).toBeGreaterThan(0);
    expect(declaration.target).toBeUndefined();

    const node = inspectorPresentation(selection(restaurant, toggleTitle));
    expect(node.kind).toBe("text · render node");
    expect(node.owner).toEqual({ name: "RestaurantToggle", stableId: "component.restaurant.toggle" });
    const keys = node.fields.map((field) => field.key);
    expect(keys).toContain("text");
    for (const entry of renderNodeSchema.text!) expect(keys).toContain(entry.key);
    expect(node.fields.find((field) => field.key === "emphasis")).toMatchObject({ value: "", editable: true, options: ["low", "regular", "high"] });

    expect(inspectorPresentation(selection(restaurant, "nothing.here"))).toMatchObject({ empty: false, kind: "Unknown selection", fields: [], connections: [] });
  });

  it("presents the selected build target with its bindings and environment keys", () => {
    const target = club.targets.find((candidate) => candidate.name === "PostgresExpo")!;
    const presentation = targetPresentation(club, target);
    expect(presentation).toMatchObject({ name: "PostgresExpo", dialect: "postgres", template: "expo-native", deploymentId: "deployment.club.production", environment: "production" });
    expect(presentation.bindings.map((binding) => binding.adapterName)).toEqual(["PaymentGateway", "MemberMessaging"]);
    expect(presentation.environmentKeys).toEqual(["PAYMENT_GATEWAY_ENDPOINT", "MEMBER_MESSAGING_ENDPOINT"]);
    const inspected = inspectorPresentation(selection(club, target.stableId));
    expect(inspected.target?.environmentKeys).toEqual(presentation.environmentKeys);
  });

  it("builds property edits only for real changes, and repairs style-dependent ones", () => {
    const state = { ...selection(restaurant, toggleTitle), sourceVersion: 4 };
    expect(propertyEditOperations(state, "text", 'restaurant.name + " restaurant"')).toBeUndefined();
    expect(propertyEditOperations(state, "identity", "nope")).toBeUndefined();
    const emphasis = propertyEditOperations(state, "emphasis", "high")!;
    expect(emphasis.operations.map((operation) => operation.payload.property)).toEqual(["style", "emphasis"]);
    expect(emphasis.operations.every((operation) => operation.expectedSourceVersion === 4)).toBe(true);
    expect(emphasis.assumptions).toHaveLength(1);
    const gap = propertyEditOperations({ ...selection(restaurant, "component.restaurant.toggle#renderTree.0"), sourceVersion: 0 }, "gap", "16")!;
    expect(gap.operations).toEqual([expect.objectContaining({ kind: "setRenderProperty", payload: { property: "gap", value: 16 } })]);
    const cleared = propertyEditOperations({ ...selection(restaurant, "component.restaurant.toggle#renderTree.0"), sourceVersion: 0 }, "padding", "")!;
    expect(cleared.operations[0]!.payload).toEqual({ property: "padding" });

    const declarationState = { ...selection(restaurant, "component.restaurant.toggle"), sourceVersion: 1 };
    expect(propertyEditOperations(declarationState, "name", "RestaurantSwitch")!.operations[0]).toMatchObject({ kind: "renameDeclaration", payload: { name: "RestaurantSwitch" } });
    expect(propertyEditOperations(declarationState, "name", "RestaurantToggle")).toBeUndefined();
    expect(propertyEditOperations({ ...selection(restaurant, undefined), sourceVersion: 0 }, "name", "X")).toBeUndefined();
  });
});

describe("edit resolution", () => {
  it("inserts a style variant exactly once before style-dependent properties", () => {
    expect([...styleDependentProperties]).toEqual(["emphasis", "tone", "density"]);
    expect(defaultStyleVariant(restaurant)).toBeTypeOf("string");
    expect(defaultStyleVariant(buildWorkspaceModel("app Bare\n"))).toBe("title");
    const base = { targetStableId: toggleTitle, expectedSourceVersion: 0 } as const;
    const resolved = resolveOperations(restaurant, [
      { ...base, operationId: "one", kind: "setRenderProperty", payload: { property: "emphasis", value: "high" } },
      { ...base, operationId: "two", kind: "setRenderProperty", payload: { property: "tone", value: "accent" } },
    ]);
    expect(resolved.operations.map((operation) => operation.payload.property)).toEqual(["style", "emphasis", "tone"]);
    expect(resolved.assumptions).toHaveLength(1);

    const explicit = resolveOperations(restaurant, [
      { ...base, operationId: "style", kind: "setRenderProperty", payload: { property: "style", value: "lede" } },
      { ...base, operationId: "emphasis", kind: "setRenderProperty", payload: { property: "emphasis", value: "high" } },
    ]);
    expect(explicit.operations).toHaveLength(2);
    expect(explicit.assumptions).toEqual([]);

    const clearing = resolveOperations(restaurant, [{ ...base, operationId: "clear", kind: "setRenderProperty", payload: { property: "emphasis" } }]);
    expect(clearing.operations).toHaveLength(1);
    const styled = resolveOperations(restaurant, [{ operationId: "styled", kind: "setRenderProperty", targetStableId: "component.restaurant.toggle#renderTree.0", expectedSourceVersion: 0, payload: { property: "gap", value: 2 } }]);
    expect(styled.assumptions).toEqual([]);
  });
});

describe("Monaco language support", () => {
  it("derives completion, hover, definition, references, markers, and formatting from the model", () => {
    const suggestions = completionSuggestions(restaurant);
    expect(suggestions.filter((suggestion) => suggestion.kind === "keyword").map((suggestion) => suggestion.label)).toEqual(languageKeywords);
    expect(suggestions.some((suggestion) => suggestion.kind === "declaration" && suggestion.label === "Restaurant")).toBe(true);

    const entity = findDeclaration(restaurant, "entity.restaurant")!;
    const nameOffset = entity.nameSpan.start;
    expect(declarationAt(restaurant, nameOffset)).toBe(entity);
    expect(hoverAt(restaurant, nameOffset)!.title).toContain("entity Restaurant");
    expect(hoverAt(restaurant, nameOffset)!.detail).toContain("entity.restaurant");
    expect(hoverAt(restaurant, 0)).toBeUndefined();
    expect(definitionAt(restaurant, nameOffset)).toEqual(entity.nameSpan);
    expect(definitionAt(restaurant, 0)).toBeUndefined();
    const references = referencesAt(restaurant, nameOffset);
    expect(references[0]).toEqual(entity.nameSpan);
    expect(references.length).toBeGreaterThan(1);
    expect(referencesAt(restaurant, 0)).toEqual([]);

    const reference = restaurant.references.find((candidate) => candidate.to === entity.id)!;
    expect(declarationAt(restaurant, reference.span.start)).toBe(entity);

    expect(diagnosticMarkers([{ code: "X", message: "broke" }, { code: "Y", message: "here", line: 4, column: 9 }])).toEqual([
      { message: "X: broke", startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 2 },
      { message: "Y: here", startLineNumber: 4, startColumn: 9, endLineNumber: 4, endColumn: 10 },
    ]);
    expect(formatSource(["app A   ", "  entity B  ", "", ""])).toBe("app A\n  entity B\n");
  });
});

describe("grammar graph React preview", () => {
  it("declares every semantic primitive used by the style template, including images", () => {
    const package_ = createPreviewRendererPackage({ id: "preview", name: "Preview", modes: ["light"], tokens: [] });
    expect(package_.catalog.map((entry) => entry.component)).toContain("image");
  });
});

describe("AI Slopmissle language grounding", () => {
  it("documents declaration ordering, authorization, pages, and compiler repair rules", () => {
    const guide = readFileSync(new URL("../apps/grammar-graph/ai-language-guide.md", import.meta.url), "utf8");
    expect(guide).toContain("All `target Name { ... }` blocks must remain last");
    expect(guide).toContain("Policies authorize queries or mutations, not action aliases");
    expect(guide).toContain("Only `view` declarations are pages");
    expect(guide).toContain("The compiler is authoritative");
  });

  it("includes the complete canonical grammar and covers every declaration family in the architecture guide", () => {
    const grammar = readFileSync(new URL("../packages/dsl/src/slopmissle.langium", import.meta.url), "utf8");
    const architecture = readFileSync(new URL("../apps/grammar-graph/ai-language-architecture.md", import.meta.url), "utf8");
    const declarationUnion = grammar.match(/type Declaration\s*=([\s\S]*?);/)?.[1] ?? "";
    const declarationTypes = [...declarationUnion.matchAll(/([A-Z][A-Za-z]+Declaration)/g)].map((match) => match[1]!);
    expect(declarationTypes.length).toBeGreaterThan(60);
    const missing = declarationTypes.filter((type) => {
      const readable = type.replace(/Declaration$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
      return !architecture.toLowerCase().includes(readable);
    });
    expect(missing).toEqual([]);
    expect(grammar).toContain("BuildTarget returns BuildTarget");
  });
});
