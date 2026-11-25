import { describe, expect, it, vi } from "vitest";
import { fakeModel } from "langchain";
import { AIMessage } from "@langchain/core/messages";
import { MemorySaver } from "@langchain/langgraph";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import { conversationSpend, createLangGraphAgents, createNodeSqliteCheckpointer, type AgentManifest } from "@slopmissle/agents-langgraph";
import { postgresIt } from "./support-postgres.js";

// A generic document reader: reads an uploaded file, records what it finds,
// asks a person when unsure, and continues when they answer.
const reader = (overrides: Partial<AgentManifest> = {}): AgentManifest => ({
  name: "DocumentReader",
  model: "anthropic:claude-opus-5-5",
  instructions: "Record each line; ask when unsure.",
  triggers: ["DocumentUploaded", "QuestionAnswered"],
  scopeField: "documentId",
  attachments: [{ field: "fileId", asset: "Scan" }],
  budget: { amount: 100_000, currency: "tokens", per: "document" },
  roles: ["Manager"],
  tools: [
    {
      name: "RecordLine", kind: "action", target: "Record", description: "Records one line.",
      input: { type: "object", properties: { documentId: { type: "string" }, text: { type: "string" }, quantity: { type: "integer" } }, required: ["documentId", "text"] },
    },
    {
      name: "AskPerson", kind: "action", target: "Ask", description: "Asks a person a question.",
      input: { type: "object", properties: { documentId: { type: "string" }, question: { type: "string" } }, required: ["documentId", "question"] },
    },
  ],
  ...overrides,
});

// Typed loosely: LangChain narrows usage_metadata by message structure.
const usage = (input: number, output: number) => ({ input_tokens: input, output_tokens: output, total_tokens: input + output }) as never;

describe("agents run on LangGraph", () => {
  it("runs the declared tools for a trigger, then continues the same conversation on a later event", async () => {
    const model = fakeModel()
      .respond(new AIMessage({ content: "", tool_calls: [{ name: "RecordLine", args: { documentId: "d1", text: "Milk", quantity: 2 }, id: "call_1", type: "tool_call" }], usage_metadata: usage(100, 20) }))
      .respond(new AIMessage({ content: "", tool_calls: [{ name: "AskPerson", args: { documentId: "d1", question: "Is CS-24 a case of 24?" }, id: "call_2", type: "tool_call" }], usage_metadata: usage(150, 20) }))
      .respond(new AIMessage({ content: "Waiting on one answer.", usage_metadata: usage(200, 10) }))
      .respond(new AIMessage({ content: "", tool_calls: [{ name: "RecordLine", args: { documentId: "d1", text: "Soda case", quantity: 24 }, id: "call_3", type: "tool_call" }], usage_metadata: usage(250, 20) }))
      .respond(new AIMessage({ content: "Done.", usage_metadata: usage(300, 5) }));
    const runTool = vi.fn(async (_agent: AgentManifest, tool: { target: string }, input: Record<string, unknown>) => ({ ok: true, tool: tool.target, input }));
    const loadAttachment = vi.fn(async () => ({ contentType: "image/png", bytes: new Uint8Array([1, 2, 3]) }));
    const agents = createLangGraphAgents({
      agents: [reader()], runTool, loadAttachment, checkpointer: new MemorySaver(), model: () => model as never,
    });

    const first = await agents.handle("DocumentUploaded", { documentId: "d1", fileId: "file-9" });
    expect(first).toEqual([expect.objectContaining({ agent: "DocumentReader", thread: "DocumentReader:d1", status: "completed", reply: "Waiting on one answer." })]);
    expect(runTool.mock.calls.map((call) => [call[1].target, call[2]])).toEqual([
      ["Record", { documentId: "d1", text: "Milk", quantity: 2 }],
      ["Ask", { documentId: "d1", question: "Is CS-24 a case of 24?" }],
    ]);
    // The uploaded file was shown to the model as an image.
    expect(loadAttachment).toHaveBeenCalledWith("Scan", "file-9");
    expect(JSON.stringify(model.calls[0]!.messages)).toContain('"type":"image"');

    const second = await agents.handle("QuestionAnswered", { documentId: "d1", answer: "Yes, 24" });
    expect(second[0]).toMatchObject({ status: "completed", reply: "Done." });
    // The answer arrived in the same conversation, with everything before it.
    const resumed = JSON.stringify(model.calls[3]!.messages);
    expect(resumed).toContain("Is CS-24 a case of 24?");
    expect(resumed).toContain("Yes, 24");
    expect(runTool).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ target: "Record" }), { documentId: "d1", text: "Soda case", quantity: 24 });
    expect(second[0]!.spent).toBe(120 + 170 + 210 + 270 + 305);

    // Other events, and other documents, are separate.
    expect(await agents.handle("SomethingElse", { documentId: "d1" })).toEqual([]);
  });

  it("ends with a structured answer that goes into its action", async () => {
    const model = fakeModel()
      .respond(new AIMessage({ content: "", tool_calls: [{ name: "DocumentReaderResult", args: { documentId: "d4", totalCents: 1250, lineCount: 3 }, id: "call_r", type: "tool_call" }], usage_metadata: usage(50, 10) }));
    const runTool = vi.fn(async () => "ok");
    const agents = createLangGraphAgents({
      agents: [reader({
        tools: [],
        result: {
          action: "FinishDocument",
          schema: {
            title: "DocumentReaderResult", type: "object",
            properties: { documentId: { type: "string" }, totalCents: { type: "integer" }, lineCount: { type: "integer" } },
            required: ["documentId", "totalCents", "lineCount"],
          },
        },
      })],
      runTool, checkpointer: new MemorySaver(), model: () => model as never,
    });
    const [outcome] = await agents.handle("DocumentUploaded", { documentId: "d4" });
    expect(outcome).toMatchObject({ status: "completed", result: { documentId: "d4", totalCents: 1250, lineCount: 3 } });
    expect(runTool).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ kind: "action", target: "FinishDocument" }), { documentId: "d4", totalCents: 1250, lineCount: 3 });
  });

  // A conversation outlives the process: a fresh runtime on the same store
  // picks the thread back up.
  const survivesRestart = async (store: () => Promise<Parameters<typeof createLangGraphAgents>[0]["checkpointer"]>) => {
    const first = fakeModel().respond(new AIMessage({ content: "Asked about line 2.", usage_metadata: usage(10, 5) }));
    await createLangGraphAgents({ agents: [reader()], runTool: vi.fn(), checkpointer: await store(), model: () => first as never })
      .handle("DocumentUploaded", { documentId: "restart-1" });
    const second = fakeModel().respond(new AIMessage({ content: "Thanks, done.", usage_metadata: usage(20, 5) }));
    const [outcome] = await createLangGraphAgents({ agents: [reader()], runTool: vi.fn(), checkpointer: await store(), model: () => second as never })
      .handle("QuestionAnswered", { documentId: "restart-1", answer: "a case of 6" });
    expect(outcome).toMatchObject({ status: "completed", reply: "Thanks, done.", spent: 40 });
    expect(JSON.stringify(second.calls[0]!.messages)).toContain("Asked about line 2.");
  };

  it("keeps conversations in SQLite through node:sqlite", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "agents-")), "agents.sqlite");
    await survivesRestart(async () => createNodeSqliteCheckpointer(file));
  });

  postgresIt("keeps conversations in PostgreSQL", async () => {
    const savers: PostgresSaver[] = [];
    const url = process.env.SLOPMISSLE_POSTGRES_TEST_URL ?? process.env.DATABASE_URL!;
    try {
      await survivesRestart(async () => {
        const saver = PostgresSaver.fromConnString(url);
        await saver.setup();
        // Start clean once; the second runtime must find what the first left.
        if (savers.length === 0) await saver.deleteThread("DocumentReader:restart-1");
        savers.push(saver);
        return saver;
      });
    } finally {
      for (const saver of savers) await saver.end();
    }
  });

  it("stops a conversation once its budget is spent", async () => {
    const model = fakeModel()
      .respond(new AIMessage({ content: "First pass.", usage_metadata: usage(900, 200) }));
    const agents = createLangGraphAgents({
      agents: [reader({ budget: { amount: 1000, currency: "tokens", per: "document" } })],
      runTool: vi.fn(), checkpointer: new MemorySaver(), model: () => model as never,
    });
    expect((await agents.handle("DocumentUploaded", { documentId: "d2" }))[0]).toMatchObject({ status: "completed", spent: 1100 });
    expect((await agents.handle("QuestionAnswered", { documentId: "d2" }))[0]).toMatchObject({ status: "skipped", reason: "Budget spent" });
    expect(model.callCount).toBe(1);
  });

  it("refuses to run a money budget it cannot price", async () => {
    const model = fakeModel();
    const agents = createLangGraphAgents({
      agents: [reader({ budget: { amount: 0.25, currency: "usd", per: "document" } })],
      runTool: vi.fn(), checkpointer: new MemorySaver(), model: () => model as never,
    });
    expect((await agents.handle("DocumentUploaded", { documentId: "d3" }))[0]).toMatchObject({ status: "skipped", reason: expect.stringContaining("No price") });
    expect(model.callCount).toBe(0);
  });

  it("prices usage per million tokens", () => {
    const messages = [new AIMessage({ content: "x", usage_metadata: usage(1_000_000, 100_000) })];
    expect(conversationSpend(messages, { amount: 1, currency: "usd", per: "x" }, { input: 4, output: 20 })).toBeCloseTo(6);
    expect(conversationSpend(messages, { amount: 1, currency: "tokens", per: "x" }, undefined)).toBe(1_100_000);
    expect(conversationSpend(messages, { amount: 1, currency: "usd", per: "x" }, undefined)).toBeUndefined();
  });
});
