/**
 * MCP server wiring: the tool list and the call dispatcher.
 *
 * Read-only by construction. Nothing here writes to the studio, the dev server
 * or the repository; the only outbound traffic is GET requests to the
 * telemetry routes.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { StudioClient } from "./client.js";
import { resolveConfig, type ConfigResult } from "./config.js";
import { callStudioTool, studioTools } from "./tools.js";

export const serverInfo = {
  name: "slopmissle-studio",
  version: "0.1.0",
} as const;

const instructions = [
  "Read-only access to a running Slopmissle Studio dev server (the web editor).",
  "Call studio_summary first to learn whether the server is up and a browser tab is",
  "connected, then studio_errors or studio_diagnostics for what is broken, and",
  "studio_logs / studio_state / studio_source to dig in. Nothing here mutates the",
  "studio or the repository.",
].join(" ");

/**
 * Build the MCP server. `configResult` is resolved once at startup: when it is
 * a refusal (for example a non-loopback URL), tools still list but every call
 * explains the refusal instead of making a request.
 */
export function createStudioMcpServer(
  configResult: ConfigResult = resolveConfig(),
): Server {
  const server = new Server(serverInfo, {
    capabilities: { tools: {} },
    instructions,
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: studioTools.map((tool) => ({
      name: tool.name,
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: {
        title: tool.title,
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    })),
  }));

  const client = configResult.ok ? new StudioClient(configResult.config) : undefined;

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    if (!client) {
      const message = configResult.ok ? "unreachable configuration" : configResult.message;
      return { content: [{ type: "text" as const, text: message }], isError: true };
    }
    const args = (request.params.arguments ?? {}) as Record<string, unknown>;
    const text = await callStudioTool(request.params.name, args, client);
    return { content: [{ type: "text" as const, text }] };
  });

  return server;
}
