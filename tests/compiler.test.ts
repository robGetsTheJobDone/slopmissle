import { describe, expect, it } from "vitest";
import {
  Fragment,
  createElement,
  isValidElement,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  h as createPreactElement,
  isValidElement as isValidPreactElement,
  type ComponentChild as PreactChild,
  type ComponentType as PreactComponentType,
} from "preact";
import { renderToString as renderPreactToString } from "preact-render-to-string";
import { compile, compileProject, CompileError } from "@slopmissle/dsl";
import {
  analyze,
  analyzeProviderCompatibility,
  applicationIrVocabulary,
  conceptImplementationStatus,
  inlineProviderFunctions,
  parseIr,
  parseSerializedIr,
  serializeIr,
  stubNodeKinds,
} from "@slopmissle/ir";
import { emitPostgres, emitPostgresExpression, emitPostgresMigration, emitPostgresQuery } from "@slopmissle/postgres";
import {
  lowerToRelational,
  planRelationalMigration,
} from "@slopmissle/relational";
import {
  assembleRuntime,
  compareRuntimeContracts,
  createAuthorizationEngine,
  createInMemoryRuntimeIdempotencyCoordinator,
  createRuntimeMutableReactiveValue,
  createRuntimeCursorCollection,
  createRuntimeCollectionMutationQueue,
  createRuntimeMutableConnectivitySource,
  createRuntimePaginatedCollection,
  loadRuntimeCollectionCheckpoint,
  loadRuntimeCollectionMutationCheckpoint,
  persistRuntimeCollectionCheckpoint,
  createRuntimeActionStateStore,
  createRuntimeQueryCache,
  createRuntimeCancellationSource,
  createRuntimeDiagnosticObserver,
  createRuntimeEventPump,
  createKeyValueRuntime,
  createKeyValueRuntimeRateLimiter,
  createRuntimeInvocationPolicyExecutor,
  createRuntimeLifecycleController,
  createRuntimeReactiveViewModel,
  enforceRuntimeContractPolicy,
  evaluateSlopmissleFunction,
  parseRuntimeCodecDocument,
  parseRuntimeAssembly,
  runAdapterConformanceChecks,
  RuntimeAssemblyError,
  AuthorizationDeniedError,
  RuntimeInvocationError,
  type RuntimeDiagnosticEvent,
  type RuntimeAuditRecord,
  RuntimeLifecycleError,
  RuntimeOptimisticCacheConflictError,
  RuntimePaginationError,
  RuntimeCollectionPersistenceError,
  RuntimeCollectionReconciliationError,
  RuntimeCollectionMutationAdmissionError,
  RuntimeCollectionMutationOperationalError,
  RuntimeCollectionMutationQueueError,
  RuntimeSubscriptionError,
  runtimeQueryCacheKey,
  type AssetStorageAdapter,
  type KeyValueStoreDefinition,
  type RuntimeSubscriptionSource,
} from "@slopmissle/runtime";
import {
  emitAdapterConformanceHarness,
  emitApplicationRuntimeComposition,
  emitRuntimeBootstrap,
  emitRuntimeCodecs,
  emitRuntimeDiagnostics,
  emitRuntimeEntrypoints,
  emitRuntimeLifecycleHost,
  emitRuntimeTransport,
  emitRuntimeTransportConformanceHarness,
  emitOpenApi,
  emitHttpJsonClient,
  emitTypeScript,
  createRuntimeCodecDocument,
} from "@slopmissle/typescript";

function runtimeBlobAdapterStub(): AssetStorageAdapter {
  return {
    capabilities: new Set(),
    beginUpload: async () => undefined,
    completeUpload: async () => undefined,
    abortUpload: async () => undefined,
    getMetadata: async () => undefined,
    createDownloadGrant: async () => undefined,
    recordScan: async () => undefined,
    delete: async () => undefined,
  } as unknown as AssetStorageAdapter;
}

const exampleRuntimeConfiguration = {
  NOTIFICATION_ENDPOINT: "internal-endpoint",
  S3_REGION: "us-east-1",
  S3_BUCKET: "assets",
  S3_ACCESS_KEY_ID: "test-access-key",
  S3_SECRET_ACCESS_KEY: "test-secret-key",
  REDIS_URL: "redis://localhost:6379",
  OPENSEARCH_URL: "https://search.example.test",
  OPENSEARCH_USERNAME: "search-user",
  OPENSEARCH_PASSWORD: "search-password",
  EMBEDDING_URL: "https://embeddings.example.test/v1/embeddings",
  EMBEDDING_API_KEY: "embedding-secret",
  DATABASE_URL: "postgres://localhost/test",
  RESTAURANT_WEBHOOK_SECRET: "outbound-current",
  RESTAURANT_WEBHOOK_PREVIOUS_SECRET: "outbound-previous",
  RESTAURANT_WEBHOOK_ENDPOINT: "https://example.test/webhooks",
  PARTNER_WEBHOOK_SECRET: "inbound-current",
  PARTNER_WEBHOOK_PREVIOUS_SECRET: "inbound-previous",
};
const exampleKeyValueAdapter = createMemoryKeyValueAdapter();
const exampleKeyValueRuntime = createKeyValueRuntime({
  id: "key-value-store.runtime-state",
  kind: "keyValueStore",
  name: "RuntimeState",
  namespaces: ["idempotency", "rateLimits", "webhookReplay"],
  durability: "recoverable",
  operations: ["get", "set", "delete", "setIfAbsent", "compareAndSet", "increment", "ttl"],
} satisfies KeyValueStoreDefinition, exampleKeyValueAdapter);
const exampleRateLimiter = createKeyValueRuntimeRateLimiter(exampleKeyValueRuntime);
import { emitSqlite, emitSqliteExpression, emitSqliteMigration, emitSqliteQuery } from "@slopmissle/sqlite";
import { createMemoryQueryCacheAdapter } from "@slopmissle/cache-memory";
import { createMemoryKeyValueAdapter } from "@slopmissle/key-value-memory";
import {
  assertUiTargetCapabilities,
  lowerToUi,
  parseUiIr,
  serializeUiIr,
  UiCapabilityError,
  UiLoweringError,
} from "@slopmissle/ui";
import {
  assertRendererHostConformance,
  createRendererStyleTemplate,
  createInMemoryRendererConformanceDriver,
  createInMemoryRendererTarget,
  createRendererPlan,
  extendRendererStyleTemplate,
  inMemoryRendererHost,
  mountReactiveRenderer,
  mountRenderer,
  parseRendererPlan,
  RendererCapabilityError,
  RendererStyleTemplateError,
  resolveRendererStyle,
  semanticRendererStyleTemplate,
  serializeRendererPlan,
  snapshotInMemoryRenderer,
} from "@slopmissle/renderer";
import {
  assertRendererTemplateConformance,
  assessRendererTemplateCompatibility,
  createRendererTemplatePackage,
  createRendererTemplateRegistry,
  parseRendererTemplatePackage,
  RendererTemplatePackageError,
  serializeRendererTemplatePackage,
} from "@slopmissle/renderer-template";
import { shadcnRendererTemplatePackage } from "../examples/templates/shadcn.js";
import { antDesignRendererTemplatePackage } from "../examples/templates/ant-design.js";
import { expoNativeRendererTemplatePackage } from "../examples/templates/expo-native.js";
import {
  assertReactDomTemplateCatalog,
  createReactDomCommandHandler,
  createReactDomRendererHost,
  createReactDomRendererConformanceDriver,
  hydrateReactDomRenderer,
  mountReactDomRenderer,
  parseReactDomHydrationMetadata,
  ReactDomCatalogError,
  ReactDomHydrationError,
  renderReactDomPlanToString,
  renderReactDomViewModelToString,
  serializeReactDomHydrationMetadata,
  type ReactDomRootFactory,
} from "@slopmissle/react-dom";
import {
  createPreactDomCommandHandler,
  createPreactDomRendererConformanceDriver,
  createPreactDomRendererHost,
  hydratePreactDomRenderer,
  mountPreactDomRenderer,
  parsePreactDomHydrationMetadata,
  PreactDomCatalogError,
  PreactDomHydrationError,
  renderPreactDomPlanToString,
  renderPreactDomViewModelToString,
  serializePreactDomHydrationMetadata,
  type PreactDomRootFactory,
} from "@slopmissle/preact-dom";
import {
  createExpoCommandHandler,
  createExpoEnvironmentBridge,
  createExpoMutableValueSource,
  createExpoRendererConformanceDriver,
  createExpoRendererHost,
  createExpoRendererRootComponent,
  createExpoRendererTarget,
  mountExpoRenderer,
  registerExpoRendererRoot,
  resolveExpoEnvironmentFrameStyle,
  resolveExpoResponsiveGrid,
  ExpoResponsiveLayoutError,
  ExpoCollectionVirtualizationError,
  type ExpoNativePrimitives,
} from "@slopmissle/expo";
import {
  createHttpJsonConformanceDriver,
  createHttpJsonTransportAdapter,
  HttpJsonResponseError,
} from "@slopmissle/http-json";
import { composeApplicationRuntime as composeExampleRuntime } from "../examples/restaurant/generated/runtime.composition.js";
import {
  createApplicationEntrypoints as createExampleEntrypoints,
  type ApplicationEntrypoints as ExampleApplicationEntrypoints,
} from "../examples/restaurant/generated/runtime.entrypoints.js";
import { runtimeCodecDocument } from "../examples/restaurant/generated/runtime.codecs.js";
import {
  createApplicationEventPump as createExampleEventPump,
  createApplicationCachedClient as createExampleCachedClient,
  createApplicationClient as createExampleClient,
  createRestaurantToggleViewModel,
  type ApplicationOptimisticCacheTransaction as ExampleOptimisticCacheTransaction,
} from "../examples/restaurant/generated/runtime.client.js";
import {
  createApplicationTransportDispatcher,
  runtimeTransportManifest,
  type ApplicationTransportInvocation,
} from "../examples/restaurant/generated/runtime.transport.js";
import { runApplicationTransportConformance } from "../examples/restaurant/generated/runtime.transport.conformance.js";

const source = `app Bistro

entity Restaurant {
  name: string required
  capacity: integer
}

persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}

query ListRestaurants {
  from Restaurant
  select name, capacity
}

view RestaurantList {
  title "Restaurants"
  data ListRestaurants
}`;

describe("the first compiler slice", () => {
  it("tracks every concept in the seven-layer vocabulary", () => {
    const concepts = Object.values(applicationIrVocabulary).flat();

    expect(concepts).toHaveLength(32);
    expect(Object.keys(conceptImplementationStatus)).toHaveLength(32);
    expect(conceptImplementationStatus.entity).toBe("implemented");
    expect(conceptImplementationStatus.type).toBe("implemented");
    expect(conceptImplementationStatus.policy).toBe("implemented");
    expect(conceptImplementationStatus.transaction).toBe("implemented");
    expect(conceptImplementationStatus.event).toBe("implemented");
    expect(conceptImplementationStatus.effect).toBe("implemented");
    expect(conceptImplementationStatus.subscription).toBe("implemented");
    expect(conceptImplementationStatus.serverState).toBe("implemented");
    expect(conceptImplementationStatus.workflow).toBe("implemented");
    expect(conceptImplementationStatus.job).toBe("implemented");
    expect(conceptImplementationStatus.relation).toBe("implemented");
    expect(conceptImplementationStatus.invariant).toBe("implemented");
    expect(conceptImplementationStatus.layout).toBe("implemented");
    expect(conceptImplementationStatus.navigation).toBe("implemented");
    expect(conceptImplementationStatus.localState).toBe("implemented");
    expect(conceptImplementationStatus.derivedState).toBe("implemented");
    expect(conceptImplementationStatus.sessionState).toBe("implemented");
    expect(conceptImplementationStatus.integration).toBe("implemented");
    expect(conceptImplementationStatus.deployment).toBe("implemented");
    expect(conceptImplementationStatus.persistence).toBe("implemented");
    expect(conceptImplementationStatus.designToken).toBe("implemented");
    expect(conceptImplementationStatus.designAsset).toBe("implemented");
    expect(conceptImplementationStatus.designSystem).toBe("implemented");
  });

  it("accepts every stubbed concept as a typed graph node", () => {
    const root = { id: "app.stubs", kind: "application", name: "Stubs" } as const;
    const nodes = stubNodeKinds.map((kind, index) => ({
      id: `stub.concept-${index}`,
      kind,
      name: `${kind} placeholder`,
    }));
    const ir = parseIr({
      schemaVersion: 1,
      root: root.id,
      nodes: [root, ...nodes],
      edges: nodes.map((node) => ({
        kind: "contains",
        from: root.id,
        to: node.id,
      })),
    });

    expect(stubNodeKinds).toHaveLength(0);
    expect(analyze(ir)).toEqual([]);
  });

  it("preserves explicit identity across a rename", () => {
    const before = compile(`app Demo identity "app.stable"
entity Restaurant identity "entity.stable" {
  name: string required identity "field.stable.name"
}`);
    const after = compile(`app RenamedDemo identity "app.stable"
entity Venue identity "entity.stable" {
  displayName: string required identity "field.stable.name"
}`);

    expect(after.nodes.map((node) => node.id)).toEqual(
      before.nodes.map((node) => node.id),
    );
  });

  it("models recursive application types instead of primitive strings", () => {
    const typed = compile(`app Bistro
type RestaurantName = string
type RestaurantMetadata = object {
  tags: list<string>
  note: optional<string>
  group: reference<RestaurantGroup>
  status: union<string, integer>
}
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  name: RestaurantName required
  metadata: optional<RestaurantMetadata>
}
persistence PrimaryStore {
  stores RestaurantGroup, Restaurant
  consistency transactional
}`);

    expect(typed.nodes).toContainEqual({
      id: "type.restaurant-name",
      kind: "type",
      name: "RestaurantName",
      value: { kind: "primitive", name: "string" },
    });
    expect(typed.nodes).toContainEqual(
      expect.objectContaining({
        id: "type.restaurant-metadata",
        kind: "type",
        value: {
          kind: "object",
          fields: [
            {
              name: "tags",
              valueType: {
                kind: "list",
                item: { kind: "primitive", name: "string" },
              },
            },
            {
              name: "note",
              valueType: {
                kind: "optional",
                value: { kind: "primitive", name: "string" },
              },
            },
            {
              name: "group",
              valueType: {
                kind: "reference",
                entityId: "entity.restaurant-group",
              },
            },
            {
              name: "status",
              valueType: {
                kind: "union",
                members: [
                  { kind: "primitive", name: "string" },
                  { kind: "primitive", name: "integer" },
                ],
              },
            },
          ],
        },
      }),
    );

    const generated = emitTypeScript(typed);
    expect(generated).toContain("export type RestaurantName = string;");
    expect(generated).toContain(
      "export type RestaurantMetadata = { tags: Array<string>; note: string | null; group: RestaurantGroup; status: string | number; };",
    );
    expect(generated).toContain("name: RestaurantName;");
    expect(generated).toContain("metadata?: RestaurantMetadata | null;");

    const relational = lowerToRelational(typed);
    const restaurant = relational.databases[0]?.tables.find(
      (table) => table.name === "restaurant",
    );
    expect(restaurant?.columns).toContainEqual(
      expect.objectContaining({ name: "metadata", type: "json", nullable: true }),
    );
    expect(emitPostgres(relational)).toContain("metadata jsonb");
    expect(emitSqlite(relational)).toContain(
      "metadata text check (json_valid(metadata))",
    );
  });

  it("resolves named aliases during mutation type checking", () => {
    const typedMutation = compile(`app Bistro
type RestaurantName = string
entity Restaurant {
  name: RestaurantName required
}
mutation RenameRestaurant {
  update Restaurant by id
  input id: string required
  input name: string required
  set name from name
}`);

    expect(typedMutation.nodes).toContainEqual(
      expect.objectContaining({ kind: "type", name: "RestaurantName" }),
    );
  });

  it("infers query result fields from the owning entity and traversal alias", () => {
    const project = compileProject(`app Demo
entity First {
  value: string required
}
entity Second {
  value: integer required
}
relation FirstBelongsToSecond {
  from First
  to Second
  as second
  cardinality manyToOne
  required
}
persistence Store {
  stores First, Second
  consistency transactional
}
query ReadValues {
  from First as first
  traverse first.second as second
  select {
    firstValue: first.value
    secondValue: second.value
  }
}
target Test {
  persistence Store
  dialect postgres
}`);
    const manifest = assembleRuntime(project.application, project.targets[0]!);
    const generated = emitTypeScript(project.application);
    const codecs = createRuntimeCodecDocument(project.application, manifest);

    expect(generated).toContain("firstValue: string;");
    expect(generated).toContain("secondValue: number;");
    expect(codecs.definitions.ReadValuesItem).toEqual({
      type: "object",
      properties: {
        firstValue: { type: "string" },
        secondValue: { type: "integer" },
      },
      required: ["firstValue", "secondValue"],
      additionalProperties: false,
    });
  });

  it("rejects cyclic named types", () => {
    expect(() =>
      compile(`app Bistro
type First = Second
type Second = First`),
    ).toThrow("CYCLIC_NAMED_TYPE");
  });

  it("rejects unknown named and reference targets", () => {
    expect(() =>
      compile(`app Bistro
entity Restaurant {
  name: MissingType
}`),
    ).toThrow("UNKNOWN_NAMED_TYPE");

    expect(() =>
      compile(`app Bistro
entity Restaurant {
  group: reference<MissingEntity>
}`),
    ).toThrow("UNKNOWN_REFERENCE_ENTITY");
  });

  it("lowers direct reference fields to indexed foreign keys", () => {
    const referenced = compile(`app Bistro
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  group: reference<RestaurantGroup> required
}
persistence PrimaryStore {
  stores Restaurant, RestaurantGroup
  consistency transactional
}`);
    const relational = lowerToRelational(referenced);
    const restaurant = relational.databases[0]?.tables.find(
      (table) => table.name === "restaurant",
    );
    expect(restaurant?.columns).toContainEqual(
      expect.objectContaining({ name: "group", type: "uuid", nullable: false }),
    );
    expect(restaurant?.foreignKeys).toContainEqual(
      expect.objectContaining({
        name: "restaurant_group_fk",
        targetTableName: "restaurant_group",
      }),
    );
  });

  it("requires persisted direct reference targets in the same boundary", () => {
    const invalid = `app Bistro
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  group: reference<RestaurantGroup> required
}
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}`;

    expect(() => compile(invalid)).toThrow("REFERENCE_TARGET_NOT_STORED");
  });

  it("lowers the DSL into a typed semantic graph", () => {
    const ir = compile(source);

    expect(ir.root).toBe("app.bistro");
    expect(ir.nodes).toHaveLength(7);
    expect(ir.edges).toContainEqual({
      kind: "reads",
      from: "query.list-restaurants",
      to: "entity.restaurant",
    });
    expect(ir.edges).toContainEqual({
      kind: "binds",
      from: "view.restaurant-list",
      to: "query.list-restaurants",
    });
  });

  it("rejects a dangling semantic reference", () => {
    const invalidSource = `app Bistro
query ListRestaurants {
  from MissingRestaurant
  select name
}`;

    expect(() => compile(invalidSource)).toThrowError(CompileError);
    expect(() => compile(invalidSource)).toThrow("UNKNOWN_EDGE_TARGET");
  });

  it("reports Langium syntax diagnostics with source locations", () => {
    const invalidSource = `app Bistro
entity Restaurant {
  name string
}`;

    try {
      compile(invalidSource);
      throw new Error("Expected compilation to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(CompileError);
      const diagnostic = (error as CompileError).diagnostics[0];
      expect(diagnostic?.code).toBe("PARSER_ERROR");
      expect(diagnostic?.line).toBe(3);
      expect(diagnostic?.column).toBeGreaterThan(1);
    }
  });

  it("enforces typed edge rules", () => {
    const ir = parseIr({
      schemaVersion: 1,
      root: "app.demo",
      nodes: [
        { id: "app.demo", kind: "application", name: "Demo" },
        { id: "entity.user", kind: "entity", name: "User" },
      ],
      edges: [{ kind: "binds", from: "app.demo", to: "entity.user" }],
    });

    expect(analyze(ir)).toContainEqual({
      code: "INVALID_EDGE",
      message: "binds cannot connect application to entity",
      targetId: "app.demo",
    });
  });

  it("rejects query fields outside the source entity", () => {
    const invalidSource = `app Bistro
entity Restaurant {
  name: string required
}
query ListRestaurants {
  from Restaurant
  select missing
}`;

    expect(() => compile(invalidSource)).toThrow("UNKNOWN_EDGE_TARGET");
  });

  it("compiles typed, filtered, traversed, grouped, ordered, paged, computed, and secured queries", () => {
    const application = compile(`app Bistro
type RestaurantSummary = object {
  id: string
  name: string
  itemCount: integer
}
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  name: string required
}
relation RestaurantBelongsToGroup {
  from Restaurant
  to RestaurantGroup
  as group
  cardinality manyToOne
}
capability ViewRestaurants
identity User {
  claim roles: string many
}
role RestaurantReader {
  grants ViewRestaurants
}
query SearchRestaurants(
  search: optional<string> = null,
  limit: integer = 20,
  offset: integer = 0
): page<RestaurantSummary> {
  requires ViewRestaurants
  from Restaurant as restaurant
  traverse restaurant.group as group optional
  where search == null or restaurant.name contains search
  group by restaurant.id, restaurant.name
  order by restaurant.name ascending
  limit limit
  offset offset
  select {
    id: restaurant.id
    name: restaurant.name
    itemCount: count restaurant.group
  }
}
policy RestaurantReadersCanSearch {
  principal User
  role RestaurantReader
  authorizes SearchRestaurants
}`);

    const query = application.nodes.find(
      (node) => node.kind === "query" && node.name === "SearchRestaurants",
    );
    expect(query).toMatchObject({
      kind: "query",
      sourceAlias: "restaurant",
      cardinality: "page",
      parameters: [
        { name: "search", defaultValue: null },
        { name: "limit", defaultValue: 20 },
        { name: "offset", defaultValue: 0 },
      ],
      traversals: [
        {
          path: { kind: "path", root: "restaurant", segments: ["group"] },
          alias: "group",
          optional: true,
        },
      ],
      predicate: { kind: "binary", operator: "or" },
      orderBy: [{ direction: "ascending" }],
      pagination: {
        limit: { kind: "path", root: "limit", segments: [] },
        offset: { kind: "path", root: "offset", segments: [] },
      },
      groupBy: [
        { kind: "path", root: "restaurant", segments: ["id"] },
        { kind: "path", root: "restaurant", segments: ["name"] },
      ],
      selections: [
        { name: "id" },
        { name: "name" },
        { name: "itemCount", expression: { kind: "aggregate", function: "count" } },
      ],
      resultType: { kind: "named", typeId: "type.restaurant-summary" },
    });
    expect(application.edges).toContainEqual({
      kind: "traverses",
      from: "query.search-restaurants",
      to: "relation.restaurant-belongs-to-group",
    });
    expect(application.edges).toContainEqual({
      kind: "requires",
      from: "query.search-restaurants",
      to: "capability.view-restaurants",
    });
    expect(application.edges).toContainEqual({
      kind: "authorizes",
      from: "policy.restaurant-readers-can-search",
      to: "query.search-restaurants",
    });

    const generated = emitTypeScript(application);
    expect(generated).toContain("export interface SearchRestaurantsParameters");
    expect(generated).toContain("export type SearchRestaurantsResult = { items: Array<RestaurantSummary>");
    expect(generated).toContain('await runtime.authorize(principal, "ViewRestaurants")');
    expect(generated).toContain('cardinality: "page"');
  });

  it("rejects ill-typed query defaults, predicates, pagination, grouping, and results", () => {
    const invalidDefault = `app Bistro
entity Restaurant { name: string required }
query Search(limit: integer = "twenty"): many<reference<Restaurant>> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}`;
    expect(() => compile(invalidDefault)).toThrow(
      "QUERY_PARAMETER_DEFAULT_TYPE_MISMATCH",
    );

    const invalidPredicate = `app Bistro
entity Restaurant { name: string required }
query Search: many<reference<Restaurant>> {
  from Restaurant as restaurant
  where restaurant.name
  select { name: restaurant.name }
}`;
    expect(() => compile(invalidPredicate)).toThrow("QUERY_PREDICATE_NOT_BOOLEAN");

    const invalidPage = `app Bistro
type Summary = object { name: string }
entity Restaurant { name: string required }
query Search(limit: string = "all"): page<Summary> {
  from Restaurant as restaurant
  limit limit
  select { name: restaurant.name }
}`;
    expect(() => compile(invalidPage)).toThrow("INVALID_QUERY_PAGINATION_TYPE");

    const invalidGroup = `app Bistro
type Summary = object { name: string count: integer }
entity Restaurant { name: string required }
query Search: many<Summary> {
  from Restaurant as restaurant
  group by restaurant.id
  select {
    name: restaurant.name
    count: count restaurant.id
  }
}`;
    expect(() => compile(invalidGroup)).toThrow("UNGROUPED_QUERY_SELECTION");

    const invalidResult = `app Bistro
type Summary = object { name: integer }
entity Restaurant { name: string required }
query Search: many<Summary> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}`;
    expect(() => compile(invalidResult)).toThrow("QUERY_RESULT_TYPE_MISMATCH");
  });

  it("rejects invalid query traversals and missing query policy paths", () => {
    expect(() =>
      compile(`app Bistro
entity Restaurant { name: string required }
query Search: many<reference<Restaurant>> {
  from Restaurant as restaurant
  traverse restaurant.missing as missing
  select { name: restaurant.name }
}`),
    ).toThrow("UNKNOWN_QUERY_TRAVERSAL");

    expect(() =>
      compile(`app Bistro
entity Restaurant { name: string required }
capability ViewRestaurants
query Search: many<reference<Restaurant>> {
  requires ViewRestaurants
  from Restaurant as restaurant
  select { name: restaurant.name }
}`),
    ).toThrow("UNAUTHORIZED_QUERY");
  });

  it("preserves every explicit query result cardinality", () => {
    const application = compile(`app Bistro
type Summary = object { name: string }
entity Restaurant { name: string required }
query FindRestaurant: one<Summary> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}
query MaybeRestaurant: optionalOne<Summary> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}
query AllRestaurants: many<Summary> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}
query RestaurantPage: page<Summary> {
  from Restaurant as restaurant
  limit 20
  select { name: restaurant.name }
}`);

    expect(
      application.nodes
        .filter((node) => node.kind === "query")
        .map((query) => query.cardinality),
    ).toEqual(["one", "optionalOne", "many", "page"]);

    expect(() =>
      compile(`app Bistro
type Summary = object { name: string }
entity Restaurant { name: string required }
query Unbounded: page<Summary> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}`),
    ).toThrow("UNBOUNDED_PAGE_QUERY");
  });

  it("supports backtick-escaped field identifiers without leaking escapes into IR", () => {
    const application = compile(`app Bistro
type Summary = object { order: integer }
entity Restaurant { \`order\`: integer required }
query RestaurantOrder: many<Summary> {
  from Restaurant as restaurant
  select { order: restaurant.\`order\` }
}`);

    expect(application.nodes).toContainEqual({
      id: "entity.restaurant.field.order",
      kind: "field",
      name: "order",
      valueType: { kind: "primitive", name: "integer" },
      required: true,
    });
  });

  it("emits PostgreSQL from the graph", () => {
    expect(emitPostgres(lowerToRelational(compile(source)))).toContain(`create table restaurant (
  id uuid primary key,
  name text not null,
  capacity integer
);`);
  });

  it("compiles mutation, action, and component behavior", () => {
    const interaction = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
query ListRestaurants {
  from Restaurant
  select active
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
action ToggleRestaurantActive {
  invokes SetRestaurantActive
}
component RestaurantToggle {
  button "Toggle active"
  dispatches ToggleRestaurantActive
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
  renders RestaurantToggle
}`);

    expect(interaction.edges).toContainEqual({
      kind: "invokes",
      from: "action.toggle-restaurant-active",
      to: "mutation.set-restaurant-active",
    });
    expect(interaction.edges).toContainEqual({
      kind: "dispatches",
      from: "component.restaurant-toggle",
      to: "action.toggle-restaurant-active",
    });
    expect(interaction.edges).toContainEqual({
      kind: "renders",
      from: "view.restaurant-list",
      to: "component.restaurant-toggle",
    });

    const generated = emitTypeScript(interaction);
    expect(generated).toContain("export interface SetRestaurantActiveInput");
    expect(generated).toContain("active: input.active");
    expect(generated).toContain('label: "Toggle active"');
  });

  it("lowers reusable component definitions into recursive instance render trees", () => {
    const application = compile(`app Bistro
entity Restaurant {
  name: string required
  address: string required
}
query ListRestaurants: one<object { restaurant: reference<Restaurant> }> {
  from Restaurant as restaurant
  select {
    restaurant: restaurant
  }
}
mutation SelectRestaurant {
  update Restaurant by id
  input id: string required
  set name from id
}
action OpenRestaurant {
  invokes SelectRestaurant
}
component RestaurantCard(restaurant: reference<Restaurant>) {
  accepts slot actions
  variant compact
  stack vertical gap 8 padding 12 align start {
    text restaurant.name
    text restaurant.address
    slot actions { text "No actions" }
    button "Open" { dispatch OpenRestaurant }
    button "Back" { navigate restaurants }
  }
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
  instance RestaurantCard as firstCard variant compact {
    bind restaurant to data.restaurant
    fill actions { text "Details" }
  }
}
shellLayout MainShell {
  region main
  place RestaurantList in main
}
navigation AppNavigation {
  layout MainShell
  start restaurants
  route restaurants at "/restaurants" view RestaurantList
}`);

    const component = application.nodes.find(
      (node) => node.kind === "component" && node.name === "RestaurantCard",
    );
    expect(component).toMatchObject({
      kind: "component",
      props: [
        {
          name: "restaurant",
          valueType: {
            kind: "reference",
            entityId: "entity.restaurant",
          },
        },
      ],
      slots: ["actions"],
      variants: ["compact"],
      renderTree: [
        {
          kind: "stack",
          direction: "vertical",
          gap: 8,
          padding: 12,
        },
      ],
    });
    const view = application.nodes.find(
      (node) => node.kind === "view" && node.name === "RestaurantList",
    );
    expect(view).toMatchObject({
      kind: "view",
      renderTree: [
        {
          kind: "componentInstance",
          id: "view.restaurant-list.instance.first-card",
          componentId: "component.restaurant-card",
          bindings: [
            {
              prop: "restaurant",
              value: { kind: "path", root: "data", segments: ["restaurant"] },
            },
          ],
          variants: ["compact"],
          slots: [{ slot: "actions" }],
        },
      ],
    });
    expect(application.edges).toContainEqual({
      kind: "renders",
      from: "view.restaurant-list",
      to: "component.restaurant-card",
    });

    const generated = emitTypeScript(application);
    expect(generated).toContain("export interface RestaurantCardProps");
    expect(generated).toContain("restaurant: Restaurant;");
    expect(generated).toContain('"kind": "componentInstance"');
    expect(generated).toContain('type: "shell"');
  });

  it("preserves the complete recursive visual layout algebra", () => {
    const application = compile(`app Gallery
component LayoutGallery(showDetails: boolean, items: list<string>) {
  overlay {
    when showDetails {
      split ratio 50 {
        text "Summary"
        text "Details"
      }
    } else {
      text "Hidden"
    }
    scroll both {
      grid columns 2 gap 4 responsive mobile:1, desktop:4 {
        repeat item in items {
          text item
        }
      }
    }
  }
}`);

    const component = application.nodes.find(
      (node) => node.kind === "component" && node.name === "LayoutGallery",
    );
    expect(component?.kind).toBe("component");
    if (component?.kind !== "component") throw new Error("missing component");
    const serialized = JSON.stringify(component.renderTree);
    for (const kind of [
      "overlay",
      "conditional",
      "split",
      "scroll",
      "grid",
      "repeat",
      "text",
    ]) {
      expect(serialized).toContain(`\"kind\":\"${kind}\"`);
    }
    expect(serialized).toContain(
      '\"responsiveColumns\":[{\"breakpoint\":\"mobile\",\"columns\":1},{\"breakpoint\":\"desktop\",\"columns\":4}]',
    );
  });

  it("uses the shared expression algebra in component rendering and bindings", () => {
    const application = compile(`app Bistro
entity Restaurant { name: string required city: string required }
query Restaurants: one<object { name: string city: string }> {
  from Restaurant as restaurant
  select {
    name: restaurant.name
    city: restaurant.city
  }
}
component RestaurantLabel(
  name: string,
  city: string,
  disabled: boolean
) {
  stack vertical {
    text name + " — " + city
    when not disabled or city == "" {
      text if city == "" then "Unknown" else city
    }
  }
}
view RestaurantList {
  title "Restaurants"
  data Restaurants
  instance RestaurantLabel as label {
    bind name to data.name
    bind city to data.city
    bind disabled to false
  }
}`);

    const component = application.nodes.find(
      (node) => node.kind === "component" && node.name === "RestaurantLabel",
    );
    const view = application.nodes.find(
      (node) => node.kind === "view" && node.name === "RestaurantList",
    );
    expect(JSON.stringify(component)).toContain('"operator":"+"');
    expect(JSON.stringify(component)).toContain('"kind":"conditional"');
    expect(view).toMatchObject({
      kind: "view",
      renderTree: [
        {
          kind: "componentInstance",
          bindings: [
            { prop: "name", value: { kind: "path" } },
            { prop: "city", value: { kind: "path" } },
            { prop: "disabled", value: { kind: "literal", value: false } },
          ],
        },
      ],
    });
  });

  it("type-checks interface scopes across data, props, local state, derived state, session, repeats, and routes", () => {
    const application = compile(`app Bistro
entity Restaurant {
  name: string required
  active: boolean required
}
identity User {
  claim roles: string many
  claim email: string
}
capability ViewRestaurants
role Viewer { grants ViewRestaurants }
query Restaurants: many<object { id: string name: string active: boolean }> {
  requires ViewRestaurants
  from Restaurant as restaurant
  select {
    id: restaurant.id
    name: restaurant.name
    active: restaurant.active
  }
}
policy UsersCanViewRestaurants {
  principal User
  role Viewer
  authorizes Restaurants
}
sessionState UserSession {
  principal User
  roles Viewer
}
component RestaurantCard(id: string, name: string, active: boolean) {
  stack vertical {
    text name
    text session.principal.email
    when active and state.hideInactive {
      text state.saving
    }
    button "Details" { navigate details(id: id) }
  }
}
localState RestaurantCardUi {
  owner RestaurantCard
  field saving: boolean
  field showInactive: boolean
}
derivedState HideInactive {
  from RestaurantCardUi.showInactive
  compute not
  exposeTo RestaurantCard
}
view RestaurantList {
  title "Restaurants"
  data Restaurants
  repeat restaurant in data {
    instance RestaurantCard as card {
      bind id to restaurant.id
      bind name to restaurant.name
      bind active to restaurant.active
    }
  }
}
shellLayout MainShell {
  region main
  place RestaurantList in main
}
navigation AppNavigation {
  layout MainShell
  start restaurants
  route restaurants at "/restaurants" view RestaurantList
  route details at "/restaurants/:id" view RestaurantList
}
`);

    expect(application.nodes.some((node) => node.kind === "view")).toBe(true);
  });

  it("binds typed dispatched-action state into framework-neutral interface expressions", () => {
    const application = compile(`app Bistro
entity Restaurant { active: boolean required }
mutation SetRestaurantActive(id: string, active: boolean) {
  transaction { update Restaurant by id { active: active } }
}
action ToggleRestaurantActive { invokes SetRestaurantActive }
component RestaurantToggle(id: string, active: boolean) {
  stack vertical {
    when actionState.ToggleRestaurantActive.pending(object {
      id: id
      active: not active
    }) {
      text actionState.ToggleRestaurantActive.status(object {
        id: id
        active: not active
      })
    }
    text actionState.ToggleRestaurantActive.error(object {
      id: id
      active: not active
    })
    button "Toggle" {
      dispatch ToggleRestaurantActive(id: id, active: not active)
    }
  }
}`);

    const component = application.nodes.find(
      (node) => node.kind === "component" && node.name === "RestaurantToggle",
    );
    expect(component?.kind).toBe("component");
    if (component?.kind !== "component") throw new Error("missing component");
    const root = component.renderTree[0];
    if (root?.kind !== "stack") throw new Error("missing component stack");
    const button = root.children.find((node) => node.kind === "button");
    expect(button).toMatchObject({
      kind: "button",
      handler: {
        kind: "dispatch",
        actionId: "action.toggle-restaurant-active",
        arguments: [
          { name: "id", value: { kind: "path", root: "id", segments: [] } },
          { name: "active", value: { kind: "unary", operator: "not" } },
        ],
      },
    });
    const generated = emitTypeScript(application);
    expect(generated).toContain('"name": "actionState.ToggleRestaurantActive.error"');
    expect(generated).not.toContain("actionStateBindings");

    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.id === component.id);
    expect(ui.capabilities).toEqual(expect.arrayContaining([
      "actions",
      "conditionals",
      "flex-layout",
      "reactivity",
    ]));
    expect(surface).toMatchObject({
      kind: "component",
      roots: [
        { name: "id", source: "prop" },
        { name: "active", source: "prop" },
      ],
      nodes: [{ kind: "container", layout: { kind: "flex" } }],
    });
    expect(surface?.nodes[0]).toMatchObject({
      presentation: { recipe: "layout", variant: "flex" },
      accessibility: { role: "group", hidden: false },
      interaction: { focusable: false, operable: false },
    });
    const snapshot = serializeUiIr(ui);
    expect(snapshot).toContain('"action": "ToggleRestaurantActive"');
    expect(snapshot).toContain('"member": "pending"');
    expect(parseUiIr(JSON.parse(snapshot))).toEqual(ui);
    expect(snapshot).not.toMatch(/JSX|React|Preact|Expo Router|className|useState/);
    expect(() => assertUiTargetCapabilities(ui, {
      name: "minimal-text",
      capabilities: ["reactivity"],
    })).toThrow(UiCapabilityError);
    expect(() => assertUiTargetCapabilities(ui, {
      name: "complete-test-renderer",
      capabilities: ui.capabilities,
    })).not.toThrow();

    const broken = structuredClone(application);
    const brokenComponent = broken.nodes.find(
      (node) => node.kind === "component" && node.name === "RestaurantToggle",
    );
    if (brokenComponent?.kind !== "component") throw new Error("missing component");
    const brokenRoot = brokenComponent.renderTree[0];
    if (brokenRoot?.kind !== "stack") throw new Error("missing component stack");
    const brokenText = brokenRoot.children.find((node) => node.kind === "text");
    if (brokenText?.kind !== "text") throw new Error("missing component text");
    brokenText.value = {
      kind: "path",
      root: "frameworkGlobal",
      segments: [],
      target: { kind: "builtin", name: "frameworkGlobal" },
    };
    expect(() => lowerToUi(broken)).toThrow(UiLoweringError);
  });

  it("rejects invalid action-state and dispatch input bindings", () => {
    const invalid = `app BrokenActionState
entity Restaurant { active: boolean required }
mutation SetRestaurantActive(id: string, active: boolean) {
  transaction { update Restaurant by id { active: active } }
}
action ToggleRestaurantActive { invokes SetRestaurantActive }
action OtherAction { invokes SetRestaurantActive }
component RestaurantToggle(id: string, active: boolean) {
  stack vertical {
    when actionState.ToggleRestaurantActive.pending(object {
      id: active
      extra: id
    }) { text "Saving" }
    text actionState.ToggleRestaurantActive.total(object {
      id: id
      active: active
    })
    text actionState.OtherAction.error(object {
      id: id
      active: active
    })
    button "Toggle" {
      dispatch ToggleRestaurantActive(id: active, extra: id)
    }
  }
}`;

    expect(() => compile(invalid)).toThrow("ACTION_STATE_ARGUMENT_TYPE_MISMATCH");
    expect(() => compile(invalid)).toThrow("UNKNOWN_ACTION_STATE_ARGUMENT");
    expect(() => compile(invalid)).toThrow("MISSING_ACTION_STATE_ARGUMENT");
    expect(() => compile(invalid)).toThrow("INVALID_ACTION_STATE_REFERENCE");
    expect(() => compile(invalid)).toThrow("ACTION_STATE_NOT_DISPATCHED");
    expect(() => compile(invalid)).toThrow("ACTION_ARGUMENT_TYPE_MISMATCH");
    expect(() => compile(invalid)).toThrow("UNKNOWN_ACTION_ARGUMENT");
    expect(() => compile(invalid)).toThrow("MISSING_ACTION_ARGUMENT");
  });

  it("rejects a zero-input button dispatch for a modern parameterized mutation", () => {
    const invalid = `app MissingButtonInput
entity Review { rating: integer required }
mutation AddReview(rating: integer) {
  transaction { create Review { rating: rating } }
}
action SubmitReview { invokes AddReview }
component ReviewButton {
  button "Add review" dispatches SubmitReview
}`;
    expect(() => compile(invalid)).toThrow("MISSING_ACTION_ARGUMENT");
  });

  it("lowers authored design tokens into selectable renderer themes", () => {
    const application = compile(`app ThemedApp
designToken ContentForeground identity "token.content.foreground" {
  role "content.foreground"
  category color
  light "#111111"
  dark "#f5f5f5"
}
designToken ContentTypography {
  role "content.typography"
  category typography
  light "Inter"
  dark "Inter"
}`);
    expect(application.nodes).toContainEqual({
      id: "token.content.foreground",
      kind: "designToken",
      name: "ContentForeground",
      role: "content.foreground",
      category: "color",
      values: [
        { mode: "light", value: "#111111" },
        { mode: "dark", value: "#f5f5f5" },
      ],
    });
    const generatedTheme = emitTypeScript(application);
    expect(generatedTheme).toContain(
      'export type ApplicationThemeMode = "dark" | "light"',
    );
    expect(generatedTheme).toContain("export const contentForegroundDesignToken");
    expect(generatedTheme).toContain("export const applicationTheme");
    const ui = lowerToUi(application);
    expect(ui.themes).toHaveLength(1);
    expect(ui.themes[0]).toMatchObject({
      name: "ThemedAppTheme",
      modes: ["dark", "light"],
      tokens: expect.arrayContaining([
        expect.objectContaining({ role: "content.foreground", category: "color" }),
      ]),
    });
    const theme = ui.themes[0];
    if (!theme) throw new Error("missing UI theme");
    const template = extendRendererStyleTemplate(
      semanticRendererStyleTemplate,
      {
        id: "theme-test",
        name: "Theme test",
        entries: [{
          selector: { primitive: "text", recipe: "text", variant: "body" },
          component: "Text",
          tokenBindings: {
            "content.foreground": "content.foreground",
            "content.typography": "content.typography",
          },
          properties: {},
        }],
      },
    );
    const resolved = resolveRendererStyle(template, "text", {
      recipe: "text",
      variant: "body",
      tone: "neutral",
      emphasis: "regular",
      density: "comfortable",
      tokenRoles: ["content.foreground", "content.typography"],
    }, { theme, mode: "dark" });
    expect(resolved.tokenValues).toEqual({
      "content.foreground": "#f5f5f5",
      "content.typography": "Inter",
    });
    expect(() => resolveRendererStyle(template, "text", {
      recipe: "text",
      variant: "body",
      tone: "neutral",
      emphasis: "regular",
      density: "comfortable",
      tokenRoles: ["content.foreground"],
    }, { theme, mode: "contrast" })).toThrow(RendererStyleTemplateError);
  });

  it("rejects incomplete, duplicate, inconsistent, and mistyped design-token modes", () => {
    expect(() => compile(`app BrokenTheme
designToken BrokenColor {
  role "content.foreground"
  category color
  light 10
  light "#ffffff"
}
designToken OtherColor {
  role "content.foreground"
  category color
  light "#000000"
  dark "#ffffff"
  contrast "#ffff00"
}`)).toThrow(/DUPLICATE_DESIGN_TOKEN_MODE|MISSING_DESIGN_TOKEN_MODE|INVALID_DESIGN_TOKEN_VALUE|DUPLICATE_DESIGN_TOKEN_ROLE|INCONSISTENT_DESIGN_TOKEN_MODES/);
  });

  it("rejects invalid interface expression, binding, condition, repeat, and text types", () => {
    const invalid = `app BrokenUi
component Target(enabled: boolean) {
  text enabled
}
component Host(items: list<string>) {
  stack vertical {
    when items { text "invalid condition" }
    repeat item in true { text "invalid repeat" }
    text items
    instance Target as targetInstance {
      bind enabled to "yes"
    }
  }
}`;

    expect(() => compile(invalid)).toThrow("INTERFACE_CONDITION_NOT_BOOLEAN");
    expect(() => compile(invalid)).toThrow("INTERFACE_REPEAT_NOT_LIST");
    expect(() => compile(invalid)).toThrow("NON_RENDERABLE_TEXT_EXPRESSION");
    expect(() => compile(invalid)).toThrow("COMPONENT_BINDING_TYPE_MISMATCH");
  });

  it("rejects unknown interface paths and malformed typed navigation arguments", () => {
    const invalid = `app BrokenNavigation
entity Restaurant { name: string required }
query RestaurantData: one<object { name: string }> {
  from Restaurant as restaurant
  select { name: restaurant.name }
}
component Link(id: integer) {
  stack vertical {
    text missing.value
    button "Details" { navigate details(id: id, extra: "x") }
  }
}
view RestaurantView {
  title "Restaurant"
  data RestaurantData
  instance Link as link { bind id to 1 }
}
shellLayout MainShell {
  region main
  place RestaurantView in main
}
navigation AppNavigation {
  layout MainShell
  start details
  route details at "/restaurants/:id/:slug" view RestaurantView
}`;

    expect(() => compile(invalid)).toThrow("UNKNOWN_INTERFACE_SYMBOL");
    expect(() => compile(invalid)).toThrow("NAVIGATION_ARGUMENT_TYPE_MISMATCH");
    expect(() => compile(invalid)).toThrow("UNKNOWN_NAVIGATION_ARGUMENT");
    expect(() => compile(invalid)).toThrow("MISSING_NAVIGATION_ARGUMENT");
  });

  it("rejects invalid component instance prop, slot, and variant contracts", () => {
    const invalid = `app Bistro
entity Restaurant {
  name: string required
}
query ListRestaurants {
  from Restaurant
  select name
}
component RestaurantCard(restaurant: reference<Restaurant>) {
  accepts slot actions
  variant compact
  stack vertical {
    text restaurant.name
    slot actions
  }
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
  instance RestaurantCard as card variant spacious {
    bind missing to data.restaurant
    fill footer { text "Wrong slot" }
  }
}`;

    expect(() => compile(invalid)).toThrow("UNKNOWN_COMPONENT_PROP");
    expect(() => compile(invalid)).toThrow("MISSING_COMPONENT_BINDING");
    expect(() => compile(invalid)).toThrow("UNKNOWN_COMPONENT_SLOT");
    expect(() => compile(invalid)).toThrow("UNKNOWN_COMPONENT_VARIANT");
  });

  it("rejects navigation handlers that target an unknown route", () => {
    expect(() =>
      compile(`app Bistro
component BrokenLink {
  button "Missing" { navigate nowhere }
}`),
    ).toThrow("UNKNOWN_NAVIGATION_ROUTE");
  });

  it("rejects mutation assignment type mismatches", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: string required
  set active from active
}`;

    expect(() => compile(invalid)).toThrow("ASSIGNMENT_TYPE_MISMATCH");
  });

  it("compiles transactional mutation statement trees over the shared expression algebra", () => {
    const application = compile(`app Shop
entity Cart {
  items: list<string> required
  total: integer required
}
entity Order {
  owner: string required
  total: integer required
  status: string required
  checkoutUrl: optional<string>
}
query CartById(cartId: reference<Cart>): one<reference<Cart>> {
  from Cart as cart
  select {
    id: cart.id
    items: cart.items
    total: cart.total
  }
}
capability Checkout
identity User { claim roles: string many }
role Shopper { grants Checkout }
event CheckoutCreated { orderId: string required }
effect AuditCheckout {
  on CheckoutCreated
  handler "auditCheckout"
}
integration Stripe {
  operation createCheckoutSession
}
extern function \`format\`(value: string): string purity pure determinism deterministic
deployment Production {
  environment production
  bind Stripe using "STRIPE_ENDPOINT"
}
mutation CreateCheckout(cartId: reference<Cart>): reference<Order> {
  requires Checkout
  transaction {
    let cart = query CartById(cartId)
    assert cart.items.count > 0 message "Cart is empty"
    let order = create Order {
      owner: session.user.id
      total: cart.total
      status: "pending"
    }
    let checkout = invoke Stripe.createCheckoutSession {
      amount: order.total
      reference: order.id
    }
    let summary = if cart.total > 0 then object {
      labels: ["ready", order.status]
    } else object {
      labels: ["empty"]
    }
    let normalized = \`format\`(order.id)
    update Order by order.id {
      checkoutUrl: checkout.url
    }
    emit CheckoutCreated {
      orderId: order.id
    }
    return order
  }
}
mutation DeleteCart(cartId: string) {
  transaction {
    delete Cart by cartId
  }
}
policy ShoppersCanCheckout {
  principal User
  role Shopper
  authorizes CreateCheckout
}`);

    const mutation = application.nodes.find(
      (node) => node.kind === "mutation" && node.name === "CreateCheckout",
    );
    expect(mutation).toMatchObject({
      kind: "mutation",
      operation: "statements",
      transactional: true,
      resultType: { kind: "reference", entityId: "entity.order" },
      statements: [
        { kind: "let", name: "cart", value: { kind: "query" } },
        { kind: "assert" },
        { kind: "let", name: "order", value: { kind: "create" } },
        { kind: "let", name: "checkout", value: { kind: "invoke" } },
        {
          kind: "let",
          name: "summary",
          value: { kind: "conditional" },
        },
        { kind: "let", name: "normalized", value: { kind: "call" } },
        { kind: "update" },
        { kind: "emit" },
        { kind: "return" },
      ],
    });
    expect(application.edges).toContainEqual({
      kind: "queries",
      from: "mutation.create-checkout",
      to: "query.cart-by-id",
    });
    expect(application.edges).toContainEqual({
      kind: "calls",
      from: "mutation.create-checkout",
      to: "integration.stripe",
      operation: "createCheckoutSession",
    });
    expect(application.edges).toContainEqual({
      kind: "writes",
      from: "mutation.delete-cart",
      to: "entity.cart",
    });

    const generated = emitTypeScript(application);
    expect(generated).toContain("runtime.transaction(\"CreateCheckout\"");
    expect(generated).toContain("const cart = await runtime.query<CartByIdResult>");
    expect(generated).toContain("const order = await runtime.create<Order>");
    expect(generated).toContain("await runtime.invoke<any>(\"Stripe\"");
    expect(generated).toContain("throw new Error(\"Cart is empty\")");
    expect(generated).toContain("await runtime.delete(\"Cart\", input.cartId)");
  });

  it("rejects invalid mutation statement scope, field, assertion, and return types", () => {
    const invalid = `app Shop
entity Order { total: integer required }
mutation Broken(total: string): reference<Order> {
  transaction {
    assert total message "Not boolean"
    let order = create Order { total: total }
    update Order by missing.id { unknown: 1 }
    return total
  }
}`;

    expect(() => compile(invalid)).toThrow("MUTATION_ASSERT_NOT_BOOLEAN");
    expect(() => compile(invalid)).toThrow("MUTATION_FIELD_TYPE_MISMATCH");
    expect(() => compile(invalid)).toThrow("UNKNOWN_MUTATION_SYMBOL");
    expect(() => compile(invalid)).toThrow("UNKNOWN_MUTATION_FIELD");
    expect(() => compile(invalid)).toThrow("MUTATION_RETURN_TYPE_MISMATCH");
  });

  it("compiles and emits a complete authorization path", () => {
    const secured = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
identity User {
  claim roles: string many
}
capability ManageRestaurants
role RestaurantAdmin {
  grants ManageRestaurants
}
mutation SetRestaurantActive {
  requires ManageRestaurants
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
policy RestaurantAdminsCanManage {
  principal User
  role RestaurantAdmin
  authorizes SetRestaurantActive
}`);

    expect(secured.edges).toContainEqual({
      kind: "requires",
      from: "mutation.set-restaurant-active",
      to: "capability.manage-restaurants",
    });
    expect(secured.edges).toContainEqual({
      kind: "authorizes",
      from: "policy.restaurant-admins-can-manage",
      to: "mutation.set-restaurant-active",
    });

    const generated = emitTypeScript(secured);
    expect(generated).toContain(
      'await runtime.authorize(principal, "ManageRestaurants")',
    );
    expect(generated).toContain("export function canRestaurantAdminsCanManage");
    expect(generated).toContain(
      'return principal.roles.includes("RestaurantAdmin")',
    );
  });

  it("rejects protected mutations without a policy path", () => {
    const unsecured = `app Bistro
entity Restaurant {
  active: boolean required
}
capability ManageRestaurants
mutation SetRestaurantActive {
  requires ManageRestaurants
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}`;

    expect(() => compile(unsecured)).toThrow("UNAUTHORIZED_MUTATION");
  });

  it("compiles an authenticated session with exact role capability closure", () => {
    const session = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
identity User {
  claim roles: string many
  claim email: string
}
capability ManageRestaurants
role RestaurantAdmin {
  grants ManageRestaurants
}
mutation SetRestaurantActive {
  requires ManageRestaurants
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
policy RestaurantAdminsCanManage {
  principal User
  role RestaurantAdmin
  authorizes SetRestaurantActive
}
sessionState UserSession {
  principal User
  roles RestaurantAdmin
}`);

    expect(session.edges).toContainEqual({
      kind: "represents",
      from: "session-state.user-session",
      to: "identity.user",
    });
    expect(session.edges).toContainEqual({
      kind: "holdsRole",
      from: "session-state.user-session",
      to: "role.restaurant-admin",
    });
    expect(session.edges).toContainEqual({
      kind: "provides",
      from: "session-state.user-session",
      to: "capability.manage-restaurants",
    });

    const generated = emitTypeScript(session);
    expect(generated).toContain(
      'export type UserSessionRole = "RestaurantAdmin";',
    );
    expect(generated).toContain(
      'export type UserSessionCapability = "ManageRestaurants";',
    );
    expect(generated).toContain("principal: UserPrincipal;");
    expect(generated).toContain(
      'roles: ["RestaurantAdmin"],\n  capabilities: ["ManageRestaurants"]',
    );
    expect(generated).not.toContain("Auth0");
    expect(generated).not.toContain("Clerk");
  });

  it("rejects session roles without an identity policy path", () => {
    const invalid = `app Bistro
identity User {
  claim roles: string many
}
capability ManageRestaurants
role RestaurantAdmin {
  grants ManageRestaurants
}
sessionState UserSession {
  principal User
  roles RestaurantAdmin
}`;

    expect(() => compile(invalid)).toThrow("SESSION_ROLE_WITHOUT_POLICY");
  });

  it("requires a typed many-valued roles claim for sessions", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
identity User {
  claim email: string
}
capability ManageRestaurants
role RestaurantAdmin {
  grants ManageRestaurants
}
mutation SetRestaurantActive {
  requires ManageRestaurants
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
policy RestaurantAdminsCanManage {
  principal User
  role RestaurantAdmin
  authorizes SetRestaurantActive
}
sessionState UserSession {
  principal User
  roles RestaurantAdmin
}`;

    expect(() => compile(invalid)).toThrow("INVALID_SESSION_ROLE_CLAIM");
  });

  it("compiles relationships, permissions, operations, and visibility into executable authorization", () => {
    const secured = compile(`app Publishing
entity Post {
  headline: string required
  ownerId: string required
  published: boolean required
  locked: boolean required
}
identity User { claim roles: string many }
capability ModeratePosts
role Moderator { grants ModeratePosts }
relationship PostOwner {
  resource Post
  subject principal User
  field ownerId
  cardinality one
  mutability transferable
  onCreate principal
}
permission ViewPost on Post {
  allow when resource.published == true
  allow relationship PostOwner
  allow role Moderator
  read fields [headline, ownerId, published, locked]
}
permission EditPost on Post {
  allow relationship PostOwner
  allow role Moderator
  restrict when resource.locked == false
  write fields [headline]
}
query ListPosts {
  from Post as post
  select headline, ownerId, published, locked
}
mutation EditPostTitle {
  update Post by id
  input id: string required
  input headline: string required
  set headline from headline
}
authorization VisiblePosts {
  operation ListPosts
  permission ViewPost
  collection Post
}
authorization EditablePost {
  operation EditPostTitle
  permission EditPost
  resource Post by id
}
`);

    expect(secured.authorization.relationships).toHaveLength(1);
    expect(secured.authorization.permissions).toHaveLength(2);
    expect(secured.authorization.operations).toHaveLength(2);
    expect(secured.authorization.visibilityPredicates).toHaveLength(1);

    const engine = createAuthorizationEngine(secured);
    expect(engine.decide("ViewPost", {
      principal: { id: "reader", roles: [] },
      resource: { ownerId: "author", published: true, locked: false },
    }).allowed).toBe(true);
    expect(engine.decide("ViewPost", {
      principal: { id: "author", roles: [] },
      resource: { ownerId: "author", published: false, locked: false },
    }).allowed).toBe(true);
    expect(engine.decide("ViewPost", {
      principal: { id: "reader", roles: [] },
      resource: { ownerId: "author", published: false, locked: false },
    }).reason).toBe("no-grant");
    expect(engine.decide("EditPost", {
      principal: { id: "author", roles: [] },
      resource: { ownerId: "author", published: false, locked: true },
    }).reason).toBe("restricted");
    expect(() => engine.assert("EditPost", {
      principal: { id: "reader", roles: [] },
      resource: { ownerId: "author", published: true, locked: false },
    })).toThrow(AuthorizationDeniedError);

    const visibility = secured.authorization.visibilityPredicates[0]!;
    expect(engine.visible(visibility.id, {
      principal: { id: "reader", roles: [] },
      resource: { ownerId: "author", published: true, locked: false },
    })).toBe(true);
    expect(engine.visible(visibility.id, {
      principal: { id: "reader", roles: [] },
      resource: { ownerId: "author", published: false, locked: false },
    })).toBe(false);

    const generated = emitTypeScript(secured);
    expect(generated).toContain("export const applicationAuthorization");
    expect(generated).toContain("predicate: applicationAuthorization.visibilityPredicates");
    expect(generated).toContain('loadAuthorizationResource("Post", input.id)');
    expect(generated).toContain('authorizeResource(principal, "EditPost", authorizationResource, undefined)');
  });

  it("assigns principal relationships on create without accepting a client owner", () => {
    const secured = compile(`app Publishing
entity Post {
  published: boolean required
}
entity Comment {
  postId: string required
  authorId: string required
  body: string required
}
identity User { claim roles: string many }
relationship CommentAuthor {
  resource Comment
  subject principal User
  field authorId
  cardinality one
  mutability immutable
  onCreate principal
}
permission CommentOnPost on Post {
  allow authenticated
  restrict when resource.published == true
}
mutation AddComment(postId: string, body: string): reference<Comment> {
  transaction {
    let comment = create Comment { postId: postId body: body }
    return comment
  }
}
authorization AddCommentAccess {
  operation AddComment
  permission CommentOnPost
  parent Post by postId
  assign CommentAuthor from principal
}
`);

    const generated = emitTypeScript(secured);
    expect(generated).toContain('loadAuthorizationResource("Post", input.postId)');
    expect(generated).toContain('authorizeResource(principal, "CommentOnPost", authorizationResource, undefined)');
    expect(generated).toContain('"authorId": principal.id');
    expect(generated).not.toContain("input.authorId");
  });

  it("inherits permission through a related resource for decisions and visibility", () => {
    const secured = compile(`app Publishing
entity Post { ownerId: string required }
entity Comment {
  postId: string required
  authorId: string required
  body: string required
}
identity User { claim roles: string many }
relationship PostOwner {
  resource Post
  subject principal User
  field ownerId
  cardinality one
  mutability transferable
}
relationship CommentAuthor {
  resource Comment
  subject principal User
  field authorId
  cardinality one
  mutability immutable
}
relationship CommentPost {
  resource Comment
  subject resource Post
  field postId
  cardinality one
  mutability immutable
}
permission ManagePost on Post { allow relationship PostOwner }
permission RemoveComment on Comment {
  allow relationship CommentAuthor
  allow related CommentPost permission ManagePost
}
query Comments { from Comment select postId, authorId, body }
mutation DeleteComment(id: string): boolean {
  transaction {
    delete Comment by id
    return true
  }
}
authorization VisibleComments {
  operation Comments
  permission RemoveComment
  collection Comment
}
authorization RemovableComment {
  operation DeleteComment
  permission RemoveComment
  resource Comment by id
}
`);

    const engine = createAuthorizationEngine(secured);
    const comment = { postId: "post-1", authorId: "comment-author", body: "Hello" };
    const context = {
      relatedResources: {
        "authorization-relationship.comment-post": {
          ownerId: "post-owner",
        },
      },
    };
    expect(engine.decide("RemoveComment", {
      principal: { id: "comment-author", roles: [] },
      resource: comment,
      context,
    }).allowed).toBe(true);
    expect(engine.decide("RemoveComment", {
      principal: { id: "post-owner", roles: [] },
      resource: comment,
      context,
    }).allowed).toBe(true);
    expect(engine.decide("RemoveComment", {
      principal: { id: "stranger", roles: [] },
      resource: comment,
      context,
    }).allowed).toBe(false);

    const visibility = secured.authorization.visibilityPredicates[0]!;
    expect(visibility.predicate).toEqual(expect.objectContaining({ kind: "all" }));
    expect(engine.visible(visibility.id, {
      principal: { id: "post-owner", roles: [] },
      resource: comment,
      context,
    })).toBe(true);

    const generated = emitTypeScript(secured);
    expect(generated).toContain(
      'loadAuthorizationResource("Post", authorizationResource["postId"])',
    );
    expect(generated).toContain(
      '"authorization-relationship.comment-post": authorizationRelatedResource0',
    );
  });

  it("rejects malformed resource authorization graphs", () => {
    const invalid = `app Publishing
entity Post { ownerId: string required }
identity User { claim roles: string many }
relationship MissingOwnerField {
  resource Post
  subject principal User
  field missing
  cardinality one
  mutability immutable
}
permission First on Post { allow permission Second }
permission Second on Post { allow permission First }
query Posts { from Post select ownerId }
authorization PostsAccess {
  operation Posts
  permission First
  resource Post by missingInput
}
`;

    expect(() => compile(invalid)).toThrow("INVALID_RELATIONSHIP_FIELD");
    expect(() => compile(invalid)).toThrow("CYCLIC_PERMISSION");
    expect(() => compile(invalid)).toThrow("UNKNOWN_AUTHORIZATION_KEY_INPUT");
  });

  it("enforces permission field masks at compile time", () => {
    const invalid = `app Accounts
entity Profile {
  ownerId: string required
  displayName: string required
  email: string required
}
identity User { claim roles: string many }
relationship ProfileOwner {
  resource Profile
  subject principal User
  field ownerId
  cardinality one
  mutability immutable
}
permission EditProfile on Profile {
  allow relationship ProfileOwner
  read fields [displayName]
  write fields [displayName]
}
mutation ChangeEmail {
  update Profile by id
  input id: string required
  input email: string required
  set email from email
}
authorization ChangeEmailAccess {
  operation ChangeEmail
  permission EditProfile
  resource Profile by id
}
`;

    expect(() => compile(invalid)).toThrow("UNWRITABLE_MUTATION_FIELD");
  });

  it("evaluates roles within a resource scope instead of treating them as global", () => {
    const secured = compile(`app Projects
entity Project { name: string required }
entity Task {
  projectId: string required
  summary: string required
}
identity User { claim roles: string many }
capability EditTasks
role Editor { grants EditTasks }
relationship TaskProject {
  resource Task
  subject resource Project
  field projectId
  cardinality one
  mutability immutable
}
permission EditTask on Task {
  allow scoped role Editor by TaskProject
  read fields [projectId, summary]
  write fields [summary]
}
query EditableTasks { from Task select projectId, summary }
authorization EditableTasksAccess {
  operation EditableTasks
  permission EditTask
  collection Task
}
`);

    const engine = createAuthorizationEngine(secured);
    expect(engine.decide("EditTask", {
      principal: {
        id: "editor",
        roles: [],
        memberships: [{ role: "Editor", resourceId: "project-a" }],
      },
      resource: { projectId: "project-a", summary: "Allowed" },
    }).allowed).toBe(true);
    expect(engine.decide("EditTask", {
      principal: {
        id: "editor",
        roles: [],
        memberships: [{ role: "Editor", resourceId: "project-a" }],
      },
      resource: { projectId: "project-b", summary: "Denied" },
    }).allowed).toBe(false);

    const visibility = secured.authorization.visibilityPredicates[0]!;
    expect(engine.visible(visibility.id, {
      principal: {
        id: "editor",
        roles: [],
        memberships: [{ role: "Editor", resourceId: "project-a" }],
      },
      resource: { projectId: "project-a", summary: "Visible" },
    })).toBe(true);
  });

  it("requires explicit authorization metadata for ownership transfer", () => {
    const secured = compile(`app Publishing
entity Post {
  ownerId: string required
  headline: string required
}
identity User { claim roles: string many }
relationship PostOwner {
  resource Post
  subject principal User
  field ownerId
  cardinality one
  mutability transferable
}
permission TransferPost on Post {
  allow relationship PostOwner
  write fields [ownerId]
}
mutation ChangePostOwner {
  update Post by id
  input id: string required
  input newOwnerId: string required
  set ownerId from newOwnerId
}
authorization ChangePostOwnerAccess {
  operation ChangePostOwner
  permission TransferPost
  resource Post by id
  transfer PostOwner to newOwnerId
}
`);

    expect(secured.authorization.operations[0]?.relationshipChanges).toEqual([
      {
        kind: "transfer",
        relationshipId: "authorization-relationship.post-owner",
        input: "newOwnerId",
      },
    ]);
    expect(emitTypeScript(secured)).toContain(
      'authorizeResource(principal, "TransferPost", authorizationResource, undefined)',
    );

    const unmarked = `app Publishing
entity Post { ownerId: string required }
identity User { claim roles: string many }
relationship PostOwner {
  resource Post
  subject principal User
  field ownerId
  cardinality one
  mutability transferable
}
mutation UnsafeTransfer {
  update Post by id
  input id: string required
  input newOwnerId: string required
  set ownerId from newOwnerId
}
`;
    expect(() => compile(unmarked)).toThrow("PROTECTED_RELATIONSHIP_MUTATION");
  });

  it("generates an atomic mutation, typed event, and queue-neutral effect", () => {
    const eventFlow = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}
outbox Events { using PrimaryStore retries 4 backoff exponential }
event RestaurantActiveChanged {
  id: string required
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
    active from active
  }
}
transaction RestaurantStatusChange {
  using PrimaryStore
  includes SetRestaurantActive
}
effect RefreshRestaurantViews {
  on RestaurantActiveChanged
  handler "refreshRestaurantViews"
}`);

    expect(eventFlow.edges).toContainEqual({
      kind: "includes",
      from: "transaction.restaurant-status-change",
      to: "mutation.set-restaurant-active",
    });
    expect(eventFlow.edges).toContainEqual({
      kind: "handles",
      from: "effect.refresh-restaurant-views",
      to: "event.restaurant-active-changed",
    });

    const generated = emitTypeScript(eventFlow);
    expect(generated).toContain(
      'return runtime.transaction("PrimaryStore", async () => {',
    );
    expect(generated).toContain(
      "await runtime.emit<RestaurantActiveChangedEvent>",
    );
    expect(generated).toContain('handler: "refreshRestaurantViews"');
    expect(generated.indexOf("runtime.update")).toBeLessThan(
      generated.indexOf("runtime.emit"),
    );
  });

  it("rejects invalid event payload types", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
event RestaurantActiveChanged {
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: string required
  set active from active
  emit RestaurantActiveChanged {
    active from active
  }
}
effect RefreshRestaurantViews {
  on RestaurantActiveChanged
  handler "refreshRestaurantViews"
}`;

    expect(() => compile(invalid)).toThrow("EVENT_PAYLOAD_TYPE_MISMATCH");
  });

  it("compiles the reactive event-to-view path without choosing a transport", () => {
    const reactive = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
query ListRestaurants {
  from Restaurant
  select active
}
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
action ToggleRestaurantActive {
  invokes SetRestaurantActive
}
subscription RestaurantUpdates {
  on RestaurantActiveChanged
}
serverState Restaurants {
  query ListRestaurants
  refreshOn RestaurantUpdates
}
component RestaurantStatus(active: boolean) {
  text active
}
view RestaurantList {
  title "Restaurants"
  data Restaurants
  repeat restaurant in data {
    instance RestaurantStatus as statusLabel {
      bind active to restaurant.active
    }
  }
}`);

    expect(reactive.edges).toContainEqual({
      kind: "subscribes",
      from: "subscription.restaurant-updates",
      to: "event.restaurant-active-changed",
    });
    expect(reactive.edges).toContainEqual({
      kind: "refreshes",
      from: "subscription.restaurant-updates",
      to: "server-state.restaurants",
    });
    expect(reactive.edges).toContainEqual({
      kind: "binds",
      from: "server-state.restaurants",
      to: "query.list-restaurants",
    });
    expect(reactive.edges).toContainEqual({
      kind: "binds",
      from: "view.restaurant-list",
      to: "server-state.restaurants",
    });

    const generated = emitTypeScript(reactive);
    expect(generated).toContain(
      'event: "RestaurantActiveChanged",\n  refreshes: ["Restaurants"]',
    );
    expect(generated).toContain(
      'query: "ListRestaurants",\n  refreshOn: ["RestaurantUpdates"]',
    );
    expect(generated).toContain(
      'title: "Restaurants",\n  data: "Restaurants"',
    );
    expect(generated).not.toContain("WebSocket");

    const client = emitHttpJsonClient(reactive);
    expect(client).toContain('"ToggleRestaurantActive": async (input, options)');
    expect(client).toContain('["ListRestaurants"].map');
    expect(client).toContain("createApplicationOptimisticCacheTransaction(transaction)");
    expect(client).toContain("actionStateStore.begin");
    expect(client).toContain("ApplicationActionStateResource");
    expect(client.indexOf('client.actions["ToggleRestaurantActive"]')).toBeLessThan(
      client.indexOf('cache.invalidateQuery(query, invalidation)'),
    );
  });

  it("rejects subscriptions that do not refresh server state", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
subscription RestaurantUpdates {
  on RestaurantActiveChanged
}`;

    expect(() => compile(invalid)).toThrow("UNUSED_SUBSCRIPTION");
  });

  it("compiles ordered durable workflows and background retry policy", () => {
    const durable = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
job AuditRestaurantStatus {
  handler "auditRestaurantStatus"
  retries 3
  backoff exponential
}
job NotifyRestaurantSubscribers {
  handler "notifyRestaurantSubscribers"
  retries 5
  backoff fixed
}
workflow RestaurantStatusPropagation {
  on RestaurantActiveChanged
  steps AuditRestaurantStatus, NotifyRestaurantSubscribers
  failure halt
}`);

    expect(durable.edges).toContainEqual({
      kind: "triggeredBy",
      from: "workflow.restaurant-status-propagation",
      to: "event.restaurant-active-changed",
    });
    expect(durable.edges).toContainEqual({
      kind: "schedules",
      from: "workflow.restaurant-status-propagation",
      to: "job.audit-restaurant-status",
      order: 0,
    });
    expect(durable.edges).toContainEqual({
      kind: "schedules",
      from: "workflow.restaurant-status-propagation",
      to: "job.notify-restaurant-subscribers",
      order: 1,
    });

    const generated = emitTypeScript(durable);
    expect(generated).toContain(
      'execution: "background",\n  handler: "auditRestaurantStatus",\n  calls: [],\n  retry: { retries: 3, backoff: "exponential" }',
    );
    expect(generated).toContain(
      'steps: ["AuditRestaurantStatus","NotifyRestaurantSubscribers"],\n  failurePolicy: "halt"',
    );
    expect(generated).not.toContain("Temporal");
    expect(generated).not.toContain("BullMQ");
  });

  it("rejects jobs that are not part of a workflow", () => {
    const invalid = `app Bistro
job AuditRestaurantStatus {
  handler "auditRestaurantStatus"
  retries 3
  backoff exponential
}`;

    expect(() => compile(invalid)).toThrow("UNSCHEDULED_JOB");
  });

  it("rejects negative job retry counts", () => {
    const invalid = `app Bistro
job AuditRestaurantStatus {
  handler "auditRestaurantStatus"
  retries -1
  backoff exponential
}`;

    expect(() => compile(invalid)).toThrow("INVALID_JOB_RETRIES");
  });

  it("binds abstract integration ports through target-selected deployment", () => {
    const project = compileProject(`app Bistro
entity Restaurant {
  active: boolean required
}
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}
outbox Events { using PrimaryStore retries 4 backoff exponential }
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
integration NotificationGateway {
  operation notifyRestaurantSubscribers
}
job NotifyRestaurantSubscribers {
  handler "notifyRestaurantSubscribers"
  call NotificationGateway.notifyRestaurantSubscribers
  retries 5
  backoff exponential
}
workflow RestaurantStatusPropagation {
  on RestaurantActiveChanged
  steps NotifyRestaurantSubscribers
  failure halt
}
deployment ProductionRuntime {
  environment production
  bind NotificationGateway using "NOTIFICATION_ENDPOINT"
}
target Production {
  persistence PrimaryStore
  dialect postgres
  deployment ProductionRuntime
}`);

    expect(project.targets[0]).toEqual({
      name: "Production",
      persistenceId: "persistence.primary-store",
      dialect: "postgres",
      deploymentId: "deployment.production-runtime",
    });
    expect(project.application.edges).toContainEqual({
      kind: "calls",
      from: "job.notify-restaurant-subscribers",
      to: "integration.notification-gateway",
      operation: "notifyRestaurantSubscribers",
    });
    expect(project.application.edges).toContainEqual({
      kind: "bindsIntegration",
      from: "deployment.production-runtime",
      to: "integration.notification-gateway",
      configurationKey: "NOTIFICATION_ENDPOINT",
    });
    expect(project.application.nodes.map((node) => node.kind)).not.toContain(
      "target",
    );

    const generated = emitTypeScript(project.application);
    expect(generated).toContain(
      "export interface NotificationGatewayPort {\n  notifyRestaurantSubscribers(input: unknown): Promise<unknown>;\n}",
    );
    expect(generated).toContain(
      'calls: [{"integration":"NotificationGateway","operation":"notifyRestaurantSubscribers"}]',
    );
    expect(generated).toContain(
      'bindings: [{"integration":"NotificationGateway","configurationKey":"NOTIFICATION_ENDPOINT"}]',
    );
    expect(generated).not.toContain("AWS");
    expect(generated).not.toContain("process.env");
  });

  it("assembles a selected target into a provider-neutral runtime bootstrap contract", () => {
    const project = compileProject(`app Bistro
entity Restaurant { active: boolean required }
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}
outbox Events { using PrimaryStore retries 4 backoff exponential }
event RestaurantActiveChanged { id: string required }
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged { id from id }
}
integration NotificationGateway {
  operation notifyRestaurantSubscribers
}
job NotifyRestaurantSubscribers {
  handler "notifyRestaurantSubscribers"
  call NotificationGateway.notifyRestaurantSubscribers
  retries 3
  backoff exponential
}
workflow RestaurantStatusPropagation {
  on RestaurantActiveChanged
  steps NotifyRestaurantSubscribers
  failure halt
}
deployment ProductionRuntime {
  environment production
  bind NotificationGateway using "NOTIFICATION_ENDPOINT"
}
target Production {
  persistence PrimaryStore
  dialect postgres
  deployment ProductionRuntime
}`);
    const target = project.targets[0]!;
    const manifest = assembleRuntime(project.application, target);

    expect(manifest).toEqual({
      schemaVersion: 1,
      outbox: {
        id: "outbox.events",
        name: "Events",
        persistenceId: "persistence.primary-store",
        retries: 4,
        backoff: "exponential",
        events: [{
          id: "event.restaurant-active-changed",
          name: "RestaurantActiveChanged",
          workflows: ["RestaurantStatusPropagation"],
          subscriptions: [],
          webhooks: [],
          searchIndexes: [],
        }],
      },
      target: { name: "Production" },
      blobAdapters: [],
      cacheAdapters: [],
      keyValueAdapters: [],
      featureFlags: [],
      rateLimits: [],
      idempotencyPolicies: [],
      webhooks: [],
      audits: [],
      searchIndexes: [],
      vectorIndexes: [],
      persistence: {
        id: "persistence.primary-store",
        name: "PrimaryStore",
        dialect: "postgres",
        consistency: "transactional",
        operations: ["update"],
      },
      deployment: {
        id: "deployment.production-runtime",
        name: "ProductionRuntime",
        environment: "production",
      },
      integrations: [
        {
          id: "integration.notification-gateway",
          name: "NotificationGateway",
          operations: ["notifyRestaurantSubscribers"],
          configurationKey: "NOTIFICATION_ENDPOINT",
        },
      ],
      configurations: [{
        id: "configuration.legacy.notification_endpoint",
        name: "NOTIFICATION_ENDPOINT",
        valueKind: "string",
        environmentKey: "NOTIFICATION_ENDPOINT",
        secret: false,
        required: true,
        environmentScopes: [],
      }],
      configurationKeys: ["NOTIFICATION_ENDPOINT"],
    });

    const bootstrap = emitRuntimeBootstrap(manifest);
    expect(bootstrap).toContain("export interface RuntimePersistenceAdapter");
    expect(bootstrap).toContain("update<TEntity>");
    expect(bootstrap).toContain('"NotificationGateway": {');
    expect(bootstrap).toContain('"NOTIFICATION_ENDPOINT": string;');
    expect(bootstrap).toContain("validateRuntimeBootstrap");
    expect(bootstrap).toContain("Missing runtime adapter method");
    expect(bootstrap).not.toContain("process.env");
    expect(bootstrap).not.toContain("AWS");
    expect(bootstrap).not.toContain("credential");

    const harness = emitAdapterConformanceHarness(manifest);
    expect(harness).toContain("export interface AdapterConformanceProbes");
    expect(harness).toContain('"update"(adapter: RuntimePersistenceAdapter)');
    expect(harness).toContain(
      '"notifyRestaurantSubscribers"(\n        adapter: RuntimeIntegrationAdapters["NotificationGateway"]',
    );
    expect(harness).toContain("runAdapterConformanceChecks");
    expect(harness).toContain(
      'runtime.configuration["NOTIFICATION_ENDPOINT"]',
    );
    expect(harness).not.toContain("process.env");
    expect(harness).not.toContain("credential");

    const composition = emitApplicationRuntimeComposition(manifest);
    expect(composition).toContain("export interface RuntimePlatformServices");
    expect(composition).toContain("export function composeApplicationRuntime");
    expect(composition).toContain(
      "runtime.adapters.persistence.update<TEntity>(entity, key, changes)",
    );
    expect(composition).toContain(
      "Runtime target Production does not require persistence operation query",
    );
    expect(composition).toContain("services.authorize(principal, capability)");
    expect(composition).toContain("runtime.adapters.persistence.enqueueOutbox(event, payload, { maxAttempts: 5 })");
    expect(composition).not.toContain("services.emit(event, payload)");
    expect(composition).toContain("handler.call(adapter, input)");
    expect(composition).not.toContain("process.env");
    expect(composition).not.toContain("credential");

    const lifecycle = emitRuntimeLifecycleHost(manifest);
    expect(lifecycle).toContain("export interface ApplicationLifecycleAdapters");
    expect(lifecycle).toContain("export function createApplicationRuntimeHost");
    expect(lifecycle).toContain('name: "persistence:PrimaryStore"');
    expect(lifecycle).toContain('name: "integration:NotificationGateway"');
    expect(lifecycle.indexOf('name: "persistence:PrimaryStore"')).toBeLessThan(
      lifecycle.indexOf('name: "integration:NotificationGateway"'),
    );
    expect(lifecycle.indexOf('name: "integration:NotificationGateway"')).toBeLessThan(
      lifecycle.indexOf('name: "platform"'),
    );
    expect(lifecycle).not.toContain("process.env");
    expect(lifecycle).not.toContain("credential");

    const diagnosticArtifact = emitRuntimeDiagnostics(manifest);
    expect(diagnosticArtifact).toContain("createApplicationDiagnostics");
    expect(diagnosticArtifact).toContain(
      'createRuntimeDiagnosticObserver("Production", sink, options)',
    );
    expect(diagnosticArtifact).toContain("runtimeDiagnosticEventSchema");
    expect(diagnosticArtifact).not.toContain("process.env");
    expect(diagnosticArtifact).not.toContain("credential");

    const entrypoints = emitRuntimeEntrypoints(project.application, manifest);
    expect(entrypoints).toContain("export interface ApplicationEntrypoints");
    expect(entrypoints).toContain("export interface RuntimeJobHandlers");
    expect(entrypoints).toContain('"NotifyRestaurantSubscribers"');
    expect(entrypoints).toContain("application.RestaurantActiveChangedEvent");
    expect(entrypoints).toContain("Runtime entrypoint ${kind}.${name} is unavailable");
    expect(entrypoints).toContain("export interface RuntimeEntrypointPolicyMap");
    expect(entrypoints).toContain("createRuntimeInvocationPolicyExecutor");
    expect(entrypoints).toContain("control?: RuntimeInvocationControl");
    expect(entrypoints).not.toContain("express");
    expect(entrypoints).not.toContain("HTTP");
    expect(entrypoints).not.toContain("process.env");

    const codecs = emitRuntimeCodecs(project.application, manifest);
    expect(codecs).toContain("export const runtimeCodecDocument");
    expect(codecs).toContain('"schemaVersion": 1');
    expect(codecs).toContain('"NotifyRestaurantSubscribers"');

    const client = emitHttpJsonClient(project.application);
    expect(client).toContain("export interface ApplicationClient");
    expect(client).toContain("export interface ApplicationCachedClient");
    expect(client).toContain("createApplicationCachedClient");
    expect(client).toContain("createApplicationEventPump");
    expect(client).toContain("createHttpJsonClientTransport");
    expect(client).toContain('"NotifyRestaurantSubscribers"');
    expect(client).toContain("assertRuntimeJsonValue");
    expect(client).not.toContain("express");
    expect(client).not.toContain("process.env");

    const transport = emitRuntimeTransport(project.application, manifest);
    expect(transport).toContain("export type ApplicationTransportInvocation");
    expect(transport).toContain("export interface ApplicationTransportAdapter");
    expect(transport).toContain("createApplicationTransportDispatcher");
    expect(transport).toContain('"authenticated": false');
    expect(transport).not.toContain("express");
    expect(transport).not.toContain("HTTP");
    expect(transport).not.toContain("process.env");

    const transportConformance = emitRuntimeTransportConformanceHarness(
      project.application,
      manifest,
    );
    expect(transportConformance).toContain("runApplicationTransportConformance");
    expect(transportConformance).toContain('operation: "unknown-entrypoint"');
    expect(transportConformance).toContain("Transport adapter changed request envelope");
    expect(transportConformance).not.toContain("express");
    expect(transportConformance).not.toContain("process.env");

    const openApi = JSON.parse(emitOpenApi(project.application, manifest));
    expect(openApi.openapi).toBe("3.1.0");
    expect(openApi.paths["/runtime/jobs/NotifyRestaurantSubscribers"]).toBeDefined();

    expect(() =>
      parseRuntimeAssembly({ ...manifest, provider: "aws" }),
    ).toThrow();
  });

  it("rejects runtime assembly when the selected target cannot satisfy its ports", () => {
    const project = compileProject(`app Bistro
entity Restaurant { active: boolean required }
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}
outbox Events { using PrimaryStore retries 4 backoff exponential }
event Changed { id: string required }
mutation Change {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit Changed { id from id }
}
integration Gateway { operation notify }
job Notify {
  handler "notify"
  call Gateway.notify
  retries 1
  backoff fixed
}
workflow NotifyFlow { on Changed steps Notify failure halt }
deployment Runtime {
  environment production
  bind Gateway using "GATEWAY_ENDPOINT"
}
target Production {
  persistence PrimaryStore
  dialect postgres
  deployment Runtime
}`);

    expect(() =>
      assembleRuntime(project.application, {
        name: "MissingDeployment",
        persistenceId: "persistence.primary-store",
        dialect: "postgres",
      }),
    ).toThrow(RuntimeAssemblyError);
    expect(() =>
      assembleRuntime(project.application, {
        name: "MissingDeployment",
        persistenceId: "persistence.primary-store",
        dialect: "postgres",
      }),
    ).toThrow("MISSING_RUNTIME_DEPLOYMENT");
    expect(() =>
      assembleRuntime(project.application, {
        name: "MissingPersistence",
        persistenceId: "persistence.missing",
        dialect: "postgres",
        deploymentId: "deployment.runtime",
      }),
    ).toThrow("UNKNOWN_RUNTIME_PERSISTENCE");
  });

  it("runs every adapter conformance probe and returns a structured report", async () => {
    const executed: string[] = [];
    const diagnosticEvents: Array<{ kind: string; subject: string }> = [];
    const diagnostics = createRuntimeDiagnosticObserver("Test", {
      record: (event) => diagnosticEvents.push(event),
    });
    const report = await runAdapterConformanceChecks("Test", [
      {
        kind: "persistence",
        adapter: "PrimaryStore",
        operation: "query",
        run: () => {
          executed.push("query");
        },
      },
      {
        kind: "integration",
        adapter: "Gateway",
        operation: "notify",
        run: async () => {
          executed.push("notify");
          throw new Error("probe rejected the adapter");
        },
      },
      {
        kind: "persistence",
        adapter: "PrimaryStore",
        operation: "transaction",
        run: () => {
          executed.push("transaction");
        },
      },
    ], diagnostics);

    expect(executed).toEqual(["query", "notify", "transaction"]);
    expect(report.passed).toBe(false);
    expect(report.checks).toHaveLength(3);
    expect(report.checks[0]).toMatchObject({
      kind: "persistence",
      adapter: "PrimaryStore",
      operation: "query",
      status: "passed",
    });
    expect(report.checks[1]).toMatchObject({
      kind: "integration",
      adapter: "Gateway",
      operation: "notify",
      status: "failed",
      error: "probe rejected the adapter",
    });
    expect(report.checks[2]?.status).toBe("passed");
    expect(diagnosticEvents.filter((event) => event.kind === "conformance")).toHaveLength(6);
  });

  it("emits correlated timed diagnostics without changing application behavior", async () => {
    const events: RuntimeDiagnosticEvent[] = [];
    let time = 0;
    let id = 0;
    const diagnostics = createRuntimeDiagnosticObserver(
      "Production",
      { record: (event) => events.push(event) },
      {
        context: () => ({
          correlationId: "request-42",
          parentSpanId: "request-root",
        }),
        clock: () => (time += 5),
        nextId: () => `span-${++id}`,
      },
    );

    await diagnostics.asyncSpan(
      { kind: "operation", subject: "persistence.query" },
      async () => "result",
    );
    expect(() =>
      diagnostics.syncSpan(
        { kind: "operation", subject: "platform.aggregate" },
        () => {
          throw new Error("aggregate failed");
        },
      ),
    ).toThrow("aggregate failed");

    expect(events).toHaveLength(4);
    expect(events.every((event) => event.correlationId === "request-42")).toBe(true);
    expect(events.every((event) => event.parentSpanId === "request-root")).toBe(true);
    expect(events[0]?.spanId).toBe(events[1]?.spanId);
    expect(events[2]?.spanId).toBe(events[3]?.spanId);
    expect(events.map((event) => event.status)).toEqual([
      "started",
      "succeeded",
      "started",
      "failed",
    ]);
    expect(events[1]?.durationMs).toBeGreaterThan(0);

    const sinkFailure = createRuntimeDiagnosticObserver("Production", {
      record: () => {
        throw new Error("telemetry unavailable");
      },
    });
    expect(
      sinkFailure.syncSpan(
        { kind: "operation", subject: "safe.operation" },
        () => 42,
      ),
    ).toBe(42);
  });

  it("orchestrates lifecycle and readiness in deterministic dependency order", async () => {
    const calls: string[] = [];
    const diagnosticKinds: string[] = [];
    const diagnostics = createRuntimeDiagnosticObserver("Production", {
      record: (event) => diagnosticKinds.push(event.kind),
    });
    const participant = (
      name: string,
      status: "healthy" | "degraded" = "healthy",
    ) => ({
      name,
      start: async () => {
        calls.push(`start:${name}`);
      },
      health: async () => {
        calls.push(`health:${name}`);
        return { status } as const;
      },
      drain: async () => {
        calls.push(`drain:${name}`);
      },
      stop: async () => {
        calls.push(`stop:${name}`);
      },
    });
    const lifecycle = createRuntimeLifecycleController("Production", [
      participant("persistence"),
      participant("integration"),
      participant("platform", "degraded"),
    ], diagnostics);

    expect((await lifecycle.readiness()).ready).toBe(false);
    await lifecycle.start();
    expect(lifecycle.phase).toBe("running");
    const readiness = await lifecycle.readiness();
    expect(readiness.ready).toBe(false);
    expect(readiness.checks.map((check) => check.status)).toEqual([
      "healthy",
      "healthy",
      "degraded",
    ]);
    await lifecycle.drain();
    expect(lifecycle.phase).toBe("draining");
    await lifecycle.shutdown();
    expect(lifecycle.phase).toBe("stopped");
    expect(calls).toEqual([
      "start:persistence",
      "start:integration",
      "start:platform",
      "health:persistence",
      "health:integration",
      "health:platform",
      "drain:platform",
      "drain:integration",
      "drain:persistence",
      "stop:platform",
      "stop:integration",
      "stop:persistence",
    ]);
    expect(diagnosticKinds).toContain("lifecycle");
    expect(diagnosticKinds).toContain("health");
  });

  it("rolls back started lifecycle participants after startup failure", async () => {
    const calls: string[] = [];
    const lifecycle = createRuntimeLifecycleController("Broken", [
      {
        name: "persistence",
        start: () => {
          calls.push("start:persistence");
        },
        health: () => ({ status: "healthy" }),
        drain: () => {
          calls.push("drain:persistence");
        },
        stop: () => {
          calls.push("stop:persistence");
        },
      },
      {
        name: "integration",
        start: () => {
          calls.push("start:integration");
          throw new Error("connection refused");
        },
        health: () => ({ status: "healthy" }),
        drain: () => undefined,
        stop: () => undefined,
      },
    ]);

    await expect(lifecycle.start()).rejects.toBeInstanceOf(RuntimeLifecycleError);
    expect(lifecycle.phase).toBe("failed");
    expect(calls).toEqual([
      "start:persistence",
      "start:integration",
      "stop:persistence",
    ]);
  });

  it("composes and routes the generated ApplicationRuntime through selected adapters", async () => {
    const calls: string[] = [];
    const diagnosticEvents: RuntimeDiagnosticEvent[] = [];
    const diagnostics = createRuntimeDiagnosticObserver(
      "Production",
      { record: (event) => diagnosticEvents.push(event) },
      { context: () => ({ correlationId: "request-restaurant" }) },
    );
    const runtime = composeExampleRuntime(
      {
        adapters: {
          persistence: {
            enqueueOutbox: async () => {
              calls.push("emit");
              return "outbox-event";
            },
            query: async <TResult>() => {
              calls.push("query");
              return [] as TResult;
            },
            transaction: async <TResult>(work: () => Promise<TResult>) => {
              calls.push("transaction");
              return work();
            },
            update: async <TEntity>() => {
              calls.push("update");
              return {} as TEntity;
            },
          },
          integrations: {
            NotificationGateway: {
              notifyRestaurantSubscribers: async () => {
                calls.push("invoke");
              },
            },
          },
          blobs: { MediaStore: runtimeBlobAdapterStub() },
          caches: { RestaurantSearchCache: createMemoryQueryCacheAdapter() },
          keyValues: { RuntimeState: exampleKeyValueAdapter },
        },
        configuration: {
          ...exampleRuntimeConfiguration,
          NOTIFICATION_ENDPOINT: "http://localhost",
        },
      },
      {
        authorize: async () => {
          calls.push("authorize");
        },
        emit: async () => {
          calls.push("emit");
        },
        aggregate: () => {
          calls.push("aggregate");
          return 1;
        },
        audit: { atomicity: "transactional", append: () => undefined },
      },
      diagnostics,
    );

    await runtime.authorize({ id: "user", roles: [] }, "manage");
    await runtime.query("Restaurants", {}, {});
    await runtime.transaction("checkout", async () => undefined);
    await runtime.update("Restaurant", "restaurant-1", {
      active: true,
      secret: "payload-secret",
    });
    await runtime.invoke(
      "NotificationGateway",
      "notifyRestaurantSubscribers",
      { secret: "invoke-secret" },
    );
    runtime.aggregate("count", []);
    await runtime.emit("Changed", {});

    expect(calls).toEqual([
      "authorize",
      "query",
      "transaction",
      "update",
      "invoke",
      "aggregate",
      "emit",
    ]);
    expect(() => runtime.create("Restaurant", {})).toThrow(
      "does not require persistence operation create",
    );
    await expect(runtime.invoke("Missing", "operation", {})).rejects.toThrow(
      "Unknown runtime integration operation",
    );
    expect(diagnosticEvents.some((event) => event.subject === "persistence.query")).toBe(true);
    expect(diagnosticEvents.some((event) => event.subject === "integration.invoke")).toBe(true);
    expect(
      diagnosticEvents.every(
        (event) => event.correlationId === "request-restaurant",
      ),
    ).toBe(true);
    const serializedDiagnostics = JSON.stringify(diagnosticEvents);
    expect(serializedDiagnostics).not.toContain("payload-secret");
    expect(serializedDiagnostics).not.toContain("invoke-secret");
    expect(serializedDiagnostics).not.toContain("http://localhost");
  });

  it("exposes lifecycle-gated typed query, action, and job entrypoints", async () => {
    const calls: string[] = [];
    const auditRecords: RuntimeAuditRecord[] = [];
    let activeContext:
      | { correlationId: string; parentSpanId?: string }
      | undefined;
    const diagnosticEvents: RuntimeDiagnosticEvent[] = [];
    const diagnostics = createRuntimeDiagnosticObserver(
      "Production",
      { record: (event) => diagnosticEvents.push(event) },
      { context: () => activeContext },
    );
    const runtime = composeExampleRuntime(
      {
        adapters: {
          persistence: {
            enqueueOutbox: async () => {
              calls.push("emit");
              return "outbox-event";
            },
            query: async <TResult>() => {
              calls.push("query");
              return {
                items: [],
                pageInfo: { limit: 20, offset: 0, hasMore: false },
              } as TResult;
            },
            transaction: async <TResult>(work: () => Promise<TResult>) => {
              calls.push("transaction");
              return work();
            },
            update: async <TEntity>() => {
              calls.push("update");
              return {} as TEntity;
            },
          },
          integrations: {
            NotificationGateway: {
              notifyRestaurantSubscribers: async () => undefined,
            },
          },
          blobs: { MediaStore: runtimeBlobAdapterStub() },
          caches: { RestaurantSearchCache: createMemoryQueryCacheAdapter() },
          keyValues: { RuntimeState: exampleKeyValueAdapter },
        },
        configuration: exampleRuntimeConfiguration,
      },
      {
        authorize: async () => {
          calls.push("authorize");
        },
        emit: async () => {
          calls.push("emit");
        },
        aggregate: () => 0,
        audit: { atomicity: "transactional", append: (record) => { auditRecords.push(record); } },
        auditContext: () => activeContext,
      },
      diagnostics,
    );
    const lifecycle = createRuntimeLifecycleController("Production", []);
    const host = { runtime, lifecycle };
    const entrypoints = createExampleEntrypoints(
      host,
      {
        AuditRestaurantStatus: ({ input }) => {
          calls.push(`audit:${input.id}`);
        },
        NotifyRestaurantSubscribers: ({ input }) => {
          calls.push(`notify:${input.id}`);
        },
      },
      {
        diagnostics,
        rateLimiter: exampleRateLimiter,
        contextRunner: {
          async run(context, work) {
            const previous = activeContext;
            activeContext = context;
            try {
              return await work();
            } finally {
              activeContext = previous;
            }
          },
        },
      },
    );
    const principal = { id: "user-1", roles: ["RestaurantAdmin"] };

    await expect(
      entrypoints.queries.SearchRestaurants({ input: {}, principal }),
    ).rejects.toThrow("unavailable while lifecycle phase is idle");
    await lifecycle.start();
    await entrypoints.queries.SearchRestaurants({
      input: {},
      principal,
      context: { correlationId: "query-1" },
    });
    await expect(
      entrypoints.actions.ToggleRestaurantActive({
        input: { id: "restaurant-1", active: true },
        principal,
      }),
    ).rejects.toMatchObject({ code: "idempotency_required" });
    await entrypoints.actions.ToggleRestaurantActive({
      input: { id: "restaurant-1", active: true },
      principal,
      context: { correlationId: "action-1" },
      control: { idempotencyKey: "activate-restaurant-1" },
    });
    await entrypoints.actions.ToggleRestaurantActive({
      input: { id: "restaurant-1", active: true },
      principal,
      control: { idempotencyKey: "activate-restaurant-1" },
    });
    await entrypoints.jobs.AuditRestaurantStatus({
      input: { id: "restaurant-1", active: true },
      context: { correlationId: "job-1" },
    });

    expect(calls).toEqual([
      "authorize",
      "query",
      "transaction",
      "authorize",
      "update",
      "emit",
      "audit:restaurant-1",
    ]);
    expect(auditRecords).toHaveLength(1);
    expect(auditRecords[0]).toMatchObject({
      policy: "RestaurantAdministration",
      action: "SetRestaurantActive",
      actor: { id: "user-1" },
      subject: { type: "Restaurant", id: "restaurant-1" },
      authorization: { decision: "allowed" },
      outcome: "succeeded",
      correlationId: "action-1",
    });
    expect(
      diagnosticEvents.some(
        (event) =>
          event.subject === "entrypoint.query" &&
          event.correlationId === "query-1",
      ),
    ).toBe(true);
    expect(
      diagnosticEvents.some(
        (event) =>
          event.subject === "entrypoint.action" &&
          event.correlationId === "action-1",
      ),
    ).toBe(true);
    expect(
      diagnosticEvents.some(
        (event) =>
          event.subject === "entrypoint.job" && event.correlationId === "job-1",
      ),
    ).toBe(true);
    const serializedDiagnostics = JSON.stringify(diagnosticEvents);
    expect(serializedDiagnostics).not.toContain("restaurant-1");
    expect(serializedDiagnostics).not.toContain("internal-endpoint");
  });

  it("enforces deadline, cancellation, idempotency, and overload policies", async () => {
    const executor = createRuntimeInvocationPolicyExecutor();
    const scope = { kind: "action", name: "PublishRestaurant" } as const;
    let executions = 0;

    await expect(
      executor.execute(
        scope,
        { deadlineMs: 0 },
        undefined,
        async () => "late",
      ),
    ).rejects.toMatchObject({ code: "deadline_exceeded", scope });

    const cancellation = createRuntimeCancellationSource();
    const cancelled = executor.execute(
      scope,
      undefined,
      { cancellation: cancellation.signal },
      () => new Promise<string>(() => undefined),
    );
    cancellation.cancel("caller disconnected");
    await expect(cancelled).rejects.toMatchObject({
      code: "cancelled",
      reason: "caller disconnected",
    });

    const firstIdempotent = executor.execute(
      scope,
      { idempotency: "required" },
      { idempotencyKey: "publish-1" },
      async () => {
        executions += 1;
        return { version: 1 };
      },
    );
    const repeatedIdempotent = executor.execute(
      scope,
      { idempotency: "required" },
      { idempotencyKey: "publish-1" },
      async () => {
        executions += 1;
        return { version: 2 };
      },
    );
    await expect(Promise.all([firstIdempotent, repeatedIdempotent])).resolves.toEqual([
      { version: 1 },
      { version: 1 },
    ]);
    expect(executions).toBe(1);

    let releaseFirst: () => void = () => undefined;
    const first = executor.execute(
      scope,
      { maxConcurrency: 1, overload: "reject" },
      undefined,
      () => new Promise<void>((resolve) => {
        releaseFirst = resolve;
      }),
    );
    await expect(
      executor.execute(
        scope,
        { maxConcurrency: 1, overload: "reject" },
        undefined,
        async () => undefined,
      ),
    ).rejects.toMatchObject({ code: "overloaded" });
    releaseFirst();
    await first;
  });

  it("never evicts an in-flight idempotency entry", async () => {
    const coordinator = createInMemoryRuntimeIdempotencyCoordinator(1);
    const scope = { kind: "action", name: "PublishRestaurant" } as const;
    let executions = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const execute = (key: string) => coordinator.execute(
      scope,
      key,
      async () => {
        executions += 1;
        await gate;
        return key;
      },
    );

    const first = execute("first");
    await Promise.resolve();
    const second = execute("second");
    await Promise.resolve();
    const duplicate = execute("first");
    await Promise.resolve();

    expect(duplicate).toBe(first);
    expect(executions).toBe(2);
    release();
    await expect(Promise.all([first, second, duplicate])).resolves.toEqual([
      "first",
      "second",
      "first",
    ]);
  });

  it("waits for concurrency capacity when the overload policy allows it", async () => {
    const executor = createRuntimeInvocationPolicyExecutor();
    const scope = { kind: "job", name: "ReindexRestaurants" } as const;
    const order: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const first = executor.execute(
      scope,
      { maxConcurrency: 1, overload: "wait" },
      undefined,
      () => new Promise<void>((resolve) => {
        order.push("first:start");
        releaseFirst = () => {
          order.push("first:end");
          resolve();
        };
      }),
    );
    const second = executor.execute(
      scope,
      { maxConcurrency: 1, overload: "wait" },
      undefined,
      async () => {
        order.push("second:start");
      },
    );
    expect(order).toEqual(["first:start"]);
    releaseFirst();
    await Promise.all([first, second]);
    expect(order).toEqual(["first:start", "first:end", "second:start"]);
  });

  it("proves a transport adapter preserves the generated dispatch contract", async () => {
    let unbound = false;
    const report = await runApplicationTransportConformance({
      adapter: {
        name: "direct-test-adapter",
        bind: ({ dispatcher }) => dispatcher,
        unbind: () => {
          unbound = true;
        },
      },
      driver: {
        invoke: (binding, invocation) => binding.dispatch(invocation),
      },
    });

    expect(report.passed).toBe(true);
    expect(report.checks).toHaveLength(8);
    expect(report.checks.every((check) => check.kind === "transport")).toBe(true);
    expect(report.checks.map((check) => check.operation)).toEqual([
      "bind",
      "query.SearchRestaurants",
      "action.ToggleRestaurantActive",
      "job.AuditRestaurantStatus",
      "job.NotifyRestaurantSubscribers",
      "failure",
      "unknown-entrypoint",
      "unbind",
    ]);
    expect(unbound).toBe(true);
    expect(runtimeTransportManifest.entrypoints).toContainEqual({
      kind: "query",
      name: "SearchRestaurants",
      authenticated: true,
    });
  });

  it("validates generated transport inputs, principals, jobs, and results", async () => {
    let calls = 0;
    const validResult = {
      items: [{
        id: "restaurant-1",
        name: "Bistro",
        capacity: 20,
        active: true,
        groupName: "Downtown",
        groupCount: 1,
      }],
      pageInfo: { limit: 20, offset: 0, hasMore: false },
    };
    const entrypoints = {
      queries: {
        SearchRestaurants: async () => {
          calls += 1;
          return validResult;
        },
      },
      actions: {
        ToggleRestaurantActive: async () => {
          calls += 1;
        },
      },
      jobs: {
        AuditRestaurantStatus: async () => {
          calls += 1;
        },
        NotifyRestaurantSubscribers: async () => {
          calls += 1;
        },
      },
    } as unknown as ExampleApplicationEntrypoints;
    const dispatcher = createApplicationTransportDispatcher(entrypoints);
    const principal = { id: "codec-user", roles: ["RestaurantAdmin"] };

    await expect(dispatcher.dispatch({
      kind: "query",
      name: "SearchRestaurants",
      request: { input: {}, principal },
    })).resolves.toEqual(validResult);
    expect(calls).toBe(1);

    await expect(dispatcher.dispatch({
      kind: "query",
      name: "SearchRestaurants",
      request: { input: { search: 42 }, principal },
    } as unknown as ApplicationTransportInvocation)).rejects.toMatchObject({
      code: "invalid_input",
      issues: [{ path: "/search", code: "union" }],
    });
    await expect(dispatcher.dispatch({
      kind: "query",
      name: "SearchRestaurants",
      request: { input: {}, principal: { id: "codec-user", roles: "admin" } },
    } as unknown as ApplicationTransportInvocation)).rejects.toMatchObject({
      code: "invalid_principal",
      issues: [{ path: "/roles", code: "type" }],
    });
    await expect(dispatcher.dispatch({
      kind: "job",
      name: "AuditRestaurantStatus",
      request: { input: { id: "restaurant-1", active: "yes" } },
    } as unknown as ApplicationTransportInvocation)).rejects.toMatchObject({
      code: "invalid_input",
      issues: [{ path: "/active", code: "type" }],
    });
    expect(calls).toBe(1);

    const invalidResultDispatcher = createApplicationTransportDispatcher({
      ...entrypoints,
      queries: {
        SearchRestaurants: async () => ({ items: [], pageInfo: { limit: "20" } }),
      },
    } as unknown as ExampleApplicationEntrypoints);
    await expect(invalidResultDispatcher.dispatch({
      kind: "query",
      name: "SearchRestaurants",
      request: { input: {}, principal },
    })).rejects.toMatchObject({ code: "invalid_result" });

    expect(runtimeCodecDocument.definitions.RestaurantMetadata).toMatchObject({
      type: "object",
      required: ["tags", "note", "group", "status"],
    });
  });

  it("classifies additive and breaking contract evolution directionally", () => {
    const baseline = parseRuntimeCodecDocument(runtimeCodecDocument);
    const additiveRaw = JSON.parse(JSON.stringify(runtimeCodecDocument)) as {
      definitions: Record<string, {
        properties: Record<string, unknown>;
        required: string[];
      }>;
    };
    const additiveInput = additiveRaw.definitions.SearchRestaurantsParameters!;
    additiveInput.properties.cuisine = { type: "string" };
    const additive = parseRuntimeCodecDocument(additiveRaw);

    const additiveReport = compareRuntimeContracts(
      baseline,
      additive,
      "backward-compatible",
    );
    expect(additiveReport.passed).toBe(true);
    expect(additiveReport.changes).toContainEqual(expect.objectContaining({
      path: "/entrypoints/query/SearchRestaurants/input/properties/cuisine",
      kind: "property_added",
      compatibility: "additive",
    }));
    expect(compareRuntimeContracts(baseline, additive, "exact").passed).toBe(false);

    additiveInput.required.push("cuisine");
    const breaking = parseRuntimeCodecDocument(additiveRaw);
    const breakingReport = compareRuntimeContracts(
      baseline,
      breaking,
      "backward-compatible",
    );
    expect(breakingReport.passed).toBe(false);
    expect(breakingReport.changes).toContainEqual(expect.objectContaining({
      path: "/entrypoints/query/SearchRestaurants/input/properties/cuisine",
      compatibility: "breaking",
    }));
    expect(() => enforceRuntimeContractPolicy(breakingReport)).toThrow(
      "Required input property added",
    );
    expect(compareRuntimeContracts(
      baseline,
      breaking,
      "allow-breaking",
    ).passed).toBe(true);

    const surfaceRaw = JSON.parse(JSON.stringify(runtimeCodecDocument)) as {
      entrypoints: Array<{
        kind: "query" | "action" | "job";
        name: string;
        authenticated: boolean;
      }>;
    };
    const query = surfaceRaw.entrypoints.find(
      (entrypoint) => entrypoint.kind === "query",
    )!;
    query.authenticated = false;
    surfaceRaw.entrypoints = surfaceRaw.entrypoints.filter(
      (entrypoint) => entrypoint.kind !== "action",
    );
    const surfaceReport = compareRuntimeContracts(
      baseline,
      parseRuntimeCodecDocument(surfaceRaw),
    );
    expect(surfaceReport.changes).toContainEqual(expect.objectContaining({
      kind: "authentication_changed",
      compatibility: "additive",
    }));
    expect(surfaceReport.changes).toContainEqual(expect.objectContaining({
      kind: "entrypoint_removed",
      compatibility: "breaking",
    }));

    const reorderedRaw = JSON.parse(JSON.stringify(runtimeCodecDocument)) as {
      definitions: Record<string, {
        properties: Record<string, { anyOf: unknown[] }>;
      }>;
    };
    reorderedRaw.definitions.SearchRestaurantsParameters!
      .properties.search!.anyOf.reverse();
    const reordered = compareRuntimeContracts(
      baseline,
      parseRuntimeCodecDocument(reorderedRaw),
      "exact",
    );
    expect(reordered).toMatchObject({ passed: true, changes: [] });
  });

  it("follows shared schema references when checking response compatibility", () => {
    const baseline = parseRuntimeCodecDocument(runtimeCodecDocument);
    const currentRaw = JSON.parse(JSON.stringify(runtimeCodecDocument)) as {
      definitions: Record<string, {
        properties: Record<string, unknown>;
        required: string[];
      }>;
    };
    const summary = currentRaw.definitions.RestaurantSummary!;
    summary.properties.capacity = { type: "string" };
    const report = compareRuntimeContracts(
      baseline,
      parseRuntimeCodecDocument(currentRaw),
    );

    expect(report.passed).toBe(false);
    expect(report.changes).toContainEqual(expect.objectContaining({
      path: "/entrypoints/query/SearchRestaurants/result/properties/items/items/properties/capacity",
      kind: "type_changed",
      compatibility: "breaking",
    }));

    const responseAdditionRaw = JSON.parse(JSON.stringify(runtimeCodecDocument)) as {
      definitions: Record<string, {
        properties: Record<string, unknown>;
        required: string[];
      }>;
    };
    const responseSummary = responseAdditionRaw.definitions.RestaurantSummary!;
    responseSummary.properties.description = { type: "string" };
    responseSummary.required.push("description");
    const responseAddition = compareRuntimeContracts(
      baseline,
      parseRuntimeCodecDocument(responseAdditionRaw),
    );
    expect(responseAddition.passed).toBe(true);
    expect(responseAddition.changes).toContainEqual(expect.objectContaining({
      kind: "property_added",
      compatibility: "additive",
    }));
  });

  it("passes the generated transport conformance suite over HTTP/JSON", async () => {
    const adapter = createHttpJsonTransportAdapter<ApplicationTransportInvocation>({
      authenticate: (request) => {
        const principal = request.headers.get("x-test-principal");
        return principal ? JSON.parse(principal) : undefined;
      },
    });
    const driver = createHttpJsonConformanceDriver<ApplicationTransportInvocation>({
      principalHeaders: (principal) => ({
        "x-test-principal": JSON.stringify(principal),
      }),
    });

    const report = await runApplicationTransportConformance({ adapter, driver });

    expect(report.passed).toBe(true);
    expect(report.checks).toHaveLength(8);
    expect(report.checks.every((check) => check.kind === "transport")).toBe(true);
  });

  it("returns generated codec failures as structured HTTP client errors", async () => {
    const entrypoints = {
      queries: {
        SearchRestaurants: async () => ({
          items: [],
          pageInfo: { limit: 20, offset: 0, hasMore: false },
        }),
      },
      actions: { ToggleRestaurantActive: async () => undefined },
      jobs: {
        AuditRestaurantStatus: async () => undefined,
        NotifyRestaurantSubscribers: async () => undefined,
      },
    } as unknown as ExampleApplicationEntrypoints;
    const dispatcher = createApplicationTransportDispatcher(entrypoints);
    const adapter = createHttpJsonTransportAdapter<ApplicationTransportInvocation>({
      authenticate: () => ({ id: "http-codec-user", roles: [] }),
    });
    const binding = adapter.bind({ manifest: runtimeTransportManifest, dispatcher });

    const response = await binding.handle(new Request(
      "http://example.test/runtime/queries/SearchRestaurants",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: { limit: 2.5, unexpected: true } }),
      },
    ));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      ok: false,
      error: {
        code: "invalid_input",
        issues: [
          { path: "/limit", code: "type", expected: "safe integer" },
          { path: "/unexpected", code: "additional_property" },
        ],
      },
    });

    const invalidResultDispatcher = createApplicationTransportDispatcher({
      ...entrypoints,
      queries: {
        SearchRestaurants: async () => ({ items: "not-an-array" }),
      },
    } as unknown as ExampleApplicationEntrypoints);
    const invalidResultBinding = adapter.bind({
      manifest: runtimeTransportManifest,
      dispatcher: invalidResultDispatcher,
    });
    const invalidResult = await invalidResultBinding.handle(new Request(
      "http://example.test/runtime/queries/SearchRestaurants",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: {} }),
      },
    ));
    expect(invalidResult.status).toBe(500);
    const invalidResultBody = await invalidResult.json();
    expect(invalidResultBody).toMatchObject({
      ok: false,
      error: { code: "invalid_result" },
    });
    expect(invalidResultBody).not.toHaveProperty("error.issues");
  });

  it("maps HTTP routes, authentication, metadata, and safe errors", async () => {
    type TestInvocation = {
      kind: "query" | "action" | "job";
      name: string;
      request: {
        input: unknown;
        principal?: unknown;
        context?: { correlationId?: string; parentSpanId?: string };
        control?: {
          deadlineAt?: number;
          idempotencyKey?: string;
          cancellation?: { cancelled: boolean };
        };
      };
    };
    const received: TestInvocation[] = [];
    const adapter = createHttpJsonTransportAdapter<TestInvocation>({
      authenticate: (request) =>
        request.headers.get("authorization") === "Bearer valid"
          ? { id: "http-user", roles: ["RestaurantAdmin"] }
          : undefined,
    });
    const binding = adapter.bind({
      manifest: runtimeTransportManifest,
      dispatcher: {
        async dispatch(invocation) {
          received.push(invocation);
          const input = invocation.request.input as {
            fail?: boolean;
            invocationError?: "deadline_exceeded" | "cancelled" | "overloaded" | "idempotency_required";
          };
          if (input.fail) throw new Error("database credential leaked");
          if (input.invocationError) {
            throw new RuntimeInvocationError(
              input.invocationError,
              { kind: invocation.kind, name: invocation.name },
              `mapped ${input.invocationError}`,
            );
          }
          return { accepted: invocation.name };
        },
      },
    });

    const unauthorized = await binding.handle(new Request(
      "http://example.test/runtime/queries/SearchRestaurants",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: {} }),
      },
    ));
    expect(unauthorized.status).toBe(401);

    const response = await binding.handle(new Request(
      "http://example.test/runtime/queries/SearchRestaurants",
      {
        method: "POST",
        headers: {
          authorization: "Bearer valid",
          "content-type": "application/json; charset=utf-8",
          "idempotency-key": "search-1",
          "x-correlation-id": "http-request-1",
          "x-parent-span-id": "parent-1",
          "x-deadline-at": "4102444800000",
        },
        body: JSON.stringify({ input: { search: "pizza" } }),
      },
    ));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-correlation-id")).toBe("http-request-1");
    await expect(response.json()).resolves.toEqual({
      ok: true,
      result: { accepted: "SearchRestaurants" },
    });
    expect(received[0]).toMatchObject({
      kind: "query",
      name: "SearchRestaurants",
      request: {
        input: { search: "pizza" },
        principal: { id: "http-user", roles: ["RestaurantAdmin"] },
        context: {
          correlationId: "http-request-1",
          parentSpanId: "parent-1",
        },
        control: {
          deadlineAt: 4102444800000,
          idempotencyKey: "search-1",
        },
      },
    });
    expect(received[0]?.request.control?.cancellation?.cancelled).toBe(false);

    const abort = new AbortController();
    abort.abort("client disconnected");
    await binding.handle(new Request(
      "http://example.test/runtime/jobs/AuditRestaurantStatus",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: {} }),
        signal: abort.signal,
      },
    ));
    expect(received.at(-1)?.request.control?.cancellation?.cancelled).toBe(true);

    const invalidMediaType = await binding.handle(new Request(
      "http://example.test/runtime/jobs/AuditRestaurantStatus",
      { method: "POST", body: "{}" },
    ));
    expect(invalidMediaType.status).toBe(415);

    const hiddenFailure = await binding.handle(new Request(
      "http://example.test/runtime/jobs/AuditRestaurantStatus",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: { fail: true } }),
      },
    ));
    expect(hiddenFailure.status).toBe(500);
    expect(JSON.stringify(await hiddenFailure.json())).not.toContain("credential");

    for (const [invocationError, expectedStatus] of [
      ["deadline_exceeded", 504],
      ["cancelled", 499],
      ["overloaded", 429],
      ["idempotency_required", 400],
    ] as const) {
      const mapped = await binding.handle(new Request(
        "http://example.test/runtime/jobs/AuditRestaurantStatus",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ input: { invocationError } }),
        },
      ));
      expect(mapped.status).toBe(expectedStatus);
      expect(await mapped.json()).toMatchObject({
        ok: false,
        error: { code: invocationError },
      });
    }

    const missing = await binding.handle(new Request(
      "http://example.test/runtime/queries/Missing",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: {} }),
      },
    ));
    expect(missing.status).toBe(404);
  });

  it("runs the generated typed client through HTTP with codecs and controls", async () => {
    const serverRequests: unknown[] = [];
    const entrypoints = {
      queries: {
        SearchRestaurants: async (request: unknown) => {
          serverRequests.push(request);
          return {
            items: [{
              id: "restaurant-1",
              name: "Bistro",
              capacity: 20,
              active: true,
              groupName: "Downtown",
              groupCount: 1,
            }],
            pageInfo: { limit: 20, offset: 0, hasMore: false },
          };
        },
      },
      actions: {
        ToggleRestaurantActive: async (request: unknown) => {
          serverRequests.push(request);
        },
      },
      jobs: {
        AuditRestaurantStatus: async (request: unknown) => {
          serverRequests.push(request);
        },
        NotifyRestaurantSubscribers: async (request: unknown) => {
          serverRequests.push(request);
        },
      },
    } as unknown as ExampleApplicationEntrypoints;
    const dispatcher = createApplicationTransportDispatcher(entrypoints);
    const adapter = createHttpJsonTransportAdapter<ApplicationTransportInvocation>({
      authenticate: (request) =>
        request.headers.get("authorization") === "Bearer client-token"
          ? { id: "client-user", roles: ["RestaurantAdmin"] }
          : undefined,
    });
    const binding = adapter.bind({ manifest: runtimeTransportManifest, dispatcher });
    const networkRequests: Array<{
      path: string;
      correlationId: string | null;
      idempotencyKey: string | null;
      clientHeader: string | null;
    }> = [];
    const client = createExampleClient({
      baseUrl: "http://client.test",
      headers: ({ kind, name }) => ({
        authorization: "Bearer client-token",
        "x-client-operation": `${kind}.${name}`,
      }),
      fetch: async (request) => {
        networkRequests.push({
          path: new URL(request.url).pathname,
          correlationId: request.headers.get("x-correlation-id"),
          idempotencyKey: request.headers.get("idempotency-key"),
          clientHeader: request.headers.get("x-client-operation"),
        });
        return binding.handle(request);
      },
    });

    const result = await client.queries.SearchRestaurants(
      { search: "pizza" },
      {
        correlationId: "client-request-1",
        parentSpanId: "client-parent-1",
        deadlineAt: 4102444800000,
        idempotencyKey: "client-search-1",
      },
    );
    expect(result.items[0]?.name).toBe("Bistro");
    await client.actions.ToggleRestaurantActive(
      { id: "restaurant-1", active: false },
      { idempotencyKey: "toggle-1" },
    );
    await client.jobs.AuditRestaurantStatus({
      id: "restaurant-1",
      active: false,
    });

    expect(networkRequests).toEqual([
      {
        path: "/runtime/queries/SearchRestaurants",
        correlationId: "client-request-1",
        idempotencyKey: "client-search-1",
        clientHeader: "query.SearchRestaurants",
      },
      {
        path: "/runtime/actions/ToggleRestaurantActive",
        correlationId: null,
        idempotencyKey: "toggle-1",
        clientHeader: "action.ToggleRestaurantActive",
      },
      {
        path: "/runtime/jobs/AuditRestaurantStatus",
        correlationId: null,
        idempotencyKey: null,
        clientHeader: "job.AuditRestaurantStatus",
      },
    ]);
    expect(serverRequests[0]).toMatchObject({
      input: { search: "pizza" },
      principal: { id: "client-user" },
      context: {
        correlationId: "client-request-1",
        parentSpanId: "client-parent-1",
      },
      control: {
        deadlineAt: 4102444800000,
        idempotencyKey: "client-search-1",
      },
    });

    const beforeInvalidInput = networkRequests.length;
    await expect(client.queries.SearchRestaurants(
      { limit: 1.5 } as unknown as Parameters<
        typeof client.queries.SearchRestaurants
      >[0],
    )).rejects.toMatchObject({ code: "invalid_input" });
    expect(networkRequests).toHaveLength(beforeInvalidInput);
  });

  it("deduplicates typed query reads and reacts to subscription events", async () => {
    let requests = 0;
    const client = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => {
        requests += 1;
        return new Response(JSON.stringify({
          ok: true,
          result: {
            items: [{
              id: "restaurant-1",
              name: `Bistro ${requests}`,
              capacity: 20,
              active: true,
              groupName: "Downtown",
              groupCount: 1,
            }],
            pageInfo: { limit: 20, offset: 0, hasMore: false },
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const cached = createExampleCachedClient(client);
    const input = { search: "pizza" };
    const transitions: Array<{ status: string; stale: boolean; name?: string }> = [];
    const unsubscribe = cached.queries.SearchRestaurants.subscribe(input, (snapshot) => {
      transitions.push({
        status: snapshot.status,
        stale: snapshot.stale,
        ...(snapshot.data?.items[0]?.name
          ? { name: snapshot.data.items[0].name }
          : {}),
      });
    });

    const [first, duplicate] = await Promise.all([
      cached.queries.SearchRestaurants.fetch(input),
      cached.queries.SearchRestaurants.fetch({ search: "pizza" }),
    ]);
    expect(requests).toBe(1);
    expect(duplicate).toBe(first);
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "ready",
      stale: false,
      data: first,
    });
    await cached.queries.SearchRestaurants.fetch(input);
    expect(requests).toBe(1);

    await cached.events.RestaurantActiveChanged({
      id: "restaurant-1",
      active: false,
    });
    expect(requests).toBe(2);
    expect(cached.queries.SearchRestaurants.peek(input).data?.items[0]?.name)
      .toBe("Bistro 2");
    expect(transitions).toContainEqual({
      status: "ready",
      stale: true,
      name: "Bistro 1",
    });
    expect(transitions.at(-1)).toEqual({
      status: "ready",
      stale: false,
      name: "Bistro 2",
    });

    unsubscribe();
    await cached.serverState.Restaurants.invalidate({ refetchActive: true });
    expect(requests).toBe(2);
    expect(cached.queries.SearchRestaurants.peek(input).stale).toBe(true);
  });

  it("invalidates graph-related queries only after a typed action succeeds", async () => {
    let queryRequests = 0;
    let actionRequests = 0;
    let rejectAction = false;
    let rejectRefresh = false;
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        if (path.includes("/actions/")) {
          actionRequests += 1;
          if (rejectAction) {
            return new Response(JSON.stringify({
              ok: false,
              error: { code: "mutation_failed", message: "Mutation rejected" },
            }), { status: 409, headers: { "content-type": "application/json" } });
          }
          return new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        queryRequests += 1;
        if (rejectRefresh) throw new Error("refresh offline");
        return new Response(JSON.stringify({
          ok: true,
          result: {
            items: [{
              id: "restaurant-1",
              name: `Bistro ${queryRequests}`,
              capacity: 20,
              active: queryRequests > 1,
              groupName: "Downtown",
              groupCount: 1,
            }],
            pageInfo: { limit: 20, offset: 0, hasMore: false },
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const cached = createExampleCachedClient(remote);
    const input = { search: "pizza" };
    const unsubscribe = cached.queries.SearchRestaurants.subscribe(input, () => {});
    await cached.queries.SearchRestaurants.fetch(input);

    await cached.actions.ToggleRestaurantActive({
      id: "restaurant-1",
      active: true,
    });
    expect({ actionRequests, queryRequests }).toEqual({
      actionRequests: 1,
      queryRequests: 2,
    });
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "ready",
      stale: false,
      data: { items: [{ name: "Bistro 2", active: true }] },
    });

    await cached.actions.ToggleRestaurantActive(
      { id: "restaurant-1", active: false },
      { invalidation: { refetchActive: false } },
    );
    expect(queryRequests).toBe(2);
    expect(cached.queries.SearchRestaurants.peek(input).stale).toBe(true);
    await cached.queries.SearchRestaurants.fetch(input);
    expect(queryRequests).toBe(3);

    rejectAction = true;
    await expect(cached.actions.ToggleRestaurantActive({
      id: "restaurant-1",
      active: false,
    })).rejects.toBeInstanceOf(HttpJsonResponseError);
    expect(queryRequests).toBe(3);
    expect(cached.queries.SearchRestaurants.peek(input).stale).toBe(false);

    rejectAction = false;
    rejectRefresh = true;
    await expect(cached.actions.ToggleRestaurantActive({
      id: "restaurant-1",
      active: false,
    })).resolves.toBeUndefined();
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "error",
      stale: true,
      data: { items: [{ name: "Bistro 3" }] },
      error: expect.any(Error),
    });
    unsubscribe();
  });

  it("commits, rolls back, and authoritatively reconciles optimistic cache transactions", async () => {
    let serverName = "Server 1";
    let serverActive = true;
    let settleAction: ((response: Response) => void) | undefined;
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async (request) => {
        const path = new URL(request.url).pathname;
        if (path.includes("/actions/")) {
          return new Promise<Response>((resolve) => {
            settleAction = resolve;
          });
        }
        return new Response(JSON.stringify({
          ok: true,
          result: {
            items: [{
              id: "restaurant-1",
              name: serverName,
              capacity: 20,
              active: serverActive,
              groupName: "Downtown",
              groupCount: 1,
            }],
            pageInfo: { limit: 20, offset: 0, hasMore: false },
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const cached = createExampleCachedClient(remote);
    const input = { search: "pizza" };
    const unsubscribe = cached.queries.SearchRestaurants.subscribe(input, () => {});
    await cached.queries.SearchRestaurants.fetch(input);
    const optimistic = (active: boolean) => (
      { queries }: ExampleOptimisticCacheTransaction,
    ) => {
      queries.SearchRestaurants(input, (current) => {
        if (!current) throw new Error("SearchRestaurants must be cached");
        return {
          ...current,
          items: current.items.map((restaurant) =>
            restaurant.id === "restaurant-1"
              ? { ...restaurant, active, name: "Optimistic" }
              : restaurant
          ),
        };
      });
    };
    const waitForActionRequest = async (): Promise<(response: Response) => void> => {
      for (let attempt = 0; attempt < 10 && !settleAction; attempt += 1) {
        await Promise.resolve();
      }
      if (!settleAction) throw new Error("Action request was not started");
      const settle = settleAction;
      settleAction = undefined;
      return settle;
    };
    const successResponse = (): Response => new Response(
      JSON.stringify({ ok: true }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
    const failureResponse = (): Response => new Response(JSON.stringify({
      ok: false,
      error: { code: "mutation_failed", message: "Mutation rejected" },
    }), { status: 409, headers: { "content-type": "application/json" } });

    const committed = cached.actions.ToggleRestaurantActive(
      { id: "restaurant-1", active: false },
      {
        optimistic: optimistic(false),
        invalidation: { refetchActive: false },
      },
    );
    const settleCommitted = await waitForActionRequest();
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "ready",
      stale: false,
      optimistic: true,
      data: { items: [{ name: "Optimistic", active: false }] },
    });
    settleCommitted(successResponse());
    await committed;
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      stale: true,
      optimistic: false,
      data: { items: [{ name: "Optimistic", active: false }] },
    });

    serverName = "Server 2";
    serverActive = false;
    await cached.queries.SearchRestaurants.fetch(input);
    const rolledBack = cached.actions.ToggleRestaurantActive(
      { id: "restaurant-1", active: true },
      { optimistic: optimistic(true) },
    );
    const settleRolledBack = await waitForActionRequest();
    expect(cached.queries.SearchRestaurants.peek(input).optimistic).toBe(true);
    settleRolledBack(failureResponse());
    await expect(rolledBack).rejects.toBeInstanceOf(HttpJsonResponseError);
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "ready",
      stale: false,
      optimistic: false,
      data: { items: [{ name: "Server 2", active: false }] },
    });

    const superseded = cached.actions.ToggleRestaurantActive(
      { id: "restaurant-1", active: true },
      { optimistic: optimistic(true) },
    );
    const settleSuperseded = await waitForActionRequest();
    serverName = "Authoritative subscription";
    serverActive = false;
    await cached.events.RestaurantActiveChanged({
      id: "restaurant-1",
      active: false,
    });
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      optimistic: true,
      data: { items: [{ name: "Authoritative subscription", active: false }] },
    });
    settleSuperseded(failureResponse());
    await expect(superseded).rejects.toBeInstanceOf(HttpJsonResponseError);
    expect(cached.queries.SearchRestaurants.peek(input)).toMatchObject({
      status: "ready",
      stale: false,
      optimistic: false,
      data: { items: [{ name: "Authoritative subscription", active: false }] },
    });
    unsubscribe();
  });

  it("exposes typed pending, success, error, and reset state for generated actions", async () => {
    let settleAction: ((response: Response) => void) | undefined;
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => new Promise<Response>((resolve) => {
        settleAction = resolve;
      }),
    });
    const cached = createExampleCachedClient(remote);
    const input = { id: "restaurant-1", active: false };
    const transitions: Array<{ status: string; pendingCount: number }> = [];
    const unsubscribe = cached.actionState.ToggleRestaurantActive.subscribe(
      input,
      ({ status, pendingCount }) => transitions.push({ status, pendingCount }),
    );
    const waitForRequest = async (): Promise<(response: Response) => void> => {
      for (let attempt = 0; attempt < 10 && !settleAction; attempt += 1) {
        await Promise.resolve();
      }
      if (!settleAction) throw new Error("Action request was not started");
      const settle = settleAction;
      settleAction = undefined;
      return settle;
    };

    const successful = cached.actions.ToggleRestaurantActive(input);
    const settleSuccess = await waitForRequest();
    expect(cached.actionState.ToggleRestaurantActive.peek(input)).toMatchObject({
      status: "pending",
      pendingCount: 1,
      invocationId: 1,
    });
    settleSuccess(new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    await successful;
    expect(cached.actionState.ToggleRestaurantActive.peek(input)).toMatchObject({
      status: "success",
      pendingCount: 0,
      invocationId: 1,
    });

    cached.actionState.ToggleRestaurantActive.reset(input);
    expect(cached.actionState.ToggleRestaurantActive.peek(input)).toEqual({
      status: "idle",
      pendingCount: 0,
    });
    const failed = cached.actions.ToggleRestaurantActive(input);
    const settleFailure = await waitForRequest();
    settleFailure(new Response(JSON.stringify({
      ok: false,
      error: { code: "mutation_failed", message: "Mutation rejected" },
    }), { status: 409, headers: { "content-type": "application/json" } }));
    await expect(failed).rejects.toBeInstanceOf(HttpJsonResponseError);
    expect(cached.actionState.ToggleRestaurantActive.peek(input)).toMatchObject({
      status: "error",
      pendingCount: 0,
      invocationId: 2,
      error: expect.any(HttpJsonResponseError),
    });
    expect(transitions).toEqual([
      { status: "idle", pendingCount: 0 },
      { status: "pending", pendingCount: 1 },
      { status: "success", pendingCount: 0 },
      { status: "idle", pendingCount: 0 },
      { status: "pending", pendingCount: 1 },
      { status: "error", pendingCount: 0 },
    ]);
    unsubscribe();
  });

  it("keeps the newest keyed action outcome when overlapping calls settle out of order", () => {
    let time = 100;
    const store = createRuntimeActionStateStore({ now: () => time++ });
    const input = { id: "restaurant-1" };
    const older = store.begin<string>("Toggle", input);
    const newer = store.begin<string>("Toggle", { id: "restaurant-1" });
    newer.fail(new Error("newest failed"));
    expect(store.peek<string>("Toggle", input)).toMatchObject({
      status: "pending",
      pendingCount: 1,
      invocationId: newer.id,
      error: expect.objectContaining({ message: "newest failed" }),
    });
    older.succeed("older success");
    expect(store.peek<string>("Toggle", input)).toMatchObject({
      status: "error",
      pendingCount: 0,
      invocationId: newer.id,
      error: expect.objectContaining({ message: "newest failed" }),
    });
    expect(() => store.reset("Toggle", input)).not.toThrow();

    const pending = store.begin<string>("Toggle", input);
    expect(() => store.reset("Toggle", input)).toThrow("Cannot reset pending");
    pending.succeed("done");
  });

  it("evaluates and reactively rebinds the generated component view model", async () => {
    let settleAction: ((response: Response) => void) | undefined;
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => new Promise<Response>((resolve) => {
        settleAction = resolve;
      }),
    });
    const cached = createExampleCachedClient(remote);
    const restaurant = createRuntimeMutableReactiveValue({
      id: "restaurant-1",
      name: "Bistro",
      capacity: 20,
      active: true,
      groupName: "Downtown",
      groupCount: 1,
    });
    const state = createRuntimeMutableReactiveValue({
      showInactive: false,
      hideInactive: true,
    });
    const viewModel = createRestaurantToggleViewModel(cached, {
      restaurant,
      state,
    });
    const rendered = (): string => JSON.stringify(viewModel.snapshot.tree);
    expect(rendered()).toContain("Bistro restaurant");
    expect(rendered()).not.toContain("Saving restaurant");
    expect(rendered()).toContain(
      '\"input\":{\"id\":\"restaurant-1\",\"active\":false}',
    );

    const action = cached.actions.ToggleRestaurantActive({
      id: "restaurant-1",
      active: false,
    });
    for (let attempt = 0; attempt < 10 && !settleAction; attempt += 1) {
      await Promise.resolve();
    }
    if (!settleAction) throw new Error("Action request was not started");
    expect(rendered()).toContain("Saving restaurant");
    settleAction(new Response(JSON.stringify({
      ok: false,
      error: { code: "mutation_failed", message: "Mutation rejected" },
    }), { status: 409, headers: { "content-type": "application/json" } }));
    await expect(action).rejects.toBeInstanceOf(HttpJsonResponseError);
    expect(rendered()).not.toContain("Saving restaurant");
    expect(rendered()).toContain("Mutation rejected");

    restaurant.set({ ...restaurant.read(), active: false });
    const reboundRevision = viewModel.snapshot.revision;
    cached.actionState.ToggleRestaurantActive.reset({
      id: "restaurant-1",
      active: false,
    });
    expect(viewModel.snapshot.revision).toBe(reboundRevision);

    const rebound = cached.actionStateStore.begin<void>(
      "ToggleRestaurantActive",
      { id: "restaurant-1", active: true },
    );
    expect(viewModel.snapshot.revision).toBeGreaterThan(reboundRevision);
    expect(rendered()).toContain("Saving restaurant");
    rebound.succeed(undefined);
    expect(rendered()).not.toContain("Saving restaurant");

    const stateRevision = viewModel.snapshot.revision;
    state.set({ showInactive: true, hideInactive: false });
    expect(viewModel.snapshot.revision).toBeGreaterThan(stateRevision);
    viewModel.dispose();
    const disposedRevision = viewModel.snapshot.revision;
    restaurant.set({ ...restaurant.read(), name: "Closed" });
    expect(viewModel.snapshot.revision).toBe(disposedRevision);
  });

  it("reacts to query-data and session roots while expanding lexical repeats", () => {
    const data = createRuntimeMutableReactiveValue([
      { id: "restaurant-1", name: "Bistro" },
      { id: "restaurant-2", name: "Cafe" },
    ]);
    const session = createRuntimeMutableReactiveValue({
      principal: { email: "owner@example.test" },
    });
    const passiveSemantics = {
      presentation: {
        recipe: "text" as const,
        variant: "body",
        tone: "neutral" as const,
        emphasis: "regular" as const,
        density: "comfortable" as const,
        tokenRoles: ["content.foreground"],
      },
      accessibility: {
        role: "text" as const,
        live: "off" as const,
        focus: "none" as const,
        hidden: false,
      },
      interaction: { focusable: false, operable: false },
    };
    const viewModel = createRuntimeReactiveViewModel([
      {
        kind: "repeat",
        item: "restaurant",
        source: {
          value: { kind: "path", root: "data", segments: [], target: { kind: "builtin", name: "data" } },
          dependencies: [{ kind: "root", source: "data", root: "data", path: [] }],
        },
        body: [{
          kind: "text",
          value: {
            value: {
              kind: "binary",
              operator: "+",
              left: {
                kind: "binary",
                operator: "+",
                left: { kind: "path", root: "restaurant", segments: ["name"], target: { kind: "local", name: "restaurant", ownerId: "test" } },
                right: { kind: "literal", value: " — " },
              },
              right: {
                kind: "path",
                root: "session",
                segments: ["principal", "email"],
                target: { kind: "session", name: "session" },
              },
            },
            dependencies: [
              { kind: "root", source: "repeat", root: "restaurant", path: ["name"] },
              { kind: "root", source: "session", root: "session", path: ["principal", "email"] },
            ],
          },
          ...passiveSemantics,
        }],
        presentation: {
          ...passiveSemantics.presentation,
          recipe: "collection",
          variant: "list",
        },
        accessibility: { ...passiveSemantics.accessibility, role: "list" },
        interaction: passiveSemantics.interaction,
      },
    ], { roots: { data, session } });
    expect(JSON.stringify(viewModel.snapshot.tree)).toContain(
      "Bistro — owner@example.test",
    );
    expect(JSON.stringify(viewModel.snapshot.tree)).toContain(
      "Cafe — owner@example.test",
    );
    const initialRepeat = viewModel.snapshot.tree[0];
    if (initialRepeat?.kind !== "repeat") throw new Error("missing runtime collection");
    expect(initialRepeat.items.map((item) => ({
      identity: item.identity,
      stable: item.stableIdentity,
    }))).toEqual([
      { identity: 'entity:string:"restaurant-1"', stable: true },
      { identity: 'entity:string:"restaurant-2"', stable: true },
    ]);
    const initialCollection = createRendererPlan(viewModel.snapshot, {
      surfaceId: "restaurants",
      surfaceName: "Restaurants",
      capabilities: ["repetition", "reactivity", "semantic-styling", "accessibility"],
    }).nodes[0];
    expect(initialCollection).toMatchObject({
      kind: "collection",
      items: [
        { identity: 'entity:string:"restaurant-1"', stableIdentity: true },
        { identity: 'entity:string:"restaurant-2"', stableIdentity: true },
      ],
    });

    const previousRevision = viewModel.snapshot.revision;
    session.set({ principal: { email: "new@example.test" } });
    data.set([{ id: "restaurant-1", name: "Dining Room" }]);
    expect(viewModel.snapshot.revision).toBe(previousRevision + 2);
    expect(JSON.stringify(viewModel.snapshot.tree)).toContain(
      "Dining Room — new@example.test",
    );
    expect(JSON.stringify(viewModel.snapshot.tree)).not.toContain("Cafe");
    viewModel.dispose();
  });

  it("preserves collection identity and virtualizes native items lazily", () => {
    const data = createRuntimeMutableReactiveValue([
      { id: "a", name: "Bistro" },
      { id: "b", name: "Cafe" },
      { id: "c", name: "Dining Room" },
    ]);
    const semantics = {
      presentation: {
        recipe: "text" as const,
        variant: "body",
        tone: "neutral" as const,
        emphasis: "regular" as const,
        density: "comfortable" as const,
        tokenRoles: ["content.foreground"],
      },
      accessibility: {
        role: "text" as const,
        live: "off" as const,
        focus: "none" as const,
        hidden: false,
      },
      interaction: { focusable: false, operable: false },
    };
    const viewModel = createRuntimeReactiveViewModel([{
      kind: "repeat",
      item: "restaurant",
      source: {
        value: { kind: "path", root: "data", segments: [], target: { kind: "builtin", name: "data" } },
        dependencies: [{ kind: "root", source: "data", root: "data", path: [] }],
      },
      body: [{
        kind: "text",
        value: {
          value: { kind: "path", root: "restaurant", segments: ["name"], target: { kind: "local", name: "restaurant", ownerId: "test" } },
          dependencies: [{
            kind: "root",
            source: "repeat",
            root: "restaurant",
            path: ["name"],
          }],
        },
        ...semantics,
      }],
      presentation: { ...semantics.presentation, recipe: "collection", variant: "list" },
      accessibility: { ...semantics.accessibility, role: "list" as const },
      interaction: semantics.interaction,
    }], { roots: { data } });
    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const NativePressable: ComponentType<Record<string, unknown>> = (props) =>
      createElement("button", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const primitives: ExpoNativePrimitives = {
      View: NativeView,
      Text: NativeText,
      Pressable: NativePressable,
      ScrollView: NativeView,
      VirtualizedList,
    };
    const target = createExpoRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      {
        surfaceId: "virtualized.restaurants",
        surfaceName: "VirtualizedRestaurants",
        capabilities: ["repetition", "reactivity", "semantic-styling", "accessibility"],
      },
      target,
      createExpoRendererHost({
        primitives,
        virtualization: { minimumItemCount: 2, estimatedItemSize: 48 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const list = target.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(list)) {
      throw new Error("missing virtualized collection");
    }
    expect(list.type).toBe(VirtualizedList);
    expect(list.props.children).toBeUndefined();
    const items = list.props.data as Array<{ identity: string }>;
    expect(items.map((item) => item.identity)).toEqual([
      'entity:string:"a"',
      'entity:string:"b"',
      'entity:string:"c"',
    ]);
    expect((list.props.keyExtractor as (item: { identity: string }) => string)(items[1]!))
      .toBe('entity:string:"b"');
    expect((list.props.getItemLayout as (_: unknown, index: number) => unknown)(items, 2))
      .toEqual({ length: 48, offset: 96, index: 2 });
    const realized = (list.props.renderItem as (input: { item: unknown }) => ReactNode)({
      item: items[1],
    });
    expect(JSON.stringify(realized)).toContain("Cafe");

    data.set([
      { id: "c", name: "Dining Room" },
      { id: "a", name: "Bistro" },
      { id: "b", name: "Cafe" },
    ]);
    const reordered = target.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(reordered)) {
      throw new Error("missing reordered collection");
    }
    expect((reordered.props.data as Array<{ identity: string }>).map((item) => item.identity))
      .toEqual(['entity:string:"c"', 'entity:string:"a"', 'entity:string:"b"']);
    mounted.dispose();
    viewModel.dispose();

    const unstableData = createRuntimeMutableReactiveValue([{ name: "One" }, { name: "Two" }]);
    const unstableViewModel = createRuntimeReactiveViewModel([{
      kind: "repeat",
      item: "restaurant",
      source: {
        value: { kind: "path", root: "data", segments: [], target: { kind: "builtin", name: "data" } },
        dependencies: [{ kind: "root", source: "data", root: "data", path: [] }],
      },
      body: [],
      presentation: { ...semantics.presentation, recipe: "collection", variant: "list" },
      accessibility: { ...semantics.accessibility, role: "list" as const },
      interaction: semantics.interaction,
    }], { roots: { data: unstableData } });
    expect(() => mountRenderer(
      createRendererPlan(unstableViewModel.snapshot, {
        surfaceId: "unstable",
        surfaceName: "Unstable",
        capabilities: ["repetition"],
      }),
      createExpoRendererTarget(),
      createExpoRendererHost({
        primitives,
        virtualization: { minimumItemCount: 2, unstableIdentity: "error" },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    )).toThrow(ExpoCollectionVirtualizationError);
    unstableViewModel.dispose();
  });

  it("appends and refreshes typed pages through renderer collection intent", async () => {
    const requests: Array<{ operation: string; offset: number; limit: number }> = [];
    let rejectAppend = false;
    const collection = createRuntimePaginatedCollection<{ id: string; name: string }>({
      id: "restaurants",
      pageSize: 2,
      load: async (request) => {
        requests.push({
          operation: request.operation,
          offset: request.offset,
          limit: request.limit,
        });
        if (request.operation === "refresh") {
          return {
            items: [{ id: "fresh", name: "Fresh Bistro" }],
            pageInfo: { limit: 2, offset: 0, hasMore: true },
          };
        }
        if (rejectAppend && request.operation === "append") {
          throw new Error("page offline");
        }
        return request.offset === 0
          ? {
              items: [
                { id: "a", name: "Bistro" },
                { id: "b", name: "Cafe" },
              ],
              pageInfo: { limit: 2, offset: 0, hasMore: true },
            }
          : {
              items: [{ id: "c", name: "Dining Room" }],
              pageInfo: { limit: 2, offset: 2, hasMore: false },
            };
      },
    });
    const initial = collection.loadInitial();
    expect(collection.loadInitial()).toBe(initial);
    expect(collection.snapshot).toMatchObject({ phase: "initial", loaded: false });
    await initial;
    expect(collection.snapshot).toMatchObject({
      phase: "idle",
      loaded: true,
      lastOperation: "initial",
      page: { pageInfo: { hasMore: true }, items: [{ id: "a" }, { id: "b" }] },
    });

    const semantics = {
      presentation: {
        recipe: "text" as const,
        variant: "body",
        tone: "neutral" as const,
        emphasis: "regular" as const,
        density: "comfortable" as const,
        tokenRoles: ["content.foreground"],
      },
      accessibility: {
        role: "text" as const,
        live: "off" as const,
        focus: "none" as const,
        hidden: false,
      },
      interaction: { focusable: false, operable: false },
    };
    const viewModel = createRuntimeReactiveViewModel([{
      kind: "repeat",
      item: "restaurant",
      source: {
        value: { kind: "path", root: "data", segments: ["items"], target: { kind: "builtin", name: "data" } },
        dependencies: [{ kind: "root", source: "data", root: "data", path: ["items"] }],
      },
      body: [{
        kind: "text",
        value: {
          value: { kind: "path", root: "restaurant", segments: ["name"], target: { kind: "local", name: "restaurant", ownerId: "test" } },
          dependencies: [{
            kind: "root",
            source: "repeat",
            root: "restaurant",
            path: ["name"],
          }],
        },
        ...semantics,
      }],
      presentation: { ...semantics.presentation, recipe: "collection", variant: "list" },
      accessibility: { ...semantics.accessibility, role: "list" as const },
      interaction: semantics.interaction,
    }], { roots: { data: collection }, errorMessage: (error) => `Page: ${String(error)}` });
    const planOptions = {
      surfaceId: "paged.restaurants",
      surfaceName: "PagedRestaurants",
      capabilities: [
        "repetition",
        "reactivity",
        "semantic-styling",
        "accessibility",
      ] as const,
    };
    const planCollection = createRendererPlan(viewModel.snapshot, planOptions).nodes[0];
    expect(planCollection).toMatchObject({
      kind: "collection",
      continuation: {
        collectionId: "restaurants",
        loaded: true,
        phase: "idle",
        hasMore: true,
      },
    });
    expect(parseRendererPlan(JSON.parse(serializeRendererPlan(
      createRendererPlan(viewModel.snapshot, planOptions),
    )))).toEqual(createRendererPlan(viewModel.snapshot, planOptions));

    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const target = createExpoRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      createExpoRendererHost({
        primitives: {
          View: NativeView,
          Text: NativeText,
          Pressable: NativeView,
          ScrollView: NativeView,
          VirtualizedList,
        },
        virtualization: { minimumItemCount: 1 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const nativeList = (): ReactElement<Record<string, unknown>> => {
      const node = target.getSnapshot().nodes[0];
      if (!isValidElement<Record<string, unknown>>(node)) {
        throw new Error("missing paginated native collection");
      }
      return node;
    };
    expect(nativeList().props).toMatchObject({ refreshing: false });
    expect(nativeList().props.onEndReached).toBeTypeOf("function");
    (nativeList().props.onEndReached as () => void)();
    expect(nativeList().props.onEndReached).toBeUndefined();
    await collection.append();
    expect((nativeList().props.data as unknown[])).toHaveLength(3);
    expect(nativeList().props.onEndReached).toBeUndefined();
    expect(collection.snapshot.page.pageInfo.hasMore).toBe(false);

    (nativeList().props.onRefresh as () => void)();
    expect(nativeList().props.refreshing).toBe(true);
    await collection.refresh();
    expect((nativeList().props.data as unknown[])).toHaveLength(1);
    expect(nativeList().props.onEndReached).toBeTypeOf("function");

    rejectAppend = true;
    await expect(collection.append()).rejects.toThrow("page offline");
    expect(collection.snapshot).toMatchObject({
      phase: "error",
      lastOperation: "append",
      page: { items: [{ id: "fresh", name: "Fresh Bistro" }] },
    });
    expect(createRendererPlan(viewModel.snapshot, planOptions).nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        phase: "error",
        hasMore: true,
        error: "Page: Error: page offline",
      },
    });
    expect(requests).toEqual([
      { operation: "initial", offset: 0, limit: 2 },
      { operation: "append", offset: 2, limit: 2 },
      { operation: "refresh", offset: 0, limit: 2 },
      { operation: "append", offset: 1, limit: 2 },
    ]);
    mounted.dispose();
    viewModel.dispose();

    const invalid = createRuntimePaginatedCollection({
      id: "invalid",
      pageSize: 10,
      load: async () => ({
        items: [],
        pageInfo: { limit: 10, offset: 1, hasMore: false },
      }),
    });
    await expect(invalid.loadInitial()).rejects.toThrow(RuntimePaginationError);
    expect(invalid.snapshot.phase).toBe("error");

    const offsets: number[] = [];
    const multiPage = createRuntimePaginatedCollection({
      id: "multi-page",
      pageSize: 2,
      load: async ({ offset, limit }) => {
        offsets.push(offset);
        return {
          items: Array.from(
            { length: offset < 4 ? 2 : 1 },
            (_, index) => ({ id: offset + index }),
          ),
          pageInfo: { limit, offset, hasMore: offset < 4 },
        };
      },
    });
    await multiPage.loadInitial();
    await multiPage.append();
    await multiPage.append();
    expect(offsets).toEqual([0, 2, 4]);
    expect(multiPage.snapshot.page.items).toHaveLength(5);
  });

  it("selects authored collection loading, empty, error, and retry boundaries", async () => {
    const application = compile(`app CollectionBoundaries
component RestaurantList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat restaurant in pageData.items {
    text restaurant.name
  } loading {
    text "Loading restaurants"
  } empty {
    text "No restaurants"
  } error retry "Retry restaurants" {
    text "Restaurants unavailable"
  }
}`);
    const component = application.nodes.find(
      (node) => node.kind === "component" && node.name === "RestaurantList",
    );
    if (component?.kind !== "component") throw new Error("missing boundary component");
    expect(component.renderTree[0]).toMatchObject({
      kind: "repeat",
      loading: [{ kind: "text" }],
      empty: [{ kind: "text" }],
      error: [{ kind: "text" }],
      retryLabel: "Retry restaurants",
    });
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RestaurantList");
    if (!surface) throw new Error("missing boundary surface");
    expect(surface.nodes[0]).toMatchObject({
      kind: "repeat",
      boundaries: {
        retry: {
          label: "Retry restaurants",
          presentation: { recipe: "control", variant: "retry" },
          accessibility: { role: "button" },
        },
      },
    });

    type Restaurant = { id: string; name: string };
    const pendingLoads: Array<{
      resolve(page: {
        items: Restaurant[];
        pageInfo: { limit: number; offset: number; hasMore: boolean };
      }): void;
      reject(error: unknown): void;
    }> = [];
    const collection = createRuntimePaginatedCollection<Restaurant>({
      id: "boundary-restaurants",
      pageSize: 10,
      load: ({ offset, limit }) => new Promise<{
        items: Restaurant[];
        pageInfo: { limit: number; offset: number; hasMore: boolean };
      }>((resolve, reject) => {
        pendingLoads.push({ resolve, reject });
      }).then((page) => ({
        ...page,
        pageInfo: { ...page.pageInfo, offset, limit },
      })),
    });
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
      errorMessage: () => "Unable to load restaurants",
    });
    const target = createInMemoryRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      {
        surfaceId: surface.id,
        surfaceName: surface.name,
        capabilities: ui.capabilities,
      },
      target,
      inMemoryRendererHost,
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const rendered = () => JSON.stringify(snapshotInMemoryRenderer(target));
    expect(rendered()).not.toContain("Loading restaurants");

    const initial = collection.loadInitial();
    expect(rendered()).toContain("Loading restaurants");
    await Promise.resolve();
    pendingLoads.shift()!.resolve({
      items: [],
      pageInfo: { limit: 10, offset: 0, hasMore: false },
    });
    await initial;
    expect(rendered()).toContain("No restaurants");
    expect(rendered()).not.toContain("Loading restaurants");

    const refresh = collection.refresh();
    await Promise.resolve();
    pendingLoads.shift()!.reject(new Error("offline"));
    await expect(refresh).rejects.toThrow("offline");
    expect(rendered()).toContain("Restaurants unavailable");
    expect(rendered()).toContain("Retry restaurants");
    expect(rendered()).toContain("Unable to load restaurants");
    const errorPlan = mounted.plan.nodes[0];
    expect(errorPlan).toMatchObject({
      kind: "collection",
      boundary: {
        kind: "error",
        children: [
          { kind: "text", value: "Restaurants unavailable" },
          {
            kind: "control",
            label: "Retry restaurants",
            command: {
              kind: "collection",
              collectionId: "boundary-restaurants",
              operation: "refresh",
            },
          },
        ],
      },
    });

    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const expoTarget = createExpoRendererTarget();
    const expoMounted = mountReactiveRenderer(
      viewModel,
      {
        surfaceId: `${surface.id}.native`,
        surfaceName: `${surface.name}Native`,
        capabilities: ui.capabilities,
      },
      expoTarget,
      createExpoRendererHost({
        primitives: {
          View: NativeView,
          Text: NativeText,
          Pressable: NativeView,
          ScrollView: NativeView,
          VirtualizedList,
        },
        virtualization: { minimumItemCount: 0 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const nativeBoundaryList = expoTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(nativeBoundaryList)) {
      throw new Error("missing native boundary list");
    }
    expect(nativeBoundaryList.type).toBe(VirtualizedList);
    expect(JSON.stringify(nativeBoundaryList.props.ListEmptyComponent))
      .toContain("Restaurants unavailable");
    expect(JSON.stringify(nativeBoundaryList.props.ListEmptyComponent))
      .toContain("Retry restaurants");

    const retry = createInMemoryRendererConformanceDriver().invokeControl(target, 0);
    await Promise.resolve();
    pendingLoads.shift()!.resolve({
      items: [{ id: "fresh", name: "Fresh Bistro" }],
      pageInfo: { limit: 10, offset: 0, hasMore: true },
    });
    await retry;
    expect(rendered()).toContain("Fresh Bistro");
    expect(rendered()).not.toContain("Restaurants unavailable");
    const recoveredNativeList = expoTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(recoveredNativeList)) {
      throw new Error("missing recovered native list");
    }
    expect(recoveredNativeList.props.ListEmptyComponent).toBeUndefined();

    const failedAppend = collection.append();
    await Promise.resolve();
    pendingLoads.shift()!.reject(new Error("append offline"));
    await expect(failedAppend).rejects.toThrow("append offline");
    const retainedNativeList = expoTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(retainedNativeList)) {
      throw new Error("missing retained-item native list");
    }
    expect(retainedNativeList.props.ListEmptyComponent).toBeUndefined();
    expect(JSON.stringify(retainedNativeList.props.ListFooterComponent))
      .toContain("Restaurants unavailable");
    expect(mounted.plan.nodes[0]).toMatchObject({
      kind: "collection",
      boundary: {
        kind: "error",
        children: [
          {},
          { command: { kind: "collection", operation: "append" } },
        ],
      },
    });
    expoMounted.dispose();
    mounted.dispose();
    viewModel.dispose();
  });

  it("advances opaque cursors and prefetches from neutral visible-range intent", async () => {
    const application = compile(`app CursorCollections
component CursorList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items {
    text item.name
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "CursorList");
    if (!surface) throw new Error("missing cursor collection surface");
    const cursors: Array<string | undefined> = [];
    const collection = createRuntimeCursorCollection({
      id: "cursor-restaurants",
      pageSize: 5,
      prefetchAheadItems: 2,
      load: async ({ cursor, limit }) => {
        cursors.push(cursor);
        if (cursor === undefined) {
          return {
            items: Array.from({ length: 5 }, (_, index) => ({
              id: `restaurant-${index}`,
              name: `Restaurant ${index}`,
            })),
            pageInfo: {
              limit,
              hasMore: true,
              endCursor: "opaque-secret-page-token-1",
            },
          };
        }
        if (cursor === "opaque-secret-page-token-1") {
          return {
            items: [
              { id: "restaurant-5", name: "Restaurant 5" },
              { id: "restaurant-6", name: "Restaurant 6" },
            ],
            pageInfo: {
              limit,
              hasMore: true,
              endCursor: "opaque-secret-page-token-2",
            },
          };
        }
        return {
          items: [{ id: "restaurant-7", name: "Restaurant 7" }],
          pageInfo: { limit, hasMore: false },
        };
      },
    });
    await collection.loadInitial();
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const initialPlan = createRendererPlan(viewModel.snapshot, planOptions);
    expect(initialPlan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        collectionId: "cursor-restaurants",
        strategy: "cursor",
        prefetchAheadItems: 2,
        hasMore: true,
      },
    });
    expect(serializeRendererPlan(initialPlan)).not.toContain("opaque-secret-page-token");

    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const target = createExpoRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      createExpoRendererHost({
        primitives: {
          View: NativeView,
          Text: NativeText,
          Pressable: NativeView,
          ScrollView: NativeView,
          VirtualizedList,
        },
        virtualization: { minimumItemCount: 1 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const list = (): ReactElement<Record<string, unknown>> => {
      const node = target.getSnapshot().nodes[0];
      if (!isValidElement<Record<string, unknown>>(node)) {
        throw new Error("missing cursor native list");
      }
      return node;
    };
    const report = (lastVisibleIndex: number): void => {
      const callback = list().props.onViewableItemsChanged as (info: {
        viewableItems: Array<{ index: number }>;
      }) => void;
      callback({ viewableItems: [{ index: lastVisibleIndex }] });
    };

    report(0);
    await Promise.resolve();
    expect(cursors).toEqual([undefined]);
    report(2);
    await collection.append();
    expect(cursors).toEqual([undefined, "opaque-secret-page-token-1"]);
    expect(list().props.data).toHaveLength(7);
    expect(serializeRendererPlan(mounted.plan)).not.toContain("opaque-secret-page-token");
    report(4);
    await collection.append();
    expect(cursors).toEqual([
      undefined,
      "opaque-secret-page-token-1",
      "opaque-secret-page-token-2",
    ]);
    expect(list().props.data).toHaveLength(8);
    expect(list().props.onEndReached).toBeUndefined();
    mounted.dispose();
    viewModel.dispose();

    const stalled = createRuntimeCursorCollection({
      id: "stalled-cursor",
      pageSize: 1,
      initialCursor: "same-cursor",
      load: async ({ limit }) => ({
        items: [{ id: "one" }],
        pageInfo: { limit, hasMore: true, endCursor: "same-cursor" },
      }),
    });
    await expect(stalled.loadInitial()).rejects.toThrow(
      "Cursor collection continuation did not advance",
    );
    expect(() => createRuntimeCursorCollection({
      id: "invalid-prefetch",
      pageSize: 1,
      prefetchAheadItems: -1,
      load: async ({ limit }) => ({
        items: [],
        pageInfo: { limit, hasMore: false },
      }),
    })).toThrow(RuntimePaginationError);
  });

  it("bounds retained collection windows and restores a stable visible anchor", async () => {
    const application = compile(`app WindowedCollections
component WindowedList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items {
    text item.name
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "WindowedList");
    if (!surface) throw new Error("missing windowed collection surface");
    const offsets: number[] = [];
    const collection = createRuntimePaginatedCollection<{ id: string; name: string }>({
      id: "windowed-restaurants",
      pageSize: 3,
      maxRetainedItems: 5,
      load: async ({ offset, limit }) => {
        offsets.push(offset);
        return {
          items: Array.from({ length: 3 }, (_, index) => ({
            id: `restaurant-${offset + index}`,
            name: `Restaurant ${offset + index}`,
          })),
          pageInfo: { limit, offset, hasMore: offset < 6 },
        };
      },
    });
    await collection.loadInitial();
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const target = createExpoRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      createExpoRendererHost({
        primitives: {
          View: NativeView,
          Text: NativeText,
          Pressable: NativeView,
          ScrollView: NativeView,
          VirtualizedList,
        },
        virtualization: { minimumItemCount: 1 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const list = (): ReactElement<Record<string, unknown>> => {
      const node = target.getSnapshot().nodes[0];
      if (!isValidElement<Record<string, unknown>>(node)) {
        throw new Error("missing windowed native list");
      }
      return node;
    };
    const reportVisible = (...indexes: number[]): void => {
      const callback = list().props.onViewableItemsChanged as (info: {
        viewableItems: Array<{ index: number }>;
      }) => void;
      callback({ viewableItems: indexes.map((index) => ({ index })) });
    };

    reportVisible(1, 2);
    await collection.append();
    expect(offsets).toEqual([0, 3]);
    expect(collection.snapshot.window).toEqual({
      maxRetainedItems: 5,
      startIndex: 1,
      evictedBefore: 1,
      evictedAfter: 0,
      lastEvictedCount: 1,
      lastEvictedEdge: "start",
    });
    expect(collection.read().items.map((item) => item.id)).toEqual([
      "restaurant-1",
      "restaurant-2",
      "restaurant-3",
      "restaurant-4",
      "restaurant-5",
    ]);
    expect(list().props.initialScrollIndex).toBe(0);
    expect(mounted.plan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        window: { maxRetainedItems: 5, startIndex: 1, lastEvictedCount: 1 },
      },
    });

    reportVisible(3, 4);
    await collection.append();
    expect(offsets).toEqual([0, 3, 6]);
    expect(collection.snapshot.window).toMatchObject({
      startIndex: 4,
      evictedBefore: 4,
      lastEvictedCount: 3,
    });
    expect(collection.read().items.map((item) => item.id)).toEqual([
      "restaurant-4",
      "restaurant-5",
      "restaurant-6",
      "restaurant-7",
      "restaurant-8",
    ]);
    expect(list().props.initialScrollIndex).toBe(0);

    await collection.refresh();
    expect(offsets).toEqual([0, 3, 6, 0]);
    expect(collection.snapshot.window).toMatchObject({
      startIndex: 0,
      evictedBefore: 0,
      lastEvictedCount: 0,
    });
    expect(() => createRuntimePaginatedCollection({
      id: "invalid-window",
      pageSize: 1,
      maxRetainedItems: 0,
      load: async ({ limit, offset }) => ({
        items: [],
        pageInfo: { limit, offset, hasMore: false },
      }),
    })).toThrow(RuntimePaginationError);
    mounted.dispose();
    viewModel.dispose();
  });

  it("prepends previous pages and preserves anchors across bidirectional windows", async () => {
    const application = compile(`app BidirectionalCollections
component BidirectionalList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items {
    text item.name
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "BidirectionalList");
    if (!surface) throw new Error("missing bidirectional collection surface");
    const requests: Array<{ operation: string; cursor?: string | undefined }> = [];
    const collection = createRuntimeCursorCollection<{ id: string; name: string }>({
      id: "bidirectional-restaurants",
      pageSize: 3,
      initialCursor: "opaque-middle",
      prefetchBehindItems: 1,
      prefetchAheadItems: 1,
      maxRetainedItems: 6,
      load: async ({ operation, cursor, limit }) => {
        requests.push({ operation, cursor });
        if (operation === "prepend") {
          return {
            items: Array.from({ length: 3 }, (_, index) => ({
              id: `restaurant-${index}`,
              name: `Restaurant ${index}`,
            })),
            pageInfo: {
              limit,
              hasPrevious: false,
              hasMore: true,
              endCursor: "opaque-after-2",
            },
          };
        }
        if (operation === "append") {
          return {
            items: Array.from({ length: 3 }, (_, index) => ({
              id: `restaurant-${index + 6}`,
              name: `Restaurant ${index + 6}`,
            })),
            pageInfo: {
              limit,
              hasPrevious: true,
              startCursor: "opaque-before-6",
              hasMore: false,
            },
          };
        }
        return {
          items: Array.from({ length: 3 }, (_, index) => ({
            id: `restaurant-${index + 3}`,
            name: `Restaurant ${index + 3}`,
          })),
          pageInfo: {
            limit,
            hasPrevious: true,
            startCursor: "opaque-before-3",
            hasMore: true,
            endCursor: "opaque-after-5",
          },
        };
      },
    });
    await collection.loadInitial();
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const target = createExpoRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      createExpoRendererHost({
        primitives: {
          View: NativeView,
          Text: NativeText,
          Pressable: NativeView,
          ScrollView: NativeView,
          VirtualizedList,
        },
        virtualization: { minimumItemCount: 1 },
      }),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const list = (): ReactElement<Record<string, unknown>> => {
      const node = target.getSnapshot().nodes[0];
      if (!isValidElement<Record<string, unknown>>(node)) {
        throw new Error("missing bidirectional native list");
      }
      return node;
    };
    const reportVisible = (...indexes: number[]): void => {
      const callback = list().props.onViewableItemsChanged as (info: {
        viewableItems: Array<{ index: number }>;
      }) => void;
      callback({ viewableItems: indexes.map((index) => ({ index })) });
    };

    expect(mounted.plan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        hasPrevious: true,
        prefetchBehindItems: 1,
        prefetchAheadItems: 1,
      },
    });
    expect(serializeRendererPlan(mounted.plan)).not.toContain("opaque-");
    reportVisible(0, 1);
    await collection.prepend();
    expect(requests).toEqual([
      { operation: "initial", cursor: "opaque-middle" },
      { operation: "prepend", cursor: "opaque-before-3" },
    ]);
    expect(collection.read().items.map((item) => item.id)).toEqual([
      "restaurant-0",
      "restaurant-1",
      "restaurant-2",
      "restaurant-3",
      "restaurant-4",
      "restaurant-5",
    ]);
    expect(list().props.initialScrollIndex).toBe(3);

    reportVisible(3, 5);
    await collection.append();
    expect(requests.at(-1)).toEqual({
      operation: "append",
      cursor: "opaque-after-5",
    });
    expect(collection.read().items.map((item) => item.id)).toEqual([
      "restaurant-3",
      "restaurant-4",
      "restaurant-5",
      "restaurant-6",
      "restaurant-7",
      "restaurant-8",
    ]);
    expect(collection.snapshot.window).toMatchObject({
      startIndex: 0,
      evictedBefore: 3,
      evictedAfter: 0,
      lastEvictedCount: 3,
      lastEvictedEdge: "start",
    });
    expect(list().props.initialScrollIndex).toBe(0);
    expect(serializeRendererPlan(mounted.plan)).not.toContain("opaque-");
    mounted.dispose();
    viewModel.dispose();

    const offsets: number[] = [];
    const offsetCollection = createRuntimePaginatedCollection<number>({
      id: "bidirectional-offsets",
      pageSize: 3,
      initialOffset: 6,
      maxRetainedItems: 5,
      load: async ({ offset, limit }) => {
        offsets.push(offset);
        return {
          items: [offset, offset + 1, offset + 2],
          pageInfo: {
            limit,
            offset,
            hasPrevious: offset > 0,
            hasMore: offset < 9,
          },
        };
      },
    });
    await offsetCollection.loadInitial();
    await offsetCollection.prepend();
    expect(offsets).toEqual([6, 3]);
    expect(offsetCollection.read().items).toEqual([3, 4, 5, 6, 7]);
    expect(offsetCollection.snapshot.window).toMatchObject({
      startIndex: 3,
      evictedAfter: 1,
      lastEvictedEdge: "end",
    });
    await offsetCollection.append();
    expect(offsets).toEqual([6, 3, 8]);
    expect(offsetCollection.read().items).toEqual([6, 7, 8, 9, 10]);

    expect(() => createRuntimeCursorCollection({
      id: "invalid-behind-prefetch",
      pageSize: 1,
      prefetchBehindItems: -1,
      load: async ({ limit }) => ({
        items: [],
        pageInfo: { limit, hasMore: false },
      }),
    })).toThrow(RuntimePaginationError);

    const stalledPrevious = createRuntimeCursorCollection({
      id: "stalled-previous-cursor",
      pageSize: 1,
      load: async ({ operation, limit }) => operation === "prepend"
        ? {
            items: [{ id: "previous" }],
            pageInfo: {
              limit,
              hasPrevious: true,
              startCursor: "same-previous-cursor",
              hasMore: false,
            },
          }
        : {
            items: [{ id: "current" }],
            pageInfo: {
              limit,
              hasPrevious: true,
              startCursor: "same-previous-cursor",
              hasMore: false,
            },
          },
    });
    await stalledPrevious.loadInitial();
    await expect(stalledPrevious.prepend()).rejects.toThrow(
      "Cursor collection previous continuation did not advance",
    );
  });

  it("persists bounded collections and rehydrates offline content with its anchor", async () => {
    type Item = { id: string; name: string };
    const values = new Map<string, string>();
    const removed: string[] = [];
    const storage = {
      read: async (key: string) => values.get(key),
      write: async (key: string, value: string) => { values.set(key, value); },
      remove: async (key: string) => {
        removed.push(key);
        values.delete(key);
      },
    };
    const codec = {
      encode: (item: Item): unknown => ({ ...item }),
      decode: (value: unknown): Item => {
        if (typeof value !== "object" || value === null ||
          typeof (value as { id?: unknown }).id !== "string" ||
          typeof (value as { name?: unknown }).name !== "string") {
          throw new Error("invalid persisted restaurant");
        }
        return value as Item;
      },
    };
    const collection = createRuntimeCursorCollection<Item>({
      id: "persistent-restaurants",
      pageSize: 3,
      maxRetainedItems: 6,
      load: async ({ operation, cursor, limit }) => operation === "append"
        ? {
            items: [{ id: "restaurant-6", name: "Restaurant 6" }],
            pageInfo: { limit, hasMore: false },
          }
        : {
            items: [
              { id: "restaurant-3", name: "Restaurant 3" },
              { id: "restaurant-4", name: "Restaurant 4" },
              { id: "restaurant-5", name: "Restaurant 5" },
            ],
            pageInfo: {
              limit,
              hasPrevious: true,
              startCursor: "opaque-before-3",
              hasMore: true,
              endCursor: cursor ?? "opaque-after-5",
            },
          },
    });
    await collection.loadInitial();
    const application = compile(`app PersistentCollections
component PersistentList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items {
    text item.name
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "PersistentList");
    if (!surface) throw new Error("missing persistent collection surface");
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const VirtualizedList: ComponentType<Record<string, unknown>> = (props) =>
      createElement("ol", props);
    const hostOptions = {
      primitives: {
        View: NativeView,
        Text: NativeText,
        Pressable: NativeView,
        ScrollView: NativeView,
        VirtualizedList,
      },
      virtualization: { minimumItemCount: 1 },
    } as const;
    const sourceViewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const sourceTarget = createExpoRendererTarget();
    const sourceMounted = mountReactiveRenderer(
      sourceViewModel,
      planOptions,
      sourceTarget,
      createExpoRendererHost(hostOptions),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const sourceList = sourceTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(sourceList)) {
      throw new Error("missing persistent native list");
    }
    const report = sourceList.props.onViewableItemsChanged as (info: {
      viewableItems: Array<{ index: number }>;
    }) => void;
    report({ viewableItems: [{ index: 1 }, { index: 2 }] });
    expect(collection.snapshot.restorationAnchor).toMatchObject({
      collectionId: "persistent-restaurants",
      logicalIndex: 1,
    });
    const checkpoint = await persistRuntimeCollectionCheckpoint(
      storage,
      collection,
      codec,
      { clock: () => 1_000 },
    );
    const encoded = values.get("slopmissle.collection.v1:persistent-restaurants");
    expect(encoded).toContain("opaque-before-3");
    expect(encoded).toContain("opaque-after-5");
    expect(serializeRendererPlan(sourceMounted.plan)).not.toContain("opaque-");
    expect(checkpoint.anchor).toEqual(collection.snapshot.restorationAnchor);
    sourceMounted.dispose();
    sourceViewModel.dispose();

    const loaded = await loadRuntimeCollectionCheckpoint(
      storage,
      "persistent-restaurants",
      codec,
      { maxAgeMs: 500, clock: () => 1_200 },
    );
    if (!loaded || loaded.strategy !== "cursor") {
      throw new Error("missing cursor checkpoint");
    }
    const requests: Array<{ operation: string; cursor?: string | undefined }> = [];
    const rehydrated = createRuntimeCursorCollection<Item>({
      id: "persistent-restaurants",
      pageSize: 3,
      maxRetainedItems: 6,
      checkpoint: loaded,
      load: async ({ operation, cursor, limit }) => {
        requests.push({ operation, cursor });
        return {
          items: [{ id: "restaurant-6", name: "Restaurant 6" }],
          pageInfo: { limit, hasMore: false },
        };
      },
    });
    expect(rehydrated.snapshot.loaded).toBe(true);
    expect(rehydrated.read().items.map((item) => item.id)).toEqual([
      "restaurant-3",
      "restaurant-4",
      "restaurant-5",
    ]);
    expect(requests).toEqual([]);
    const restoredViewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: rehydrated },
    });
    const restoredTarget = createExpoRendererTarget();
    const restoredMounted = mountReactiveRenderer(
      restoredViewModel,
      planOptions,
      restoredTarget,
      createExpoRendererHost(hostOptions),
      { dispatch: () => undefined, navigate: () => undefined },
    );
    const restoredList = restoredTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(restoredList)) {
      throw new Error("missing rehydrated native list");
    }
    expect(restoredList.props.initialScrollIndex).toBe(1);
    expect(serializeRendererPlan(restoredMounted.plan)).not.toContain("opaque-");
    await rehydrated.append();
    expect(requests).toEqual([{
      operation: "append",
      cursor: "opaque-after-5",
    }]);
    restoredMounted.dispose();
    restoredViewModel.dispose();

    await persistRuntimeCollectionCheckpoint(
      storage,
      collection,
      codec,
      { clock: () => 1_000 },
    );
    await expect(loadRuntimeCollectionCheckpoint(
      storage,
      "persistent-restaurants",
      codec,
      { maxAgeMs: 100, clock: () => 1_101 },
    )).resolves.toBeUndefined();
    expect(removed).toContain("slopmissle.collection.v1:persistent-restaurants");
    values.set("slopmissle.collection.v1:persistent-restaurants", "{\"schemaVersion\":99}");
    await expect(loadRuntimeCollectionCheckpoint(
      storage,
      "persistent-restaurants",
      codec,
    )).rejects.toBeInstanceOf(RuntimeCollectionPersistenceError);
  });

  it("serves stale rehydrated content offline and revalidates on reconnect", async () => {
    type Item = { id: string; name: string };
    let now = 2_000;
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const requests: string[] = [];
    let refreshAttempt = 0;
    let resolveFirstRefresh: ((items: Item[]) => void) | undefined;
    const firstRefresh = new Promise<Item[]>((resolve) => {
      resolveFirstRefresh = resolve;
    });
    const collection = createRuntimeCursorCollection<Item>({
      id: "revalidating-restaurants",
      pageSize: 2,
      maxRetainedItems: 2,
      checkpoint: {
        schemaVersion: 1,
        collectionId: "revalidating-restaurants",
        strategy: "cursor",
        savedAt: 1_000,
        pageSize: 2,
        items: [
          { id: "restaurant-old-1", name: "Old Restaurant 1" },
          { id: "restaurant-old-2", name: "Old Restaurant 2" },
        ],
        continuation: { limit: 2, hasMore: false, hasPrevious: false },
        window: {
          maxRetainedItems: 2,
          startIndex: 0,
          evictedBefore: 0,
          evictedAfter: 0,
          lastEvictedCount: 0,
        },
      },
      revalidation: {
        connectivity,
        staleAfterMs: 500,
        onHydrate: "stale",
        onReconnect: "stale",
        clock: () => now,
      },
      load: async ({ operation, limit }) => {
        requests.push(operation);
        refreshAttempt += 1;
        if (refreshAttempt === 1) {
          const items = await firstRefresh;
          return { items, pageInfo: { limit, hasMore: false } };
        }
        throw new Error("revalidation unavailable");
      },
    });
    expect(collection.snapshot.revalidation).toEqual({
      source: "checkpoint",
      connectivity: "offline",
      stale: true,
      savedAt: 1_000,
    });
    await collection.revalidate();
    expect(requests).toEqual([]);
    expect(collection.read().items[0]?.name).toBe("Old Restaurant 1");

    const application = compile(`app RevalidatingCollections
component RevalidatingList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items { text item.name }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RevalidatingList");
    if (!surface) throw new Error("missing revalidating collection surface");
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const target = createInMemoryRendererTarget();
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      inMemoryRendererHost,
      { dispatch: () => undefined, navigate: () => undefined },
    );
    expect(mounted.plan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        freshness: {
          source: "checkpoint",
          connectivity: "offline",
          stale: true,
        },
      },
    });

    connectivity.set("online");
    for (let index = 0; index < 5 && requests.length === 0; index += 1) {
      await Promise.resolve();
    }
    expect(requests).toEqual(["refresh"]);
    expect(collection.snapshot.phase).toBe("refresh");
    expect(collection.read().items[0]?.name).toBe("Old Restaurant 1");
    resolveFirstRefresh?.([
      { id: "restaurant-new-1", name: "New Restaurant 1" },
      { id: "restaurant-new-2", name: "New Restaurant 2" },
    ]);
    for (let index = 0; index < 5 && collection.snapshot.phase !== "idle"; index += 1) {
      await Promise.resolve();
    }
    expect(collection.read().items[0]?.name).toBe("New Restaurant 1");
    expect(collection.snapshot.revalidation).toEqual({
      source: "network",
      connectivity: "online",
      stale: false,
      revalidatedAt: 2_000,
    });
    expect(mounted.plan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        freshness: { source: "network", connectivity: "online", stale: false },
      },
    });

    connectivity.set("offline");
    await collection.revalidate();
    expect(requests).toEqual(["refresh"]);
    now = 3_000;
    connectivity.set("online");
    for (let index = 0; index < 5 && requests.length < 2; index += 1) {
      await Promise.resolve();
    }
    expect(requests).toEqual(["refresh", "refresh"]);
    for (let index = 0; index < 5 && collection.snapshot.phase !== "error"; index += 1) {
      await Promise.resolve();
    }
    expect(collection.snapshot.phase).toBe("error");
    expect(collection.snapshot.revalidation?.stale).toBe(true);
    expect(collection.read().items[0]?.name).toBe("New Restaurant 1");

    collection.dispose();
    connectivity.set("offline");
    connectivity.set("online");
    await Promise.resolve();
    expect(requests).toHaveLength(2);
    mounted.dispose();
    viewModel.dispose();
  });

  it("diffs authoritative refreshes and merges retained optimistic fields by identity", async () => {
    type Item = {
      id: string;
      name: string;
      version: number;
      optimistic?: boolean | undefined;
    };
    let refreshCount = 0;
    const collection = createRuntimeCursorCollection<Item>({
      id: "reconciled-restaurants",
      pageSize: 3,
      reconciliation: {
        identity: (item) => item.id,
        equals: (retained, authoritative) =>
          retained.name === authoritative.name &&
          retained.version === authoritative.version,
        merge: ({ retained, authoritative }) => retained.optimistic
          ? {
              ...authoritative,
              name: retained.name,
              optimistic: true,
            }
          : authoritative,
        retainRemoved: (item) => item.optimistic === true,
        order: "authoritative",
      },
      load: async ({ operation, limit }) => {
        if (operation !== "refresh") {
          return {
            items: [
              { id: "restaurant-1", name: "Restaurant 1", version: 1 },
              {
                id: "restaurant-2",
                name: "Local Restaurant 2",
                version: 1,
                optimistic: true,
              },
              {
                id: "restaurant-3",
                name: "Pending Restaurant 3",
                version: 1,
                optimistic: true,
              },
            ],
            pageInfo: { limit, hasMore: false },
          };
        }
        refreshCount += 1;
        if (refreshCount > 1) {
          return {
            items: [
              { id: "restaurant-4", name: "Restaurant 4", version: 1 },
              { id: "restaurant-4", name: "Duplicate 4", version: 1 },
            ],
            pageInfo: { limit, hasMore: false },
          };
        }
        return {
          items: [
            { id: "restaurant-2", name: "Server Restaurant 2", version: 2 },
            { id: "restaurant-1", name: "Restaurant 1", version: 1 },
            { id: "restaurant-4", name: "Restaurant 4", version: 1 },
          ],
          pageInfo: { limit, hasMore: false },
        };
      },
    });
    await collection.loadInitial();
    collection.setScrollAnchor({
      collectionId: "reconciled-restaurants",
      itemIdentity: 'entity:string:"restaurant-2"',
      logicalIndex: 1,
    });
    await collection.refresh();
    expect(collection.read().items).toEqual([
      {
        id: "restaurant-2",
        name: "Local Restaurant 2",
        version: 2,
        optimistic: true,
      },
      { id: "restaurant-1", name: "Restaurant 1", version: 1 },
      { id: "restaurant-4", name: "Restaurant 4", version: 1 },
      {
        id: "restaurant-3",
        name: "Pending Restaurant 3",
        version: 1,
        optimistic: true,
      },
    ]);
    expect(collection.snapshot.reconciliation).toEqual({
      added: ["restaurant-4"],
      updated: ["restaurant-2"],
      unchanged: ["restaurant-1"],
      removed: ["restaurant-3"],
      retainedRemoved: ["restaurant-3"],
    });
    expect(collection.snapshot.restorationAnchor).toMatchObject({
      itemIdentity: 'entity:string:"restaurant-2"',
      logicalIndex: 0,
    });

    const application = compile(`app ReconciledCollections
component ReconciledList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items { text item.name }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "ReconciledList");
    if (!surface) throw new Error("missing reconciled collection surface");
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const plan = createRendererPlan(viewModel.snapshot, {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    });
    expect(plan.nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        reconciliation: {
          added: 1,
          updated: 1,
          unchanged: 1,
          removed: 1,
          retainedRemoved: 1,
        },
      },
    });
    const retained = collection.read().items;
    await expect(collection.refresh()).rejects.toBeInstanceOf(
      RuntimeCollectionReconciliationError,
    );
    expect(collection.read().items).toEqual(retained);
    expect(collection.snapshot.phase).toBe("error");
    viewModel.dispose();
    collection.dispose();
  });

  it("queues optimistic collection mutations offline and replays them in order", async () => {
    type Item = { id: string; name: string; optimistic?: boolean | undefined };
    type Command = { id: string; name: string };
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const persisted = new Map<string, string>();
    const storage = {
      read: async (key: string) => persisted.get(key),
      write: async (key: string, value: string) => { persisted.set(key, value); },
      remove: async (key: string) => { persisted.delete(key); },
    };
    const collection = createRuntimeCursorCollection<Item>({
      id: "optimistic-restaurants",
      pageSize: 2,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({
        items: [{ id: "restaurant-0", name: "Restaurant 0" }],
        pageInfo: { limit, hasMore: false },
      }),
    });
    await collection.loadInitial();
    let nextId = 0;
    const executions: Array<{ id: string; mutationId: string; attempt: number }> = [];
    const policy = {
      apply: (items: readonly Item[], command: Command) => [
        ...items,
        { ...command, optimistic: true },
      ],
      commit: (
        items: readonly Item[],
        command: Command,
        result: { id: string; name: string },
      ) => items.map((item) =>
        item.id === command.id ? { ...result, optimistic: false } : item),
      rollback: (items: readonly Item[], command: Command) =>
        items.filter((item) => item.id !== command.id),
    };
    const queue = createRuntimeCollectionMutationQueue<
      Item,
      Command,
      { id: string; name: string }
    >({
      collection,
      connectivity,
      persistence: storage,
      codec: {
        encode: (command) => ({ ...command }),
        decode: (value) => {
          if (typeof value !== "object" || value === null ||
            typeof (value as { id?: unknown }).id !== "string" ||
            typeof (value as { name?: unknown }).name !== "string") {
            throw new Error("invalid mutation command");
          }
          return value as Command;
        },
      },
      id: () => `mutation-${++nextId}`,
      clock: () => 1_000 + nextId,
      policy,
      execute: async (command, context) => {
        executions.push({ id: command.id, ...context });
        if (command.id === "restaurant-2" && context.attempt === 1) {
          throw new Error("temporarily unavailable");
        }
        return { id: command.id, name: `Server ${command.name}` };
      },
    });
    const first = await queue.enqueue({ id: "restaurant-1", name: "Local 1" });
    const second = await queue.enqueue({ id: "restaurant-2", name: "Local 2" });
    expect(collection.read().items).toEqual([
      { id: "restaurant-0", name: "Restaurant 0" },
      { id: "restaurant-1", name: "Local 1", optimistic: true },
      { id: "restaurant-2", name: "Local 2", optimistic: true },
    ]);
    expect(queue.snapshot).toEqual({ pending: 2, replaying: false, queueMode: "running" });
    expect(executions).toEqual([]);
    await expect(queue.discard(second.id)).rejects.toBeInstanceOf(
      RuntimeCollectionMutationQueueError,
    );
    const storedQueue = await loadRuntimeCollectionMutationCheckpoint(
      storage,
      "optimistic-restaurants",
      {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
    );
    expect(storedQueue?.entries.map((entry) => entry.id)).toEqual([
      first.id,
      second.id,
    ]);
    const restoredCollection = createRuntimeCursorCollection<Item>({
      id: "optimistic-restaurants",
      pageSize: 2,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({
        items: [{ id: "restaurant-0", name: "Restaurant 0" }],
        pageInfo: { limit, hasMore: false },
      }),
    });
    await restoredCollection.loadInitial();
    const restoredQueue = createRuntimeCollectionMutationQueue({
      collection: restoredCollection,
      connectivity,
      persistence: storage,
      codec: {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
      policy,
      execute: async (command: Command) => ({ id: command.id, name: command.name }),
      checkpoint: storedQueue,
    });
    expect(restoredCollection.read().items).toEqual(collection.read().items);
    expect(restoredQueue.snapshot).toEqual({
      pending: 2,
      replaying: false,
      queueMode: "running",
    });
    restoredQueue.dispose();
    restoredCollection.dispose();

    const application = compile(`app OptimisticCollections
component OptimisticList(pageData: object { items: list<object { id: string name: string }> }) {
  repeat item in pageData.items { text item.name }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "OptimisticList");
    if (!surface) throw new Error("missing optimistic collection surface");
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { pageData: collection },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    expect(createRendererPlan(viewModel.snapshot, planOptions).nodes[0]).toMatchObject({
      kind: "collection",
      continuation: { optimism: { pending: 2, replaying: false } },
    });

    connectivity.set("online");
    for (let index = 0; index < 10 && queue.snapshot.failedMutationId === undefined; index += 1) {
      await Promise.resolve();
    }
    expect(executions).toEqual([
      { id: "restaurant-1", mutationId: "mutation-1", attempt: 1 },
      { id: "restaurant-2", mutationId: "mutation-2", attempt: 1 },
    ]);
    expect(queue.snapshot).toEqual({
      pending: 1,
      replaying: false,
      queueMode: "running",
      failedMutationId: "mutation-2",
      failureKind: "retryable",
    });
    expect(createRendererPlan(viewModel.snapshot, planOptions).nodes[0]).toMatchObject({
      kind: "collection",
      continuation: {
        optimism: {
          pending: 1,
          replaying: false,
          failedMutationId: "mutation-2",
          failureKind: "retryable",
        },
      },
    });
    expect(collection.read().items).toEqual([
      { id: "restaurant-0", name: "Restaurant 0" },
      { id: "restaurant-1", name: "Server Local 1", optimistic: false },
      { id: "restaurant-2", name: "Local 2", optimistic: true },
    ]);

    await queue.retry();
    expect(executions.at(-1)).toEqual({
      id: "restaurant-2",
      mutationId: "mutation-2",
      attempt: 2,
    });
    expect(queue.snapshot).toEqual({ pending: 0, replaying: false, queueMode: "running" });
    expect(collection.read().items.at(-1)).toEqual({
      id: "restaurant-2",
      name: "Server Local 2",
      optimistic: false,
    });
    expect(persisted.has("slopmissle.collection.mutations.v1:optimistic-restaurants")).toBe(false);

    connectivity.set("offline");
    const third = await queue.enqueue({ id: "restaurant-3", name: "Local 3" });
    expect(collection.read().items.at(-1)?.id).toBe("restaurant-3");
    await queue.discard(third.id);
    expect(collection.read().items.some((item) => item.id === "restaurant-3")).toBe(false);
    expect(queue.snapshot.pending).toBe(0);
    queue.dispose();
    collection.dispose();
    viewModel.dispose();
  });

  it("classifies mutation conflicts and resolves them by merge, overwrite, or discard", async () => {
    type Item = {
      id: string;
      name: string;
      version: number;
      optimistic?: boolean | undefined;
    };
    type Command = {
      id: string;
      name: string;
      previousName: string;
      baseVersion: number;
    };
    type Conflict = { authoritative: Item };
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const collection = createRuntimeCursorCollection<Item>({
      id: "conflicting-restaurants",
      pageSize: 3,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({
        items: [
          { id: "restaurant-1", name: "Original 1", version: 1 },
          { id: "restaurant-2", name: "Original 2", version: 1 },
          { id: "restaurant-3", name: "Original 3", version: 1 },
        ],
        pageInfo: { limit, hasMore: false },
      }),
    });
    await collection.loadInitial();
    let nextId = 0;
    const executions: Array<{
      id: string;
      attempt: number;
      resolution?: "overwrite" | "merge" | undefined;
      name: string;
      baseVersion: number;
    }> = [];
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item, Conflict>({
      collection,
      connectivity,
      persistence: {
        read: async (key) => persisted.get(key),
        write: async (key, value) => { persisted.set(key, value); },
        remove: async (key) => { persisted.delete(key); },
      },
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `conflict-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => items.map((item) => item.id === command.id
          ? { ...item, name: command.name, optimistic: true }
          : item),
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
        rollback: (items, command) => items.map((item) => item.id === command.id
          ? {
              ...item,
              name: command.previousName,
              version: command.baseVersion,
              optimistic: false,
            }
          : item),
      },
      failurePolicy: {
        classify: (error) => {
          const record = error as { status?: number; authoritative?: Item };
          if (record.status === 409 && record.authoritative !== undefined) {
            return {
              kind: "conflict",
              conflict: { authoritative: record.authoritative },
              message: "server version changed",
            };
          }
          if (record.status === 422) {
            return { kind: "permanent", message: "change is not accepted" };
          }
          return { kind: "retryable", message: "transport unavailable" };
        },
        merge: ({ items, command, conflict }) => {
          const mergedCommand = {
            ...command,
            name: `${conflict.authoritative.name} + ${command.name}`,
            previousName: conflict.authoritative.name,
            baseVersion: conflict.authoritative.version,
          };
          return {
            command: mergedCommand,
            items: items.map((item) => item.id === command.id
              ? { ...conflict.authoritative, name: mergedCommand.name, optimistic: true }
              : item),
          };
        },
      },
      execute: async (command, context) => {
        executions.push({
          id: command.id,
          attempt: context.attempt,
          ...(context.resolution === undefined ? {} : { resolution: context.resolution }),
          name: command.name,
          baseVersion: command.baseVersion,
        });
        if (command.id === "restaurant-1" && context.resolution !== "merge") {
          throw {
            status: 409,
            authoritative: { id: command.id, name: "Server 1", version: 2 },
          };
        }
        if (command.id === "restaurant-2" && context.resolution !== "overwrite") {
          throw {
            status: 409,
            authoritative: { id: command.id, name: "Server 2", version: 4 },
          };
        }
        if (command.id === "restaurant-3") throw { status: 422 };
        return { id: command.id, name: command.name, version: command.baseVersion + 1 };
      },
    });
    const first = await queue.enqueue({
      id: "restaurant-1",
      name: "Local 1",
      previousName: "Original 1",
      baseVersion: 1,
    });
    const second = await queue.enqueue({
      id: "restaurant-2",
      name: "Local 2",
      previousName: "Original 2",
      baseVersion: 1,
    });
    const third = await queue.enqueue({
      id: "restaurant-3",
      name: "Invalid 3",
      previousName: "Original 3",
      baseVersion: 1,
    });

    await expect(queue.flush()).rejects.toMatchObject({ status: 409 });
    expect(queue.snapshot).toEqual({
      pending: 3,
      replaying: false,
      queueMode: "running",
      failedMutationId: first.id,
      failureKind: "conflict",
    });
    expect(queue.conflict).toEqual({
      mutationId: first.id,
      command: {
        id: "restaurant-1",
        name: "Local 1",
        previousName: "Original 1",
        baseVersion: 1,
      },
      conflict: {
        authoritative: { id: "restaurant-1", name: "Server 1", version: 2 },
      },
      message: "server version changed",
    });
    await expect(queue.retry()).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);

    await expect(queue.merge(first.id)).rejects.toMatchObject({ status: 409 });
    expect(executions.at(-2)).toMatchObject({
      id: "restaurant-1",
      resolution: "merge",
      name: "Server 1 + Local 1",
      baseVersion: 2,
    });
    expect(queue.snapshot).toMatchObject({
      pending: 2,
      failedMutationId: second.id,
      failureKind: "conflict",
    });
    expect(collection.read().items[0]).toEqual({
      id: "restaurant-1",
      name: "Server 1 + Local 1",
      version: 3,
      optimistic: false,
    });

    connectivity.set("offline");
    await queue.overwrite(second.id);
    const resolvedCheckpoint = await loadRuntimeCollectionMutationCheckpoint(
      {
        read: async (key) => persisted.get(key),
        write: async (key, value) => { persisted.set(key, value); },
        remove: async (key) => { persisted.delete(key); },
      },
      "conflicting-restaurants",
      {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
    );
    expect(resolvedCheckpoint?.entries[0]).toMatchObject({
      id: second.id,
      resolution: "overwrite",
    });
    connectivity.set("online");
    await expect(queue.flush()).rejects.toMatchObject({ status: 422 });
    expect(executions.at(-2)).toMatchObject({
      id: "restaurant-2",
      resolution: "overwrite",
      name: "Local 2",
    });
    expect(queue.snapshot).toMatchObject({
      pending: 1,
      failedMutationId: third.id,
      failureKind: "permanent",
    });
    expect(queue.conflict).toBeUndefined();
    await expect(queue.overwrite(third.id)).rejects.toBeInstanceOf(
      RuntimeCollectionMutationQueueError,
    );
    await expect(queue.retry()).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);
    await queue.discard(third.id);
    expect(queue.snapshot).toEqual({ pending: 0, replaying: false, queueMode: "running" });
    expect(collection.read().items[2]).toEqual({
      id: "restaurant-3",
      name: "Original 3",
      version: 1,
      optimistic: false,
    });
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("schedules durable retries and dead-letters exhausted or permanent mutations", async () => {
    type Item = { id: string; name: string; optimistic?: boolean | undefined };
    type Command = { id: string; name: string; failure: "retryable" | "permanent" | "none" };
    let now = 1_000;
    const scheduled: Array<{
      request: { collectionId: string; mutationId: string; runAt: number };
      fire: () => Promise<void>;
      cancelled: boolean;
    }> = [];
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const storage = {
      read: async (key: string) => persisted.get(key),
      write: async (key: string, value: string) => { persisted.set(key, value); },
      remove: async (key: string) => { persisted.delete(key); },
    };
    const collection = createRuntimeCursorCollection<Item>({
      id: "retrying-restaurants",
      pageSize: 3,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({
        items: [],
        pageInfo: { limit, hasMore: false },
      }),
    });
    await collection.loadInitial();
    let nextId = 0;
    let allowRedrive = false;
    const executions: Array<{ id: string; attempt: number }> = [];
    const scheduler = {
      schedule: (
        request: { collectionId: string; mutationId: string; runAt: number },
        fire: () => Promise<void>,
      ) => {
        const task = { request, fire, cancelled: false };
        scheduled.push(task);
        return { cancel: () => { task.cancelled = true; } };
      },
    };
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection,
      connectivity,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      clock: () => now,
      id: () => `scheduled-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, {
          id: command.id,
          name: command.name,
          optimistic: true,
        }],
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      failurePolicy: {
        classify: (error) => (error as { permanent?: boolean }).permanent
          ? { kind: "permanent", message: "invalid command" }
          : { kind: "retryable", message: "temporarily unavailable" },
      },
      retryPolicy: {
        maxAttempts: 2,
        delayMs: ({ attempt }) => attempt * 100,
        scheduler,
      },
      execute: async (command, context) => {
        executions.push({ id: command.id, attempt: context.attempt });
        if (command.failure === "permanent") throw { permanent: true };
        if (command.failure === "retryable" && !allowRedrive) throw new Error("offline");
        return { id: command.id, name: `Server ${command.name}` };
      },
    });
    const retryable = await queue.enqueue({
      id: "restaurant-1",
      name: "Retry me",
      failure: "retryable",
    });
    const permanent = await queue.enqueue({
      id: "restaurant-2",
      name: "Reject me",
      failure: "permanent",
    });
    await queue.enqueue({
      id: "restaurant-3",
      name: "Keep me",
      failure: "none",
    });

    await queue.flush();
    expect(queue.snapshot).toEqual({
      pending: 3,
      replaying: false,
      queueMode: "running",
      failedMutationId: retryable.id,
      failureKind: "retryable",
      nextRetryAt: 1_100,
      deadLetters: 0,
    });
    expect(scheduled[0]?.request).toEqual({
      collectionId: "retrying-restaurants",
      mutationId: retryable.id,
      runAt: 1_100,
    });
    const scheduledCheckpoint = await loadRuntimeCollectionMutationCheckpoint(
      storage,
      "retrying-restaurants",
      {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
    );
    expect(scheduledCheckpoint?.entries[0]).toMatchObject({
      id: retryable.id,
      attempts: 1,
      retryAt: 1_100,
    });
    const restoredCollection = createRuntimeCursorCollection<Item>({
      id: "retrying-restaurants",
      pageSize: 3,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await restoredCollection.loadInitial();
    const restoredQueue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection: restoredCollection,
      connectivity,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      clock: () => now,
      checkpoint: scheduledCheckpoint,
      policy: {
        apply: (items, command) => [...items, {
          id: command.id,
          name: command.name,
          optimistic: true,
        }],
      },
      retryPolicy: {
        maxAttempts: 2,
        delayMs: ({ attempt }) => attempt * 100,
        scheduler,
      },
      execute: async (command) => ({ id: command.id, name: command.name }),
    });
    expect(restoredQueue.snapshot.nextRetryAt).toBe(1_100);
    expect(scheduled[1]?.request.mutationId).toBe(retryable.id);
    restoredQueue.dispose();
    restoredCollection.dispose();
    expect(scheduled[1]?.cancelled).toBe(true);

    now = 1_100;
    await scheduled[0]!.fire();
    expect(executions).toEqual([
      { id: "restaurant-1", attempt: 1 },
      { id: "restaurant-1", attempt: 2 },
      { id: "restaurant-2", attempt: 1 },
      { id: "restaurant-3", attempt: 1 },
    ]);
    expect(queue.snapshot).toEqual({
      pending: 0,
      replaying: false,
      queueMode: "running",
      deadLetters: 2,
    });
    expect(queue.deadLetters.map((deadLetter) => ({
      id: deadLetter.entry.id,
      reason: deadLetter.reason,
    }))).toEqual([
      { id: retryable.id, reason: "retry-exhausted" },
      { id: permanent.id, reason: "permanent" },
    ]);
    expect(collection.read().items).toEqual([
      { id: "restaurant-3", name: "Server Keep me", optimistic: false },
    ]);

    allowRedrive = true;
    await queue.redrive(retryable.id);
    expect(queue.snapshot).toEqual({
      pending: 1,
      replaying: false,
      queueMode: "running",
      deadLetters: 1,
    });
    expect(queue.entries[0]).toMatchObject({ id: retryable.id, attempts: 0 });
    await queue.flush();
    expect(executions.at(-1)).toEqual({ id: "restaurant-1", attempt: 1 });
    await queue.removeDeadLetter(permanent.id);
    expect(queue.snapshot).toEqual({
      pending: 0,
      replaying: false,
      queueMode: "running",
      deadLetters: 0,
    });
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("compacts pending commands and executes dependency graphs causally", async () => {
    type Item = { id: string; value: string; optimistic?: boolean | undefined };
    type Command = { kind: "create" | "set"; id: string; value: string };
    const persisted = new Map<string, string>();
    const storage = {
      read: async (key: string) => persisted.get(key),
      write: async (key: string, value: string) => { persisted.set(key, value); },
      remove: async (key: string) => { persisted.delete(key); },
    };
    const offline = createRuntimeMutableConnectivitySource("offline");
    const collection = createRuntimeCursorCollection<Item>({
      id: "compacted-commands",
      pageSize: 5,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({
        items: [{ id: "restaurant-1", value: "Original" }],
        pageInfo: { limit, hasMore: false },
      }),
    });
    await collection.loadInitial();
    let nextId = 0;
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection,
      connectivity: offline,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `compact-${++nextId}`,
      policy: {
        apply: (items, command) => command.kind === "create"
          ? [...items, { id: command.id, value: command.value, optimistic: true }]
          : items.map((item) => item.id === command.id
            ? { ...item, value: command.value, optimistic: true }
            : item),
      },
      compaction: {
        key: (command) => command.kind === "set" ? `set:${command.id}` : undefined,
        compact: ({ items, incoming }) => ({
          command: incoming,
          items: items.map((item) => item.id === incoming.id
            ? { ...item, value: incoming.value, optimistic: true }
            : item),
        }),
      },
      execute: async (command) => ({ id: command.id, value: command.value }),
    });
    const prerequisite = await queue.enqueue({
      kind: "create",
      id: "category-1",
      value: "Category",
    });
    const retained = await queue.enqueue({
      kind: "set",
      id: "restaurant-1",
      value: "Local 1",
    }, { dependsOn: [prerequisite.id] });
    const compacted = await queue.enqueue({
      kind: "set",
      id: "restaurant-1",
      value: "Local 2",
    }, { dependsOn: [prerequisite.id] });
    expect(compacted.id).toBe(retained.id);
    expect(queue.entries).toHaveLength(2);
    expect(queue.entries[1]).toMatchObject({
      id: retained.id,
      command: { value: "Local 2" },
      dependsOn: [prerequisite.id],
      compactedCount: 2,
    });
    expect(collection.read().items.find((item) => item.id === "restaurant-1")?.value)
      .toBe("Local 2");
    await expect(queue.enqueue({
      kind: "create",
      id: "invalid",
      value: "Invalid",
    }, { dependsOn: ["missing"] })).rejects.toBeInstanceOf(
      RuntimeCollectionMutationQueueError,
    );
    const compactedCheckpoint = await loadRuntimeCollectionMutationCheckpoint(
      storage,
      "compacted-commands",
      {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
    );
    expect(compactedCheckpoint?.entries[1]).toMatchObject({
      id: retained.id,
      compactedCount: 2,
      dependsOn: [prerequisite.id],
      command: { value: "Local 2" },
    });
    const dependent = await queue.enqueue(
      { kind: "create", id: "dependent", value: "Dependent" },
      { dependsOn: [retained.id] },
    );
    const cycleSafe = await queue.enqueue(
      { kind: "set", id: "restaurant-1", value: "Local 3" },
      { dependsOn: [dependent.id] },
    );
    expect(cycleSafe.id).not.toBe(retained.id);
    expect(cycleSafe.dependsOn).toEqual([dependent.id]);
    expect(queue.entries).toHaveLength(4);
    queue.dispose();
    collection.dispose();

    const online = createRuntimeMutableConnectivitySource("online");
    const causalCollection = createRuntimeCursorCollection<Item>({
      id: "causal-commands",
      pageSize: 5,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await causalCollection.loadInitial();
    expect(() => createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection: causalCollection,
      connectivity: online,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      checkpoint: {
        schemaVersion: 1,
        collectionId: "causal-commands",
        savedAt: 1,
        entries: [
          {
            id: "cycle-a",
            command: { kind: "create", id: "cycle-a", value: "A" },
            enqueuedAt: 1,
            attempts: 0,
            dependsOn: ["cycle-b"],
          },
          {
            id: "cycle-b",
            command: { kind: "create", id: "cycle-b", value: "B" },
            enqueuedAt: 2,
            attempts: 0,
            dependsOn: ["cycle-a"],
          },
        ],
      },
      policy: { apply: (items) => items },
      execute: async (command) => ({ id: command.id, value: command.value }),
    })).toThrow(RuntimeCollectionMutationQueueError);
    const executions: string[] = [];
    const causalQueue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection: causalCollection,
      connectivity: online,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      autoReplay: false,
      checkpoint: {
        schemaVersion: 1,
        collectionId: "causal-commands",
        savedAt: 1,
        entries: [
          {
            id: "child",
            command: { kind: "create", id: "child", value: "Child" },
            enqueuedAt: 2,
            attempts: 0,
            dependsOn: ["parent"],
          },
          {
            id: "parent",
            command: { kind: "create", id: "parent", value: "Parent" },
            enqueuedAt: 1,
            attempts: 0,
          },
        ],
      },
      policy: {
        apply: (items, command) => [...items, {
          id: command.id,
          value: command.value,
          optimistic: true,
        }],
      },
      execute: async (command) => {
        executions.push(command.id);
        return { id: command.id, value: command.value };
      },
    });
    await causalQueue.flush();
    expect(executions).toEqual(["parent", "child"]);
    expect(causalQueue.entries).toHaveLength(0);
    causalQueue.dispose();
    causalCollection.dispose();

    const terminalCollection = createRuntimeCursorCollection<Item>({
      id: "terminal-dependencies",
      pageSize: 5,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await terminalCollection.loadInitial();
    let terminalId = 0;
    const terminalExecutions: string[] = [];
    const terminalQueue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection: terminalCollection,
      connectivity: online,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `terminal-${++terminalId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, {
          id: command.id,
          value: command.value,
          optimistic: true,
        }],
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      failurePolicy: {
        classify: () => ({ kind: "permanent", message: "parent rejected" }),
      },
      retryPolicy: {
        maxAttempts: 1,
        delayMs: () => 0,
        scheduler: {
          schedule: () => ({ cancel: () => undefined }),
        },
      },
      execute: async (command) => {
        terminalExecutions.push(command.id);
        if (command.id === "parent") throw new Error("rejected");
        return { id: command.id, value: command.value };
      },
    });
    const parent = await terminalQueue.enqueue({ kind: "create", id: "parent", value: "P" });
    const child = await terminalQueue.enqueue(
      { kind: "create", id: "child", value: "C" },
      { dependsOn: [parent.id] },
    );
    await terminalQueue.enqueue(
      { kind: "create", id: "grandchild", value: "G" },
      { dependsOn: [child.id] },
    );
    await terminalQueue.enqueue({ kind: "create", id: "independent", value: "I" });
    await terminalQueue.flush();
    expect(terminalExecutions).toEqual(["parent", "independent"]);
    expect(terminalQueue.deadLetters.map((deadLetter) => ({
      id: deadLetter.entry.command.id,
      reason: deadLetter.reason,
    }))).toEqual([
      { id: "parent", reason: "permanent" },
      { id: "child", reason: "dependency-failed" },
      { id: "grandchild", reason: "dependency-failed" },
    ]);
    expect(terminalCollection.read().items.map((item) => item.id)).toEqual(["independent"]);
    terminalQueue.dispose();
    terminalCollection.dispose();
  });

  it("batch replays independent commands and preserves partial acknowledgements", async () => {
    type Item = { id: string; value: string; optimistic?: boolean | undefined };
    type Command = { id: string; value: string };
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const storage = {
      read: async (key: string) => persisted.get(key),
      write: async (key: string, value: string) => { persisted.set(key, value); },
      remove: async (key: string) => { persisted.delete(key); },
    };
    const collection = createRuntimeCursorCollection<Item>({
      id: "batched-mutations",
      pageSize: 6,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await collection.loadInitial();
    let nextId = 0;
    let batchCall = 0;
    const dispatches: Array<Array<{ id: string; attempt: number }>> = [];
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item, { version: number }>({
      collection,
      connectivity,
      persistence: storage,
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `batch-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, {
          id: command.id,
          value: command.value,
          optimistic: true,
        }],
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      failurePolicy: {
        classify: (error) => (error as { status?: number }).status === 409
          ? { kind: "conflict", conflict: { version: 2 } }
          : { kind: "retryable" },
      },
      batch: {
        maxSize: 3,
        execute: async (requests) => {
          batchCall += 1;
          dispatches.push(requests.map((request) => ({
            id: request.command.id,
            attempt: request.attempt,
          })));
          if (batchCall === 1) {
            return {
              acknowledgements: [requests[0]!, requests[2]!].map((request) => ({
                mutationId: request.mutationId,
                result: {
                  id: request.command.id,
                  value: `Server ${request.command.value}`,
                },
              })),
            };
          }
          if (batchCall === 3) {
            return {
              acknowledgements: [{
                mutationId: requests[0]!.mutationId,
                result: {
                  id: requests[0]!.command.id,
                  value: `Server ${requests[0]!.command.value}`,
                },
              }],
              failure: {
                mutationId: requests[1]!.mutationId,
                error: { status: 409 },
              },
            };
          }
          return {
            acknowledgements: requests.map((request) => ({
              mutationId: request.mutationId,
              result: {
                id: request.command.id,
                value: `Server ${request.command.value}`,
              },
            })),
          };
        },
      },
      execute: async (command) => ({ id: command.id, value: command.value }),
    });
    const first = await queue.enqueue({ id: "a", value: "A" });
    const second = await queue.enqueue({ id: "b", value: "B" });
    await queue.enqueue({ id: "c", value: "C" }, { dependsOn: [first.id] });
    await queue.enqueue({ id: "d", value: "D" });

    await expect(queue.flush()).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);
    expect(dispatches[0]).toEqual([
      { id: "a", attempt: 1 },
      { id: "b", attempt: 1 },
      { id: "d", attempt: 1 },
    ]);
    expect(queue.snapshot).toEqual({
      pending: 2,
      replaying: false,
      queueMode: "running",
      failedMutationId: second.id,
      failureKind: "retryable",
    });
    expect(queue.entries.map((entry) => ({
      id: entry.command.id,
      attempt: entry.attempts,
      dependencies: entry.dependsOn,
    }))).toEqual([
      { id: "b", attempt: 1, dependencies: undefined },
      { id: "c", attempt: 0, dependencies: undefined },
    ]);
    expect(collection.read().items.map((item) => ({
      id: item.id,
      value: item.value,
      optimistic: item.optimistic,
    }))).toEqual([
      { id: "a", value: "Server A", optimistic: false },
      { id: "b", value: "B", optimistic: true },
      { id: "c", value: "C", optimistic: true },
      { id: "d", value: "Server D", optimistic: false },
    ]);
    const partialCheckpoint = await loadRuntimeCollectionMutationCheckpoint(
      storage,
      "batched-mutations",
      {
        encode: (command: Command) => command,
        decode: (value) => value as Command,
      },
    );
    expect(partialCheckpoint?.entries.map((entry) => ({
      id: entry.command.id,
      attempts: entry.attempts,
      dependsOn: entry.dependsOn,
    }))).toEqual([
      { id: "b", attempts: 1, dependsOn: undefined },
      { id: "c", attempts: 0, dependsOn: undefined },
    ]);

    await queue.retry();
    expect(dispatches[1]).toEqual([
      { id: "b", attempt: 2 },
      { id: "c", attempt: 1 },
    ]);
    expect(queue.snapshot).toEqual({ pending: 0, replaying: false, queueMode: "running" });

    await queue.enqueue({ id: "e", value: "E" });
    const conflicted = await queue.enqueue({ id: "f", value: "F" });
    await expect(queue.flush()).rejects.toMatchObject({ status: 409 });
    expect(queue.snapshot).toEqual({
      pending: 1,
      replaying: false,
      queueMode: "running",
      failedMutationId: conflicted.id,
      failureKind: "conflict",
    });
    expect(collection.read().items.find((item) => item.id === "e")).toEqual({
      id: "e",
      value: "Server E",
      optimistic: false,
    });
    await queue.discard(conflicted.id);
    expect(queue.snapshot).toEqual({ pending: 0, replaying: false, queueMode: "running" });
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("runs bounded mutation partitions concurrently with isolated failure ownership", async () => {
    type Item = { id: string; account: string; value: string; optimistic?: boolean | undefined };
    type Command = { id: string; account: string; value: string };
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const collection = createRuntimeCursorCollection<Item>({
      id: "partitioned-mutations",
      pageSize: 6,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await collection.loadInitial();
    let nextId = 0;
    let active = 0;
    let maximumActive = 0;
    const dispatches: Array<{
      account: string;
      requests: Array<{
        mutationId: string;
        command: Command;
        attempt: number;
        resolution?: "overwrite" | "merge" | undefined;
      }>;
      resolve(result: {
        acknowledgements: Array<{ mutationId: string; result: Item }>;
        failure?: { mutationId: string; error: unknown } | undefined;
      }): void;
    }> = [];
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item, { version: number }>({
      collection,
      connectivity,
      persistence: {
        read: async (key) => persisted.get(key),
        write: async (key, value) => { persisted.set(key, value); },
        remove: async (key) => { persisted.delete(key); },
      },
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `partition-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, { ...command, optimistic: true }],
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      failurePolicy: {
        classify: (error) => (error as { status?: number }).status === 409
          ? { kind: "conflict", conflict: { version: 2 } }
          : { kind: "retryable" },
      },
      batch: {
        maxSize: 3,
        execute: (requests) => new Promise((resolve) => {
          active += 1;
          maximumActive = Math.max(maximumActive, active);
          const account = requests[0]!.command.account;
          dispatches.push({
            account,
            requests: requests.map((request) => ({
              mutationId: request.mutationId,
              command: request.command,
              attempt: request.attempt,
              ...(request.resolution === undefined
                ? {}
                : { resolution: request.resolution }),
            })),
            resolve: (result) => {
              active -= 1;
              resolve(result);
            },
          });
        }),
      },
      partition: {
        key: (command) => command.account,
        maxConcurrent: 2,
      },
      execute: async (command) => ({ ...command }),
    });
    const accountA = await queue.enqueue({ id: "a-1", account: "a", value: "A1" });
    await queue.enqueue({ id: "a-2", account: "a", value: "A2" });
    const accountB = await queue.enqueue({ id: "b-1", account: "b", value: "B1" });
    await queue.enqueue(
      { id: "c-1", account: "c", value: "C1" },
      { dependsOn: [accountB.id] },
    );

    const flushing = queue.flush();
    for (let index = 0; index < 10 && dispatches.length < 2; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches.map((dispatch) => dispatch.account)).toEqual(["a", "b"]);
    expect(dispatches[0]?.requests.map((request) => request.command.id)).toEqual(["a-1", "a-2"]);
    expect(maximumActive).toBe(2);
    expect(queue.snapshot).toMatchObject({
      pending: 4,
      replaying: true,
      blockedPartitions: 0,
      inFlightPartitions: 2,
    });
    const aRequests = dispatches[0]!.requests;
    dispatches[0]!.resolve({
      acknowledgements: [{
        mutationId: aRequests[1]!.mutationId,
        result: { ...aRequests[1]!.command },
      }],
      failure: { mutationId: aRequests[0]!.mutationId, error: { status: 409 } },
    });
    const bRequest = dispatches[1]!.requests[0]!;
    dispatches[1]!.resolve({
      acknowledgements: [{ mutationId: bRequest.mutationId, result: { ...bRequest.command } }],
    });
    for (let index = 0; index < 100 && dispatches.length < 3; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches[2]?.account).toBe("c");
    expect(dispatches[2]?.requests[0]?.command.id).toBe("c-1");
    const cRequest = dispatches[2]!.requests[0]!;
    dispatches[2]!.resolve({
      acknowledgements: [{ mutationId: cRequest.mutationId, result: { ...cRequest.command } }],
    });
    await flushing;

    expect(queue.snapshot).toEqual({
      pending: 1,
      replaying: false,
      queueMode: "running",
      failedMutationId: accountA.id,
      failureKind: "conflict",
      blockedPartitions: 1,
      inFlightPartitions: 0,
    });
    expect(queue.entries[0]).toMatchObject({
      id: accountA.id,
      partition: "a",
      attempts: 1,
    });
    expect(queue.getConflict(accountA.id)).toMatchObject({
      mutationId: accountA.id,
      command: { id: "a-1", account: "a" },
      conflict: { version: 2 },
    });
    expect(collection.read().items.map((item) => ({
      id: item.id,
      optimistic: item.optimistic,
    }))).toEqual([
      { id: "a-1", optimistic: true },
      { id: "a-2", optimistic: false },
      { id: "b-1", optimistic: false },
      { id: "c-1", optimistic: false },
    ]);

    const overwriting = queue.overwrite(accountA.id);
    for (let index = 0; index < 10 && dispatches.length < 4; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches[3]?.requests[0]).toMatchObject({
      command: { id: "a-1" },
      attempt: 2,
      resolution: "overwrite",
    });
    const overwriteRequest = dispatches[3]!.requests[0]!;
    dispatches[3]!.resolve({
      acknowledgements: [{
        mutationId: overwriteRequest.mutationId,
        result: { ...overwriteRequest.command },
      }],
    });
    await overwriting;
    expect(queue.snapshot).toEqual({
      pending: 0,
      replaying: false,
      queueMode: "running",
      blockedPartitions: 0,
      inFlightPartitions: 0,
    });
    expect(maximumActive).toBe(2);
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("applies queue backpressure and schedules hot partitions fairly", async () => {
    type Item = { id: string; account: string; value: string; optimistic?: boolean | undefined };
    type Command = { id: string; account: string; value: string };
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const collection = createRuntimeCursorCollection<Item>({
      id: "fair-mutations",
      pageSize: 4,
      maxRetainedItems: 10,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await collection.loadInitial();
    let nextId = 0;
    let active = 0;
    let maximumActive = 0;
    const dispatches: Array<{
      account: string;
      request: {
        mutationId: string;
        command: Command;
        attempt: number;
      };
      resolve(): void;
    }> = [];
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection,
      connectivity,
      persistence: {
        read: async (key) => persisted.get(key),
        write: async (key, value) => { persisted.set(key, value); },
        remove: async (key) => { persisted.delete(key); },
      },
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `fair-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, { ...command, optimistic: true }],
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
      },
      batch: {
        maxSize: 1,
        execute: (requests) => new Promise((resolve) => {
          active += 1;
          maximumActive = Math.max(maximumActive, active);
          const request = requests[0]!;
          dispatches.push({
            account: request.command.account,
            request: {
              mutationId: request.mutationId,
              command: request.command,
              attempt: request.attempt,
            },
            resolve: () => {
              active -= 1;
              resolve({
                acknowledgements: [{
                  mutationId: request.mutationId,
                  result: { ...request.command },
                }],
              });
            },
          });
        }),
      },
      partition: {
        key: (command) => command.account,
        maxConcurrent: 1,
      },
      admission: {
        maxPending: 3,
        maxPendingPerPartition: 2,
        fairness: "round-robin",
      },
      execute: async (command) => ({ ...command }),
    });
    await queue.enqueue({ id: "a-1", account: "a", value: "A1" });
    await queue.enqueue({ id: "a-2", account: "a", value: "A2" });
    const partitionRejected = queue.enqueue({ id: "a-3", account: "a", value: "A3" });
    await expect(partitionRejected).rejects.toBeInstanceOf(
      RuntimeCollectionMutationAdmissionError,
    );
    await expect(partitionRejected).rejects.toMatchObject({ scope: "partition", limit: 2 });
    await queue.enqueue({ id: "b-1", account: "b", value: "B1" });
    await expect(queue.enqueue({ id: "c-1", account: "c", value: "C1" }))
      .rejects.toMatchObject({ scope: "queue", limit: 3 });
    expect(queue.snapshot).toMatchObject({
      pending: 3,
      admissionAvailable: 0,
      saturatedPartitions: 1,
      rejectedAdmissions: 2,
    });

    const flushing = queue.flush();
    for (let index = 0; index < 50 && dispatches.length < 1; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches[0]?.account).toBe("a");
    expect(queue.snapshot).toMatchObject({
      replaying: true,
      inFlightPartitions: 1,
      admissionAvailable: 0,
    });
    dispatches[0]!.resolve();
    for (let index = 0; index < 100 && dispatches.length < 2; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches[1]?.account).toBe("b");
    dispatches[1]!.resolve();
    for (let index = 0; index < 100 && dispatches.length < 3; index += 1) {
      await Promise.resolve();
    }
    expect(dispatches[2]?.account).toBe("a");
    dispatches[2]!.resolve();
    await flushing;

    expect(maximumActive).toBe(1);
    expect(queue.snapshot).toEqual({
      pending: 0,
      replaying: false,
      queueMode: "running",
      blockedPartitions: 0,
      inFlightPartitions: 0,
      admissionAvailable: 3,
      saturatedPartitions: 0,
      rejectedAdmissions: 2,
    });
    expect(collection.read().items.map((item) => item.id)).toEqual(["a-1", "a-2", "b-1"]);
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("pauses admission and replay and drains into maintenance deterministically", async () => {
    type Item = { id: string; account: string; optimistic?: boolean | undefined };
    type Command = { id: string; account: string };
    const connectivity = createRuntimeMutableConnectivitySource("online");
    const persisted = new Map<string, string>();
    const collection = createRuntimeCursorCollection<Item>({
      id: "operated-mutations",
      pageSize: 4,
      load: async ({ limit }) => ({ items: [], pageInfo: { limit, hasMore: false } }),
    });
    await collection.loadInitial();
    let nextId = 0;
    const dispatches: Array<{
      request: { mutationId: string; command: Command };
      resolve(): void;
    }> = [];
    const queue = createRuntimeCollectionMutationQueue<Item, Command, Item>({
      collection,
      connectivity,
      persistence: {
        read: async (key) => persisted.get(key),
        write: async (key, value) => { persisted.set(key, value); },
        remove: async (key) => { persisted.delete(key); },
      },
      codec: {
        encode: (command) => command,
        decode: (value) => value as Command,
      },
      id: () => `operated-${++nextId}`,
      autoReplay: false,
      policy: {
        apply: (items, command) => [...items, { ...command, optimistic: true }],
        commit: (items, command, result) => items.map((item) => item.id === command.id
          ? { ...result, optimistic: false }
          : item),
      },
      batch: {
        maxSize: 1,
        execute: (requests) => new Promise((resolve) => {
          const request = requests[0]!;
          dispatches.push({
            request: { mutationId: request.mutationId, command: request.command },
            resolve: () => resolve({
              acknowledgements: [{
                mutationId: request.mutationId,
                result: { ...request.command },
              }],
            }),
          });
        }),
      },
      partition: {
        key: (command) => command.account,
        maxConcurrent: 2,
      },
      execute: async (command) => ({ ...command }),
    });
    await queue.enqueue({ id: "a", account: "a" });
    await queue.enqueue({ id: "b", account: "b" });
    await queue.enqueue({ id: "c", account: "c" });

    const initialFlush = queue.flush();
    for (let index = 0; index < 50 && dispatches.length < 2; index += 1) {
      await Promise.resolve();
    }
    const pausing = queue.pauseReplay();
    expect(queue.mode).toBe("replay-paused");
    expect(queue.snapshot).toMatchObject({
      queueMode: "replay-paused",
      replaying: true,
      inFlightPartitions: 2,
    });
    dispatches[0]!.resolve();
    dispatches[1]!.resolve();
    await Promise.all([initialFlush, pausing]);
    expect(dispatches).toHaveLength(2);
    expect(queue.snapshot).toMatchObject({ pending: 1, replaying: false });

    await queue.enqueue({ id: "d", account: "d" });
    queue.pauseAdmission();
    expect(queue.mode).toBe("maintenance");
    await expect(queue.enqueue({ id: "blocked", account: "x" }))
      .rejects.toMatchObject({
        mode: "maintenance",
        name: "RuntimeCollectionMutationOperationalError",
      });
    queue.resume();
    expect(queue.mode).toBe("running");
    const resumedFlush = queue.flush();
    for (let index = 0; index < 50 && dispatches.length < 4; index += 1) {
      await Promise.resolve();
    }
    dispatches[2]!.resolve();
    dispatches[3]!.resolve();
    await resumedFlush;

    await queue.enqueue({ id: "e", account: "e" });
    await queue.enqueue({ id: "f", account: "f" });
    const draining = queue.drain();
    expect(queue.mode).toBe("draining");
    expect(queue.snapshot.queueMode).toBe("draining");
    await expect(queue.enqueue({ id: "also-blocked", account: "x" }))
      .rejects.toBeInstanceOf(RuntimeCollectionMutationOperationalError);
    for (let index = 0; index < 50 && dispatches.length < 6; index += 1) {
      await Promise.resolve();
    }
    dispatches[4]!.resolve();
    dispatches[5]!.resolve();
    await expect(draining).resolves.toEqual({
      complete: true,
      pending: 0,
      blockedPartitions: 0,
      deadLetters: 0,
    });
    expect(queue.snapshot).toMatchObject({
      pending: 0,
      replaying: false,
      queueMode: "maintenance",
      inFlightPartitions: 0,
    });
    queue.resume();
    expect(queue.mode).toBe("running");
    expect(persisted.size).toBe(0);
    queue.dispose();
    collection.dispose();
  });

  it("lowers reactive UI into renderer plans and executes one host contract", async () => {
    const application = compile(`app RendererExample
entity Restaurant { active: boolean required }
mutation SetRestaurantActive(id: string, active: boolean) {
  transaction { update Restaurant by id { active: active } }
}
action ToggleRestaurantActive { invokes SetRestaurantActive }
component RestaurantToggle(id: string, active: boolean) {
  stack vertical gap 4 {
    text id
    when active { text "Active" } else { text "Inactive" }
    button "Toggle" {
      dispatch ToggleRestaurantActive(id: id, active: not active)
    }
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RestaurantToggle");
    if (!surface) throw new Error("missing UI surface");
    const active = createRuntimeMutableReactiveValue(true);
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { id: "restaurant-1", active },
    });
    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const initialPlan = createRendererPlan(viewModel.snapshot, planOptions);
    expect(initialPlan.nodes).toMatchObject([{
      kind: "container",
      layout: { kind: "flex", direction: "vertical", gap: 4 },
    }]);
    const serialized = serializeRendererPlan(initialPlan);
    expect(parseRendererPlan(JSON.parse(serialized))).toEqual(initialPlan);
    expect(serialized).not.toMatch(/div|span|View|JSX|React|Preact|Expo|className/);

    const target = createInMemoryRendererTarget();
    const commands: string[] = [];
    const catalogTemplate = extendRendererStyleTemplate(
      semanticRendererStyleTemplate,
      {
        id: "example-component-catalog",
        name: "Example component catalog",
        entries: [{
          selector: {
            primitive: "control",
            recipe: "control",
            variant: "primary",
          },
          component: "Button",
          resolvedVariant: "default",
          tokenBindings: {
            "control.background": "color.primary",
            "control.foreground": "color.on-primary",
            "control.radius": "radius.medium",
            "control.spacing": "space.control",
          },
          properties: { size: "medium" },
        }],
      },
    );
    const mounted = mountReactiveRenderer(
      viewModel,
      planOptions,
      target,
      inMemoryRendererHost,
      {
        dispatch: (command) => commands.push(
          `${command.action}:${JSON.stringify(command.input)}`,
        ),
        navigate: (command) => commands.push(`navigate:${command.route}`),
      },
      catalogTemplate,
    );
    const driver = createInMemoryRendererConformanceDriver();
    await driver.invokeControl(target, 0);
    expect(commands).toEqual([
      'ToggleRestaurantActive:{"id":"restaurant-1","active":false}',
    ]);
    expect(JSON.stringify(snapshotInMemoryRenderer(target))).toContain("Active");
    expect(snapshotInMemoryRenderer(target)).toEqual(expect.objectContaining({
      phase: "mounted",
    }));
    const styledSnapshot = JSON.stringify(snapshotInMemoryRenderer(target));
    expect(styledSnapshot).toContain('"templateId":"example-component-catalog"');
    expect(styledSnapshot).toContain('"component":"Button"');
    expect(styledSnapshot).toContain('"role":"button"');
    const hostRevision = target.revision;
    active.set(false);
    expect(target.revision).toBe(hostRevision + 1);
    expect(JSON.stringify(snapshotInMemoryRenderer(target))).toContain("Inactive");
    expect(mounted.plan.revision).toBe(viewModel.snapshot.revision);
    mounted.dispose();
    mounted.dispose();
    expect(target.lifecycle).toEqual(["mount", "update", "unmount"]);
    viewModel.dispose();
  });

  it("enforces renderer capabilities and passes the reference conformance harness", async () => {
    const report = await assertRendererHostConformance(
      createInMemoryRendererConformanceDriver(),
    );
    expect(report.passed).toBe(true);
    expect(report.checks).toHaveLength(6);

    const target = createInMemoryRendererTarget();
    expect(() => mountRenderer({
      schemaVersion: 1,
      surfaceId: "grid.surface",
      surfaceName: "GridSurface",
      revision: 1,
      capabilities: ["grid-layout"],
      nodes: [],
    }, target, {
      ...inMemoryRendererHost,
      name: "incapable-host",
      capabilities: [],
    }, {
      dispatch: () => undefined,
      navigate: () => undefined,
    })).toThrow(RendererCapabilityError);

    expect(() => createRendererStyleTemplate({
      schemaVersion: 1,
      id: "duplicates",
      name: "Duplicate selectors",
      entries: [
        {
          selector: { primitive: "control", recipe: "control", variant: "primary" },
          component: "FirstButton",
          tokenBindings: {},
          properties: {},
        },
        {
          selector: { primitive: "control", recipe: "control", variant: "primary" },
          component: "SecondButton",
          tokenBindings: {},
          properties: {},
        },
      ],
    })).toThrow(RendererStyleTemplateError);
  });

  it("loads versioned template packages and proves their catalog contracts", async () => {
    const application = compile(`app TemplatePackageExample
entity Restaurant { active: boolean required }
mutation SetRestaurantActive(id: string, active: boolean) {
  transaction { update Restaurant by id { active: active } }
}
action ToggleRestaurantActive { invokes SetRestaurantActive }
component RestaurantToggle(id: string, active: boolean) {
  stack vertical { text id
    button "Toggle" {
      dispatch ToggleRestaurantActive(id: id, active: not active)
    }
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RestaurantToggle");
    if (!surface) throw new Error("missing renderer template surface");
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { id: "restaurant-1", active: true },
    });
    const plan = createRendererPlan(viewModel.snapshot, {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    });
    const colorRoles = new Set([
      "content.foreground",
      "control.background",
      "control.foreground",
    ]);
    const radiusRoles = new Set(["control.radius"]);
    const theme = {
      id: "template-package-theme",
      name: "TemplatePackageTheme",
      modes: ["light", "dark"],
      tokens: [
        "layout.spacing",
        "layout.alignment",
        "content.foreground",
        "content.typography",
        "control.background",
        "control.foreground",
        "control.radius",
        "control.spacing",
      ].map((role) => ({
        id: `token.${role}`,
        name: role,
        role,
        category: colorRoles.has(role)
          ? "color" as const
          : radiusRoles.has(role)
            ? "radius" as const
            : role === "content.typography"
              ? "typography" as const
              : role === "layout.alignment"
                ? "number" as const
                : "spacing" as const,
        values: [
          { mode: "light", value: colorRoles.has(role) ? "#111111" : role === "content.typography" ? "Inter" : 8 },
          { mode: "dark", value: colorRoles.has(role) ? "#f5f5f5" : role === "content.typography" ? "Inter" : 8 },
        ],
      })),
    };

    const shadcnReport = await assertRendererTemplateConformance(
      shadcnRendererTemplatePackage,
      {
        plan,
        theme,
        mode: "dark",
        platform: "dom",
        probes: [{
          name: "primary control recipe",
          run: ({ package_ }) => {
            if (!package_.catalog.some((entry) => entry.component === "Button")) {
              throw new Error("Button catalog entry is missing");
            }
          },
        }],
      },
    );
    expect(shadcnReport.passed).toBe(true);
    expect(shadcnReport.checks.map((check) => check.name)).toEqual([
      "manifest",
      "plan",
      "theme input",
      "compatibility",
      "theme",
      "recipe coverage",
      "reference host",
      "probe: primary control recipe",
    ]);
    expect((await assertRendererTemplateConformance(
      antDesignRendererTemplatePackage,
      { plan, theme, mode: "light", platform: "dom" },
    )).passed).toBe(true);

    const registry = createRendererTemplateRegistry();
    registry.register(shadcnRendererTemplatePackage);
    registry.register({ ...shadcnRendererTemplatePackage, version: "1.1.0" });
    registry.register(antDesignRendererTemplatePackage);
    expect(registry.get("shadcn")?.version).toBe("1.1.0");
    expect(registry.get("shadcn", "1.0.0")?.version).toBe("1.0.0");
    expect(registry.list()).toHaveLength(3);
    expect(() => registry.register(shadcnRendererTemplatePackage))
      .toThrow(RendererTemplatePackageError);

    const serialized = serializeRendererTemplatePackage(shadcnRendererTemplatePackage);
    expect(parseRendererTemplatePackage(JSON.parse(serialized)))
      .toEqual(shadcnRendererTemplatePackage);
    expect(assessRendererTemplateCompatibility(shadcnRendererTemplatePackage, {
      rendererContract: 1,
      uiIr: 1,
      rendererPlan: 1,
      platform: "native",
      hostCapabilities: inMemoryRendererHost.capabilities,
    })).toMatchObject({ compatible: false });
    expect(() => createRendererTemplatePackage({
      ...shadcnRendererTemplatePackage,
      catalog: shadcnRendererTemplatePackage.catalog.filter(
        (entry) => entry.component !== "Button",
      ),
    })).toThrow(RendererTemplatePackageError);
    viewModel.dispose();
  });

  it("mounts one renderer plan through React, Preact, and Expo native hosts", async () => {
    const application = compile(`app ReactDomExample
designToken LayoutSpacing {
  role "layout.spacing"
  category spacing
  light 8
  dark 8
}
designToken ContentForeground {
  role "content.foreground"
  category color
  light "#111111"
  dark "#f5f5f5"
}
designToken ContentTypography {
  role "content.typography"
  category typography
  light "Inter"
  dark "Inter"
}
designToken ControlBackground {
  role "control.background"
  category color
  light "#111111"
  dark "#f5f5f5"
}
designToken ControlForeground {
  role "control.foreground"
  category color
  light "#f5f5f5"
  dark "#111111"
}
designToken ControlRadius {
  role "control.radius"
  category radius
  light 6
  dark 6
}
designToken ControlSpacing {
  role "control.spacing"
  category spacing
  light 8
  dark 8
}
entity Restaurant { active: boolean required }
mutation SetRestaurantActive(id: string, active: boolean) {
  transaction { update Restaurant by id { active: active } }
}
action ToggleRestaurantActive { invokes SetRestaurantActive }
component RestaurantToggle(id: string, active: boolean) {
  stack vertical identity "ui.restaurant-toggle" gap 8 {
    text id identity "ui.restaurant-id"
    button "Toggle" identity "ui.restaurant-toggle-button" {
      dispatch ToggleRestaurantActive(id: id, active: not active)
    }
  }
}`);
    const ui = lowerToUi(application);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RestaurantToggle");
    const theme = ui.themes[0];
    if (!surface || !theme) throw new Error("missing React DOM UI artifacts");
    const active = createRuntimeMutableReactiveValue(true);
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { id: "restaurant-1", active },
    });
    const rendered: ReactNode[] = [];
    let unmounts = 0;
    const rootFactory: ReactDomRootFactory = {
      create: () => ({
        render: (node) => rendered.push(node),
        unmount: () => { unmounts += 1; },
      }),
    };
    const CatalogButton: ComponentType<Record<string, unknown>> = (props) =>
      createElement("button", props);
    const CatalogCard: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const CatalogForm: ComponentType<Record<string, unknown>> = (props) =>
      createElement("form", props);
    const shadcnCatalog = {
      Button: CatalogButton,
      Card: CatalogCard,
      FormCard: CatalogForm,
    };
    const actions: Array<{ action: string; input: Record<string, unknown> }> = [];
    const target = {};
    const mounted = mountReactDomRenderer(
      viewModel,
      {
        surfaceId: surface.id,
        surfaceName: surface.name,
        capabilities: ui.capabilities,
      },
      target,
      {
        dispatch: (command) => actions.push({
          action: command.action,
          input: command.input,
        }),
        navigate: () => undefined,
      },
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: shadcnCatalog,
        rootFactory,
      },
    );
    const markup = renderToStaticMarkup(rendered.at(-1));
    expect(markup).toContain("data-slopmissle-template=\"shadcn.styles\"");
    expect(markup).toContain(`data-slopmissle-id="${surface.id}.0"`);
    expect(markup).toContain('data-slopmissle-style-id="ui.restaurant-toggle"');
    expect(markup).toContain('data-slopmissle-style-id="ui.restaurant-toggle-button"');
    expect(markup).toContain('data-slopmissle-action-id="action.toggle-restaurant-active"');
    expect(markup).toContain("data-slopmissle-component=\"Button\"");
    expect(markup).toContain("aria-label=\"Toggle\"");
    expect(markup).toContain("role=\"button\"");
    expect(markup).toContain("--slopmissle-control-background:#f5f5f5");
    expect(markup).toContain("flex-direction:column");

    const findClick = (node: ReactNode): ((event: { preventDefault(): void }) => void) | undefined => {
      if (!isValidElement<{ onClick?: (event: { preventDefault(): void }) => void; children?: ReactNode }>(node)) {
        return undefined;
      }
      if (node.props.onClick) return node.props.onClick;
      const children = node.props.children;
      const values = Array.isArray(children) ? children : [children];
      for (const child of values) {
        const found = findClick(child);
        if (found) return found;
      }
      return undefined;
    };
    const firstClick = findClick(rendered.at(-1));
    if (!firstClick) throw new Error("missing React DOM control handler");
    firstClick({ preventDefault: () => undefined });
    await Promise.resolve();
    expect(actions).toEqual([{
      action: "ToggleRestaurantActive",
      input: { id: "restaurant-1", active: false },
    }]);

    const renderCount = rendered.length;
    active.set(false);
    expect(rendered).toHaveLength(renderCount + 1);
    const nextClick = findClick(rendered.at(-1));
    if (!nextClick) throw new Error("missing updated React DOM control handler");
    nextClick({ preventDefault: () => undefined });
    await Promise.resolve();
    expect(actions.at(-1)?.input).toEqual({ id: "restaurant-1", active: true });
    mounted.dispose();
    mounted.dispose();
    expect(unmounts).toBe(1);

    const navigationCommands: string[] = [];
    const navigation = {
      href: (command: { route: string; arguments: Record<string, unknown> }) =>
        `/${command.route}/${String(command.arguments.id)}`,
      navigate: (command: { route: string }) => {
        navigationCommands.push(command.route);
      },
    };
    const commandHandler = createReactDomCommandHandler({
      dispatch: () => undefined,
      navigation,
    });
    await commandHandler.navigate({
      kind: "navigation",
      route: "restaurants",
      arguments: { id: "restaurant-1" },
    });
    expect(navigationCommands).toEqual(["restaurants"]);

    const planOptions = {
      surfaceId: surface.id,
      surfaceName: surface.name,
      capabilities: ui.capabilities,
    };
    const server = renderReactDomViewModelToString(viewModel, planOptions, {
      package_: shadcnRendererTemplatePackage,
      theme,
      mode: "dark",
      catalog: shadcnCatalog,
      navigation,
    });
    expect(server.html).toContain("data-slopmissle-template=\"shadcn.styles\"");
    expect(server.html).toContain("--slopmissle-control-background:#f5f5f5");
    expect(parseReactDomHydrationMetadata(
      serializeReactDomHydrationMetadata(server.hydration),
    )).toEqual(server.hydration);

    const navigationPlan = structuredClone(server.plan);
    const rootNode = navigationPlan.nodes[0];
    if (rootNode?.kind !== "container") throw new Error("missing root container");
    const navigationControl = rootNode.children.find((node) => node.kind === "control");
    if (!navigationControl || navigationControl.kind !== "control") {
      throw new Error("missing navigation control");
    }
    navigationControl.command = {
      kind: "navigation",
      route: "restaurants",
      arguments: { id: "restaurant-1" },
    };
    navigationControl.presentation = {
      ...navigationControl.presentation,
      variant: "secondary",
    };
    navigationControl.accessibility = {
      ...navigationControl.accessibility,
      role: "link",
    };
    const navigationServer = renderReactDomPlanToString(navigationPlan, {
      package_: shadcnRendererTemplatePackage,
      theme,
      mode: "dark",
      catalog: shadcnCatalog,
      navigation,
      hydrationOptions: { identifierPrefix: "slopmissle-" },
    });
    expect(navigationServer.html).toContain("<a");
    expect(navigationServer.html).toContain("href=\"/restaurants/restaurant-1\"");
    expect(navigationServer.hydration.identifierPrefix).toBe("slopmissle-");

    const hydrated: ReactNode[] = [];
    let creates = 0;
    let hydrates = 0;
    let hydrationUnmounts = 0;
    const hydrationRootFactory: ReactDomRootFactory = {
      create: () => {
        creates += 1;
        return { render: () => undefined, unmount: () => undefined };
      },
      hydrate: (_target, node) => {
        hydrates += 1;
        hydrated.push(node);
        return {
          render: (next) => hydrated.push(next),
          unmount: () => { hydrationUnmounts += 1; },
        };
      },
    };
    const hydratedRenderer = hydrateReactDomRenderer(
      viewModel,
      planOptions,
      {},
      commandHandler,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: shadcnCatalog,
        navigation,
        rootFactory: hydrationRootFactory,
        metadata: server.hydration,
      },
    );
    expect({ creates, hydrates, renders: hydrated.length }).toEqual({
      creates: 0,
      hydrates: 1,
      renders: 1,
    });
    active.set(true);
    expect(hydrated).toHaveLength(2);
    hydratedRenderer.dispose();
    expect(hydrationUnmounts).toBe(1);

    expect(() => hydrateReactDomRenderer(
      viewModel,
      planOptions,
      {},
      commandHandler,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: shadcnCatalog,
        rootFactory: hydrationRootFactory,
        metadata: { ...server.hydration, planFingerprint: "different" },
      },
    )).toThrow(ReactDomHydrationError);
    expect(hydrates).toBe(1);

    const PreactCatalogButton: PreactComponentType<Record<string, unknown>> = (props) =>
      createPreactElement("button", props);
    const preactShadcnCatalog = {
      Button: PreactCatalogButton,
      Card: ((props: Record<string, unknown>) => createPreactElement("div", props)) as PreactComponentType<Record<string, unknown>>,
      FormCard: ((props: Record<string, unknown>) => createPreactElement("form", props)) as PreactComponentType<Record<string, unknown>>,
    };
    const preactRendered: PreactChild[] = [];
    let preactUnmounts = 0;
    const preactRootFactory: PreactDomRootFactory = {
      create: () => ({
        render: (node) => preactRendered.push(node),
        unmount: () => { preactUnmounts += 1; },
      }),
    };
    const preactActions: string[] = [];
    const preactCommands = createPreactDomCommandHandler({
      dispatch: (command) => { preactActions.push(command.action); },
      navigation,
    });
    const preactMounted = mountPreactDomRenderer(
      viewModel,
      planOptions,
      {},
      preactCommands,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: preactShadcnCatalog,
        navigation,
        rootFactory: preactRootFactory,
      },
    );
    const preactNode = preactRendered.at(-1);
    if (!isValidPreactElement(preactNode)) throw new Error("missing Preact root VNode");
    const preactMarkup = renderPreactToString(preactNode);
    expect(preactMarkup).toContain("data-slopmissle-template=\"shadcn.styles\"");
    expect(preactMarkup).toContain("data-slopmissle-component=\"Button\"");
    expect(preactMarkup).toContain('data-slopmissle-style-id="ui.restaurant-toggle-button"');
    expect(preactMarkup).toContain("--slopmissle-control-background:#f5f5f5");

    const findPreactClick = (
      node: PreactChild,
    ): ((event: { preventDefault(): void }) => void) | undefined => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = findPreactClick(child);
          if (found) return found;
        }
        return undefined;
      }
      if (!isValidPreactElement(node)) return undefined;
      const props = node.props as Record<string, unknown>;
      if (typeof props.onClick === "function") {
        return props.onClick as (event: { preventDefault(): void }) => void;
      }
      return findPreactClick(props.children as PreactChild);
    };
    const preactClick = findPreactClick(preactNode);
    if (!preactClick) throw new Error("missing Preact control handler");
    preactClick({ preventDefault: () => undefined });
    await Promise.resolve();
    expect(preactActions).toEqual(["ToggleRestaurantActive"]);
    preactMounted.dispose();
    expect(preactUnmounts).toBe(1);

    const preactServer = renderPreactDomViewModelToString(viewModel, planOptions, {
      package_: shadcnRendererTemplatePackage,
      theme,
      mode: "dark",
      catalog: preactShadcnCatalog,
      navigation,
    });
    expect(preactServer.html).toContain("data-slopmissle-template=\"shadcn.styles\"");
    expect(parsePreactDomHydrationMetadata(
      serializePreactDomHydrationMetadata(preactServer.hydration),
    )).toEqual(preactServer.hydration);
    const preactNavigationServer = renderPreactDomPlanToString(navigationPlan, {
      package_: shadcnRendererTemplatePackage,
      theme,
      mode: "dark",
      catalog: preactShadcnCatalog,
      navigation,
    });
    expect(preactNavigationServer.html).toContain("<a");
    expect(preactNavigationServer.html).toContain("href=\"/restaurants/restaurant-1\"");

    const preactHydrated: PreactChild[] = [];
    let preactCreates = 0;
    let preactHydrates = 0;
    const preactHydrationRootFactory: PreactDomRootFactory = {
      create: () => {
        preactCreates += 1;
        return { render: () => undefined, unmount: () => undefined };
      },
      hydrate: (_target, node) => {
        preactHydrates += 1;
        preactHydrated.push(node);
        return {
          render: (next) => preactHydrated.push(next),
          unmount: () => undefined,
        };
      },
    };
    const preactHydratedRenderer = hydratePreactDomRenderer(
      viewModel,
      planOptions,
      {},
      preactCommands,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: preactShadcnCatalog,
        navigation,
        rootFactory: preactHydrationRootFactory,
        metadata: preactServer.hydration,
      },
    );
    expect({ preactCreates, preactHydrates, renders: preactHydrated.length }).toEqual({
      preactCreates: 0,
      preactHydrates: 1,
      renders: 1,
    });
    active.set(false);
    expect(preactHydrated).toHaveLength(2);
    preactHydratedRenderer.dispose();
    expect(() => hydratePreactDomRenderer(
      viewModel,
      planOptions,
      {},
      preactCommands,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        catalog: preactShadcnCatalog,
        rootFactory: preactHydrationRootFactory,
        metadata: { ...preactServer.hydration, planFingerprint: "different" },
      },
    )).toThrow(PreactDomHydrationError);
    expect(preactHydrates).toBe(1);

    expect(() => createPreactDomRendererHost({ rootFactory: preactRootFactory }))
      .not.toThrow();
    expect(() => mountPreactDomRenderer(
      viewModel,
      planOptions,
      {},
      preactCommands,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        rootFactory: preactRootFactory,
      },
    )).toThrow(PreactDomCatalogError);
    const preactConformance = await assertRendererHostConformance(
      createPreactDomRendererConformanceDriver(),
    );
    expect(preactConformance).toMatchObject({ host: "preact-dom", passed: true });

    const NativeView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const NativeText: ComponentType<Record<string, unknown>> = (props) =>
      createElement("span", props);
    const NativePressable: ComponentType<Record<string, unknown>> = (props) =>
      createElement("button", props);
    const NativeScrollView: ComponentType<Record<string, unknown>> = (props) =>
      createElement("div", props);
    const nativePrimitives: ExpoNativePrimitives = {
      View: NativeView,
      Text: NativeText,
      Pressable: NativePressable,
      ScrollView: NativeScrollView,
    };
    const expoActions: string[] = [];
    const expoCommands = createExpoCommandHandler({
      dispatch: (command) => { expoActions.push(command.action); },
      navigation,
    });
    const safeArea = createExpoMutableValueSource({
      top: 47,
      right: 0,
      bottom: 34,
      left: 0,
    });
    const keyboard = createExpoMutableValueSource({ visible: false, height: 0 });
    const appearance = createExpoMutableValueSource<"light" | "dark" | null>("dark");
    const viewport = createExpoMutableValueSource({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    const environment = createExpoEnvironmentBridge({
      safeArea,
      keyboard,
      appearance,
      viewport,
    });
    const expoTarget = createExpoRendererTarget();
    const expoMounted = mountExpoRenderer(
      viewModel,
      planOptions,
      expoTarget,
      expoCommands,
      {
        package_: expoNativeRendererTemplatePackage,
        theme,
        mode: "dark",
        primitives: nativePrimitives,
        environment,
      },
    );
    expect(expoTarget.getSnapshot()).toMatchObject({ phase: "mounted", revision: 1 });
    const expoRoot = expoTarget.getSnapshot().nodes[0];
    if (!isValidElement<Record<string, unknown>>(expoRoot)) {
      throw new Error("missing Expo native root");
    }
    expect(expoRoot.props.style).toMatchObject({ flexDirection: "column", gap: 8 });

    const findExpoPressable = (
      node: ReactNode,
    ): ReactElement<Record<string, unknown>> | undefined => {
      if (Array.isArray(node)) {
        for (const child of node) {
          const found = findExpoPressable(child);
          if (found) return found;
        }
        return undefined;
      }
      if (!isValidElement<Record<string, unknown>>(node)) return undefined;
      if (typeof node.props.onPress === "function") return node;
      return findExpoPressable(node.props.children as ReactNode);
    };
    const expoPressable = findExpoPressable(expoRoot);
    if (!expoPressable) throw new Error("missing Expo native control");
    expect(expoPressable.props).toMatchObject({
      accessibilityRole: "button",
      accessibilityLabel: "Toggle",
      style: {
        backgroundColor: "#f5f5f5",
        color: "#111111",
        borderRadius: 6,
        padding: 8,
      },
    });
    (expoPressable.props.onPress as () => void)();
    await Promise.resolve();
    expect(expoActions).toEqual(["ToggleRestaurantActive"]);

    const environmentRevision = environment.getSnapshot().revision;
    keyboard.set({ visible: true, height: 312 });
    expect(environment.getSnapshot()).toMatchObject({
      revision: environmentRevision + 1,
      keyboard: { visible: true, height: 312 },
    });
    expect(resolveExpoEnvironmentFrameStyle(environment.getSnapshot())).toEqual({
      flex: 1,
      paddingTop: 47,
      paddingRight: 0,
      paddingBottom: 312,
      paddingLeft: 0,
    });
    expect(resolveExpoEnvironmentFrameStyle(environment.getSnapshot(), {
      safeAreaEdges: ["top", "bottom"],
      keyboardAvoidance: "none",
    })).toEqual({
      flex: 1,
      paddingTop: 47,
      paddingRight: 0,
      paddingBottom: 34,
      paddingLeft: 0,
    });

    const appearanceRevision = expoTarget.getSnapshot().revision;
    appearance.set("light");
    expect(expoTarget.getSnapshot().revision).toBe(appearanceRevision + 1);
    const lightPressable = findExpoPressable(expoTarget.getSnapshot().nodes);
    expect(lightPressable?.props.style).toMatchObject({
      backgroundColor: "#111111",
      color: "#f5f5f5",
    });

    const expoRevision = expoTarget.getSnapshot().revision;
    active.set(true);
    expect(expoTarget.getSnapshot().revision).toBe(expoRevision + 1);
    const ExpoRoot = createExpoRendererRootComponent(expoTarget, {
      environment,
      primitives: nativePrimitives,
    });
    expect(ExpoRoot.displayName).toBe("SlopmissleExpoRendererRoot");
    let registeredExpoRoot: ComponentType<Record<string, unknown>> | undefined;
    expect(registerExpoRendererRoot(
      (component) => { registeredExpoRoot = component; },
      expoTarget,
      {
        environment,
        primitives: nativePrimitives,
      },
    )).toBe(registeredExpoRoot);

    const breakpoints = { mobile: 0, tablet: 600, desktop: 1024 };
    const gridNodes = structuredClone(surface.nodes);
    const gridNode = gridNodes[0];
    if (gridNode?.kind !== "container") throw new Error("missing Expo grid root");
    gridNode.layout = {
      kind: "grid",
      columns: 2,
      gap: 8,
      responsiveColumns: [
        { breakpoint: "mobile", columns: 1 },
        { breakpoint: "tablet", columns: 2 },
        { breakpoint: "desktop", columns: 4 },
      ],
    };
    if (gridNode.layout.kind !== "grid") throw new Error("missing Expo grid layout");
    const gridLayout = gridNode.layout;
    expect(resolveExpoResponsiveGrid(
      gridLayout,
      environment.getSnapshot().viewport,
      breakpoints,
    )).toEqual({ columns: 1, breakpoint: "mobile" });
    expect(() => resolveExpoResponsiveGrid(
      {
        ...gridLayout,
        responsiveColumns: [{ breakpoint: "unknown", columns: 3 }],
      },
      environment.getSnapshot().viewport,
      breakpoints,
    )).toThrow(ExpoResponsiveLayoutError);

    const gridViewModel = createRuntimeReactiveViewModel(gridNodes, {
      roots: { id: "restaurant-1", active },
    });
    const gridTarget = createExpoRendererTarget();
    expect(createExpoRendererHost({
      primitives: nativePrimitives,
      environment,
      breakpoints,
    }).capabilities).toContain("grid-layout");
    const gridMounted = mountExpoRenderer(
      gridViewModel,
      {
        ...planOptions,
        surfaceId: `${planOptions.surfaceId}.grid`,
        surfaceName: `${planOptions.surfaceName}Grid`,
        capabilities: [...new Set([...planOptions.capabilities, "grid-layout" as const])],
      },
      gridTarget,
      expoCommands,
      {
        package_: expoNativeRendererTemplatePackage,
        theme,
        mode: "light",
        primitives: nativePrimitives,
        environment,
        breakpoints,
      },
    );
    const gridRows = (): ReactNode[] => {
      const root = gridTarget.getSnapshot().nodes[0];
      if (!isValidElement<Record<string, unknown>>(root)) {
        throw new Error("missing responsive Expo grid");
      }
      const children = root.props.children as ReactNode;
      return (Array.isArray(children) ? children : [children]).filter(
        (child) => child !== null && child !== undefined,
      );
    };
    expect(gridRows()).toHaveLength(2);
    const mobileGridRevision = gridTarget.getSnapshot().revision;
    viewport.set({ width: 1200, height: 820, scale: 2, fontScale: 1 });
    expect(gridTarget.getSnapshot().revision).toBe(mobileGridRevision + 1);
    expect(gridRows()).toHaveLength(1);
    const desktopRow = gridRows()[0];
    if (!isValidElement<Record<string, unknown>>(desktopRow)) {
      throw new Error("missing responsive Expo grid row");
    }
    expect(desktopRow.props.style).toMatchObject({ flexDirection: "row", gap: 8 });
    expect(desktopRow.props.children).toHaveLength(4);
    gridMounted.dispose();
    gridViewModel.dispose();

    const currentExpoPlan = expoMounted.plan;
    expoMounted.update(currentExpoPlan);
    expoMounted.updateTheme({ theme, mode: "dark" });
    expoMounted.unmount();
    expect(expoTarget.getSnapshot()).toMatchObject({ phase: "unmounted", nodes: [] });
    const disposedTargetRevision = expoTarget.getSnapshot().revision;
    appearance.set("dark");
    expect(expoTarget.getSnapshot().revision).toBe(disposedTargetRevision);
    environment.dispose();
    expect(() => createExpoEnvironmentBridge({
      safeArea: createExpoMutableValueSource({ top: -1, right: 0, bottom: 0, left: 0 }),
      keyboard,
      appearance,
      viewport,
    })).toThrow(RangeError);

    expect(() => mountExpoRenderer(
      viewModel,
      planOptions,
      createExpoRendererTarget(),
      expoCommands,
      {
        package_: shadcnRendererTemplatePackage,
        theme,
        mode: "dark",
        primitives: nativePrimitives,
        catalog: { Button: NativePressable },
      },
    )).toThrow(RendererTemplatePackageError);
    const expoHost = createExpoRendererHost({ primitives: nativePrimitives });
    expect(expoHost.capabilities).toContain("forms");
    expect(expoHost.capabilities).not.toContain("grid-layout");
    expect(() => mountRenderer(
      {
        ...server.plan,
        capabilities: [...server.plan.capabilities, "grid-layout"],
      },
      createExpoRendererTarget(),
      expoHost,
      expoCommands,
      expoNativeRendererTemplatePackage.styleTemplate,
      { theme, mode: "dark" },
    )).toThrow(RendererCapabilityError);
    expect((await assertRendererTemplateConformance(
      expoNativeRendererTemplatePackage,
      { plan: server.plan, theme, mode: "dark", platform: "native" },
    )).passed).toBe(true);
    const expoConformance = await assertRendererHostConformance(
      createExpoRendererConformanceDriver(nativePrimitives),
    );
    expect(expoConformance).toMatchObject({ host: "expo-native", passed: true });

    expect(() => assertReactDomTemplateCatalog(shadcnRendererTemplatePackage, {}))
      .toThrow(ReactDomCatalogError);
    const bareHost = createReactDomRendererHost({ rootFactory });
    expect(bareHost.name).toBe("react-dom");
    const conformance = await assertRendererHostConformance(
      createReactDomRendererConformanceDriver(),
    );
    expect(conformance.passed).toBe(true);
    viewModel.dispose();
  });

  it("provides stable cache keys, freshness, and retained data on refresh failure", async () => {
    expect(runtimeQueryCacheKey("Search", { b: 2, a: [true, null] }))
      .toBe(runtimeQueryCacheKey("Search", { a: [true, null], b: 2 }));
    expect(() => runtimeQueryCacheKey("Search", { missing: undefined }))
      .toThrow("undefined");

    let time = 10;
    let loads = 0;
    const cache = createRuntimeQueryCache({
      defaultStaleTimeMs: 5,
      now: () => time,
    });
    const load = async () => ({ version: ++loads });
    expect(await cache.read("Search", {}, load)).toEqual({ version: 1 });
    time = 14;
    expect(await cache.read("Search", {}, load)).toEqual({ version: 1 });
    time = 16;
    expect(await cache.read("Search", {}, load)).toEqual({ version: 2 });
    await expect(cache.read("Search", {}, async () => {
      throw new Error("offline");
    }, { force: true })).rejects.toThrow("offline");
    expect(cache.peek<{ version: number }>("Search", {})).toMatchObject({
      status: "error",
      stale: true,
      data: { version: 2 },
      error: expect.any(Error),
    });

    let finishOldRead!: (value: string) => void;
    let raceLoads = 0;
    const raceCache = createRuntimeQueryCache();
    const raceLoader = async (): Promise<string> => {
      raceLoads += 1;
      if (raceLoads === 1) {
        return new Promise((resolve) => {
          finishOldRead = resolve;
        });
      }
      return "fresh";
    };
    const oldRead = raceCache.read("Search", {}, raceLoader);
    await Promise.resolve();
    const stop = raceCache.subscribe("Search", {}, () => {});
    const refresh = raceCache.invalidateQuery("Search", { refetchActive: true });
    finishOldRead("old");
    expect(await oldRead).toBe("old");
    await refresh;
    expect(raceLoads).toBe(2);
    expect(raceCache.peek<string>("Search", {})).toMatchObject({
      status: "ready",
      stale: false,
      data: "fresh",
    });
    stop();

    const optimisticCache = createRuntimeQueryCache();
    await optimisticCache.read("Search", {}, async () => "baseline");
    const firstTransaction = optimisticCache.beginOptimisticTransaction();
    firstTransaction.update<string>("Search", {}, () => "first");
    expect(optimisticCache.peek<string>("Search", {})).toMatchObject({
      data: "first",
      optimistic: true,
    });
    const conflictingTransaction = optimisticCache.beginOptimisticTransaction();
    expect(() => conflictingTransaction.update<string>(
      "Search",
      {},
      () => "second",
    )).toThrow(RuntimeOptimisticCacheConflictError);
    conflictingTransaction.rollback();
    firstTransaction.rollback();
    expect(optimisticCache.peek<string>("Search", {})).toMatchObject({
      data: "baseline",
      optimistic: false,
    });
  });

  it("pumps validated subscription events through cache invalidation with cursor recovery", async () => {
    let queryRequests = 0;
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => {
        queryRequests += 1;
        return new Response(JSON.stringify({
          ok: true,
          result: {
            items: [{
              id: "restaurant-1",
              name: `Bistro ${queryRequests}`,
              capacity: 20,
              active: true,
              groupName: "Downtown",
              groupCount: 1,
            }],
            pageInfo: { limit: 20, offset: 0, hasMore: false },
          },
        }), { status: 200, headers: { "content-type": "application/json" } });
      },
    });
    const cached = createExampleCachedClient(remote);
    const input = { search: "pizza" };
    const unsubscribe = cached.queries.SearchRestaurants.subscribe(input, () => {});
    await cached.queries.SearchRestaurants.fetch(input);

    const requests: Array<{ events: readonly string[]; cursor?: string }> = [];
    let openings = 0;
    let secondHandled!: () => void;
    const handled = new Promise<void>((resolve) => {
      secondHandled = resolve;
    });
    const source: RuntimeSubscriptionSource = {
      open: async function* (request) {
        openings += 1;
        requests.push({
          events: request.events,
          ...(request.cursor ? { cursor: request.cursor } : {}),
        });
        if (openings === 1) {
          yield {
            name: "RestaurantActiveChanged",
            payload: { id: "restaurant-1", active: false },
            cursor: "event-1",
          };
          throw new Error("connection lost");
        }
        yield {
          name: "RestaurantActiveChanged",
          payload: { id: "restaurant-1", active: true },
          cursor: "event-2",
        };
        secondHandled();
        await new Promise<void>((resolve) => {
          if (request.signal.aborted) resolve();
          else request.signal.addEventListener("abort", () => resolve(), { once: true });
        });
      },
    };
    const pump = createExampleEventPump(cached, source, {
      wait: async () => {},
      maxReconnectAttempts: 2,
    });
    pump.start();
    await handled;
    expect(queryRequests).toBe(3);
    expect(requests).toEqual([
      { events: ["RestaurantActiveChanged"] },
      { events: ["RestaurantActiveChanged"], cursor: "event-1" },
    ]);
    expect(pump.snapshot).toMatchObject({
      phase: "connected",
      reconnectAttempts: 0,
      cursor: "event-2",
    });
    expect(await pump.health()).toEqual({ status: "healthy" });
    await pump.drain();
    expect(pump.snapshot.phase).toBe("stopped");
    unsubscribe();
  });

  it("restarts an event pump after it has stopped", async () => {
    let openings = 0;
    const source: RuntimeSubscriptionSource = {
      open(request) {
        openings += 1;
        return (async function* () {
          if (!request.signal.aborted) {
            await new Promise<void>((resolve) => {
              request.signal.addEventListener("abort", () => resolve(), {
                once: true,
              });
            });
          }
        })();
      },
    };
    const pump = createRuntimeEventPump(source, ["Changed"], async () => {});

    pump.start();
    expect(openings).toBe(1);
    await pump.stop();
    expect(pump.snapshot.phase).toBe("stopped");

    pump.start();
    expect(openings).toBe(2);
    await pump.stop();
    expect(pump.snapshot.phase).toBe("stopped");
  });

  it("rejects malformed subscription payloads before cache dispatch", async () => {
    const remote = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => {
        throw new Error("unexpected query");
      },
    });
    const cached = createExampleCachedClient(remote);
    const source: RuntimeSubscriptionSource = {
      open: async function* () {
        yield {
          name: "RestaurantActiveChanged",
          payload: { id: 123, active: "no" },
          cursor: "invalid-event",
        };
      },
    };
    const pump = createExampleEventPump(cached, source, {
      maxReconnectAttempts: 0,
    });
    pump.start();
    await pump.completion();
    expect(pump.snapshot.phase).toBe("failed");
    expect(pump.snapshot.cursor).toBeUndefined();
    expect(pump.snapshot.error).toBeInstanceOf(RuntimeSubscriptionError);
    expect(pump.snapshot.error).toMatchObject({
      code: "invalid_payload",
      event: "RestaurantActiveChanged",
    });
  });

  it("exposes stable remote errors, response validation, and cancellation", async () => {
    const remoteErrorClient = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => new Response(JSON.stringify({
        ok: false,
        error: {
          code: "overloaded",
          message: "Try later",
          issues: [{ path: "/limit", code: "type", expected: "integer" }],
        },
      }), {
        status: 429,
        headers: {
          "content-type": "application/json",
          "x-correlation-id": "remote-correlation",
        },
      }),
    });
    const remoteError = await remoteErrorClient.queries.SearchRestaurants({})
      .catch((error: unknown) => error);
    expect(remoteError).toBeInstanceOf(HttpJsonResponseError);
    expect(remoteError).toMatchObject({
      status: 429,
      code: "overloaded",
      correlationId: "remote-correlation",
      issues: [{ path: "/limit" }],
    });

    const invalidResponseClient = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => new Response(JSON.stringify({
        ok: true,
        result: { items: "invalid" },
      }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    });
    await expect(
      invalidResponseClient.queries.SearchRestaurants({}),
    ).rejects.toMatchObject({ code: "invalid_result" });

    const malformedResponseClient = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async () => new Response("not-json", { status: 200 }),
    });
    await expect(
      malformedResponseClient.queries.SearchRestaurants({}),
    ).rejects.toMatchObject({
      status: 200,
      code: "invalid_json_response",
    });

    const abort = new AbortController();
    abort.abort(new Error("client cancelled"));
    const cancelledClient = createExampleClient({
      baseUrl: "http://client.test",
      fetch: async (request) => {
        expect(request.signal.aborted).toBe(true);
        throw request.signal.reason;
      },
    });
    await expect(
      cancelledClient.queries.SearchRestaurants({}, { signal: abort.signal }),
    ).rejects.toThrow("client cancelled");
  });

  it("rejects calls to undeclared integration operations", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
integration NotificationGateway {
  operation notify
}
job NotifyRestaurantSubscribers {
  handler "notifyRestaurantSubscribers"
  call NotificationGateway.missing
  retries 1
  backoff fixed
}
workflow RestaurantStatusPropagation {
  on RestaurantActiveChanged
  steps NotifyRestaurantSubscribers
  failure halt
}
deployment ProductionRuntime {
  environment production
  bind NotificationGateway using "NOTIFICATION_ENDPOINT"
}`;

    expect(() => compile(invalid)).toThrow("UNKNOWN_INTEGRATION_OPERATION");
  });

  it("rejects integrations without deployment bindings", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
event RestaurantActiveChanged {
  id: string required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
  emit RestaurantActiveChanged {
    id from id
  }
}
integration NotificationGateway {
  operation notify
}
job NotifyRestaurantSubscribers {
  handler "notifyRestaurantSubscribers"
  call NotificationGateway.notify
  retries 1
  backoff fixed
}
workflow RestaurantStatusPropagation {
  on RestaurantActiveChanged
  steps NotifyRestaurantSubscribers
  failure halt
}`;

    expect(() => compile(invalid)).toThrow("UNBOUND_INTEGRATION");
  });

  it("rejects non-contiguous workflow step order in canonical IR", () => {
    const ir = parseIr({
      schemaVersion: 1,
      root: "app.bistro",
      nodes: [
        { id: "app.bistro", kind: "application", name: "Bistro" },
        {
          id: "event.changed",
          kind: "event",
          name: "Changed",
          fields: [],
        },
        {
          id: "workflow.propagate",
          kind: "workflow",
          name: "Propagate",
          failurePolicy: "continue",
        },
        {
          id: "job.first",
          kind: "job",
          name: "First",
          handler: "first",
          execution: "background",
          retry: { retries: 1, backoff: "fixed" },
        },
        {
          id: "job.second",
          kind: "job",
          name: "Second",
          handler: "second",
          execution: "background",
          retry: { retries: 1, backoff: "fixed" },
        },
      ],
      edges: [
        { kind: "contains", from: "app.bistro", to: "event.changed" },
        { kind: "contains", from: "app.bistro", to: "workflow.propagate" },
        { kind: "contains", from: "app.bistro", to: "job.first" },
        { kind: "contains", from: "app.bistro", to: "job.second" },
        {
          kind: "triggeredBy",
          from: "workflow.propagate",
          to: "event.changed",
        },
        {
          kind: "schedules",
          from: "workflow.propagate",
          to: "job.first",
          order: 0,
        },
        {
          kind: "schedules",
          from: "workflow.propagate",
          to: "job.second",
          order: 2,
        },
      ],
    });

    expect(analyze(ir)).toContainEqual({
      code: "INVALID_WORKFLOW_STEP_ORDER",
      message:
        "Workflow workflow.propagate step order must be unique and contiguous from zero",
      targetId: "workflow.propagate",
    });
  });

  it("lowers domain relations and invariants into portable constraints", () => {
    const domain = compile(`app Bistro
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  capacity: integer required
}
relation RestaurantBelongsToGroup {
  from Restaurant
  to RestaurantGroup
  as group
  cardinality manyToOne
  required
}
invariant RestaurantCapacityPositive {
  on Restaurant.capacity
  check greaterThan 0
  message "Restaurant capacity must be positive"
}
persistence PrimaryStore {
  stores Restaurant, RestaurantGroup
  consistency transactional
}`);

    expect(domain.edges).toContainEqual({
      kind: "relatesFrom",
      from: "relation.restaurant-belongs-to-group",
      to: "entity.restaurant",
    });
    expect(domain.edges).toContainEqual({
      kind: "constrains",
      from: "invariant.restaurant-capacity-positive",
      to: "entity.restaurant.field.capacity",
    });

    const relational = lowerToRelational(domain);
    const restaurant = relational.databases[0]?.tables.find(
      (table) => table.name === "restaurant",
    );
    expect(restaurant?.columns).toContainEqual(
      expect.objectContaining({
        name: "group_id",
        type: "uuid",
        nullable: false,
      }),
    );
    expect(restaurant?.foreignKeys).toContainEqual(
      expect.objectContaining({
        name: "restaurant_group_fk",
        targetTableName: "restaurant_group",
        targetColumnNames: ["id"],
      }),
    );
    expect(restaurant?.checks).toContainEqual(
      expect.objectContaining({
        name: "restaurant_restaurant_capacity_positive_check",
        operator: "gt",
        value: 0,
      }),
    );

    expect(emitPostgres(relational)).toContain(
      "constraint restaurant_group_fk foreign key (group_id) references restaurant_group (id)",
    );
    expect(emitSqlite(relational)).toContain(
      "constraint restaurant_restaurant_capacity_positive_check check (capacity > 0)",
    );

    const generated = emitTypeScript(domain);
    expect(generated).toContain("group: RestaurantGroup;");
    expect(generated).toContain(
      "export function validateRestaurantCapacityPositive(value: number): boolean",
    );
    expect(generated).toContain("return value > 0;");
  });

  it("rejects numeric invariants on non-integer fields", () => {
    const invalid = `app Bistro
entity Restaurant {
  name: string required
}
invariant RestaurantNamePositive {
  on Restaurant.name
  check greaterThan 0
  message "Invalid name"
}`;

    expect(() => compile(invalid)).toThrow("INVALID_INVARIANT_FIELD_TYPE");
  });

  it("requires relation targets in the source persistence boundary", () => {
    const invalid = `app Bistro
entity RestaurantGroup {
  name: string required
}
entity Restaurant {
  capacity: integer required
}
relation RestaurantBelongsToGroup {
  from Restaurant
  to RestaurantGroup
  as group
  cardinality manyToOne
  required
}
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}`;

    expect(() => compile(invalid)).toThrow("RELATION_TARGET_NOT_STORED");
  });

  it("composes views into a framework-neutral layout and route graph", () => {
    const shell = compile(`app Bistro
entity Restaurant {
  name: string required
}
query ListRestaurants {
  from Restaurant
  select name
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
}
layout MainShell {
  region header
  region main
  place RestaurantList in main
}
navigation AppNavigation {
  layout MainShell
  start restaurants
  route restaurants at "/restaurants" view RestaurantList
}`);

    expect(shell.edges).toContainEqual({
      kind: "places",
      from: "layout.main-shell",
      to: "view.restaurant-list",
      region: "main",
    });
    expect(shell.edges).toContainEqual({
      kind: "usesLayout",
      from: "navigation.app-navigation",
      to: "layout.main-shell",
    });
    expect(shell.edges).toContainEqual({
      kind: "routes",
      from: "navigation.app-navigation",
      to: "view.restaurant-list",
      name: "restaurants",
      path: "/restaurants",
      order: 0,
      tab: false,
    });

    const generated = emitTypeScript(shell);
    expect(generated).toContain("export const mainShellLayout =");
    expect(generated).toContain("export const appNavigation =");
    expect(generated).toContain(
      'regions: ["header","main"],\n  placements: [{"region":"main","view":"RestaurantList"}]',
    );
    expect(generated).toContain(
      'layout: "MainShell",\n  startRoute: "restaurants",\n  presentation: "embedded",\n  placement: "top"',
    );
    expect(generated).toContain(
      'routes: [{"name":"restaurants","path":"/restaurants","view":"RestaurantList","requiredCapability":null,"tab":false}]',
    );
    expect(generated).not.toContain("React Router");
  });

  it("rejects view placement into an undeclared layout region", () => {
    const invalid = `app Bistro
entity Restaurant {
  name: string required
}
query ListRestaurants {
  from Restaurant
  select name
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
}
layout MainShell {
  region main
  place RestaurantList in sidebar
}
navigation AppNavigation {
  layout MainShell
  start restaurants
  route restaurants at "/restaurants" view RestaurantList
}`;

    expect(() => compile(invalid)).toThrow("UNKNOWN_LAYOUT_REGION");
  });

  it("rejects navigation start routes that are not declared", () => {
    const invalid = `app Bistro
entity Restaurant {
  name: string required
}
query ListRestaurants {
  from Restaurant
  select name
}
view RestaurantList {
  title "Restaurants"
  data ListRestaurants
}
layout MainShell {
  region main
  place RestaurantList in main
}
navigation AppNavigation {
  layout MainShell
  start missing
  route restaurants at "/restaurants" view RestaurantList
}`;

    expect(() => compile(invalid)).toThrow("UNKNOWN_START_ROUTE");
  });

  it("compiles scoped local state into a typed pure derivation", () => {
    const stateful = compile(`app Bistro
entity Restaurant {
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
action ToggleRestaurantActive {
  invokes SetRestaurantActive
}
component RestaurantToggle {
  button "Toggle active"
  dispatches ToggleRestaurantActive
}
localState RestaurantToggleUi {
  owner RestaurantToggle
  field showInactive: boolean
}
derivedState HideInactive {
  from RestaurantToggleUi.showInactive
  compute not
  exposeTo RestaurantToggle
}`);

    expect(stateful.edges).toContainEqual({
      kind: "ownedBy",
      from: "local-state.restaurant-toggle-ui",
      to: "component.restaurant-toggle",
    });
    expect(stateful.edges).toContainEqual({
      kind: "derivesFrom",
      from: "derived-state.hide-inactive",
      to: "local-state.restaurant-toggle-ui",
      field: "showInactive",
    });
    expect(stateful.edges).toContainEqual({
      kind: "exposesTo",
      from: "derived-state.hide-inactive",
      to: "component.restaurant-toggle",
    });

    const generated = emitTypeScript(stateful);
    expect(generated).toContain(
      "export interface RestaurantToggleUiState {\n  showInactive: boolean;\n}",
    );
    expect(generated).toContain(
      'source: { state: "RestaurantToggleUi", field: "showInactive" }',
    );
    expect(generated).toContain(
      "export function deriveHideInactive(state: RestaurantToggleUiState): boolean {\n  return !state.showInactive;\n}",
    );
    expect(generated).not.toContain("Redux");
    expect(generated).not.toContain("Zustand");
  });

  it("rejects boolean derivation from a non-boolean local field", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
action ToggleRestaurantActive {
  invokes SetRestaurantActive
}
component RestaurantToggle {
  button "Toggle active"
  dispatches ToggleRestaurantActive
}
localState RestaurantToggleUi {
  owner RestaurantToggle
  field count: integer
}
derivedState HideInactive {
  from RestaurantToggleUi.count
  compute not
  exposeTo RestaurantToggle
}`;

    expect(() => compile(invalid)).toThrow("INVALID_DERIVED_STATE_TYPE");
  });

  it("rejects derived state exposed outside its component scope", () => {
    const invalid = `app Bistro
entity Restaurant {
  active: boolean required
}
mutation SetRestaurantActive {
  update Restaurant by id
  input id: string required
  input active: boolean required
  set active from active
}
action ToggleRestaurantActive {
  invokes SetRestaurantActive
}
component RestaurantToggle {
  button "Toggle active"
  dispatches ToggleRestaurantActive
}
component OtherToggle {
  button "Other"
  dispatches ToggleRestaurantActive
}
localState RestaurantToggleUi {
  owner RestaurantToggle
  field showInactive: boolean
}
derivedState HideInactive {
  from RestaurantToggleUi.showInactive
  compute not
  exposeTo OtherToggle
}`;

    expect(() => compile(invalid)).toThrow("DERIVED_STATE_SCOPE_LEAK");
  });

  it("round-trips the canonical graph serialization", () => {
    const ir = compile(source);
    const serialized = serializeIr(ir);

    expect(parseSerializedIr(serialized)).toEqual(JSON.parse(serialized));
    expect(serialized.endsWith("\n")).toBe(true);
  });

  it("plans additive migrations from relational IR snapshots", () => {
    const before = lowerToRelational(
      compile(`app Bistro
entity Restaurant identity "entity.restaurant" {
  name: string required identity "field.restaurant.name"
}
persistence PrimaryStore identity "persistence.primary" {
  stores Restaurant
  consistency transactional
}`),
    );
    const after = lowerToRelational(
      compile(`app Bistro
entity Restaurant identity "entity.restaurant" {
  name: string required identity "field.restaurant.name"
  active: boolean required identity "field.restaurant.active"
}
persistence PrimaryStore identity "persistence.primary" {
  stores Restaurant
  consistency transactional
}`),
    );

    const plan = planRelationalMigration(before, after);
    expect(plan.operations).toContainEqual(
      expect.objectContaining({
        kind: "addColumn",
        tableName: "restaurant",
        safe: false,
        column: expect.objectContaining({
          name: "active",
          type: "boolean",
          nullable: false,
        }),
      }),
    );
    expect(emitPostgresMigration(plan)).toContain(
      "alter table restaurant\nadd column active boolean not null;",
    );
    expect(emitPostgresMigration(plan)).toContain(plan.targetSchemaFingerprint);
    expect(emitSqliteMigration(plan)).toContain(
      "alter table restaurant\nadd column active integer not null check (active in (0, 1));",
    );
    expect(emitSqliteMigration(plan)).toContain(plan.targetSchemaFingerprint);
  });

  it("selects SQLite through a build target outside Application IR", () => {
    const project = compileProject(`app Bistro
entity Restaurant {
  active: boolean required
}
persistence PrimaryStore {
  stores Restaurant
  consistency transactional
}
target Production {
  persistence PrimaryStore
  dialect postgres
}
target Local {
  persistence PrimaryStore
  dialect sqlite
}`);

    expect(project.targets).toEqual([
      {
        name: "Production",
        persistenceId: "persistence.primary-store",
        dialect: "postgres",
      },
      {
        name: "Local",
        persistenceId: "persistence.primary-store",
        dialect: "sqlite",
      },
    ]);
    expect(project.application.nodes.map((node) => node.kind)).not.toContain(
      "target",
    );

    const relational = lowerToRelational(project.application, {
      persistenceId: project.targets[1]!.persistenceId,
    });
    const sqlite = emitSqlite(relational);
    expect(sqlite).toContain("id text primary key");
    expect(sqlite).toContain(
      "active integer not null check (active in (0, 1))",
    );
  });
});

describe("typed literals and resolved expressions", () => {
  it("preserves string, integer, decimal, boolean, and null type literals", () => {
    const application = compile(`app LiteralTypes
type Values = union<"draft", 1, 1.5, true, false, null>`);
    const declaration = application.nodes.find(
      (node) => node.kind === "type" && node.name === "Values",
    );
    expect(declaration).toMatchObject({
      kind: "type",
      value: {
        kind: "union",
        members: [
          { kind: "literal", value: "draft" },
          { kind: "literal", value: 1 },
          { kind: "literal", value: 1.5 },
          { kind: "literal", value: true },
          { kind: "literal", value: false },
          { kind: "literal", value: null },
        ],
      },
    });
  });

  it("resolves query aliases and parameters to semantic symbols", () => {
    const application = compile(`app References
entity Order { status: string required }
query ByStatus(status: string) {
  from Order as order
  where order.status == status
  select status
}`);
    const query = application.nodes.find(
      (node) => node.kind === "query" && node.name === "ByStatus",
    );
    if (query?.kind !== "query" || query.predicate?.kind !== "binary") {
      throw new Error("missing query predicate");
    }
    expect(query.predicate.left).toMatchObject({
      kind: "path",
      target: {
        kind: "queryAlias",
        name: "order",
        queryId: "query.by-status",
        entityId: "entity.order",
      },
    });
    expect(query.predicate.right).toMatchObject({
      kind: "path",
      target: { kind: "parameter", name: "status", ownerId: "query.by-status" },
    });
  });

  it("stores calls as explicit callable declarations and rejects unknown callees", () => {
    const application = compile(`app Calls
extern function \`format\`(value: string): string purity pure determinism deterministic
mutation Normalize(value: string): string {
  transaction {
    return \`format\`(value)
  }
}`);
    const mutation = application.nodes.find(
      (node) => node.kind === "mutation" && node.name === "Normalize",
    );
    expect(mutation).toMatchObject({
      kind: "mutation",
      statements: [{
        kind: "return",
        value: {
          kind: "call",
          callee: {
            kind: "externFunction",
            id: "extern-function.format",
            name: "format",
          },
        },
      }],
    });
    expect(() => compile(`app BadCall
mutation Broken(value: string): string {
  transaction { return arbitrary(value) }
    }`)).toThrow("UNKNOWN_CALLABLE");
  });

  it("type-checks and emits native Slopmissle functions", () => {
    const application = compile(`app NativeFunctions
function AddTax(amount: decimal): decimal {
  return amount * 1.1
}
type OrderItem = object {
  price: decimal
  quantity: integer
}
function CalculateOrderTotal(items: list<OrderItem>): decimal {
  return sum(items.price * items.quantity)
}
mutation Total(amount: decimal): decimal {
  transaction { return AddTax(amount) }
}`);
    const declaration = application.nodes.find(
      (node) => node.kind === "function" && node.name === "AddTax",
    );
    expect(declaration).toMatchObject({
      kind: "function",
      parameters: [{ name: "amount", valueType: { kind: "primitive", name: "decimal" } }],
      resultType: { kind: "primitive", name: "decimal" },
      purity: "pure",
      determinism: "deterministic",
      body: {
        kind: "binary",
        left: {
          kind: "path",
          target: { kind: "parameter", name: "amount", ownerId: "function.add-tax" },
        },
      },
    });
    const generated = emitTypeScript(application);
    expect(generated).toContain(
      "export function AddTax(amount: number): number",
    );
    expect(generated).toContain(
      "export function CalculateOrderTotal(items: Array<OrderItem>): number",
    );
    expect(generated).toContain("items.map(($item) => $item.price)");
    expect(generated).toContain("slopmissleAppVectorBinary");
    expect(generated).toContain('slopmissleAppVectorAggregate("sum"');
    expect(evaluateSlopmissleFunction(application, "CalculateOrderTotal", {
      items: [
        { price: 10, quantity: 2 },
        { price: 2.5, quantity: 2 },
      ],
    })).toBe(25);

    expect(() => compile(`app InvalidFunction
function Bad(amount: decimal): boolean { return amount + 1 }`)).toThrow(
      "FUNCTION_RETURN_TYPE_MISMATCH",
    );
  });

  it("emits provider-ready function and database expression IR", () => {
    const application = compile(`app ProviderFunctions
entity Order { code: string required }
entity OrderItem {
  price: decimal required
  quantity: integer required
}
relation OrderHasItems {
  from Order
  to OrderItem
  as items
  inverse order
  cardinality oneToMany
}
persistence Store {
  stores Order, OrderItem
  consistency transactional
}
function CalculateOrderTotal(items: list<reference<OrderItem>>): decimal {
  return sum(items.price * items.quantity)
}
function Countdown(value: integer): integer {
  return if value == 0 then 0 else Countdown(value - 1)
}
query OrderTotals(\`threshold\`: decimal): many<object { code: string total: decimal }> {
  from Order as order
  where CalculateOrderTotal(order.items) >= \`threshold\`
  select {
    code: order.code
    total: CalculateOrderTotal(order.items)
  }
}
query ItemPrices: many<object { code: string price: optional<decimal> }> {
  from Order as order
  traverse order.items as item
  select { code: order.code price: item.price }
}`);

    const provider = application.provider!;
    const calculation = provider.functions.find((item) => item.name === "CalculateOrderTotal")!;
    expect(calculation.body).toMatchObject({
      kind: "aggregate",
      function: "sum",
      operand: {
        kind: "elementWise",
        broadcasting: "none",
        left: { kind: "project", member: "price" },
        right: { kind: "project", member: "quantity" },
      },
    });
    expect(calculation.requirements).toEqual(expect.arrayContaining([
      "aggregation",
      "collectionProjection",
      "elementWiseArithmetic",
    ]));
    const recursive = provider.functions.find((item) => item.name === "Countdown")!;
    expect(recursive.recursiveGroup).toEqual([recursive.id]);
    expect(recursive.requirements).toContain("recursion");
    expect(() => inlineProviderFunctions(provider, recursive.body)).toThrow("Cannot inline recursive provider function");

    const total = provider.expressions.find((item) => item.location === "selection.total")!;
    expect(total.expression).toMatchObject({
      kind: "call",
      target: { kind: "function", id: calculation.id },
      arguments: [{
        kind: "relation",
        relationId: "relation.order-has-items",
        cardinality: "many",
      }],
    });
    expect(inlineProviderFunctions(provider, total.expression)).toMatchObject({
      kind: "aggregate",
      operand: {
        kind: "elementWise",
        left: { kind: "project", collection: { kind: "relation" } },
      },
    });

    const sqlCapabilities = new Set(provider.requirements);
    const accepted = analyzeProviderCompatibility(provider, {
      name: "test-sql",
      requirements: sqlCapabilities,
      allowApplicationFallback: false,
    });
    expect(accepted.compatible).toBe(true);
    expect(accepted.expressions.find((item) => item.location === "selection.total")?.mode).toBe("provider");

    sqlCapabilities.delete("elementWiseArithmetic");
    const fallback = analyzeProviderCompatibility(provider, {
      name: "limited-sql",
      requirements: sqlCapabilities,
      allowApplicationFallback: true,
    });
    expect(fallback.decisions.find((item) => item.functionId === calculation.id)).toMatchObject({
      mode: "application",
      unsupportedRequirements: ["elementWiseArithmetic"],
    });
    expect(fallback.expressions.find((item) => item.location === "selection.total")?.mode).toBe("application");

    const relational = lowerToRelational(application);
    const postgresExpression = emitPostgresExpression(application, relational, total.expression);
    const sqliteExpression = emitSqliteExpression(application, relational, total.expression);
    for (const sql of [postgresExpression, sqliteExpression]) {
      expect(sql).toContain("select coalesce(sum((");
      expect(sql).toContain('from "order_item" as "r_relation_order_has_items"');
      expect(sql).toContain('"r_relation_order_has_items"."order_id" = "order"."id"');
      expect(sql).toContain('"r_relation_order_has_items"."price" * "r_relation_order_has_items"."quantity"');
    }
    const postgresQuery = emitPostgresQuery(application, relational, "query.order-totals");
    const sqliteQuery = emitSqliteQuery(application, relational, "query.order-totals");
    expect(postgresQuery).toContain(") >= $1)");
    expect(sqliteQuery).toContain(") >= ?1)");
    expect(postgresQuery).toContain('as "total"');
    expect(sqliteQuery).toContain('as "total"');
    for (const sql of [
      emitPostgresQuery(application, relational, "query.item-prices"),
      emitSqliteQuery(application, relational, "query.item-prices"),
    ]) {
      expect(sql).toContain('join "order_item" as "item" on "item"."order_id" = "order"."id"');
      expect(sql).toContain('"item"."price" as "price"');
    }
    expect(() => emitPostgresExpression(application, relational, recursive.body)).toThrow("Cannot inline recursive provider function");
    expect(() => emitSqliteExpression(application, relational, recursive.body)).toThrow("Cannot inline recursive provider function");

    const external = compile(`app ExternalSql
entity Record { value: string required }
persistence Store { stores Record consistency transactional }
extern function Normalize(value: string): string purity pure determinism deterministic
query Records: many<object { value: string }> {
  from Record as record
  select { value: Normalize(record.value) }
}`);
    const externalRelational = lowerToRelational(external);
    expect(() => emitPostgresQuery(external, externalRelational, "query.records")).toThrow("cannot execute unresolved externFunction call Normalize");
    expect(() => emitSqliteQuery(external, externalRelational, "query.records")).toThrow("cannot execute unresolved externFunction call Normalize");
  });

  it("normalizes extern functions separately and enforces their effects", () => {
    const application = compile(`app ExternEffects
extern function Normalize(value: string): string purity pure determinism deterministic
extern handler DeliverEmail(value: string): boolean`);
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({
        kind: "externFunction",
        name: "Normalize",
        purity: "pure",
        determinism: "deterministic",
      }),
      expect.objectContaining({ kind: "externHandler", name: "DeliverEmail" }),
    ]));

    expect(() => compile(`app UnsafeInvariant
entity Record { createdAt: timestamp required }
extern function Clock(): timestamp purity readonly determinism nondeterministic
invariant StableCreation {
  on Record
  check createdAt < Clock()
  message "Creation time must be stable"
}`)).toThrow("UNSAFE_INVARIANT_CALL");

    expect(() => compile(`app UnsafeCache
entity Record { name: string required }
extern function Clock(): timestamp purity readonly determinism nondeterministic
query CachedRecords {
  from Record as record
  select { name: record.name checkedAt: Clock() }
}
queryCache RecordsCache {
  query CachedRecords
  key none
  ttl 60 seconds
  stampede singleFlight
}`)).toThrow("UNSAFE_CACHEABLE_QUERY_CALL");
  });
});
