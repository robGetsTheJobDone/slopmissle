// Generated transport adapter conformance harness. Do not edit.
import {
  runAdapterConformanceChecks,
  type AdapterConformanceReport,
  type RuntimeDiagnosticObserver,
} from "@slopmissle/runtime";
import type { ApplicationEntrypoints } from "./runtime.sqlite.entrypoints.js";
import {
  createApplicationTransportDispatcher,
  runtimeTransportManifest,
  type ApplicationTransportAdapter,
  type ApplicationTransportInvocation,
} from "./runtime.sqlite.transport.js";

export interface ApplicationTransportConformanceDriver<TBinding> {
  invoke(
    binding: TBinding,
    invocation: ApplicationTransportInvocation,
  ): Promise<unknown>;
}

export interface ApplicationTransportConformanceTarget<TBinding> {
  adapter: ApplicationTransportAdapter<TBinding>;
  driver: ApplicationTransportConformanceDriver<TBinding>;
}

interface ReceivedInvocation {
  kind: "query" | "action" | "job";
  name: string;
  request: unknown;
}

function containsValue(actual: unknown, expected: unknown): boolean {
  if (typeof expected !== "object" || expected === null) {
    return Object.is(actual, expected);
  }
  if (Array.isArray(expected)) {
    return Array.isArray(actual) &&
      actual.length === expected.length &&
      expected.every((value, index) => containsValue(actual[index], value));
  }
  if (typeof actual !== "object" || actual === null || Array.isArray(actual)) {
    return false;
  }
  const actualRecord = actual as Record<string, unknown>;
  return Object.entries(expected).every(
    ([key, value]) => containsValue(actualRecord[key], value),
  );
}

async function expectRejection(work: () => Promise<unknown>): Promise<void> {
  let rejected = false;
  try {
    await work();
  } catch {
    rejected = true;
  }
  if (!rejected) throw new Error("Transport adapter did not propagate dispatch failure");
}

export async function runApplicationTransportConformance<TBinding>(
  target: ApplicationTransportConformanceTarget<TBinding>,
  diagnostics?: RuntimeDiagnosticObserver,
): Promise<AdapterConformanceReport> {
  const received: ReceivedInvocation[] = [];
  const entrypoints = {
    queries: {
      "SearchRestaurants": async (request: unknown) => {
        const input = (request as { input?: Record<string, unknown> }).input;
        if (input?.transportProbeFailure === true) {
          throw new Error("transport-probe-failure");
        }
        received.push({ kind: "query", name: "SearchRestaurants", request });
        return { transportProbe: "query.SearchRestaurants" };
      },
    },
    actions: {
      "ToggleRestaurantActive": async (request: unknown) => {
        const input = (request as { input?: Record<string, unknown> }).input;
        if (input?.transportProbeFailure === true) {
          throw new Error("transport-probe-failure");
        }
        received.push({ kind: "action", name: "ToggleRestaurantActive", request });
        return { transportProbe: "action.ToggleRestaurantActive" };
      },
    },
    jobs: {
      "AuditRestaurantStatus": async (request: unknown) => {
        const input = (request as { input?: Record<string, unknown> }).input;
        if (input?.transportProbeFailure === true) {
          throw new Error("transport-probe-failure");
        }
        received.push({ kind: "job", name: "AuditRestaurantStatus", request });
        return undefined;
      },
      "NotifyRestaurantSubscribers": async (request: unknown) => {
        const input = (request as { input?: Record<string, unknown> }).input;
        if (input?.transportProbeFailure === true) {
          throw new Error("transport-probe-failure");
        }
        received.push({ kind: "job", name: "NotifyRestaurantSubscribers", request });
        return undefined;
      },
    },
  } as unknown as ApplicationEntrypoints;
  const dispatcher = createApplicationTransportDispatcher(entrypoints, {
    validate: false,
  });
  let binding: TBinding | undefined;
  const requireBinding = (): TBinding => {
    if (binding === undefined) throw new Error("Transport adapter is not bound");
    return binding;
  };
  return runAdapterConformanceChecks(runtimeTransportManifest.target, [
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "bind",
      run: async () => {
        binding = await target.adapter.bind({
          manifest: runtimeTransportManifest,
          dispatcher,
        });
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "query.SearchRestaurants",
      run: async () => {
        const request = {
          input: { transportProbe: "query.SearchRestaurants" },
          principal: { id: "transport-conformance", roles: [] },
          context: { correlationId: "transport:query.SearchRestaurants" },
          control: { idempotencyKey: "transport:query.SearchRestaurants" },
        };
        const before = received.length;
        const result = await target.driver.invoke(requireBinding(), {
          kind: "query",
          name: "SearchRestaurants",
          request,
        } as unknown as ApplicationTransportInvocation);
        const call = received[before];
        if (!call || call.kind !== "query" || call.name !== "SearchRestaurants") {
          throw new Error("Transport adapter did not dispatch query.SearchRestaurants");
        }
        if (!containsValue(call.request, request)) {
          throw new Error("Transport adapter changed request envelope for query.SearchRestaurants");
        }
        if (JSON.stringify(result) !== JSON.stringify({"transportProbe":"query.SearchRestaurants"})) {
          throw new Error("Transport adapter changed result for query.SearchRestaurants");
        }
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "action.ToggleRestaurantActive",
      run: async () => {
        const request = {
          input: { transportProbe: "action.ToggleRestaurantActive" },
          principal: { id: "transport-conformance", roles: [] },
          context: { correlationId: "transport:action.ToggleRestaurantActive" },
          control: { idempotencyKey: "transport:action.ToggleRestaurantActive" },
        };
        const before = received.length;
        const result = await target.driver.invoke(requireBinding(), {
          kind: "action",
          name: "ToggleRestaurantActive",
          request,
        } as unknown as ApplicationTransportInvocation);
        const call = received[before];
        if (!call || call.kind !== "action" || call.name !== "ToggleRestaurantActive") {
          throw new Error("Transport adapter did not dispatch action.ToggleRestaurantActive");
        }
        if (!containsValue(call.request, request)) {
          throw new Error("Transport adapter changed request envelope for action.ToggleRestaurantActive");
        }
        if (JSON.stringify(result) !== JSON.stringify({"transportProbe":"action.ToggleRestaurantActive"})) {
          throw new Error("Transport adapter changed result for action.ToggleRestaurantActive");
        }
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "job.AuditRestaurantStatus",
      run: async () => {
        const request = {
          input: { transportProbe: "job.AuditRestaurantStatus" },
          principal: { id: "transport-conformance", roles: [] },
          context: { correlationId: "transport:job.AuditRestaurantStatus" },
          control: { idempotencyKey: "transport:job.AuditRestaurantStatus" },
        };
        const before = received.length;
        const result = await target.driver.invoke(requireBinding(), {
          kind: "job",
          name: "AuditRestaurantStatus",
          request,
        } as unknown as ApplicationTransportInvocation);
        const call = received[before];
        if (!call || call.kind !== "job" || call.name !== "AuditRestaurantStatus") {
          throw new Error("Transport adapter did not dispatch job.AuditRestaurantStatus");
        }
        if (!containsValue(call.request, request)) {
          throw new Error("Transport adapter changed request envelope for job.AuditRestaurantStatus");
        }
        if (JSON.stringify(result) !== JSON.stringify(undefined)) {
          throw new Error("Transport adapter changed result for job.AuditRestaurantStatus");
        }
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "job.NotifyRestaurantSubscribers",
      run: async () => {
        const request = {
          input: { transportProbe: "job.NotifyRestaurantSubscribers" },
          principal: { id: "transport-conformance", roles: [] },
          context: { correlationId: "transport:job.NotifyRestaurantSubscribers" },
          control: { idempotencyKey: "transport:job.NotifyRestaurantSubscribers" },
        };
        const before = received.length;
        const result = await target.driver.invoke(requireBinding(), {
          kind: "job",
          name: "NotifyRestaurantSubscribers",
          request,
        } as unknown as ApplicationTransportInvocation);
        const call = received[before];
        if (!call || call.kind !== "job" || call.name !== "NotifyRestaurantSubscribers") {
          throw new Error("Transport adapter did not dispatch job.NotifyRestaurantSubscribers");
        }
        if (!containsValue(call.request, request)) {
          throw new Error("Transport adapter changed request envelope for job.NotifyRestaurantSubscribers");
        }
        if (JSON.stringify(result) !== JSON.stringify(undefined)) {
          throw new Error("Transport adapter changed result for job.NotifyRestaurantSubscribers");
        }
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "failure",
      run: async () => {
        await expectRejection(() => target.driver.invoke(requireBinding(), {
          kind: "query",
          name: "SearchRestaurants",
          request: { input: { transportProbeFailure: true } },
        } as unknown as ApplicationTransportInvocation));
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "unknown-entrypoint",
      run: async () => {
        await expectRejection(() => target.driver.invoke(requireBinding(), {
          kind: "query",
          name: "MissingEntrypoint",
          request: { input: {} },
        } as unknown as ApplicationTransportInvocation));
      },
    },
    {
      kind: "transport" as const,
      adapter: target.adapter.name,
      operation: "unbind",
      run: async () => {
        if (target.adapter.unbind) await target.adapter.unbind(requireBinding());
      },
    },
  ], diagnostics);
}
