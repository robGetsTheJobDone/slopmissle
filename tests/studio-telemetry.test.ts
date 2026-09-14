// @vitest-environment jsdom
/**
 * Studio telemetry: the dev-server ring buffer and HTTP surface, and the
 * browser instrumentation that feeds it. The HTTP assertions run against a real
 * `node:http` server on an ephemeral port using the same `createTelemetryServer`
 * the dev server mounts, so the tests exercise the shipped code path.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultBufferCapacity,
  levelRank,
  telemetryProtocolVersion,
  telemetryRoutes,
  type StudioLogPage,
  type StudioState,
  type StudioSummary,
  type TelemetryEventInput,
} from "../packages/studio-telemetry/src/index.js";
import {
  connectedStalenessMs,
  createTelemetryStore,
  maxEventsPerPost,
  maxIngestBodyBytes,
  maxStringLength,
  parseEventInput,
  truncationMarker,
} from "../packages/studio-telemetry/src/buffer.js";
import { createTelemetryServer, parseLogQuery, requestPath, type TelemetryHttpServer } from "../packages/studio-telemetry/src/server.js";
import { declarationCounts, installStudioTelemetry, previewLogEvent, telemetryIngestPath, toTelemetryState } from "../apps/grammar-graph/src/telemetry.js";
import { handleCompileRequest } from "../apps/grammar-graph/src/compiler-protocol.js";
import type { CompileResponse } from "../apps/grammar-graph/src/compiler-protocol.js";
import { createStore, initialState } from "../apps/grammar-graph/src/store.js";

const clubSource = readFileSync("examples/private-club/app.slop", "utf8");

function logInput(overrides: Partial<Extract<TelemetryEventInput, { kind: "log" }>> = {}): TelemetryEventInput {
  return { kind: "log", source: "studio", level: "info", message: "hello", ...overrides };
}

function stateInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: "state",
    source: "studio",
    level: "info",
    state: { protocolVersion: telemetryProtocolVersion, fileName: "a.slop", sourceVersion: 3, sourceLength: 12, availableTargets: ["Local"], availableRoles: [], theme: "light", viewport: "desktop", selection: {}, diagnostics: [], declarationCounts: { entity: 2 } },
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// Ring buffer
// ---------------------------------------------------------------------------

describe("telemetry ring buffer", () => {
  it("defaults to the contract capacity and assigns monotonic seq and at", () => {
    const store = createTelemetryStore();
    expect(store.capacity).toBe(defaultBufferCapacity);
    const first = store.record(logInput(), { at: 100 });
    const second = store.record(logInput(), { at: 101 });
    expect(first.seq).toBe(1);
    expect(second.seq).toBe(2);
    expect(first.at).toBe(100);
    expect(second.at).toBe(101);
  });

  it("evicts the oldest events past capacity while seq keeps climbing", () => {
    const store = createTelemetryStore(3);
    for (let index = 0; index < 5; index += 1) store.record(logInput({ message: `m${index}` }));
    const page = store.page();
    expect(page.events.map((event) => event.seq)).toEqual([3, 4, 5]);
    expect(page.latestSeq).toBe(5);
    expect(page.events.map((event) => (event.kind === "log" ? event.message : ""))).toEqual(["m2", "m3", "m4"]);
  });

  it("pages with since and reports truncation relative to the caller's watermark", () => {
    const store = createTelemetryStore(3);
    for (let index = 0; index < 5; index += 1) store.record(logInput());
    // seq 1 and 2 were evicted, so a caller at seq 2 lost nothing but a caller at 0 did.
    expect(store.page({ since: 0 }).truncated).toBe(true);
    expect(store.page({ since: 1 }).truncated).toBe(true);
    expect(store.page({ since: 2 }).truncated).toBe(false);
    expect(store.page({ since: 3 }).events.map((event) => event.seq)).toEqual([4, 5]);
    expect(store.page({ since: 5 }).events).toEqual([]);
  });

  it("reports no truncation while the buffer has not evicted anything", () => {
    const store = createTelemetryStore(10);
    for (let index = 0; index < 4; index += 1) store.record(logInput());
    expect(store.page().truncated).toBe(false);
    expect(store.page().events).toHaveLength(4);
  });

  it("filters by minimum level rank and by source", () => {
    const store = createTelemetryStore();
    store.record(logInput({ level: "debug" }));
    store.record(logInput({ level: "warn" }));
    store.record(logInput({ level: "error", source: "preview" }));
    expect(levelRank.warn).toBeGreaterThan(levelRank.debug);
    expect(store.page({ level: "warn" }).events.map((event) => event.level)).toEqual(["warn", "error"]);
    expect(store.page({ level: "error" }).events.map((event) => event.level)).toEqual(["error"]);
    expect(store.page({ source: "preview" }).events.map((event) => event.seq)).toEqual([3]);
    expect(store.page({ source: "worker" }).events).toEqual([]);
  });

  it("caps the limit and marks a clipped page as truncated", () => {
    const store = createTelemetryStore(1000);
    for (let index = 0; index < 600; index += 1) store.record(logInput());
    expect(store.page().events).toHaveLength(100);
    expect(store.page({ limit: 5 }).events.map((event) => event.seq)).toEqual([596, 597, 598, 599, 600]);
    expect(store.page({ limit: 5 }).truncated).toBe(true);
    expect(store.page({ limit: 10_000 }).events).toHaveLength(500);
    expect(store.page({ limit: 0 }).events).toHaveLength(1);
  });

  it("keeps request events out of the connected signal", () => {
    const store = createTelemetryStore();
    store.recordRequest({ method: "GET", path: "/index.html", status: 200, durationMs: 4 }, 1_000);
    expect(store.summary(1_000).connected).toBe(false);
    expect(store.summary(1_000).eventCount).toBe(1);
    store.record(logInput(), { at: 1_000 });
    expect(store.summary(1_000).connected).toBe(true);
    expect(store.summary(1_000 + connectedStalenessMs + 1).connected).toBe(false);
  });

  it("counts errors and warnings across the whole session", () => {
    const store = createTelemetryStore(2);
    store.record(logInput({ level: "error" }));
    store.record(logInput({ level: "warn" }));
    store.record(logInput({ level: "info" }));
    const summary = store.summary();
    expect(summary.eventCount).toBe(3);
    expect(summary.errorCount).toBe(1);
    expect(summary.warningCount).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Ingest validation
// ---------------------------------------------------------------------------

describe("telemetry ingest validation", () => {
  it("accepts a single event and an array of events", () => {
    const store = createTelemetryStore();
    expect(store.ingest(logInput())).toEqual({ accepted: 1, rejected: 0 });
    expect(store.ingest([logInput(), logInput()])).toEqual({ accepted: 2, rejected: 0 });
    expect(store.page().events).toHaveLength(3);
  });

  it("rejects unknown kinds, server-only kinds, and unknown level or source values", () => {
    const store = createTelemetryStore();
    expect(store.ingest({ kind: "trace", source: "studio", level: "info", message: "x" }).error).toBeTruthy();
    expect(store.ingest({ kind: "request", source: "server", level: "info", method: "GET", path: "/", status: 200, durationMs: 1 }).error).toBeTruthy();
    expect(store.ingest({ kind: "log", source: "mars", level: "info", message: "x" }).error).toBeTruthy();
    expect(store.ingest({ kind: "log", source: "studio", level: "trace", message: "x" }).error).toBeTruthy();
    expect(store.page().events).toEqual([]);
  });

  it("records valid events from a mixed batch and counts the rejects", () => {
    const store = createTelemetryStore();
    const result = store.ingest([logInput(), { kind: "nope" }, logInput()]);
    expect(result).toEqual({ accepted: 2, rejected: 1 });
    expect(store.page().events).toHaveLength(2);
  });

  it("truncates oversized message and stack strings instead of rejecting them", () => {
    const store = createTelemetryStore();
    store.ingest(logInput({ message: "m".repeat(maxStringLength * 3), stack: "s".repeat(maxStringLength * 3) }));
    const event = store.page().events[0];
    expect(event?.kind).toBe("log");
    if (event?.kind !== "log") throw new Error("expected a log event");
    expect(event.message).toHaveLength(maxStringLength + truncationMarker.length);
    expect(event.message.endsWith(truncationMarker)).toBe(true);
    expect(event.stack?.endsWith(truncationMarker)).toBe(true);
  });

  it("replaces an oversized detail record with a marker", () => {
    const store = createTelemetryStore();
    store.ingest(logInput({ detail: { blob: "x".repeat(20_000) } }));
    const event = store.page().events[0];
    if (event?.kind !== "log") throw new Error("expected a log event");
    expect(event.detail).toEqual({ truncated: true, byteLength: expect.any(Number) });
  });

  it("never throws on a malformed body and refuses non-objects and oversized batches", () => {
    const store = createTelemetryStore();
    for (const body of ["string", 12, null, true, undefined]) expect(() => store.ingest(body)).not.toThrow();
    expect(store.ingest("string").error).toBeTruthy();
    expect(store.ingest(null).error).toBeTruthy();
    expect(store.ingest([])).toEqual({ accepted: 0, rejected: 0 });
    expect(store.ingest(Array.from({ length: maxEventsPerPost + 1 }, () => logInput())).error).toBeTruthy();
    expect(store.page().events).toEqual([]);
  });

  it("rejects a state event whose state is not a plain object and carries sourceText separately", () => {
    const store = createTelemetryStore();
    expect(store.ingest({ ...stateInput(), state: "nope" }).error).toBeTruthy();
    store.ingest(stateInput({ sourceText: "app Club {}" }));
    expect(store.sourceText()).toBe("app Club {}");
    const event = store.page().events[0];
    if (event?.kind !== "state") throw new Error("expected a state event");
    // `sourceText` is stripped: buffered events match the frozen TelemetryEvent union.
    expect(Object.keys(event).sort()).toEqual(["at", "kind", "level", "seq", "source", "state"]);
    expect(store.state()?.fileName).toBe("a.slop");
  });

  it("normalizes unknown enum-ish state values rather than dropping the snapshot", () => {
    const parsed = parseEventInput(stateInput({ state: { theme: "neon", viewport: "watch", proposal: { title: "t", origin: "nope", validation: "weird", operationCount: -2, assumptions: ["a", 3], diagnostics: [{ code: "C", message: "m" }] } } }));
    if (!parsed || parsed.event.kind !== "state") throw new Error("expected a state event");
    expect(parsed.event.state.theme).toBe("light");
    expect(parsed.event.state.viewport).toBe("desktop");
    expect(parsed.event.state.proposal).toEqual({ title: "t", origin: "visual", validation: "pending", operationCount: 0, assumptions: ["a"], diagnostics: [{ code: "C", message: "m" }] });
  });

  it("keeps the latest diagnostics payload", () => {
    const store = createTelemetryStore();
    store.ingest({ kind: "diagnostics", source: "studio", level: "warn", sourceVersion: 4, diagnostics: [{ code: "E1", message: "bad", line: 2, column: 3, targetId: "t" }, "junk"] });
    expect(store.diagnostics()).toEqual({ protocolVersion: telemetryProtocolVersion, sourceVersion: 4, diagnostics: [{ code: "E1", message: "bad", line: 2, column: 3, targetId: "t" }] });
    expect(store.ingest({ kind: "diagnostics", source: "studio", level: "info", sourceVersion: "5", diagnostics: [] }).error).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// HTTP surface (real server, ephemeral port)
// ---------------------------------------------------------------------------

async function withServer(run: (base: string, telemetry: TelemetryHttpServer) => Promise<void>): Promise<void> {
  const telemetry = createTelemetryServer();
  const server = createServer((request, response) => {
    telemetry.instrument(request, response);
    void telemetry.handle(request, response).then((handled) => {
      if (handled) return;
      response.writeHead(200, { "content-type": "text/plain" });
      response.end("static");
    }).catch(() => { response.writeHead(500); response.end(); });
  });
  await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
  const { port } = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${port}`, telemetry);
  } finally {
    await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
  }
}

function post(base: string, body: string): Promise<Response> {
  return fetch(`${base}${telemetryRoutes.ingest}`, { method: "POST", body, headers: { "content-type": "application/json" } });
}

describe("telemetry HTTP surface", () => {
  it("accepts a batch with 204 and no body, then serves summary, state, logs, diagnostics, and source", async () => {
    await withServer(async (base) => {
      const accepted = await post(base, JSON.stringify([
        logInput({ level: "error", message: "boom" }),
        stateInput({ sourceText: "app Club { }" }),
        { kind: "diagnostics", source: "studio", level: "warn", sourceVersion: 3, diagnostics: [{ code: "E1", message: "bad" }] },
      ]));
      expect(accepted.status).toBe(204);
      expect(await accepted.text()).toBe("");

      const summary = await (await fetch(`${base}${telemetryRoutes.summary}`)).json() as StudioSummary;
      expect(summary.protocolVersion).toBe(telemetryProtocolVersion);
      expect(summary.connected).toBe(true);
      expect(summary.eventCount).toBe(3);
      expect(summary.errorCount).toBe(1);
      expect(summary.warningCount).toBe(1);
      expect(summary.lastEventAt).toBeTypeOf("number");
      expect(summary.state?.fileName).toBe("a.slop");

      const state = await (await fetch(`${base}${telemetryRoutes.state}`)).json() as StudioState;
      expect(state).toEqual(summary.state);
      expect(state.declarationCounts).toEqual({ entity: 2 });

      const logs = await (await fetch(`${base}${telemetryRoutes.logs}?level=warn&limit=10`)).json() as StudioLogPage;
      expect(logs.protocolVersion).toBe(telemetryProtocolVersion);
      expect(logs.latestSeq).toBe(3);
      expect(logs.truncated).toBe(false);
      expect(logs.events.map((event) => event.level)).toEqual(["error", "warn"]);

      const diagnostics = await (await fetch(`${base}${telemetryRoutes.diagnostics}`)).json() as { sourceVersion: number; diagnostics: unknown[] };
      expect(diagnostics.sourceVersion).toBe(3);
      expect(diagnostics.diagnostics).toEqual([{ code: "E1", message: "bad" }]);

      const sourceResponse = await fetch(`${base}${telemetryRoutes.source}`);
      expect(sourceResponse.headers.get("content-type")).toContain("text/plain");
      expect(await sourceResponse.text()).toBe("app Club { }");
    });
  });

  it("404s state and source before anything is reported, and serves an empty diagnostics list", async () => {
    await withServer(async (base) => {
      const state = await fetch(`${base}${telemetryRoutes.state}`);
      expect(state.status).toBe(404);
      expect(((await state.json()) as { error: string }).error).toBeTruthy();
      expect((await fetch(`${base}${telemetryRoutes.source}`)).status).toBe(404);
      const diagnostics = await (await fetch(`${base}${telemetryRoutes.diagnostics}`)).json() as { diagnostics: unknown[] };
      expect(diagnostics.diagnostics).toEqual([]);
      const summary = await (await fetch(`${base}${telemetryRoutes.summary}`)).json() as StudioSummary;
      expect(summary.connected).toBe(false);
      expect(summary.state).toBeUndefined();
    });
  });

  it("400s a malformed body, an oversized payload, and a batch with nothing valid, without crashing", async () => {
    await withServer(async (base, telemetry) => {
      expect((await post(base, "{not json")).status).toBe(400);
      expect((await post(base, JSON.stringify("string"))).status).toBe(400);
      expect((await post(base, JSON.stringify([{ kind: "trace" }]))).status).toBe(400);
      const oversized = await post(base, JSON.stringify([logInput({ message: "x".repeat(maxIngestBodyBytes + 1_000) })]));
      expect(oversized.status).toBe(400);
      expect(telemetry.store.page().events.filter((event) => event.kind === "log")).toEqual([]);
      // Still healthy afterwards.
      expect((await post(base, JSON.stringify(logInput()))).status).toBe(204);
    });
  });

  it("405s the wrong method on each telemetry route", async () => {
    await withServer(async (base) => {
      expect((await fetch(`${base}${telemetryRoutes.ingest}`)).status).toBe(405);
      expect((await fetch(`${base}${telemetryRoutes.summary}`, { method: "POST" })).status).toBe(405);
    });
  });

  it("records a request event per served request but never for the telemetry routes", async () => {
    await withServer(async (base, telemetry) => {
      await fetch(`${base}/index.html`);
      await fetch(`${base}${telemetryRoutes.summary}`);
      await fetch(`${base}${telemetryRoutes.logs}?since=0`);
      await vi.waitFor(() => { expect(telemetry.store.page({ source: "server" }).events).toHaveLength(1); });
      const [event] = telemetry.store.page({ source: "server" }).events;
      if (event?.kind !== "request") throw new Error("expected a request event");
      expect(event.method).toBe("GET");
      expect(event.path).toBe("/index.html");
      expect(event.status).toBe(200);
      expect(event.durationMs).toBeGreaterThanOrEqual(0);
      expect(event.level).toBe("debug");
    });
  });

  it("parses log queries and strips the query string from paths", () => {
    expect(parseLogQuery("/api/studio/logs?since=7&limit=25&level=warn&source=preview")).toEqual({ since: 7, limit: 25, level: "warn", source: "preview" });
    expect(parseLogQuery("/api/studio/logs?level=nope&source=nope")).toEqual({});
    expect(parseLogQuery(undefined)).toEqual({});
    expect(requestPath("/a/b?c=1")).toBe("/a/b");
    expect(requestPath(undefined)).toBe("/");
  });
});

// ---------------------------------------------------------------------------
// Browser instrumentation
// ---------------------------------------------------------------------------

function compiledStore(): ReturnType<typeof createStore> {
  const store = createStore(initialState("private-club/app.slop"));
  store.dispatch({ type: "load", fileName: "private-club/app.slop", source: clubSource });
  const response = handleCompileRequest({ kind: "compile", requestId: 1, source: clubSource, sourceVersion: 0, purpose: "editor" }) as CompileResponse;
  store.dispatch({ type: "compiled", response });
  return store;
}

describe("studio state projection", () => {
  it("is fully populated from a real compile of the private club example", () => {
    const store = compiledStore();
    store.dispatch({ type: "setTheme", theme: "dark" });
    store.dispatch({ type: "setViewport", viewport: "phone" });
    store.dispatch({ type: "setRole", role: "ClubAdministrator" });
    const declaration = store.getState().model.declarations[0]!;
    store.dispatch({ type: "select", stableId: declaration.stableId, origin: "graph" });
    store.dispatch({ type: "previewReady", template: { id: "shadcn", source: "design-system", approximated: true, note: "approximated" } });
    store.dispatch({ type: "proposalCreated", proposal: {
      title: "Add a field", origin: "ai", operations: [{ operationId: "1", kind: "updateProperty", targetStableId: "x", expectedSourceVersion: 0, payload: {} } as never],
      assumptions: ["assumed a style"], before: "a", after: "b", changedStableIds: ["x"], validation: "pending", diagnostics: [],
    } });

    const projected = toTelemetryState(store.getState());
    expect(projected.protocolVersion).toBe(telemetryProtocolVersion);
    expect(projected.fileName).toBe("private-club/app.slop");
    expect(projected.sourceVersion).toBe(0);
    expect(projected.sourceLength).toBe(new TextEncoder().encode(clubSource).length);
    expect(projected.availableTargets.length).toBeGreaterThan(0);
    expect(projected.target).toBe(projected.availableTargets[0]);
    expect(projected.availableRoles.length).toBeGreaterThan(0);
    expect(projected.availableRoles).toContain("ClubAdministrator");
    expect(projected.role).toBe("ClubAdministrator");
    expect(projected.theme).toBe("dark");
    expect(projected.viewport).toBe("phone");
    expect(projected.selection).toEqual({ stableId: declaration.stableId, origin: "graph" });
    expect(projected.diagnostics).toEqual([]);
    expect(projected.preview).toEqual({ templateId: "shadcn", templateSource: "design-system", approximated: true, note: "approximated" });
    expect(projected.proposal).toEqual({ title: "Add a field", origin: "ai", validation: "pending", operationCount: 1, assumptions: ["assumed a style"], diagnostics: [] });
    expect(Object.keys(projected.declarationCounts).length).toBeGreaterThan(3);
    expect(projected.declarationCounts).toEqual(declarationCounts(store.getState()));
    expect(Object.values(projected.declarationCounts).reduce((total, count) => total + count, 0)).toBe(store.getState().model.declarations.length);
    // The projection is a valid contract payload end to end.
    const parsed = parseEventInput({ kind: "state", source: "studio", level: "info", state: projected, sourceText: clubSource });
    expect(parsed?.event.kind).toBe("state");
    expect(parsed?.sourceText).toBe(clubSource);
  });

  it("omits optional fields the studio has not produced", () => {
    const projected = toTelemetryState(createStore(initialState()).getState());
    expect(projected.proposal).toBeUndefined();
    expect(projected.preview).toBeUndefined();
    expect(projected.target).toBeUndefined();
    expect(projected.availableRoles).toEqual([]);
    expect(projected.declarationCounts).toEqual({});
  });
});

describe("browser telemetry install", () => {
  const sent: string[] = [];
  let ok = true;
  let fakeConsole = { error: vi.fn(), warn: vi.fn() };
  const send = vi.fn(async (_endpoint: string, body: string) => { sent.push(body); return ok; });

  const installed: Array<{ dispose(): void }> = [];

  /** `installed.error` / `.warn` are the spies the module wrapped, not the wrappers. */
  function install(overrides: Partial<Parameters<typeof installStudioTelemetry>[0]> = {}) {
    const store = overrides.store ?? createStore(initialState());
    const { error, warn } = fakeConsole;
    const telemetry = installStudioTelemetry({ store, send, console_: fakeConsole, ...overrides });
    installed.push(telemetry);
    return { store, error, warn, telemetry };
  }

  /** Let every queued post settle; a fire-and-forget flush is still in flight. */
  async function settle(telemetry: { flush(): Promise<void> }): Promise<void> {
    for (let attempt = 0; attempt < 5; attempt += 1) await telemetry.flush();
  }

  function events(index: number): TelemetryEventInput[] {
    return JSON.parse(sent[index]!) as TelemetryEventInput[];
  }

  beforeEach(() => {
    sent.length = 0;
    ok = true;
    fakeConsole = { error: vi.fn(), warn: vi.fn() };
    send.mockClear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    // Undisposed instances would keep listening on the shared jsdom window.
    for (const telemetry of installed.splice(0, installed.length)) telemetry.dispose();
    vi.useRealTimers();
  });

  it("uses the contract ingest route", () => {
    expect(telemetryIngestPath).toBe(telemetryRoutes.ingest);
  });

  it("wraps console.error and console.warn, always calling through, and emits log events", async () => {
    const { telemetry, error: original, warn: originalWarn } = install();
    expect(fakeConsole.error).not.toBe(original);
    fakeConsole.error("boom", new Error("detonated"));
    // console.error is error level, so the batch flushes immediately.
    expect(original).toHaveBeenCalledWith("boom", expect.any(Error));
    expect(sent).toHaveLength(1);
    const [event] = events(0);
    expect(event?.kind).toBe("log");
    if (event?.kind !== "log") throw new Error("expected a log event");
    expect(event.level).toBe("error");
    expect(event.source).toBe("studio");
    expect(event.message).toContain("boom");
    expect(event.stack).toContain("detonated");

    fakeConsole.warn("careful");
    expect(originalWarn).toHaveBeenCalledWith("careful");
    expect(telemetry.pending()).toBe(1);
    await settle(telemetry);
    const warned = events(1)[0];
    if (warned?.kind !== "log") throw new Error("expected a log event");
    expect(warned.level).toBe("warn");
    telemetry.dispose();
  });

  it("restores the original console functions on dispose", () => {
    const { telemetry, error: before } = install();
    expect(fakeConsole.error).not.toBe(before);
    telemetry.dispose();
    expect(fakeConsole.error).toBe(before);
  });

  it("debounces and coalesces many store changes into a single state post", async () => {
    const { store, telemetry } = install({ stateDebounceMs: 250 });
    vi.advanceTimersByTime(250);
    await telemetry.flush();
    sent.length = 0;

    store.dispatch({ type: "sourceEdited", source: "app A {}" });
    store.dispatch({ type: "sourceEdited", source: "app AB {}" });
    store.dispatch({ type: "setTheme", theme: "dark" });
    store.dispatch({ type: "setViewport", viewport: "tablet" });
    expect(telemetry.pending()).toBe(0);
    vi.advanceTimersByTime(250);
    await telemetry.flush();

    const batch = events(0).filter((event) => event.kind === "state");
    expect(batch).toHaveLength(1);
    const [state] = batch;
    if (state?.kind !== "state") throw new Error("expected a state event");
    expect(state.state.theme).toBe("dark");
    expect(state.state.viewport).toBe("tablet");
    expect((state as unknown as { sourceText: string }).sourceText).toBe("app AB {}");
    telemetry.dispose();
  });

  it("posts a diagnostics event when compile diagnostics change", async () => {
    const store = compiledStore();
    const { telemetry } = install({ store });
    store.dispatch({ type: "sourceEdited", source: "app Broken {" });
    const response = handleCompileRequest({ kind: "compile", requestId: 2, source: "app Broken {", sourceVersion: 1, purpose: "editor" }) as CompileResponse;
    store.dispatch({ type: "compiled", response });
    await telemetry.flush();
    const diagnostics = sent.flatMap((body) => (JSON.parse(body) as TelemetryEventInput[])).filter((event) => event.kind === "diagnostics");
    expect(diagnostics.length).toBeGreaterThan(0);
    const [first] = diagnostics;
    if (first?.kind !== "diagnostics") throw new Error("expected a diagnostics event");
    expect(first.diagnostics.length).toBeGreaterThan(0);
    expect(first.level).toBe("warn");
    telemetry.dispose();
  });

  it("stays silent and never rethrows when the endpoint fails, then disables itself", async () => {
    ok = false;
    const { store, telemetry, error, warn } = install({ now: () => 0 });
    for (let attempt = 0; attempt < 8; attempt += 1) {
      store.dispatch({ type: "sourceEdited", source: `app A${attempt} {}` });
      vi.advanceTimersByTime(250);
      await expect(telemetry.flush()).resolves.toBeUndefined();
    }
    // Backoff and then a permanent stop: far fewer posts than attempts, and no console noise.
    expect(send.mock.calls.length).toBeLessThan(8);
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    telemetry.dispose();
  });

  it("survives a transport that throws outright", async () => {
    const { store, telemetry, error } = install({ send: () => { throw new Error("no network"); } });
    store.dispatch({ type: "sourceEdited", source: "app A {}" });
    vi.advanceTimersByTime(250);
    await expect(telemetry.flush()).resolves.toBeUndefined();
    expect(error).not.toHaveBeenCalled();
    telemetry.dispose();
  });

  it("captures window errors and unhandled rejections", async () => {
    const { telemetry } = install();
    window.dispatchEvent(Object.assign(new Event("error"), { message: "kaboom", error: new Error("kaboom") }));
    expect(sent).toHaveLength(1);
    const [event] = events(0);
    if (event?.kind !== "log") throw new Error("expected a log event");
    expect(event.message).toBe("kaboom");
    expect(event.level).toBe("error");

    window.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: new Error("nope") }));
    await settle(telemetry);
    const rejection = events(1)[0];
    if (rejection?.kind !== "log") throw new Error("expected a log event");
    expect(rejection.message).toContain("Unhandled rejection");
    telemetry.dispose();
  });

  it("relays preview iframe log messages with source preview", async () => {
    const { telemetry } = install();
    window.dispatchEvent(Object.assign(new Event("message"), { data: { protocol: 1, source: "slopmissle-preview", kind: "log", level: "error", message: "render failed", stack: "at mount" } }));
    expect(sent).toHaveLength(1);
    const [event] = events(0);
    if (event?.kind !== "log") throw new Error("expected a log event");
    expect(event.source).toBe("preview");
    expect(event.message).toBe("render failed");
    expect(event.stack).toBe("at mount");

    window.dispatchEvent(Object.assign(new Event("message"), { data: { source: "somewhere-else", kind: "log", message: "ignored" } }));
    await settle(telemetry);
    expect(sent).toHaveLength(1);
    telemetry.dispose();
  });

  it("ignores preview messages that are not logs", () => {
    expect(previewLogEvent({ source: "slopmissle-preview", kind: "ready" })).toBeUndefined();
    expect(previewLogEvent({ source: "slopmissle-preview", kind: "log" })).toBeUndefined();
    expect(previewLogEvent(null)).toBeUndefined();
    expect(previewLogEvent({ source: "slopmissle-preview", kind: "log", level: "warn", message: "m" })).toEqual({ kind: "log", source: "preview", level: "warn", message: "m" });
  });

  it("drops the oldest queued events instead of growing without bound", async () => {
    ok = true;
    const { telemetry } = install();
    for (let index = 0; index < 500; index += 1) telemetry.capture({ kind: "log", source: "studio", level: "info", message: `m${index}` });
    expect(telemetry.pending()).toBeLessThanOrEqual(200);
    await telemetry.flush();
    expect(telemetry.pending()).toBe(0);
    telemetry.dispose();
  });

  it("produces events the server accepts, end to end", async () => {
    const store = compiledStore();
    const { telemetry } = install({ store });
    vi.advanceTimersByTime(250);
    await telemetry.flush();
    vi.useRealTimers();
    const posted = sent.at(-1)!;
    await withServer(async (base, server) => {
      expect((await post(base, posted)).status).toBe(204);
      expect(server.store.state()?.fileName).toBe("private-club/app.slop");
      expect(server.store.sourceText()).toBe(clubSource);
      expect(server.store.summary().connected).toBe(true);
    });
    telemetry.dispose();
  });
});
