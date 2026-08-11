// Generated from a target-specific runtime assembly. Do not edit.
import {
  createKeyValueRuntime,
  createKeyValueRuntimeIdempotencyCoordinator,
  createRuntimeLifecycleController,
  createRuntimeSchedulerParticipant,
  type RuntimeDiagnosticObserver,
  type RuntimeLifecycleAdapter,
  type RuntimeLifecycleController,
  type RuntimeLifecycleParticipant,
  type RuntimeScheduledJobInput,
} from "@slopmissle/runtime";
import { bootstrapRuntime } from "./runtime.bootstrap.js";
import {
  composeApplicationRuntime,
  type RuntimePlatformServices,
} from "./runtime.composition.js";

export interface ApplicationLifecycleAdapters {
  persistence: RuntimeLifecycleAdapter;
  integrations: {

  };
  platform: RuntimeLifecycleAdapter;
  workers?: readonly RuntimeLifecycleParticipant[];
}

export interface ApplicationRuntimeHost {
  runtime: ReturnType<typeof composeApplicationRuntime>;
  lifecycle: RuntimeLifecycleController;
}

export type ApplicationScheduledJobName = "SweepExpired";
export type ApplicationScheduledJobHandlers = {
  [TJob in ApplicationScheduledJobName]: (input: RuntimeScheduledJobInput) => void | Promise<void>;
};

export function createApplicationRuntimeHost(
  candidate: unknown,
  services: RuntimePlatformServices,
  lifecycle: ApplicationLifecycleAdapters,
  scheduledJobs: ApplicationScheduledJobHandlers,
  diagnostics?: RuntimeDiagnosticObserver,
): ApplicationRuntimeHost {
  const runtime = composeApplicationRuntime(candidate, services, diagnostics);
  const bootstrapped = bootstrapRuntime(candidate);
  const scheduledIdempotency0 = createKeyValueRuntimeIdempotencyCoordinator(
    createKeyValueRuntime(
      {
  "id": "key-value-store.runtime-state",
  "kind": "keyValueStore",
  "name": "RuntimeState",
  "namespaces": [
    "scheduled"
  ],
  "durability": "recoverable",
  "operations": [
    "get",
    "set",
    "delete",
    "setIfAbsent",
    "compareAndSet",
    "increment",
    "ttl"
  ]
},
      bootstrapped.adapters.keyValues["RuntimeState"],
    ),
    { namespace: "scheduled", retentionMs: 604800000 },
  );
  const controller = createRuntimeLifecycleController("Production", [
    {
      name: "persistence:MainStore",
      start: () => lifecycle.persistence.start(),
      health: () => lifecycle.persistence.health(),
      drain: () => lifecycle.persistence.drain(),
      stop: () => lifecycle.persistence.stop(),
    },

    {
      name: "platform",
      start: () => lifecycle.platform.start(),
      health: () => lifecycle.platform.health(),
      drain: () => lifecycle.platform.drain(),
      stop: () => lifecycle.platform.stop(),
    },
    ...(lifecycle.workers ?? []),
    createRuntimeSchedulerParticipant(
      [
  {
    "id": "schedule.every-hour",
    "name": "EveryHour",
    "timing": "cron",
    "expression": "0 * * * *",
    "timezone": "America/Sao_Paulo",
    "missedRuns": "latest",
    "overlap": "skip",
    "workflowId": "workflow.expiry-sweep",
    "jobs": [
      "SweepExpired"
    ],
    "failurePolicy": "halt"
  }
],
      bootstrapped.adapters.scheduler,
      {
        dispatch: (job, input) => {
          const handler = scheduledJobs[job as ApplicationScheduledJobName];
          if (!handler) throw new Error(`Missing scheduled job handler: ${job}`);
          const execute = () => Promise.resolve(handler(input));
          if (job === "SweepExpired") return scheduledIdempotency0.execute(
            { kind: "job", name: job },
            input.idempotencyKey,
            execute,
            { retentionMs: 604800000 },
          );
          return execute();
        },
      },
      diagnostics,
    ),
  ], diagnostics);
  return { runtime, lifecycle: controller };
}
