/**
 * Entry point: serve the Slopmissle Studio MCP tools over stdio.
 *
 * stdout belongs to the MCP transport, so every diagnostic goes to stderr.
 */

import { pathToFileURL } from "node:url";

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { resolveConfig } from "./config.js";
import { createStudioMcpServer, serverInfo } from "./server.js";

export { createStudioMcpServer, serverInfo } from "./server.js";
export { StudioClient } from "./client.js";
export { resolveConfig } from "./config.js";
export { callStudioTool, studioTools, studioToolNames } from "./tools.js";

export async function main(): Promise<void> {
  const configResult = resolveConfig();
  if (configResult.ok) {
    process.stderr.write(
      `[${serverInfo.name}] read-only MCP server ready; studio at ${configResult.config.baseUrl}\n`,
    );
  } else {
    process.stderr.write(`[${serverInfo.name}] ${configResult.message}\n`);
  }
  const server = createStudioMcpServer(configResult);
  await server.connect(new StdioServerTransport());
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  main().catch((error: unknown) => {
    process.stderr.write(
      `[${serverInfo.name}] failed to start: ${error instanceof Error ? error.stack ?? error.message : String(error)}\n`,
    );
    process.exit(1);
  });
}
