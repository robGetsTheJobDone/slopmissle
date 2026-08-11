import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { assembleRuntime, createRuntimeOutboxParticipant, type RuntimeOutboxAdapter, type RuntimeOutboxEvent } from "@slopmissle/runtime";
import { emitApplicationRuntimeComposition, emitRuntimeBootstrap } from "@slopmissle/typescript";

const source = `app DurableEvents
entity Record { value: string required }
event RecordChanged { id: string required }
extern handler projectChange(id: string): boolean
job ProjectChange { handler projectChange retries 2 backoff exponential }
workflow ProjectChanges { on RecordChanged steps ProjectChange failure halt }
mutation UpdateRecord(id: string, value: string) {
  transaction {
    update Record by id { value: value }
    emit RecordChanged { id: id }
  }
}
persistence Store { stores Record consistency transactional }
outbox DurableOutbox { using Store retries 7 backoff exponential }
target Production { persistence Store dialect postgres }
`;

describe("outbox language integration", () => {
  it("lowers durable event routes and requires transactional enqueue", () => {
    const project = compileProject(source);
    expect(project.application.nodes).toContainEqual(expect.objectContaining({
      kind: "outbox", name: "DurableOutbox", persistenceId: "persistence.store", retries: 7, backoff: "exponential",
    }));
    const manifest = assembleRuntime(project.application, project.targets[0]!);
    expect(manifest.outbox).toMatchObject({
      name: "DurableOutbox",
      retries: 7,
      events: [{ name: "RecordChanged", workflows: ["ProjectChanges"] }],
    });
    expect(emitRuntimeBootstrap(manifest)).toContain("enqueueOutbox(event: string");
    expect(emitApplicationRuntimeComposition(manifest)).toContain("runtime.adapters.persistence.enqueueOutbox(event, payload");
  });

  it("rejects invalid retry policy and an outbox without emitted events", () => {
    expect(() => compileProject(source.replace("retries 7", "retries -1"))).toThrow("INVALID_OUTBOX_RETRIES");
    expect(() => compileProject(source.replace("    emit RecordChanged { id: id }\n", ""))).toThrow("EMPTY_OUTBOX");
  });

  it("routes one stable delivery through every declared consumer boundary", async () => {
    let deliver: ((event: RuntimeOutboxEvent) => Promise<void>) | undefined;
    const adapter: RuntimeOutboxAdapter = {
      async enqueue() { return "event-1"; },
      register(_events, callback) { deliver = callback; return { unregister() {} }; },
      start() {}, health: () => ({ status: "healthy" }), drain() {}, stop() {}, async redrive() { return false; },
    };
    const calls: string[] = [];
    const participant = createRuntimeOutboxParticipant([{
      name: "Changed", workflows: ["Workflow"], subscriptions: ["Subscription"], webhooks: ["Webhook"], searchIndexes: ["Index"],
    }], adapter, {
      workflow: async (name) => { calls.push(`workflow:${name}`); },
      subscription: async (name) => { calls.push(`subscription:${name}`); },
      webhook: async (name) => { calls.push(`webhook:${name}`); },
      searchIndex: async (name) => { calls.push(`search:${name}`); },
    });
    await participant.start();
    await deliver!({ id: "event-1", event: "Changed", payload: {}, occurredAt: "2026-08-05T12:00:00Z", attempt: 1 });
    expect(calls).toEqual(["workflow:Workflow", "subscription:Subscription", "webhook:Webhook", "search:Index"]);
    await participant.stop();
  });
});
