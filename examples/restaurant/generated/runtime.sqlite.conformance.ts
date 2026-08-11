// Generated from a target-specific runtime assembly. Do not edit.
import {
  runAdapterConformanceChecks,
  type AdapterConformanceReport,
  type RuntimeDiagnosticObserver,

} from "@slopmissle/runtime";
import {
  bootstrapRuntime,
  type RuntimeBootstrapInput,
  type RuntimeIntegrationAdapters,
  type RuntimePersistenceAdapter,
} from "./runtime.sqlite.bootstrap.js";

export interface AdapterConformanceProbes {
  persistence: {
    "query"(adapter: RuntimePersistenceAdapter): void | Promise<void>;
    "transaction"(adapter: RuntimePersistenceAdapter): void | Promise<void>;
    "update"(adapter: RuntimePersistenceAdapter): void | Promise<void>;
  };
  integrations: {
    "NotificationGateway": {
      "notifyRestaurantSubscribers"(
        adapter: RuntimeIntegrationAdapters["NotificationGateway"],
        configuration: string,
      ): void | Promise<void>;
    };
  };

}

export async function runAdapterConformance(
  candidate: unknown,
  probes: AdapterConformanceProbes,
  diagnostics?: RuntimeDiagnosticObserver,
): Promise<AdapterConformanceReport> {
  const runtime: RuntimeBootstrapInput = bootstrapRuntime(candidate);
  return runAdapterConformanceChecks("Local", [
    {
      kind: "persistence" as const,
      adapter: "PrimaryStore",
      operation: "query",
      run: () => probes.persistence["query"](runtime.adapters.persistence),
    },
    {
      kind: "persistence" as const,
      adapter: "PrimaryStore",
      operation: "transaction",
      run: () => probes.persistence["transaction"](runtime.adapters.persistence),
    },
    {
      kind: "persistence" as const,
      adapter: "PrimaryStore",
      operation: "update",
      run: () => probes.persistence["update"](runtime.adapters.persistence),
    },
    {
      kind: "integration" as const,
      adapter: "NotificationGateway",
      operation: "notifyRestaurantSubscribers",
      run: () => probes.integrations["NotificationGateway"]["notifyRestaurantSubscribers"](
        runtime.adapters.integrations["NotificationGateway"],
        runtime.configuration["NOTIFICATION_ENDPOINT"],
      ),
    },
  ], diagnostics);
}
