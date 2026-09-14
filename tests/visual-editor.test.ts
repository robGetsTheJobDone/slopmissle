// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { SemanticEditRequest } from "@slopmissle/dsl";
import { createCompilerClient, type WorkerLike } from "../apps/grammar-graph/src/compiler-client.js";
import { handleWorkerMessage } from "../apps/grammar-graph/src/compiler-protocol.js";
import { aiContext, planOperation, planOperations, planAndValidate, repairedPlanLabels, type AiPlan } from "../apps/grammar-graph/src/copilot.js";
import { fillOptions, roleOptions } from "../apps/grammar-graph/src/header.js";
import { mountInspector } from "../apps/grammar-graph/src/inspector.js";
import { mountCanvas } from "../apps/grammar-graph/src/canvas.js";
import { graphFromModel } from "../apps/grammar-graph/src/graph-model.js";
import { previewInputsChanged, previewUpdateMessage, parseReadyTemplate } from "../apps/grammar-graph/src/preview-host.js";
import { proposalSummary } from "../apps/grammar-graph/src/proposal-drawer.js";
import { createProposer, errorMessage } from "../apps/grammar-graph/src/proposals.js";
import { availableSurfaces, createStore, initialState, reduce, selectedSurfaceId, selectedTarget, watch, type Proposal, type StudioStore } from "../apps/grammar-graph/src/store.js";

const restaurantSource = readFileSync("examples/restaurant/app.slop", "utf8");
const clubSource = readFileSync("examples/private-club/app.slop", "utf8");
const toggleTitle = "component.restaurant.toggle#renderTree.0.children.0";

/** The real worker handlers, driven in-process so the tests exercise the real protocol. */
function inProcessClient(): ReturnType<typeof createCompilerClient> {
  let listener: ((event: MessageEvent) => void) | undefined;
  const worker: WorkerLike = {
    postMessage: (value) => queueMicrotask(() => listener?.(new MessageEvent("message", { data: handleWorkerMessage(value) }))),
    addEventListener: (_kind, callback) => { listener = callback; },
    terminate: () => undefined,
  };
  return createCompilerClient(worker);
}

async function loadedStore(source: string, fileName = "app.slop"): Promise<{ store: StudioStore; client: ReturnType<typeof createCompilerClient> }> {
  const store = createStore(initialState(fileName));
  const client = inProcessClient();
  store.dispatch({ type: "load", fileName, source });
  const state = store.getState();
  store.dispatch({ type: "compiled", response: await client.compile(state.source, state.sourceVersion, "editor") });
  return { store, client };
}

describe("studio store", () => {
  it("reduces the studio lifecycle, ignoring stale compiles and unknown actions", async () => {
    const store = createStore(initialState("restaurant/app.slop"));
    const client = inProcessClient();
    expect(store.getState()).toMatchObject({ source: "", sourceVersion: 0, compileStatus: "idle", role: "anonymous", theme: "light", viewport: "desktop" });

    store.dispatch({ type: "setTheme", theme: "dark" });
    store.dispatch({ type: "load", fileName: "restaurant/app.slop", source: restaurantSource });
    expect(store.getState()).toMatchObject({ theme: "dark", sourceVersion: 0, source: restaurantSource });

    store.dispatch({ type: "compiling" });
    expect(store.getState().compileStatus).toBe("compiling");
    const response = await client.compile(restaurantSource, 0, "editor");
    store.dispatch({ type: "compiled", response });
    const compiled = store.getState();
    expect(compiled.compileStatus).toBe("ready");
    expect(compiled.diagnostics).toEqual([]);
    expect(compiled.target).toBe(compiled.model.targets[0]!.name);
    expect(availableSurfaces(compiled).length).toBeGreaterThan(0);
    expect(selectedSurfaceId(compiled)).toBeDefined();
    expect(selectedTarget(compiled)!.name).toBe(compiled.target);

    store.dispatch({ type: "compiled", response: { ...response, sourceVersion: 99 } });
    expect(store.getState()).toBe(compiled);
    expect(reduce(compiled, { type: "nope" } as never)).toBe(compiled);
    expect(reduce(compiled, { type: "sourceEdited", source: restaurantSource })).toBe(compiled);

    store.dispatch({ type: "select", stableId: toggleTitle, origin: "canvas" });
    expect(store.getState().selection).toEqual({ stableId: toggleTitle, origin: "canvas" });
    const selected = store.getState();
    store.dispatch({ type: "select", stableId: toggleTitle, origin: "canvas" });
    expect(store.getState()).toBe(selected);

    for (const action of [
      { type: "setTarget", name: "Local" }, { type: "setRole", role: "owner" }, { type: "setViewport", viewport: "phone" },
      { type: "setPreviewState", state: "empty" }, { type: "setSurface", surfaceId: "view.restaurant.list" },
      { type: "runtimeError", message: "boom" }, { type: "aiStatus", status: { tone: "ready", text: "ok" } },
    ] as const) store.dispatch(action);
    expect(store.getState()).toMatchObject({ target: "Local", role: "owner", viewport: "phone", previewState: "empty", surfaceId: "view.restaurant.list", runtimeError: "boom" });
    store.dispatch({ type: "previewReady", template: { id: "shadcn", source: "design-system", approximated: false } });
    expect(store.getState().runtimeError).toBeUndefined();
    expect(store.getState().previewTemplate!.id).toBe("shadcn");
  });

  it("accepts, rejects, undoes and redoes proposals, and clears history on manual edits", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    const before = store.getState().source;

    expect(await proposer.propose("Nothing", "visual", [])).toBe(false);
    expect(await proposer.propose("Bold name", "visual", [
      { operationId: "bold", kind: "setRenderProperty", targetStableId: toggleTitle, expectedSourceVersion: 0, payload: { property: "emphasis", value: "high" } },
    ])).toBe(true);
    const pending = store.getState().proposal!;
    expect(pending.validation).toBe("passed");
    expect(store.getState().source).toBe(before);

    store.dispatch({ type: "proposalAccepted", time: 1_000 });
    expect(store.getState().source).toContain("emphasis high");
    expect(store.getState().history.past).toHaveLength(1);
    expect(store.getState().proposal).toBeUndefined();

    store.dispatch({ type: "undo" });
    expect(store.getState().source).toBe(before);
    store.dispatch({ type: "redo" });
    expect(store.getState().source).toContain("emphasis high");
    store.dispatch({ type: "undo" });
    store.dispatch({ type: "sourceEdited", source: `${before}\n` });
    expect(store.getState().history).toEqual({ past: [], future: [] });
    store.dispatch({ type: "undo" });
    store.dispatch({ type: "redo" });
    expect(store.getState().history).toEqual({ past: [], future: [] });
  });

  it("reports unapplicable edits as a typed status instead of a proposal", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    expect(await proposer.propose("Rename nothing", "ai", [
      { operationId: "x", kind: "renameDeclaration", targetStableId: "entity:Nope", expectedSourceVersion: 0, payload: { name: "Other" } },
    ])).toBe(false);
    expect(store.getState().proposal).toBeUndefined();
    expect(store.getState().aiStatus).toMatchObject({ tone: "error" });
    expect(store.getState().aiStatus!.text).toContain("UNKNOWN_TARGET");
    expect(errorMessage(new Error("plain"))).toBe("plain");
    expect(errorMessage("raw")).toBe("raw");
  });

  it("marks a proposal failed when the candidate source does not compile", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    await proposer.propose("Break the query binding", "visual", [
      { operationId: "break", kind: "renameDeclaration", targetStableId: "entity.restaurant", expectedSourceVersion: 0, payload: { name: "Restaurant" } },
    ]).catch(() => undefined);
    const dropped = await proposer.propose("Delete the entity", "visual", [
      { operationId: "drop", kind: "deleteDeclaration", targetStableId: "entity.restaurant", expectedSourceVersion: 0, payload: {} },
    ]);
    expect(dropped).toBe(false);
    const proposal = store.getState().proposal!;
    expect(proposal.validation).toBe("failed");
    expect(proposal.diagnostics.length).toBeGreaterThan(0);
    expect(proposalSummary(proposal)).toMatchObject({ statusClass: "ai-status status-error", acceptDisabled: true });
    store.dispatch({ type: "proposalAccepted", time: 2 });
    expect(store.getState().source).toBe(store.getState().proposal!.before);
    store.dispatch({ type: "proposalDismissed" });
    expect(store.getState().proposal).toBeUndefined();
  });

  it("notifies derived-slice watchers only when the slice changes", async () => {
    const { store } = await loadedStore(restaurantSource);
    const seen: Array<string | undefined> = [];
    const stop = watch(store, (state) => state.selection.stableId, (value) => seen.push(value), { immediate: true });
    store.dispatch({ type: "select", stableId: "entity.restaurant", origin: "graph" });
    store.dispatch({ type: "select", stableId: "entity.restaurant", origin: "inspector" });
    store.dispatch({ type: "setTheme", theme: "dark" });
    stop();
    store.dispatch({ type: "select", stableId: undefined, origin: "none" });
    expect(seen).toEqual([undefined, "entity.restaurant"]);
  });
});

describe("target-aware graph and inspector", () => {
  it("annotates the graph and lists the deployment environment keys for the selected target", async () => {
    const { store } = await loadedStore(clubSource, "private-club/app.slop");
    store.dispatch({ type: "setTarget", name: "PostgresExpo" });
    const state = store.getState();
    expect(state.model.targets.map((target) => target.name)).toEqual(["Local", "Expo", "PostgresReact", "PostgresExpo"]);

    const graph = graphFromModel(state.model, { targetName: state.target });
    expect(graph.annotation.targetName).toBe("PostgresExpo");
    expect(graph.nodes.find((node) => node.id === "deployment:ProductionClubRuntime")!.state).toBe("bound");
    expect(graph.nodes.find((node) => node.id === "deployment:LocalClubRuntime")!.state).toBe("dimmed");
    expect(graph.nodes.find((node) => node.id === "target:PostgresReact")!.state).toBe("dimmed");

    const target = selectedTarget(state)!;
    store.dispatch({ type: "select", stableId: target.stableId, origin: "graph" });
    document.body.innerHTML = `<div id="empty"></div><article id="body"><span id="kind"></span><h2 id="name"></h2><p id="location"></p>
      <div id="fields"></div><div id="target" hidden></div><div id="connections"></div></article>`;
    const element = (id: string) => document.getElementById(id)!;
    const panel = mountInspector(store, {
      empty: element("empty"), body: element("body"), kind: element("kind"), name: element("name"), location: element("location"),
      fields: element("fields"), target: element("target"), connections: element("connections"),
    }, { propose: vi.fn(async () => true) });
    expect(element("name").textContent).toBe("PostgresExpo");
    expect(element("target").hidden).toBe(false);
    expect(element("target").textContent).toContain("postgres");
    expect(element("target").textContent).toContain("expo-native");
    expect(element("target").textContent).toContain("deployment.club.production");
    expect([...element("target").querySelectorAll(".target-binding")].map((row) => row.textContent)).toEqual([
      "integration → PaymentGateway", "integration → MemberMessaging",
    ]);
    expect(element("target").querySelector<HTMLElement>(".target-environment-keys")!.dataset.environmentKeys)
      .toBe("PAYMENT_GATEWAY_ENDPOINT,MEMBER_MESSAGING_ENDPOINT");
    panel.dispose();
  });
});

describe("inspector and canvas panels", () => {
  it("edits a render property through a proposal and reflects selection", async () => {
    const { store } = await loadedStore(restaurantSource);
    document.body.innerHTML = `<div id="empty"></div><article id="body" hidden><span id="kind"></span><h2 id="name"></h2><p id="location"></p>
      <div id="fields"></div><div id="target" hidden></div><div id="connections"></div></article><div id="canvas"></div>`;
    const element = (id: string) => document.getElementById(id)!;
    const propose = vi.fn(async () => true);
    const inspector = mountInspector(store, {
      empty: element("empty"), body: element("body"), kind: element("kind"), name: element("name"), location: element("location"),
      fields: element("fields"), target: element("target"), connections: element("connections"),
    }, { propose });
    const canvas = mountCanvas(store, element("canvas"), { propose });
    expect(element("body").hidden).toBe(true);
    expect(element("canvas").querySelectorAll(".surface-card").length).toBeGreaterThan(0);

    store.dispatch({ type: "select", stableId: toggleTitle, origin: "graph" });
    expect(element("body").hidden).toBe(false);
    expect(element("kind").textContent).toBe("text · render node");
    expect(element("location").textContent).toContain("in RestaurantToggle");
    expect(element("canvas").querySelector(`[data-stable-id="${CSS.escape(toggleTitle)}"]`)!.classList.contains("selected")).toBe(true);

    const emphasis = element("fields").querySelector<HTMLSelectElement>('[data-field="emphasis"] select')!;
    expect([...emphasis.options].map((option) => option.value)).toEqual(["", "low", "regular", "high"]);
    emphasis.value = "high";
    emphasis.dispatchEvent(new Event("change"));
    expect(propose).toHaveBeenCalledOnce();
    const [title, origin, resolved] = propose.mock.calls[0] as unknown as [string, string, { operations: SemanticEditRequest[]; assumptions: string[] }];
    expect(title).toBe("Set emphasis");
    expect(origin).toBe("visual");
    expect(resolved.operations.map((operation) => operation.payload.property)).toEqual(["style", "emphasis"]);
    expect(resolved.assumptions[0]).toContain('inserted style "title"');

    const connection = element("connections");
    store.dispatch({ type: "select", stableId: "component.restaurant.toggle", origin: "graph" });
    expect(connection.querySelectorAll(".connection-item").length).toBeGreaterThan(0);
    connection.querySelector<HTMLButtonElement>(".connection-item")!.click();
    expect(store.getState().selection.origin).toBe("inspector");

    inspector.dispose();
    canvas.dispose();
  });

  it("proposes a reorder when a sibling row is dropped on another", async () => {
    const source = 'app Order\ncomponent Cards identity "component.cards" {\n  stack vertical identity "ui.root" {\n    text "A" identity "ui.a"\n    text "B" identity "ui.b"\n  }\n}\n';
    const { store } = await loadedStore(source);
    document.body.innerHTML = '<div id="canvas"></div>';
    const propose = vi.fn(async () => true);
    const canvas = mountCanvas(store, document.getElementById("canvas")!, { propose });
    const rows = [...document.querySelectorAll<HTMLButtonElement>(".component-tree button")];
    const target = rows.find((row) => row.dataset.stableId === "ui.a")!;
    const dataTransfer = { getData: () => "ui.b", setData: vi.fn() };
    target.dispatchEvent(Object.assign(new Event("drop", { bubbles: true }), { dataTransfer }));
    expect(propose).toHaveBeenCalledWith("Reorder render node", "visual", [expect.objectContaining({ kind: "reorderRenderNode", targetStableId: "ui.b", payload: { index: 0 } })]);
    canvas.dispose();

    document.body.innerHTML = '<div id="canvas"></div>';
    const emptyStore = createStore(initialState());
    const emptyPanel = mountCanvas(emptyStore, document.getElementById("canvas")!, { propose });
    expect(document.querySelector(".canvas-empty")).not.toBeNull();
    emptyPanel.dispose();
  });
});

describe("header controls and preview host messages", () => {
  it("fills target and role pickers from the compiled model", async () => {
    const { store } = await loadedStore(clubSource);
    const state = store.getState();
    const select = document.createElement("select");
    fillOptions(select, state.model.targets.map((target) => ({ value: target.name, label: target.name })), "PostgresExpo");
    expect(select.value).toBe("PostgresExpo");
    fillOptions(select, state.model.targets.map((target) => ({ value: target.name, label: target.name })), "Missing");
    expect(select.value).toBe("Local");
    fillOptions(select, [], undefined);
    expect(select.options).toHaveLength(0);

    const roles = roleOptions(state.compiled!.application);
    expect(roles).toContain("anonymous");
    expect(roles.filter((role) => role === "anonymous")).toHaveLength(1);
    expect(roleOptions(undefined)).toEqual(expect.arrayContaining(["anonymous"]));
  });

  it("builds preview update messages from target, role, theme and viewport", async () => {
    const { store } = await loadedStore(restaurantSource);
    store.dispatch({ type: "setRole", role: "owner" });
    store.dispatch({ type: "setTheme", theme: "dark" });
    store.dispatch({ type: "setViewport", viewport: "phone" });
    const state = store.getState();
    const message = previewUpdateMessage(state)!;
    expect(message).toMatchObject({ protocol: 1, source: "slopmissle-editor", kind: "update", role: "owner", theme: "dark", mode: "dark", viewport: "phone" });
    expect(message.template).toBe(selectedTarget(state)!.template);
    expect(message.designSystemId).toBe(selectedTarget(state)!.designSystemId);
    expect(previewUpdateMessage(initialState())).toBeUndefined();

    expect(previewInputsChanged(state, state)).toBe(false);
    expect(previewInputsChanged(state, { ...state, role: "member" })).toBe(true);
    expect(previewInputsChanged(state, { ...state, target: "Local" })).toBe(true);
    expect(parseReadyTemplate({ id: "shadcn", source: "design-system", approximated: true, note: "why", requestedTemplate: "expo-native" }))
      .toEqual({ id: "shadcn", source: "design-system", approximated: true, note: "why", requestedTemplate: "expo-native" });
    expect(parseReadyTemplate(null)).toBeUndefined();
    expect(parseReadyTemplate({})).toEqual({ id: "", source: "", approximated: false, note: undefined, requestedTemplate: undefined });
  });

  it("summarizes every proposal state", () => {
    const base: Proposal = { title: "T", origin: "ai", operations: [], assumptions: [], before: "", after: "", changedStableIds: ["a"], validation: "pending", diagnostics: [] };
    expect(proposalSummary(base)).toMatchObject({ operationCount: "0 typed operations", changed: "1 changed declaration", acceptDisabled: true, statusClass: "ai-status status-working" });
    expect(proposalSummary({ ...base, changedStableIds: ["a", "b"], validation: "passed" })).toMatchObject({ changed: "2 changed declarations", acceptDisabled: false, statusClass: "ai-status status-ready" });
    expect(proposalSummary({ ...base, validation: "failed", diagnostics: [{ code: "A", message: "one" }, { code: "B", message: "two" }] }).validation).toBe("Rejected · one · two");
  });
});

describe("semantic copilot", () => {
  it("validates planner envelopes and labels repaired plans", () => {
    expect(planOperation({ kind: "setRenderProperty", targetStableId: "ui.a", payload: { property: "gap", value: "12", slot: null, name: "" } }, 3, 0)).toEqual({
      operationId: "plan-0-3", kind: "setRenderProperty", targetStableId: "ui.a", expectedSourceVersion: 3, payload: { property: "gap", value: "12" },
    });
    expect(planOperation({ operationId: "given", kind: "reorderRenderNode", targetStableId: "ui.a", payload: { index: "2" } }, 0, 0).payload).toEqual({ index: 2 });
    expect(() => planOperation(null, 0, 0)).toThrow("malformed");
    expect(() => planOperation({ kind: "nope", targetStableId: "a", payload: {} }, 0, 0)).toThrow("Unsupported semantic edit kind");
    expect(() => planOperation({ kind: "renameDeclaration", targetStableId: "", payload: {} }, 0, 0)).toThrow("targetStableId");
    expect(() => planOperation({ kind: "renameDeclaration", targetStableId: "a", payload: {} }, 0, 0)).toThrow("payload.name");
    expect(() => planOperations({}, 0)).toThrow("no semantic operations");
    expect(planOperations({ operations: [{ kind: "deleteRenderNode", targetStableId: "ui.a", payload: {} }] }, 1)).toHaveLength(1);

    expect(repairedPlanLabels("gpt", "Bold it", 1)).toEqual({ status: "gpt produced a compiler-valid plan", title: "Bold it" });
    expect(repairedPlanLabels("gpt", "", 2)).toEqual({ status: "gpt produced a compiler-valid plan · repaired after 1 compiler pass", title: "AI semantic proposal · compiler-repaired in 2 attempts" });
    expect(repairedPlanLabels("gpt", "x", 3).status).toContain("2 compiler passes");
  });

  it("includes the selection, its connections, and the render tree in the planner context", async () => {
    const { store } = await loadedStore(restaurantSource);
    store.dispatch({ type: "select", stableId: toggleTitle, origin: "canvas" });
    const context = aiContext(store.getState());
    expect(context).toMatchObject({ selectedStableId: toggleTitle, appStableId: store.getState().model.app!.stableId });
    expect((context.selected as { name: string }).name).toBe("RestaurantToggle");
    expect((context.connectedDeclarations as unknown[]).length).toBeGreaterThan(0);
    expect((context.renderNodes as Array<{ stableId: string }>).some((node) => node.stableId === toggleTitle)).toBe(true);
    expect((context.targets as Array<{ name: string }>).map((target) => target.name)).toContain("Production");
    expect(aiContext(initialState()).selected).toBeNull();
  });

  it("turns a bold-the-name plan into a validated proposal that emphasizes the text node", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    const plan: AiPlan = {
      model: "test-model",
      summary: "Make the restaurant name bold",
      assumptions: ["The name is the first text node of RestaurantToggle."],
      operations: [{ kind: "setRenderProperty", targetStableId: toggleTitle, payload: { property: "emphasis", value: "high" } } as unknown as SemanticEditRequest],
    };
    const fetchPlan = vi.fn(async () => plan);
    const resolved = await planAndValidate({ store, client, proposer, fetchPlan }, "make the name bold");
    expect(fetchPlan).toHaveBeenCalledOnce();
    expect(resolved!.operations.map((operation) => operation.payload.property)).toEqual(["style", "emphasis"]);
    expect(resolved!.assumptions).toEqual([
      "The name is the first text node of RestaurantToggle.",
      expect.stringContaining('inserted style "title"'),
    ]);

    const proposal = store.getState().proposal!;
    expect(proposal.origin).toBe("ai");
    expect(proposal.title).toBe("Make the restaurant name bold");
    expect(proposal.validation).toBe("passed");
    expect(proposal.diagnostics).toEqual([]);
    expect(proposal.after).toContain('style "title" emphasis high');
    expect(proposal.after).not.toBe(proposal.before);
    expect(store.getState().source).toBe(proposal.before);
    expect(store.getState().aiStatus).toMatchObject({ tone: "ready", text: "test-model produced a compiler-valid plan" });

    const emphasized: string[] = [];
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) { for (const item of value) walk(item); return; }
      if (!value || typeof value !== "object") return;
      const node = value as { kind?: string; presentation?: { variant?: string; emphasis?: string } };
      if (node.kind === "text" && node.presentation?.emphasis === "high") emphasized.push(node.presentation.variant ?? "");
      for (const entry of Object.values(value)) walk(entry);
    };
    const toggle = proposal.afterUi!.surfaces.find((surface) => surface.id === "component.restaurant.toggle")!;
    walk(toggle.nodes);
    expect(emphasized).toContain("title");
  });

  it("feeds compiler diagnostics back to the planner and gives up after three attempts", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    const bad: AiPlan = {
      model: "test-model", summary: "Remove the entity", assumptions: [],
      operations: [{ kind: "deleteDeclaration", targetStableId: "entity.restaurant", payload: {} } as unknown as SemanticEditRequest],
    };
    const fetchPlan = vi.fn(async () => bad);
    await expect(planAndValidate({ store, client, proposer, fetchPlan }, "delete it")).rejects.toThrow("could not repair its proposal after 3 attempts");
    expect(fetchPlan).toHaveBeenCalledTimes(3);
    const second = (fetchPlan.mock.calls as unknown as Array<[Record<string, unknown>]>)[1]![0] as { feedback: { attempt: number; diagnostics: unknown[]; candidateSource: string } };
    expect(second.feedback.attempt).toBe(1);
    expect(second.feedback.diagnostics.length).toBeGreaterThan(0);
    expect(second.feedback.candidateSource).not.toContain("entity Restaurant ");
  });

  it("refuses to plan against source that changed under it", async () => {
    const { store, client } = await loadedStore(restaurantSource);
    const proposer = createProposer(store, client);
    const fetchPlan = vi.fn(async () => {
      store.dispatch({ type: "sourceEdited", source: `${restaurantSource}\n` });
      return { model: "m", summary: "s", assumptions: [], operations: [{ kind: "deleteRenderNode", targetStableId: toggleTitle, payload: {} } as unknown as SemanticEditRequest] };
    });
    await expect(planAndValidate({ store, client, proposer, fetchPlan }, "anything")).rejects.toThrow("changed while the AI was planning");
  });
});
