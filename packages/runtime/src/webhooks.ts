import { createHmac, createHash, timingSafeEqual, randomUUID } from "node:crypto";
import type { KeyValueRuntime } from "./key-value.js";

export interface WebhookDefinition {
  id: string;
  name: string;
  direction: "sends" | "receives";
  events: readonly string[];
  signing: "hmacSha256";
  secretConfigurationKeys: readonly string[];
  endpointConfigurationKey?: string;
  retries?: number;
  backoff?: "fixed" | "exponential";
  timeoutSeconds?: number;
  deadLetter?: boolean;
  replayWindowSeconds?: number;
  replayNamespace?: string;
}

export interface WebhookEnvelope {
  webhook: string;
  event: string;
  deliveryId: string;
  timestamp: number;
  payload: unknown;
}

export interface SignedWebhookRequest {
  body: string;
  headers: Readonly<Record<string, string>>;
}

export type WebhookVerificationErrorCode =
  | "malformed_signature"
  | "unsupported_signature_version"
  | "timestamp_outside_replay_window"
  | "signature_mismatch"
  | "replayed_delivery"
  | "unexpected_event"
  | "invalid_payload";

export class WebhookVerificationError extends Error {
  constructor(readonly code: WebhookVerificationErrorCode, message: string) {
    super(message);
    this.name = "WebhookVerificationError";
  }
}

const signatureHeader = "slopmissle-webhook-signature";
const eventHeader = "slopmissle-webhook-event";
const deliveryHeader = "slopmissle-webhook-delivery";
const encoder = (value: string): Buffer => Buffer.from(value, "utf8");
const canonical = (
  timestamp: number,
  deliveryId: string,
  event: string,
  body: string,
): string => `v1.${timestamp}.${deliveryId}.${event}.${body}`;
const signature = (secret: string, value: string): string =>
  createHmac("sha256", secret).update(value, "utf8").digest("hex");

function safeEqual(left: string, right: string): boolean {
  const leftBytes = encoder(left);
  const rightBytes = encoder(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

function header(
  headers: Readonly<Record<string, string | undefined>>,
  name: string,
): string | undefined {
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return entry?.[1];
}

export function signWebhookRequest(
  definition: WebhookDefinition,
  event: string,
  payload: unknown,
  secret: string,
  options: { now?: number; deliveryId?: string } = {},
): SignedWebhookRequest {
  if (definition.direction !== "sends") throw new Error(`${definition.name} is not outbound`);
  if (!definition.events.includes(event)) throw new Error(`Unexpected event ${event} for ${definition.name}`);
  if (!secret) throw new Error(`No signing secret configured for ${definition.name}`);
  const instant = options.now ?? Date.now();
  if (!Number.isFinite(instant) || instant < 0) throw new RangeError("Webhook signing time must be a nonnegative finite epoch");
  const timestamp = Math.floor(instant / 1_000);
  const deliveryId = options.deliveryId ?? randomUUID();
  if (!deliveryId) throw new Error("Webhook delivery id must not be empty");
  let body: string;
  try {
    body = JSON.stringify({ webhook: definition.name, event, deliveryId, timestamp, payload } satisfies WebhookEnvelope);
  } catch {
    throw new WebhookVerificationError("invalid_payload", "Webhook payload is not JSON-serializable");
  }
  const digest = signature(secret, canonical(timestamp, deliveryId, event, body));
  return {
    body,
    headers: {
      "content-type": "application/json",
      [eventHeader]: event,
      [deliveryHeader]: deliveryId,
      [signatureHeader]: `v=1,t=${timestamp},s=${digest}`,
    },
  };
}

export async function verifyWebhookRequest(
  definition: WebhookDefinition,
  request: {
    body: string;
    headers: Readonly<Record<string, string | undefined>>;
  },
  secrets: readonly string[],
  replayStore: KeyValueRuntime,
  now = Date.now(),
): Promise<WebhookEnvelope> {
  const verified = await verifyAndReserveWebhookRequest(definition, request, secrets, replayStore, now);
  await verified.finalize();
  return verified.envelope;
}

interface VerifiedWebhookReservation {
  envelope: WebhookEnvelope;
  renew(): Promise<boolean>;
  finalize(): Promise<void>;
  release(): Promise<void>;
}

async function verifyAndReserveWebhookRequest(
  definition: WebhookDefinition,
  request: {
    body: string;
    headers: Readonly<Record<string, string | undefined>>;
  },
  secrets: readonly string[],
  replayStore: KeyValueRuntime,
  now: number,
): Promise<VerifiedWebhookReservation> {
  if (definition.direction !== "receives") throw new Error(`${definition.name} is not inbound`);
  const encoded = header(request.headers, signatureHeader);
  const event = header(request.headers, eventHeader);
  const deliveryId = header(request.headers, deliveryHeader);
  if (!encoded || !event || !deliveryId) {
    throw new WebhookVerificationError("malformed_signature", "Missing webhook signature headers");
  }
  const parts: Record<string, string> = {};
  for (const part of encoded.split(",")) {
    const separator = part.indexOf("=");
    const key = separator < 0 ? "" : part.slice(0, separator).trim();
    const value = separator < 0 ? "" : part.slice(separator + 1).trim();
    if (!key || !value || Object.prototype.hasOwnProperty.call(parts, key)) {
      throw new WebhookVerificationError("malformed_signature", "Malformed webhook signature");
    }
    parts[key] = value;
  }
  if (Object.keys(parts).some((key) => key !== "v" && key !== "t" && key !== "s")) {
    throw new WebhookVerificationError("malformed_signature", "Malformed webhook signature");
  }
  if (parts.v !== "1") {
    throw new WebhookVerificationError("unsupported_signature_version", "Unsupported webhook signature version");
  }
  const timestamp = Number(parts.t);
  const suppliedSignature = parts.s;
  if (!Number.isSafeInteger(timestamp) || !suppliedSignature) {
    throw new WebhookVerificationError("malformed_signature", "Malformed webhook signature");
  }
  if (!definition.events.includes(event)) {
    throw new WebhookVerificationError("unexpected_event", `Unexpected webhook event ${event}`);
  }
  const replayWindow = definition.replayWindowSeconds;
  const replayNamespace = definition.replayNamespace;
  if (typeof replayWindow !== "number" || !Number.isSafeInteger(replayWindow) || replayWindow <= 0 || !replayNamespace) throw new Error(`${definition.name} has no valid replay policy`);
  if (!Number.isFinite(now) || now < 0) throw new RangeError("Webhook verification time must be a nonnegative finite epoch");
  if (Math.abs(Math.floor(now / 1_000) - timestamp) > replayWindow) {
    throw new WebhookVerificationError(
      "timestamp_outside_replay_window",
      "Webhook timestamp is outside the replay window",
    );
  }
  const expectedValue = canonical(timestamp, deliveryId, event, request.body);
  if (!secrets.some((secret) => safeEqual(suppliedSignature, signature(secret, expectedValue)))) {
    throw new WebhookVerificationError("signature_mismatch", "Webhook signature does not match");
  }
  let envelope: WebhookEnvelope;
  try {
    const parsed: unknown = JSON.parse(request.body);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
    envelope = parsed as WebhookEnvelope;
  } catch {
    throw new WebhookVerificationError("invalid_payload", "Webhook body is not valid JSON");
  }
  if (envelope.webhook !== definition.name || envelope.event !== event || envelope.deliveryId !== deliveryId ||
    envelope.timestamp !== timestamp) {
    throw new WebhookVerificationError("invalid_payload", "Webhook envelope does not match its signed headers");
  }
  const replayKey = createHash("sha256")
    .update(`${definition.id}:${deliveryId}`, "utf8")
    .digest("hex");
  const expiresAtSeconds = timestamp + replayWindow + 1;
  const replayTtlMs = expiresAtSeconds * 1_000 - Math.floor(now);
  if (!Number.isSafeInteger(expiresAtSeconds) || !Number.isSafeInteger(replayTtlMs) || replayTtlMs <= 0) {
    throw new WebhookVerificationError("malformed_signature", "Webhook timestamp cannot be represented safely");
  }
  const reservation = `pending:${randomUUID()}`;
  if (!await replayStore.setIfAbsent(
    replayNamespace,
    replayKey,
    reservation,
    { ttlMs: Math.min(replayTtlMs, 30_000) },
  )) {
    throw new WebhookVerificationError("replayed_delivery", "Webhook delivery was already accepted");
  }
  return {
    envelope,
    renew: () => replayStore.compareAndSet(
      replayNamespace,
      replayKey,
      reservation,
      reservation,
      { ttlMs: Math.min(replayTtlMs, 30_000) },
    ),
    async finalize() {
      if (!await replayStore.compareAndSet(
        replayNamespace,
        replayKey,
        reservation,
        `accepted:${timestamp}`,
        { ttlMs: replayTtlMs },
      )) {
        throw new WebhookVerificationError("replayed_delivery", "Webhook replay reservation was lost");
      }
    },
    async release() {
      const released = `released:${randomUUID()}`;
      if (await replayStore.compareAndSet(
        replayNamespace,
        replayKey,
        reservation,
        released,
        { ttlMs: 1_000 },
      )) await replayStore.delete(replayNamespace, replayKey);
    },
  };
}

export function createRuntimeWebhookReceiver(options: {
  definitions: readonly WebhookDefinition[];
  resolveSecrets(configurationKeys: readonly string[]): readonly string[];
  resolveReplayStore(definition: WebhookDefinition): KeyValueRuntime;
  emit(event: string, payload: unknown): void | Promise<void>;
  now?: () => number;
  setHeartbeat?: (callback: () => void, delayMs: number) => unknown;
  clearHeartbeat?: (timer: unknown) => void;
}) {
  return {
    async receive(
      name: string,
      request: {
        body: string;
        headers: Readonly<Record<string, string | undefined>>;
      },
    ): Promise<WebhookEnvelope> {
      const definition = options.definitions.find((candidate) => candidate.name === name);
      if (!definition || definition.direction !== "receives") {
        throw new Error(`Unknown inbound webhook ${name}`);
      }
      const verified = await verifyAndReserveWebhookRequest(
        definition,
        request,
        options.resolveSecrets(definition.secretConfigurationKeys),
        options.resolveReplayStore(definition),
        options.now?.() ?? Date.now(),
      );
      const renewals = new Set<Promise<void>>();
      let lostReservation: unknown;
      const setHeartbeat = options.setHeartbeat ?? ((callback: () => void, delayMs: number) => setInterval(callback, delayMs));
      const clearHeartbeat = options.clearHeartbeat ?? ((timer: unknown) => clearInterval(timer as ReturnType<typeof setInterval>));
      const heartbeat = setHeartbeat(() => {
        let renewal!: Promise<void>;
        renewal = verified.renew().then((owned) => {
          if (!owned) lostReservation = new WebhookVerificationError("replayed_delivery", "Webhook replay reservation was lost");
        }, (error: unknown) => { lostReservation = error; }).finally(() => renewals.delete(renewal));
        renewals.add(renewal);
      }, 10_000);
      (heartbeat as { unref?: () => void })?.unref?.();
      try {
        await options.emit(verified.envelope.event, verified.envelope.payload);
        clearHeartbeat(heartbeat);
        await Promise.allSettled([...renewals]);
        if (lostReservation) throw lostReservation;
        await verified.finalize();
        return verified.envelope;
      } catch (error) {
        clearHeartbeat(heartbeat);
        await Promise.allSettled([...renewals]);
        try { await verified.release(); } catch { /* Preserve the delivery failure. */ }
        throw error;
      }
    },
  };
}

export interface RuntimeWebhookTransport {
  send(request: {
    endpoint: string;
    body: string;
    headers: Readonly<Record<string, string>>;
    timeoutMs: number;
  }): Promise<{ status: number }>;
}

export function createFetchRuntimeWebhookTransport(
  fetcher: typeof fetch = globalThis.fetch,
): RuntimeWebhookTransport {
  if (!fetcher) throw new Error("A fetch implementation is required for webhook delivery");
  return {
    async send(request) {
      if (!Number.isSafeInteger(request.timeoutMs) || request.timeoutMs <= 0) throw new RangeError("Webhook timeout must be a positive safe integer");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), request.timeoutMs);
      try {
        const response = await fetcher(request.endpoint, {
          method: "POST",
          headers: request.headers,
          body: request.body,
          signal: controller.signal,
          redirect: "error",
        });
        return { status: response.status };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export interface WebhookDeliveryAttempt {
  attempt: number;
  endpoint: string;
  startedAt: number;
  status?: number;
  retryable: boolean;
  error?: string;
}

export interface WebhookDeliveryResult {
  deliveryId: string;
  delivered: boolean;
  deadLettered: boolean;
  attempts: readonly WebhookDeliveryAttempt[];
}

const MAX_WEBHOOK_RETRIES = 22;
const MAX_WEBHOOK_TIMEOUT_SECONDS = Math.floor(Number.MAX_SAFE_INTEGER / 1_000);

export function createRuntimeWebhookDispatcher(options: {
  definitions: readonly WebhookDefinition[];
  transport: RuntimeWebhookTransport;
  resolveSecrets(configurationKeys: readonly string[]): readonly string[];
  resolveEndpoints(configurationKey: string): readonly string[];
  deadLetter?(record: {
    definition: WebhookDefinition;
    event: string;
    payload: unknown;
    result: WebhookDeliveryResult;
  }): void | Promise<void>;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
}) {
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((milliseconds: number) =>
    new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  return {
    async dispatch(name: string, event: string, payload: unknown): Promise<WebhookDeliveryResult> {
      const definition = options.definitions.find((candidate) => candidate.name === name);
      if (!definition || definition.direction !== "sends" ||
        !definition.endpointConfigurationKey || definition.retries === undefined ||
        !definition.backoff || !definition.timeoutSeconds) {
        throw new Error(`Unknown or incomplete outbound webhook ${name}`);
      }
      if (!Number.isSafeInteger(definition.retries) || definition.retries < 0 || definition.retries > MAX_WEBHOOK_RETRIES ||
        !Number.isSafeInteger(definition.timeoutSeconds) || definition.timeoutSeconds < 0 || definition.timeoutSeconds > MAX_WEBHOOK_TIMEOUT_SECONDS) {
        throw new Error(`Outbound webhook ${name} has invalid retry or timeout bounds`);
      }
      const secrets = options.resolveSecrets(definition.secretConfigurationKeys);
      const endpoints = options.resolveEndpoints(definition.endpointConfigurationKey);
      if (!secrets[0]) throw new Error(`No signing secret configured for ${name}`);
      if (endpoints.length === 0) throw new Error(`No endpoint configured for ${name}`);
      for (const endpoint of endpoints) {
        let parsed: URL;
        try { parsed = new URL(endpoint); } catch { throw new Error(`Invalid endpoint configured for ${name}`); }
        if ((parsed.protocol !== "http:" && parsed.protocol !== "https:") || parsed.username || parsed.password) {
          throw new Error(`Invalid endpoint configured for ${name}`);
        }
      }
      const deliveryId = randomUUID();
      const signed = signWebhookRequest(definition, event, payload, secrets[0], {
        now: now(),
        deliveryId,
      });
      const attempts: WebhookDeliveryAttempt[] = [];
      const maximumAttempts = definition.retries + 1;
      for (let attempt = 1; attempt <= maximumAttempts; attempt += 1) {
        const endpoint = endpoints[(attempt - 1) % endpoints.length]!;
        const startedAt = now();
        try {
          const response = await options.transport.send({
            endpoint,
            body: signed.body,
            headers: signed.headers,
            timeoutMs: definition.timeoutSeconds * 1_000,
          });
          const delivered = response.status >= 200 && response.status < 300;
          const retryable = response.status === 408 || response.status === 429 || response.status >= 500;
          attempts.push({ attempt, endpoint, startedAt, status: response.status, retryable });
          if (delivered) return { deliveryId, delivered: true, deadLettered: false, attempts };
          if (!retryable) break;
        } catch (error) {
          attempts.push({
            attempt,
            endpoint,
            startedAt,
            retryable: true,
            error: error instanceof Error ? error.message : String(error),
          });
        }
        if (attempt < maximumAttempts) {
          const multiplier = definition.backoff === "exponential" ? 2 ** (attempt - 1) : 1;
          await sleep(1_000 * multiplier);
        }
      }
      const result: WebhookDeliveryResult = {
        deliveryId,
        delivered: false,
        deadLettered: Boolean(definition.deadLetter),
        attempts,
      };
      if (result.deadLettered) await options.deadLetter?.({ definition, event, payload, result });
      return result;
    },
  };
}
