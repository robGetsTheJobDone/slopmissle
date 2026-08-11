import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import {
  assembleRuntime,
  createKeyValueRuntime,
  createRuntimeWebhookDispatcher,
  createRuntimeWebhookReceiver,
  signWebhookRequest,
  verifyWebhookRequest,
  WebhookVerificationError,
  type KeyValueStoreDefinition,
  type WebhookDefinition,
} from "@slopmissle/runtime";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";

const outbound: WebhookDefinition = {
  id: "webhook.outbound",
  name: "Outbound",
  direction: "sends",
  events: ["Changed"],
  signing: "hmacSha256",
  secretConfigurationKeys: ["CURRENT_SECRET", "PREVIOUS_SECRET"],
  endpointConfigurationKey: "WEBHOOK_ENDPOINT",
  retries: 2,
  backoff: "exponential",
  timeoutSeconds: 10,
  deadLetter: true,
};

const inbound: WebhookDefinition = {
  id: "webhook.inbound",
  name: "Inbound",
  direction: "receives",
  events: ["Changed"],
  signing: "hmacSha256",
  secretConfigurationKeys: ["CURRENT_SECRET", "PREVIOUS_SECRET"],
  replayWindowSeconds: 300,
  replayNamespace: "webhookReplay",
};

const replayDefinition: KeyValueStoreDefinition = {
  id: "key-value-store.runtime-state",
  kind: "keyValueStore",
  name: "RuntimeState",
  namespaces: ["webhookReplay"],
  durability: "recoverable",
  operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
};

describe("signed and verified webhooks", () => {
  it("lowers outbound delivery and inbound replay requirements", () => {
    const project = compileProject(`app WebhookApp
entity Record { value: string required }
persistence Primary { stores Record consistency transactional }
event Changed { id: string required }
keyValueStore RuntimeState { namespace webhookReplay durability recoverable }
keyValueAdapter LocalState {
  for RuntimeState
  protocol redis
  url "REDIS_URL"
  prefix "webhooks"
}
webhook ChangedOutbound {
  sends Changed
  signing hmacSha256
  secrets "OUTBOUND_SECRET", "OUTBOUND_PREVIOUS_SECRET"
  endpoint "OUTBOUND_ENDPOINT"
  retries 8
  backoff exponential
  timeout 10 seconds
  deadLetter enabled
}
webhook ChangedInbound {
  receives Changed
  signing hmacSha256
  secrets "INBOUND_SECRET", "INBOUND_PREVIOUS_SECRET"
  replayWindow 5 minutes
  replayStore RuntimeState.webhookReplay
}
deployment LocalRuntime {
  environment local
  bindKeyValue LocalState
}
target Local {
  persistence Primary
  dialect sqlite
  deployment LocalRuntime
}`);
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.webhooks).toEqual([
      expect.objectContaining({
        name: "ChangedOutbound",
        direction: "sends",
        events: ["Changed"],
        retries: 8,
        timeoutSeconds: 10,
      }),
      expect.objectContaining({
        name: "ChangedInbound",
        direction: "receives",
        replayWindowSeconds: 300,
        replayNamespace: "webhookReplay",
      }),
    ]);
    expect(assembly.configurationKeys).toEqual(expect.arrayContaining([
      "OUTBOUND_SECRET",
      "OUTBOUND_PREVIOUS_SECRET",
      "OUTBOUND_ENDPOINT",
      "INBOUND_SECRET",
      "INBOUND_PREVIOUS_SECRET",
    ]));
  });

  it("verifies raw bodies with rotated secrets and rejects stale, tampered, and replayed requests", async () => {
    const now = 1_700_000_000_000;
    const replayStore = createKeyValueRuntime(
      replayDefinition,
      createMemoryKeyValueAdapter({ clock: () => now }),
    );
    const signed = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", { id: "record-1" }, "previous", {
      now,
      deliveryId: "delivery-1",
    });
    await expect(verifyWebhookRequest(
      inbound,
      signed,
      ["current", "previous"],
      replayStore,
      now,
    )).resolves.toMatchObject({ event: "Changed", deliveryId: "delivery-1" });
    await expect(verifyWebhookRequest(
      inbound,
      signed,
      ["current", "previous"],
      replayStore,
      now,
    )).rejects.toMatchObject({ code: "replayed_delivery" });

    const tampered = { ...signed, body: signed.body.replace("record-1", "record-2") };
    await expect(verifyWebhookRequest(
      inbound,
      tampered,
      ["current", "previous"],
      replayStore,
      now,
    )).rejects.toMatchObject({ code: "signature_mismatch" });
    await expect(verifyWebhookRequest(
      inbound,
      signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", {}, "current", {
        now: now - 301_000,
        deliveryId: "stale",
      }),
      ["current"],
      replayStore,
      now,
    )).rejects.toBeInstanceOf(WebhookVerificationError);
  });

  it("retries retryable failures, rotates endpoints, and records delivery history", async () => {
    const endpoints: string[] = [];
    const sleeps: number[] = [];
    let attempts = 0;
    const dispatcher = createRuntimeWebhookDispatcher({
      definitions: [outbound],
      transport: {
        async send(request) {
          endpoints.push(request.endpoint);
          attempts += 1;
          return { status: attempts === 1 ? 503 : 204 };
        },
      },
      resolveSecrets: () => ["current"],
      resolveEndpoints: () => ["https://primary.test", "https://next.test"],
      sleep: async (milliseconds) => { sleeps.push(milliseconds); },
      now: () => 1_700_000_000_000,
    });
    const result = await dispatcher.dispatch("Outbound", "Changed", { id: "record-1" });
    expect(result).toMatchObject({ delivered: true, deadLettered: false });
    expect(result.attempts).toHaveLength(2);
    expect(endpoints).toEqual(["https://primary.test", "https://next.test"]);
    expect(sleeps).toEqual([1_000]);
  });

  it("routes a verified inbound envelope into the application event boundary", async () => {
    const now = 1_700_000_000_000;
    const replayStore = createKeyValueRuntime(
      replayDefinition,
      createMemoryKeyValueAdapter({ clock: () => now }),
    );
    const emitted: Array<{ event: string; payload: unknown }> = [];
    const receiver = createRuntimeWebhookReceiver({
      definitions: [inbound],
      resolveSecrets: () => ["current"],
      resolveReplayStore: () => replayStore,
      emit: (event, payload) => { emitted.push({ event, payload }); },
      now: () => now,
    });
    const request = signWebhookRequest({ ...inbound, direction: "sends" }, "Changed", { id: "record-1" }, "current", {
      now,
      deliveryId: "delivery-to-route",
    });
    await receiver.receive("Inbound", request);
    expect(emitted).toEqual([{ event: "Changed", payload: { id: "record-1" } }]);
  });
});
