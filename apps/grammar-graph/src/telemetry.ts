/**
 * Browser half of studio telemetry: watches the store, captures errors and
 * console output, and batches `TelemetryEventInput`s to the dev server so an
 * MCP client can read the studio's live state, bugs, and logs.
 *
 * Everything here is best-effort. If the endpoint is missing (the static build
 * has no dev server) or answers non-2xx, the module backs off and then disables
 * itself; it never logs, never retries forever, and never lets a failed POST
 * surface as a studio error.
 *
 * State is derived from the store and the compiler outputs only — the DOM is
 * never inspected. Preview-iframe failures arrive over the existing preview
 * message channel (see preview.ts, outbound `log` messages).
 */
import { telemetryProtocolVersion, type StudioDiagnostic, type StudioPreviewState, type StudioProposalState, type StudioState as TelemetryStudioState, type TelemetryEventInput, type TelemetryLevel, type TelemetrySource } from "../../../packages/studio-telemetry/src/index.js";
import { availableRoles } from "./preview-fixtures.js";
import type { CompileDiagnostic } from "./compiler-protocol.js";
import type { StudioState, StudioStore } from "./store.js";

/**
 * Literal copy of `telemetryRoutes.ingest`. Kept local so the static bundle
 * never carries the server-only read routes (asserted in the tests).
 */
export const telemetryIngestPath = "/api/studio/telemetry";

export const stateDebounceMs = 250;
export const flushIntervalMs = 1_000;
/** Consecutive transport failures before telemetry disables itself for good. */
export const maxFailures = 5;
export const initialBackoffMs = 2_000;
export const maxBackoffMs = 60_000;
/** Queue ceiling; the oldest events are dropped rather than growing without bound. */
export const maxQueuedEvents = 200;

/** A queued event plus the out-of-contract `sourceText` carrier for state posts. */
type QueuedEvent = TelemetryEventInput & { sourceText?: string };

export interface StudioTelemetryOptions {
  store: StudioStore;
  endpoint?: string;
  /** Injectable transport; resolves false when the post did not succeed. */
  send?: (endpoint: string, body: string) => Promise<boolean>;
  console_?: Pick<Console, "error" | "warn">;
  window_?: Pick<Window, "addEventListener" | "removeEventListener">;
  now?: () => number;
  flushIntervalMs?: number;
  stateDebounceMs?: number;
}

export interface StudioTelemetry {
  /** Queue an event by hand (used by the preview relay and the tests). */
  capture(event: QueuedEvent): void;
  flush(): Promise<void>;
  /** Number of events waiting to be posted. */
  pending(): number;
  dispose(): void;
}

function diagnostic(value: CompileDiagnostic): StudioDiagnostic {
  return {
    code: value.code,
    message: value.message,
    ...(value.line === undefined ? {} : { line: value.line }),
    ...(value.column === undefined ? {} : { column: value.column }),
    ...(value.targetId === undefined ? {} : { targetId: value.targetId }),
  };
}

function proposalState(state: StudioState): StudioProposalState | undefined {
  const { proposal } = state;
  if (!proposal) return undefined;
  return {
    title: proposal.title,
    origin: proposal.origin,
    validation: proposal.validation,
    operationCount: proposal.operations.length,
    assumptions: [...proposal.assumptions],
    diagnostics: proposal.diagnostics.map(diagnostic),
  };
}

function previewState(state: StudioState): StudioPreviewState | undefined {
  const template = state.previewTemplate;
  if (!template) return undefined;
  return {
    templateId: template.id,
    templateSource: template.source,
    approximated: template.approximated,
    ...(template.note === undefined ? {} : { note: template.note }),
  };
}

export function declarationCounts(state: StudioState): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const declaration of state.model.declarations) counts[declaration.kind] = (counts[declaration.kind] ?? 0) + 1;
  return counts;
}

/** Project the studio store's state onto the frozen telemetry `StudioState`. */
export function toTelemetryState(state: StudioState): TelemetryStudioState {
  const proposal = proposalState(state);
  const preview = previewState(state);
  return {
    protocolVersion: telemetryProtocolVersion,
    fileName: state.fileName,
    sourceVersion: state.sourceVersion,
    sourceLength: new TextEncoder().encode(state.source).length,
    ...(state.target ? { target: state.target } : {}),
    availableTargets: state.model.targets.map((target) => target.name),
    role: state.role,
    availableRoles: availableRoles(state.compiled?.application),
    theme: state.theme,
    viewport: state.viewport,
    selection: {
      ...(state.selection.stableId === undefined ? {} : { stableId: state.selection.stableId }),
      origin: state.selection.origin,
    },
    diagnostics: state.diagnostics.map(diagnostic),
    ...(proposal === undefined ? {} : { proposal }),
    ...(preview === undefined ? {} : { preview }),
    declarationCounts: declarationCounts(state),
  };
}

function formatArgument(value: unknown): string {
  if (typeof value === "string") return value;
  if (value instanceof Error) return value.message;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function defaultSend(endpoint: string, body: string): Promise<boolean> {
  try {
    return fetch(endpoint, { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } })
      .then((response) => response.ok)
      .catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

/** Parse a preview-iframe `log` message into a telemetry event. */
export function previewLogEvent(message: unknown): QueuedEvent | undefined {
  if (!message || typeof message !== "object") return undefined;
  const record = message as Record<string, unknown>;
  if (record.source !== "slopmissle-preview" || record.kind !== "log") return undefined;
  if (typeof record.message !== "string") return undefined;
  const level = record.level;
  return {
    kind: "log",
    source: "preview",
    level: level === "warn" || level === "debug" || level === "info" ? level : "error",
    message: record.message,
    ...(typeof record.stack === "string" ? { stack: record.stack } : {}),
  };
}

export function installStudioTelemetry(options: StudioTelemetryOptions): StudioTelemetry {
  const { store } = options;
  const endpoint = options.endpoint ?? telemetryIngestPath;
  const send = options.send ?? defaultSend;
  const console_ = options.console_ ?? console;
  const window_ = options.window_ ?? window;
  const now = options.now ?? (() => Date.now());
  const flushEvery = options.flushIntervalMs ?? flushIntervalMs;
  const debounceEvery = options.stateDebounceMs ?? stateDebounceMs;

  const queue: QueuedEvent[] = [];
  let disposed = false;
  let disabled = false;
  let failures = 0;
  let mutedUntil = 0;
  let inFlight = false;
  let stateTimer: ReturnType<typeof setTimeout> | undefined;
  let flushTimer: ReturnType<typeof setInterval> | undefined;
  let reporting = false;

  function capture(event: QueuedEvent): void {
    if (disposed || disabled) return;
    queue.push(event);
    while (queue.length > maxQueuedEvents) queue.shift();
    if (event.level === "error") void flush();
  }

  async function flush(): Promise<void> {
    if (disposed || disabled || inFlight || queue.length === 0) return;
    if (now() < mutedUntil) return;
    const batch = queue.splice(0, queue.length);
    inFlight = true;
    let ok = false;
    try {
      ok = await send(endpoint, JSON.stringify(batch));
    } catch {
      ok = false;
    }
    inFlight = false;
    if (ok) { failures = 0; mutedUntil = 0; return; }
    // The batch is dropped: retrying a rejected payload forever would only
    // grow the queue and hammer a server that is not listening.
    failures += 1;
    if (failures >= maxFailures) { disabled = true; queue.length = 0; return; }
    mutedUntil = now() + Math.min(maxBackoffMs, initialBackoffMs * 2 ** (failures - 1));
  }

  function postState(): void {
    if (disposed || disabled) return;
    try {
      const state = store.getState();
      capture({ kind: "state", source: "studio", level: "info", state: toTelemetryState(state), sourceText: state.source });
    } catch { /* A malformed store snapshot must never break the studio. */ }
  }

  function scheduleState(): void {
    if (disposed || disabled || stateTimer !== undefined) return;
    // One pending state post at a time: further store changes coalesce into it.
    stateTimer = setTimeout(() => { stateTimer = undefined; postState(); }, debounceEvery);
  }

  const unsubscribe = store.subscribe((state, previous) => {
    try {
      scheduleState();
      if (state.diagnostics !== previous.diagnostics) {
        capture({
          kind: "diagnostics",
          source: "studio",
          level: state.diagnostics.length ? "warn" : "info",
          sourceVersion: state.sourceVersion,
          diagnostics: state.diagnostics.map(diagnostic),
        });
      }
    } catch { /* Never let telemetry break a store dispatch. */ }
  });

  function log(level: TelemetryLevel, source: TelemetrySource, message: string, stack?: string): void {
    capture({ kind: "log", source, level, message, ...(stack === undefined ? {} : { stack }) });
  }

  // The originals are kept unbound so `dispose` restores the exact function the
  // host had installed (a spy, a logger wrapper, or the platform console).
  const originalError = console_.error;
  const originalWarn = console_.warn;
  function wrap(level: "error" | "warn", original: (...args: unknown[]) => void) {
    return (...args: unknown[]): void => {
      original.apply(console_, args);
      if (reporting) return;
      reporting = true;
      try {
        const error = args.find((argument): argument is Error => argument instanceof Error);
        log(level, "studio", args.map(formatArgument).join(" "), error?.stack);
      } catch { /* Capturing a console call must never throw back at the caller. */ } finally {
        reporting = false;
      }
    };
  }
  const wrappedError = wrap("error", originalError as (...args: unknown[]) => void);
  const wrappedWarn = wrap("warn", originalWarn as (...args: unknown[]) => void);
  const target = console_ as { error: unknown; warn: unknown };
  target.error = wrappedError;
  target.warn = wrappedWarn;

  const onError = (event: Event): void => {
    const detail = event as ErrorEvent;
    log("error", "studio", detail.message || "Uncaught error", detail.error instanceof Error ? detail.error.stack : undefined);
  };
  const onRejection = (event: Event): void => {
    const reason = (event as PromiseRejectionEvent).reason as unknown;
    log("error", "studio", `Unhandled rejection: ${formatArgument(reason)}`, reason instanceof Error ? reason.stack : undefined);
  };
  const onMessage = (event: Event): void => {
    const previewLog = previewLogEvent((event as MessageEvent).data);
    if (previewLog) capture(previewLog);
  };
  const onPageHide = (): void => {
    if (disposed || disabled || queue.length === 0) return;
    const batch = queue.splice(0, queue.length);
    try {
      const body = JSON.stringify(batch);
      const beacon = typeof navigator !== "undefined" ? navigator.sendBeacon?.bind(navigator) : undefined;
      if (beacon) beacon(endpoint, new Blob([body], { type: "application/json" }));
      else void send(endpoint, body);
    } catch { /* Unload is the last chance; a failure here is not reportable. */ }
  };

  window_.addEventListener("error", onError);
  window_.addEventListener("unhandledrejection", onRejection);
  window_.addEventListener("message", onMessage);
  window_.addEventListener("pagehide", onPageHide);
  flushTimer = setInterval(() => { void flush(); }, flushEvery);
  scheduleState();

  return {
    capture,
    flush,
    pending: () => queue.length,
    dispose() {
      if (disposed) return;
      disposed = true;
      if (stateTimer !== undefined) clearTimeout(stateTimer);
      if (flushTimer !== undefined) clearInterval(flushTimer);
      unsubscribe();
      window_.removeEventListener("error", onError);
      window_.removeEventListener("unhandledrejection", onRejection);
      window_.removeEventListener("message", onMessage);
      window_.removeEventListener("pagehide", onPageHide);
      if (target.error === wrappedError) target.error = originalError;
      if (target.warn === wrappedWarn) target.warn = originalWarn;
      queue.length = 0;
    },
  };
}
