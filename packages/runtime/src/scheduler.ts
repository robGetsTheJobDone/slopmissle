import { latestScheduleOccurrence, nextScheduleOccurrence, validateScheduleTiming } from "@slopmissle/ir";
import { createRuntimeWorkRunner, type RuntimeWorkClaimContext, type RuntimeWorkLease } from "./work-runner.js";
import type { RuntimeDiagnosticObserver, RuntimeLifecycleAdapter, RuntimeLifecycleParticipant } from "./index.js";

function schedulerErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  const message = String(error);
  return message.length > 0 ? message : "Unknown adapter conformance failure";
}

export interface RuntimeScheduleDefinition {
  id: string;
  name: string;
  timing: "cron" | "interval";
  expression: string;
  timezone: string;
  missedRuns: "skip" | "latest" | "all";
  overlap: "skip" | "queue";
  workflowId: string;
  jobs: readonly string[];
  failurePolicy: "halt" | "continue";
}

export interface RuntimeScheduleOccurrence {
  occurrenceId: string;
  firedAt: string;
}

export interface RuntimeScheduleRegistration {
  unregister(): void | Promise<void>;
}

export interface RuntimeSchedulerAdapter extends RuntimeLifecycleAdapter {
  register(
    schedule: RuntimeScheduleDefinition,
    fire: (occurrence: RuntimeScheduleOccurrence) => Promise<void>,
  ): RuntimeScheduleRegistration | Promise<RuntimeScheduleRegistration>;
}

export interface RuntimeSchedulerWorkCompletion {
  occurrenceDueAt: number;
  completedAt: number;
  nextRunAt: number;
  status: "succeeded" | "failed";
  error?: string;
}

export interface RuntimeSchedulerWorkClaim {
  readonly scheduleId: string;
  readonly dueAt: number;
  readonly lease?: RuntimeWorkLease;
  begin(occurrenceId: string, occurrenceDueAt: number): void | Promise<void>;
  complete(completion: RuntimeSchedulerWorkCompletion): void | Promise<void>;
  skip(nextRunAt: number, skippedAt: number): void | Promise<void>;
  release(): void | Promise<void>;
}

export interface RuntimeSchedulerWorkStore {
  upsert(schedule: RuntimeScheduleDefinition, nextRunAt: number): void | Promise<void>;
  claim(scheduleIds: readonly string[], context: RuntimeWorkClaimContext): readonly RuntimeSchedulerWorkClaim[] | Promise<readonly RuntimeSchedulerWorkClaim[]>;
}

export interface RuntimeDurableSchedulerOptions {
  name: string;
  pollIntervalMs?: number;
  batchSize?: number;
  maxConcurrency?: number;
  now?: () => Date;
  onError?: (error: Error) => void;
}

export function createRuntimeDurableSchedulerAdapter(
  store: RuntimeSchedulerWorkStore,
  options: RuntimeDurableSchedulerOptions,
): RuntimeSchedulerAdapter {
  const now = options.now ?? (() => new Date());
  const registrations = new Map<string, {
    schedule: RuntimeScheduleDefinition;
    fire: (occurrence: RuntimeScheduleOccurrence) => Promise<void>;
    active: boolean;
  }>();
  const runner = createRuntimeWorkRunner({
    name: options.name,
    source: {
      async claim(context) {
        const ids = [...registrations.entries()].filter(([, registration]) => registration.active).map(([id]) => id);
        if (ids.length === 0) return [];
        const claims = await store.claim(ids, context);
        return claims.map((claim) => ({
          id: claim.scheduleId,
          ...(claim.lease ? { lease: claim.lease } : {}),
          async execute(signal: AbortSignal) {
            const registration = registrations.get(claim.scheduleId);
            if (!registration?.active || signal.aborted) { await claim.release(); return; }
            const schedule = registration.schedule;
            const claimedDue = new Date(claim.dueAt);
            const current = now();
            const hasAdditionalDueOccurrence = nextRuntimeScheduleDate(schedule, claimedDue).getTime() <= current.getTime();
            if (hasAdditionalDueOccurrence && schedule.missedRuns === "skip") {
              await claim.skip(nextRuntimeScheduleDate(schedule, current).getTime(), current.getTime());
              return;
            }
            const occurrenceDue = hasAdditionalDueOccurrence && schedule.missedRuns === "latest"
              ? latestRuntimeScheduleDate(schedule, claimedDue, current)
              : claimedDue;
            const occurrenceId = `${claim.scheduleId}:${occurrenceDue.toISOString()}`;
            await claim.begin(occurrenceId, occurrenceDue.getTime());
            let callbackError: unknown;
            try {
              await registration.fire({ occurrenceId, firedAt: occurrenceDue.toISOString() });
            } catch (error) {
              callbackError = error;
            }
            const completedAt = now();
            const nextRunAt = nextRuntimeScheduleDate(
              schedule,
              schedule.overlap === "skip" ? completedAt : occurrenceDue,
            );
            await claim.complete({
              occurrenceDueAt: occurrenceDue.getTime(),
              completedAt: completedAt.getTime(),
              nextRunAt: nextRunAt.getTime(),
              status: callbackError === undefined ? "succeeded" : "failed",
              ...(callbackError === undefined ? {} : { error: schedulerErrorMessage(callbackError) }),
            });
            if (callbackError !== undefined) throw callbackError;
          },
        }));
      },
    },
    ...(options.pollIntervalMs === undefined ? {} : { pollIntervalMs: options.pollIntervalMs }),
    ...(options.batchSize === undefined ? {} : { batchSize: options.batchSize }),
    ...(options.maxConcurrency === undefined ? {} : { maxConcurrency: options.maxConcurrency }),
    now: () => now().getTime(),
    ...(options.onError === undefined ? {} : { onError: options.onError }),
  });
  return {
    async register(schedule, fire) {
      if (registrations.has(schedule.id)) throw new Error(`Duplicate durable scheduler registration: ${schedule.id}`);
      validateScheduleTiming(schedule);
      await store.upsert(schedule, nextRuntimeScheduleDate(schedule, now()).getTime());
      const registration = { schedule, fire, active: true };
      registrations.set(schedule.id, registration);
      runner.wake();
      return { unregister() { registration.active = false; registrations.delete(schedule.id); } };
    },
    start: () => runner.start(),
    health: () => runner.health(),
    drain: () => runner.drain(),
    stop: () => runner.stop(),
  };
}

export interface InProcessSchedulerOptions {
  now?: () => Date;
  setTimer?: (callback: () => void, delayMs: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  onError?: (error: unknown, schedule: RuntimeScheduleDefinition) => void;
}

export function nextRuntimeScheduleDate(
  schedule: Pick<RuntimeScheduleDefinition, "timing" | "expression"> & Partial<Pick<RuntimeScheduleDefinition, "timezone">>,
  after: Date,
): Date {
  return nextScheduleOccurrence(schedule, after);
}

export function latestRuntimeScheduleDate(
  schedule: Pick<RuntimeScheduleDefinition, "timing" | "expression"> & Partial<Pick<RuntimeScheduleDefinition, "timezone">>,
  first: Date,
  through: Date,
): Date {
  return latestScheduleOccurrence(schedule, first, through);
}

export function createInProcessSchedulerAdapter(
  options: InProcessSchedulerOptions = {},
): RuntimeSchedulerAdapter {
  type SchedulerEntry = {
    schedule: RuntimeScheduleDefinition;
    fire: (occurrence: RuntimeScheduleOccurrence) => Promise<void>;
    timer?: unknown;
    active: boolean;
    nextDue?: Date;
  };
  const now = options.now ?? (() => new Date());
  const setTimer = options.setTimer ?? ((callback, delayMs) => setTimeout(callback, delayMs));
  const clearTimer = options.clearTimer ?? ((timer) => clearTimeout(timer as ReturnType<typeof setTimeout>));
  const entries = new Map<string, SchedulerEntry>();
  const inFlight = new Set<Promise<void>>();
  let running = false;
  let lastError: string | undefined;
  let sequence = 0;

  const scheduleNext = (entry: SchedulerEntry): void => {
    if (!running || !entry.active) return;
    const reference = now();
    const due = entry.nextDue ?? nextRuntimeScheduleDate(entry.schedule, reference);
    entry.nextDue = due;
    entry.timer = setTimer(() => {
      entry.timer = undefined;
      if (!running || !entry.active) return;
      const firedAtDate = now();
      const missed = nextRuntimeScheduleDate(entry.schedule, due).getTime() <= firedAtDate.getTime();
      if (missed && entry.schedule.missedRuns === "skip") {
        entry.nextDue = nextRuntimeScheduleDate(entry.schedule, firedAtDate);
        scheduleNext(entry);
        return;
      }
      const occurrenceDue = missed && entry.schedule.missedRuns === "latest"
        ? latestScheduleOccurrence(entry.schedule, due, firedAtDate)
        : due;
      const firedAt = occurrenceDue.toISOString();
      const pending = Promise.resolve().then(() => entry.fire({
        occurrenceId: `${entry.schedule.id}:${firedAt}:${++sequence}`,
        firedAt,
      }));
      inFlight.add(pending);
      void pending
        .catch((error) => {
          lastError = schedulerErrorMessage(error);
          try { options.onError?.(error, entry.schedule); } catch { /* Scheduler diagnostics must not interrupt rescheduling. */ }
        })
        .finally(() => {
          inFlight.delete(pending);
          entry.nextDue = nextRuntimeScheduleDate(
            entry.schedule,
            entry.schedule.overlap === "skip" ? now() : occurrenceDue,
          );
          scheduleNext(entry);
        });
    }, Math.max(0, due.getTime() - reference.getTime()));
  };
  const clearScheduledTimers = (): void => {
    for (const entry of entries.values()) {
      if (entry.timer !== undefined) clearTimer(entry.timer);
      entry.timer = undefined;
    }
  };

  return {
    register(schedule, fire) {
      if (entries.has(schedule.id)) throw new Error(`Duplicate scheduler registration: ${schedule.id}`);
      validateScheduleTiming(schedule);
      const entry: SchedulerEntry = { schedule, fire, active: true };
      entries.set(schedule.id, entry);
      if (running) scheduleNext(entry);
      return {
        unregister() {
          entry.active = false;
          if (entry.timer !== undefined) clearTimer(entry.timer);
          entries.delete(schedule.id);
        },
      };
    },
    start() {
      if (running) return;
      running = true;
      lastError = undefined;
      for (const entry of entries.values()) scheduleNext(entry);
    },
    health() {
      return lastError
        ? { status: "degraded", message: lastError }
        : { status: "healthy" };
    },
    async drain() {
      running = false;
      clearScheduledTimers();
      await Promise.allSettled([...inFlight]);
    },
    async stop() {
      running = false;
      clearScheduledTimers();
      await Promise.allSettled([...inFlight]);
    },
  };
}

export interface RuntimeScheduledJobInput extends RuntimeScheduleOccurrence {
  scheduleId: string;
  scheduleName: string;
  workflowId: string;
  idempotencyKey: string;
}

export interface RuntimeScheduledJobDispatcher {
  dispatch(job: string, input: RuntimeScheduledJobInput): void | Promise<void>;
}

export function createRuntimeSchedulerParticipant(
  schedules: readonly RuntimeScheduleDefinition[],
  adapter: RuntimeSchedulerAdapter,
  dispatcher: RuntimeScheduledJobDispatcher,
  diagnostics?: RuntimeDiagnosticObserver,
): RuntimeLifecycleParticipant {
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const schedule of schedules) {
    if (ids.has(schedule.id)) throw new Error(`Duplicate runtime schedule id: ${schedule.id}`);
    if (names.has(schedule.name)) throw new Error(`Duplicate runtime schedule name: ${schedule.name}`);
    if (schedule.jobs.length === 0) throw new Error(`Runtime schedule ${schedule.id} has no workflow jobs`);
    ids.add(schedule.id);
    names.add(schedule.name);
  }

  let registrations: RuntimeScheduleRegistration[] = [];
  let accepting = false;
  const inFlight = new Set<Promise<void>>();
  const unregisterAll = async (): Promise<void> => {
    const failures: unknown[] = [];
    const failedRegistrations: RuntimeScheduleRegistration[] = [];
    for (const registration of [...registrations].reverse()) {
      try {
        await registration.unregister();
      } catch (error) {
        failures.push(error);
        failedRegistrations.unshift(registration);
      }
    }
    registrations = failedRegistrations;
    if (failures[0]) throw failures[0];
  };
  const dispatch = async (
    schedule: RuntimeScheduleDefinition,
    occurrence: RuntimeScheduleOccurrence,
  ): Promise<void> => {
    if (!accepting) return;
    if (!occurrence.occurrenceId || !occurrence.firedAt || Number.isNaN(Date.parse(occurrence.firedAt))) {
      throw new Error(`Scheduler adapter produced an invalid occurrence for ${schedule.id}`);
    }
    const input: RuntimeScheduledJobInput = {
      ...occurrence,
      scheduleId: schedule.id,
      scheduleName: schedule.name,
      workflowId: schedule.workflowId,
      idempotencyKey: occurrence.occurrenceId,
    };
    const work = async () => {
      for (const job of schedule.jobs) {
        try {
          await dispatcher.dispatch(job, input);
        } catch (error) {
          diagnostics?.event({
            kind: "operation",
            subject: "scheduler.job",
            status: "failed",
            message: schedulerErrorMessage(error),
            attributes: { schedule: schedule.name, workflow: schedule.workflowId, job },
          });
          if (schedule.failurePolicy === "halt") throw error;
        }
      }
    };
    return diagnostics
      ? diagnostics.asyncSpan({
          kind: "operation",
          subject: "scheduler.fire",
          attributes: { schedule: schedule.name, workflow: schedule.workflowId, occurrence: occurrence.occurrenceId },
        }, work)
      : work();
  };
  const fire = (schedule: RuntimeScheduleDefinition, occurrence: RuntimeScheduleOccurrence): Promise<void> => {
    const pending = dispatch(schedule, occurrence);
    inFlight.add(pending);
    void pending.finally(() => inFlight.delete(pending)).catch(() => undefined);
    return pending;
  };

  return {
    name: "scheduler",
    async start() {
      accepting = false;
      if (registrations.length > 0) await unregisterAll();
      try {
        for (const schedule of schedules) {
          registrations.push(await adapter.register(schedule, (occurrence) => fire(schedule, occurrence)));
        }
        await adapter.start();
        accepting = true;
      } catch (error) {
        try { await unregisterAll(); } catch { /* preserve the start failure */ }
        throw error;
      }
    },
    health: () => adapter.health(),
    async drain() {
      accepting = false;
      await adapter.drain();
      await Promise.allSettled([...inFlight]);
    },
    async stop() {
      accepting = false;
      let stopError: unknown;
      try { await adapter.stop(); } catch (error) { stopError = error; }
      try { await unregisterAll(); } catch (error) { stopError ??= error; }
      if (stopError) throw stopError;
    },
  };
}

