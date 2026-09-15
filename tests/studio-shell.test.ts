// @vitest-environment jsdom
/**
 * The studio shell: layout, navigation, theme, and teardown.
 *
 * The previous shell died of a counting error — `.studio` declared three grid
 * columns and held four children, so one wrapped to an implicit second row and
 * left a void the width of the app. The first test here counts them, and the
 * rest hold the other two structural promises the rebuild makes: flows own the
 * centre, and the source is a tab rather than a column.
 *
 * This file also carries the boot coverage that used to live in
 * `grammar-browser.test.ts` (sample load, debounced compile, diagnostics,
 * protocol errors, drop-to-load, pagehide teardown). That file's remaining
 * subject matter — the graph, canvas, inspector and proposal drawer — no longer
 * exists.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { handleWorkerMessage } from "../apps/grammar-graph/src/compiler-protocol.js";

const browser = vi.hoisted(() => ({
  value: "",
  offset: 0,
  contentChange: undefined as (() => void) | undefined,
  disposed: vi.fn(),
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
      onDidChangeCursorPosition: () => ({ dispose() {} }),
      setPosition: vi.fn(), setSelection: vi.fn(), revealLineInCenter: vi.fn(), focus: vi.fn(),
      dispose: browser.disposed,
    }),
    setModelMarkers: vi.fn(),
  },
  languages: {
    CompletionItemKind: { Keyword: 1, Reference: 2 },
    register: vi.fn(),
    setMonarchTokensProvider: vi.fn(() => ({ dispose: vi.fn() })),
    registerCompletionItemProvider: vi.fn(() => ({ dispose: vi.fn() })),
    registerHoverProvider: vi.fn(() => ({ dispose: vi.fn() })),
    registerDefinitionProvider: vi.fn(() => ({ dispose: vi.fn() })),
    registerReferenceProvider: vi.fn(() => ({ dispose: vi.fn() })),
    registerDocumentFormattingEditProvider: vi.fn(() => ({ dispose: vi.fn() })),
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

const html = readFileSync("apps/grammar-graph/index.html", "utf8");
const mainSource = readFileSync("apps/grammar-graph/src/main.ts", "utf8");
const styleSheet = readFileSync("apps/grammar-graph/src/style.css", "utf8");
const source = readFileSync("examples/restaurant-sqlite/app.slop", "utf8");
const element = (id: string) => document.getElementById(id)!;
const tab = (name: string) => document.querySelector<HTMLButtonElement>(`.surface-tabs button[data-surface="${name}"]`)!;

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
  browser.disposed.mockClear();
  browser.workers.length = 0;
  document.open(); document.write(html); document.close();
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

describe("studio layout", () => {
  it("gives .studio exactly as many children as it declares grid columns", () => {
    const studio = document.querySelector<HTMLElement>(".studio")!;
    const rule = /\.studio\s*\{[^}]*grid-template-columns:([^;]+);/.exec(styleSheet)!;
    // Three tracks: rail, centre, chat. A fourth child wraps to an implicit
    // second row, which is exactly the void this rebuild removed.
    const columns = rule[1]!.split(/\s+(?![^(]*\))/).filter(Boolean).length;
    expect(columns).toBe(3);
    expect(studio.children).toHaveLength(columns);
    expect([...studio.children].map((child) => child.id)).toEqual(["flow-rail", "", "chat-pane"]);
  });

  it("defaults the centre to Flows and offers exactly Flows, Source and Preview", async () => {
    await boot();
    expect([...document.querySelectorAll(".surface-tabs button")].map((button) => button.textContent))
      .toEqual(["Flows", "Source", "Preview"]);
    expect(tab("flow").classList.contains("active")).toBe(true);
    expect(element("flow-surface").classList.contains("active")).toBe(true);
    expect(element("source-surface").classList.contains("active")).toBe(false);
  });

  it("reaches the source only as a tab, never as a permanent column", async () => {
    await boot();
    const studio = document.querySelector<HTMLElement>(".studio")!;
    // The source editor lives inside the centre's tab stack, not beside it.
    expect(element("source-editor").closest(".surface-stack")).not.toBeNull();
    expect([...studio.children].some((child) => child.contains(element("source-editor")) && !child.classList.contains("center-pane"))).toBe(false);
    expect(element("source-surface").classList.contains("active")).toBe(false);
    tab("source").click();
    expect(element("source-surface").classList.contains("active")).toBe(true);
    expect(element("flow-surface").classList.contains("active")).toBe(false);
  });

  it("fills the rail column, leaving no dead space under the catalogue", async () => {
    await boot();
    expect(/#flow-rail\s*\{[^}]*height:\s*100%/.test(styleSheet)).toBe(true);
    expect(/#flow-rail\s*>\s*\.studio-rail\s*\{[^}]*flex:\s*1/.test(styleSheet)).toBe(true);
    const rail = element("flow-rail");
    expect(rail.querySelector(".studio-rail")).not.toBeNull();
    expect(rail.children).toHaveLength(1);
    // Both tiers, separated by a rule, and the declare-flow affordance.
    expect(rail.querySelector(".rail-tier-flows")).not.toBeNull();
    expect(rail.querySelector(".rail-separator")).not.toBeNull();
    // Reach is the only navigation: Flows, and one Catalogue. Categories
    // group and filter inside the catalogue; they are not destinations.
    expect(rail.querySelectorAll(".rail-catalogue").length).toBe(1);
    expect(rail.querySelector(".rail-declare-flow")).not.toBeNull();
  });

  it("binds every element id main.ts looks up", () => {
    const ids = [...mainSource.matchAll(/\bel(?:<[^>]*>)?\("([^"]+)"\)/g)].map((match) => match[1]!);
    expect(ids.length).toBeGreaterThan(10);
    for (const id of new Set(ids)) expect(element(id), `#${id} is missing from index.html`).toBeTruthy();
    for (const selector of [".studio", ".surface-tabs button[data-surface]", "[data-prompt]"]) {
      expect(document.querySelector(selector), selector).not.toBeNull();
    }
  });
});

describe("studio theme", () => {
  it("defines every --studio-* token on :root so every surface resolves one palette", () => {
    const root = /:root\s*\{([^}]*)\}/.exec(styleSheet)![1]!;
    for (const token of ["ground", "surface", "ink", "muted", "rule", "accent", "accent-soft"]) {
      expect(root, token).toContain(`--studio-${token}:`);
    }
    // app-tier.css reads --studio-*; strip.css reads the short aliases. Both
    // are derived here, so nothing resolves a palette of its own.
    expect(styleSheet).toMatch(/--panel:\s*var\(--studio-surface\)/);
    expect(styleSheet).toMatch(/--border:\s*var\(--studio-rule\)/);
    expect(styleSheet).toMatch(/#consequence-drawer\s*\{[^}]*--consequence-ink:\s*var\(--studio-ink\)/);
  });

  it("applies the header theme control for real", async () => {
    await boot();
    const theme = element("theme-select") as HTMLSelectElement;
    expect(theme.value).toBe("light");
    expect(document.documentElement.dataset.theme).toBe("light");
    theme.value = "dark";
    theme.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    theme.value = "light";
    theme.dispatchEvent(new Event("change"));
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("studio navigation", () => {
  it("shows the strip and raises the Flows tab when a rail flow is clicked from Source", async () => {
    await boot();
    tab("source").click();
    expect(element("source-surface").classList.contains("active")).toBe(true);

    const flow = element("flow-rail").querySelector<HTMLButtonElement>(".rail-flow")!;
    flow.click();
    await flush();

    // A click must never appear to do nothing.
    expect(tab("flow").classList.contains("active")).toBe(true);
    expect(element("flow-surface").classList.contains("active")).toBe(true);
    expect(element("flow-strip").hidden).toBe(false);
    expect(element("app-tier").hidden).toBe(true);
    expect(element("flow-strip").querySelector(".flow-strip-columns")!.children).toHaveLength(4);

    // Zooming back out to the app tier is the same one gesture.
    element("flow-rail").querySelector<HTMLButtonElement>(".rail-app-home")!.click();
    await flush();
    expect(element("flow-strip").hidden).toBe(true);
    expect(element("app-tier").hidden).toBe(false);
  });

  it("expands a column into the cell detail when a strip cell is clicked", async () => {
    await boot();
    element("flow-rail").querySelector<HTMLButtonElement>(".rail-flow")!.click();
    await flush();
    const cell = element("flow-strip").querySelector<HTMLButtonElement>(".flow-strip-cell-main")!;
    cell.click();
    await flush();
    const detail = element("cell-detail").querySelector<HTMLElement>(".cell-detail")!;
    expect(detail).not.toBeNull();
    // Human label primary, canonical keyword beneath, permanently.
    expect(detail.querySelector(".cell-detail-human")!.textContent).toBeTruthy();
    expect(detail.querySelector(".cell-detail-keyword")!.textContent).toBeTruthy();
    expect(detail.querySelector(".cell-detail-gloss")!.textContent).toBeTruthy();
  });
});

describe("studio wiring", () => {
  it("loads the sample, debounces the compile, and renders the header from the response", async () => {
    const worker = await boot();
    expect(browser.value).toBe(source);
    expect(worker.posted.filter((message) => (message as { kind: string }).kind === "compile")).toHaveLength(1);
    expect(element("compile-status").textContent).toBe("Compiled");
    expect(element("file-summary").textContent).toContain("declarations");
    expect((element("target-select") as HTMLSelectElement).options.length).toBeGreaterThan(0);
    expect(element("app-name").textContent).toBeTruthy();
  });

  it("recompiles an edited buffer only after the debounce, and lists diagnostics", async () => {
    const worker = await boot();
    const before = worker.posted.length;
    browser.value = `${source}\nentity Broken {`;
    browser.contentChange?.();
    expect(worker.posted).toHaveLength(before);
    await vi.advanceTimersByTimeAsync(200);
    await flush();
    expect(worker.posted.length).toBeGreaterThan(before);
    expect(Number(element("diagnostic-count").textContent)).toBeGreaterThan(0);
    expect(element("compile-status").textContent).toBe("Has errors");
  });

  it("surfaces protocol errors and tears everything down on pagehide", async () => {
    const worker = await boot();
    expect(() => worker.listener?.(new MessageEvent("message", { data: null }))).not.toThrow();
    worker.listener?.(new MessageEvent("message", { data: { kind: "protocol-error", requestId: -1, diagnostics: [{ code: "INVALID_COMPILE_REQUEST", message: "hostile" }] } }));
    expect(element("ai-status").textContent).toContain("hostile");

    window.dispatchEvent(new Event("pagehide"));
    expect(browser.disposed).toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalled();
    expect(element("flow-rail").querySelector(".studio-rail")).toBeNull();
    expect(element("cell-detail").children).toHaveLength(0);
    // A disposed shell must not keep reacting to the store.
    const posted = worker.posted.length;
    browser.value = `${source}\n`;
    browser.contentChange?.();
    await vi.advanceTimersByTimeAsync(400);
    expect(worker.posted).toHaveLength(posted);
  });

  it("collapses the chat column without dropping it out of the grid", async () => {
    await boot();
    const studio = document.querySelector<HTMLElement>(".studio")!;
    expect(studio.dataset.chat).toBe("open");
    element("chat-toggle").click();
    expect(studio.dataset.chat).toBe("collapsed");
    expect(studio.children).toHaveLength(3);
    element("chat-toggle").click();
    expect(studio.dataset.chat).toBe("open");
  });

  it("loads a dropped .slop file and shows the drop affordance", async () => {
    await boot();
    const target = element("drop-target");
    target.dispatchEvent(new Event("dragover", { bubbles: true }));
    expect(element("drop-message").hidden).toBe(false);
    const file = new File(["app Dropped\n"], "dropped.slop", { type: "text/plain" });
    Object.defineProperty(file, "text", { value: async () => "app Dropped\n" });
    target.dispatchEvent(Object.assign(new Event("drop", { bubbles: true }), { dataTransfer: { files: [file] } }));
    await flush();
    await vi.advanceTimersByTimeAsync(200);
    await flush();
    expect(element("drop-message").hidden).toBe(true);
    expect(element("file-summary").textContent).toContain("dropped.slop");
  });
});
