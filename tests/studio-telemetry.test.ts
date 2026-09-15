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
