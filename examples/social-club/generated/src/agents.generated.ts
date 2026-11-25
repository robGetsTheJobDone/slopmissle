// Generated agent conversation store. Do not edit.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createNodeSqliteCheckpointer } from "@slopmissle/agents-langgraph";
export async function createGeneratedAgentCheckpointer(directory: string) {
  const folder = process.env.SLOPMISSLE_AGENT_DIR || join(directory, ".data");
  mkdirSync(folder, { recursive: true });
  return createNodeSqliteCheckpointer(join(folder, "agents.sqlite"));
}
