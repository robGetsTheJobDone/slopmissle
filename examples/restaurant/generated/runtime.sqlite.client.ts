// Generated typed HTTP/JSON application client. Do not edit.
import * as application from "./application.sqlite.js";
import {
  assertRuntimeJsonValue,
  createRuntimeActionStateStore,
  createRuntimeEventPump,
  createRuntimeQueryCache,
  createRuntimeReactiveViewModel,
  RuntimeSubscriptionError,
  validateRuntimeJsonValue,
  type RuntimeActionStateListener,
  type RuntimeActionStateSnapshot,
  type RuntimeActionStateStore,
  type RuntimeEventPump,
  type RuntimeEventPumpOptions,
  type RuntimeInvocationKind,
  type RuntimeOptimisticCacheTransaction,
  type RuntimeQueryCache,
  type RuntimeQueryCacheInvalidationOptions,
  type RuntimeQueryCacheListener,
  type RuntimeQueryCacheReadOptions,
  type RuntimeQueryCacheSnapshot,
  type RuntimeReactiveRoot,
  type RuntimeReactiveViewModel,
  type RuntimeReactiveViewModelOptions,
  type RuntimeSubscriptionSource,
} from "@slopmissle/runtime";
import {
  createHttpJsonAuthenticationClient,
  createHttpJsonAssetClient,
  createHttpJsonClientTransport,
  type HttpJsonAuthenticationClientOptions,
  type HttpJsonAssetClientOptions,
  type HttpJsonClientCallOptions,
  type HttpJsonClientTransportOptions,
} from "@slopmissle/http-json";
import { runtimeCodecDocument } from "./runtime.sqlite.codecs.js";

export type ApplicationClientCallOptions = HttpJsonClientCallOptions;
export type ApplicationClientOptions = HttpJsonClientTransportOptions;
export type ApplicationViewModelOptions = Omit<
  RuntimeReactiveViewModelOptions,
  "roots" | "actionState"
>;

export interface ApplicationClient {
  queries: {
    "SearchRestaurants"(
      input: application.SearchRestaurantsParameters,
      options?: ApplicationClientCallOptions,
    ): Promise<application.SearchRestaurantsResult>;
  };
  actions: {
    "ToggleRestaurantActive"(
      input: application.SetRestaurantActiveInput,
      options?: ApplicationClientCallOptions,
    ): Promise<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>;
  };
  jobs: {
    "AuditRestaurantStatus"(
      input: application.RestaurantActiveChangedEvent,
      options?: ApplicationClientCallOptions,
    ): Promise<void>;
    "NotifyRestaurantSubscribers"(
      input: application.RestaurantActiveChangedEvent,
      options?: ApplicationClientCallOptions,
    ): Promise<void>;
  };
}

export function createApplicationAuthenticationClient(
  options: HttpJsonAuthenticationClientOptions,
) {
  const client = createHttpJsonAuthenticationClient(options);
  return {
    password: {
      "EmailPassword": {
        signUp: (input: { identifier: string; password: string }) => client.password.signUp("EmailPassword", input),
        signIn: (input: { identifier: string; password: string }) => client.password.signIn("EmailPassword", input),
        verify: (token: string) => client.password.verify("EmailPassword", token),
        requestReset: (identifier: string) => client.password.requestReset("EmailPassword", identifier),
        reset: (input: { token: string; password: string }) => client.password.reset("EmailPassword", input),
      },
    },
    oidc: {
      "Google": {
        start: (redirectUri: string) => client.oidc.start("Google", redirectUri),
        callback: (input: { redirectUri: string; transaction: string; parameters: Readonly<Record<string, string>> }) => client.oidc.callback("Google", input),
      },
    },
    session: client.session,
    signOut: client.signOut,
  };
}
export function createApplicationAssetClient(
  options: HttpJsonAssetClientOptions,
) {
  const client = createHttpJsonAssetClient(options);
  return {
    "RestaurantImage": {
      beginUpload: (input: Parameters<typeof client.beginUpload>[1]) => client.beginUpload("RestaurantImage", input),
    },
    metadata: client.metadata,
    beginDownload: client.beginDownload,
    download: client.download,
    delete: client.delete,
    upload: client.upload,
    completeUpload: client.completeUpload,
  };
}

export interface ApplicationCachedQueryOptions {
  request?: ApplicationClientCallOptions;
  cache?: RuntimeQueryCacheReadOptions;
}

export interface ApplicationCachedActionOptions {
  request?: ApplicationClientCallOptions;
  invalidation?: RuntimeQueryCacheInvalidationOptions;
  optimistic?: (transaction: ApplicationOptimisticCacheTransaction) => void;
}

export interface ApplicationOptimisticCacheTransaction {
  queries: {
    "SearchRestaurants"(
      input: application.SearchRestaurantsParameters,
      updater: (
        current: application.SearchRestaurantsResult | undefined,
      ) => application.SearchRestaurantsResult,
    ): void;
  };
}

export interface ApplicationQueryResource<TInput, TResult> {
  fetch(input: TInput, options?: ApplicationCachedQueryOptions): Promise<TResult>;
  peek(input: TInput): RuntimeQueryCacheSnapshot<TResult>;
  subscribe(input: TInput, listener: RuntimeQueryCacheListener<TResult>): () => void;
  invalidate(input?: TInput, options?: RuntimeQueryCacheInvalidationOptions): Promise<void>;
}

export interface ApplicationActionStateResource<TInput, TResult> {
  peek(input: TInput): RuntimeActionStateSnapshot<TResult>;
  subscribe(input: TInput, listener: RuntimeActionStateListener<TResult>): () => void;
  reset(input: TInput): void;
}

export interface ApplicationCachedClient {
  cache: RuntimeQueryCache;
  actionStateStore: RuntimeActionStateStore;
  queries: {
    "SearchRestaurants": ApplicationQueryResource<
      application.SearchRestaurantsParameters,
      application.SearchRestaurantsResult
    >;
  };
  actions: {
    "ToggleRestaurantActive"(
      input: application.SetRestaurantActiveInput,
      options?: ApplicationCachedActionOptions,
    ): Promise<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>;
  };
  actionState: {
    "ToggleRestaurantActive": ApplicationActionStateResource<
      application.SetRestaurantActiveInput,
      Awaited<ReturnType<typeof application.toggleRestaurantActive>>
    >;
  };
  serverState: {
    "Restaurants": {
      invalidate(options?: RuntimeQueryCacheInvalidationOptions): Promise<void>;
    };
  };
  events: {
    "RestaurantActiveChanged"(
      event: application.RestaurantActiveChangedEvent,
      options?: RuntimeQueryCacheInvalidationOptions,
    ): Promise<void>;
  };
}

export function createApplicationClient(
  options: ApplicationClientOptions,
): ApplicationClient {
  const transport = createHttpJsonClientTransport(options);
  const invoke = async <TResult>(
    kind: RuntimeInvocationKind,
    name: string,
    input: unknown,
    callOptions?: ApplicationClientCallOptions,
  ): Promise<TResult> => {
    const codec = runtimeCodecDocument.entrypoints.find(
      (candidate) => candidate.kind === kind && candidate.name === name,
    );
    if (!codec) throw new Error(`Missing generated client codec for ${kind}.${name}`);
    assertRuntimeJsonValue(codec.input, input, runtimeCodecDocument, {
      code: "invalid_input",
      kind,
      entrypoint: name,
    });
    const result = await transport.invoke<TResult>(kind, name, input, callOptions);
    if ("result" in codec && codec.result) {
      assertRuntimeJsonValue(codec.result, result, runtimeCodecDocument, {
        code: "invalid_result",
        kind,
        entrypoint: name,
      });
    }
    return result;
  };

  return {
    queries: {
      "SearchRestaurants": (input, options) =>
        invoke<application.SearchRestaurantsResult>("query", "SearchRestaurants", input, options),
    },
    actions: {
      "ToggleRestaurantActive": (input, options) =>
        invoke<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>("action", "ToggleRestaurantActive", input, options),
    },
    jobs: {
      "AuditRestaurantStatus": (input, options) =>
        invoke<void>("job", "AuditRestaurantStatus", input, options),
      "NotifyRestaurantSubscribers": (input, options) =>
        invoke<void>("job", "NotifyRestaurantSubscribers", input, options),
    },
  };
}

export function createApplicationOptimisticCacheTransaction(
  transaction: RuntimeOptimisticCacheTransaction,
): ApplicationOptimisticCacheTransaction {
  return {
    queries: {
      "SearchRestaurants": (input, updater) =>
        transaction.update<application.SearchRestaurantsResult>(
          "SearchRestaurants",
          input,
          updater,
        ),
    },
  };
}

export function createApplicationCachedClient(
  client: ApplicationClient,
  cache: RuntimeQueryCache = createRuntimeQueryCache(),
  actionStateStore: RuntimeActionStateStore = createRuntimeActionStateStore(),
): ApplicationCachedClient {
  return {
    cache,
    actionStateStore,
    queries: {
    "SearchRestaurants": {
      fetch: (
        input: application.SearchRestaurantsParameters,
        options?: ApplicationCachedQueryOptions,
      ) => cache.read<application.SearchRestaurantsResult>(
        "SearchRestaurants",
        input,
        () => client.queries["SearchRestaurants"](input, options?.request),
        options?.cache,
      ),
      peek: (input: application.SearchRestaurantsParameters) =>
        cache.peek<application.SearchRestaurantsResult>("SearchRestaurants", input),
      subscribe: (
        input: application.SearchRestaurantsParameters,
        listener: RuntimeQueryCacheListener<application.SearchRestaurantsResult>,
      ) => cache.subscribe("SearchRestaurants", input, listener),
      invalidate: (
        input?: application.SearchRestaurantsParameters,
        options?: RuntimeQueryCacheInvalidationOptions,
      ) => input === undefined
        ? cache.invalidateQuery("SearchRestaurants", options)
        : cache.invalidateKey("SearchRestaurants", input, options),
    },
    },
    actions: {
    "ToggleRestaurantActive": async (input, options) => {
      const invocation = actionStateStore.begin<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>(
        "ToggleRestaurantActive",
        input,
      );
      const transaction = options?.optimistic
        ? cache.beginOptimisticTransaction()
        : undefined;
      try {
        if (transaction && options?.optimistic) {
          options.optimistic(createApplicationOptimisticCacheTransaction(transaction));
        }
        const result = await client.actions["ToggleRestaurantActive"](
          input,
          options?.request,
        );
        transaction?.commit();
        invocation.succeed(result);
        const invalidation = {
          refetchActive: options?.invalidation?.refetchActive ?? true,
        };
        await Promise.allSettled(["SearchRestaurants"].map(
          (query) => cache.invalidateQuery(query, invalidation),
        ));
        return result;
      } catch (error) {
        transaction?.rollback();
        invocation.fail(error);
        throw error;
      }
    },
    },
    actionState: {
    "ToggleRestaurantActive": {
      peek: (input) => actionStateStore.peek<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>(
        "ToggleRestaurantActive",
        input,
      ),
      subscribe: (input, listener) => actionStateStore.subscribe<Awaited<ReturnType<typeof application.toggleRestaurantActive>>>(
        "ToggleRestaurantActive",
        input,
        listener,
      ),
      reset: (input) => actionStateStore.reset("ToggleRestaurantActive", input),
    },
    },
    serverState: {
    "Restaurants": {
      invalidate: (options) => cache.invalidateQuery("SearchRestaurants", options),
    },
    },
    events: {
    "RestaurantActiveChanged": async (_event, options) => {
      const resolved = { refetchActive: options?.refetchActive ?? true };
      await Promise.all(["SearchRestaurants"].map(
        (query) => cache.invalidateQuery(query, resolved),
      ));
    },
    },
  };
}

export function createApplicationEventPump(
  client: ApplicationCachedClient,
  source: RuntimeSubscriptionSource,
  options: RuntimeEventPumpOptions = {},
): RuntimeEventPump {
  return createRuntimeEventPump(
    source,
    ["RestaurantActiveChanged"],
    async (event) => {
      switch (event.name) {
      case "RestaurantActiveChanged": {
        const schema = runtimeCodecDocument.definitions["RestaurantActiveChangedEvent"];
        if (!schema) {
          throw new RuntimeSubscriptionError(
            "invalid_payload",
            "Missing generated event codec for RestaurantActiveChanged",
            event.name,
          );
        }
        const issues = validateRuntimeJsonValue(
          schema,
          event.payload,
          runtimeCodecDocument.definitions,
        );
        if (issues.length > 0) {
          throw new RuntimeSubscriptionError(
            "invalid_payload",
            "Subscription event " + event.name + " failed payload validation",
            event.name,
            issues,
          );
        }
        await client.events["RestaurantActiveChanged"](
          event.payload as application.RestaurantActiveChangedEvent,
        );
        return;
      }
        default:
          throw new RuntimeSubscriptionError(
            "unknown_event",
            "Unknown application subscription event: " + event.name,
            event.name,
          );
      }
    },
    options,
  );
}

export interface RestaurantToggleReactiveRoots {
  "restaurant": RuntimeReactiveRoot<application.RestaurantToggleProps["restaurant"]>;
  state: RuntimeReactiveRoot<{ "showInactive": boolean; "hideInactive": boolean; }>;
  session?: RuntimeReactiveRoot<application.UserSessionState>;
}

export function createRestaurantToggleViewModel(
  client: ApplicationCachedClient,
  roots: RestaurantToggleReactiveRoots,
  options: ApplicationViewModelOptions = {},
): RuntimeReactiveViewModel {
  return createRuntimeReactiveViewModel(
    [
  {
    "kind": "container",
    "layout": {
      "kind": "flex",
      "direction": "horizontal",
      "gap": 8,
      "padding": 4,
      "alignment": "center"
    },
    "children": [
      {
        "kind": "text",
        "value": {
          "value": {
            "kind": "binary",
            "operator": "+",
            "left": {
              "kind": "path",
              "root": "restaurant",
              "segments": [
                "name"
              ],
              "target": {
                "kind": "prop",
                "name": "restaurant",
                "componentId": "component.restaurant.toggle"
              }
            },
            "right": {
              "kind": "literal",
              "value": " restaurant"
            }
          },
          "dependencies": [
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "name"
              ]
            }
          ]
        },
        "presentation": {
          "recipe": "text",
          "variant": "body",
          "tone": "neutral",
          "emphasis": "regular",
          "density": "comfortable",
          "tokenRoles": [
            "content.foreground",
            "content.typography"
          ]
        },
        "accessibility": {
          "role": "text",
          "live": "off",
          "focus": "none",
          "hidden": false
        },
        "interaction": {
          "focusable": false,
          "operable": false
        }
      },
      {
        "kind": "slot",
        "name": "context",
        "fallback": [
          {
            "kind": "text",
            "value": {
              "value": {
                "kind": "literal",
                "value": "Restaurant status"
              },
              "dependencies": []
            },
            "presentation": {
              "recipe": "text",
              "variant": "body",
              "tone": "neutral",
              "emphasis": "regular",
              "density": "comfortable",
              "tokenRoles": [
                "content.foreground",
                "content.typography"
              ]
            },
            "accessibility": {
              "role": "text",
              "live": "off",
              "focus": "none",
              "hidden": false
            },
            "interaction": {
              "focusable": false,
              "operable": false
            }
          }
        ],
        "presentation": {
          "recipe": "slot",
          "variant": "default",
          "tone": "neutral",
          "emphasis": "regular",
          "density": "comfortable",
          "tokenRoles": [
            "slot.spacing"
          ]
        },
        "accessibility": {
          "role": "region",
          "label": "context",
          "live": "off",
          "focus": "none",
          "hidden": false
        },
        "interaction": {
          "focusable": false,
          "operable": false
        }
      },
      {
        "kind": "conditional",
        "condition": {
          "value": {
            "kind": "call",
            "callee": {
              "kind": "builtinFunction",
              "name": "actionState.ToggleRestaurantActive.pending"
            },
            "arguments": [
              {
                "kind": "object",
                "fields": [
                  {
                    "name": "id",
                    "value": {
                      "kind": "path",
                      "root": "restaurant",
                      "segments": [
                        "id"
                      ],
                      "target": {
                        "kind": "prop",
                        "name": "restaurant",
                        "componentId": "component.restaurant.toggle"
                      }
                    }
                  },
                  {
                    "name": "active",
                    "value": {
                      "kind": "unary",
                      "operator": "not",
                      "operand": {
                        "kind": "path",
                        "root": "restaurant",
                        "segments": [
                          "active"
                        ],
                        "target": {
                          "kind": "prop",
                          "name": "restaurant",
                          "componentId": "component.restaurant.toggle"
                        }
                      }
                    }
                  }
                ]
              }
            ]
          },
          "dependencies": [
            {
              "kind": "actionState",
              "actionId": "action.restaurant.toggle-active",
              "action": "ToggleRestaurantActive",
              "member": "pending"
            },
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "id"
              ]
            },
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "active"
              ]
            }
          ]
        },
        "branches": [
          [
            {
              "kind": "text",
              "value": {
                "value": {
                  "kind": "literal",
                  "value": "Saving restaurant"
                },
                "dependencies": []
              },
              "presentation": {
                "recipe": "text",
                "variant": "body",
                "tone": "neutral",
                "emphasis": "regular",
                "density": "comfortable",
                "tokenRoles": [
                  "content.foreground",
                  "content.typography"
                ]
              },
              "accessibility": {
                "role": "text",
                "live": "off",
                "focus": "none",
                "hidden": false
              },
              "interaction": {
                "focusable": false,
                "operable": false
              }
            }
          ],
          []
        ],
        "presentation": {
          "recipe": "layout",
          "variant": "conditional",
          "tone": "neutral",
          "emphasis": "regular",
          "density": "comfortable",
          "tokenRoles": [
            "layout.spacing"
          ]
        },
        "accessibility": {
          "role": "group",
          "live": "off",
          "focus": "none",
          "hidden": false
        },
        "interaction": {
          "focusable": false,
          "operable": false
        }
      },
      {
        "kind": "text",
        "value": {
          "value": {
            "kind": "call",
            "callee": {
              "kind": "builtinFunction",
              "name": "actionState.ToggleRestaurantActive.error"
            },
            "arguments": [
              {
                "kind": "object",
                "fields": [
                  {
                    "name": "id",
                    "value": {
                      "kind": "path",
                      "root": "restaurant",
                      "segments": [
                        "id"
                      ],
                      "target": {
                        "kind": "prop",
                        "name": "restaurant",
                        "componentId": "component.restaurant.toggle"
                      }
                    }
                  },
                  {
                    "name": "active",
                    "value": {
                      "kind": "unary",
                      "operator": "not",
                      "operand": {
                        "kind": "path",
                        "root": "restaurant",
                        "segments": [
                          "active"
                        ],
                        "target": {
                          "kind": "prop",
                          "name": "restaurant",
                          "componentId": "component.restaurant.toggle"
                        }
                      }
                    }
                  }
                ]
              }
            ]
          },
          "dependencies": [
            {
              "kind": "actionState",
              "actionId": "action.restaurant.toggle-active",
              "action": "ToggleRestaurantActive",
              "member": "error"
            },
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "id"
              ]
            },
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "active"
              ]
            }
          ]
        },
        "presentation": {
          "recipe": "text",
          "variant": "status",
          "tone": "neutral",
          "emphasis": "regular",
          "density": "comfortable",
          "tokenRoles": [
            "content.foreground",
            "content.typography"
          ]
        },
        "accessibility": {
          "role": "status",
          "live": "polite",
          "focus": "none",
          "hidden": false
        },
        "interaction": {
          "focusable": false,
          "operable": false
        }
      },
      {
        "kind": "conditional",
        "condition": {
          "value": {
            "kind": "path",
            "root": "restaurant",
            "segments": [
              "active"
            ],
            "target": {
              "kind": "prop",
              "name": "restaurant",
              "componentId": "component.restaurant.toggle"
            }
          },
          "dependencies": [
            {
              "kind": "root",
              "source": "prop",
              "root": "restaurant",
              "path": [
                "active"
              ]
            }
          ]
        },
        "branches": [
          [
            {
              "kind": "control",
              "label": "Toggle active",
              "handler": {
                "kind": "action",
                "actionId": "action.restaurant.toggle-active",
                "action": "ToggleRestaurantActive",
                "input": [
                  {
                    "name": "id",
                    "value": {
                      "value": {
                        "kind": "path",
                        "root": "restaurant",
                        "segments": [
                          "id"
                        ],
                        "target": {
                          "kind": "prop",
                          "name": "restaurant",
                          "componentId": "component.restaurant.toggle"
                        }
                      },
                      "dependencies": [
                        {
                          "kind": "root",
                          "source": "prop",
                          "root": "restaurant",
                          "path": [
                            "id"
                          ]
                        }
                      ]
                    }
                  },
                  {
                    "name": "active",
                    "value": {
                      "value": {
                        "kind": "unary",
                        "operator": "not",
                        "operand": {
                          "kind": "path",
                          "root": "restaurant",
                          "segments": [
                            "active"
                          ],
                          "target": {
                            "kind": "prop",
                            "name": "restaurant",
                            "componentId": "component.restaurant.toggle"
                          }
                        }
                      },
                      "dependencies": [
                        {
                          "kind": "root",
                          "source": "prop",
                          "root": "restaurant",
                          "path": [
                            "active"
                          ]
                        }
                      ]
                    }
                  }
                ]
              },
              "presentation": {
                "recipe": "control",
                "variant": "primary",
                "tone": "accent",
                "emphasis": "high",
                "density": "comfortable",
                "tokenRoles": [
                  "control.background",
                  "control.foreground",
                  "control.radius",
                  "control.spacing"
                ]
              },
              "accessibility": {
                "role": "button",
                "label": "Toggle active",
                "live": "off",
                "focus": "automatic",
                "hidden": false
              },
              "interaction": {
                "focusable": true,
                "operable": true
              }
            }
          ],
          []
        ],
        "presentation": {
          "recipe": "layout",
          "variant": "conditional",
          "tone": "neutral",
          "emphasis": "regular",
          "density": "comfortable",
          "tokenRoles": [
            "layout.spacing"
          ]
        },
        "accessibility": {
          "role": "group",
          "live": "off",
          "focus": "none",
          "hidden": false
        },
        "interaction": {
          "focusable": false,
          "operable": false
        }
      }
    ],
    "presentation": {
      "recipe": "layout",
      "variant": "flex",
      "tone": "neutral",
      "emphasis": "regular",
      "density": "comfortable",
      "tokenRoles": [
        "layout.spacing"
      ]
    },
    "accessibility": {
      "role": "group",
      "live": "off",
      "focus": "none",
      "hidden": false
    },
    "interaction": {
      "focusable": false,
      "operable": false
    }
  }
] as unknown as Parameters<
      typeof createRuntimeReactiveViewModel
    >[0],
    {
      ...options,
      roots: {
      "restaurant": roots["restaurant"],
      state: roots.state,
      ...(roots.session === undefined ? {} : { session: roots.session }),
      },
      actionState: client.actionStateStore,
    },
  );
}
