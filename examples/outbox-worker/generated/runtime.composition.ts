// Generated from a target-specific runtime assembly. Do not edit.
import { applicationAuthorization, type ApplicationRuntime, type AuthorizationContext, type Principal } from "./application.js";
import { createAuthorizationEngineFromManifest, createQueryResultCacheRuntime, createRuntimeAudit, type AuditDefinition, type AuthorizationManifest, type QueryCacheAdapter, type QueryCacheManifest, type RuntimeAuditSink, type RuntimeDiagnosticObserver } from "@slopmissle/runtime";
import {
  bootstrapRuntime,
  type RuntimeIntegrationAdapters,
} from "./runtime.bootstrap.js";

export interface RuntimePlatformServices {
  authorize(principal: Principal, capability: string): Promise<void>;
  authorizeResource?(principal: Principal, permission: string, resource: Record<string, unknown>, context?: AuthorizationContext): Promise<void>;
  loadAuthorizationResource?(entity: string, key: unknown): Promise<Record<string, unknown>>;
  emit<TEvent extends object>(event: string, payload: TEvent): Promise<void>;
  aggregate(operation: string, value: unknown): unknown;
  audit?: RuntimeAuditSink;
  auditContext?(): { correlationId?: string } | undefined;
}

function requireService(
  services: RuntimePlatformServices,
  name: keyof RuntimePlatformServices,
): void {
  if (typeof services?.[name] !== "function") {
    throw new Error(`Missing runtime platform service: ${String(name)}`);
  }
}

export function composeApplicationRuntime(
  candidate: unknown,
  services: RuntimePlatformServices,
  diagnostics?: RuntimeDiagnosticObserver,
): ApplicationRuntime {
  const runtime = bootstrapRuntime(candidate);
  const authorizationEngine = createAuthorizationEngineFromManifest(
    applicationAuthorization as unknown as AuthorizationManifest,
  );
  requireService(services, "authorize");

  requireService(services, "aggregate");

  const integrations = runtime.adapters.integrations as unknown as Record<
    string,
    Record<string, (input: unknown) => Promise<unknown>>
  >;

  const audit = createRuntimeAudit({
    definitions: [] as AuditDefinition[],
    sink: services.audit ?? { atomicity: "transactional", append: () => { throw new Error("Audit sink is unavailable"); } },
    ...(services.auditContext ? { context: services.auditContext } : {}),
  });
  const observeAsync = <TResult>(
    subject: string,
    attributes: Record<string, string | number | boolean>,
    work: () => Promise<TResult>,
  ): Promise<TResult> =>
    diagnostics
      ? diagnostics.asyncSpan({ kind: "operation", subject, attributes }, work)
      : work();
  const observeSync = <TResult>(
    subject: string,
    attributes: Record<string, string | number | boolean>,
    work: () => TResult,
  ): TResult =>
    diagnostics
      ? diagnostics.syncSpan({ kind: "operation", subject, attributes }, work)
      : work();

  const composed: ApplicationRuntime = {
    audit(invocation, authorize, mutate) {
      return observeAsync(
        "platform.audit",
        { operation: "audit", policy: invocation.policy, action: invocation.action },
        () => audit.execute(invocation, authorize, mutate),
      );
    },
    authorize(principal, capability) {
      return observeAsync(
        "platform.authorize",
        { operation: "authorize", capability },
        () => services.authorize(principal, capability),
      );
    },
    authorizeResource(principal, permission, resource, context) {
      return observeAsync(
        "platform.authorizeResource",
        { operation: "authorizeResource", permission },
        async () => {
          if (services.authorizeResource) {
            await services.authorizeResource(principal, permission, resource, context);
            return;
          }
          authorizationEngine.assert(permission, { principal, resource, ...(context ? { context } : {}) });
        },
      );
    },
    loadAuthorizationResource(entity, key) {
      return observeAsync(
        "platform.loadAuthorizationResource",
        { operation: "loadAuthorizationResource", entity },
        async () => {
          if (!services.loadAuthorizationResource) {
            throw new Error("Missing runtime platform service: loadAuthorizationResource");
          }
          return services.loadAuthorizationResource(entity, key);
        },
      );
    },
    query<TResult>(
      query: string,
      descriptor: unknown,
      parameters: Record<string, unknown>,
      authorization?: { principal: Principal; permission: string; predicate: unknown },
    ) {
      return observeSync("persistence.query", { adapter: "MainStore", operation: "query" }, () => {
        throw new Error("Runtime target Production does not require persistence operation query");
      });
    },
    transaction<TResult>(_scope: string, work: () => Promise<TResult>) {
      return observeAsync("persistence.transaction", { adapter: "MainStore", operation: "transaction", scope: _scope }, async () => {
        const result = await runtime.adapters.persistence.transaction(work);
        
        return result;
      });
    },
    create<TEntity>(entity: string, values: Record<string, unknown>) {
      return observeSync("persistence.create", { adapter: "MainStore", operation: "create" }, () => {
        throw new Error("Runtime target Production does not require persistence operation create");
      });
    },
    update<TEntity>(
      entity: string,
      key: unknown,
      changes: Record<string, unknown>,
    ) {
      return observeAsync("persistence.update", { adapter: "MainStore", operation: "update", entity }, async () => {
        const result = await runtime.adapters.persistence.update<TEntity>(entity, key, changes);
        
        return result;
      });
    },
    delete(entity, key) {
      return observeSync("persistence.delete", { adapter: "MainStore", operation: "delete" }, () => {
        throw new Error("Runtime target Production does not require persistence operation delete");
      });
    },
    invoke<TResult>(
      integration: string,
      operation: string,
      input: Record<string, unknown>,
    ) {
      return observeAsync(
        "integration.invoke",
        { adapter: integration, operation },
        async () => {
          const adapter = integrations[integration];
          const handler = adapter?.[operation];
          if (!adapter || typeof handler !== "function") {
            throw new Error(`Unknown runtime integration operation: ${integration}.${operation}`);
          }
          return handler.call(adapter, input) as Promise<TResult>;
        },
      );
    },
    aggregate(operation, value) {
      return observeSync(
        "platform.aggregate",
        { operation },
        () => services.aggregate(operation, value),
      );
    },
    emit<TEvent extends object>(event: string, payload: TEvent) {
      return observeAsync(
        "platform.emit",
        { operation: "emit", event },
        async () => {
          await runtime.adapters.persistence.enqueueOutbox(event, payload, { maxAttempts: 9 });
          
        },
      );
    },
  };
  return composed;
}

export type ComposedIntegrationAdapters = RuntimeIntegrationAdapters;
