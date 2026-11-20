import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { assembleRuntime, parseRuntimeAssembly } from "@slopmissle/runtime";

const project = compileProject(`app AssemblyBoundary
entity Item { id: string required }
persistence Store { stores Item consistency transactional }
target Local { persistence Store dialect sqlite }
`);
const base = assembleRuntime(project.application, project.targets[0]!);

function issues(input: unknown): string[] {
  try {
    parseRuntimeAssembly(input);
    throw new Error("Expected runtime assembly parsing to fail");
  } catch (error) {
    if (error instanceof Error && error.message === "Expected runtime assembly parsing to fail") {
      throw error;
    }
    return (error as { issues: Array<{ message: string }> }).issues.map(({ message }) => message);
  }
}

const integration = (id: string, configurationKey: string) => ({
  id, name: id, operations: ["call"], configurationKey,
});
const blob = (id: string) => ({
  id, name: id, storeId: "blob.store", storeName: "Store", protocol: "s3" as const,
  regionConfigurationKey: "REGION", bucketConfigurationKey: "BUCKET",
  accessKeyConfigurationKey: "ACCESS", secretKeyConfigurationKey: "SECRET",
  forcePathStyle: false, capabilities: ["upload"],
});
const cache = (id: string) => ({
  id, name: id, cacheId: "cache", cacheName: "Cache", queryId: "query",
  queryName: "Query", protocol: "redis" as const, urlConfigurationKey: "REDIS_URL",
  namespace: "cache", keyFields: ["id"], ttlSeconds: 1, stampede: "none" as const,
  invalidationEvents: [],
});
const keyValue = (id: string) => ({
  id, name: id, storeId: "kv", storeName: "Kv", protocol: "redis" as const,
  urlConfigurationKey: "REDIS_URL", prefix: "app", namespaces: ["default"],
  durability: "recoverable" as const, operations: ["get"],
});
const search = (id: string, adapterId: string) => ({
  id, name: id, sourceId: "entity.item", source: "Item", documentId: "id",
  fields: [{ name: "id", type: "keyword" as const, capabilities: ["stored" as const] }],
  refreshEvents: [], consistency: "eventual" as const,
  adapter: {
    id: adapterId, name: adapterId, protocol: "opensearch" as const,
    urlConfigurationKey: "SEARCH_URL", indexPrefix: "app", authentication: "none" as const,
  },
});
const vector = (id: string, embeddingId: string, adapterId: string) => ({
  id, name: id, sourceId: "entity.item", source: "Item", documentId: "id",
  inputFields: ["id"], dimensions: 1, metric: "cosine" as const, metadataFields: [],
  refreshEvents: [], consistency: "eventual" as const,
  embedding: {
    id: embeddingId, name: embeddingId, protocol: "local" as const, model: "test",
    dimensions: 1, authentication: "none" as const,
  },
  adapter: {
    id: adapterId, name: adapterId, protocol: "qdrant" as const,
    urlConfigurationKey: "VECTOR_URL", namespace: "app", authentication: "none" as const,
  },
});

const withoutNode = <T extends { nodes: readonly { id: string }[] }>(application: T, id: string) => ({
  ...application,
  nodes: application.nodes.filter((node) => node.id !== id),
});

describe("runtime assembly manifest boundary", () => {
  it("rejects every ambiguous adapter identity and configuration key", () => {
    const cases: Array<[unknown, string]> = [
      [{ ...base, integrations: [integration("same", "ONE"), integration("same", "TWO")], configurationKeys: ["ONE", "TWO"] }, "Duplicate integration adapter requirement: same"],
      [{ ...base, integrations: [integration("one", "SAME"), integration("two", "SAME")], configurationKeys: ["SAME"] }, "Duplicate runtime configuration key: SAME"],
      [{ ...base, blobAdapters: [blob("same"), blob("same")], configurationKeys: ["REGION", "BUCKET", "ACCESS", "SECRET"] }, "Duplicate blob adapter requirement: same"],
      [{ ...base, cacheAdapters: [cache("same"), cache("same")], configurationKeys: ["REDIS_URL"] }, "Duplicate cache adapter requirement: same"],
      [{ ...base, keyValueAdapters: [keyValue("same"), keyValue("same")], configurationKeys: ["REDIS_URL"] }, "Duplicate key-value adapter requirement: same"],
      [{ ...base, searchIndexes: [search("one", "same"), search("two", "same")], configurationKeys: ["SEARCH_URL"] }, "Duplicate search adapter requirement: same"],
      [{ ...base, vectorIndexes: [vector("one", "same", "adapter.one"), vector("two", "same", "adapter.two")], configurationKeys: ["VECTOR_URL"] }, "Duplicate embedding provider requirement: same"],
      [{ ...base, vectorIndexes: [vector("one", "embedding.one", "same"), vector("two", "embedding.two", "same")], configurationKeys: ["VECTOR_URL"] }, "Duplicate vector adapter requirement: same"],
    ];
    for (const [candidate, message] of cases) expect(issues(candidate)).toContain(message);
  });

  it("requires exact, unique, type-correct configuration descriptors", () => {
    const descriptor = {
      id: "configuration.one", name: "One", environmentKey: "ONE",
      valueKind: "string" as const, secret: false, required: true, environmentScopes: [],
    };
    const cases: Array<[unknown, string]> = [
      [{ ...base, configurationKeys: ["EXTRA"] }, "Runtime configuration keys must exactly match selected adapters and webhook requirements"],
      [{ ...base, configurationKeys: ["ONE"], configurations: [descriptor, { ...descriptor, id: "configuration.two" }] }, "Duplicate runtime configuration descriptor: ONE"],
      [{ ...base, configurationKeys: ["ONE"], configurations: [{ ...descriptor, secret: true, defaultValue: "secret" }] }, "Secret runtime configuration ONE cannot have a default"],
      [{ ...base, configurationKeys: ["ONE"], configurations: [{ ...descriptor, valueKind: "integer", defaultValue: "wrong" }] }, "Runtime configuration ONE has an invalid default type"],
      [{ ...base, configurationKeys: ["ONE"], configurations: [{ ...descriptor, environmentKey: "TWO" }] }, "Runtime configuration descriptors must exactly match configuration keys"],
    ];
    for (const [candidate, message] of cases) expect(issues(candidate)).toContain(message);

    expect(parseRuntimeAssembly({
      ...base,
      configurationKeys: ["BOOL", "COUNT", "DURATION", "TEXT", "URL"],
      integrations: ["BOOL", "COUNT", "DURATION", "TEXT", "URL"].map((key) =>
        integration(`integration.${key.toLowerCase()}`, key)),
      configurations: [
        { ...descriptor, id: "bool", name: "Bool", environmentKey: "BOOL", valueKind: "boolean", defaultValue: true },
        { ...descriptor, id: "count", name: "Count", environmentKey: "COUNT", valueKind: "integer", defaultValue: 1 },
        { ...descriptor, id: "duration", name: "Duration", environmentKey: "DURATION", valueKind: "duration", defaultValue: 1 },
        { ...descriptor, id: "text", name: "Text", environmentKey: "TEXT", defaultValue: "value" },
        { ...descriptor, id: "url", name: "Url", environmentKey: "URL", valueKind: "url", defaultValue: "https://example.test" },
      ],
    }).configurationKeys).toEqual(["BOOL", "COUNT", "DURATION", "TEXT", "URL"]);
  });

  it("handles missing cache and key-value graph targets without inventing requirements", () => {
    const cached = compileProject(`app CachedBoundary
entity Item { name: string required }
persistence Store { stores Item consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
query Find(name: string) { from Item as item where item.name == name select name }
event Changed { id: string required }
mutation Change(name: string) { transaction { emit Changed { id: name } } }
effect Handle { on Changed handler "handleChanged" }
queryCache Results { query Find key name ttl 1 minutes staleWhileRevalidate 1 seconds invalidateOn Changed stampede singleFlight }
cacheAdapter RedisCache { for Results protocol redis url "REDIS_URL" namespace "cache" }
deployment Runtime { environment local bindCache RedisCache }
target Local { persistence Store dialect sqlite deployment Runtime }
`);
    const target = cached.targets[0]!;
    expect(assembleRuntime(cached.application, target).cacheAdapters[0]).toMatchObject({
      staleWhileRevalidateSeconds: 1,
      invalidationEvents: ["Changed"],
    });
    expect(assembleRuntime(withoutNode(cached.application, "query.find") as never, target).cacheAdapters).toEqual([]);
    expect(assembleRuntime(withoutNode(cached.application, "event.changed") as never, target).cacheAdapters[0]?.invalidationEvents).toEqual([]);
    expect(() => assembleRuntime(withoutNode(cached.application, "cache-adapter.redis-cache") as never, target))
      .toThrow("UNBOUND_RUNTIME_QUERY_CACHE");

    const stateful = compileProject(`app StatefulBoundary
entity Item { name: string required }
persistence Store { stores Item consistency transactional }
query Find { from Item select name }
keyValueStore State { namespace limits namespace requests durability recoverable }
keyValueAdapter RedisState { for State protocol redis url "REDIS_URL" prefix "state" }
rateLimit Limited { on Find store State.limits key global permits 1 per 1 minutes burst 0 whenUnavailable deny }
idempotencyPolicy Once { on Find store State.requests requirement required retention 1 hours }
deployment Runtime { environment local bindKeyValue RedisState }
target Local { persistence Store dialect sqlite deployment Runtime }
`);
    const stateTarget = stateful.targets[0]!;
    const valid = assembleRuntime(stateful.application, stateTarget);
    expect(valid.rateLimits).toHaveLength(1);
    expect(valid.idempotencyPolicies).toHaveLength(1);
    expect(assembleRuntime(withoutNode(stateful.application, "query.find") as never, stateTarget))
      .toMatchObject({ rateLimits: [], idempotencyPolicies: [] });
    expect(() => assembleRuntime(withoutNode(stateful.application, "key-value-adapter.redis-state") as never, stateTarget))
      .toThrow("UNBOUND_RUNTIME_KEY_VALUE_STORE");
    const withoutStores = {
      ...stateful.application,
      edges: stateful.application.edges.filter((edge) => edge.kind !== "usesKeyValueStore"),
    };
    expect(assembleRuntime(withoutStores as never, stateTarget)).toMatchObject({
      rateLimits: [], idempotencyPolicies: [],
    });
  });

  it("drops dangling search/vector references and rejects missing selected providers", () => {
    const searched = compileProject(`app SearchBoundary
entity Item { name: string required }
persistence Store { stores Item consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
event Changed { id: string required }
mutation Change(name: string) { transaction { emit Changed { id: name } } }
searchIndex Search { source Item documentId id field name searchable, stored refreshOn Changed consistency eventual }
searchAdapter SearchAdapter { for Search protocol opensearch url "SEARCH_URL" indexPrefix "search" authentication none }
deployment Runtime { environment local bindSearch SearchAdapter }
target Local { persistence Store dialect sqlite deployment Runtime }
`);
    const searchTarget = searched.targets[0]!;
    expect(assembleRuntime(withoutNode(searched.application, "event.changed") as never, searchTarget)
      .searchIndexes[0]?.refreshEvents).toEqual([]);
    expect(assembleRuntime(withoutNode(searched.application, "entity.item") as never, searchTarget).searchIndexes).toEqual([]);
    expect(() => assembleRuntime(withoutNode(searched.application, "search-adapter.search-adapter") as never, searchTarget))
      .toThrow("UNBOUND_RUNTIME_SEARCH_INDEX");

    const vectored = compileProject(`app VectorBoundary
entity Item { text: string required tag: string required }
persistence Store { stores Item consistency transactional }
outbox Events { using Store retries 4 backoff exponential }
event Changed { id: string required }
mutation Change(value: string) { transaction { emit Changed { id: value } } }
vectorIndex Similar { source Item documentId id embed text dimensions 2 metric cosine metadata tag refreshOn Changed consistency eventual }
embeddingProvider Embeddings { for Similar protocol local model "test" dimensions 2 authentication none }
vectorAdapter Vectors { for Similar protocol qdrant url "VECTOR_URL" namespace "vectors" authentication none }
deployment Runtime { environment local bindEmbedding Embeddings bindVector Vectors }
target Local { persistence Store dialect sqlite deployment Runtime }
`);
    const vectorTarget = vectored.targets[0]!;
    expect(assembleRuntime(withoutNode(vectored.application, "event.changed") as never, vectorTarget)
      .vectorIndexes[0]?.refreshEvents).toEqual([]);
    expect(assembleRuntime(withoutNode(vectored.application, "entity.item") as never, vectorTarget).vectorIndexes).toEqual([]);
    for (const missing of ["embedding-provider.embeddings", "vector-adapter.vectors"]) {
      expect(() => assembleRuntime(withoutNode(vectored.application, missing) as never, vectorTarget))
        .toThrow("INVALID_RUNTIME_VECTOR_BINDING");
    }
  });

  it("filters dangling schedule jobs and selected scheduler adapters", () => {
    const scheduled = compileProject(`app ScheduleBoundary
entity Item { name: string required }
persistence Store { stores Item consistency transactional }
extern handler executeWork(): boolean
job Execute { handler executeWork retries 0 backoff fixed }
workflow Flow { steps Execute failure halt }
schedule Tick { interval 1 minutes fires Flow }
schedulerAdapter Scheduler { protocol sqlite path "SCHEDULER_PATH" batchSize 1 lease 1 minutes pollInterval 1 seconds }
deployment Runtime { environment local bindScheduler Scheduler }
target Local { persistence Store dialect sqlite deployment Runtime }
`);
    const target = scheduled.targets[0]!;
    expect(assembleRuntime(withoutNode(scheduled.application, "workflow.flow") as never, target).schedules).toBeUndefined();
    expect(() => assembleRuntime(withoutNode(scheduled.application, "job.execute") as never, target)).toThrow();
    expect(() => assembleRuntime(withoutNode(scheduled.application, "scheduler-adapter.scheduler") as never, target))
      .toThrow("UNBOUND_RUNTIME_SCHEDULER");
  });
});
