// Generated from typed application entrypoints. Do not edit.
import {
  assertRuntimeJsonValue,
  parseRuntimeTransportManifest,
  RuntimeTransportDispatchError,
  type RuntimeCodecDocument,
  type RuntimeTransportManifest,
} from "@slopmissle/runtime";
import type { ApplicationEntrypoints } from "./runtime.sqlite.entrypoints.js";
import { runtimeCodecDocument } from "./runtime.sqlite.codecs.js";

type InvocationFor<
  TKind extends "query" | "action" | "job",
  THandlers extends object,
> = {
  [TName in keyof THandlers]: THandlers[TName] extends (
    request: infer TRequest,
  ) => unknown
    ? { kind: TKind; name: TName; request: TRequest }
    : never;
}[keyof THandlers];

export type ApplicationTransportInvocation =
  | InvocationFor<"query", ApplicationEntrypoints["queries"]>
  | InvocationFor<"action", ApplicationEntrypoints["actions"]>
  | InvocationFor<"job", ApplicationEntrypoints["jobs"]>;

export type ApplicationTransportResult<
  TInvocation extends ApplicationTransportInvocation,
> = TInvocation extends {
  kind: "query";
  name: infer TName extends keyof ApplicationEntrypoints["queries"];
}
  ? ApplicationEntrypoints["queries"][TName] extends (...args: never[]) => infer TResult
    ? Awaited<TResult>
    : never
  : TInvocation extends {
    kind: "action";
    name: infer TName extends keyof ApplicationEntrypoints["actions"];
  }
    ? ApplicationEntrypoints["actions"][TName] extends (...args: never[]) => infer TResult
      ? Awaited<TResult>
      : never
    : TInvocation extends {
      kind: "job";
      name: infer TName extends keyof ApplicationEntrypoints["jobs"];
    }
      ? ApplicationEntrypoints["jobs"][TName] extends (...args: never[]) => infer TResult
        ? Awaited<TResult>
        : never
      : never;

export interface ApplicationTransportDispatcher {
  dispatch<TInvocation extends ApplicationTransportInvocation>(
    invocation: TInvocation,
  ): Promise<ApplicationTransportResult<TInvocation>>;
}

export interface ApplicationTransportDispatcherOptions {
  codecs?: RuntimeCodecDocument;
  validate?: boolean;
}

export interface ApplicationTransportBindingInput {
  manifest: RuntimeTransportManifest;
  dispatcher: ApplicationTransportDispatcher;
}

export interface ApplicationTransportAdapter<TBinding> {
  readonly name: string;
  bind(input: ApplicationTransportBindingInput): TBinding | Promise<TBinding>;
  unbind?(binding: TBinding): void | Promise<void>;
}

export const runtimeTransportManifest = parseRuntimeTransportManifest({
  "schemaVersion": 1,
  "target": "Local",
  "entrypoints": [
    {
      "kind": "query",
      "name": "SearchRestaurants",
      "authenticated": true
    },
    {
      "kind": "job",
      "name": "AuditRestaurantStatus",
      "authenticated": false
    },
    {
      "kind": "job",
      "name": "NotifyRestaurantSubscribers",
      "authenticated": false
    },
    {
      "kind": "action",
      "name": "ToggleRestaurantActive",
      "authenticated": true
    }
  ]
});

export function createApplicationTransportDispatcher(
  entrypoints: ApplicationEntrypoints,
  options: ApplicationTransportDispatcherOptions = {},
): ApplicationTransportDispatcher {
  const codecs: RuntimeCodecDocument = options.codecs ?? runtimeCodecDocument;
  const validate = options.validate ?? true;
  return {
    async dispatch<TInvocation extends ApplicationTransportInvocation>(
      invocation: TInvocation,
    ): Promise<ApplicationTransportResult<TInvocation>> {
      const handlers = entrypoints[
        invocation.kind === "query"
          ? "queries"
          : invocation.kind === "action"
            ? "actions"
            : "jobs"
      ] as Record<string, ((request: unknown) => Promise<unknown>) | undefined>;
      const handler = handlers[String(invocation.name)];
      if (!handler) {
        throw new RuntimeTransportDispatchError(
          invocation.kind,
          String(invocation.name),
        );
      }
      const codec = codecs.entrypoints.find(
        (candidate) =>
          candidate.kind === invocation.kind &&
          candidate.name === String(invocation.name),
      );
      if (validate && codec) {
        const request = invocation.request as { input: unknown; principal?: unknown };
        assertRuntimeJsonValue(codec.input, request.input, codecs, {
          code: "invalid_input",
          kind: invocation.kind,
          entrypoint: String(invocation.name),
        });
        if (codec.authenticated && codec.principal) {
          assertRuntimeJsonValue(codec.principal, request.principal, codecs, {
            code: "invalid_principal",
            kind: invocation.kind,
            entrypoint: String(invocation.name),
          });
        }
      }
      const result = await handler(invocation.request);
      if (validate && codec?.result) {
        assertRuntimeJsonValue(codec.result, result, codecs, {
          code: "invalid_result",
          kind: invocation.kind,
          entrypoint: String(invocation.name),
        });
      }
      return result as ApplicationTransportResult<TInvocation>;
    },
  };
}
