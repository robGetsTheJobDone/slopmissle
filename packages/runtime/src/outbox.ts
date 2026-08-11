import { createRuntimeWorkRunner } from "./work-runner.js";

export interface RuntimeOutboxEvent {
  id: string;
  event: string;
  payload: unknown;
  occurredAt: string;
  attempt: number;
}

export interface RuntimeOutboxEnqueueOptions {
  id?: string;
  occurredAt?: Date;
  maxAttempts?: number;
}

export interface RuntimeOutboxWriter {
  enqueue(event: string, payload: unknown, options?: RuntimeOutboxEnqueueOptions): Promise<string>;
}

export interface RuntimeOutboxRegistration {
  unregister(): void | Promise<void>;
}

export interface RuntimeOutboxAdapter extends RuntimeOutboxWriter {
  register(events: readonly string[], deliver: (event: RuntimeOutboxEvent) => Promise<void>): RuntimeOutboxRegistration | Promise<RuntimeOutboxRegistration>;
  start(): void | Promise<void>;
  health(): { status: "healthy" | "degraded" | "unhealthy"; message?: string } | Promise<{ status: "healthy" | "degraded" | "unhealthy"; message?: string }>;
  drain(): void | Promise<void>;
  stop(): void | Promise<void>;
  redrive(id: string): Promise<boolean>;
}

export interface RuntimeOutboxEventRoute {
  name: string;
  workflows: readonly string[];
  subscriptions: readonly string[];
  webhooks: readonly string[];
  searchIndexes: readonly string[];
}

export interface RuntimeOutboxConsumers {
  workflow?(name: string, event: RuntimeOutboxEvent): void | Promise<void>;
  subscription?(name: string, event: RuntimeOutboxEvent): void | Promise<void>;
  webhook?(name: string, event: RuntimeOutboxEvent): void | Promise<void>;
  searchIndex?(name: string, event: RuntimeOutboxEvent): void | Promise<void>;
}

export interface RuntimeOutboxClaim {
  readonly event: RuntimeOutboxEvent;
  readonly lease?: import("./work-runner.js").RuntimeWorkLease;
  begin(): void | Promise<void>;
  succeed(): void | Promise<void>;
  fail(error: Error): void | Promise<void>;
  release(): void | Promise<void>;
}

export interface RuntimeOutboxWorkStore extends RuntimeOutboxWriter {
  claim(events: readonly string[], context: import("./work-runner.js").RuntimeWorkClaimContext): readonly RuntimeOutboxClaim[] | Promise<readonly RuntimeOutboxClaim[]>;
  redrive(id: string): Promise<boolean>;
}

export interface RuntimeOutboxWorkerOptions {
  name: string;
  pollIntervalMs?: number;
  batchSize?: number;
  maxConcurrency?: number;
  now?: () => number;
  onError?: (error: Error) => void;
}

export function createRuntimeOutboxWorker(
  store: RuntimeOutboxWorkStore,
  options: RuntimeOutboxWorkerOptions,
): RuntimeOutboxAdapter {
  const registrations = new Set<{
    events: Set<string>;
    deliver: (event: RuntimeOutboxEvent) => Promise<void>;
  }>();
  const handler = (event: string) => [...registrations]
    .find((registration) => registration.events.has(event));
  const runner = createRuntimeWorkRunner({
    name: options.name,
    source: {
      async claim(context) {
        const names = [...new Set([...registrations]
          .flatMap((registration) => [...registration.events]))];
        if (names.length === 0) return [];
        const claims = await store.claim(names, context);
        return claims.map((claim) => ({
          id: claim.event.id,
          ...(claim.lease ? { lease: claim.lease } : {}),
          async execute(signal: AbortSignal) {
            const registration = handler(claim.event.event);
            if (!registration || signal.aborted) { await claim.release(); return; }
            try {
              await claim.begin();
            } catch (error) {
              try { await claim.release(); } catch { /* Preserve the begin failure. */ }
              throw error;
            }
            try {
              await registration.deliver(claim.event);
            } catch {
              const failure = new Error("Outbox delivery failed");
              await claim.fail(failure);
              throw failure;
            }
            if (signal.aborted) { await claim.release(); return; }
            await claim.succeed();
          },
        }));
      },
    },
    ...(options.pollIntervalMs === undefined ? {} : { pollIntervalMs: options.pollIntervalMs }),
    ...(options.batchSize === undefined ? {} : { batchSize: options.batchSize }),
    ...(options.maxConcurrency === undefined ? {} : { maxConcurrency: options.maxConcurrency }),
    ...(options.now === undefined ? {} : { now: options.now }),
    ...(options.onError === undefined ? {} : { onError: options.onError }),
  });
  return {
    enqueue: (event, payload, enqueueOptions) => store.enqueue(event, payload, enqueueOptions),
    register(events, deliver) {
      if (events.length === 0 || events.some((event) => !event)) {
        throw new Error("Outbox registration requires non-empty event names");
      }
      const requested = new Set(events);
      if (requested.size !== events.length) throw new Error("Outbox registration contains duplicate events");
      if ([...registrations].some((registration) => [...requested].some((event) => registration.events.has(event)))) {
        throw new Error("Outbox event already has an active registration");
      }
      const registration = { events: requested, deliver };
      registrations.add(registration);
      runner.wake();
      return { unregister() { registrations.delete(registration); } };
    },
    start: () => runner.start(),
    health: () => runner.health(),
    drain: () => runner.drain(),
    stop: () => runner.stop(),
    redrive: (id) => store.redrive(id),
  };
}

export function createRuntimeOutboxParticipant(
  routes: readonly RuntimeOutboxEventRoute[],
  adapter: RuntimeOutboxAdapter,
  consumers: RuntimeOutboxConsumers,
): { name: string; start(): Promise<void>; health(): ReturnType<RuntimeOutboxAdapter["health"]>; drain(): Promise<void>; stop(): Promise<void> } {
  let registration: RuntimeOutboxRegistration | undefined;
  const byName = new Map(routes.map((route) => [route.name, route]));
  const deliver = async (event: RuntimeOutboxEvent): Promise<void> => {
    const route = byName.get(event.event);
    if (!route) throw new Error(`Unknown outbox event route: ${event.event}`);
    for (const workflow of route.workflows) {
      if (!consumers.workflow) throw new Error(`Missing outbox workflow consumer: ${workflow}`);
      await consumers.workflow(workflow, event);
    }
    for (const subscription of route.subscriptions) {
      if (!consumers.subscription) throw new Error(`Missing outbox subscription consumer: ${subscription}`);
      await consumers.subscription(subscription, event);
    }
    for (const webhook of route.webhooks) {
      if (!consumers.webhook) throw new Error(`Missing outbox webhook consumer: ${webhook}`);
      await consumers.webhook(webhook, event);
    }
    for (const index of route.searchIndexes) {
      if (!consumers.searchIndex) throw new Error(`Missing outbox search-index consumer: ${index}`);
      await consumers.searchIndex(index, event);
    }
  };
  return {
    name: "outbox",
    async start() {
      if (registration) return;
      registration = await adapter.register([...byName.keys()], deliver);
      try {
        await adapter.start();
      } catch (error) {
        try { await registration.unregister(); } catch { /* Preserve the adapter start failure. */ }
        finally { registration = undefined; }
        throw error;
      }
    },
    health: () => adapter.health(),
    async drain() { await adapter.drain(); },
    async stop() {
      let failure: unknown;
      try { await adapter.stop(); } catch (error) { failure = error; }
      if (registration) {
        try {
          await registration.unregister();
          registration = undefined;
        } catch (error) { failure ??= error; }
      }
      if (failure) throw failure;
    },
  };
}
