/**
 * Dev-server HTTP surface over a `TelemetryStore`. Mounted only by
 * `apps/grammar-graph/build.mjs --serve`; it is never bundled into the static
 * `pnpm grammar-graph:build` output.
 *
 *   POST /api/studio/telemetry    one TelemetryEventInput or an array -> 204
 *   GET  /api/studio/summary      StudioSummary
 *   GET  /api/studio/state        StudioState, or 404 { error }
 *   GET  /api/studio/logs         StudioLogPage (?since&level&source&limit)
 *   GET  /api/studio/diagnostics  { protocolVersion, sourceVersion, diagnostics }
 *   GET  /api/studio/source       the studio's source text as text/plain, or 404
 *
 * `handle` never throws: every failure becomes a JSON error response.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { levelRank, telemetryRoutes, type StudioLogQuery, type TelemetryLevel, type TelemetrySource } from "./index.js";
import { createTelemetryStore, maxIngestBodyBytes, type TelemetryStore } from "./buffer.js";

const telemetryPaths = new Set<string>(Object.values(telemetryRoutes));
const telemetryLevels = Object.keys(levelRank) as TelemetryLevel[];
const telemetrySources: readonly TelemetrySource[] = ["studio", "preview", "worker", "server"];

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(value));
}

function sendText(response: ServerResponse, status: number, value: string): void {
  response.writeHead(status, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
  response.end(value);
}

/** Request path without the query string; `/` when the URL is missing. */
export function requestPath(url: string | undefined): string {
  const raw = url ?? "/";
  const query = raw.indexOf("?");
  return query === -1 ? raw : raw.slice(0, query);
}

export function parseLogQuery(url: string | undefined): StudioLogQuery {
  const query = new URLSearchParams((url ?? "").split("?")[1] ?? "");
  const since = Number(query.get("since"));
  const limit = Number(query.get("limit"));
  const level = query.get("level");
  const source = query.get("source");
  return {
    ...(Number.isFinite(since) && query.get("since") !== null ? { since } : {}),
    ...(Number.isFinite(limit) && query.get("limit") !== null ? { limit } : {}),
    ...(level && telemetryLevels.includes(level as TelemetryLevel) ? { level: level as TelemetryLevel } : {}),
    ...(source && telemetrySources.includes(source as TelemetrySource) ? { source: source as TelemetrySource } : {}),
  };
}

async function readBody(request: IncomingMessage, limit: number): Promise<{ text: string } | { error: string }> {
  const chunks: Buffer[] = [];
  let size = 0;
  let overflow = false;
  try {
    for await (const chunk of request) {
      const buffer = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : Buffer.from(chunk as Uint8Array);
      size += buffer.length;
      if (size > limit) { overflow = true; continue; }
      chunks.push(buffer);
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  if (overflow) return { error: `Telemetry payload exceeds ${limit} bytes.` };
  return { text: Buffer.concat(chunks).toString("utf8") };
}

export interface TelemetryHttpServer {
  store: TelemetryStore;
  /** Attach a `request` event recorder for non-telemetry routes. */
  instrument(request: IncomingMessage, response: ServerResponse, startedAt?: number): void;
  /** Returns true when the URL was a telemetry route and a response was sent. */
  handle(request: IncomingMessage, response: ServerResponse): Promise<boolean>;
}

export function createTelemetryServer(store: TelemetryStore = createTelemetryStore()): TelemetryHttpServer {
  async function handle(request: IncomingMessage, response: ServerResponse): Promise<boolean> {
    const path = requestPath(request.url);
    if (!telemetryPaths.has(path)) return false;
    try {
      const method = request.method ?? "GET";
      if (path === telemetryRoutes.ingest) {
        if (method !== "POST") { sendJson(response, 405, { error: "Telemetry ingest accepts POST." }); return true; }
        const body = await readBody(request, maxIngestBodyBytes);
        if ("error" in body) { sendJson(response, 400, { error: body.error }); return true; }
        let parsed: unknown;
        try {
          parsed = JSON.parse(body.text || "null");
        } catch {
          sendJson(response, 400, { error: "Telemetry body is not valid JSON." });
          return true;
        }
        const result = store.ingest(parsed);
        if (result.error) { sendJson(response, 400, { error: result.error, rejected: result.rejected }); return true; }
        response.writeHead(204, { "cache-control": "no-store" });
        response.end();
        return true;
      }
      if (method !== "GET") { sendJson(response, 405, { error: "Telemetry reads accept GET." }); return true; }
      if (path === telemetryRoutes.summary) { sendJson(response, 200, store.summary()); return true; }
      if (path === telemetryRoutes.logs) { sendJson(response, 200, store.page(parseLogQuery(request.url))); return true; }
      if (path === telemetryRoutes.diagnostics) { sendJson(response, 200, store.diagnostics()); return true; }
      if (path === telemetryRoutes.state) {
        const state = store.state();
        if (!state) { sendJson(response, 404, { error: "No studio state has been reported yet." }); return true; }
        sendJson(response, 200, state);
        return true;
      }
      const source = store.sourceText();
      if (source === undefined) { sendJson(response, 404, { error: "No studio source has been reported yet." }); return true; }
      sendText(response, 200, source);
      return true;
    } catch (error) {
      try {
        sendJson(response, 500, { error: error instanceof Error ? error.message : String(error) });
      } catch { /* The socket is already gone; there is nothing left to report. */ }
      return true;
    }
  }

  return {
    store,
    instrument(request, response, startedAt = Date.now()) {
      const path = requestPath(request.url);
      // Recording the telemetry routes themselves would make every poll create
      // a new event for the next poll to read.
      if (telemetryPaths.has(path)) return;
      response.on("finish", () => {
        try {
          store.recordRequest({ method: request.method ?? "GET", path, status: response.statusCode, durationMs: Date.now() - startedAt });
        } catch { /* Telemetry must never break a served request. */ }
      });
    },
    handle,
  };
}
