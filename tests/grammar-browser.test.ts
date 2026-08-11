// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import { lowerToUi } from "@slopmissle/ui";
import { parseSlopmissleApplication } from "../apps/grammar-graph/src/slopmissle-parser.js";

const browser = vi.hoisted(() => ({
  contentChange: undefined as (() => void) | undefined,
  cursorChange: undefined as ((event: unknown) => void) | undefined,
  value: "",
  disposed: vi.fn(),
  fetch: vi.fn(),
  providers: {} as Record<string, any>,
  cursorLine: "",
  cursorOffset: 0,
  workers: [] as Array<{ posted: unknown[]; terminate: ReturnType<typeof vi.fn>; listener?: (event: MessageEvent) => void }>,
}));

vi.mock("../apps/grammar-graph/src/monaco-platform.js", () => ({
  Range: class { constructor(..._values: unknown[]) {} },
  MarkerSeverity: { Error: 8 },
  editor: {
    create: () => ({
      getValue: () => browser.value,
      setValue: (value: string) => { browser.value = value; browser.contentChange?.(); },
      getModel: () => ({
        uri: "memory:test", getPositionAt: () => ({ lineNumber: 1, column: 1 }), getOffsetAt: () => browser.cursorOffset,
        getLineContent: () => browser.cursorLine, getWordUntilPosition: () => ({ startColumn: 1, endColumn: 2 }),
        getWordAtPosition: () => ({ word: "Restaurant" }), getValue: () => browser.value,
        getFullModelRange: () => ({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }),
        getLinesContent: () => browser.value.split("\n"),
      }),
      getPosition: () => ({ lineNumber: 1, column: 1 }),
      onDidChangeModelContent: (callback: () => void) => { browser.contentChange = callback; return { dispose() {} }; },
      onDidChangeCursorPosition: (callback: (event: unknown) => void) => { browser.cursorChange = callback; return { dispose() {} }; },
      setPosition: vi.fn(), setSelection: vi.fn(), revealLineInCenter: vi.fn(), focus: vi.fn(),
      dispose: browser.disposed,
    }),
    setModelMarkers: vi.fn(),
  },
  languages: {
    CompletionItemKind: { Keyword: 1, Reference: 2 },
    register: vi.fn(), setMonarchTokensProvider: vi.fn(),
    registerCompletionItemProvider: vi.fn((_id, value) => { browser.providers.completion = value; }),
    registerHoverProvider: vi.fn((_id, value) => { browser.providers.hover = value; }),
    registerDefinitionProvider: vi.fn((_id, value) => { browser.providers.definition = value; }),
    registerReferenceProvider: vi.fn((_id, value) => { browser.providers.references = value; }),
    registerDocumentFormattingEditProvider: vi.fn((_id, value) => { browser.providers.format = value; }),
    registerCodeActionProvider: vi.fn((_id, value) => { browser.providers.actions = value; }),
  },
}));

vi.mock("d3", () => ({
  zoomIdentity: {},
  select: () => ({ selectAll: () => ({ remove() {} }) }),
  zoom: () => ({ scaleExtent() { return this; }, on() { return this; }, transform() {} }),
  drag: () => ({ on() { return this; } }),
  forceSimulation: () => ({ force() { return this; }, on() { return this; }, stop: vi.fn() }),
  forceLink: () => ({ id() { return this; }, distance() { return this; } }),
  forceManyBody: () => ({ strength() { return this; } }), forceCenter: vi.fn(), forceCollide: vi.fn(),
}));

class FakeWorker {
  posted: unknown[] = [];
  terminate = vi.fn();
  listener?: (event: MessageEvent) => void;
  constructor(..._args: unknown[]) { browser.workers.push(this); }
  addEventListener(_name: string, listener: (event: MessageEvent) => void) { this.listener = listener; }
  postMessage(value: unknown) { this.posted.push(value); }
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  browser.value = ""; browser.contentChange = undefined; browser.cursorChange = undefined;
  browser.disposed.mockClear(); browser.workers.length = 0;
  browser.providers = {};
  browser.cursorLine = ""; browser.cursorOffset = 0;
  document.open(); document.write(readFileSync("apps/grammar-graph/index.html", "utf8")); document.close();
  Object.assign(globalThis, { Worker: FakeWorker });
  browser.fetch.mockReset().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("fetch", browser.fetch);
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn() });
  HTMLAnchorElement.prototype.click = vi.fn();
});

describe("grammar graph browser lifecycle", () => {
  it("keeps trusted preview frames same-origin so the exact-origin handshake can complete", () => {
    const frames = [...document.querySelectorAll<HTMLIFrameElement>("iframe")];
    expect(frames).toHaveLength(3);
    for (const frame of frames) {
      expect(new Set(frame.getAttribute("sandbox")!.split(/\s+/))).toEqual(new Set(["allow-scripts", "allow-same-origin"]));
    }
  });

  it("debounces compiler requests, ignores malformed worker data, navigates tabs, and tears down", async () => {
    await import("../apps/grammar-graph/src/main.js");
    expect(browser.workers).toHaveLength(1);
    const monacoWorker = await self.MonacoEnvironment!.getWorker!("", "");
    monacoWorker.terminate();
    const source = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");
    browser.value = source;
    browser.contentChange?.();
    await vi.advanceTimersByTimeAsync(179);
    expect(browser.workers[0]!.posted).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(browser.workers[0]!.posted).toEqual([expect.objectContaining({ kind: "compile", requestId: 1, source, sourceVersion: 1 })]);
    document.getElementById("proposal-accept")!.click();
    expect(() => browser.workers[0]!.listener?.(new MessageEvent("message", { data: null }))).not.toThrow();
    const application = compile(source);
    const ui = lowerToUi(application);
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 1, purpose: "editor", sourceVersion: 1,
      graph: { name: "Empty", nodes: [], edges: [] }, diagnostics: [],
    } }));
    expect(document.getElementById("visual-canvas")!.textContent).toContain("No interface IR");
    const branchUi = { surfaces: [{
      id: "surface.branch", name: "Branch", kind: "view", roots: [], nodes: [
        { kind: "text", value: "derived" },
        { kind: "text", id: "ui.by-id", value: "id" },
        { kind: "stack", identity: "ui.virtual", children: [{ kind: "text", identity: "ui.child", value: "child" }],
          alternate: [{ kind: "text", value: "alternate" }], loading: [], empty: [{ kind: "text", value: "empty" }], error: [], fallback: [] },
      ],
    }], themes: [], capabilities: [] };
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 1, purpose: "editor", sourceVersion: 1,
      graph: parseSlopmissleApplication(source), ui: branchUi, diagnostics: [],
    } }));
    expect(document.getElementById("visual-canvas")!.textContent).toContain("derived node");
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 1, purpose: "editor", sourceVersion: 1,
      graph: parseSlopmissleApplication(source), application, ui, diagnostics: [],
    } }));
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 0, purpose: "editor", sourceVersion: 1,
      graph: parseSlopmissleApplication(source), diagnostics: [{ code: "STALE", message: "ignored" }],
    } }));
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 2, purpose: "editor", sourceVersion: 99,
      graph: parseSlopmissleApplication(source), diagnostics: [],
    } }));
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: 999, purpose: "ai-validation", sourceVersion: 1,
      graph: parseSlopmissleApplication(source), diagnostics: [],
    } }));
    expect(document.getElementById("compile-status")!.textContent).toBe("Compiled");
    const model = {
      uri: "memory:test", getWordUntilPosition: () => ({ startColumn: 1, endColumn: 2 }),
      getWordAtPosition: () => ({ word: targetWord(source) }), getPositionAt: () => ({ lineNumber: 1, column: 1 }),
      getValue: () => source, getFullModelRange: () => ({ startLineNumber: 1 }), getLinesContent: () => ["app Demo  ", ""],
    };
    expect(browser.providers.completion.provideCompletionItems(model, { lineNumber: 1 }).suggestions.length).toBeGreaterThan(10);
    expect(browser.providers.hover.provideHover(model, {})).not.toBeNull();
    expect(browser.providers.definition.provideDefinition(model, {})).not.toBeNull();
    expect(browser.providers.references.provideReferences(model, {}).length).toBeGreaterThan(0);
    expect(browser.providers.format.provideDocumentFormattingEdits(model)[0].text).toBe("app Demo\n");
    const actions = browser.providers.actions.provideCodeActions(model, {}, { markers: [{ message: "CODE: detail" }] });
    expect(actions.actions[0].title).toBe("Go to CODE"); actions.dispose();
    const unknownModel = { ...model, getWordAtPosition: () => undefined };
    expect(browser.providers.hover.provideHover(unknownModel, {})).toBeNull();
    expect(browser.providers.definition.provideDefinition(unknownModel, {})).toBeNull();
    expect(browser.providers.references.provideReferences(unknownModel, {})).toEqual([]);
    const renderNode = document.querySelector<HTMLButtonElement>("#visual-canvas [data-stable-id]");
    renderNode?.click();
    browser.cursorLine = `stack vertical identity "${renderNode?.dataset.stableId}"`;
    browser.cursorChange?.({ position: { lineNumber: 1, column: 1 } } as never);
    browser.cursorLine = ""; browser.cursorOffset = parsedOffset(source);
    browser.cursorChange?.({ position: { lineNumber: 1, column: 1 } } as never);
    document.querySelector<HTMLButtonElement>("#connection-list .connection-item")?.click();
    const treeRows = [...document.querySelectorAll<HTMLButtonElement>("#visual-canvas .component-tree button")];
    treeRows[0]?.click();
    if (treeRows.length > 1) {
      const transfer = { value: "", setData: vi.fn((_kind: string, value: string) => { transfer.value = value; }), getData: vi.fn(() => transfer.value) };
      treeRows[0]!.ondragstart?.({ dataTransfer: transfer } as never);
      treeRows[1]!.ondragover?.({ preventDefault: vi.fn() } as never);
      treeRows[1]!.ondrop?.({ preventDefault: vi.fn(), dataTransfer: transfer } as never);
    }
    document.getElementById("reveal-button")!.click();
    document.getElementById("boundary-button")!.click();
    expect(document.getElementById("ai-status")!.classList.contains("status-error")).toBe(true);
    document.getElementById("wrap-button")!.click();
    document.getElementById("proposal-accept")!.click();
    const proposalRequest = browser.workers[0]!.posted.at(-1) as { requestId: number; source: string };
    if (proposalRequest.requestId > 1) {
      browser.workers[0]!.listener?.(new MessageEvent("message", { data: { kind: "compiled", requestId: proposalRequest.requestId + 1, purpose: "proposal", sourceVersion: 1, graph: parseSlopmissleApplication(proposalRequest.source), ui, diagnostics: [] } }));
      expect((document.getElementById("proposal-accept") as HTMLButtonElement).disabled).toBe(true);
      browser.workers[0]!.listener?.(new MessageEvent("message", { data: { kind: "compiled", requestId: proposalRequest.requestId, purpose: "proposal", sourceVersion: 1, graph: parseSlopmissleApplication(proposalRequest.source), diagnostics: [{ code: "INVALID", message: "rejected" }] } }));
      expect(document.getElementById("proposal-validation")!.textContent).toContain("Rejected");
      browser.workers[0]!.listener?.(new MessageEvent("message", { data: { kind: "compiled", requestId: proposalRequest.requestId, purpose: "proposal", sourceVersion: 1, graph: parseSlopmissleApplication(proposalRequest.source), ui, diagnostics: [] } }));
      expect((document.getElementById("proposal-accept") as HTMLButtonElement).disabled).toBe(false);
      const onlyCheck = document.querySelector<HTMLInputElement>("[data-operation-index]")!;
      onlyCheck.checked = false; document.getElementById("proposal-accept")!.click(); onlyCheck.checked = true;
      document.getElementById("proposal-accept")!.click();
      document.getElementById("undo-button")!.click();
      document.getElementById("redo-button")!.click();
    }
    for (const [id, value] of Object.entries({
      "property-name": "EditedSurface", "property-gap": "18", "property-style": "card",
      "property-variant": "compact", "property-query": "Restaurants", "property-action": "Refresh",
      "property-visibility": "ViewRestaurants", "property-field-name": "subtitle", "property-field-type": "string",
    })) (document.getElementById(id) as HTMLInputElement).value = value;
    (document.getElementById("property-direction") as HTMLSelectElement).value = "horizontal";
    document.getElementById("property-form")!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    document.getElementById("proposal-reject")!.click();
    document.getElementById("proposal-close")!.click();
    document.getElementById("proposal-revise")!.click();
    const search = document.getElementById("graph-search") as HTMLInputElement;
    search.value = "restaurant"; search.dispatchEvent(new Event("input"));
    const role = document.getElementById("preview-role") as HTMLSelectElement;
    for (const value of ["anonymous", "member", "owner"]) { role.value = value; role.dispatchEvent(new Event("change")); }
    for (const id of ["preview-component", "preview-state", "preview-mode", "preview-viewport"]) {
      (document.getElementById(id) as HTMLSelectElement).dispatchEvent(new Event("change"));
    }
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: { kind: "protocol-error", requestId: -1, sourceVersion: -1, purpose: "editor", graph: { name: "x", nodes: [], edges: [] }, diagnostics: [{ code: "BAD", message: "bad request" }] } }));
    expect(document.getElementById("compile-status")!.textContent).toBe("Protocol error");
    document.querySelector<HTMLButtonElement>(".diagnostic-item")!.click();
    const canvasTab = document.querySelector<HTMLButtonElement>('[data-surface="canvas"]')!;
    canvasTab.click();
    expect(canvasTab.classList.contains("active")).toBe(true);
    document.getElementById("focus-button")!.click();
    expect(document.querySelector<HTMLButtonElement>('[data-surface="graph"]')!.classList.contains("active")).toBe(true);
    const preset = document.querySelector<HTMLButtonElement>("[data-prompt]")!;
    preset.click();
    expect((document.getElementById("ai-prompt") as HTMLTextAreaElement).value).toBe(preset.dataset.prompt);
    document.getElementById("ai-propose")!.click();
    await Promise.resolve(); await Promise.resolve();
    expect(document.getElementById("ai-status")!.classList.contains("status-error")).toBe(true);
    const dropTarget = document.getElementById("drop-target")!;
    dropTarget.dispatchEvent(new Event("dragenter", { bubbles: true, cancelable: true }));
    expect((document.getElementById("drop-message") as HTMLElement).hidden).toBe(false);
    dropTarget.dispatchEvent(new Event("dragleave", { bubbles: true, cancelable: true }));
    expect((document.getElementById("drop-message") as HTMLElement).hidden).toBe(true);
    const drop = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(drop, "dataTransfer", { value: { files: [{ name: "dropped.slop", text: async () => source }] } });
    dropTarget.dispatchEvent(drop);
    await Promise.resolve(); await Promise.resolve();
    expect(document.getElementById("source-filename")!.textContent).toBe("dropped.slop");
    const previewFrame = document.getElementById("react-preview") as HTMLIFrameElement;
    window.dispatchEvent(new MessageEvent("message", { source: previewFrame.contentWindow, origin: window.location.origin, data: {
      protocol: 1, source: "slopmissle-preview", kind: "runtime-error", message: "renderer failed",
    } }));
    expect(document.getElementById("runtime-error")!.textContent).toBe("renderer failed");
    document.getElementById("download-button")!.click();
    for (const id of ["proposal-before-preview", "proposal-after-preview"]) document.getElementById(id)!.dispatchEvent(new Event("load"));
    const picker = document.getElementById("grammar-file") as HTMLInputElement;
    Object.defineProperty(picker, "files", { configurable: true, value: [{ name: "picked.slop", text: async () => source }] });
    picker.onchange?.(new Event("change"));
    await Promise.resolve(); await Promise.resolve();
    expect(document.getElementById("source-filename")!.textContent).toBe("picked.slop");
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
    expect(browser.workers[0]!.terminate).toHaveBeenCalledOnce();
    expect(browser.disposed).toHaveBeenCalledOnce();
  });

  it("accepts an AI plan only after correlated compiler and proposal validation", async () => {
    const source = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");
    const parsed = parseSlopmissleApplication(source);
    const target = parsed.nodes.find((node) => node.kind === "entity")!;
    let planCalls = 0;
    browser.fetch.mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("sample-app.slop")) return { text: async () => source };
      if (url.endsWith("/api/ai/status")) return { json: async () => ({ configured: true, model: "test-model" }) };
      if (url.endsWith("/api/ai/plan")) {
        planCalls += 1;
        const sourceVersion = JSON.parse(String(init?.body)).sourceVersion;
        return { ok: true, json: async () => ({
          model: "test-model", summary: "Rename the entity", assumptions: [],
          operations: planCalls === 1
            ? [{ operationId: "ai-invalid", kind: "renameDeclaration", targetStableId: target.stableId, expectedSourceVersion: sourceVersion, payload: { name: "not valid!" } }]
            : [
              { operationId: "ai-rename", kind: "renameDeclaration", targetStableId: target.stableId, expectedSourceVersion: sourceVersion, payload: { name: "Venue" } },
              { operationId: "ai-field", kind: "addField", targetStableId: target.stableId, expectedSourceVersion: sourceVersion, payload: { name: "editorNote", type: "string" } },
            ],
        }) };
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    await import("../apps/grammar-graph/src/main.js");
    await Promise.resolve(); await Promise.resolve();
    await vi.advanceTimersByTimeAsync(180);
    const application = compile(source); const ui = lowerToUi(application);
    const editorRequest = browser.workers[0]!.posted.find((item) => (item as { purpose?: string }).purpose === "editor") as { requestId: number; sourceVersion: number };
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: editorRequest.requestId, purpose: "editor", sourceVersion: editorRequest.sourceVersion,
      graph: parsed, application, ui, diagnostics: [],
    } }));
    const prompt = document.getElementById("ai-prompt") as HTMLTextAreaElement;
    prompt.value = "Rename the restaurant entity";
    document.getElementById("ai-propose")!.click();
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
    const validation = browser.workers[0]!.posted.find((item) => (item as { purpose?: string }).purpose === "ai-validation") as { requestId: number; source: string };
    expect(validation.source).toContain("entity Venue");
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: validation.requestId, purpose: "ai-validation", sourceVersion: editorRequest.sourceVersion,
      graph: parseSlopmissleApplication(validation.source), ui, diagnostics: [{ code: "REPAIR", message: "repair this", line: 2, column: 3, targetId: target.stableId }],
    } }));
    for (let index = 0; index < 12; index += 1) await Promise.resolve();
    const validations = browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "ai-validation") as Array<{ requestId: number; source: string }>;
    expect(validations).toHaveLength(2);
    const repairedValidation = validations[1]!;
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: repairedValidation.requestId, purpose: "ai-validation", sourceVersion: editorRequest.sourceVersion,
      graph: parseSlopmissleApplication(repairedValidation.source), ui, diagnostics: [],
    } }));
    await Promise.resolve(); await Promise.resolve();
    const proposalRequest = browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "proposal").at(-1) as { requestId: number; source: string };
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: proposalRequest.requestId, purpose: "proposal", sourceVersion: editorRequest.sourceVersion,
      graph: parseSlopmissleApplication(proposalRequest.source), ui, diagnostics: [],
    } }));
    expect((document.getElementById("proposal-accept") as HTMLButtonElement).disabled).toBe(false);
    const proposalChecks = [...document.querySelectorAll<HTMLInputElement>("[data-operation-index]")];
    proposalChecks[1]!.checked = false;
    document.getElementById("proposal-accept")!.click();
    const partialRequest = browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "proposal").at(-1) as { requestId: number; source: string };
    expect(partialRequest.requestId).not.toBe(proposalRequest.requestId);
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: partialRequest.requestId, purpose: "proposal", sourceVersion: editorRequest.sourceVersion,
      graph: parseSlopmissleApplication(partialRequest.source), ui, diagnostics: [],
    } }));
    document.getElementById("proposal-accept")!.click();
    expect(browser.value).toContain("entity Venue");
    expect(document.getElementById("audit-list")!.textContent).toContain("Rename the entity");
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });

  it("covers disconnected controls, compiler errors, preview messages, and AI response failures", async () => {
    const source = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");
    let planResponse = 0;
    browser.fetch.mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("sample-app.slop")) return { text: async () => source };
      if (url.endsWith("/api/ai/status")) return { json: async () => ({ configured: false, model: "none" }) };
      if (url.endsWith("/api/ai/plan")) {
        planResponse += 1;
        if (planResponse === 1) return { ok: false, status: 401, json: async () => ({ error: "denied" }) };
        if (planResponse === 2) return { ok: false, status: 503, json: async () => ({}) };
        return { ok: true, status: 200, json: async () => ({ model: "none", summary: "", assumptions: [], operations: [] }) };
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    await import("../apps/grammar-graph/src/main.js");
    for (const id of ["reveal-button", "wrap-button", "slot-button", "extract-button", "boundary-button", "proposal-accept"]) {
      document.getElementById(id)!.click();
    }
    document.getElementById("property-form")!.dispatchEvent(new SubmitEvent("submit", { bubbles: true, cancelable: true }));
    (document.getElementById("ai-prompt") as HTMLTextAreaElement).value = "   ";
    document.getElementById("ai-propose")!.click();
    await Promise.resolve(); await Promise.resolve();
    expect(document.getElementById("ai-status")!.textContent).toContain("not configured");
    await vi.advanceTimersByTimeAsync(180);
    const request = browser.workers[0]!.posted.find((item) => (item as { purpose?: string }).purpose === "editor") as { requestId: number; sourceVersion: number };
    const graph = parseSlopmissleApplication(source);
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: request.requestId, purpose: "editor", sourceVersion: request.sourceVersion,
      graph, diagnostics: [{ code: "BROKEN", message: "compiler rejected" }],
    } }));
    expect(document.getElementById("compile-status")!.textContent).toBe("Has errors");
    document.querySelector<HTMLButtonElement>(".diagnostic-item")!.click();
    const frame = document.getElementById("react-preview") as HTMLIFrameElement;
    for (const data of [null, 1, { protocol: 0 }, { protocol: 1, source: "wrong" }]) {
      window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, origin: window.location.origin, data }));
    }
    window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-preview", kind: "connected" } }));
    window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-preview", kind: "select", stableId: "missing.render.identity" } }));
    const nestedIdentity = [...source.matchAll(/identity\s+"([^"]+)"/g)].map((match) => match[1]!).find((id) => !graph.nodes.some((node) => node.stableId === id));
    expect(nestedIdentity).toBeTruthy();
    window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-preview", kind: "select", stableId: nestedIdentity } }));
    document.getElementById("reveal-button")!.click();
    window.dispatchEvent(new MessageEvent("message", { source: frame.contentWindow, origin: "https://attacker.test", data: { protocol: 1, source: "slopmissle-preview", kind: "runtime-error" } }));
    const prompt = document.getElementById("ai-prompt") as HTMLTextAreaElement;
    for (const expected of ["denied", "AI request failed (503)", "no semantic operations"]) {
      prompt.value = "try";
      document.getElementById("ai-propose")!.click();
      for (let index = 0; index < 8; index += 1) await Promise.resolve();
      expect(document.getElementById("ai-status")!.textContent).toContain(expected);
    }
    const target = graph.nodes.find((node) => node.kind === "entity")!;
    browser.fetch.mockImplementation(async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      if (!url.endsWith("/api/ai/plan")) throw new Error(`unexpected fetch ${url}`);
      const sourceVersion = JSON.parse(String(init?.body)).sourceVersion;
      return { ok: true, status: 200, json: async () => ({
        model: "repair-model", summary: "Never valid", assumptions: [],
        operations: [{ operationId: crypto.randomUUID(), kind: "renameDeclaration", targetStableId: target.stableId, expectedSourceVersion: sourceVersion, payload: { name: "Venue" } }],
      }) };
    });
    prompt.value = "exhaust repair";
    document.getElementById("ai-propose")!.click();
    let validationCount = browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "ai-validation").length;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      for (let index = 0; index < 10; index += 1) await Promise.resolve();
      const validations = browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "ai-validation") as Array<{ requestId: number; sourceVersion: number; source: string }>;
      expect(validations.length).toBe(validationCount + 1);
      const validation = validations.at(-1)!;
      browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
        kind: "compiled", requestId: validation.requestId, purpose: "ai-validation", sourceVersion: validation.sourceVersion,
        graph: parseSlopmissleApplication(validation.source), diagnostics: [{ code: "STILL_BAD", message: `attempt ${attempt}` }],
      } }));
      validationCount += 1;
    }
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
    expect(document.getElementById("ai-status")!.textContent).toContain("could not repair");

    prompt.value = "race source";
    document.getElementById("ai-propose")!.click();
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
    const raceValidation = (browser.workers[0]!.posted.filter((item) => (item as { purpose?: string }).purpose === "ai-validation") as Array<{ requestId: number; sourceVersion: number; source: string }>).at(-1)!;
    browser.value = `${browser.value}\n// changed`;
    browser.contentChange?.();
    browser.workers[0]!.listener?.(new MessageEvent("message", { data: {
      kind: "compiled", requestId: raceValidation.requestId, purpose: "ai-validation", sourceVersion: raceValidation.sourceVersion,
      graph: parseSlopmissleApplication(raceValidation.source), diagnostics: [{ code: "RETRY", message: "retry" }],
    } }));
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
    expect(document.getElementById("ai-status")!.textContent).toContain("source changed");
    const picker = document.getElementById("grammar-file") as HTMLInputElement;
    Object.defineProperty(picker, "files", { configurable: true, value: [] });
    picker.onchange?.(new Event("change"));
    document.getElementById("drop-target")!.dispatchEvent(new Event("drop", { bubbles: true, cancelable: true }));
    window.dispatchEvent(new PageTransitionEvent("pagehide"));
  });
});

function targetWord(source: string): string {
  return parseSlopmissleApplication(source).nodes[0]!.name;
}

function parsedOffset(source: string): number {
  return parseSlopmissleApplication(source).nodes.find((node) => node.kind === "entity")?.sourceSpan.start ?? 0;
}
