// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleWorkerMessage } from "../apps/grammar-graph/src/compiler-protocol.js";

const browser = vi.hoisted(() => ({
  value: "",
  offset: 0,
  contentChange: undefined as (() => void) | undefined,
  cursorChange: undefined as ((event: unknown) => void) | undefined,
  providers: {} as Record<string, any>,
  markers: [] as unknown[],
  disposed: vi.fn(),
  monarch: undefined as any,
  fetch: vi.fn(),
  workers: [] as FakeWorker[],
}));

vi.mock("../apps/grammar-graph/src/monaco-platform.js", () => ({
  Range: class { constructor(readonly startLineNumber: number, readonly startColumn: number, readonly endLineNumber: number, readonly endColumn: number) {} },
  MarkerSeverity: { Error: 8 },
  editor: {
    create: () => ({
      getValue: () => browser.value,
      setValue: (value: string) => { browser.value = value; },
      getModel: () => ({
        uri: "memory:test",
        getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }),
        getOffsetAt: () => browser.offset,
        getWordUntilPosition: () => ({ startColumn: 1, endColumn: 2 }),
        getFullModelRange: () => ({ startLineNumber: 1, startColumn: 1, endLineNumber: 1, endColumn: 1 }),
        getLinesContent: () => browser.value.split("\n"),
      }),
      getPosition: () => ({ lineNumber: 1, column: 1 }),
      onDidChangeModelContent: (callback: () => void) => { browser.contentChange = callback; return { dispose() {} }; },
      onDidChangeCursorPosition: (callback: (event: unknown) => void) => { browser.cursorChange = callback; return { dispose() {} }; },
      setPosition: vi.fn(), setSelection: vi.fn(), revealLineInCenter: vi.fn(), focus: vi.fn(),
      dispose: browser.disposed,
    }),
    setModelMarkers: vi.fn((_model, _owner, markers) => { browser.markers = markers; }),
  },
  languages: {
    CompletionItemKind: { Keyword: 1, Reference: 2 },
    register: vi.fn(),
    setMonarchTokensProvider: vi.fn((_id, value) => { browser.monarch = value; return { dispose: vi.fn() }; }),
    registerCompletionItemProvider: vi.fn((_id, value) => { browser.providers.completion = value; return { dispose: vi.fn() }; }),
    registerHoverProvider: vi.fn((_id, value) => { browser.providers.hover = value; return { dispose: vi.fn() }; }),
    registerDefinitionProvider: vi.fn((_id, value) => { browser.providers.definition = value; return { dispose: vi.fn() }; }),
    registerReferenceProvider: vi.fn((_id, value) => { browser.providers.references = value; return { dispose: vi.fn() }; }),
    registerDocumentFormattingEditProvider: vi.fn((_id, value) => { browser.providers.format = value; return { dispose: vi.fn() }; }),
  },
}));

/** Routes the studio's worker messages through the real protocol handlers. */
class FakeWorker {
  posted: unknown[] = [];
  terminate = vi.fn();
  listener?: (event: MessageEvent) => void;
  respond = true;
  constructor(..._args: unknown[]) { browser.workers.push(this); }
  addEventListener(_name: string, listener: (event: MessageEvent) => void) { this.listener = listener; }
  postMessage(value: unknown) {
    this.posted.push(value);
    if (this.respond) queueMicrotask(() => this.listener?.(new MessageEvent("message", { data: handleWorkerMessage(value) })));
  }
}

const source = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");
const clubSource = readFileSync("examples/private-club/app.slop", "utf8");
const element = (id: string) => document.getElementById(id)!;

async function flush(): Promise<void> {
  for (let index = 0; index < 8; index += 1) await vi.advanceTimersByTimeAsync(0);
}

async function boot(): Promise<FakeWorker> {
  await import("../apps/grammar-graph/src/main.js");
  await flush();
  await vi.advanceTimersByTimeAsync(200);
  await flush();
  return browser.workers[0]!;
}

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  browser.value = "";
  browser.offset = 0;
  browser.contentChange = undefined;
  browser.cursorChange = undefined;
  browser.providers = {};
  browser.markers = [];
  browser.monarch = undefined;
  browser.disposed.mockClear();
  browser.workers.length = 0;
  document.open(); document.write(readFileSync("apps/grammar-graph/index.html", "utf8")); document.close();
  // jsdom implements no SVG layout; d3-zoom reads these to compute its extent.
  for (const dimension of ["width", "height"] as const) {
    Object.defineProperty(SVGSVGElement.prototype, dimension, { configurable: true, get: () => ({ baseVal: { value: dimension === "width" ? 800 : 600 } }) });
  }
  Object.assign(globalThis, { Worker: FakeWorker });
  browser.fetch.mockReset().mockImplementation(async (input: string) => {
    if (String(input).endsWith("sample-app.slop")) return { ok: true, text: async () => source };
    if (String(input) === "/api/ai/status") return { ok: true, json: async () => ({ configured: true, model: "test-model" }) };
    throw new Error(`unexpected fetch: ${String(input)}`);
  });
  vi.stubGlobal("fetch", browser.fetch);
  vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:test"), revokeObjectURL: vi.fn() });
  HTMLAnchorElement.prototype.click = vi.fn();
});

describe("studio shell", () => {
  it("keeps trusted preview frames same-origin so the exact-origin handshake can complete", () => {
    const frames = [...document.querySelectorAll<HTMLIFrameElement>("iframe")];
    expect(frames).toHaveLength(3);
    for (const frame of frames) {
      expect(new Set(frame.getAttribute("sandbox")!.split(/\s+/))).toEqual(new Set(["allow-scripts", "allow-same-origin"]));
    }
  });

  it("declares every element the panels bind to", () => {
    for (const id of [
      "target-select", "role-select", "theme-select", "viewport-select", "preview-component", "preview-state", "preview-badge",
      "compile-status", "file-summary", "undo-button", "redo-button", "source-editor", "source-version", "source-filename",
      "diagnostic-count", "diagnostic-list", "graph", "graph-search", "node-count", "edge-count", "fit-button", "visual-canvas",
      "empty-inspector", "node-inspector", "selected-kind", "selected-name", "selected-location", "inspector-fields", "inspector-target",
      "connection-list", "ai-prompt", "ai-propose", "ai-status", "audit-list", "preview-shell", "react-preview", "runtime-error",
      "proposal-drawer", "proposal-title", "proposal-operation-count", "proposal-changed", "proposal-validation", "proposal-assumptions",
      "proposal-operations", "diff-before", "diff-after", "proposal-before-preview", "proposal-after-preview",
      "proposal-accept", "proposal-reject", "proposal-revise", "proposal-close", "drop-target", "drop-message", "grammar-file", "download-button",
    ]) expect(document.getElementById(id), id).not.toBeNull();
  });
});

describe("studio wiring", () => {
  it("loads the sample, debounces the compile, and renders every panel from the response", async () => {
    const worker = await boot();
    expect(browser.workers).toHaveLength(1);
    expect(worker.posted).toEqual([expect.objectContaining({ kind: "compile", purpose: "editor", sourceVersion: 0, source })]);
    expect(element("compile-status").textContent).toBe("Compiled");
    expect(element("compile-status").className).toBe("status status-ready");
    expect(element("file-summary").textContent).toContain("declarations");
    expect(element("diagnostic-count").textContent).toBe("0");
    expect(element("diagnostic-list").textContent).toContain("No compiler diagnostics");
    expect(element("source-version").textContent).toBe("v0");
    expect(Number(element("node-count").textContent)).toBeGreaterThan(0);
    expect(element("visual-canvas").querySelectorAll(".surface-card").length).toBeGreaterThan(0);

    const targets = element("target-select") as HTMLSelectElement;
    expect(targets.options.length).toBeGreaterThan(0);
    const roles = element("role-select") as HTMLSelectElement;
    expect([...roles.options].map((option) => option.value)).toContain("anonymous");
    expect((element("preview-component") as HTMLSelectElement).options.length).toBeGreaterThan(0);
    expect((element("theme-select") as HTMLSelectElement).value).toBe("light");
    expect((element("viewport-select") as HTMLSelectElement).value).toBe("desktop");
    expect(element("ai-status").textContent).toContain("test-model");
  });

  it("re-selects the target and re-renders the graph, and switches theme and viewport", async () => {
    browser.fetch.mockImplementation(async (input: string) => {
      if (String(input).endsWith("sample-app.slop")) return { ok: true, text: async () => clubSource };
      return { ok: true, json: async () => ({ configured: false, model: "none" }) };
    });
    await boot();
    const targets = element("target-select") as HTMLSelectElement;
    expect([...targets.options].map((option) => option.value)).toEqual(["Local", "Expo", "PostgresReact", "PostgresExpo"]);
    targets.value = "PostgresExpo";
    targets.dispatchEvent(new Event("change"));
    expect(targets.value).toBe("PostgresExpo");

    const viewport = element("viewport-select") as HTMLSelectElement;
    viewport.value = "phone";
    viewport.dispatchEvent(new Event("change"));
    expect(element("preview-shell").className).toBe("preview-shell phone");
    const theme = element("theme-select") as HTMLSelectElement;
    theme.value = "dark";
    theme.dispatchEvent(new Event("change"));
    expect(element("ai-status").textContent).toContain("not configured");
  });

  it("reports compiler diagnostics from an edited buffer and recompiles after the debounce", async () => {
    const worker = await boot();
    browser.value = "app Broken\nentity Record {";
    browser.contentChange?.();
    expect(element("compile-status").textContent).toBe("Compiling");
    await vi.advanceTimersByTimeAsync(179);
    expect(worker.posted).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await flush();
    expect(worker.posted[1]).toMatchObject({ kind: "compile", sourceVersion: 1, source: "app Broken\nentity Record {" });
    expect(element("compile-status").textContent).toBe("Has errors");
    expect(Number(element("diagnostic-count").textContent)).toBeGreaterThan(0);
    expect(browser.markers.length).toBeGreaterThan(0);
    const first = element("diagnostic-list").querySelector<HTMLButtonElement>(".diagnostic-item")!;
    expect(() => first.click()).not.toThrow();
    expect(element("source-version").textContent).toBe("v1");
  });

  it("selects from the canvas, fills the inspector, and reveals the source span", async () => {
    await boot();
    const row = element("visual-canvas").querySelector<HTMLButtonElement>(".component-tree button")!;
    row.click();
    expect(element("node-inspector").hidden).toBe(false);
    expect(element("selected-kind").textContent).toContain("render node");
    expect(element("inspector-fields").querySelectorAll("label").length).toBeGreaterThan(0);
    expect(() => element("reveal-button").click()).not.toThrow();
    element("focus-button").click();
    expect(element("graph-surface").classList.contains("active")).toBe(true);
  });

  it("navigates surface and panel tabs, filters the graph, and downloads the source", async () => {
    await boot();
    for (const surface of ["canvas", "graph", "preview"]) {
      document.querySelector<HTMLButtonElement>(`[data-surface="${surface}"]`)!.click();
      expect(element(`${surface}-surface`).classList.contains("active")).toBe(true);
    }
    for (const panel of ["ai", "history", "inspect"]) {
      document.querySelector<HTMLButtonElement>(`[data-panel="${panel}"]`)!.click();
      expect(element(`${panel}-panel`).classList.contains("active")).toBe(true);
    }
    element("proposal-revise").click();
    expect(element("ai-panel").classList.contains("active")).toBe(true);
    const search = element("graph-search") as HTMLInputElement;
    search.value = "restaurant";
    search.dispatchEvent(new Event("input"));
    expect(Number(element("node-count").textContent)).toBeGreaterThan(0);
    element("fit-button").click();
    element("download-button").click();
    expect(HTMLAnchorElement.prototype.click).toHaveBeenCalled();
    expect(element("audit-list").textContent).toContain("No semantic edits accepted yet");
  });

  it("exposes Monaco language features computed from the compiled model", async () => {
    await boot();
    const model = { getWordUntilPosition: () => ({ startColumn: 1, endColumn: 2 }), uri: "memory:test", getOffsetAt: () => browser.offset, getPositionAt: (offset: number) => ({ lineNumber: 1, column: offset + 1 }), getLinesContent: () => ["a  ", ""], getFullModelRange: () => ({}) };
    const position = { lineNumber: 1, column: 1 };
    expect(browser.monarch.tokenizer.root.length).toBeGreaterThan(0);
    const completions = browser.providers.completion.provideCompletionItems(model, position).suggestions;
    expect(completions.some((item: { label: string }) => item.label === "entity")).toBe(true);
    expect(completions.some((item: { label: string }) => item.label === "Restaurant")).toBe(true);

    browser.offset = source.indexOf("entity Restaurant") + "entity ".length;
    expect(browser.providers.hover.provideHover(model, position).contents[0].value).toContain("Restaurant");
    expect(browser.providers.definition.provideDefinition(model, position)).not.toBeNull();
    expect(browser.providers.references.provideReferences(model, position).length).toBeGreaterThan(0);
    browser.offset = 0;
    expect(browser.providers.hover.provideHover(model, position)).toBeNull();
    expect(browser.providers.definition.provideDefinition(model, position)).toBeNull();
    expect(browser.providers.references.provideReferences(model, position)).toEqual([]);
    expect(browser.providers.format.provideDocumentFormattingEdits(model)[0].text).toBe("a\n");

    browser.offset = source.indexOf("component");
    browser.cursorChange?.({ position });
    expect(element("node-inspector").hidden).toBe(false);
  });

  it("surfaces protocol errors, ignores malformed worker data, and tears down on pagehide", async () => {
    const worker = await boot();
    expect(() => worker.listener?.(new MessageEvent("message", { data: null }))).not.toThrow();
    worker.listener?.(new MessageEvent("message", { data: { kind: "protocol-error", requestId: -1, diagnostics: [{ code: "INVALID_COMPILE_REQUEST", message: "hostile" }] } }));
    expect(element("ai-status").textContent).toContain("hostile");
    const monacoWorker = (self as unknown as { MonacoEnvironment: { getWorker(): Worker } }).MonacoEnvironment.getWorker();
    expect(monacoWorker).toBeInstanceOf(FakeWorker);
    // Every studio instance imported in this file shares one jsdom window, so
    // pagehide reaches each of their teardown handlers.
    window.dispatchEvent(new Event("pagehide"));
    expect(browser.disposed).toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it("loads a dropped .slop file and shows the drop affordance", async () => {
    await boot();
    const target = element("drop-target");
    target.dispatchEvent(new Event("dragover", { bubbles: true }));
    expect(element("drop-message").hidden).toBe(false);
    target.dispatchEvent(new Event("dragleave", { bubbles: true }));
    expect(element("drop-message").hidden).toBe(true);
    const file = { name: "private-club/app.slop", text: async () => clubSource };
    target.dispatchEvent(Object.assign(new Event("drop", { bubbles: true }), { dataTransfer: { files: [file] } }));
    await vi.advanceTimersByTimeAsync(200);
    await flush();
    expect(element("source-filename").textContent).toBe("private-club/app.slop");
    expect([...(element("target-select") as HTMLSelectElement).options].map((option) => option.value)).toContain("PostgresExpo");
  });
});
