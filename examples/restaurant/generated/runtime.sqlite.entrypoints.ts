// Generated from the semantic application IR and target runtime assembly. Do not edit.
import * as application from "./application.sqlite.js";
import {
  createRuntimeInvocationPolicyExecutor,
  directRuntimeEntrypointContextRunner,
  type RuntimeDiagnosticContext,
  type RuntimeDiagnosticObserver,
  type RuntimeEntrypointContextRunner,
  type RuntimeInvocationControl,
  type RuntimeInvocationPolicy,
  type RuntimeInvocationPolicyExecutor,
  type RuntimeIdempotencyCoordinator,
  type RateLimitDefinition,
  type RuntimeRateLimiter,
} from "@slopmissle/runtime";
import type { ApplicationRuntimeHost } from "./runtime.sqlite.lifecycle.js";

export interface RuntimeEntrypointRequest<TInput> {
  input: TInput;
  context?: RuntimeDiagnosticContext;
  control?: RuntimeInvocationControl;
}

export interface AuthenticatedRuntimeEntrypointRequest<TInput>
  extends RuntimeEntrypointRequest<TInput> {
  principal: application.Principal;
}

export interface RuntimeJobHandlers {
  "AuditRestaurantStatus": (
    request: RuntimeEntrypointRequest<application.RestaurantActiveChangedEvent>,
  ) => void | Promise<void>;
  "NotifyRestaurantSubscribers": (
    request: RuntimeEntrypointRequest<application.RestaurantActiveChangedEvent>,
  ) => void | Promise<void>;
}

export interface ApplicationEntrypoints {
  queries: {
    "SearchRestaurants": (
      request: AuthenticatedRuntimeEntrypointRequest<application.SearchRestaurantsParameters>,
    ) => Promise<application.SearchRestaurantsResult>;
  };
  actions: {
    "ToggleRestaurantActive": (
      request: AuthenticatedRuntimeEntrypointRequest<application.SetRestaurantActiveInput>,
    ) => Promise<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>;
  };
  jobs: {
    "AuditRestaurantStatus": (
      request: RuntimeEntrypointRequest<application.RestaurantActiveChangedEvent>,
    ) => Promise<void>;
    "NotifyRestaurantSubscribers": (
      request: RuntimeEntrypointRequest<application.RestaurantActiveChangedEvent>,
    ) => Promise<void>;
  };
}

export type RuntimeQueryEntrypointName = "SearchRestaurants";
export type RuntimeActionEntrypointName = "ToggleRestaurantActive";
export type RuntimeJobEntrypointName = "AuditRestaurantStatus" | "NotifyRestaurantSubscribers";

export interface RuntimeEntrypointPolicyMap {
  queries?: Partial<Record<RuntimeQueryEntrypointName, RuntimeInvocationPolicy>>;
  actions?: Partial<Record<RuntimeActionEntrypointName, RuntimeInvocationPolicy>>;
  jobs?: Partial<Record<RuntimeJobEntrypointName, RuntimeInvocationPolicy>>;
}

export interface RuntimeEntrypointOptions {
  contextRunner?: RuntimeEntrypointContextRunner;
  diagnostics?: RuntimeDiagnosticObserver;
  policies?: RuntimeEntrypointPolicyMap;
  policyExecutor?: RuntimeInvocationPolicyExecutor;
  idempotency?: RuntimeIdempotencyCoordinator;
  rateLimiter?: RuntimeRateLimiter;
}

export const runtimeEntrypointManifest = {
  target: "Local",
  queries: ["SearchRestaurants"],
  actions: ["ToggleRestaurantActive"],
  jobs: ["AuditRestaurantStatus","NotifyRestaurantSubscribers"],
  rateLimits: [{"id":"rate-limit.restaurant-search","kind":"rateLimit","name":"RestaurantSearchLimit","namespace":"rateLimits","key":"principal","permits":60,"windowSeconds":60,"burst":20,"unavailable":"deny","targetKind":"query","targetName":"SearchRestaurants"}],
  idempotencyPolicies: [{"id":"idempotency-policy.restaurant-toggle","kind":"idempotencyPolicy","name":"RestaurantToggleIdempotency","namespace":"idempotency","requirement":"required","retentionSeconds":86400,"targetKind":"action","targetName":"ToggleRestaurantActive"}],
} as const;

export function createApplicationEntrypoints(
  host: ApplicationRuntimeHost,
  jobs: RuntimeJobHandlers,
  options: RuntimeEntrypointOptions = {},
): ApplicationEntrypoints {
  const contextRunner =
    options.contextRunner ?? directRuntimeEntrypointContextRunner;
  const policyExecutor =
    options.policyExecutor ?? createRuntimeInvocationPolicyExecutor({
      ...(options.idempotency ? { idempotency: options.idempotency } : {}),
    });
  const policyFor = (
    kind: "query" | "action" | "job",
    name: string,
  ): RuntimeInvocationPolicy | undefined => {
    const authored = runtimeEntrypointManifest.idempotencyPolicies.find(
      (candidate) => candidate.targetKind === kind && candidate.targetName === name,
    );
    let configured: RuntimeInvocationPolicy | undefined;
    if (kind === "query") {
      configured = options.policies?.queries?.[name as RuntimeQueryEntrypointName];
    } else if (kind === "action") {
      configured = options.policies?.actions?.[name as RuntimeActionEntrypointName];
    } else {
      configured = options.policies?.jobs?.[name as RuntimeJobEntrypointName];
    }
    if (!authored && !configured) return undefined;
    return {
      ...(authored ? {
        idempotency: authored.requirement,
        idempotencyRetentionMs: authored.retentionSeconds * 1_000,
      } : {}),
      ...configured,
    };
  };
  const execute = <TResult>(
    request: RuntimeEntrypointRequest<unknown>,
    kind: "query" | "action" | "job",
    name: string,
    work: () => Promise<TResult>,
  ): Promise<TResult> =>
    contextRunner.run(request.context, async () => {
      const guarded = async (): Promise<TResult> => {
        if (host.lifecycle.phase !== "running") {
          throw new Error(
            `Runtime entrypoint ${kind}.${name} is unavailable while lifecycle phase is ${host.lifecycle.phase}`,
          );
        }
        const rateLimit = runtimeEntrypointManifest.rateLimits.find(
          (candidate) => candidate.targetKind === kind && candidate.targetName === name,
        );
        if (rateLimit) {
          if (!options.rateLimiter) {
            throw new Error(`Missing runtime rate limiter for ${kind}.${name}`);
          }
          const principal = (request as RuntimeEntrypointRequest<unknown> & {
            principal?: application.Principal;
          }).principal;
          const subject = (rateLimit as RateLimitDefinition).key === "global"
            ? "global"
            : principal?.id ?? "anonymous";
          await options.rateLimiter.enforce(rateLimit as RateLimitDefinition, subject);
        }
        return policyExecutor.execute(
          { kind, name },
          policyFor(kind, name),
          request.control,
          work,
        );
      };
      return options.diagnostics
        ? options.diagnostics.asyncSpan(
            {
              kind: "operation",
              subject: `entrypoint.${kind}`,
              attributes: { kind, name },
            },
            guarded,
          )
        : guarded();
    });

  return {
    queries: {
      "SearchRestaurants": (request) =>
        execute(request, "query", "SearchRestaurants", () =>
          application.searchRestaurants(
            host.runtime,
            request.principal, request.input,
          ),
        ),
    },
    actions: {
      "ToggleRestaurantActive": (request) =>
        execute(request, "action", "ToggleRestaurantActive", () =>
          application.toggleRestaurantActive(
            host.runtime,
            request.principal, request.input,
          ),
        ),
    },
    jobs: {
      "AuditRestaurantStatus": (request) =>
        execute(request, "job", "AuditRestaurantStatus", async () =>
          jobs["AuditRestaurantStatus"](request),
        ),
      "NotifyRestaurantSubscribers": (request) =>
        execute(request, "job", "NotifyRestaurantSubscribers", async () =>
          jobs["NotifyRestaurantSubscribers"](request),
        ),
    },
  };
}
