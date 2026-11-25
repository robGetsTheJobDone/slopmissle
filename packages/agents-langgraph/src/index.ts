import { createAgent, tool } from "langchain";
import { AIMessage, HumanMessage, type BaseMessage } from "@langchain/core/messages";
import type { BaseChatModel } from "@langchain/core/language_models/chat_models";
import type { BaseCheckpointSaver } from "@langchain/langgraph";
import * as z from "zod";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";

/** JSON Schema for a tool's input, as the generator writes it. */
export interface AgentToolInputSchema {
  type: "object";
  properties: Readonly<Record<string, AgentJsonSchema>>;
  required: readonly string[];
}

export type AgentJsonSchema =
  | { type: "string"; format?: "date" | "date-time" }
  | { type: "integer" | "number" | "boolean" }
  | { type: "array"; items: AgentJsonSchema }
  | { type: "object"; properties: Readonly<Record<string, AgentJsonSchema>>; required: readonly string[] }
  | Record<string, never>;

export interface AgentToolManifest {
  /** The name the model calls it by. */
  name: string;
  /** Run through the application's own query or action path. */
  kind: "query" | "action";
  target: string;
  description: string;
  input: AgentToolInputSchema;
}

/** One agent as the generated manifest describes it. */
export interface AgentManifest {
  name: string;
  /** `provider:model`; resolved by LangChain, so any supported provider works. */
  model: string;
  instructions: string;
  triggers: readonly string[];
  /** The trigger payload field that names the conversation. */
  scopeField: string;
  attachments: ReadonlyArray<{ field: string; asset: string }>;
  budget: { amount: number; currency: string; per: string };
  /** Roles the agent acts with: those that grant its required capability. */
  roles: readonly string[];
  /**
   * The structured answer the agent ends with. LangChain uses the provider's
   * native structured output where the model supports it, a tool call otherwise.
   */
  result?: { schema: Readonly<Record<string, unknown>>; action: string };
  tools: readonly AgentToolManifest[];
}

export interface AgentAttachment {
  contentType: string;
  bytes: Uint8Array;
}

/** Price per million tokens, for budgets kept in money. */
export interface AgentModelPrice {
  input: number;
  output: number;
}

export interface LangGraphAgentsOptions {
  agents: readonly AgentManifest[];
  /** Runs a tool as the agent, through the same rules a person meets. */
  runTool(agent: AgentManifest, tool: AgentToolManifest, input: Record<string, unknown>): Promise<unknown>;
  /** Loads an uploaded asset the trigger points at. */
  loadAttachment?(asset: string, id: string): Promise<AgentAttachment | undefined>;
  /** Keeps each conversation between events. */
  checkpointer: BaseCheckpointSaver;
  /** Overrides the declared model, for tests or a gateway. */
  model?(agent: AgentManifest): string | BaseChatModel;
  /** Prices by declared model, required for budgets kept in money. */
  prices?: Readonly<Record<string, AgentModelPrice>>;
  /** Most model turns one event may take. */
  maxSteps?: number;
}

export type AgentRunOutcome =
  | { agent: string; thread: string; status: "completed"; reply: string; spent: number; result?: unknown }
  | { agent: string; thread: string; status: "skipped"; reason: string; spent: number }
  | { agent: string; thread: string; status: "failed"; error: string; spent: number };

function zodFor(schema: AgentJsonSchema): z.ZodType {
  if (!("type" in schema)) return z.unknown();
  switch (schema.type) {
    case "string": return z.string();
    case "integer": return z.number().int();
    case "number": return z.number();
    case "boolean": return z.boolean();
    case "array": return z.array(zodFor(schema.items));
    case "object": return objectFor(schema);
  }
}

function objectFor(schema: { properties: Readonly<Record<string, AgentJsonSchema>>; required: readonly string[] }): z.ZodObject {
  return z.object(Object.fromEntries(Object.entries(schema.properties).map(([name, property]) => {
    const field = zodFor(property);
    return [name, schema.required.includes(name) ? field : field.optional()];
  })));
}

/** What a conversation has cost so far, in the budget's own unit. */
export function conversationSpend(
  messages: readonly BaseMessage[],
  budget: AgentManifest["budget"],
  price: AgentModelPrice | undefined,
): number | undefined {
  let input = 0;
  let output = 0;
  for (const message of messages) {
    // Providers report usage on model replies as LangChain's usage_metadata.
    if (!AIMessage.isInstance(message as unknown)) continue;
    const usage = (message as { usage_metadata?: { input_tokens: number; output_tokens: number } }).usage_metadata;
    if (!usage) continue;
    input += usage.input_tokens;
    output += usage.output_tokens;
  }
  if (budget.currency === "tokens") return input + output;
  if (!price) return undefined;
  return (input * price.input + output * price.output) / 1_000_000;
}

function textOf(message: BaseMessage | undefined): string {
  if (!message) return "";
  return typeof message.content === "string"
    ? message.content
    : message.content.map((block) => (block.type === "text" && "text" in block ? String(block.text) : "")).join("");
}

/**
 * Runs declared agents on the events that trigger them. Each conversation is
 * one LangGraph thread, named by the agent and its scope field, so a later
 * event (an answer to a question it asked) continues where it stopped.
 */
export function createLangGraphAgents(options: LangGraphAgentsOptions) {
  const built = new Map<string, ReturnType<typeof createAgent>>();
  const agentFor = (manifest: AgentManifest) => {
    const existing = built.get(manifest.name);
    if (existing) return existing;
    const tools = manifest.tools.map((entry) => tool(
      async (input: Record<string, unknown>) => JSON.stringify(await options.runTool(manifest, entry, input) ?? null),
      { name: entry.name, description: entry.description, schema: objectFor(entry.input) },
    ));
    const agent = createAgent({
      model: options.model?.(manifest) ?? manifest.model,
      tools,
      systemPrompt: manifest.instructions,
      checkpointer: options.checkpointer,
      ...(manifest.result ? { responseFormat: manifest.result.schema as never } : {}),
    });
    built.set(manifest.name, agent);
    return agent;
  };

  const run = async (manifest: AgentManifest, event: string, payload: Readonly<Record<string, unknown>>): Promise<AgentRunOutcome> => {
    const scope = payload[manifest.scopeField];
    const thread = `${manifest.name}:${String(scope)}`;
    const agent = agentFor(manifest);
    const config = { configurable: { thread_id: thread }, recursionLimit: (options.maxSteps ?? 12) * 2 + 1 };
    const price = options.prices?.[manifest.model];
    const before = await agent.graph.getState(config);
    const spent = conversationSpend((before.values as { messages?: BaseMessage[] }).messages ?? [], manifest.budget, price);
    // Fail closed: a money budget with no price for the model never runs.
    if (spent === undefined) return { agent: manifest.name, thread, status: "skipped", reason: `No price for ${manifest.model} to keep its ${manifest.budget.currency} budget`, spent: 0 };
    if (spent >= manifest.budget.amount) return { agent: manifest.name, thread, status: "skipped", reason: "Budget spent", spent };
    const content: Array<Record<string, unknown>> = [{ type: "text", text: `Event ${event}: ${JSON.stringify(payload)}` }];
    for (const attachment of manifest.attachments) {
      const id = payload[attachment.field];
      if (typeof id !== "string" || !options.loadAttachment) continue;
      const file = await options.loadAttachment(attachment.asset, id);
      if (!file) continue;
      // LangChain's standard block; each provider integration translates it.
      content.push({ type: "image", data: Buffer.from(file.bytes).toString("base64"), mimeType: file.contentType });
    }
    try {
      const result = await agent.invoke({ messages: [new HumanMessage({ contentBlocks: content as never })] }, config);
      const { messages, structuredResponse } = result as { messages: BaseMessage[]; structuredResponse?: unknown };
      // The validated answer goes into its action like any other call the agent makes.
      if (manifest.result && structuredResponse !== undefined) {
        await options.runTool(manifest, {
          name: manifest.result.action, kind: "action", target: manifest.result.action,
          description: "Structured result", input: { type: "object", properties: {}, required: [] },
        }, structuredResponse as Record<string, unknown>);
      }
      return {
        agent: manifest.name,
        thread,
        status: "completed",
        reply: textOf(messages.at(-1)),
        spent: conversationSpend(messages, manifest.budget, price) ?? spent,
        ...(structuredResponse === undefined ? {} : { result: structuredResponse }),
      };
    } catch (error) {
      return { agent: manifest.name, thread, status: "failed", error: error instanceof Error ? error.message : String(error), spent };
    }
  };

  return {
    /** Runs every agent the event triggers, one after another. */
    async handle(event: string, payload: Readonly<Record<string, unknown>>): Promise<AgentRunOutcome[]> {
      const outcomes: AgentRunOutcome[] = [];
      for (const manifest of options.agents) {
        if (manifest.triggers.includes(event)) outcomes.push(await run(manifest, event, payload));
      }
      return outcomes;
    },
  };
}

/** Exact versions, at least two weeks old when chosen, that generated apps install. */
export const langGraphPackageVersions = {
  "@langchain/core": "1.3.7",
  "@langchain/langgraph": "1.7.3",
  langchain: "1.6.4",
  "@langchain/langgraph-checkpoint-sqlite": "1.1.0",
  "@langchain/langgraph-checkpoint-postgres": "1.1.2",
} as const;

/**
 * Chat model packages by the provider prefix of `provider:model`. A provider
 * missing here still works once its LangChain package is installed by hand.
 */
export const langGraphProviderPackages: Readonly<Record<string, readonly [string, string]>> = {
  anthropic: ["@langchain/anthropic", "1.6.3"],
  openai: ["@langchain/openai", "1.8.3"],
};

export interface LangGraphAgentsApplicationTargetOptions {
  dialect: "sqlite" | "postgres";
}

/**
 * Generates the agent runtime of an application with triggered agents: the
 * conversation store for its database, and the packages its models need.
 */
export function langGraphAgentsApplicationTarget(
  options: LangGraphAgentsApplicationTargetOptions,
): ApplicationTargetContributor {
  return {
    id: `langgraph-agents:${options.dialect}`,
    role: "agents",
    provides: ["agents:runtime"],
    emit: (context) => {
      const agents = context.manifest?.agents ?? [];
      if (agents.length === 0) return {};
      const providers = [...new Set(agents.map((agent) => agent.model.split(":", 1)[0]!))].sort();
      const providerDependencies = Object.fromEntries(providers.flatMap((provider) => {
        const entry = langGraphProviderPackages[provider];
        return entry ? [entry] : [];
      }));
      const sqlite = options.dialect === "sqlite";
      // SQLite conversations go through node:sqlite inside this package.
      const checkpointDependencies: Record<string, string> = sqlite
        ? {}
        : { "@langchain/langgraph-checkpoint-postgres": langGraphPackageVersions["@langchain/langgraph-checkpoint-postgres"] };
      return {
        dependencies: {
          "@slopmissle/agents-langgraph": "workspace:*",
          "@langchain/core": langGraphPackageVersions["@langchain/core"],
          "@langchain/langgraph": langGraphPackageVersions["@langchain/langgraph"],
          langchain: langGraphPackageVersions.langchain,
          ...checkpointDependencies,
          ...providerDependencies,
        },
        files: [{
          path: "src/agents.generated.ts",
          contents: `// Generated agent conversation store. Do not edit.\n` +
            (sqlite
              ? `import { mkdirSync } from "node:fs";\nimport { join } from "node:path";\nimport { createNodeSqliteCheckpointer } from "@slopmissle/agents-langgraph";\n` +
                `export async function createGeneratedAgentCheckpointer(directory: string) {\n` +
                `  const folder = process.env.SLOPMISSLE_AGENT_DIR || join(directory, ".data");\n` +
                `  mkdirSync(folder, { recursive: true });\n` +
                `  return createNodeSqliteCheckpointer(join(folder, "agents.sqlite"));\n}\n`
              : `import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";\n` +
                `export async function createGeneratedAgentCheckpointer(_directory: string) {\n` +
                `  const url = process.env.DATABASE_URL;\n` +
                `  if (!url) throw new Error("DATABASE_URL is required for agent conversations");\n` +
                `  const saver = PostgresSaver.fromConnString(url);\n` +
                `  await saver.setup();\n` +
                `  return saver;\n}\n`),
        }],
      };
    },
  };
}

/**
 * The handful of better-sqlite3 calls SqliteSaver makes, answered by Node's
 * built-in node:sqlite, so agent conversations need no native module.
 */
function betterSqliteShape(db: DatabaseSync) {
  return {
    pragma(statement: string) { db.exec(`PRAGMA ${statement}`); },
    exec(sql: string) { db.exec(sql); },
    prepare(sql: string) {
      const statement = db.prepare(sql);
      // better-sqlite3 binds undefined as NULL; node:sqlite refuses it.
      const bound = (values: unknown[]) => values.map((value) => (value === undefined ? null : value)) as SQLInputValue[];
      return {
        get: (...values: unknown[]) => statement.get(...bound(values)),
        all: (...values: unknown[]) => statement.all(...bound(values)),
        run: (...values: unknown[]) => statement.run(...bound(values)),
      };
    },
    transaction<A extends unknown[], R>(work: (...args: A) => R) {
      return (...args: A): R => {
        db.exec("BEGIN");
        try {
          const result = work(...args);
          db.exec("COMMIT");
          return result;
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
      };
    },
  };
}

/** LangGraph's SQLite checkpointer on a node:sqlite file (or ":memory:"). */
export function createNodeSqliteCheckpointer(path: string): SqliteSaver {
  return new SqliteSaver(betterSqliteShape(new DatabaseSync(path)) as never);
}
