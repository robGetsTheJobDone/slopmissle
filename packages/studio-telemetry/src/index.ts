/**
 * Studio telemetry: the wire contract between the browser studio, the dev
 * server's in-memory buffer, and the MCP server that reads it.
 *
 *   browser  --POST /api/studio/telemetry-->  dev server ring buffer
 *   MCP      --GET  /api/studio/{state,logs,diagnostics,source,summary}-->
 *
 * Dev-server only. Never shipped in a generated application.
 *
 * CONTRACT — types are frozen for parallel work. Extend with OPTIONAL fields
 * or new `TelemetryEvent` kinds only; never change or remove existing ones.
 */

export const telemetryProtocolVersion = 1;

export type TelemetryLevel = "debug" | "info" | "warn" | "error";

/** Where an event came from. `preview` is the sandboxed iframe. */
export type TelemetrySource = "studio" | "preview" | "worker" | "server";

export interface TelemetryEventBase {
  /** Monotonic per-server sequence number, assigned by the dev server. */
  seq: number;
  /** Epoch milliseconds, assigned by the dev server on receipt. */
  at: number;
  source: TelemetrySource;
  level: TelemetryLevel;
}

/** A console call or a thrown/rejected error. */
export interface TelemetryLogEvent extends TelemetryEventBase {
  kind: "log";
  message: string;
  /** Present for errors. */
  stack?: string;
  /** Extra structured context (arguments, request ids, ...). */
  detail?: Record<string, unknown>;
}

/** A snapshot of editor state, posted debounced on change. */
export interface TelemetryStateEvent extends TelemetryEventBase {
  kind: "state";
  state: StudioState;
}

/** Compile/lowering diagnostics for a source version. */
export interface TelemetryDiagnosticsEvent extends TelemetryEventBase {
  kind: "diagnostics";
  sourceVersion: number;
  diagnostics: StudioDiagnostic[];
}

/** An HTTP request the dev server handled (method, path, status, ms). */
export interface TelemetryRequestEvent extends TelemetryEventBase {
  kind: "request";
  method: string;
  path: string;
  status: number;
  durationMs: number;
}

export type TelemetryEvent =
  | TelemetryLogEvent
  | TelemetryStateEvent
  | TelemetryDiagnosticsEvent
  | TelemetryRequestEvent;

/** Event as POSTed by the browser: no `seq`/`at`, the server assigns those. */
export type TelemetryEventInput =
  | Omit<TelemetryLogEvent, "seq" | "at">
  | Omit<TelemetryStateEvent, "seq" | "at">
  | Omit<TelemetryDiagnosticsEvent, "seq" | "at">;

export interface StudioDiagnostic {
  code: string;
  message: string;
  line?: number;
  column?: number;
  targetId?: string;
}

export interface StudioSelection {
  stableId?: string;
  /** Which surface drove the selection: editor, graph, canvas, inspector. */
  origin?: string;
}

export interface StudioProposalState {
  title: string;
  origin: "visual" | "ai";
  validation: "pending" | "passed" | "failed";
  operationCount: number;
  assumptions: string[];
  diagnostics: StudioDiagnostic[];
}

export interface StudioPreviewState {
  templateId?: string;
  templateSource?: string;
  approximated?: boolean;
  note?: string;
}

/** The studio's user-visible state, as the MCP server reports it. */
export interface StudioState {
  protocolVersion: number;
  /** File name the studio has open. */
  fileName: string;
  sourceVersion: number;
  /** Byte length of the open source; the text itself comes from /source. */
  sourceLength: number;
  target?: string;
  availableTargets: string[];
  role?: string;
  availableRoles: string[];
  theme: "light" | "dark";
  viewport: "phone" | "tablet" | "desktop";
  selection: StudioSelection;
  diagnostics: StudioDiagnostic[];
  proposal?: StudioProposalState;
  preview?: StudioPreviewState;
  /** Counts by declaration kind, for a cheap model overview. */
  declarationCounts: Record<string, number>;
}

/** GET /api/studio/summary — cheap health + orientation payload. */
export interface StudioSummary {
  protocolVersion: number;
  /** False when no browser tab has reported in yet. */
  connected: boolean;
  /** Epoch ms of the most recent event, if any. */
  lastEventAt?: number;
  eventCount: number;
  errorCount: number;
  warningCount: number;
  state?: StudioState;
}

/** GET /api/studio/logs query options. */
export interface StudioLogQuery {
  /** Only events with `seq` greater than this. */
  since?: number;
  /** Minimum level, in order debug < info < warn < error. */
  level?: TelemetryLevel;
  source?: TelemetrySource;
  /** Max events returned, newest last. Server caps this. */
  limit?: number;
}

export interface StudioLogPage {
  protocolVersion: number;
  events: TelemetryEvent[];
  /** Highest `seq` in the buffer; poll with `since` set to this. */
  latestSeq: number;
  /** True when older events were evicted from the ring buffer. */
  truncated: boolean;
}

export const telemetryRoutes = {
  ingest: "/api/studio/telemetry",
  summary: "/api/studio/summary",
  state: "/api/studio/state",
  logs: "/api/studio/logs",
  diagnostics: "/api/studio/diagnostics",
  source: "/api/studio/source",
} as const;

export const levelRank: Record<TelemetryLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

/** Default ring-buffer capacity, in events. */
export const defaultBufferCapacity = 1000;
