// Generated from a target-specific runtime assembly. Do not edit.
import {

  createRuntimeLifecycleController,
  createRuntimeSchedulerParticipant,
  type RuntimeDiagnosticObserver,
  type RuntimeLifecycleAdapter,
  type RuntimeLifecycleController,
  type RuntimeLifecycleParticipant,
  type RuntimeScheduledJobInput,
} from "@slopmissle/runtime";

import {
  composeApplicationRuntime,
  type RuntimePlatformServices,
} from "./runtime.sqlite.composition.js";

export interface ApplicationLifecycleAdapters {
  persistence: RuntimeLifecycleAdapter;
  integrations: {
    "NotificationGateway": RuntimeLifecycleAdapter;
  };
  platform: RuntimeLifecycleAdapter;
  workers?: readonly RuntimeLifecycleParticipant[];
}

export interface ApplicationRuntimeHost {
  runtime: ReturnType<typeof composeApplicationRuntime>;
  lifecycle: RuntimeLifecycleController;
}

export type ApplicationScheduledJobName = never;
export type ApplicationScheduledJobHandlers = {
  [TJob in ApplicationScheduledJobName]: (input: RuntimeScheduledJobInput) => void | Promise<void>;
};

export function createApplicationRuntimeHost(
  candidate: unknown,
  services: RuntimePlatformServices,
  lifecycle: ApplicationLifecycleAdapters,
  diagnostics?: RuntimeDiagnosticObserver,
): ApplicationRuntimeHost {
  const runtime = composeApplicationRuntime(candidate, services, diagnostics);


  const controller = createRuntimeLifecycleController("Local", [
    {
      name: "persistence:PrimaryStore",
      start: () => lifecycle.persistence.start(),
      health: () => lifecycle.persistence.health(),
      drain: () => lifecycle.persistence.drain(),
      stop: () => lifecycle.persistence.stop(),
    },
    {
      name: "integration:NotificationGateway",
      start: () => lifecycle.integrations["NotificationGateway"].start(),
      health: () => lifecycle.integrations["NotificationGateway"].health(),
      drain: () => lifecycle.integrations["NotificationGateway"].drain(),
      stop: () => lifecycle.integrations["NotificationGateway"].stop(),
    },
    {
      name: "platform",
      start: () => lifecycle.platform.start(),
      health: () => lifecycle.platform.health(),
      drain: () => lifecycle.platform.drain(),
      stop: () => lifecycle.platform.stop(),
    },
    ...(lifecycle.workers ?? []),

  ], diagnostics);
  return { runtime, lifecycle: controller };
}
