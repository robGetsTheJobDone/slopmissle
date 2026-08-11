// Generated from the semantic application IR. Do not edit.

export interface Principal {
  id: string;
  roles: string[];
}

export interface AuthorizationContext {
  relatedResources?: globalThis.Record<string, globalThis.Record<string, unknown>>;
  [key: string]: unknown;
}

export interface QueryAuthorization {
  principal: Principal;
  permission: string;
  predicate: unknown;
}

export interface ApplicationAuditInvocation {
  policy: string;
  action: string;
  actorId: string;
  subjectType: string;
  subjectId: string;
  input: Readonly<globalThis.Record<string, unknown>>;
}

export interface ApplicationRuntime {
  authorize(principal: Principal, capability: string): Promise<void>;
  authorizeResource(principal: Principal, permission: string, resource: globalThis.Record<string, unknown>, context?: AuthorizationContext): Promise<void>;
  loadAuthorizationResource(entity: string, key: unknown): Promise<globalThis.Record<string, unknown>>;
  audit<TResult>(invocation: ApplicationAuditInvocation, authorize: () => void | Promise<void>, mutate: () => TResult | Promise<TResult>): Promise<TResult>;
  query<TResult>(
    query: string,
    descriptor: unknown,
    parameters: globalThis.Record<string, unknown>,
    authorization?: QueryAuthorization,
  ): Promise<TResult>;
  transaction<TResult>(
    persistence: string,
    work: () => Promise<TResult>,
  ): Promise<TResult>;
  create<TEntity>(entity: string, values: globalThis.Record<string, unknown>): Promise<TEntity>;
  update<TEntity>(
    entity: string,
    key: unknown,
    changes: globalThis.Record<string, unknown>,
  ): Promise<TEntity>;
  delete(entity: string, key: unknown): Promise<void>;
  invoke<TResult>(
    integration: string,
    operation: string,
    input: globalThis.Record<string, unknown>,
  ): Promise<TResult>;
  aggregate(operation: string, value: unknown): unknown;
  emit<TEvent extends object>(
    event: string,
    payload: TEvent,
  ): Promise<void>;
}

export interface Principal {
  memberships?: Array<{ role: string; resourceId: string }>;
}

export type RestaurantName = string;

export type RestaurantSummary = { id: string; name: RestaurantName; capacity: number; active: boolean; groupName: string; groupCount: number; };

export type RestaurantMetadata = { tags: Array<string>; note: string | null; group: RestaurantGroup; status: string | number; };

export interface UserPrincipal extends Principal {
  email: string;
}

export const manageRestaurantsCapability = "ManageRestaurants" as const;

export const restaurantAdminRole = {
  name: "RestaurantAdmin",
  capabilities: ["ManageRestaurants"],
} as const;

export function canRestaurantAdminsCanManage(
  principal: UserPrincipal,
): boolean {
  return principal.roles.includes("RestaurantAdmin");
}

export const applicationAuthorization = {
  "schemaVersion": 1,
  "defaultEffect": "deny",
  "relationships": [],
  "permissions": [],
  "operations": [],
  "visibilityPredicates": []
} as const;

export const applicationAuthentication = {
  "schemaVersion": 1,
  "id": "authentication.app-auth",
  "name": "AppAuth",
  "identityId": "identity.user",
  "providers": [
    {
      "kind": "password",
      "id": "authentication.app-auth.provider.email-password",
      "name": "EmailPassword",
      "identifierClaim": "email",
      "identifierInput": "email",
      "requireVerifiedIdentifier": true,
      "passwordReset": true,
      "minimumLength": 12,
      "maximumLength": 128
    },
    {
      "kind": "oidc",
      "id": "authentication.app-auth.provider.google",
      "name": "Google",
      "issuer": "https://accounts.google.com",
      "clientIdConfigurationKey": "GOOGLE_CLIENT_ID",
      "clientSecretConfigurationKey": "GOOGLE_CLIENT_SECRET",
      "scopes": [
        "openid",
        "email",
        "profile"
      ],
      "accountLinking": "explicit"
    }
  ],
  "operations": [
    {
      "id": "authentication.app-auth.operation.email-password.sign-up",
      "name": "EmailPasswordSignUp",
      "kind": "password-sign-up",
      "providerId": "authentication.app-auth.provider.email-password",
      "providerName": "EmailPassword",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "identifier",
          "valueType": "string",
          "required": true
        },
        {
          "name": "password",
          "valueType": "password",
          "required": true
        }
      ],
      "result": "registration"
    },
    {
      "id": "authentication.app-auth.operation.email-password.sign-in",
      "name": "EmailPasswordSignIn",
      "kind": "password-sign-in",
      "providerId": "authentication.app-auth.provider.email-password",
      "providerName": "EmailPassword",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "identifier",
          "valueType": "string",
          "required": true
        },
        {
          "name": "password",
          "valueType": "password",
          "required": true
        }
      ],
      "result": "session"
    },
    {
      "id": "authentication.app-auth.operation.email-password.verify-identifier",
      "name": "EmailPasswordVerifyIdentifier",
      "kind": "password-verify-identifier",
      "providerId": "authentication.app-auth.provider.email-password",
      "providerName": "EmailPassword",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "token",
          "valueType": "string",
          "required": true
        }
      ],
      "result": "none"
    },
    {
      "id": "authentication.app-auth.operation.email-password.request-reset",
      "name": "EmailPasswordRequestReset",
      "kind": "password-request-reset",
      "providerId": "authentication.app-auth.provider.email-password",
      "providerName": "EmailPassword",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "identifier",
          "valueType": "string",
          "required": true
        }
      ],
      "result": "none"
    },
    {
      "id": "authentication.app-auth.operation.email-password.reset",
      "name": "EmailPasswordReset",
      "kind": "password-reset",
      "providerId": "authentication.app-auth.provider.email-password",
      "providerName": "EmailPassword",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "token",
          "valueType": "string",
          "required": true
        },
        {
          "name": "password",
          "valueType": "password",
          "required": true
        }
      ],
      "result": "none"
    },
    {
      "id": "authentication.app-auth.operation.google.start",
      "name": "GoogleStart",
      "kind": "oidc-start",
      "providerId": "authentication.app-auth.provider.google",
      "providerName": "Google",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "redirectUri",
          "valueType": "string",
          "required": true
        }
      ],
      "result": "oidc-authorization"
    },
    {
      "id": "authentication.app-auth.operation.google.callback",
      "name": "GoogleCallback",
      "kind": "oidc-callback",
      "providerId": "authentication.app-auth.provider.google",
      "providerName": "Google",
      "authorization": {
        "kind": "public"
      },
      "parameters": [
        {
          "name": "redirectUri",
          "valueType": "string",
          "required": true
        },
        {
          "name": "transaction",
          "valueType": "string",
          "required": true
        },
        {
          "name": "parameters",
          "valueType": "string-record",
          "required": true
        }
      ],
      "result": "session"
    },
    {
      "id": "authentication.app-auth.operation.session.resolve",
      "name": "ResolveSession",
      "kind": "session-resolve",
      "authorization": {
        "kind": "public"
      },
      "parameters": [],
      "result": "optional-principal"
    },
    {
      "id": "authentication.app-auth.operation.session.sign-out",
      "name": "SignOut",
      "kind": "session-sign-out",
      "authorization": {
        "kind": "public"
      },
      "parameters": [],
      "result": "none"
    }
  ],
  "session": {
    "id": "authentication.app-auth.session.browser-session",
    "name": "BrowserSession",
    "transport": "cookie",
    "cookieName": "slopmissle_session",
    "sameSite": "lax",
    "secure": true,
    "httpOnly": true,
    "idleTimeoutSeconds": 604800,
    "absoluteTimeoutSeconds": 2592000,
    "rotateOn": [
      "login",
      "privilegeChange",
      "passwordChange"
    ]
  }
} as const;

export type AuthenticationProviderName = "EmailPassword" | "Google";
export type PasswordAuthenticationProviderName = "EmailPassword";
export type OidcAuthenticationProviderName = "Google";
export interface AuthenticationSession {
  principal: Principal;
  token?: string;
}

export const applicationAssets = [
  {
    "id": "asset.restaurant-image",
    "name": "RestaurantImage",
    "kind": "asset",
    "content": "image",
    "mediaTypes": [
      "image/jpeg",
      "image/png",
      "image/webp"
    ],
    "maximumBytes": 10485760,
    "access": "owner",
    "ownership": "uploader",
    "scan": "required",
    "retention": {
      "kind": "permanent"
    }
  }
] as const;
export const applicationBlobStores = [
  {
    "id": "blob-store.media-store",
    "name": "MediaStore",
    "kind": "blobStore",
    "encryption": "none",
    "versioning": "enabled",
    "transfer": "direct",
    "capabilities": [
      "checksums",
      "versioning",
      "directUpload",
      "directDownload"
    ]
  }
] as const;
export const applicationAssetManifest = {
  "definitions": [
    {
      "id": "asset.restaurant-image",
      "name": "RestaurantImage",
      "kind": "asset",
      "content": "image",
      "mediaTypes": [
        "image/jpeg",
        "image/png",
        "image/webp"
      ],
      "maximumBytes": 10485760,
      "access": "owner",
      "ownership": "uploader",
      "scan": "required",
      "retention": {
        "kind": "permanent"
      }
    }
  ],
  "stores": [
    {
      "id": "blob-store.media-store",
      "name": "MediaStore",
      "kind": "blobStore",
      "encryption": "none",
      "versioning": "enabled",
      "transfer": "direct",
      "capabilities": [
        "checksums",
        "versioning",
        "directUpload",
        "directDownload"
      ]
    }
  ],
  "bindings": [
    {
      "storeId": "blob-store.media-store",
      "assetId": "asset.restaurant-image"
    }
  ]
} as const;

export type ApplicationAssetName = "RestaurantImage";

export const applicationQueryCacheManifest = {
  "caches": [
    {
      "id": "query-cache.restaurant-search",
      "name": "RestaurantSearchCache",
      "kind": "queryCache",
      "keyFields": [
        "search",
        "limit",
        "offset"
      ],
      "ttlSeconds": 60,
      "staleWhileRevalidateSeconds": 30,
      "stampede": "singleFlight",
      "queryId": "query.restaurant.search",
      "queryName": "SearchRestaurants",
      "invalidationEvents": [
        "RestaurantActiveChanged"
      ]
    }
  ]
} as const;

export const applicationKeyValueStores = [
  {
    "id": "key-value-store.runtime-state",
    "name": "RuntimeState",
    "kind": "keyValueStore",
    "namespaces": [
      "idempotency",
      "rateLimits",
      "webhookReplay"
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
  }
] as const;
export const applicationRateLimits = [
  {
    "id": "rate-limit.restaurant-search",
    "name": "RestaurantSearchLimit",
    "kind": "rateLimit",
    "namespace": "rateLimits",
    "key": "principal",
    "permits": 60,
    "windowSeconds": 60,
    "burst": 20,
    "unavailable": "deny",
    "targetId": "query.restaurant.search",
    "targetName": "SearchRestaurants"
  }
] as const;
export const applicationIdempotencyPolicies = [
  {
    "id": "idempotency-policy.restaurant-toggle",
    "name": "RestaurantToggleIdempotency",
    "kind": "idempotencyPolicy",
    "namespace": "idempotency",
    "requirement": "required",
    "retentionSeconds": 86400,
    "targetId": "action.restaurant.toggle-active",
    "targetName": "ToggleRestaurantActive"
  }
] as const;
export const applicationWebhooks = [
  {
    "id": "webhook.restaurant-status-outbound",
    "name": "RestaurantStatusOutbound",
    "kind": "webhook",
    "direction": "sends",
    "signing": "hmacSha256",
    "secretConfigurationKeys": [
      "RESTAURANT_WEBHOOK_SECRET",
      "RESTAURANT_WEBHOOK_PREVIOUS_SECRET"
    ],
    "endpointConfigurationKey": "RESTAURANT_WEBHOOK_ENDPOINT",
    "retries": 8,
    "backoff": "exponential",
    "timeoutSeconds": 10,
    "deadLetter": true,
    "events": [
      "RestaurantActiveChanged"
    ]
  },
  {
    "id": "webhook.partner-status-inbound",
    "name": "PartnerStatusInbound",
    "kind": "webhook",
    "direction": "receives",
    "signing": "hmacSha256",
    "secretConfigurationKeys": [
      "PARTNER_WEBHOOK_SECRET",
      "PARTNER_WEBHOOK_PREVIOUS_SECRET"
    ],
    "replayWindowSeconds": 300,
    "replayNamespace": "webhookReplay",
    "events": [
      "RestaurantActiveChanged"
    ]
  }
] as const;
export const applicationAudits = [
  {
    "id": "audit.restaurant-administration",
    "name": "RestaurantAdministration",
    "kind": "audit",
    "actor": "principal",
    "subjectInput": "id",
    "retentionSeconds": 220752000,
    "redactInputs": [],
    "captureInput": true,
    "captureResult": false,
    "unavailable": "deny",
    "mutations": [
      "SetRestaurantActive"
    ]
  }
] as const;
export const applicationSearchIndexes = [
  {
    "id": "search-index.restaurant",
    "name": "RestaurantSearchProjection",
    "kind": "searchIndex",
    "documentId": "id",
    "fields": [
      {
        "name": "name",
        "type": "text",
        "capabilities": [
          "searchable",
          "stored"
        ]
      },
      {
        "name": "capacity",
        "type": "integer",
        "capabilities": [
          "filterable",
          "sortable",
          "stored"
        ]
      },
      {
        "name": "active",
        "type": "boolean",
        "capabilities": [
          "filterable",
          "stored"
        ]
      }
    ],
    "consistency": "eventual",
    "source": "Restaurant",
    "refreshEvents": [
      "RestaurantActiveChanged"
    ]
  }
] as const;
export const applicationVectorIndexes = [
  {
    "id": "vector-index.restaurant",
    "name": "RestaurantMeaning",
    "kind": "vectorIndex",
    "documentId": "id",
    "inputFields": [
      "name"
    ],
    "dimensions": 3,
    "metric": "cosine",
    "metadataFields": [
      "active",
      "capacity"
    ],
    "consistency": "eventual",
    "source": "Restaurant",
    "refreshEvents": [
      "RestaurantActiveChanged"
    ]
  }
] as const;

export type ApplicationAgentName = never;
export const applicationAgents = [] as const;
export const applicationAgentHandoffs = [] as const;
export const applicationProcesses = [] as const;
export const applicationConsistencyPolicies = [] as const;
export const applicationSagas = [] as const;
export const applicationEvolution = [] as const;
export const applicationSyncPolicies = [] as const;
export const applicationCollaborationPolicies = [] as const;
export const applicationSpecifications = [] as const;
export const applicationObservability = [] as const;
export const applicationPerformanceBudgets = [] as const;
export const applicationDataGovernance = [] as const;

export type UserSessionRole = "RestaurantAdmin";
export type UserSessionCapability = "ManageRestaurants";

export interface UserSessionState {
  principal: UserPrincipal;
  roles: UserSessionRole[];
  capabilities: UserSessionCapability[];
}

export const userSessionState = {
  mode: "authenticated",
  identity: "User",
  roles: ["RestaurantAdmin"],
  capabilities: ["ManageRestaurants"],
} as const;

export interface RestaurantActiveChangedEvent {
  id: string;
  active: boolean;
}

export interface RestaurantGroup {
  id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  name: string;
  restaurants: Array<Restaurant>;
}

export interface Restaurant {
  id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  name: RestaurantName;
  capacity: number;
  active: boolean;
  metadata?: RestaurantMetadata | null;
  group: RestaurantGroup;
}

export interface SearchRestaurantsParameters {
  search?: string | null;
  limit?: number;
  offset?: number;
}

export type SearchRestaurantsResult = { items: Array<RestaurantSummary>; pageInfo: { limit: number; offset: number; hasMore: boolean } };

export const searchRestaurantsQuery = {
  source: "Restaurant",
  alias: "restaurant",
  parameters: [{"name":"search","valueType":{"kind":"optional","value":{"kind":"primitive","name":"string"}},"defaultValue":null},{"name":"limit","valueType":{"kind":"primitive","name":"integer"},"defaultValue":20},{"name":"offset","valueType":{"kind":"primitive","name":"integer"},"defaultValue":0}],
  traversals: [{"path":{"kind":"path","root":"restaurant","segments":["group"]},"alias":"group","optional":false}],
  traversalRelations: ["RestaurantBelongsToGroup"],
  where: {"kind":"binary","operator":"or","left":{"kind":"binary","operator":"==","left":{"kind":"path","root":"search","segments":[],"target":{"kind":"parameter","name":"search","ownerId":"query.restaurant.search"}},"right":{"kind":"literal","value":null}},"right":{"kind":"binary","operator":"contains","left":{"kind":"path","root":"restaurant","segments":["name"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},"right":{"kind":"path","root":"search","segments":[],"target":{"kind":"parameter","name":"search","ownerId":"query.restaurant.search"}}}},
  orderBy: [{"expression":{"kind":"path","root":"restaurant","segments":["name"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},"direction":"ascending"}],
  pagination: {"limit":{"kind":"path","root":"limit","segments":[],"target":{"kind":"parameter","name":"limit","ownerId":"query.restaurant.search"}},"offset":{"kind":"path","root":"offset","segments":[],"target":{"kind":"parameter","name":"offset","ownerId":"query.restaurant.search"}}},
  groupBy: [{"kind":"path","root":"restaurant","segments":["id"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},{"kind":"path","root":"restaurant","segments":["name"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},{"kind":"path","root":"restaurant","segments":["capacity"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},{"kind":"path","root":"restaurant","segments":["active"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}},{"kind":"path","root":"group","segments":["name"],"target":{"kind":"queryAlias","name":"group","queryId":"query.restaurant.search","entityId":"entity.restaurant-group"}}],
  select: [{"name":"id","expression":{"kind":"path","root":"restaurant","segments":["id"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}}},{"name":"name","expression":{"kind":"path","root":"restaurant","segments":["name"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}}},{"name":"capacity","expression":{"kind":"path","root":"restaurant","segments":["capacity"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}}},{"name":"active","expression":{"kind":"path","root":"restaurant","segments":["active"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}}},{"name":"groupName","expression":{"kind":"path","root":"group","segments":["name"],"target":{"kind":"queryAlias","name":"group","queryId":"query.restaurant.search","entityId":"entity.restaurant-group"}}},{"name":"groupCount","expression":{"kind":"aggregate","function":"count","operand":{"kind":"path","root":"restaurant","segments":["group"],"target":{"kind":"queryAlias","name":"restaurant","queryId":"query.restaurant.search","entityId":"entity.restaurant"}}}}],
  cardinality: "page",
  requires: ["ManageRestaurants"],
} as const;

export async function searchRestaurants(
  runtime: ApplicationRuntime,
  principal: Principal,
  parameters: SearchRestaurantsParameters,
): Promise<SearchRestaurantsResult> {
  await runtime.authorize(principal, "ManageRestaurants");
  return runtime.query<SearchRestaurantsResult>(
    "SearchRestaurants",
    searchRestaurantsQuery,
    parameters as unknown as globalThis.Record<string, unknown>,
    undefined,
  );
}

export const restaurantBelongsToGroupRelation = {
  from: "Restaurant",
  to: "RestaurantGroup",
  property: "group",
  inverse: "restaurants",
  cardinality: "manyToOne",
  joinEntity: null,
  required: true,
} as const;

export const restaurantCapacityPositiveInvariant = {
  field: "capacity",
  condition: {"kind":"binary","operator":">","left":{"kind":"path","root":"capacity","segments":[],"target":{"kind":"local","name":"capacity","ownerId":"invariant.restaurant.capacity-positive"}},"right":{"kind":"literal","value":0}},
  message: "Restaurant capacity must be positive",
} as const;

export function validateRestaurantCapacityPositive(value: number): boolean {
  return value > 0;
}

export interface SetRestaurantActiveInput {
  id: string;
  active: boolean;
}

export async function setRestaurantActive(
  runtime: ApplicationRuntime,
  principal: Principal,
  input: SetRestaurantActiveInput,
): Promise<void> {
  return runtime.transaction("SetRestaurantActive", async () => runtime.audit(
    {
      policy: "RestaurantAdministration",
      action: "SetRestaurantActive",
      actorId: principal.id,
      subjectType: "Restaurant",
      subjectId: String(input.id),
      input: input as unknown as Readonly<globalThis.Record<string, unknown>>,
    },
    async () => {
        await runtime.authorize(principal, "ManageRestaurants");
    },
    async () => {
      if (!((input.id !== ""))) {
        throw new Error("Restaurant id is required");
      }

      await runtime.update<Restaurant>("Restaurant", input.id, { "active": input.active });

      await runtime.emit<RestaurantActiveChangedEvent>("RestaurantActiveChanged", { "id": input.id, "active": input.active });
    },
  ));
}

export function toggleRestaurantActive(
  runtime: ApplicationRuntime,
  principal: Principal,
  input: SetRestaurantActiveInput,
): ReturnType<typeof setRestaurantActive> {
  return setRestaurantActive(runtime, principal, input);
}

export const contentForegroundDesignToken = {
  "id": "design-token.content-foreground",
  "role": "content.foreground",
  "category": "color",
  "values": [
    {
      "mode": "light",
      "value": "#18181b"
    },
    {
      "mode": "dark",
      "value": "#fafafa"
    }
  ]
} as const;

export const contentTypographyDesignToken = {
  "id": "design-token.content-typography",
  "role": "content.typography",
  "category": "typography",
  "values": [
    {
      "mode": "light",
      "value": "system-ui"
    },
    {
      "mode": "dark",
      "value": "system-ui"
    }
  ]
} as const;

export const layoutSpacingDesignToken = {
  "id": "design-token.layout-spacing",
  "role": "layout.spacing",
  "category": "spacing",
  "values": [
    {
      "mode": "light",
      "value": 12
    },
    {
      "mode": "dark",
      "value": 12
    }
  ]
} as const;

export const slotSpacingDesignToken = {
  "id": "design-token.slot-spacing",
  "role": "slot.spacing",
  "category": "spacing",
  "values": [
    {
      "mode": "light",
      "value": 8
    },
    {
      "mode": "dark",
      "value": 8
    }
  ]
} as const;

export const collectionSpacingDesignToken = {
  "id": "design-token.collection-spacing",
  "role": "collection.spacing",
  "category": "spacing",
  "values": [
    {
      "mode": "light",
      "value": 8
    },
    {
      "mode": "dark",
      "value": 8
    }
  ]
} as const;

export const controlBackgroundDesignToken = {
  "id": "design-token.control-background",
  "role": "control.background",
  "category": "color",
  "values": [
    {
      "mode": "light",
      "value": "#18181b"
    },
    {
      "mode": "dark",
      "value": "#fafafa"
    }
  ]
} as const;

export const controlForegroundDesignToken = {
  "id": "design-token.control-foreground",
  "role": "control.foreground",
  "category": "color",
  "values": [
    {
      "mode": "light",
      "value": "#fafafa"
    },
    {
      "mode": "dark",
      "value": "#18181b"
    }
  ]
} as const;

export const controlRadiusDesignToken = {
  "id": "design-token.control-radius",
  "role": "control.radius",
  "category": "radius",
  "values": [
    {
      "mode": "light",
      "value": 6
    },
    {
      "mode": "dark",
      "value": 6
    }
  ]
} as const;

export const controlSpacingDesignToken = {
  "id": "design-token.control-spacing",
  "role": "control.spacing",
  "category": "spacing",
  "values": [
    {
      "mode": "light",
      "value": 8
    },
    {
      "mode": "dark",
      "value": 8
    }
  ]
} as const;

export const componentBackgroundDesignToken = {
  "id": "design-token.component-background",
  "role": "component.background",
  "category": "color",
  "values": [
    {
      "mode": "light",
      "value": "#ffffff"
    },
    {
      "mode": "dark",
      "value": "#09090b"
    }
  ]
} as const;

export const componentForegroundDesignToken = {
  "id": "design-token.component-foreground",
  "role": "component.foreground",
  "category": "color",
  "values": [
    {
      "mode": "light",
      "value": "#18181b"
    },
    {
      "mode": "dark",
      "value": "#fafafa"
    }
  ]
} as const;

export const componentRadiusDesignToken = {
  "id": "design-token.component-radius",
  "role": "component.radius",
  "category": "radius",
  "values": [
    {
      "mode": "light",
      "value": 8
    },
    {
      "mode": "dark",
      "value": 8
    }
  ]
} as const;

export type ApplicationThemeMode = "dark" | "light";

export const applicationTheme = {
  "modes": [
    "dark",
    "light"
  ],
  "tokens": [
    {
      "id": "design-token.content-foreground",
      "name": "ContentForeground",
      "role": "content.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#18181b"
        },
        {
          "mode": "dark",
          "value": "#fafafa"
        }
      ]
    },
    {
      "id": "design-token.content-typography",
      "name": "ContentTypography",
      "role": "content.typography",
      "category": "typography",
      "values": [
        {
          "mode": "light",
          "value": "system-ui"
        },
        {
          "mode": "dark",
          "value": "system-ui"
        }
      ]
    },
    {
      "id": "design-token.layout-spacing",
      "name": "LayoutSpacing",
      "role": "layout.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 12
        },
        {
          "mode": "dark",
          "value": 12
        }
      ]
    },
    {
      "id": "design-token.slot-spacing",
      "name": "SlotSpacing",
      "role": "slot.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 8
        },
        {
          "mode": "dark",
          "value": 8
        }
      ]
    },
    {
      "id": "design-token.collection-spacing",
      "name": "CollectionSpacing",
      "role": "collection.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 8
        },
        {
          "mode": "dark",
          "value": 8
        }
      ]
    },
    {
      "id": "design-token.control-background",
      "name": "ControlBackground",
      "role": "control.background",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#18181b"
        },
        {
          "mode": "dark",
          "value": "#fafafa"
        }
      ]
    },
    {
      "id": "design-token.control-foreground",
      "name": "ControlForeground",
      "role": "control.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#fafafa"
        },
        {
          "mode": "dark",
          "value": "#18181b"
        }
      ]
    },
    {
      "id": "design-token.control-radius",
      "name": "ControlRadius",
      "role": "control.radius",
      "category": "radius",
      "values": [
        {
          "mode": "light",
          "value": 6
        },
        {
          "mode": "dark",
          "value": 6
        }
      ]
    },
    {
      "id": "design-token.control-spacing",
      "name": "ControlSpacing",
      "role": "control.spacing",
      "category": "spacing",
      "values": [
        {
          "mode": "light",
          "value": 8
        },
        {
          "mode": "dark",
          "value": 8
        }
      ]
    },
    {
      "id": "design-token.component-background",
      "name": "ComponentBackground",
      "role": "component.background",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#ffffff"
        },
        {
          "mode": "dark",
          "value": "#09090b"
        }
      ]
    },
    {
      "id": "design-token.component-foreground",
      "name": "ComponentForeground",
      "role": "component.foreground",
      "category": "color",
      "values": [
        {
          "mode": "light",
          "value": "#18181b"
        },
        {
          "mode": "dark",
          "value": "#fafafa"
        }
      ]
    },
    {
      "id": "design-token.component-radius",
      "name": "ComponentRadius",
      "role": "component.radius",
      "category": "radius",
      "values": [
        {
          "mode": "light",
          "value": 8
        },
        {
          "mode": "dark",
          "value": 8
        }
      ]
    }
  ]
} as const;

export interface RestaurantToggleProps {
  restaurant: RestaurantSummary;
}

export const restaurantToggleComponent = {
  id: "component.restaurant.toggle",
  props: ["restaurant"],
  slots: ["context"],
  variants: ["compact"],
  localState: ["RestaurantToggleUi"],
  emittedEvents: ["RestaurantActiveChanged"],
  render: [
  {
    "kind": "stack",
    "direction": "horizontal",
    "gap": 8,
    "padding": 4,
    "alignment": "center",
    "children": [
      {
        "kind": "text",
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
        }
      },
      {
        "kind": "slot",
        "name": "context",
        "fallback": [
          {
            "kind": "text",
            "value": {
              "kind": "literal",
              "value": "Restaurant status"
            }
          }
        ]
      },
      {
        "kind": "conditional",
        "condition": {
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
        "children": [
          {
            "kind": "text",
            "value": {
              "kind": "literal",
              "value": "Saving restaurant"
            }
          }
        ],
        "alternate": []
      },
      {
        "kind": "text",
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
        }
      },
      {
        "kind": "conditional",
        "condition": {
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
        "children": [
          {
            "kind": "button",
            "label": "Toggle active",
            "handler": {
              "kind": "dispatch",
              "actionId": "action.restaurant.toggle-active",
              "arguments": [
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
          }
        ],
        "alternate": []
      }
    ]
  }
],
} as const;

export const refreshRestaurantViewsEffect = {
  event: "RestaurantActiveChanged",
  handler: "refreshRestaurantViews",
} as const;

export interface NotificationGatewayPort {
  notifyRestaurantSubscribers(input: unknown): Promise<unknown>;
}

export const notificationGatewayIntegration = {
  operations: [{"name":"notifyRestaurantSubscribers","parameters":[],"resultType":{"kind":"primitive","name":"boolean"},"legacy":true}],
} as const;

export type auditRestaurantStatusHandler = () => Promise<boolean>;
export interface ExternHandlers { auditRestaurantStatus(): Promise<boolean>; }

export type notifyRestaurantSubscribersHandler = () => Promise<boolean>;
export interface ExternHandlers { notifyRestaurantSubscribers(): Promise<boolean>; }

export type refreshRestaurantViewsHandler = () => Promise<boolean>;
export interface ExternHandlers { refreshRestaurantViews(): Promise<boolean>; }

export const auditRestaurantStatusJob = {
  execution: "background",
  handler: "auditRestaurantStatus",
  calls: [],
  retry: { retries: 3, backoff: "exponential" },
} as const;

export const notifyRestaurantSubscribersJob = {
  execution: "background",
  handler: "notifyRestaurantSubscribers",
  calls: [{"integration":"NotificationGateway","operation":"notifyRestaurantSubscribers"}],
  retry: { retries: 5, backoff: "exponential" },
} as const;

export const restaurantStatusPropagationWorkflow = {
  trigger: "RestaurantActiveChanged",
  steps: ["AuditRestaurantStatus","NotifyRestaurantSubscribers"],
  failurePolicy: "halt",
} as const;

export const restaurantUpdatesSubscription = {
  event: "RestaurantActiveChanged",
  refreshes: ["Restaurants"],
} as const;

export const restaurantsServerState = {
  query: "SearchRestaurants",
  refreshOn: ["RestaurantUpdates"],
} as const;

export interface RestaurantToggleUiState {
  showInactive: boolean;
}

export const restaurantToggleUiLocalState = {
  owner: "RestaurantToggle",
  fields: [{"name":"showInactive","valueType":{"kind":"primitive","name":"boolean"}}],
} as const;

export const hideInactiveDerivedState = {
  source: { state: "RestaurantToggleUi", field: "showInactive" },
  expression: {"kind":"unary","operator":"not","operand":{"kind":"path","root":"state","segments":["showInactive"],"target":{"kind":"state","name":"state","stateId":"local-state.restaurant-toggle-ui"}}},
  exposeTo: ["RestaurantToggle"],
} as const;

export function deriveHideInactive(state: RestaurantToggleUiState): boolean {
  return !state.showInactive;
}

export const restaurantListView = {
  title: "Restaurants",
  data: "Restaurants",
  renders: ["RestaurantToggle"],
  render: [
  {
    "kind": "scroll",
    "axis": "vertical",
    "children": [
      {
        "kind": "repeat",
        "item": "restaurant",
        "collection": {
          "kind": "path",
          "root": "data",
          "segments": [
            "items"
          ],
          "target": {
            "kind": "builtin",
            "name": "data"
          }
        },
        "children": [
          {
            "kind": "componentInstance",
            "id": "view.restaurant.list.instance.restaurant-toggle",
            "componentId": "component.restaurant.toggle",
            "bindings": [
              {
                "prop": "restaurant",
                "value": {
                  "kind": "path",
                  "root": "restaurant",
                  "segments": [],
                  "target": {
                    "kind": "local",
                    "name": "restaurant",
                    "ownerId": "view.restaurant.list"
                  }
                }
              }
            ],
            "slots": [
              {
                "slot": "context",
                "children": [
                  {
                    "kind": "text",
                    "value": {
                      "kind": "path",
                      "root": "restaurant",
                      "segments": [
                        "active"
                      ],
                      "target": {
                        "kind": "local",
                        "name": "restaurant",
                        "ownerId": "view.restaurant.list"
                      }
                    }
                  }
                ]
              }
            ],
            "children": [],
            "variants": [
              "compact"
            ]
          }
        ],
        "loading": [],
        "empty": [],
        "error": []
      }
    ]
  }
],
} as const;

export const mainShellLayout = {
  type: "shell",
  regions: ["main"],
  placements: [{"region":"main","view":"RestaurantList"}],
} as const;

export const appNavigation = {
  layout: "MainShell",
  startRoute: "restaurants",
  presentation: "embedded",
  placement: "top",
  routes: [{"name":"restaurants","path":"/restaurants","view":"RestaurantList","requiredCapability":null,"tab":false}],
} as const;

export const productionRuntimeDeployment = {
  environment: "production",
  bindings: [{"integration":"NotificationGateway","configurationKey":"NOTIFICATION_ENDPOINT"}],
} as const;

export const localRuntimeDeployment = {
  environment: "local",
  bindings: [{"integration":"NotificationGateway","configurationKey":"NOTIFICATION_ENDPOINT"}],
} as const;

