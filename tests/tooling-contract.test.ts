import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { compile, semanticRenameReferenceSpans } from "@slopmissle/dsl";
import type { UiIr, UiNode } from "@slopmissle/ui";
import { handleCompileRequest, matchesCompileResponse, parseCompileRequest } from "../apps/grammar-graph/src/compiler-protocol.js";
import { registerCompilerWorker } from "../apps/grammar-graph/src/compiler-worker.js";
import { applySemanticOperations, SemanticHistory, SemanticOperationError, validateSemanticOperation } from "../apps/grammar-graph/src/semantic-operations.js";
import { disposeResources } from "../apps/grammar-graph/src/dispose-resources.js";
import { parseSlopmissleApplication } from "../apps/grammar-graph/src/slopmissle-parser.js";
import { activateLanguageExtension } from "../apps/vscode/src/extension-runtime.js";
import { bootLanguageServer } from "../apps/vscode/src/server-runtime.js";
import { connectedDeclarationIds, editableStableIdFor, flattenUiNodes, graphCoordinate, graphNodeRadius, graphSelectionState, inspectorPresentation, projectAiDiagnostics, projectRenderableGraph, propertyOperationSpecs, proposalPresentation, repairedPlanLabels, revealSelectionTarget, selectedSurfaceId } from "../apps/grammar-graph/src/main-decisions.js";

const operation = (overrides: Record<string, unknown> = {}) => ({
  operationId: "operation-1",
  kind: "updateProperty",
  targetStableId: "entity:Record",
  expectedSourceVersion: 0,
  payload: { path: "description", value: "Updated" },
  ...overrides,
});

describe("grammar graph compiler protocol", () => {
  it("registers the worker transport and returns protocol-safe responses", () => {
    let listener: ((event: MessageEvent) => void) | undefined;
    const posted: unknown[] = [];
    registerCompilerWorker({
      addEventListener: (_kind, callback) => { listener = callback as (event: MessageEvent) => void; },
      postMessage: (value) => posted.push(value),
    });
    listener?.(new MessageEvent("message", { data: { kind: "compile", requestId: -1 } }));
    expect(posted).toEqual([expect.objectContaining({ kind: "protocol-error" })]);
  });

  it("strictly validates untrusted worker requests and never throws from the boundary", () => {
    for (const input of [null, [], { kind: "other" }, { kind: "compile", requestId: -1, source: "", sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: 0, extra: true }, Object.create({ kind: "compile" })]) {
      expect(handleCompileRequest(input)).toMatchObject({ kind: "protocol-error", diagnostics: [{ code: "INVALID_COMPILE_REQUEST" }] });
    }
    const hostile = new Proxy({}, { getPrototypeOf() { throw new Error("hostile prototype"); } });
    expect(handleCompileRequest(hostile)).toMatchObject({ kind: "protocol-error" });
    expect(() => parseCompileRequest({ kind: "compile", requestId: Number.MAX_SAFE_INTEGER + 1, source: "", sourceVersion: 0 })).toThrow("safe integer");
    for (const invalid of [
      { kind: "compile", requestId: 1.5, source: "", sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: 3, sourceVersion: 0 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: -1 },
      { kind: "compile", requestId: 1, source: "", sourceVersion: 0, purpose: "other" },
    ]) expect(() => parseCompileRequest(invalid)).toThrow();
    const nullPrototype = Object.assign(Object.create(null), { kind: "compile", requestId: 1, source: "app Empty", sourceVersion: 0 });
    expect(parseCompileRequest(nullPrototype).purpose).toBeUndefined();
  });

  it("echoes request identity and produces diagnostics without losing the parsed graph", () => {
    const result = handleCompileRequest({ kind: "compile", requestId: 7, sourceVersion: 3, purpose: "proposal", source: "app Broken\nentity Record {" });
    expect(result).toMatchObject({ kind: "compiled", requestId: 7, sourceVersion: 3, purpose: "proposal" });
    expect(result.graph.nodes).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Broken" }), expect.objectContaining({ name: "Record" })]));
    expect(result.diagnostics.length).toBeGreaterThan(0);

    const valid = handleCompileRequest({ kind: "compile", requestId: 8, sourceVersion: 4, source: readFileSync("examples/restaurant-sqlite/app.slop", "utf8") });
    expect(valid).toMatchObject({ kind: "compiled", requestId: 8, sourceVersion: 4, diagnostics: [] });
    expect(valid.ui?.surfaces.length).toBeGreaterThan(0);
    expect(matchesCompileResponse(valid, { requestId: 8, sourceVersion: 4, purpose: "editor" })).toBe(true);
    expect(matchesCompileResponse(valid, { requestId: 9, sourceVersion: 4, purpose: "editor" })).toBe(false);
  });
});

describe("grammar graph browser decisions", () => {
  it("builds property operations only for meaningful authored changes", () => {
    const empty = {
      name: "Card", direction: "", gap: "", style: "card", variant: "compact", query: "Rows",
      action: "", visibility: "View", fieldName: "", fieldType: "",
    };
    expect(propertyOperationSpecs({ name: "Card", source: 'component Card { style "card" variant compact data Rows requires View }' }, empty)).toEqual([]);
    expect(propertyOperationSpecs({ name: "Card", source: "component Card {}" }, {
      name: "Panel", direction: "horizontal", gap: "12", style: "card", variant: "compact", query: "Rows",
      action: "Save", visibility: "View", fieldName: "subtitle", fieldType: "string",
    }).map(({ kind }) => kind)).toEqual([
      "renameDeclaration", "updateProperty", "updateProperty", "applyDesignToken", "changeVariant",
      "bindQuery", "bindAction", "setVisibilityPermission", "addField",
    ]);
    const blank = { ...empty, style: "", variant: "", query: "", visibility: "" };
    expect(propertyOperationSpecs({ name: "Card", source: "component Card {}" }, { ...blank, fieldName: "only-name" })).toEqual([]);
    expect(propertyOperationSpecs({ name: "Card", source: "component Card {}" }, { ...blank, fieldType: "only-type" })).toEqual([]);
  });

  it("renders every proposal state, sign, count, and AI repair label", () => {
    expect(proposalPresentation({ operationCount: 1, nodeDelta: 0, edgeDelta: 2, validation: "pending", diagnostics: [] })).toEqual({
      operationCount: "1 typed operation", graphDiff: "Graph +0 nodes · +2 edges",
      validation: "Patch schema valid · compiling proposal…", statusClass: "ai-status status-working",
      statusText: "Compiling proposal…", acceptDisabled: true,
    });
    expect(proposalPresentation({ operationCount: 2, nodeDelta: -1, edgeDelta: -2, validation: "passed", diagnostics: [] })).toMatchObject({
      operationCount: "2 typed operations", graphDiff: "Graph -1 nodes · -2 edges",
      validation: "Compiler, UI IR, and renderer capabilities valid", statusClass: "ai-status status-ready", acceptDisabled: false,
    });
    expect(proposalPresentation({ operationCount: 0, nodeDelta: 1, edgeDelta: -1, validation: "failed", diagnostics: [{ code: "BAD", message: "first" }, { code: "WORSE", message: "second" }] })).toMatchObject({
      validation: "Rejected · first · second", statusClass: "ai-status status-error", statusText: "first · second", acceptDisabled: true,
    });
    expect(repairedPlanLabels("model", "Summary", 1)).toEqual({ status: "model produced a compiler-valid plan", title: "Summary" });
    expect(repairedPlanLabels("model", "", 2)).toEqual({ status: "model produced a compiler-valid plan · repaired after 1 compiler pass", title: "AI semantic proposal · compiler-repaired in 2 attempts" });
    expect(repairedPlanLabels("model", "Summary", 3).status).toContain("2 compiler passes");
  });

  it("projects only present AI diagnostic coordinates", () => {
    expect(projectAiDiagnostics([
      { code: "A", message: "plain" },
      { code: "B", message: "located", line: 0, column: 0, targetId: "node.zero" },
    ])).toEqual([
      { code: "A", message: "plain" },
      { code: "B", message: "located", line: 0, column: 0, targetId: "node.zero" },
    ]);
  });

  it("projects authored and virtual UI graph nodes deterministically before D3 rendering", () => {
    const source = 'app Graph\ncomponent Card identity "surface.card" {\n  stack vertical identity "ui.one" { text "x" }\n}\n';
    const graph = parseSlopmissleApplication(source);
    const nodes = [
      { kind: "text", value: "derived" },
      { kind: "text", id: "ui.by-id", value: "id" },
      { kind: "stack", identity: "ui.one", children: [{ kind: "text", identity: "ui.one", value: "duplicate" }], alternate: [], loading: [], empty: [], error: [], fallback: [] },
    ] as unknown as UiNode[];
    expect(flattenUiNodes(nodes).map((item) => [item.id, item.depth])).toEqual([
      [undefined, 0], ["ui.by-id", 0], ["ui.one", 0], ["ui.one", 1],
    ]);
    const ui = { surfaces: [{ id: "surface.card", name: "Card", kind: "component", roots: [], nodes }], themes: [], capabilities: [] } as unknown as UiIr;
    const projected = projectRenderableGraph({ graph, ui, source, query: "" });
    expect(projected.nodes.map((node) => node.stableId)).toEqual(expect.arrayContaining(["surface.card", "ui.by-id", "ui.one"]));
    expect(projected.nodes.filter((node) => node.stableId === "ui.one")).toHaveLength(1);
    expect(projected.nodes.find((node) => node.stableId === "ui.one")).toMatchObject({ line: 3, source: expect.stringContaining("ui.one") });
    expect(projected.edges).toContainEqual(expect.objectContaining({ source: "component:Card", target: "ui:ui.one", kind: "renders" }));
    expect(projectRenderableGraph({ graph, ui, source, query: "BY-ID" }).nodes.map((node) => node.stableId)).toEqual(["ui.by-id"]);
    expect(projectRenderableGraph({ graph, ui, source, query: "text" }).nodes.map((node) => node.stableId)).toEqual(["ui.by-id"]);
    const orphanUi = { ...ui, surfaces: [{ ...ui.surfaces[0], id: "surface.orphan" }] } as never;
    expect(projectRenderableGraph({ graph, ui: orphanUi, source: "", query: "" }).edges.some((edge) => edge.kind === "renders")).toBe(false);
    expect(projectRenderableGraph({ graph, ui: undefined, source, query: "" }).nodes).toEqual(graph.nodes);
    expect(graphNodeRadius("application")).toBe(12);
    expect(graphNodeRadius("runtime")).toBe(8);
    expect(graphCoordinate(undefined)).toBe(0);
    expect(graphCoordinate(-2)).toBe(-2);
  });

  it("resolves editor identities, inspector states, and preview surface defaults", () => {
    const source = 'app Inspect\ncomponent Card identity "surface.card" {\n  stack vertical gap 12 style "panel" variant compact identity "ui.child" {\n    data Rows\n    requires ViewCards\n  }\n}\n';
    const graph = parseSlopmissleApplication(source);
    const node = graph.nodes.find((candidate) => candidate.name === "Card")!;
    const ui = { surfaces: [
      { id: "surface.card", name: "Card", kind: "component", roots: [], nodes: [] },
      { id: "surface.view", name: "View", kind: "view", roots: [], nodes: [] },
      { id: "surface.deep", name: "Deep", kind: "component", roots: [], nodes: [] },
    ], themes: [], capabilities: [] } as unknown as UiIr;
    expect(editableStableIdFor(graph, ui, source, undefined)).toBeUndefined();
    expect(editableStableIdFor(graph, ui, source, node.id)).toBe("surface.card");
    expect(editableStableIdFor(graph, ui, source, "ui.child")).toBe("ui.child");
    expect(editableStableIdFor(graph, ui, "", "surface.deep.child")).toBe("surface.deep");
    expect(editableStableIdFor(graph, ui, "", "missing")).toBeUndefined();
    expect(inspectorPresentation(undefined, undefined)).toEqual({ empty: true });
    expect(inspectorPresentation(undefined, "ui.unknown")).toEqual({ empty: false, kind: "Render node", name: "ui.unknown", location: "Nested UI identity" });
    expect(inspectorPresentation(node, undefined)).toMatchObject({ empty: false, kind: "component · interface", name: "Card", location: "surface.card · line 2", gap: "12", style: "panel", variant: "compact", query: "Rows", visibility: "ViewCards" });
    expect(inspectorPresentation(node, "ui.child")).toMatchObject({ kind: "Render node · component owner", location: "ui.child → surface.card · line 2" });
    const plain = { ...node, source: "component Plain {}" };
    expect(inspectorPresentation(plain, plain.stableId)).toMatchObject({ gap: "", style: "", variant: "", query: "", visibility: "" });
    expect(selectedSurfaceId(ui, "surface.card")).toBe("surface.card");
    expect(selectedSurfaceId(ui, "missing")).toBe("surface.view");
    expect(selectedSurfaceId({ ...ui, surfaces: ui.surfaces.filter((surface: { kind: string }) => surface.kind !== "view") } as never, "missing")).toBe("surface.card");
    expect(selectedSurfaceId(undefined, "missing")).toBeUndefined();
  });

  it("classifies graph selection, reveal targets, and connected AI context", () => {
    const graph = parseSlopmissleApplication("app Graph\nentity Record { id: string }\nquery Rows { from Record }\nentity Other { id: string }\n");
    const app = graph.nodes.find((node) => node.kind === "app")!;
    const record = graph.nodes.find((node) => node.name === "Record")!;
    const rows = graph.nodes.find((node) => node.name === "Rows")!;
    const other = graph.nodes.find((node) => node.name === "Other")!;
    expect(graphSelectionState(record, undefined, graph)).toEqual({ selected: false, muted: false });
    expect(graphSelectionState(record, record.stableId, graph)).toEqual({ selected: true, muted: false });
    expect(graphSelectionState(app, record.stableId, graph)).toEqual({ selected: false, muted: false });
    expect(graphSelectionState(rows, record.stableId, graph)).toEqual({ selected: false, muted: false });
    expect(graphSelectionState(other, rows.stableId, graph)).toEqual({ selected: false, muted: true });
    expect(revealSelectionTarget(graph, "", record.stableId, record.stableId)).toEqual({ node: record });
    expect(revealSelectionTarget(graph, "", undefined, undefined)).toBeUndefined();
    expect(revealSelectionTarget(graph, "", "ui.missing", undefined)).toBeUndefined();
    expect(revealSelectionTarget(graph, 'identity "ui.child"', "ui.child", undefined)).toEqual({ identityOffset: 0 });
    expect([...connectedDeclarationIds(graph, undefined)]).toEqual([]);
    const connected = connectedDeclarationIds(graph, record);
    expect(connected.has(app.id)).toBe(true);
    expect(connected.has(rows.id)).toBe(true);
    expect(connected.has(other.id)).toBe(false);
  });
});

describe("semantic editor operations", () => {
  const source = `app Ops\nentity Record {\n  description: string\n}\n`;

  it("rejects empty, duplicate, inherited, hostile, unknown, and stale operations", () => {
    expect(() => applySemanticOperations(source, 0, [])).toThrow("At least one");
    expect(() => applySemanticOperations(source, 0, [operation(), operation()])).toThrow("IDs must be unique");
    expect(() => validateSemanticOperation(Object.assign(Object.create({ hidden: true }), operation()))).toThrow("plain object");
    expect(() => validateSemanticOperation(1)).toThrow("plain object");
    expect(() => validateSemanticOperation({ ...operation(), extra: true })).toThrow("unknown fields");
    expect(() => validateSemanticOperation({ ...operation(), payload: new Date() })).toThrow("plain object");
    expect(() => validateSemanticOperation({ ...operation(), expectedSourceVersion: Number.MAX_SAFE_INTEGER + 1 })).toThrow("safe integer");
    const hostile = new Proxy({}, { getPrototypeOf() { throw new Error("trap"); } });
    expect(() => validateSemanticOperation(hostile)).toThrow(SemanticOperationError);
    expect(() => applySemanticOperations(source, 1, [operation()])).toThrow("proposal targets another version");
    expect(() => applySemanticOperations(source, Number.MAX_SAFE_INTEGER + 1, [operation()])).toThrow("safe integer");
    for (const field of ["operationId", "kind", "targetStableId", "expectedSourceVersion", "payload"]) {
      const missing = { ...operation() } as Record<string, unknown>; delete missing[field];
      expect(() => validateSemanticOperation(missing)).toThrow(`missing ${field}`);
    }
    expect(() => validateSemanticOperation({ ...operation(), operationId: "" })).toThrow("non-empty");
    expect(() => validateSemanticOperation({ ...operation(), operationId: 1 })).toThrow("non-empty");
    expect(() => validateSemanticOperation({ ...operation(), kind: "unknown" })).toThrow("Unknown operation");
    expect(() => validateSemanticOperation({ ...operation(), targetStableId: "" })).toThrow("non-empty");
    expect(() => validateSemanticOperation({ ...operation(), targetStableId: 1 })).toThrow("non-empty");
    expect(() => validateSemanticOperation({ ...operation(), expectedSourceVersion: -1 })).toThrow("safe integer");
    expect(() => validateSemanticOperation({ ...operation(), expectedSourceVersion: 1.5 })).toThrow("safe integer");
    expect(validateSemanticOperation({ ...operation(), payload: Object.assign(Object.create(null), { path: "description", value: "x" }) }).kind).toBe("updateProperty");
  });

  it("renames code identifiers only and preserves true no-ops without history/version churn", () => {
    const renameSource = `app Rename\nentity Record { note: string }\nquery Records { from Record select note where note == "Record" }\n// Record stays in a comment\n`;
    const renamed = applySemanticOperations(renameSource, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "entity:Record", payload: { name: "Entry" } }]);
    expect(renamed.source).toContain("entity Entry");
    expect(renamed.source).toContain("from Entry");
    expect(renamed.source).toContain('"Record"');
    expect(renamed.source).toContain("// Record stays");
    const unrelated = applySemanticOperations("app Fields\nentity Record { id: string }\nentity Other { Record: string }\n", 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "entity:Record", payload: { name: "Entry" } }]);
    expect(unrelated.source).toContain("entity Entry");
    expect(unrelated.source).toContain("entity Other { Record: string }");
    const shadowedSource = `app Shadow\nentity Record { id: string required }\npersistence Primary { stores Record consistency transactional }\nquery Find(Record: string): many<object { record: reference<Record> }> {\n  from Record as row\n  where Record != ""\n  select {\n    record: row\n  }\n}\ntarget Local { persistence Primary dialect sqlite }\n`;
    expect(() => compile(shadowedSource)).not.toThrow();
    const shadowed = applySemanticOperations(shadowedSource, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "entity:Record", payload: { name: "Entry" } }]);
    expect(shadowed.source).toContain("entity Entry");
    expect(shadowed.source).toContain("stores Entry");
    expect(shadowed.source).toContain("query Find(Record: string)");
    expect(shadowed.source).toContain("reference<Entry>");
    expect(shadowed.source).toContain("from Entry as row");
    expect(shadowed.source).toContain("where Record !=");
    expect(() => compile(shadowed.source)).not.toThrow();

    const comparisonSource = `app Comparison\nentity Record { id: string required }\nentity Item { id: string required amount: integer required }\npersistence Primary { stores Record, Item consistency transactional }\nquery Cheaper(Record: integer): many<object { id: string amount: integer }> {\n  from Item as item\n  where item.amount < Record\n  select {\n    id: item.id\n    amount: item.amount\n  }\n}\ntarget Local { persistence Primary dialect sqlite }\n`;
    expect(() => compile(comparisonSource)).not.toThrow();
    const comparison = applySemanticOperations(comparisonSource, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "entity:Record", payload: { name: "Entry" } }]);
    expect(comparison.source).toContain("entity Entry");
    expect(comparison.source).toContain("stores Entry, Item");
    expect(comparison.source).toContain("query Cheaper(Record: integer)");
    expect(comparison.source).toContain("item.amount < Record");
    expect(() => compile(comparison.source)).not.toThrow();

    const scopedSource = `app Scoped\nimport Shared\nmodule Shared {\n  entity Record identity "module.record" { id: string required }\n  persistence ModuleDb { stores Record consistency transactional }\n}\nentity Record identity "app.record" { id: string required }\npersistence Main { stores Record consistency transactional }\ntarget Local { persistence Main dialect sqlite }\n`;
    expect(() => compile(scopedSource)).not.toThrow();
    const renamedApp = applySemanticOperations(scopedSource, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "app.record", payload: { name: "Entry" } }]);
    expect(renamedApp.source).toContain('entity Entry identity "app.record"');
    expect(renamedApp.source).toContain("persistence Main { stores Entry");
    expect(renamedApp.source).toContain('entity Record identity "module.record"');
    expect(renamedApp.source).toContain("persistence ModuleDb { stores Record");
    expect(() => compile(renamedApp.source)).not.toThrow();
    const renamedModule = applySemanticOperations(scopedSource, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "module.record", payload: { name: "Entry" } }]);
    expect(renamedModule.source).toContain('entity Entry identity "module.record"');
    expect(renamedModule.source).toContain("persistence ModuleDb { stores Entry");
    expect(renamedModule.source).toContain('entity Record identity "app.record"');
    expect(renamedModule.source).toContain("persistence Main { stores Record");
    expect(() => compile(renamedModule.source)).not.toThrow();

    const connected = `app Noop\nview Dashboard {\n  action Refresh\n}\n`;
    const noConnect = applySemanticOperations(connected, 4, [{ ...operation(), kind: "connectDeclarations", operationId: "connect", targetStableId: "view:Dashboard", expectedSourceVersion: 4, payload: { property: "action", value: "Refresh" } }]);
    expect(noConnect).toMatchObject({ source: connected, sourceVersion: 4, changes: [] });
    const visual = `app Visual\ncomponent Cards identity "component.cards" {\n  stack vertical identity "ui.root" { text "A" identity "ui.a" }\n}\n`;
    const selfMove = applySemanticOperations(visual, 2, [{ ...operation(), kind: "moveToSlot", operationId: "move", targetStableId: "ui.a", expectedSourceVersion: 2, payload: { beforeStableId: "ui.a" } }]);
    expect(selfMove).toMatchObject({ source: visual, sourceVersion: 2, changes: [] });
    const history = new SemanticHistory(connected, 4);
    history.apply([{ ...operation(), kind: "connectDeclarations", operationId: "connect-history", targetStableId: "view:Dashboard", expectedSourceVersion: 4, payload: { property: "action", value: "Refresh" } }]);
    expect(history.canUndo).toBe(false);
  });

  it("rejects version overflow without mutating history and exhausts cleanup with first-error precedence", () => {
    expect(() => applySemanticOperations(source, Number.MAX_SAFE_INTEGER, [{ ...operation(), expectedSourceVersion: Number.MAX_SAFE_INTEGER }])).toThrow("cannot advance");
    const history = new SemanticHistory(source);
    history.apply([operation()]);
    history.version = Number.MAX_SAFE_INTEGER;
    expect(() => history.undo()).toThrow("cannot advance");
    expect(history.canUndo).toBe(true);
    const first = new Error("renderer cleanup");
    const second = vi.fn(() => { throw new Error("model cleanup"); });
    const final = vi.fn();
    expect(() => disposeResources([() => { throw first; }, second], final)).toThrow(first);
    expect(second).toHaveBeenCalledOnce();
    expect(final).toHaveBeenCalledOnce();
  });

  it("metamorphically renames compiled entity declarations through grammar-resolved references", () => {
    const application = readFileSync("examples/private-club/app.slop", "utf8");
    expect(() => compile(application)).not.toThrow();
    const entities = parseSlopmissleApplication(application).nodes.filter((node) => node.kind === "entity").slice(0, 4);
    expect(entities.length).toBeGreaterThan(1);
    for (const [index, entity] of entities.entries()) {
      const replacement = `RenamedEntity${index}`;
      const result = applySemanticOperations(application, 0, [{
        ...operation(), operationId: `rename-${index}`, kind: "renameDeclaration",
        targetStableId: entity.stableId, payload: { name: replacement },
      }]);
      expect(result.source).toContain(`entity ${replacement}`);
      expect(() => compile(result.source)).not.toThrow();
    }
  });

  it("resolves imported-only rename references and returns no spans for a mismatched declaration offset", () => {
    const imported = `app Imported\nimport Shared\nmodule Shared { entity Record identity "module.record" { id: string } }\npersistence Main { stores Record consistency transactional }\n`;
    const spans = semanticRenameReferenceSpans(imported, { name: "Record", declarationOffset: imported.indexOf("entity Record") });
    expect(spans.map((span) => imported.slice(span.start, span.end))).toEqual(["Record", "Record"]);
    expect(semanticRenameReferenceSpans(imported, { name: "Record", declarationOffset: -1 })).toEqual([]);
    const crossKind = `app Kinds\nentity Record { id: string }\ntype Record = string\nentity Other { value: Record }\npersistence Main { stores Record consistency transactional }\n`;
    const entityOffset = crossKind.indexOf("entity Record");
    const entitySpans = semanticRenameReferenceSpans(crossKind, { name: "Record", declarationOffset: entityOffset });
    expect(entitySpans.map((span) => crossKind.slice(Math.max(0, span.start - 8), span.end + 8))).toEqual(expect.arrayContaining([
      expect.stringContaining("entity Record"), expect.stringContaining("stores Record"),
    ]));
    expect(entitySpans).toHaveLength(2);
    const ambiguous = `app Ambiguous\nimport A\nimport B\nmodule A { entity Record { id: string } }\nmodule B { entity Record { id: string } }\npersistence Main { stores Record consistency transactional }\n`;
    const ambiguousSpans = semanticRenameReferenceSpans(ambiguous, { name: "Record", declarationOffset: ambiguous.indexOf("entity Record") });
    expect(ambiguousSpans).toHaveLength(1);
  });

  it("keeps undo/redo versions monotonic and clears redo after a new edit", () => {
    const history = new SemanticHistory(source);
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(false);
    const first = history.apply([operation()]);
    expect(first.sourceVersion).toBe(1);
    expect(history.undo()).toBe(true);
    expect(history.version).toBe(2);
    expect(history.redo()).toBe(true);
    expect(history.version).toBe(3);
    history.apply([operation({ operationId: "operation-2", expectedSourceVersion: 3 })]);
    expect(history.canRedo).toBe(false);
  });

  it("covers semantic connection, render insertion, component-prop, and failure contracts", () => {
    const connected = `app Connections\nview Dashboard {\n  action Refresh\n}\n`;
    const disconnected = applySemanticOperations(connected, 0, [{ ...operation(), kind: "disconnectDeclarations", targetStableId: "view:Dashboard", payload: { property: "action", value: "Refresh" } }]);
    expect(disconnected.source).not.toContain("action Refresh");
    expect(() => applySemanticOperations(connected, 0, [{ ...operation(), kind: "disconnectDeclarations", targetStableId: "view:Dashboard", payload: { property: "action", value: "Missing" } }])).toThrow("does not exist");

    const components = `app Components\ncomponent Card(title: string) {\n  stack vertical identity "ui.card" { text title }\n}\ncomponent Empty {\n  stack vertical identity "ui.empty" { text "Empty" }\n}\n`;
    const withAction = applySemanticOperations(components, 0, [{ ...operation(), kind: "bindAction", targetStableId: "component:Card", payload: { value: "Refresh", label: "Reload" } }]);
    expect(withAction.source).toContain('button "Reload" dispatches Refresh');
    const withExistingProp = applySemanticOperations(components, 0, [{ ...operation(), kind: "addField", targetStableId: "component:Card", payload: { name: "count", type: "integer" } }]);
    expect(withExistingProp.source).toContain("component Card(title: string, count: integer)");
    const withFirstProp = applySemanticOperations(components, 0, [{ ...operation(), kind: "addField", targetStableId: "component:Empty", payload: { name: "title", type: "string" } }]);
    expect(withFirstProp.source).toMatch(/component Empty\s*\(title: string\)/);
    const variant = applySemanticOperations(components, 0, [{ ...operation(), kind: "changeVariant", targetStableId: "component:Card", payload: { value: "compact" } }]);
    expect(variant.source).toContain("variant compact");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "renameDeclaration", targetStableId: "component:Card", payload: { name: "not-valid!" } }])).toThrow("valid declaration name");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "addField", targetStableId: "view:missing", payload: { name: "x", type: "string" } }])).toThrow("No declaration");

    const visibility = `app Visibility\nentity Record { id: string }\ncomponent Card { stack vertical identity "ui.card" { text "Card" } }\nview Page { instance Card as card {} }\nnavigation Nav {\n  start home\n  route home at "/" view Page\n}\n`;
    const navigation = applySemanticOperations(visibility, 0, [{ ...operation(), kind: "setVisibilityPermission", targetStableId: "navigation:Nav", payload: { value: "ViewPage" } }]);
    expect(navigation.source).toContain("requires ViewPage");
    const relatedView = applySemanticOperations(visibility, 0, [{ ...operation(), kind: "setVisibilityPermission", targetStableId: "component:Card", payload: { value: "ViewPage" } }]);
    expect(relatedView.source).toContain('route home at "/" view Page requires ViewPage');
    expect(() => applySemanticOperations(visibility, 0, [{ ...operation(), kind: "setVisibilityPermission", targetStableId: "entity:Record", payload: { value: "ViewPage" } }])).toThrow("no routed view");
    expect(() => applySemanticOperations("app Only\n", 0, [{ ...operation(), kind: "deleteDeclaration", targetStableId: "app:Only", payload: {} }])).toThrow("removed every");
    expect(() => applySemanticOperations(connected, 0, [
      { ...operation(), operationId: "overlap-a", kind: "updateProperty", targetStableId: "view:Dashboard", payload: { path: "action", value: "One" } },
      { ...operation(), operationId: "overlap-b", kind: "updateProperty", targetStableId: "view:Dashboard", payload: { path: "action", value: "Two" } },
    ])).toThrow("overlapping");
    expect(() => applySemanticOperations(connected, 0, [{ ...operation(), kind: "addField", targetStableId: "view:Dashboard", payload: { name: "x", type: "string" } }])).toThrow("Fields can only");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "bindAction", targetStableId: "component:Card", payload: {} }])).toThrow("payload.value");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "addStateBoundary", targetStableId: "component:Card", payload: { state: "unauthorized" } }])).toThrow("Unsupported repeat boundary");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "addStateBoundary", targetStableId: "component:Card", payload: { state: "empty" } }])).toThrow("repeat render node");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "extractComponent", targetStableId: "component:Card", payload: { name: "bad-name" } }])).toThrow("valid component name");
    expect(() => applySemanticOperations(components, 0, [{ ...operation(), kind: "moveToSlot", targetStableId: "ui.card", payload: { beforeStableId: "ui.empty" } }])).toThrow("same declaration");
    const createdWithoutTrailingNewline = applySemanticOperations("app Create", 0, [{ ...operation(), kind: "createDeclaration", targetStableId: "app:Create", payload: { source: "entity New { id: string }" } }]);
    expect(createdWithoutTrailingNewline.source).toContain("\n\nentity New");
    const createdBeforeTarget = applySemanticOperations("app Create\ntarget Local { platform node }\n", 0, [{ ...operation(), kind: "createDeclaration", targetStableId: "app:Create", payload: { source: "entity Before { id: string }" } }]);
    expect(createdBeforeTarget.source.indexOf("entity Before")).toBeLessThan(createdBeforeTarget.source.indexOf("target Local"));
    const quotedProperty = applySemanticOperations('app Quoted\ndeployment Local {\n  url "before"\n}\n', 0, [{ ...operation(), kind: "updateProperty", targetStableId: "deployment:Local", payload: { path: "url", value: "after" } }]);
    expect(quotedProperty.source).toContain('url "after"');
    const styleUpdated = applySemanticOperations('app Styled\ncomponent Card {\n  stack vertical style "old" identity "ui.card" { text "x" }\n}\n', 0, [{ ...operation(), kind: "applyDesignToken", targetStableId: "component:Card", payload: { token: "new" } }]);
    expect(styleUpdated.source).toContain('style "new"');
    const gapUpdated = applySemanticOperations('app Gap\ncomponent Card {\n  stack vertical gap 4 identity "ui.card" { text "x" }\n}\n', 0, [{ ...operation(), kind: "updateProperty", targetStableId: "component:Card", payload: { path: "renderTree.0.gap", value: "8" } }]);
    expect(gapUpdated.source).toContain("gap 8");
    const directView = applySemanticOperations('app Direct\nview Page { text "x" }\nnavigation Nav {\n  route home at "/" view Page requires Old\n}\n', 0, [{ ...operation(), kind: "setVisibilityPermission", targetStableId: "view:Page", payload: { value: "New" } }]);
    expect(directView.source).toContain("requires New");
    const defaultWrap = applySemanticOperations('app Wrap\ncomponent Card { text "x" identity "ui.text" }\n', 0, [{ ...operation(), kind: "wrapLayout", targetStableId: "ui.text", payload: {} }]);
    expect(defaultWrap.source).toContain("stack vertical gap 12");
    const undefinedValue = applySemanticOperations("app Value\ndeployment Local {\n  environment local\n}\n", 0, [{ ...operation(), kind: "updateProperty", targetStableId: "deployment:Local", payload: { path: "environment" } }]);
    expect(undefinedValue.source).toContain("environment \n");
    expect(() => applySemanticOperations("app Missing\ncomponent Empty { title value }\n", 0, [{ ...operation(), kind: "wrapLayout", targetStableId: "component:Empty", payload: {} }])).toThrow("no render node");
    expect(() => applySemanticOperations("app Open\ncomponent Card {\n  stack vertical", 0, [{ ...operation(), kind: "bindAction", targetStableId: "component:Card", payload: { value: "Save" } }])).toThrow("no render block");
    expect(() => applySemanticOperations("app Open\ncomponent Card {\n  stack vertical", 0, [{ ...operation(), kind: "applyDesignToken", targetStableId: "component:Card", payload: { token: "card" } }])).toThrow("editable root layout");
    expect(() => applySemanticOperations("app Open\nentity Record {\n  id: string", 0, [{ ...operation(), kind: "addField", targetStableId: "entity:Record", payload: { name: "x", type: "string" } }])).toThrow("no field block");
  });
});

describe("VS Code entrypoint wiring", () => {
  it("constructs the exact IPC server and Slopmissle document client contract", async () => {
    const start = vi.fn(async () => undefined);
    const stop = vi.fn(async () => undefined);
    const client = { start, stop };
    const createClient = vi.fn(() => client);
    const subscriptions: unknown[] = [];
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    await activateLanguageExtension(lifecycle, { transportIpc: "ipc", createClient }, {
      asAbsolutePath: (relative) => `/extension/${relative}`,
      subscriptions: { push: (value) => subscriptions.push(value) },
    });
    expect(createClient).toHaveBeenCalledWith(
      "slopmissleAppLanguageServer",
      "Slopmissle Language Server",
      {
        run: { module: "/extension/dist/server.cjs", transport: "ipc" },
        debug: { module: "/extension/dist/server.cjs", transport: "ipc", options: { execArgv: ["--nolazy", "--inspect=6009"] } },
      },
      { documentSelector: [{ scheme: "file", language: "slopmissle" }], synchronize: { fileEvents: [] } },
    );
    expect(start).toHaveBeenCalledOnce();
    expect(subscriptions).toEqual([client]);
    await lifecycle.deactivate();
    expect(stop).toHaveBeenCalledOnce();
  });

  it("boots the language server through its exact injected process boundary", () => {
    const connection = { dispose: vi.fn() };
    const shared = { workspace: "ready" };
    const createConnection = vi.fn(() => connection);
    const createServices = vi.fn(() => ({ shared }));
    const start = vi.fn();
    expect(bootLanguageServer({ createConnection, createServices, start })).toEqual({ connection, shared });
    expect(createConnection).toHaveBeenCalledOnce();
    expect(createServices).toHaveBeenCalledWith(connection);
    expect(start).toHaveBeenCalledWith(shared);
  });
});

describe("VS Code extension lifecycle", () => {
  it("replaces active clients, registers disposal, deactivates idempotently, and cleans failed starts", async () => {
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    const clients = Array.from({ length: 3 }, () => ({ start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) }));
    const registered: unknown[] = [];
    await lifecycle.activate(() => clients[0]!, (client) => registered.push(client));
    await lifecycle.activate(() => clients[1]!, (client) => registered.push(client));
    expect(clients[0]!.stop).toHaveBeenCalledOnce();
    expect(registered).toEqual([clients[0], clients[1]]);
    await lifecycle.deactivate();
    expect(clients[1]!.stop).toHaveBeenCalledOnce();
    await lifecycle.deactivate();
    clients[2]!.start.mockRejectedValueOnce(new Error("start failed"));
    await expect(lifecycle.activate(() => clients[2]!, (client) => registered.push(client))).rejects.toThrow("start failed");
    expect(clients[2]!.stop).toHaveBeenCalledOnce();
    expect(registered).not.toContain(clients[2]);
  });

  it("starts the language server once and disposes the connection on initialization failures", async () => {
    const { startManagedLanguageServer } = await import("../apps/vscode/src/server-lifecycle.js");
    const connection = { dispose: vi.fn() };
    const shared = { marker: true };
    const start = vi.fn();
    expect(startManagedLanguageServer({ createConnection: () => connection, createServices: () => ({ shared }), start }))
      .toEqual({ connection, shared });
    expect(start).toHaveBeenCalledWith(shared);
    expect(connection.dispose).not.toHaveBeenCalled();
    expect(() => startManagedLanguageServer({ createConnection: () => connection, createServices: () => { throw new Error("service failure"); }, start }))
      .toThrow("service failure");
    expect(connection.dispose).toHaveBeenCalledOnce();
  });

  it("serializes concurrent lifecycle transitions and cleans register failures exactly once", async () => {
    const { LanguageClientLifecycle } = await import("../apps/vscode/src/extension-lifecycle.js");
    const lifecycle = new LanguageClientLifecycle();
    let finish!: () => void;
    const started = new Promise<void>((resolve) => { finish = resolve; });
    const first = { start: vi.fn(() => started), stop: vi.fn(async () => undefined) };
    const activation = lifecycle.activate(() => first, () => undefined);
    const deactivation = lifecycle.deactivate();
    expect(first.stop).not.toHaveBeenCalled();
    finish();
    await Promise.all([activation, deactivation]);
    expect(first.stop).toHaveBeenCalledOnce();

    const registerFailure = { start: vi.fn(async () => undefined), stop: vi.fn(async () => undefined) };
    await expect(lifecycle.activate(() => registerFailure, () => { throw new Error("register failed"); })).rejects.toThrow("register failed");
    expect(registerFailure.stop).toHaveBeenCalledOnce();
    await lifecycle.deactivate();
    expect(registerFailure.stop).toHaveBeenCalledOnce();

    const primary = new Error("primary activation failure");
    const cleanupFailure = { start: vi.fn(async () => { throw primary; }), stop: vi.fn(async () => { throw new Error("cleanup failure"); }) };
    await expect(lifecycle.activate(() => cleanupFailure, () => undefined)).rejects.toBe(primary);
  });

  it("preserves server initialization failure when connection disposal also fails", async () => {
    const { startManagedLanguageServer } = await import("../apps/vscode/src/server-lifecycle.js");
    const primary = new Error("initialization failed");
    const connection = { dispose: vi.fn(() => { throw new Error("dispose failed"); }) };
    expect(() => startManagedLanguageServer({ createConnection: () => connection, createServices: () => { throw primary; }, start: vi.fn() })).toThrow(primary);
    expect(connection.dispose).toHaveBeenCalledOnce();
  });
});
