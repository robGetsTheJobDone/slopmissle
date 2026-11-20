import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createApplicationMcpManifest } from "@slopmissle/app-generator";
import { createHttpJsonMcpRequestHandler, inputProblem, type HttpJsonMcpToolRunner } from "@slopmissle/http-json";

const app = (options: { server?: string; query?: string; action?: string; extra?: string } = {}) => `app Notes
entity Note { body: string required  stars: integer required }
persistence Store { stores Note consistency transactional }
outbox Events { using Store retries 2 backoff fixed }
capability AiWrites
role Assistant { grants AiWrites }
${options.server ?? ""}
query Notes(search: string, limit: integer = 10, minimum: optional<integer>): many<object { id: string }> {
  ${options.query ?? `mcp { description "Find notes by text." }`}
  from Note as note
  where note.body contains search
  limit limit
  select { id: note.id }
}
event NoteAdded { id: string required }
subscription NoteFeed { on NoteAdded }
serverState NoteList { query Notes refreshOn NoteFeed }
mutation AddNote(body: string, stars: integer): string {
  transaction {
    let note = create Note { body: body stars: stars }
    emit NoteAdded { id: note.id }
    return note.id
  }
}
action WriteNote {
  invokes AddNote
  ${options.action ?? `mcp { description "Save a new note." requires AiWrites }`}
}
${options.extra ?? ""}
`;

describe("mcp in the language", () => {
  it("turns tagged queries and actions into tools with input schemas", () => {
    const manifest = createApplicationMcpManifest(compile(app({
      server: `mcpServer NoteTools { title "Notes" instructions "Search before you write." }`,
    })))!;
    expect(manifest).toMatchObject({ name: "NoteTools", title: "Notes", instructions: "Search before you write." });
    expect(manifest.tools).toEqual([
      {
        name: "notes",
        description: "Find notes by text.",
        kind: "query",
        target: "Notes",
        readOnly: true,
        destructive: false,
        idempotent: true,
        capabilities: [],
        inputSchema: {
          type: "object",
          properties: {
            search: { type: "string" },
            limit: { type: "integer", default: 10 },
            minimum: { anyOf: [{ type: "integer" }, { type: "null" }] },
          },
          required: ["search"],
          additionalProperties: false,
        },
      },
      {
        name: "write_note",
        description: "Save a new note.",
        kind: "action",
        target: "WriteNote",
        readOnly: false,
        // A tool that writes is assumed able to do harm until told otherwise.
        destructive: true,
        idempotent: false,
        capabilities: ["AiWrites"],
        inputSchema: {
          type: "object",
          properties: { body: { type: "string" }, stars: { type: "integer" } },
          required: ["body", "stars"],
          additionalProperties: false,
        },
      },
    ]);
  });

  it("offers nothing unless a declaration opts in", () => {
    const untagged = compile(app({ query: "", action: "" }));
    expect(createApplicationMcpManifest(untagged)).toBeNull();
    const onlyQuery = createApplicationMcpManifest(compile(app({ action: "" })))!;
    expect(onlyQuery.tools.map((tool) => tool.name)).toEqual(["notes"]);
    // Without an mcpServer the application itself names the server.
    expect(onlyQuery).toMatchObject({ name: "Notes", title: "Notes" });
  });

  it("carries names, titles and hints from the tag", () => {
    const manifest = createApplicationMcpManifest(compile(app({
      action: `mcp { tool "save-note" title "Save" description "Save a note." destructive false idempotent true }`,
    })))!;
    expect(manifest.tools.find((tool) => tool.kind === "action")).toMatchObject({
      name: "save-note", title: "Save", destructive: false, idempotent: true, readOnly: false,
    });
  });

  it("rejects tags an AI client could not use", () => {
    expect(() => compile(app({ query: `mcp { title "Find" }` }))).toThrow("MCP_DESCRIPTION_REQUIRED");
    expect(() => compile(app({ query: `mcp { tool "has spaces" description "x" }` }))).toThrow("INVALID_MCP_TOOL_NAME");
    expect(() => compile(app({ action: `mcp { tool "notes" description "x" }` }))).toThrow("DUPLICATE_MCP_TOOL");
    expect(() => compile(app({ query: `mcp { description "x" readOnly false }` }))).toThrow("INVALID_MCP_HINT");
    expect(() => compile(app({ action: `mcp { description "x" readOnly true destructive true }` }))).toThrow("INVALID_MCP_HINT");
    expect(() => compile(app({
      server: `mcpServer One { title "One" }`,
      extra: `mcpServer Two { title "Two" }`,
    }))).toThrow("DUPLICATE_MCP_SERVER");
  });

  it("still lets fields and parameters use the new words", () => {
    expect(() => compile(`app Words
entity Item { description: string required  tool: string required  mcp: boolean required }
persistence Store { stores Item consistency transactional }
query Items(description: string): many<object { id: string }> {
  from Item as item
  where item.description == description
  select { id: item.id }
}
`)).not.toThrow();
  });
});

describe("mcp endpoint", () => {
  const manifest = createApplicationMcpManifest(compile(app()))!;
  const handler = createHttpJsonMcpRequestHandler({ server: manifest, allowedOrigins: ["https://trusted.example"] });
  const calls: Array<{ tool: string; input: unknown }> = [];
  const runTool: HttpJsonMcpToolRunner = async (tool, input) => {
    calls.push({ tool: tool.name, input });
    if (input.body === "boom") throw new Error("Notes are full");
    if (input.body === "who") throw Object.assign(new Error("Authentication is required"), { status: 401 });
    return tool.kind === "query" ? [{ id: "note-1" }] : "note-2";
  };
  const post = async (body: unknown, headers: Record<string, string> = {}) => {
    const response = await handler(new Request("http://app.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }), runTool);
    const text = await response.text();
    return { status: response.status, headers: response.headers, body: text === "" ? undefined : JSON.parse(text) };
  };
  const call = (id: number, name: string, args: unknown) =>
    post({ jsonrpc: "2.0", id, method: "tools/call", params: { name, arguments: args } });

  it("negotiates the protocol version and describes the server", async () => {
    const known = await post({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } });
    expect(known.body.result).toMatchObject({
      protocolVersion: "2025-03-26",
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "Notes", title: "Notes" },
    });
    const unknown = await post({ jsonrpc: "2.0", id: 2, method: "initialize", params: { protocolVersion: "1999-01-01" } });
    expect(unknown.body.result.protocolVersion).toBe("2025-06-18");
  });

  it("lists tools with schemas and behaviour hints", async () => {
    const { body } = await post({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(body.result.tools.map((tool: { name: string }) => tool.name)).toEqual(["notes", "write_note"]);
    expect(body.result.tools[0]).toMatchObject({
      description: "Find notes by text.",
      inputSchema: { type: "object", required: ["search"] },
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    });
  });

  it("runs a tool and returns text and structured content", async () => {
    const query = await call(1, "notes", { search: "milk" });
    expect(query.body.result).toEqual({
      content: [{ type: "text", text: JSON.stringify({ result: [{ id: "note-1" }] }) }],
      structuredContent: { result: [{ id: "note-1" }] },
      isError: false,
    });
    expect(calls.at(-1)).toEqual({ tool: "notes", input: { search: "milk" } });
  });

  it("refuses bad arguments before the tool runs", async () => {
    const before = calls.length;
    expect((await call(1, "notes", {})).body.error).toMatchObject({ code: -32602, message: 'notes: Missing required argument "search"' });
    expect((await call(2, "notes", { search: 4 })).body.error.message).toBe('notes: Argument "search" has the wrong type');
    expect((await call(3, "notes", { search: "a", extra: true })).body.error.message).toBe('notes: Unknown argument "extra"');
    expect((await call(4, "missing", {})).body.error).toMatchObject({ code: -32602, message: "Unknown tool: missing" });
    expect(calls).toHaveLength(before);
  });

  it("reports a failing tool as a tool error, and missing sign-in as 401", async () => {
    const failed = await call(1, "write_note", { body: "boom", stars: 1 });
    expect(failed.status).toBe(200);
    expect(failed.body.result).toEqual({ content: [{ type: "text", text: "Notes are full" }], isError: true });
    const unauthenticated = await call(2, "write_note", { body: "who", stars: 1 });
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("www-authenticate")).toBe("Bearer");
  });

  it("follows JSON-RPC for notifications, batches, unknown methods and bad JSON", async () => {
    expect(await post({ jsonrpc: "2.0", method: "notifications/initialized" })).toMatchObject({ status: 202, body: undefined });
    expect((await post({ jsonrpc: "2.0", id: 1, method: "ping" })).body).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
    expect((await post({ jsonrpc: "2.0", id: 2, method: "resources/list" })).body.error.code).toBe(-32601);
    expect((await post("{not json")).body.error.code).toBe(-32700);
    const batch = await post([
      { jsonrpc: "2.0", id: 1, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ]);
    expect(batch.body.map((entry: { id: number }) => entry.id)).toEqual([1, 2]);
  });

  it("only answers POST, and only to its own or an allowed browser origin", async () => {
    const get = await handler(new Request("http://app.test/mcp"), runTool);
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    expect((await post(ping, { origin: "https://evil.example" })).status).toBe(403);
    expect((await post(ping, { origin: "http://app.test" })).status).toBe(200);
    expect((await post(ping, { origin: "https://trusted.example" })).status).toBe(200);
  });

  it("checks nested argument shapes", () => {
    const schema = {
      type: "object",
      properties: { tags: { type: "array", items: { type: "string" } }, when: { anyOf: [{ type: "string" }, { type: "null" }] } },
      required: ["tags"],
      additionalProperties: false,
    };
    expect(inputProblem(schema, { tags: ["a"], when: null })).toBeUndefined();
    expect(inputProblem(schema, { tags: ["a", 2] })).toBe('Argument "tags" has the wrong type');
    expect(inputProblem(schema, { tags: [], when: 3 })).toBe('Argument "when" has the wrong type');
  });
});
