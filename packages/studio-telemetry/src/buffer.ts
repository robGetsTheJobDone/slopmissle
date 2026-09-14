/**
 * In-memory store behind the dev server's telemetry routes: a fixed-capacity
 * ring buffer of `TelemetryEvent`s plus the latest state / source / diagnostics
 * snapshots.
 *
 * Everything here is pure data handling with no Node or DOM dependency, so the
 * HTTP layer (`server.ts`) and the tests exercise the same code.
 *
 * Nothing in this file changes the frozen wire contract in `index.ts`; it only
 * validates, sanitizes, and stores values described by it. The single addition
 * is the optional `sourceText` field a browser may put *alongside* a `state`
 * event in the POST body — it is stripped before the event is buffered, so the
 * buffered events always match `TelemetryEvent` exactly.
 */
import {
  defaultBufferCapacity,
  levelRank,
  telemetryProtocolVersion,
  type StudioDiagnostic,
  type StudioLogPage,
  type StudioLogQuery,
  type StudioPreviewState,
  type StudioProposalState,
  type StudioSelection,
  type StudioState,
  type StudioSummary,
  type TelemetryEvent,
  type TelemetryEventInput,
  type TelemetryLevel,
  type TelemetrySource,
} from "./index.js";

/** Maximum accepted POST body, in bytes. Larger bodies are rejected with 400. */
export const maxIngestBodyBytes = 262_144;
/** `message` / `stack` are truncated (not rejected) beyond this many characters. */
export const maxStringLength = 8_192;
/** Maximum events accepted in one batched POST; extras are rejected. */
export const maxEventsPerPost = 200;
/** Maximum diagnostics kept per diagnostics event or state snapshot. */
export const maxDiagnostics = 200;
/** Maximum serialized size of a log event's `detail` record. */
export const maxDetailBytes = 8_192;
/** Maximum declaration-count entries kept in a state snapshot. */
export const maxDeclarationKinds = 200;
export const defaultLogLimit = 100;
export const maxLogLimit = 500;
/**
 * `StudioSummary.connected` stays true for this long after the last browser
 * POST. Server-generated `request` events never refresh it, so a dev server
 * with no studio tab open reports `connected: false` within 30s.
 */
export const connectedStalenessMs = 30_000;
export const truncationMarker = "…[truncated]";

const levels: readonly TelemetryLevel[] = ["debug", "info", "warn", "error"];
const sources: readonly TelemetrySource[] = ["studio", "preview", "worker", "server"];
/** Kinds a browser may POST. `request` is server-generated and never accepted. */
const inputKinds = ["log", "state", "diagnostics"] as const;

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value) as unknown;
  return prototype === Object.prototype || prototype === null;
}

export function truncate(value: string, limit = maxStringLength): string {
  return value.length <= limit ? value : `${value.slice(0, limit)}${truncationMarker}`;
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function counter(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.trunc(value) : fallback;
}

function stringList(value: unknown, limit = maxDeclarationKinds): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string").slice(0, limit).map((item) => truncate(item, 512));
}

export function sanitizeDiagnostic(value: unknown): StudioDiagnostic | undefined {
  if (!isPlainObject(value)) return undefined;
  const line = value.line;
  const column = value.column;
  return {
    code: truncate(text(value.code, "UNKNOWN"), 256),
    message: truncate(text(value.message)),
    ...(typeof line === "number" && Number.isFinite(line) ? { line: Math.trunc(line) } : {}),
    ...(typeof column === "number" && Number.isFinite(column) ? { column: Math.trunc(column) } : {}),
    ...(typeof value.targetId === "string" ? { targetId: truncate(value.targetId, 512) } : {}),
  };
}

function sanitizeDiagnostics(value: unknown): StudioDiagnostic[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, maxDiagnostics).flatMap((item) => {
    const diagnostic = sanitizeDiagnostic(item);
    return diagnostic ? [diagnostic] : [];
  });
}

function sanitizeSelection(value: unknown): StudioSelection {
  if (!isPlainObject(value)) return {};
  return {
    ...(typeof value.stableId === "string" ? { stableId: truncate(value.stableId, 512) } : {}),
    ...(typeof value.origin === "string" ? { origin: truncate(value.origin, 64) } : {}),
  };
}

function sanitizeProposal(value: unknown): StudioProposalState | undefined {
  if (!isPlainObject(value)) return undefined;
  const validation = value.validation;
  return {
    title: truncate(text(value.title), 1024),
    origin: value.origin === "ai" ? "ai" : "visual",
    validation: validation === "passed" || validation === "failed" ? validation : "pending",
    operationCount: Math.max(0, counter(value.operationCount)),
    assumptions: stringList(value.assumptions, 64),
    diagnostics: sanitizeDiagnostics(value.diagnostics),
  };
}

function sanitizePreview(value: unknown): StudioPreviewState | undefined {
  if (!isPlainObject(value)) return undefined;
  return {
    ...(typeof value.templateId === "string" ? { templateId: truncate(value.templateId, 256) } : {}),
    ...(typeof value.templateSource === "string" ? { templateSource: truncate(value.templateSource, 256) } : {}),
    ...(typeof value.approximated === "boolean" ? { approximated: value.approximated } : {}),
    ...(typeof value.note === "string" ? { note: truncate(value.note, 2048) } : {}),
  };
}

function sanitizeCounts(value: unknown): Record<string, number> {
  if (!isPlainObject(value)) return {};
  const counts: Record<string, number> = {};
  for (const [key, entry] of Object.entries(value).slice(0, maxDeclarationKinds)) {
    if (typeof entry === "number" && Number.isFinite(entry)) counts[truncate(key, 128)] = Math.trunc(entry);
  }
  return counts;
}

function sanitizeDetail(value: unknown): Record<string, unknown> | undefined {
  if (!isPlainObject(value)) return undefined;
  let serialized: string;
  try {
    serialized = JSON.stringify(value) ?? "";
  } catch {
    return { unserializable: true };
  }
  if (serialized.length > maxDetailBytes) return { truncated: true, byteLength: serialized.length };
  return JSON.parse(serialized) as Record<string, unknown>;
}

export function sanitizeState(value: unknown): StudioState | undefined {
  if (!isPlainObject(value)) return undefined;
  const proposal = sanitizeProposal(value.proposal);
  const preview = sanitizePreview(value.preview);
  return {
    protocolVersion: counter(value.protocolVersion, telemetryProtocolVersion),
    fileName: truncate(text(value.fileName), 1024),
    sourceVersion: Math.max(0, counter(value.sourceVersion)),
    sourceLength: Math.max(0, counter(value.sourceLength)),
    ...(typeof value.target === "string" ? { target: truncate(value.target, 256) } : {}),
    availableTargets: stringList(value.availableTargets),
    ...(typeof value.role === "string" ? { role: truncate(value.role, 256) } : {}),
    availableRoles: stringList(value.availableRoles),
    theme: value.theme === "dark" ? "dark" : "light",
    viewport: value.viewport === "phone" || value.viewport === "tablet" ? value.viewport : "desktop",
    selection: sanitizeSelection(value.selection),
    diagnostics: sanitizeDiagnostics(value.diagnostics),
    ...(proposal ? { proposal } : {}),
    ...(preview ? { preview } : {}),
    declarationCounts: sanitizeCounts(value.declarationCounts),
  };
}

export interface ParsedEventInput {
  event: TelemetryEventInput;
  /** Source text shipped alongside a `state` event; served by GET /api/studio/source. */
  sourceText?: string;
}

/**
 * Strictly validate one POSTed event. Unknown kinds, non-plain-object bodies,
 * and unknown level/source values are rejected; over-long strings are truncated
 * with a marker rather than rejected.
 */
export function parseEventInput(value: unknown): ParsedEventInput | undefined {
  if (!isPlainObject(value)) return undefined;
  const kind = value.kind;
  if (typeof kind !== "string" || !(inputKinds as readonly string[]).includes(kind)) return undefined;
  if (typeof value.source !== "string" || !sources.includes(value.source as TelemetrySource)) return undefined;
  if (typeof value.level !== "string" || !levels.includes(value.level as TelemetryLevel)) return undefined;
  const source = value.source as TelemetrySource;
  const level = value.level as TelemetryLevel;

  if (kind === "log") {
    if (typeof value.message !== "string") return undefined;
    const detail = sanitizeDetail(value.detail);
    return {
      event: {
        kind: "log",
        source,
        level,
        message: truncate(value.message),
        ...(typeof value.stack === "string" ? { stack: truncate(value.stack) } : {}),
        ...(detail ? { detail } : {}),
      },
    };
  }
  if (kind === "state") {
    const state = sanitizeState(value.state);
    if (!state) return undefined;
    const sourceText = typeof value.sourceText === "string" ? value.sourceText : undefined;
    return { event: { kind: "state", source, level, state }, ...(sourceText === undefined ? {} : { sourceText }) };
  }
  if (typeof value.sourceVersion !== "number" || !Number.isFinite(value.sourceVersion)) return undefined;
  if (!Array.isArray(value.diagnostics)) return undefined;
  return {
    event: {
      kind: "diagnostics",
      source,
      level,
      sourceVersion: Math.trunc(value.sourceVersion),
      diagnostics: sanitizeDiagnostics(value.diagnostics),
    },
  };
}

export interface TelemetryIngestResult {
  accepted: number;
  rejected: number;
  /** Set when the body itself was unusable; the caller answers 400. */
  error?: string;
}

export interface DiagnosticsPayload {
  protocolVersion: number;
  sourceVersion: number;
  diagnostics: StudioDiagnostic[];
}

export interface TelemetryStore {
  readonly capacity: number;
  /** Record a pre-validated event, assigning `seq` and `at`. */
  record(input: TelemetryEventInput, options?: { at?: number; sourceText?: string }): TelemetryEvent;
  /** Validate and record a POSTed body: one event or an array of them. */
  ingest(body: unknown, at?: number): TelemetryIngestResult;
  /** Record a server-side HTTP request event. Does not affect `connected`. */
  recordRequest(detail: { method: string; path: string; status: number; durationMs: number }, at?: number): TelemetryEvent;
  page(query?: StudioLogQuery): StudioLogPage;
  summary(now?: number): StudioSummary;
  state(): StudioState | undefined;
  sourceText(): string | undefined;
  diagnostics(): DiagnosticsPayload;
}

function requestLevel(status: number): TelemetryLevel {
  if (status >= 500) return "error";
  if (status >= 400) return "warn";
  return "debug";
}

export function createTelemetryStore(capacity: number = defaultBufferCapacity): TelemetryStore {
  const limit = Math.max(1, Math.trunc(capacity));
  const events: TelemetryEvent[] = [];
  let nextSeq = 1;
  /** Highest `seq` that has been evicted; 0 while nothing has been dropped. */
  let evictedSeq = 0;
  let eventCount = 0;
  let errorCount = 0;
  let warningCount = 0;
  let lastEventAt: number | undefined;
  /** Last event that came from a browser POST — what `connected` is based on. */
  let lastBrowserEventAt: number | undefined;
  let latestState: StudioState | undefined;
  let latestSource: string | undefined;
  let latestDiagnostics: DiagnosticsPayload = { protocolVersion: telemetryProtocolVersion, sourceVersion: 0, diagnostics: [] };

  function push(event: TelemetryEvent): TelemetryEvent {
    events.push(event);
    while (events.length > limit) {
      const dropped = events.shift();
      if (dropped) evictedSeq = dropped.seq;
    }
    eventCount += 1;
    if (event.level === "error") errorCount += 1;
    else if (event.level === "warn") warningCount += 1;
    lastEventAt = event.at;
    return event;
  }

  function record(input: TelemetryEventInput, options: { at?: number; sourceText?: string } = {}): TelemetryEvent {
    const at = options.at ?? Date.now();
    const event = { ...input, seq: nextSeq, at } as TelemetryEvent;
    nextSeq += 1;
    lastBrowserEventAt = at;
    if (event.kind === "state") {
      latestState = event.state;
      if (options.sourceText !== undefined) latestSource = options.sourceText;
    } else if (event.kind === "diagnostics") {
      latestDiagnostics = { protocolVersion: telemetryProtocolVersion, sourceVersion: event.sourceVersion, diagnostics: event.diagnostics };
    }
    return push(event);
  }

  return {
    capacity: limit,
    record,
    ingest(body, at = Date.now()) {
      if (body === null || typeof body !== "object") return { accepted: 0, rejected: 0, error: "Telemetry body must be an event or an array of events." };
      const items = Array.isArray(body) ? body : [body];
      if (items.length === 0) return { accepted: 0, rejected: 0 };
      if (items.length > maxEventsPerPost) return { accepted: 0, rejected: items.length, error: `Telemetry batches are limited to ${maxEventsPerPost} events.` };
      let accepted = 0;
      let rejected = 0;
      for (const item of items) {
        const parsed = parseEventInput(item);
        if (!parsed) { rejected += 1; continue; }
        record(parsed.event, { at, ...(parsed.sourceText === undefined ? {} : { sourceText: parsed.sourceText }) });
        accepted += 1;
      }
      if (accepted === 0) return { accepted, rejected, error: "No telemetry event in the body was valid." };
      return { accepted, rejected };
    },
    recordRequest(detail, at = Date.now()) {
      const event: TelemetryEvent = {
        kind: "request",
        seq: nextSeq,
        at,
        source: "server",
        level: requestLevel(detail.status),
        method: truncate(detail.method, 32),
        path: truncate(detail.path, 2048),
        status: Math.trunc(detail.status),
        durationMs: Math.max(0, Math.round(detail.durationMs)),
      };
      nextSeq += 1;
      return push(event);
    },
    page(query = {}) {
      const since = typeof query.since === "number" && Number.isFinite(query.since) ? Math.max(0, Math.trunc(query.since)) : 0;
      const minimumRank = query.level ? levelRank[query.level] : 0;
      const requested = typeof query.limit === "number" && Number.isFinite(query.limit) ? Math.trunc(query.limit) : defaultLogLimit;
      const capped = Math.min(maxLogLimit, Math.max(1, requested));
      const matching = events.filter((event) =>
        event.seq > since
        && levelRank[event.level] >= minimumRank
        && (query.source === undefined || event.source === query.source));
      const clipped = matching.length > capped;
      return {
        protocolVersion: telemetryProtocolVersion,
        events: clipped ? matching.slice(matching.length - capped) : matching,
        latestSeq: nextSeq - 1,
        // The caller missed events either because the ring evicted them past
        // their `since` watermark, or because `limit` clipped the oldest match.
        truncated: evictedSeq > since || clipped,
      };
    },
    summary(now = Date.now()) {
      return {
        protocolVersion: telemetryProtocolVersion,
        connected: lastBrowserEventAt !== undefined && now - lastBrowserEventAt <= connectedStalenessMs,
        ...(lastEventAt === undefined ? {} : { lastEventAt }),
        eventCount,
        errorCount,
        warningCount,
        ...(latestState === undefined ? {} : { state: latestState }),
      };
    },
    state: () => latestState,
    sourceText: () => latestSource,
    diagnostics: () => latestDiagnostics,
  };
}
