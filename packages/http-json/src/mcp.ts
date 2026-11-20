/**
 * Model Context Protocol endpoint for a generated application.
 *
 * Speaks the Streamable HTTP transport in its simplest form: every JSON-RPC
 * request is answered in the same HTTP response, as JSON. There are no
 * sessions and no server-initiated stream, which is all a tool server needs
 * and keeps the endpoint safe to run behind any load balancer.
 *
 * The handler knows the protocol and nothing about the application. Running a
 * tool is handed back to the host, which applies the same authentication and
 * authorization as its HTTP API.
 */

export interface HttpJsonMcpTool {
  name: string;
  title?: string | undefined;
  description: string;
  kind: "query" | "action";
  target: string;
  readOnly: boolean;
  destructive: boolean;
  idempotent: boolean;
  capabilities: readonly string[];
  inputSchema: Readonly<Record<string, unknown>>;
}

export interface HttpJsonMcpServer {
  name: string;
  title: string;
  instructions?: string | undefined;
  tools: readonly HttpJsonMcpTool[];
}

export interface HttpJsonMcpRequestHandlerOptions {
  server: HttpJsonMcpServer;
  version?: string | undefined;
  /**
   * Browser origins allowed to call the endpoint, besides the endpoint's own.
   * A request with no Origin header (every non-browser client) is not affected.
   */
  allowedOrigins?: readonly string[] | undefined;
}

/** Runs one tool for the current request. Throwing reports a tool error. */
export type HttpJsonMcpToolRunner = (
  tool: HttpJsonMcpTool,
  input: Record<string, unknown>,
) => Promise<unknown>;

export const mcpProtocolVersions = ["2025-06-18", "2025-03-26", "2024-11-05"] as const;

const jsonRpcErrors = {
  parse: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
} as const;

type JsonRpcId = string | number;
type JsonRpcResponse =
  | { jsonrpc: "2.0"; id: JsonRpcId; result: unknown }
  | { jsonrpc: "2.0"; id: JsonRpcId | null; error: { code: number; message: string } };

/** Thrown through the tool runner to answer with an HTTP status instead of a tool error. */
interface StatusError {
  status?: unknown;
  code?: unknown;
  message?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function matchesType(schema: Record<string, unknown>, value: unknown): boolean {
  if (Array.isArray(schema.anyOf)) {
    return schema.anyOf.some((option) => isRecord(option) && matchesType(option, value));
  }
  if ("const" in schema) return value === schema.const;
  switch (schema.type) {
    case undefined: return true;
    case "string": return typeof value === "string";
    case "integer": return typeof value === "number" && Number.isInteger(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "boolean": return typeof value === "boolean";
    case "null": return value === null;
    case "array":
      return Array.isArray(value) && (!isRecord(schema.items) ||
        value.every((item) => matchesType(schema.items as Record<string, unknown>, item)));
    case "object": return isRecord(value) && inputProblem(schema, value) === undefined;
    default: return true;
  }
}

/** Why arguments do not fit a tool's input schema, or undefined when they do. */
export function inputProblem(
  schema: Readonly<Record<string, unknown>>,
  input: Record<string, unknown>,
): string | undefined {
  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required.filter((name): name is string => typeof name === "string") : [];
  for (const name of required) {
    if (input[name] === undefined) return `Missing required argument "${name}"`;
  }
  for (const [name, value] of Object.entries(input)) {
    const property = properties[name];
    if (!isRecord(property)) {
      if (schema.additionalProperties === false) return `Unknown argument "${name}"`;
      continue;
    }
    if (!matchesType(property, value)) return `Argument "${name}" has the wrong type`;
  }
  return undefined;
}

function toolDefinition(tool: HttpJsonMcpTool): Record<string, unknown> {
  return {
    name: tool.name,
    ...(tool.title === undefined ? {} : { title: tool.title }),
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: {
      ...(tool.title === undefined ? {} : { title: tool.title }),
      readOnlyHint: tool.readOnly,
      destructiveHint: tool.destructive,
      idempotentHint: tool.idempotent,
      // A tool only ever touches this application's own data.
      openWorldHint: false,
    },
  };
}

function toolResult(value: unknown): Record<string, unknown> {
  const structured = isRecord(value) ? value : { result: value ?? null };
  return {
    content: [{ type: "text", text: JSON.stringify(structured) }],
    structuredContent: structured,
    isError: false,
  };
}

function originAllowed(request: Request, allowed: readonly string[]): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return true;
  if (allowed.includes(origin)) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

/**
 * Answers MCP requests, or returns undefined when the request is not for MCP.
 * Mount it on one path, for example `/mcp`.
 */
export function createHttpJsonMcpRequestHandler(options: HttpJsonMcpRequestHandlerOptions) {
  const { server } = options;
  const tools = new Map(server.tools.map((tool) => [tool.name, tool]));
  const definitions = server.tools.map(toolDefinition);
  const allowedOrigins = options.allowedOrigins ?? [];
  const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
  const respond = (status: number, body: unknown, extra: Record<string, string> = {}): Response =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...headers, ...extra } });
  const failure = (id: JsonRpcId | null, code: number, message: string): JsonRpcResponse =>
    ({ jsonrpc: "2.0", id, error: { code, message } });

  const answer = async (
    message: unknown,
    runTool: HttpJsonMcpToolRunner,
  ): Promise<JsonRpcResponse | undefined> => {
    if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
      return failure(null, jsonRpcErrors.invalidRequest, "Expected a JSON-RPC 2.0 request");
    }
    const id = typeof message.id === "string" || typeof message.id === "number" ? message.id : undefined;
    // A message without an id is a notification: it is never answered.
    if (id === undefined) return undefined;
    const params = isRecord(message.params) ? message.params : {};
    switch (message.method) {
      case "initialize": {
        const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : undefined;
        const protocolVersion = (mcpProtocolVersions as readonly string[]).includes(requested ?? "")
          ? requested!
          : mcpProtocolVersions[0];
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: server.name, title: server.title, version: options.version ?? "1.0.0" },
            ...(server.instructions === undefined ? {} : { instructions: server.instructions }),
          },
        };
      }
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return { jsonrpc: "2.0", id, result: { tools: definitions } };
      case "tools/call": {
        const tool = typeof params.name === "string" ? tools.get(params.name) : undefined;
        if (!tool) return failure(id, jsonRpcErrors.invalidParams, `Unknown tool: ${String(params.name)}`);
        const input = params.arguments === undefined ? {} : params.arguments;
        if (!isRecord(input)) return failure(id, jsonRpcErrors.invalidParams, "Tool arguments must be an object");
        const problem = inputProblem(tool.inputSchema, input);
        if (problem !== undefined) return failure(id, jsonRpcErrors.invalidParams, `${tool.name}: ${problem}`);
        try {
          return { jsonrpc: "2.0", id, result: toolResult(await runTool(tool, input)) };
        } catch (error) {
          const status = (error as StatusError)?.status;
          // Missing or rejected credentials are a transport matter: the client
          // has to authenticate, not read an error and try something else.
          if (status === 401) throw error;
          const text = typeof (error as StatusError)?.message === "string"
            ? (error as { message: string }).message
            : String(error);
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }], isError: true } };
        }
      }
      default:
        return failure(id, jsonRpcErrors.methodNotFound, `Method not found: ${message.method}`);
    }
  };

  return async (request: Request, runTool: HttpJsonMcpToolRunner): Promise<Response> => {
    if (!originAllowed(request, allowedOrigins)) {
      return respond(403, failure(null, jsonRpcErrors.invalidRequest, "Origin is not allowed"));
    }
    if (request.method !== "POST") {
      // No server-initiated stream and no sessions to end.
      return respond(405, failure(null, jsonRpcErrors.invalidRequest, "Use POST"), { allow: "POST" });
    }
    let body: unknown;
    try {
      body = JSON.parse(await request.text());
    } catch {
      return respond(400, failure(null, jsonRpcErrors.parse, "Request body is not valid JSON"));
    }
    try {
      if (Array.isArray(body)) {
        if (body.length === 0) return respond(400, failure(null, jsonRpcErrors.invalidRequest, "Empty batch"));
        const answers: JsonRpcResponse[] = [];
        for (const message of body) {
          const result = await answer(message, runTool);
          if (result) answers.push(result);
        }
        return answers.length === 0 ? respond(202, undefined) : respond(200, answers);
      }
      const result = await answer(body, runTool);
      return result === undefined ? respond(202, undefined) : respond(200, result);
    } catch (error) {
      if ((error as StatusError)?.status === 401) {
        return respond(401, failure(null, jsonRpcErrors.invalidRequest, "Authentication is required"), {
          "www-authenticate": "Bearer",
        });
      }
      return respond(500, failure(null, jsonRpcErrors.internal, "Internal error"));
    }
  };
}
