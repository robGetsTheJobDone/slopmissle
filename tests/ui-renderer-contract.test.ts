import { describe, expect, it, vi } from "vitest";
import {
  assertUiTargetCapabilities,
  lowerToUi,
  parseUiIr,
  serializeUiIr,
  uiIrSchema,
  uiNodeSchema,
  UiCapabilityError,
  UiLoweringError,
  type UiNode,
  type UiSemantics,
  type UiTheme,
} from "@slopmissle/ui";
import {
  createInMemoryRendererTarget,
  createInMemoryRendererConformanceDriver,
  createRendererPlan,
  createRendererStyleTemplate,
  extendRendererStyleTemplate,
  inMemoryRendererHost,
  mountReactiveRenderer,
  mountRenderer,
  currencyMinorUnitDigits,
  parseMoneyInputToMinorUnits,
  parseRendererPlan,
  rendererPlanSchema,
  runRendererHostConformance,
  rendererPlanNodeSchema,
  resolveRendererStyle,
  serializeRendererStyleTemplate,
  snapshotInMemoryRenderer,
  assertRendererHostConformance,
  serializeRendererPlan,
  type RendererPlan,
} from "@slopmissle/renderer";
import {
  assessRendererTemplateCompatibility,
  assertRendererTemplateConformance,
  assertRendererTemplateTheme,
  assertRendererTemplateUiTheme,
  createRendererTemplatePackage,
  createRendererTemplateRegistry,
  parseRendererTemplatePackage,
  runRendererTemplateConformance,
  serializeRendererTemplatePackage,
  type RendererTemplatePackage,
} from "@slopmissle/renderer-template";

const semantics = (
  recipe: UiSemantics["presentation"]["recipe"] = "text",
  role: UiSemantics["accessibility"]["role"] = "text",
): UiSemantics => ({
  presentation: {
    recipe,
    variant: "default",
    tone: "neutral",
    emphasis: "regular",
    density: "comfortable",
    tokenRoles: [],
  },
  accessibility: { role, live: "off", focus: "none", hidden: false },
  interaction: { focusable: false, operable: false },
});

const resolved = {
  value: { kind: "literal", value: "value" } as const,
  dependencies: [],
};

const textNode = (): UiNode => ({ kind: "text", value: resolved, ...semantics() });

const minimalApplication = (nodes: unknown[], root = "app.real") => ({
  schemaVersion: 1,
  root,
  nodes,
  edges: [],
  authorization: {
    schemaVersion: 1,
    defaultEffect: "deny",
    relationships: [],
    permissions: [],
    operations: [],
    visibilityPredicates: [],
  },
  authentication: null,
});

describe("UI IR schema and lowering contract", () => {
  it("accepts every UI node and layout discriminator and rejects malformed variants", () => {
    const layouts = [
      { kind: "flex", direction: "vertical", gap: 0, padding: 0, alignment: "start" },
      { kind: "grid", columns: 2, gap: 1, responsiveColumns: [{ breakpoint: "md", columns: 3 }] },
      { kind: "split", ratio: 0.5 },
      { kind: "overlay" },
      { kind: "scroll", axis: "both" },
    ];
    const nodes: unknown[] = [
      ...layouts.map((layout) => ({ kind: "container", layout, children: [textNode()], ...semantics("layout", "group") })),
      textNode(),
      { kind: "text", value: resolved, format: { kind: "money", currency: "USD", locale: "en" }, ...semantics() },
      { kind: "image", source: resolved, alt: resolved, width: 1, height: 2, aspectRatio: 0.5, fit: "contain", ...semantics("image", "image") },
      { kind: "asset", assetId: "asset.mark", assetKind: "logo", source: "/mark.svg", alt: "Mark", ...semantics("text", "image") },
      {
        kind: "form", formId: "form.edit", actionId: "action.edit", action: "Edit",
        fields: [
          { name: "amount", label: "Amount", input: "money", currency: "USD", required: true, options: [] },
          { name: "avatar", label: "Avatar", input: "upload", required: false, options: [], upload: { assetId: "asset.avatar", asset: "Avatar", mediaTypes: ["image/png"], maximumBytes: 10 } },
          { name: "owner", label: "Owner", input: "lookup", required: true, options: [], lookup: { source: resolved, valueField: "id", displayFields: ["name"], searchFields: ["name"] } },
        ], submitLabel: "Save", ...semantics("control", "group"),
      },
      { kind: "control", label: "Save", handler: { kind: "action", actionId: "action.save", action: "Save", input: [{ name: "id", value: resolved }] }, ...semantics("control", "button") },
      { kind: "control", label: "Open", handler: { kind: "navigation", route: "detail", arguments: [{ name: "id", value: resolved }] }, ...semantics("control", "link") },
      { kind: "repeat", source: resolved, item: "item", body: [textNode()], boundaries: { loading: [], empty: [], error: [], retry: { label: "Retry", ...semantics("control", "button") } }, ...semantics("collection", "list") },
      { kind: "conditional", condition: resolved, branches: [[textNode()], []], ...semantics("layout", "group") },
      { kind: "component", instanceId: "instance.card", componentId: "component.card", component: "Card", props: [{ name: "title", value: resolved }], slots: [{ name: "body", children: [textNode()] }], children: [textNode()], variants: ["compact"], ...semantics("component", "group") },
      { kind: "slot", name: "body", fallback: [textNode()], ...semantics("slot", "region") },
    ];
    for (const node of nodes) expect(uiNodeSchema.parse(node)).toEqual(node);
    for (const invalid of [
      { ...textNode(), kind: "unknown" },
      { kind: "container", layout: { kind: "grid", columns: 0, responsiveColumns: [] }, children: [], ...semantics("layout", "group") },
      { kind: "image", source: resolved, alt: resolved, width: 0, fit: "cover", ...semantics("image", "image") },
      { ...textNode(), unexpected: true },
    ]) expect(() => uiNodeSchema.parse(invalid)).toThrow();
  });

  it("rejects ambiguous form fields and inconsistent money/upload metadata", () => {
    const field = { name: "value", label: "Value", input: "text", required: true, options: [] } as const;
    const form = { kind: "form", formId: "f", actionId: "a", action: "A", fields: [field], submitLabel: "Save", ...semantics("control", "group") };
    const messages = (value: unknown) => {
      const result = uiNodeSchema.safeParse(value);
      expect(result.success).toBe(false);
      return result.success ? [] : result.error.issues.map((issue) => issue.message);
    };
    expect(messages({ ...form, fields: [field, field] })).toContain("Duplicate form field name value");
    expect(messages({ ...form, fields: [{ ...field, upload: { assetId: "x", asset: "X", mediaTypes: ["image/png"], maximumBytes: 1 } }] }))
      .toContain("Only upload fields may declare upload metadata");
    expect(messages({ ...form, fields: [{ ...field, input: "upload" }] })).toContain("Upload fields require upload metadata");
    expect(messages({ ...form, fields: [{ ...field, input: "money" }] })).toContain("Money fields require a currency");
    expect(messages({ kind: "text", value: resolved, format: { kind: "money" }, ...semantics() })).toContain("Money text requires a currency");
    expect(messages({ ...form, fields: [{ ...field, currency: "USD" }] })).toContain("Only money fields may declare a currency");
    expect(messages({ kind: "text", value: resolved, format: { kind: "date", currency: "USD" }, ...semantics() }))
      .toContain("Only money text may declare a currency");
  });

  it("rejects duplicate component props, slots, and variants", () => {
    const prop = { name: "title", value: resolved };
    const slot = { name: "body", children: [textNode()] };
    const component = { kind: "component", instanceId: "i", componentId: "c", component: "C", props: [prop], slots: [slot], children: [], variants: ["compact"], ...semantics("component", "group") };
    expect(uiNodeSchema.safeParse({ ...component, props: [prop, prop] }).success).toBe(false);
    expect(uiNodeSchema.safeParse({ ...component, slots: [slot, slot] }).success).toBe(false);
    expect(uiNodeSchema.safeParse({ ...component, variants: ["compact", "compact"] }).success).toBe(false);
  });

  it("rejects UI capability, surface, root, theme, token, role, and mode ambiguity", () => {
    const surface = { id: "s", name: "S", kind: "view" as const, roots: [{ name: "data", source: "data" as const }], nodes: [textNode()] };
    const token = { id: "t", name: "T", role: "content.foreground", category: "color" as const, values: [{ mode: "light", value: "#000" }] };
    const base = { schemaVersion: 1 as const, applicationId: "a", applicationName: "A", capabilities: ["accessibility" as const], surfaces: [surface], themes: [{ id: "theme", name: "Theme", modes: ["light"], tokens: [token] }] };
    expect(uiIrSchema.safeParse({ ...base, capabilities: ["accessibility", "accessibility"] }).success).toBe(false);
    expect(uiIrSchema.safeParse({ ...base, surfaces: [surface, { ...surface }] }).success).toBe(false);
    expect(uiIrSchema.safeParse({ ...base, surfaces: [{ ...surface, roots: [...surface.roots, ...surface.roots] }] }).success).toBe(false);
    expect(uiIrSchema.safeParse({ ...base, themes: [{ ...base.themes[0]!, modes: ["light", "light"], tokens: [token, { ...token, id: "other", name: "Other" }] }] }).success).toBe(false);
    expect(uiIrSchema.safeParse({ ...base, themes: [{ ...base.themes[0]!, modes: ["light", "dark"] }] }).success).toBe(false);
    expect(uiIrSchema.safeParse({ ...base, themes: [{ ...base.themes[0]!, tokens: [{ ...token, values: [{ mode: "other", value: "#000" }] }] }] }).success).toBe(false);
  });

  it("uses the declared application root and rejects missing or multiple roots", () => {
    const real = { id: "app.real", kind: "application", name: "Real" };
    expect(lowerToUi(minimalApplication([real]) as never)).toMatchObject({ applicationId: "app.real", applicationName: "Real" });
    expect(() => lowerToUi(minimalApplication([{ id: "app.other", kind: "application", name: "Other" }]) as never))
      .toThrow(UiLoweringError);
    expect(() => lowerToUi(minimalApplication([real, { id: "app.other", kind: "application", name: "Other" }]) as never))
      .toThrow(UiLoweringError);
  });

  it("reports unresolved upload assets instead of silently degrading the field", () => {
    const application = minimalApplication([
      { id: "app.real", kind: "application", name: "Real" },
      { id: "action.save", kind: "action", name: "Save" },
      {
        id: "component.editor", kind: "component", name: "Editor", props: [], slots: [], variants: [],
        renderTree: [{
          kind: "form", id: "form.editor", actionId: "action.save", submitLabel: "Save",
          fields: [{ name: "avatar", label: "Avatar", input: "upload", assetId: "asset.missing", required: true, options: [] }],
        }],
      },
    ]);
    expect(() => lowerToUi(application as never)).toThrow(expect.objectContaining({
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: "UI_UNRESOLVED_FORM_ASSET" })]),
    }));
  });

  it("round-trips the versioned envelope and rejects unsupported capabilities", () => {
    const ui = lowerToUi(minimalApplication([{ id: "app.real", kind: "application", name: "Real" }]) as never);
    expect(parseUiIr(JSON.parse(serializeUiIr(ui)))).toEqual(ui);
    expect(() => uiIrSchema.parse({ ...ui, schemaVersion: 2 })).toThrow();
    expect(() => assertUiTargetCapabilities({ ...ui, capabilities: ["images"] }, { name: "text", capabilities: [] }))
      .toThrow(UiCapabilityError);
  });

  it("lowers every authored render discriminator, dependency root, and layout capability", () => {
    const literal = (value: unknown) => ({ kind: "literal", value });
    const path = (root: string, target: unknown, ...segments: string[]) => ({ kind: "path", root, segments, target });
    const text = (value: unknown) => ({ kind: "text", value });
    const application = minimalApplication([
      { id: "app.real", kind: "application", name: "Real" },
      { id: "action.save", kind: "action", name: "Save" },
      { id: "asset.upload", kind: "asset", name: "Upload", content: "image", mediaTypes: ["image/png"], maximumBytes: 100, access: "owner", ownership: "uploader", scan: "optional", retention: { kind: "permanent" } },
      { id: "design-asset.mark", kind: "designAsset", name: "Mark", assetKind: "logo", source: "/mark.svg", alt: "Mark" },
      { id: "session.user", kind: "sessionState", name: "UserSession", mode: "authenticated" },
      { id: "component.child", kind: "component", name: "Child", props: [], slots: [], variants: [], renderTree: [text(literal("child"))] },
      {
        id: "component.all", kind: "component", name: "All", props: [{ name: "title", valueType: { kind: "primitive", name: "string" } }], slots: ["body"], variants: ["compact"],
        renderTree: [{
          kind: "stack", direction: "vertical", gap: 1, padding: 2, alignment: "center", children: [
            { kind: "asset", assetId: "design-asset.mark" },
            { kind: "image", source: path("title", { kind: "prop", name: "title", componentId: "component.all" }), alt: literal("Alt"), width: 10, height: 20, aspectRatio: 0.5, fit: "contain" },
            text({ kind: "object", fields: [
              { name: "prop", value: path("title", { kind: "prop", name: "title", componentId: "component.all" }) },
              { name: "state", value: path("state", { kind: "state", name: "state", stateId: "state.all" }, "saving") },
              { name: "session", value: path("session", { kind: "session", name: "session", sessionStateId: "session.user" }, "principal") },
              { name: "data", value: path("data", { kind: "builtin", name: "data" }) },
              { name: "nested", value: { kind: "conditional", condition: { kind: "unary", operator: "not", operand: literal(false) }, whenTrue: { kind: "aggregate", function: "count", operand: { kind: "list", items: [literal(1)] } }, whenFalse: { kind: "binary", operator: "+", left: literal(1), right: literal(2) } } },
            ] }),
            text({ kind: "call", callee: { kind: "builtinFunction", name: "actionState.Save.status" }, arguments: [{ kind: "object", fields: [] }] }),
            { kind: "button", label: "Save", handler: { kind: "dispatch", actionId: "action.save", arguments: [{ name: "title", value: path("title", { kind: "prop", name: "title", componentId: "component.all" }) }] } },
            { kind: "button", label: "Open", handler: { kind: "navigate", route: "details", arguments: [{ name: "id", value: literal("1") }] } },
            { kind: "form", id: "form.all", title: "All fields", actionId: "action.save", fields: [
              { name: "file", label: "File", input: "upload", assetId: "asset.upload", required: true, options: [] },
              { name: "owner", label: "Owner", input: "lookup", required: true, options: [], lookup: { source: path("data", { kind: "builtin", name: "data" }), valueField: "id", displayFields: ["name"], searchFields: ["name"] } },
            ], submitLabel: "Submit" },
            { kind: "conditional", condition: literal(true), children: [text(literal("yes"))], alternate: [text(literal("no"))] },
            { kind: "repeat", item: "item", collection: path("data", { kind: "builtin", name: "data" }), children: [text(path("item", { kind: "local", name: "item", ownerId: "component.all" }, "name"))], loading: [text(literal("loading"))], empty: [text(literal("empty"))], error: [text(literal("error"))], retryLabel: "Retry" },
            { kind: "componentInstance", id: "instance.child", componentId: "component.child", bindings: [], slots: [{ slot: "body", children: [text(literal("slot"))] }], children: [text(literal("child"))], variants: ["compact"] },
            { kind: "slot", name: "body", fallback: [text(literal("fallback"))] },
            { kind: "grid", columns: 2, gap: 1, responsiveColumns: [{ breakpoint: "md", columns: 3 }], children: [text(literal("grid"))] },
            { kind: "split", ratio: 0.5, children: [text(literal("left")), text(literal("right"))] },
            { kind: "overlay", children: [text(literal("overlay"))] },
            { kind: "scroll", axis: "both", children: [text(literal("scroll"))] },
          ],
        }],
      },
      { id: "view.data", kind: "view", name: "Data", title: "Data", renderTree: [text(path("data", { kind: "builtin", name: "data" }))] },
    ], "app.real") as ReturnType<typeof minimalApplication>;
    application.edges.push(
      { kind: "ownedBy", from: "state.all", to: "component.all" } as never,
      { kind: "binds", from: "view.data", to: "query.data" } as never,
    );
    const ui = lowerToUi(application as never);
    expect(ui.capabilities).toEqual([
      "accessibility", "actions", "asset-upload", "components", "conditionals", "flex-layout", "forms",
      "grid-layout", "images", "navigation", "overlay-layout", "reactivity", "repetition", "scroll-layout",
      "semantic-styling", "slots", "split-layout",
    ]);
    expect(ui.surfaces.find((surface) => surface.id === "component.all")?.roots).toEqual([
      { name: "title", source: "prop" }, { name: "state", source: "state" }, { name: "session", source: "session" },
    ]);
    expect(JSON.stringify(ui)).toContain('"source":"repeat"');
    expect(JSON.stringify(ui)).toContain('"kind":"actionState"');
  });

  it("aggregates unresolved authored references while still traversing every fallback", () => {
    const literal = (value: unknown) => ({ kind: "literal", value });
    const missingPath = { kind: "path", root: "missing", segments: [], target: { kind: "local", name: "missing", ownerId: "component.broken" } };
    const application = minimalApplication([
      { id: "app.real", kind: "application", name: "Real" },
      {
        id: "component.broken", kind: "component", name: "Broken", props: [], slots: [], variants: [],
        renderTree: [
          { kind: "asset", assetId: "design.missing", appearance: { variant: "hero", tone: "positive", emphasis: "low", density: "compact" }, identity: "asset.hero" },
          { kind: "image", source: literal("/x.png"), alt: literal("X"), fit: "cover" },
          { kind: "text", value: missingPath },
          { kind: "text", value: { kind: "call", callee: { kind: "builtinFunction", name: "actionState.Missing.unknown" }, arguments: [] } },
          { kind: "button", label: "Missing", handler: { kind: "dispatch", actionId: "action.missing" } },
          { kind: "form", id: "form.missing", actionId: "action.missing", fields: [
            { name: "amount", label: "Amount", input: "money", currency: "USD", placeholder: "0.00", required: true, options: [] },
          ], submitLabel: "Save" },
          { kind: "componentInstance", id: "instance.missing", componentId: "component.missing", bindings: [], slots: [], children: [], variants: [] },
          { kind: "grid", columns: 1, responsiveColumns: [], children: [{ kind: "text", value: literal("grid") }] },
          { kind: "split", children: [{ kind: "text", value: literal("left") }, { kind: "text", value: literal("right") }] },
        ],
      },
      { id: "view.empty", kind: "view", name: "Empty", title: "Empty", renderTree: [] },
    ]);
    let diagnostics: readonly { code: string }[] = [];
    try {
      lowerToUi(application as never);
    } catch (error) {
      expect(error).toBeInstanceOf(UiLoweringError);
      diagnostics = (error as UiLoweringError).diagnostics;
    }
    expect(diagnostics.map(({ code }) => code)).toEqual(expect.arrayContaining([
      "UI_UNRESOLVED_DESIGN_ASSET",
      "UI_UNRESOLVED_EXPRESSION_ROOT",
      "UI_UNRESOLVED_ACTION_STATE",
      "UI_UNRESOLVED_ACTION",
      "UI_UNRESOLVED_FORM_ACTION",
      "UI_UNRESOLVED_COMPONENT",
    ]));
  });
});

const planSemantics = semantics;
const basePlan = (): RendererPlan => ({
  schemaVersion: 1,
  surfaceId: "surface.main",
  surfaceName: "Main",
  revision: 1,
  capabilities: ["accessibility", "reactivity", "semantic-styling"],
  nodes: [{ kind: "text", value: "ready", ...planSemantics() }],
});

describe("renderer plan and lifecycle contract", () => {
  it("passes the full reference-host conformance lifecycle", async () => {
    const report = await runRendererHostConformance(createInMemoryRendererConformanceDriver());
    expect(report.passed).toBe(true);
    expect(report.checks.every((check) => check.status === "passed")).toBe(true);
  });

  it("accepts prepend collection commands and rejects duplicate/window-invalid collections", () => {
    const control = { kind: "control", label: "Previous", command: { kind: "collection", collectionId: "items", operation: "prepend" }, ...planSemantics("control", "button") };
    expect(rendererPlanNodeSchema.parse(control)).toEqual(control);
    const collection = {
      kind: "collection", identity: "items", items: [
        { index: 0, identity: "one", stableIdentity: true, children: [] },
        { index: 1, identity: "one", stableIdentity: true, children: [] },
      ], continuation: { collectionId: "items", loaded: true, phase: "idle", hasMore: false, window: { maxRetainedItems: 1, startIndex: 0, evictedBefore: 0, evictedAfter: 0, lastEvictedCount: 0 } },
      ...planSemantics("collection", "list"),
    };
    const result = rendererPlanNodeSchema.safeParse(collection);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((issue) => issue.message)).toEqual(expect.arrayContaining([
      "Duplicate collection item identity one",
      "Collection window cannot contain more than maxRetainedItems",
    ]));
    expect(rendererPlanNodeSchema.safeParse({ ...collection, items: [], continuation: {
      ...collection.continuation,
      window: undefined,
      restorationAnchor: { collectionId: "other", itemIdentity: "one", logicalIndex: 0 },
    } }).success).toBe(false);
    expect(rendererPlanSchema.safeParse({ ...basePlan(), capabilities: ["reactivity", "reactivity"] }).success).toBe(false);
  });

  it("rejects ambiguous and incoherent renderer form fields", () => {
    const field = { name: "value", label: "Value", input: "text", required: true, options: [] } as const;
    const form = { kind: "form", formId: "f", actionId: "a", action: "A", fields: [field], submitLabel: "Save", ...planSemantics("control", "group") };
    expect(rendererPlanNodeSchema.safeParse({ ...form, fields: [field, field] }).success).toBe(false);
    expect(rendererPlanNodeSchema.safeParse({ ...form, fields: [{ ...field, currency: "USD", upload: { assetId: "x", asset: "X", mediaTypes: ["image/png"], maximumBytes: 1 } }] }).success).toBe(false);
    expect(rendererPlanNodeSchema.safeParse({ ...form, fields: [{ ...field, input: "money" }] }).success).toBe(false);
    expect(rendererPlanNodeSchema.safeParse({ ...form, fields: [{ ...field, input: "upload" }] }).success).toBe(false);
  });

  it("rejects ambiguous renderer component slots and variants", () => {
    const component = {
      kind: "component", instanceId: "instance", componentId: "component", props: {},
      slots: [{ name: "content", children: [] }], children: [], variants: ["primary"],
      ...planSemantics("component", "group"),
    };
    expect(rendererPlanNodeSchema.safeParse({ ...component, slots: [...component.slots, ...component.slots] }).success).toBe(false);
    expect(rendererPlanNodeSchema.safeParse({ ...component, variants: ["primary", "primary"] }).success).toBe(false);
  });

  it("creates deterministic plans and round-trips the schema envelope", () => {
    const snapshot = { revision: 3, tree: [{ kind: "text", value: "ready", ...planSemantics() }] } as never;
    const options = { surfaceId: "surface.main", surfaceName: "Main", capabilities: ["reactivity", "accessibility", "reactivity"] as const };
    const first = createRendererPlan(snapshot, options);
    const second = createRendererPlan(snapshot, options);
    expect(first).toEqual(second);
    expect(first.capabilities).toEqual(["accessibility", "reactivity"]);
    expect(parseRendererPlan(JSON.parse(serializeRendererPlan(first)))).toEqual(first);
  });

  it("lowers and realizes every runtime node discriminator and command kind", async () => {
    const passive = planSemantics();
    const control = planSemantics("control", "button");
    const child = { kind: "text", value: "child", styleId: "text.body", ...passive };
    const continuation = {
      collectionId: "items", loaded: true, phase: "idle", lastOperation: "initial",
      strategy: "cursor", prefetchAheadItems: 1, prefetchBehindItems: 1,
      window: { maxRetainedItems: 2, startIndex: 4, evictedBefore: 4, evictedAfter: 0, lastEvictedCount: 1, lastEvictedEdge: "start" },
      restorationAnchor: { collectionId: "items", itemIdentity: "item-1", logicalIndex: 4 },
      freshness: { source: "network", connectivity: "online", stale: false },
      reconciliation: { added: 1, updated: 0, unchanged: 0, removed: 0, retainedRemoved: 0 },
      optimism: { pending: 0, replaying: false, queueMode: "running", deadLetters: 0, blockedPartitions: 0, inFlightPartitions: 0, admissionAvailable: 1, saturatedPartitions: 0, rejectedAdmissions: 0 },
      hasMore: true, hasPrevious: true,
    };
    const tree = [{
      kind: "container", layout: { kind: "flex", direction: "vertical" }, ...planSemantics("layout", "group"),
      children: [
        child,
        { kind: "image", source: "/image.png", alt: "Image", width: 10, height: 20, aspectRatio: 0.5, fit: "cover", ...planSemantics("image", "image") },
        { kind: "asset", assetId: "asset.mark", assetKind: "logo", source: "/mark.svg", alt: "Mark", ...passive },
        { kind: "form", formId: "form.edit", title: "Edit", actionId: "action.edit", action: "Edit", fields: [{ name: "avatar", label: "Avatar", input: "upload", upload: { assetId: "asset.avatar", asset: "Avatar", mediaTypes: ["image/png"], maximumBytes: 10 }, required: true, options: [] }], submitLabel: "Save", ...control },
        { kind: "button", label: "Act", handler: { kind: "dispatch", actionId: "action.run", action: "Run", input: { id: 1 } }, ...control },
        { kind: "button", label: "Go", handler: { kind: "navigate", route: "detail", arguments: { id: 1 } }, ...control },
        { kind: "button", label: "More", handler: { kind: "collection", collectionId: "items", operation: "prepend" }, ...control },
        { kind: "conditional", condition: true, children: [child], ...planSemantics("layout", "group") },
        { kind: "repeat", items: [{ index: 0, identity: "item-1", stableIdentity: true, children: [child] }], continuation, boundary: { kind: "loading", children: [child] }, ...planSemantics("collection", "list") },
        { kind: "componentInstance", id: "instance.card", componentId: "component.card", props: { title: "Card" }, slots: [{ slot: "body", children: [child] }], children: [child], variants: ["compact"], ...planSemantics("component", "group") },
        { kind: "slot", name: "body", fallback: [child], ...planSemantics("slot", "region") },
      ],
    }];
    const plan = createRendererPlan({ revision: 4, tree } as never, {
      surfaceId: "surface.everything", surfaceName: "Everything",
      capabilities: ["accessibility", "actions", "components", "flex-layout", "forms", "images", "navigation", "reactivity", "repetition", "semantic-styling", "slots"],
    });
    expect(plan.nodes[0]).toMatchObject({ kind: "container", children: [
      { kind: "text" }, { kind: "image" }, { kind: "asset" }, { kind: "form" },
      { kind: "control", command: { kind: "action" } },
      { kind: "control", command: { kind: "navigation" } },
      { kind: "control", command: { kind: "collection", operation: "prepend" } },
      { kind: "fragment" }, { kind: "collection" }, { kind: "component" }, { kind: "slot" },
    ] });
    const events: string[] = [];
    const target = createInMemoryRendererTarget();
    const instance = mountRenderer(plan, target, inMemoryRendererHost, {
      dispatch: (command) => { events.push(`action:${command.action}`); return command.input; },
      navigate: (command) => { events.push(`navigation:${command.route}`); },
      collection: (command) => { events.push(`collection:${command.operation}`); },
      uploadAsset: async (asset) => ({ id: `${asset}.uploaded` }),
    });
    const root = target.nodes[0];
    if (root?.kind !== "container") throw new Error("missing container");
    const form = root.children.find((node) => node.kind === "form");
    if (form?.kind !== "form") throw new Error("missing form");
    await expect(form.binding.upload("avatar", { filename: "a.png", contentType: "image/png", size: 1, bytes: new Uint8Array([1]) })).resolves.toEqual({ id: "Avatar.uploaded" });
    await expect(form.binding.submit({ avatar: "asset-1" })).resolves.toEqual({ avatar: "asset-1" });
    const controls = root.children.filter((node) => node.kind === "control");
    for (const node of controls) if (node.kind === "control") await node.binding.invoke();
    const collection = root.children.find((node) => node.kind === "collection");
    if (collection?.kind !== "collection" || !collection.continuation) throw new Error("missing collection");
    await collection.continuation.requestPrepend();
    await collection.continuation.requestAppend();
    await collection.continuation.requestRefresh();
    expect(collection.continuation.captureScrollAnchor(0)).toMatchObject({ itemIdentity: "item-1", logicalIndex: 4 });
    expect(collection.continuation.resolveScrollAnchor({ collectionId: "items", itemIdentity: "item-1", logicalIndex: 4 })).toEqual({ index: 0, logicalIndex: 4 });
    expect(events).toEqual(expect.arrayContaining(["action:Edit", "action:Run", "navigation:detail", "collection:prepend", "collection:append", "collection:refresh"]));
    expect(JSON.stringify(snapshotInMemoryRenderer(target))).toContain('"prefetchAheadItems":1');
    instance.unmount();
  });

  it("does not disturb an existing target when a second mount is rejected", () => {
    const target = createInMemoryRendererTarget();
    const first = mountRenderer(basePlan(), target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    expect(() => mountRenderer(basePlan(), target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() }))
      .toThrow("Renderer target is not empty");
    expect(target.phase).toBe("mounted");
    expect(target.lifecycle).toEqual(["mount"]);
    first.unmount();
  });

  it("unmounts when reactive subscription setup fails without masking the error", () => {
    const target = createInMemoryRendererTarget();
    const original = new Error("subscribe failed");
    const viewModel = {
      snapshot: { revision: 1, tree: [{ kind: "text", value: "ready", ...planSemantics() }] },
      subscribe: () => { throw original; },
      invokeCollection: vi.fn(), setCollectionScrollAnchor: vi.fn(), dispose: vi.fn(),
    };
    expect(() => mountReactiveRenderer(viewModel as never, {
      surfaceId: "surface.main", surfaceName: "Main", capabilities: basePlan().capabilities,
    }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() })).toThrow(original);
    expect(target.phase).toBe("unmounted");
  });

  it("preserves a subscription failure when cleanup also fails", () => {
    const target = createInMemoryRendererTarget();
    const original = new Error("subscribe failed");
    const host = { ...inMemoryRendererHost, unmount: () => { throw new Error("cleanup failed"); } };
    const viewModel = {
      snapshot: { revision: 1, tree: [{ kind: "text", value: "ready", ...planSemantics() }] },
      subscribe: () => { throw original; },
      invokeCollection: vi.fn(), setCollectionScrollAnchor: vi.fn(), dispose: vi.fn(),
    };
    expect(() => mountReactiveRenderer(viewModel as never, {
      surfaceId: "surface.main", surfaceName: "Main", capabilities: basePlan().capabilities,
    }, target, host, { dispatch: vi.fn(), navigate: vi.fn() })).toThrow(original);
  });

  it("does not discard an asynchronously delivered first update and stops callbacks on unmount", () => {
    const target = createInMemoryRendererTarget();
    let listener: ((snapshot: never) => void) | undefined;
    const unsubscribe = vi.fn();
    const viewModel = {
      snapshot: { revision: 1, tree: [{ kind: "text", value: "one", ...planSemantics() }] },
      subscribe: (next: (snapshot: never) => void) => { listener = next; return unsubscribe; },
      invokeCollection: vi.fn(), setCollectionScrollAnchor: vi.fn(), dispose: vi.fn(),
    };
    const mounted = mountReactiveRenderer(viewModel as never, {
      surfaceId: "surface.main", surfaceName: "Main", capabilities: basePlan().capabilities,
    }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    listener?.({ revision: 2, tree: [{ kind: "text", value: "two", ...planSemantics() }] } as never);
    expect(target.lifecycle).toEqual(["mount", "update"]);
    mounted.unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
    listener?.({ revision: 3, tree: [{ kind: "text", value: "three", ...planSemantics() }] } as never);
    expect(target.lifecycle).toEqual(["mount", "update", "unmount"]);
  });

  it("always unmounts when unsubscribe fails and preserves the unsubscribe failure", () => {
    const target = createInMemoryRendererTarget();
    const failure = new Error("unsubscribe failed");
    const viewModel = {
      snapshot: { revision: 1, tree: [{ kind: "text", value: "one", ...planSemantics() }] },
      subscribe: () => () => { throw failure; }, invokeCollection: vi.fn(), setCollectionScrollAnchor: vi.fn(), dispose: vi.fn(),
    };
    const mounted = mountReactiveRenderer(viewModel as never, {
      surfaceId: "surface.main", surfaceName: "Main", capabilities: basePlan().capabilities,
    }, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    expect(() => mounted.dispose()).toThrow(failure);
    expect(target.phase).toBe("unmounted");
  });

  it("enforces renderer lifecycle monotonicity and reports cleanup-only failures", () => {
    const target = createInMemoryRendererTarget();
    const mounted = mountRenderer(basePlan(), target, inMemoryRendererHost, {
      dispatch: vi.fn(), navigate: vi.fn(),
    });
    expect(() => mounted.update({ ...basePlan(), surfaceId: "surface.other", revision: 2 }))
      .toThrow("Cannot replace renderer surface");
    expect(() => mounted.update({ ...basePlan(), revision: 0 }))
      .toThrow("Renderer revision moved backwards");
    mounted.unmount();
    mounted.unmount();
    expect(() => mounted.update(basePlan())).toThrow("Cannot update an unmounted renderer");
    expect(() => mounted.updateTheme(undefined)).toThrow("Cannot update theme on an unmounted renderer");

    const cleanupTarget = createInMemoryRendererTarget();
    const cleanupFailure = new Error("unmount failed");
    const reactive = mountReactiveRenderer({
      snapshot: { revision: 1, tree: [{ kind: "text", value: "one", ...planSemantics() }] },
      subscribe: () => () => undefined,
      invokeCollection: vi.fn(), setCollectionScrollAnchor: vi.fn(), dispose: vi.fn(),
    } as never, {
      surfaceId: "surface.main", surfaceName: "Main", capabilities: basePlan().capabilities,
    }, cleanupTarget, { ...inMemoryRendererHost, unmount: () => { throw cleanupFailure; } }, {
      dispatch: vi.fn(), navigate: vi.fn(),
    });
    expect(() => reactive.dispose()).toThrow(cleanupFailure);
  });

  it("fails collection requests closed and validates prefetch windows and anchors", async () => {
    const collectionPlan = (overrides: Record<string, unknown> = {}): RendererPlan => ({
      ...basePlan(),
      nodes: [{
        kind: "collection", identity: "items",
        items: [
          { index: 0, identity: "unstable", stableIdentity: false, children: [] },
          { index: 1, identity: "stable", stableIdentity: true, children: [] },
        ],
        continuation: {
          collectionId: "items", loaded: true, phase: "idle", hasMore: true,
          hasPrevious: true, prefetchAheadItems: 0, prefetchBehindItems: 0,
          ...overrides,
        },
        ...planSemantics("collection", "list"),
      }],
    });
    const mount = (plan: RendererPlan, collection = undefined as ((command: never) => unknown) | undefined) => {
      const target = createInMemoryRendererTarget();
      const instance = mountRenderer(plan, target, inMemoryRendererHost, {
        dispatch: vi.fn(), navigate: vi.fn(), ...(collection ? { collection } : {}),
      });
      const node = target.nodes[0];
      if (node?.kind !== "collection" || !node.continuation) throw new Error("missing collection");
      return { target, instance, continuation: node.continuation };
    };

    const missing = mount(collectionPlan());
    await expect(missing.continuation.requestPrepend()).rejects.toThrow("No collection command handler");
    await expect(missing.continuation.requestAppend()).rejects.toThrow("No collection command handler");
    await expect(missing.continuation.requestRefresh()).rejects.toThrow("No collection command handler");
    await expect(missing.continuation.reportVisibleRange(-1)).rejects.toThrow("non-negative integer");
    await expect(missing.continuation.reportVisibleRange(1.5)).rejects.toThrow("non-negative integer");
    await expect(missing.continuation.reportVisibleRange(1)).rejects.toThrow("No collection command handler");
    await expect(missing.continuation.reportVisibleWindow(1, 0)).rejects.toThrow("ordered retained range");
    await expect(missing.continuation.reportVisibleWindow(0, 1)).rejects.toThrow("No collection command handler");
    expect(() => missing.continuation.captureScrollAnchor(-1)).toThrow("retained item");
    expect(() => missing.continuation.captureScrollAnchor(0)).toThrow("stable item identities");
    expect(() => missing.continuation.resolveScrollAnchor({ collectionId: "other", itemIdentity: "stable", logicalIndex: 1 }))
      .toThrow("does not belong");
    expect(missing.continuation.resolveScrollAnchor({ collectionId: "items", itemIdentity: "missing", logicalIndex: 1 }))
      .toBeUndefined();
    missing.instance.unmount();

    const events: string[] = [];
    const active = mount(collectionPlan(), (command) => events.push((command as { operation: string }).operation));
    await active.continuation.reportVisibleWindow(0, 0);
    await active.continuation.reportVisibleRange(1);
    expect(events).toEqual(["prepend", "append"]);
    active.instance.unmount();

    const exhausted = mount(collectionPlan({ hasMore: false, hasPrevious: false }));
    await expect(exhausted.continuation.requestPrepend()).resolves.toBeUndefined();
    await expect(exhausted.continuation.requestAppend()).resolves.toBeUndefined();
    await expect(exhausted.continuation.reportVisibleRange(1)).resolves.toBeUndefined();
    await expect(exhausted.continuation.reportVisibleWindow(0, 1)).resolves.toBeUndefined();
    exhausted.instance.unmount();

    const busy = mount(collectionPlan({ phase: "append" }));
    await expect(busy.continuation.requestPrepend()).resolves.toBeUndefined();
    await expect(busy.continuation.requestAppend()).resolves.toBeUndefined();
    await expect(busy.continuation.requestRefresh()).resolves.toBeUndefined();
    await expect(busy.continuation.reportVisibleRange(1)).resolves.toBeUndefined();
    await expect(busy.continuation.reportVisibleWindow(0, 1)).resolves.toBeUndefined();
    busy.instance.unmount();

    const noPrefetch = mount(collectionPlan({ prefetchAheadItems: undefined, prefetchBehindItems: undefined }));
    await expect(noPrefetch.continuation.reportVisibleRange(0)).resolves.toBeUndefined();
    await expect(noPrefetch.continuation.reportVisibleWindow(0, 1)).resolves.toBeUndefined();
    noPrefetch.instance.unmount();
  });

  it("serializes, extends, resolves, and rejects incomplete renderer styles", () => {
    const base = createRendererStyleTemplate({
      schemaVersion: 1, id: "base", name: "Base",
      entries: [
        { selector: { primitive: "text", recipe: "*", variant: "*" }, component: "Fallback", tokenBindings: {}, properties: {} },
        { selector: { primitive: "text", recipe: "text", variant: "*" }, component: "Recipe", tokenBindings: {}, properties: {} },
      ],
    });
    const extended = extendRendererStyleTemplate(base, {
      id: "extended", name: "Extended",
      entries: [{ selector: { primitive: "text", recipe: "text", variant: "*" }, component: "Override", tokenBindings: { "content.foreground": "token.foreground" }, properties: { weight: 600 } }],
    });
    expect(JSON.parse(serializeRendererStyleTemplate(extended))).toMatchObject({ id: "extended" });
    const presentation = { ...planSemantics().presentation, tokenRoles: ["content.foreground"] };
    expect(resolveRendererStyle(extended, "text", presentation)).toMatchObject({ component: "Override", properties: { weight: 600 } });
    expect(() => resolveRendererStyle(extended, "image", presentation)).toThrow("has no image");
    expect(() => resolveRendererStyle(extended, "text", presentation, { theme, mode: "dark" })).toThrow("does not define mode dark");
    expect(() => resolveRendererStyle(extended, "text", presentation, {
      theme: { ...theme, tokens: [] }, mode: "light",
    })).toThrow("does not define token");
    expect(() => resolveRendererStyle(extended, "text", presentation, {
      theme: { ...theme, modes: ["light", "dark"], tokens: [{ ...theme.tokens[0]!, values: [{ mode: "light", value: "#000" }] }] }, mode: "dark",
    })).toThrow("does not define mode dark");
  });

  it("snapshots forms and minimal collection continuations without invented fields", async () => {
    const plan: RendererPlan = {
      ...basePlan(), nodes: [
        { kind: "form", formId: "f", actionId: "a", action: "A", fields: [{ name: "value", label: "Value", input: "text", required: true, options: [] }], submitLabel: "Go", ...planSemantics("control", "group") },
        { kind: "collection", identity: "plain", items: [], ...planSemantics("collection", "list") },
        { kind: "collection", identity: "paged", items: [], continuation: { collectionId: "paged", loaded: false, phase: "idle", hasMore: false }, ...planSemantics("collection", "list") },
      ],
    };
    const target = createInMemoryRendererTarget();
    const mounted = mountRenderer(plan, target, inMemoryRendererHost, { dispatch: vi.fn(), navigate: vi.fn() });
    const snapshot = snapshotInMemoryRenderer(target) as { nodes: Array<Record<string, unknown>> };
    expect(snapshot.nodes[0]).toMatchObject({ kind: "form", formId: "f" });
    expect(snapshot.nodes[1]).not.toHaveProperty("continuation");
    expect(snapshot.nodes[2]?.continuation).toEqual({ collectionId: "paged", loaded: false, phase: "idle", hasMore: false });
    const form = target.nodes[0];
    if (form?.kind !== "form") throw new Error("missing form");
    await expect(form.binding.upload("value", { filename: "x", contentType: "text/plain", size: 1, bytes: new Uint8Array() }))
      .rejects.toThrow("is not an upload field");
    mounted.unmount();
  });

  it("aggregates every host conformance failure and reports its host", async () => {
    const reference = createInMemoryRendererConformanceDriver();
    const driver = {
      ...reference,
      host: { ...reference.host, name: "failing-host" },
      snapshot: () => ({}),
      invokeControl: async () => { throw "control failed"; },
      invokeCollection: async () => { throw new Error("collection failed"); },
    };
    const report = await runRendererHostConformance(driver);
    expect(report.host).toBe("failing-host");
    expect(report.passed).toBe(false);
    expect(report.checks.filter((check) => check.status === "failed").length).toBeGreaterThanOrEqual(5);
    await expect(assertRendererHostConformance(driver)).rejects.toThrow("mounts semantic primitives");

    const noCommands = {
      ...reference,
      invokeControl: async () => undefined,
      invokeCollection: async () => undefined,
    };
    const noCommandReport = await runRendererHostConformance(noCommands);
    expect(noCommandReport.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "routes action commands", status: "failed" }),
      expect.objectContaining({ name: "routes navigation commands", status: "failed" }),
      expect.objectContaining({ name: "routes collection commands", status: "failed" }),
    ]));

    const mountFailure = {
      ...reference,
      host: { ...reference.host, mount: () => { throw new Error("mount blocked"); } },
    };
    const mountFailureReport = await runRendererHostConformance(mountFailure);
    expect(mountFailureReport.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "updates monotonically", status: "failed", message: "Renderer did not mount" }),
      expect.objectContaining({ name: "unmounts deterministically", status: "failed", message: "Renderer did not mount" }),
    ]));

    const empty = reference.createTarget();
    await expect(reference.invokeControl(empty, 0)).rejects.toThrow("Missing in-memory control 0");
    await expect(reference.invokeCollection(empty, 0, "prepend")).rejects.toThrow("Missing in-memory collection 0");
  });

  it.each([
    ["12.34", "USD", 1234],
    ["12", "JPY", 12],
    ["-1.2", "USD", -120],
  ])("parses %s %s into exact minor units", (value, currency, expected) => {
    expect(parseMoneyInputToMinorUnits(value, currency)).toBe(expected);
  });
  it.each([["1.001", "USD"], ["1.0", "JPY"], ["x", "USD"]])("rejects invalid money %s %s", (value, currency) => {
    expect(() => parseMoneyInputToMinorUnits(value, currency)).toThrow();
  });
  it("rejects syntactically plausible but unassigned currency codes", () => {
    expect(() => parseMoneyInputToMinorUnits("1.00", "ZZZ")).toThrow("Unknown ISO currency ZZZ");
  });

  it("rejects money values outside JavaScript's safe integer range", () => {
    expect(() => parseMoneyInputToMinorUnits("9007199254740992.00", "USD"))
      .toThrow("supported range");
  });

  it("uses the ISO fallback without supportedValuesOf and normalizes negative zero", () => {
    const descriptor = Object.getOwnPropertyDescriptor(Intl, "supportedValuesOf");
    try {
      Object.defineProperty(Intl, "supportedValuesOf", { configurable: true, value: undefined });
      expect(currencyMinorUnitDigits("usd")).toBe(2);
      expect(() => currencyMinorUnitDigits("ZZZ")).toThrow("Unknown ISO currency ZZZ");
      expect(Object.is(parseMoneyInputToMinorUnits("-0.00", "USD"), -0)).toBe(false);
    } finally {
      if (descriptor) Object.defineProperty(Intl, "supportedValuesOf", descriptor);
      else delete (Intl as typeof Intl & { supportedValuesOf?: unknown }).supportedValuesOf;
    }
  });
});

const theme: UiTheme = {
  id: "theme.test",
  name: "Test",
  modes: ["light"],
  tokens: [{ id: "token.foreground", name: "Foreground", role: "content.foreground", category: "color", values: [{ mode: "light", value: "#000" }] }],
};

const templatePackage = (): RendererTemplatePackage => ({
  schemaVersion: 1,
  id: "test.template",
  name: "Test template",
  version: "1.0.0",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
  platforms: ["web"],
  requiredHostCapabilities: ["accessibility"],
  dependencies: [],
  catalog: [{ component: "Text", platforms: ["web"] }],
  tokenRequirements: [{ role: "content.foreground", category: "color" }],
  styleTemplate: {
    schemaVersion: 1,
    id: "style.test",
    name: "Test style",
    entries: [{ selector: { primitive: "text", recipe: "*", variant: "*" }, component: "Text", tokenBindings: { "content.foreground": "content.foreground" }, properties: {} }],
  },
});

describe("renderer template package contract", () => {
  it("round-trips packages and rejects duplicate and dangling declarations", () => {
    const package_ = createRendererTemplatePackage(templatePackage());
    expect(parseRendererTemplatePackage(JSON.parse(serializeRendererTemplatePackage(package_)))).toEqual(package_);
    for (const invalid of [
      { ...templatePackage(), platforms: ["web", "web"] },
      { ...templatePackage(), requiredHostCapabilities: ["accessibility", "accessibility"] },
      { ...templatePackage(), catalog: [{ component: "Text", platforms: ["web"] }, { component: "Text", platforms: ["web"] }] },
      { ...templatePackage(), tokenRequirements: [{ role: "content.foreground", category: "color" }, { role: "content.foreground", category: "color" }] },
      { ...templatePackage(), styleTemplate: { ...templatePackage().styleTemplate, entries: [{ selector: { primitive: "text", recipe: "*", variant: "*" }, component: "Missing", tokenBindings: {}, properties: {} }] } },
      { ...templatePackage(), styleTemplate: { ...templatePackage().styleTemplate, entries: [{ selector: { primitive: "text", recipe: "*", variant: "*" }, component: "Text", tokenBindings: { foreground: "missing.role" }, properties: {} }] } },
    ]) expect(() => createRendererTemplatePackage(invalid as never)).toThrow();
  });

  it("reports every compatibility and theme mismatch", () => {
    const report = assessRendererTemplateCompatibility(templatePackage(), {
      rendererContract: 2, uiIr: 2, rendererPlan: 2, platform: "native", hostCapabilities: [],
    });
    expect(report.compatible).toBe(false);
    expect(report.issues).toHaveLength(5);
    expect(() => assertRendererTemplateTheme(templatePackage(), { ...theme, modes: ["dark"], tokens: [] }, "light")).toThrow();
    expect(() => assertRendererTemplateTheme(templatePackage(), {
      ...theme,
      tokens: [{ ...theme.tokens[0]!, category: "spacing", values: [{ mode: "light", value: 1 }] }],
    }, "light")).toThrow(/must be color/);
    expect(() => assertRendererTemplateUiTheme(templatePackage(), [textNode()], theme, "light")).not.toThrow();
    expect(() => assertRendererTemplateUiTheme(templatePackage(), [textNode()], {
      ...theme, tokens: [],
    }, "light")).toThrow("missing required token");
  });

  it("walks every nested UI branch when checking recipe and theme coverage", () => {
    const nested: UiNode = {
      kind: "container", layout: { kind: "flex", direction: "vertical" }, ...semantics("layout", "group"),
      children: [
        { kind: "repeat", source: resolved, item: "item", body: [textNode()], boundaries: { loading: [textNode()], empty: [textNode()], error: [textNode()] }, ...semantics("collection", "list") },
        { kind: "conditional", condition: resolved, branches: [[textNode()], [textNode()]], ...semantics("layout", "group") },
        { kind: "component", instanceId: "i", componentId: "c", component: "C", props: [], slots: [{ name: "body", children: [textNode()] }], children: [textNode()], variants: [], ...semantics("component", "group") },
        { kind: "slot", name: "body", fallback: [textNode()], ...semantics("slot", "region") },
      ],
    };
    expect(() => assertRendererTemplateUiTheme(templatePackage(), [nested], theme, "light"))
      .toThrow(/has no container:layout:default recipe/);
    expect(() => assertRendererTemplateUiTheme(templatePackage(), [textNode()], { ...theme, modes: [] }, "light"))
      .toThrow(/does not define mode/);
  });

  it("orders registry versions and turns conformance probe failures into checks", async () => {
    const registry = createRendererTemplateRegistry();
    registry.register(templatePackage());
    registry.register({ ...templatePackage(), version: "1.2.0" });
    registry.register({ ...templatePackage(), id: "another.template", version: "2.0.0" });
    registry.register({ ...templatePackage(), id: "another.template", version: "2.0.1-beta" });
    expect(registry.get("test.template")?.version).toBe("1.2.0");
    expect(registry.get("another.template")?.version).toBe("2.0.1-beta");
    expect(registry.get("missing.template")).toBeUndefined();
    expect(registry.list().map((item) => `${item.id}@${item.version}`)).toEqual([
      "another.template@2.0.1-beta", "another.template@2.0.0", "test.template@1.2.0", "test.template@1.0.0",
    ]);
    expect(() => registry.register(templatePackage())).toThrow("already registered");
    const report = await runRendererTemplateConformance(templatePackage(), {
      plan: basePlan(), theme, mode: "light", platform: "web",
      probes: [{ name: "failure", run: () => { throw new Error("probe failed"); } }],
    });
    expect(report.passed).toBe(false);
    expect(report.checks).toContainEqual({ name: "probe: failure", status: "failed", message: "probe failed" });
    await expect(assertRendererTemplateConformance(templatePackage(), {
      plan: basePlan(), theme, mode: "light", platform: "web",
      probes: [{ name: "failure", run: () => { throw "bad probe"; } }],
    })).rejects.toThrow("probe: failure");
    const malformed = await runRendererTemplateConformance({ ...templatePackage(), platforms: ["web", "web"] }, {
      plan: basePlan(), theme, mode: "light", platform: "web",
    });
    expect(malformed).toMatchObject({ passed: false, checks: [{ name: "manifest", status: "failed" }] });
    await expect(runRendererTemplateConformance(null as never, {
      plan: basePlan(), theme, mode: "light", platform: "web",
    })).resolves.toMatchObject({
      packageId: "<invalid>", packageVersion: "<invalid>", passed: false,
      checks: [{ name: "manifest", status: "failed" }],
    });
    const hostile = await runRendererTemplateConformance({
      get id(): never { throw new Error("id getter"); },
      get version(): never { throw new Error("version getter"); },
    } as never, { plan: basePlan(), theme, mode: "light", platform: "web" });
    expect(hostile).toMatchObject({
      packageId: "<invalid>", packageVersion: "<invalid>", passed: false,
      checks: [{ name: "manifest", status: "failed" }],
    });
    const descriptorHostile = new Proxy({}, {
      getOwnPropertyDescriptor: () => { throw new Error("descriptor blocked"); },
    });
    await expect(runRendererTemplateConformance(descriptorHostile as never, {
      plan: basePlan(), theme, mode: "light", platform: "web",
    })).resolves.toMatchObject({ packageId: "<invalid>", packageVersion: "<invalid>", passed: false });
    const malformedInputs = await runRendererTemplateConformance(templatePackage(), {
      plan: { ...basePlan(), capabilities: ["reactivity", "reactivity"] } as never,
      theme: { ...theme, modes: [], tokens: [{ ...theme.tokens[0]!, values: [] }] } as never,
      mode: "light", platform: "web",
    });
    expect(malformedInputs.passed).toBe(false);
    expect(malformedInputs.checks).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "plan", status: "failed" }),
      expect.objectContaining({ name: "theme input", status: "failed" }),
    ]));
  });

  it("executes inert action and navigation bindings in the reference host", async () => {
    const invoked: Promise<unknown>[] = [];
    const original = inMemoryRendererHost.createControl;
    const createControl = vi.spyOn(inMemoryRendererHost, "createControl").mockImplementation((binding) => {
      invoked.push(binding.invoke());
      return original(binding);
    });
    const package_: RendererTemplatePackage = {
      ...templatePackage(),
      catalog: [
        { component: "Text", platforms: ["web"] },
        { component: "Control", platforms: ["web"] },
      ],
      styleTemplate: {
        ...templatePackage().styleTemplate,
        entries: [
          ...templatePackage().styleTemplate.entries,
          { selector: { primitive: "control", recipe: "*", variant: "*" }, component: "Control", tokenBindings: {}, properties: {} },
        ],
      },
    };
    const plan: RendererPlan = {
      ...basePlan(), nodes: [
        { kind: "control", label: "Act", command: { kind: "action", actionId: "a", action: "A", input: {} }, ...planSemantics("control", "button") },
        { kind: "control", label: "Go", command: { kind: "navigation", route: "home", arguments: {} }, ...planSemantics("control", "link") },
      ],
    };
    try {
      const report = await runRendererTemplateConformance(package_, { plan, theme, mode: "light", platform: "web" });
      await Promise.all(invoked);
      expect(report.passed).toBe(true);
      expect(invoked).toHaveLength(2);
    } finally {
      createControl.mockRestore();
    }
  });
});
