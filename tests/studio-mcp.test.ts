import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type {
  StudioLogPage,
  StudioState,
  StudioSummary,
  TelemetryEvent,
} from "../packages/studio-telemetry/src/index.js";
import { StudioClient } from "../apps/studio-mcp/src/client.js";
import { isLoopbackHost, resolveConfig, type StudioEnv } from "../apps/studio-mcp/src/config.js";
import { callStudioTool, studioToolNames, studioTools } from "../apps/studio-mcp/src/tools.js";

/* -------------------------------------------------------------------------- */
/* stub studio dev server                                                     */
/* -------------------------------------------------------------------------- */

const sourceText = [
  "application Demo",
  "  entity Order",
  "    field total: Money",
  "  screen Orders",
  "    list Order",
].join("\n");

const state: StudioState = {
  protocolVersion: 1,
  fileName: "app.slop",
  sourceVersion: 7,
  sourceLength: sourceText.length,
  target: "Expo",
  availableTargets: ["Local", "Expo", "Production"],
  role: "Manager",
  availableRoles: ["Manager", "Guest"],
  theme: "dark",
  viewport: "phone",
  selection: { stableId: "screen:Orders", origin: "graph" },
  diagnostics: [
    { code: "SLOP1001", message: "Unknown field `totl`", line: 3, column: 11 },
    { code: "SLOP2002", message: "Target lacks a blob store", targetId: "Expo" },
  ],
  proposal: {
    title: "Rename totl to total",
    origin: "ai",
    validation: "failed",
    operationCount: 2,
    assumptions: ["The field is only referenced from the Orders screen"],
    diagnostics: [{ code: "SLOP3003", message: "Rename collides with an existing field" }],
  },
  preview: {
    templateId: "expo-shadcn",
    templateSource: "@slopmissle/template-expo",
    approximated: true,
    note: "Rendered with react-native-web; native layout may differ",
  },
  declarationCounts: { entity: 4, screen: 3, role: 2, service: 0 },
};

const events: TelemetryEvent[] = [
  { seq: 1, at: 1_700_000_000_000, source: "server", level: "info", kind: "request", method: "GET", path: "/", status: 200, durationMs: 4 },
  { seq: 2, at: 1_700_000_001_000, source: "worker", level: "debug", kind: "log", message: "compile start" },
  { seq: 3, at: 1_700_000_002_000, source: "preview", level: "error", kind: "log", message: "Cannot read properties of undefined", stack: "TypeError: boom\n  at Orders (preview.js:12:5)" },
  { seq: 4, at: 1_700_000_003_000, source: "studio", level: "warn", kind: "log", message: "proposal validation failed" },
  { seq: 5, at: 1_700_000_004_000, source: "preview", level: "error", kind: "log", message: "Cannot read properties of undefined", stack: "TypeError: boom\n  at Orders (preview.js:12:5)" },
  { seq: 6, at: 1_700_000_005_000, source: "worker", level: "error", kind: "log", message: "lowering failed for target Expo" },
];

const summary: StudioSummary = {
  protocolVersion: 1,
  connected: true,
  lastEventAt: 1_700_000_005_000,
  eventCount: events.length,
  errorCount: 3,
  warningCount: 1,
  state,
};

interface StubOptions {
  /** When false, /state answers 404 as if no browser tab had reported. */
  stateAvailable: boolean;
  summaryOverride?: StudioSummary;
  truncated: boolean;
}

interface Stub {
  server: Server;
  baseUrl: string;
  requests: URL[];
  options: StubOptions;
}

function json(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, { "content-type": "application/json" });
  response.end(payload);
}

async function startStub(): Promise<Stub> {
  const requests: URL[] = [];
  const options: StubOptions = { stateAvailable: true, truncated: false };
  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const url = new URL(request.url ?? "/", "http://stub.invalid");
    requests.push(url);
    switch (url.pathname) {
      case "/api/studio/summary":
        json(response, 200, options.summaryOverride ?? summary);
        return;
      case "/api/studio/state":
        if (!options.stateAvailable) {
          json(response, 404, { error: "no state reported yet" });
          return;
        }
        json(response, 200, state);
        return;
      case "/api/studio/logs": {
        const level = url.searchParams.get("level");
        const source = url.searchParams.get("source");
        const since = url.searchParams.get("since");
        const limit = url.searchParams.get("limit");
        const rank: Record<string, number> = { debug: 10, info: 20, warn: 30, error: 40 };
        let selected = events;
        if (level) {
          const floor = rank[level] ?? 0;
          selected = selected.filter((event) => (rank[event.level] ?? 0) >= floor);
        }
        if (source) selected = selected.filter((e) => e.source === source);
        if (since) selected = selected.filter((e) => e.seq > Number(since));
        if (limit) selected = selected.slice(-Number(limit));
        const page: StudioLogPage = {
          protocolVersion: 1,
          events: selected,
          latestSeq: 6,
          truncated: options.truncated,
        };
        json(response, 200, page);
        return;
      }
      case "/api/studio/diagnostics":
        json(response, 200, { sourceVersion: 7, diagnostics: state.diagnostics });
        return;
      case "/api/studio/source":
        response.writeHead(200, { "content-type": "text/plain" });
        response.end(sourceText);
        return;
      default:
        json(response, 404, { error: "not found" });
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${address.port}`, requests, options };
}

let stub: Stub;
let client: StudioClient;

function clientFor(url: string, env: StudioEnv = {}): StudioClient {
  const resolved = resolveConfig({ SLOPMISSLE_STUDIO_URL: url, ...env });
  if (!resolved.ok) throw new Error(resolved.message);
  return new StudioClient(resolved.config);
}

beforeAll(async () => {
  stub = await startStub();
  client = clientFor(stub.baseUrl);
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    stub.server.close((error) => (error ? reject(error) : resolve())),
  );
});

/* -------------------------------------------------------------------------- */
/* tool surface                                                               */
/* -------------------------------------------------------------------------- */

describe("tool surface", () => {
  it("exposes exactly the six read-only studio tools", () => {
    expect(studioToolNames).toEqual([
      "studio_summary",
      "studio_state",
      "studio_logs",
      "studio_diagnostics",
      "studio_errors",
      "studio_source",
    ]);
  });

  it("gives every tool a substantive description and an object schema", () => {
    for (const tool of studioTools) {
      expect(tool.description.length).toBeGreaterThan(80);
      expect(tool.inputSchema["type"]).toBe("object");
    }
  });

  it("reports unknown tool names instead of throwing", async () => {
    const text = await callStudioTool("studio_nope", {}, client);
    expect(text).toContain("Unknown tool");
    expect(text).toContain("studio_summary");
  });
});

/* -------------------------------------------------------------------------- */
/* happy paths                                                                */
/* -------------------------------------------------------------------------- */

describe("studio_summary", () => {
  it("reports health, counts and orientation", async () => {
    const text = await callStudioTool("studio_summary", {}, client);
    expect(text).toContain(stub.baseUrl);
    expect(text).toContain("Browser tab: connected");
    expect(text).toContain("errors: 3");
    expect(text).toContain("warnings: 1");
    expect(text).toContain("app.slop");
    expect(text).toContain("Target: Expo");
    expect(text).toContain("studio_errors");
  });

  it("says plainly when no browser tab has connected", async () => {
    stub.options.summaryOverride = {
      protocolVersion: 1,
      connected: false,
      eventCount: 0,
      errorCount: 0,
      warningCount: 0,
    };
    try {
      const text = await callStudioTool("studio_summary", {}, client);
      expect(text).toContain("NOT connected");
      expect(text).toContain("Open the studio in a browser");
      expect(text).toContain("No editor state reported yet.");
    } finally {
      delete stub.options.summaryOverride;
    }
  });
});

describe("studio_state", () => {
  it("renders the full editor state including the approximated preview", async () => {
    const text = await callStudioTool("studio_state", {}, client);
    expect(text).toContain("File: app.slop (source v7");
    expect(text).toContain("available: Local, Expo, Production");
    expect(text).toContain("Role: Manager");
    expect(text).toContain("Theme: dark | viewport: phone");
    expect(text).toContain("Selection: screen:Orders (from graph)");
    expect(text).toContain("entity 4");
    expect(text).toContain("APPROXIMATED render");
    expect(text).toContain("Rendered with react-native-web");
    expect(text).toContain('Proposal: "Rename totl to total" from ai, validation failed');
    expect(text).toContain("assumption: The field is only referenced");
    expect(text).toContain("- SLOP1001 at line 3:11: Unknown field `totl`");
    expect(text).toContain("- SLOP2002 [target Expo]: Target lacks a blob store");
  });
});

describe("studio_logs", () => {
  it("formats events newest last with stacks and reports latestSeq", async () => {
    const text = await callStudioTool("studio_logs", {}, client);
    expect(text).toContain("latestSeq=6");
    expect(text).toContain("#1 ");
    expect(text).toContain("GET / -> 200 (4ms)");
    expect(text).toContain("at Orders (preview.js:12:5)");
    expect(text).toContain("since=6");
    expect(text.indexOf("#1 ")).toBeLessThan(text.indexOf("#6 "));
  });

  it("forwards since, level, source and limit as query params", async () => {
    const before = stub.requests.length;
    await callStudioTool(
      "studio_logs",
      { since: 2, level: "warn", source: "preview", limit: 3 },
      client,
    );
    const sent = stub.requests.slice(before).at(-1);
    expect(sent?.pathname).toBe("/api/studio/logs");
    expect(sent?.searchParams.get("since")).toBe("2");
    expect(sent?.searchParams.get("level")).toBe("warn");
    expect(sent?.searchParams.get("source")).toBe("preview");
    expect(sent?.searchParams.get("limit")).toBe("3");
  });

  it("omits query params that were not supplied", async () => {
    const before = stub.requests.length;
    await callStudioTool("studio_logs", {}, client);
    const sent = stub.requests.slice(before).at(-1);
    expect([...(sent?.searchParams.keys() ?? [])]).toEqual([]);
  });

  it("says plainly when older events were evicted", async () => {
    stub.options.truncated = true;
    try {
      const text = await callStudioTool("studio_logs", {}, client);
      expect(text).toContain("older events were evicted");
    } finally {
      stub.options.truncated = false;
    }
  });

  it("rejects a bad level without calling the server", async () => {
    const before = stub.requests.length;
    const text = await callStudioTool("studio_logs", { level: "loud" }, client);
    expect(text).toContain("`level` must be one of debug, info, warn, error");
    expect(stub.requests.length).toBe(before);
  });
});

describe("studio_diagnostics", () => {
  it("formats code, message and line/column", async () => {
    const text = await callStudioTool("studio_diagnostics", {}, client);
    expect(text).toContain("2 diagnostic(s) for source v7");
    expect(text).toContain("- SLOP1001 at line 3:11: Unknown field `totl`");
    expect(text).toContain("- SLOP2002 [target Expo]: Target lacks a blob store");
  });
});

describe("studio_errors", () => {
  it("filters to errors, dedupes by message and stack, and counts occurrences", async () => {
    const text = await callStudioTool("studio_errors", {}, client);
    expect(text).toContain("2 distinct error(s) from 3 event(s)");
    expect(text).toContain("[x2] preview #5");
    expect(text).toContain("[x1] worker #6");
    // Most recent first: the worker error (seq 6) precedes the preview pair (seq 5).
    expect(text.indexOf("[x1] worker #6")).toBeLessThan(text.indexOf("[x2] preview #5"));
    expect(text).toContain("at Orders (preview.js:12:5)");
    expect(text).not.toContain("proposal validation failed");
  });

  it("asks the server for error level only", async () => {
    const before = stub.requests.length;
    await callStudioTool("studio_errors", { limit: 50 }, client);
    const sent = stub.requests.slice(before).at(-1);
    expect(sent?.searchParams.get("level")).toBe("error");
    expect(sent?.searchParams.get("limit")).toBe("50");
  });

  it("says so when there are no errors", async () => {
    const text = await callStudioTool("studio_errors", { since: 6 }, client);
    expect(text).toContain("No errors in the studio buffer since seq 6");
  });
});

describe("studio_source", () => {
  it("returns the whole file with line numbers and a total", async () => {
    const text = await callStudioTool("studio_source", {}, client);
    expect(text).toContain("5 line(s), whole file:");
    expect(text).toContain("1  application Demo");
    expect(text).toContain("5      list Order");
  });

  it("slices by startLine and endLine, inclusive, and reports the total", async () => {
    const text = await callStudioTool("studio_source", { startLine: 2, endLine: 3 }, client);
    expect(text).toContain("lines 2-3 of 5 line(s):");
    expect(text).toContain("2    entity Order");
    expect(text).toContain("3      field total: Money");
    expect(text).not.toContain("application Demo");
    expect(text).not.toContain("list Order");
  });

  it("clamps an endLine past the end of the file", async () => {
    const text = await callStudioTool("studio_source", { startLine: 4, endLine: 900 }, client);
    expect(text).toContain("lines 4-5 of 5 line(s):");
  });

  it("explains a startLine past the end rather than returning nothing", async () => {
    const text = await callStudioTool("studio_source", { startLine: 99 }, client);
    expect(text).toContain("has 5 line(s); startLine 99 is past the end");
  });
});

/* -------------------------------------------------------------------------- */
/* degraded paths                                                             */
/* -------------------------------------------------------------------------- */

describe("when the dev server is down", () => {
  // Port 1 on loopback: nothing listens there, so connect fails immediately.
  const down = () => clientFor("http://127.0.0.1:1");

  it("explains every tool clearly instead of throwing", async () => {
    for (const name of studioToolNames) {
      const text = await callStudioTool(name, {}, down());
      expect(text).toContain("Cannot reach the Slopmissle Studio dev server");
      expect(text).toContain("pnpm grammar-graph:dev");
      expect(text).not.toContain("    at ");
    }
  });
});

describe("when no browser tab has reported state", () => {
  it("tells the caller to open the studio in a browser", async () => {
    stub.options.stateAvailable = false;
    try {
      const text = await callStudioTool("studio_state", {}, client);
      expect(text).toContain("is up, but it has no editor state to report yet");
      expect(text).toContain("Open the studio in a browser tab");
      expect(text).not.toContain("404");
    } finally {
      stub.options.stateAvailable = true;
    }
  });
});

/* -------------------------------------------------------------------------- */
/* configuration guard                                                        */
/* -------------------------------------------------------------------------- */

describe("configuration", () => {
  it("defaults to the studio dev server on loopback", () => {
    const resolved = resolveConfig({});
    expect(resolved.ok && resolved.config.baseUrl).toBe("http://127.0.0.1:4174");
  });

  it("refuses a non-loopback host without the explicit override", () => {
    const resolved = resolveConfig({ SLOPMISSLE_STUDIO_URL: "http://studio.example.com:4174" });
    expect(resolved.ok).toBe(false);
    if (!resolved.ok) {
      expect(resolved.message).toContain("non-loopback");
      expect(resolved.message).toContain("SLOPMISSLE_STUDIO_ALLOW_REMOTE=1");
    }
  });

  it("allows a non-loopback host when the override is set", () => {
    const resolved = resolveConfig({
      SLOPMISSLE_STUDIO_URL: "http://studio.example.com:4174",
      SLOPMISSLE_STUDIO_ALLOW_REMOTE: "1",
    });
    expect(resolved.ok && resolved.config.baseUrl).toBe("http://studio.example.com:4174");
  });

  it("rejects a malformed URL", () => {
    const resolved = resolveConfig({ SLOPMISSLE_STUDIO_URL: "not a url" });
    expect(resolved.ok).toBe(false);
  });

  it("recognises the loopback spellings", () => {
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("127.1.2.3")).toBe(true);
    expect(isLoopbackHost("::1")).toBe(true);
    expect(isLoopbackHost("example.com")).toBe(false);
    expect(isLoopbackHost("10.0.0.5")).toBe(false);
  });

  it("strips a trailing slash from the configured base URL", () => {
    const resolved = resolveConfig({ SLOPMISSLE_STUDIO_URL: "http://127.0.0.1:4174/" });
    expect(resolved.ok && resolved.config.baseUrl).toBe("http://127.0.0.1:4174");
  });
});
