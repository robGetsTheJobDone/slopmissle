/**
 * The read-only tool surface exposed over MCP.
 *
 * Every handler returns human-readable text: the consumer is a model deciding
 * what to look at next, so the output is oriented around "what is broken and
 * where", not around raw JSON. Failures are explained, never thrown.
 */

import {
  levelRank,
  type StudioDiagnostic,
  type StudioLogQuery,
  type StudioState,
  type TelemetryEvent,
  type TelemetryLevel,
  type TelemetrySource,
} from "@slopmissle/studio-telemetry";
import type { StudioClient, StudioFailure, StudioResult } from "./client.js";

const levels: TelemetryLevel[] = ["debug", "info", "warn", "error"];
const sources: TelemetrySource[] = ["studio", "preview", "worker", "server"];

export interface StudioToolDefinition {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  handler: (args: Record<string, unknown>, client: StudioClient) => Promise<string>;
}

/* -------------------------------------------------------------------------- */
/* failure explanations                                                       */
/* -------------------------------------------------------------------------- */

function unreachableMessage(client: StudioClient, failure: StudioFailure): string {
  const lead =
    failure.kind === "timeout"
      ? `The Slopmissle Studio dev server at ${client.baseUrl} did not respond within ${client.timeoutMs}ms.`
      : `Cannot reach the Slopmissle Studio dev server at ${client.baseUrl}.`;
  return [
    lead,
    "",
    "Start it with `pnpm grammar-graph:dev` (it listens on 127.0.0.1:4174), or point",
    "SLOPMISSLE_STUDIO_URL at the address it is actually using, then try again.",
    `(${failure.kind}: ${failure.detail || "no detail"})`,
  ].join("\n");
}

function noTabMessage(client: StudioClient, what: string): string {
  return [
    `The studio dev server at ${client.baseUrl} is up, but it has no ${what} to report yet.`,
    "",
    "Open the studio in a browser tab (http://127.0.0.1:4174) and let it load - the",
    "page posts its state and logs to the dev server. Then call this tool again.",
  ].join("\n");
}

function missingRouteMessage(client: StudioClient, route: string): string {
  return [
    `The server at ${client.baseUrl} answered 404 for ${route}.`,
    "",
    "That usually means the process listening there is not a telemetry-enabled",
    "Slopmissle Studio dev server. Restart the studio dev server, or check",
    "SLOPMISSLE_STUDIO_URL.",
  ].join("\n");
}

/** Turn any client failure into a short, actionable sentence for the model. */
export function explainFailure(
  client: StudioClient,
  failure: StudioFailure,
  options: { route: string; missingMeans?: string },
): string {
  switch (failure.kind) {
    case "unreachable":
    case "timeout":
      return unreachableMessage(client, failure);
    case "not-found":
      return options.missingMeans === undefined
        ? missingRouteMessage(client, options.route)
        : noTabMessage(client, options.missingMeans);
    case "malformed":
      return [
        `The studio dev server at ${client.baseUrl} returned a response that is not valid`,
        `for ${options.route} (${failure.detail}). It may be an older build; restart it.`,
      ].join("\n");
    case "http":
    default:
      return [
        `The studio dev server at ${client.baseUrl} returned HTTP ${failure.status ?? "?"} for ${options.route}.`,
        failure.detail ? `Body: ${failure.detail}` : "",
      ]
        .filter(Boolean)
        .join("\n");
  }
}

/* -------------------------------------------------------------------------- */
/* formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

function clock(at: number): string {
  if (!Number.isFinite(at)) return "--:--:--";
  return `${new Date(at).toISOString().slice(11, 19)}Z`;
}

function ago(at: number | undefined, now: number): string {
  if (at === undefined || !Number.isFinite(at)) return "never";
  const seconds = Math.max(0, Math.round((now - at) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  return `${Math.round(seconds / 3600)}h ago`;
}

export function formatDiagnostic(diagnostic: StudioDiagnostic): string {
  const where =
    diagnostic.line === undefined
      ? ""
      : ` at line ${diagnostic.line}${diagnostic.column === undefined ? "" : `:${diagnostic.column}`}`;
  const target = diagnostic.targetId === undefined ? "" : ` [target ${diagnostic.targetId}]`;
  return `- ${diagnostic.code}${where}${target}: ${diagnostic.message}`;
}

function formatCounts(counts: Record<string, number>): string {
  const entries = Object.entries(counts).filter(([, value]) => value > 0);
  if (entries.length === 0) return "none";
  return entries
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([kind, value]) => `${kind} ${value}`)
    .join(", ");
}

function eventSummary(event: TelemetryEvent): string {
  switch (event.kind) {
    case "log":
      return event.message;
    case "state":
      return `state snapshot: ${event.state.fileName} (source v${event.state.sourceVersion}, ${event.state.diagnostics.length} diagnostics)`;
    case "diagnostics":
      return `diagnostics for source v${event.sourceVersion}: ${event.diagnostics.length} item(s)`;
    case "request":
      return `${event.method} ${event.path} -> ${event.status} (${event.durationMs}ms)`;
    default:
      return JSON.stringify(event);
  }
}

function formatEvent(event: TelemetryEvent): string {
  const head = `#${event.seq} ${clock(event.at)} ${event.level.padEnd(5)} ${String(event.source).padEnd(7)} ${eventSummary(event)}`;
  if (event.kind === "log" && event.stack) {
    const stack = event.stack
      .split("\n")
      .map((line) => `    ${line.trim()}`)
      .join("\n");
    return `${head}\n${stack}`;
  }
  if (event.kind === "log" && event.detail && Object.keys(event.detail).length > 0) {
    return `${head}\n    detail: ${JSON.stringify(event.detail)}`;
  }
  return head;
}

function formatStateBlock(state: StudioState): string[] {
  const lines: string[] = [];
  lines.push(
    `File: ${state.fileName} (source v${state.sourceVersion}, ${state.sourceLength} bytes)`,
  );
  lines.push(
    `Target: ${state.target ?? "(none selected)"}${
      state.availableTargets.length > 0 ? ` - available: ${state.availableTargets.join(", ")}` : ""
    }`,
  );
  lines.push(
    `Role: ${state.role ?? "(none)"}${
      state.availableRoles.length > 0 ? ` - available: ${state.availableRoles.join(", ")}` : ""
    }`,
  );
  lines.push(`Theme: ${state.theme} | viewport: ${state.viewport}`);
  lines.push(
    `Selection: ${state.selection.stableId ?? "(nothing selected)"}${
      state.selection.origin === undefined ? "" : ` (from ${state.selection.origin})`
    }`,
  );
  lines.push(`Declarations: ${formatCounts(state.declarationCounts)}`);
  if (state.preview) {
    const preview = state.preview;
    const bits = [
      `template ${preview.templateId ?? "(unknown)"}`,
      preview.templateSource === undefined ? "" : `source ${preview.templateSource}`,
      preview.approximated
        ? "APPROXIMATED render (not the real Expo/native output)"
        : "faithful render",
    ].filter(Boolean);
    lines.push(`Preview: ${bits.join(", ")}`);
    if (preview.note) lines.push(`  note: ${preview.note}`);
  } else {
    lines.push("Preview: (no preview reported)");
  }
  if (state.proposal) {
    const proposal = state.proposal;
    lines.push(
      `Proposal: "${proposal.title}" from ${proposal.origin}, validation ${proposal.validation}, ${proposal.operationCount} operation(s)`,
    );
    for (const assumption of proposal.assumptions) lines.push(`  assumption: ${assumption}`);
    for (const diagnostic of proposal.diagnostics) lines.push(`  ${formatDiagnostic(diagnostic)}`);
  } else {
    lines.push("Proposal: none pending");
  }
  lines.push(
    state.diagnostics.length === 0
      ? "Diagnostics: none"
      : `Diagnostics (${state.diagnostics.length}):`,
  );
  for (const diagnostic of state.diagnostics) lines.push(formatDiagnostic(diagnostic));
  return lines;
}

/* -------------------------------------------------------------------------- */
/* argument coercion                                                          */
/* -------------------------------------------------------------------------- */

function optionalInteger(value: unknown, name: string): number | undefined | string {
  if (value === undefined || value === null) return undefined;
  const parsed = typeof value === "string" ? Number(value) : value;
  if (typeof parsed !== "number" || !Number.isFinite(parsed)) {
    return `\`${name}\` must be a number, got ${JSON.stringify(value)}.`;
  }
  return Math.trunc(parsed);
}

function optionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  name: string,
): { ok: true; value: T | undefined } | { ok: false; message: string } {
  if (value === undefined || value === null) return { ok: true, value: undefined };
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) {
    return { ok: true, value: value as T };
  }
  return {
    ok: false,
    message: `\`${name}\` must be one of ${allowed.join(", ")}, got ${JSON.stringify(value)}.`,
  };
}

/* -------------------------------------------------------------------------- */
/* tools                                                                      */
/* -------------------------------------------------------------------------- */

const noArgs: Record<string, unknown> = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

async function summaryHandler(
  _args: Record<string, unknown>,
  client: StudioClient,
): Promise<string> {
  const result = await client.summary();
  if (!result.ok) {
    return explainFailure(client, result, { route: "/api/studio/summary" });
  }
  const summary = result.value;
  const now = Date.now();
  const lines: string[] = [];
  lines.push(
    `Slopmissle Studio - ${client.baseUrl} (telemetry protocol v${summary.protocolVersion})`,
  );
  lines.push(
    summary.connected
      ? `Browser tab: connected, last event ${ago(summary.lastEventAt, now)}`
      : "Browser tab: NOT connected - no tab has reported yet. Open the studio in a browser (http://127.0.0.1:4174).",
  );
  lines.push(
    `Events buffered: ${summary.eventCount} | errors: ${summary.errorCount} | warnings: ${summary.warningCount}`,
  );
  if (summary.state) {
    lines.push("");
    lines.push(...formatStateBlock(summary.state));
  } else {
    lines.push("No editor state reported yet.");
  }
  lines.push("");
  const hints: string[] = [];
  if (summary.errorCount > 0) hints.push("`studio_errors` for what is broken");
  if (summary.state && summary.state.diagnostics.length > 0) {
    hints.push("`studio_diagnostics` for compile problems");
  }
  hints.push("`studio_logs` for the recent event stream", "`studio_source` for the open .slop file");
  lines.push(`Next: ${hints.join(", ")}.`);
  return lines.join("\n");
}

async function stateHandler(_args: Record<string, unknown>, client: StudioClient): Promise<string> {
  const result = await client.state();
  if (!result.ok) {
    return explainFailure(client, result, {
      route: "/api/studio/state",
      missingMeans: "editor state",
    });
  }
  const state = result.value;
  return [
    `Slopmissle Studio state - ${client.baseUrl} (telemetry protocol v${state.protocolVersion})`,
    "",
    ...formatStateBlock(state),
  ].join("\n");
}

async function logsHandler(args: Record<string, unknown>, client: StudioClient): Promise<string> {
  const since = optionalInteger(args["since"], "since");
  if (typeof since === "string") return since;
  const limit = optionalInteger(args["limit"], "limit");
  if (typeof limit === "string") return limit;
  const level = optionalEnum(args["level"], levels, "level");
  if (!level.ok) return level.message;
  const source = optionalEnum(args["source"], sources, "source");
  if (!source.ok) return source.message;

  const query: StudioLogQuery = {};
  if (since !== undefined) query.since = since;
  if (limit !== undefined) query.limit = limit;
  if (level.value !== undefined) query.level = level.value;
  if (source.value !== undefined) query.source = source.value;

  const result = await client.logs(query);
  if (!result.ok) {
    return explainFailure(client, result, { route: "/api/studio/logs" });
  }
  const page = result.value;
  const filters = [
    since === undefined ? "" : `since seq ${since}`,
    level.value === undefined ? "" : `level >= ${level.value}`,
    source.value === undefined ? "" : `source ${source.value}`,
    limit === undefined ? "" : `limit ${limit}`,
  ].filter(Boolean);
  const lines: string[] = [
    `Studio logs - ${page.events.length} event(s)${
      filters.length > 0 ? ` (${filters.join(", ")})` : ""
    }, newest last. latestSeq=${page.latestSeq}`,
  ];
  if (page.truncated) {
    lines.push(
      "NOTE: older events were evicted from the ring buffer - this is not the full history.",
    );
  }
  lines.push("");
  if (page.events.length === 0) {
    lines.push(
      "No events matched. The studio may be idle, or nothing has been reported since that seq.",
    );
  } else {
    for (const event of page.events) lines.push(formatEvent(event));
  }
  lines.push("");
  lines.push(`Poll incrementally by calling studio_logs again with since=${page.latestSeq}.`);
  return lines.join("\n");
}

function readDiagnostics(
  result: StudioResult<{ diagnostics: StudioDiagnostic[]; sourceVersion?: number }>,
): { diagnostics: StudioDiagnostic[]; sourceVersion?: number } | undefined {
  if (!result.ok) return undefined;
  const payload = result.value as unknown;
  if (Array.isArray(payload)) return { diagnostics: payload as StudioDiagnostic[] };
  if (payload && typeof payload === "object") {
    const record = payload as { diagnostics?: unknown; sourceVersion?: unknown };
    if (Array.isArray(record.diagnostics)) {
      const out: { diagnostics: StudioDiagnostic[]; sourceVersion?: number } = {
        diagnostics: record.diagnostics as StudioDiagnostic[],
      };
      if (typeof record.sourceVersion === "number") out.sourceVersion = record.sourceVersion;
      return out;
    }
  }
  return undefined;
}

async function diagnosticsHandler(
  _args: Record<string, unknown>,
  client: StudioClient,
): Promise<string> {
  const result = await client.diagnostics();
  if (!result.ok) {
    return explainFailure(client, result, {
      route: "/api/studio/diagnostics",
      missingMeans: "diagnostics",
    });
  }
  const payload = readDiagnostics(result);
  if (payload === undefined) {
    return [
      `The studio dev server at ${client.baseUrl} returned an unexpected diagnostics payload.`,
      "Expected `{ diagnostics: [...] }`. Restart the studio dev server and retry.",
    ].join("\n");
  }
  const version =
    payload.sourceVersion === undefined ? "" : ` for source v${payload.sourceVersion}`;
  if (payload.diagnostics.length === 0) {
    return `No compile or lowering diagnostics${version}. The open source compiles clean.`;
  }
  return [
    `${payload.diagnostics.length} diagnostic(s)${version}:`,
    "",
    ...payload.diagnostics.map(formatDiagnostic),
  ].join("\n");
}

interface ErrorGroup {
  message: string;
  stack?: string;
  source: TelemetrySource;
  count: number;
  latestSeq: number;
  latestAt: number;
}

async function errorsHandler(args: Record<string, unknown>, client: StudioClient): Promise<string> {
  const limit = optionalInteger(args["limit"], "limit");
  if (typeof limit === "string") return limit;
  const since = optionalInteger(args["since"], "since");
  if (typeof since === "string") return since;

  const query: StudioLogQuery = { level: "error" };
  if (limit !== undefined) query.limit = limit;
  if (since !== undefined) query.since = since;

  const result = await client.logs(query);
  if (!result.ok) {
    return explainFailure(client, result, { route: "/api/studio/logs" });
  }
  const page = result.value;
  const errors = page.events.filter((event) => levelRank[event.level] >= levelRank.error);
  if (errors.length === 0) {
    return [
      `No errors in the studio buffer${since === undefined ? "" : ` since seq ${since}`}. latestSeq=${page.latestSeq}`,
      page.truncated
        ? "NOTE: older events were evicted from the ring buffer, so earlier errors may be gone."
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const groups = new Map<string, ErrorGroup>();
  for (const event of errors) {
    const message = event.kind === "log" ? event.message : eventSummary(event);
    const stack = event.kind === "log" ? event.stack : undefined;
    const key = `${message} ${stack ?? ""}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if (event.seq >= existing.latestSeq) {
        existing.latestSeq = event.seq;
        existing.latestAt = event.at;
        existing.source = event.source;
      }
      continue;
    }
    const group: ErrorGroup = {
      message,
      source: event.source,
      count: 1,
      latestSeq: event.seq,
      latestAt: event.at,
    };
    if (stack !== undefined) group.stack = stack;
    groups.set(key, group);
  }

  const ordered = [...groups.values()].sort((a, b) => b.latestSeq - a.latestSeq);
  const lines: string[] = [
    `${ordered.length} distinct error(s) from ${errors.length} event(s), most recent first. latestSeq=${page.latestSeq}`,
  ];
  if (page.truncated) {
    lines.push("NOTE: older events were evicted from the ring buffer - earlier errors may be gone.");
  }
  lines.push("");
  for (const group of ordered) {
    lines.push(
      `[x${group.count}] ${group.source} #${group.latestSeq} ${clock(group.latestAt)} ${group.message}`,
    );
    if (group.stack) {
      for (const line of group.stack.split("\n")) lines.push(`    ${line.trim()}`);
    }
  }
  return lines.join("\n");
}

async function sourceHandler(args: Record<string, unknown>, client: StudioClient): Promise<string> {
  const startLine = optionalInteger(args["startLine"], "startLine");
  if (typeof startLine === "string") return startLine;
  const endLine = optionalInteger(args["endLine"], "endLine");
  if (typeof endLine === "string") return endLine;

  const result = await client.source();
  if (!result.ok) {
    return explainFailure(client, result, {
      route: "/api/studio/source",
      missingMeans: "open source file",
    });
  }
  const lines = result.value.split("\n");
  const total = lines.length;
  const from = Math.max(1, startLine ?? 1);
  const to = Math.min(total, endLine ?? total);
  if (from > total) {
    return `The open .slop source has ${total} line(s); startLine ${from} is past the end.`;
  }
  if (to < from) {
    return `Empty range: startLine ${from} is after endLine ${to}. The file has ${total} line(s).`;
  }
  const slice = lines.slice(from - 1, to);
  const width = String(to).length;
  const numbered = slice.map(
    (line, index) => `${String(from + index).padStart(width, " ")}  ${line}`,
  );
  const header =
    from === 1 && to === total
      ? `Open .slop source - ${total} line(s), whole file:`
      : `Open .slop source - lines ${from}-${to} of ${total} line(s):`;
  return [header, "", ...numbered].join("\n");
}

export const studioTools: StudioToolDefinition[] = [
  {
    name: "studio_summary",
    title: "Studio summary",
    description:
      "START HERE. Cheap health and orientation check on the running Slopmissle Studio: whether the dev server is up, whether a browser tab has connected, how many buffered events/errors/warnings there are, and which file, target, role and preview template are open. Call this first before any other studio tool.",
    inputSchema: noArgs,
    handler: summaryHandler,
  },
  {
    name: "studio_state",
    title: "Studio state",
    description:
      "Full current editor state of the studio: open file and source version, selected target plus the available ones, role, theme, viewport, current selection, live diagnostics, any pending proposal (visual or AI, with its validation status and assumptions), preview template info including whether the preview is only an approximated Expo render, and declaration counts by kind. Use when you need the complete picture rather than the summary.",
    inputSchema: noArgs,
    handler: stateHandler,
  },
  {
    name: "studio_logs",
    title: "Studio logs",
    description:
      "Recent telemetry events from the studio shell, the preview iframe, the compiler worker and the dev server: console output, thrown errors, state snapshots, diagnostics pushes and HTTP requests. Newest last, one line per event with level and source; error stacks are included. Filter with level, source and limit, and poll incrementally by passing the latestSeq from the previous call as since. Use to follow what the studio is doing over time.",
    inputSchema: {
      type: "object",
      properties: {
        since: {
          type: "integer",
          description:
            "Only return events with a seq greater than this. Pass the latestSeq from a previous studio_logs call to poll incrementally.",
        },
        level: {
          type: "string",
          enum: levels,
          description: "Minimum level, ordered debug < info < warn < error.",
        },
        source: {
          type: "string",
          enum: sources,
          description:
            "Only events from this origin: studio (the editor shell), preview (the sandboxed iframe), worker (the compiler), server (the dev server).",
        },
        limit: {
          type: "integer",
          minimum: 1,
          description: "Maximum events to return, newest last. The dev server caps this.",
        },
      },
      additionalProperties: false,
    },
    handler: logsHandler,
  },
  {
    name: "studio_diagnostics",
    title: "Studio diagnostics",
    description:
      "The current compile and lowering diagnostics for the source the studio has open, formatted with code, message and line/column where known. Use to answer whether the open .slop file compiles, and if not, why.",
    inputSchema: noArgs,
    handler: diagnosticsHandler,
  },
  {
    name: "studio_errors",
    title: "Studio errors",
    description:
      "What is broken right now: only the error-level events, most recent first, deduplicated by message and stack with an occurrence count per distinct error. This is the fastest way to see live failures in the studio or its preview. Use studio_logs instead when you need surrounding context or lower-severity events.",
    inputSchema: {
      type: "object",
      properties: {
        since: {
          type: "integer",
          description: "Only consider events with a seq greater than this.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          description: "Maximum error events to pull before grouping. The dev server caps this.",
        },
      },
      additionalProperties: false,
    },
    handler: errorsHandler,
  },
  {
    name: "studio_source",
    title: "Studio source",
    description:
      "The .slop source the studio currently has open, with line numbers and the total line count. Pass startLine/endLine (1-based, inclusive) to read just a slice, so a large file need not come back whole. Use after studio_diagnostics or studio_errors to look at the code a problem points at.",
    inputSchema: {
      type: "object",
      properties: {
        startLine: {
          type: "integer",
          minimum: 1,
          description: "First line to return, 1-based and inclusive. Defaults to 1.",
        },
        endLine: {
          type: "integer",
          minimum: 1,
          description: "Last line to return, 1-based and inclusive. Defaults to the last line.",
        },
      },
      additionalProperties: false,
    },
    handler: sourceHandler,
  },
];

export const studioToolNames: string[] = studioTools.map((tool) => tool.name);

/** Dispatch a tool call by name. Unknown names produce a message, not a throw. */
export async function callStudioTool(
  name: string,
  args: Record<string, unknown> | undefined,
  client: StudioClient,
): Promise<string> {
  const tool = studioTools.find((candidate) => candidate.name === name);
  if (!tool) {
    return `Unknown tool ${JSON.stringify(name)}. Available: ${studioToolNames.join(", ")}.`;
  }
  try {
    return await tool.handler(args ?? {}, client);
  } catch (error) {
    return [
      `The ${name} tool failed unexpectedly while talking to ${client.baseUrl}.`,
      error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      "This is a bug in the studio MCP server, not something to fix from the studio.",
    ].join("\n");
  }
}
