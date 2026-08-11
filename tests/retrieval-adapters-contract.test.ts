import { describe, expect, it, vi } from "vitest";
import {
  createRetrievalIrFromPredicate,
  type RetrievalIr,
  type RetrievalPredicate,
} from "@slopmissle/ir";
import type { SearchIndexDefinition, VectorIndexDefinition } from "@slopmissle/runtime";
import {
  createOpenSearchAdapter,
  createOpenSearchIndexExecutionPlan,
  createOpenSearchQueryExecutionPlan,
  createOpenSearchVectorAdapter,
  createOpenSearchVectorIndexPlan,
  createOpenSearchVectorQueryPlan,
  OpenSearchAdapterError,
  OpenSearchPlanError,
  openSearchAlias,
  openSearchSegment,
} from "@slopmissle/search-opensearch";
import {
  createQdrantCollectionPlan,
  createQdrantQueryPlan,
  createQdrantVectorAdapter,
  QdrantPlanError,
} from "@slopmissle/vector-qdrant";
import {
  createPgvectorAdapter,
  createPgvectorQueryPlan,
  createPgvectorSchemaPlan,
  PgvectorPlanError,
  type PgvectorClient,
} from "@slopmissle/vector-pgvector";

const searchIndex: SearchIndexDefinition = {
  id: "search.products", name: "Product Search", source: "Product", documentId: "id",
  fields: [
    { name: "title", type: "text", capabilities: ["searchable", "filterable", "sortable", "stored"] },
    { name: "summary", type: "text", capabilities: ["searchable", "stored"] },
    { name: "category", type: "keyword", capabilities: ["filterable", "stored"] },
    { name: "price", type: "decimal", capabilities: ["filterable", "sortable", "stored"] },
    { name: "available", type: "boolean", capabilities: ["filterable", "stored"] },
  ],
  refreshEvents: ["ProductChanged"], consistency: "eventual",
};

const vectorIndex = (metric: VectorIndexDefinition["metric"] = "cosine"): VectorIndexDefinition => ({
  id: "vector.products", name: "Product Meaning", source: "Product", documentId: "id",
  inputFields: ["title"], dimensions: 3, metric, metadataFields: ["category", "price"],
  refreshEvents: ["ProductChanged"], consistency: "eventual",
});

const literal = (value: string | number | boolean | null) => ({ kind: "literal", value } as const);
const vector: Extract<RetrievalPredicate, { kind: "vector" }> = { kind: "vector", field: "embedding", vector: [1, 0, 0], neighbors: 4 };
const vectorRetrieval = (filter?: RetrievalPredicate): RetrievalIr =>
  createRetrievalIrFromPredicate(
    { id: vectorIndex().id, name: vectorIndex().name, fields: [
      { name: "category", capabilities: ["filterable", "stored"] },
      { name: "price", capabilities: ["filterable", "stored"] },
    ] },
    filter ? { kind: "and", predicates: [vector, filter] } : vector,
    { limit: 4, offset: 2 },
  );

describe("OpenSearch retrieval planning", () => {
  it("normalizes aliases and maps every scalar index type", () => {
    expect(openSearchSegment(" --My Search!! ")).toMatch(/^my-search-[a-f0-9]{12}$/);
    expect(openSearchSegment("!!!")).toMatch(/^x-[a-f0-9]{12}$/);
    expect(openSearchSegment("__hidden")).toMatch(/^hidden-[a-f0-9]{12}$/);
    expect(openSearchSegment("A/B")).not.toBe(openSearchSegment("A B"));
    expect(openSearchAlias(" Prod ", searchIndex)).toMatch(/^prod-product-search-[a-f0-9]{16}$/);
    const plan = createOpenSearchIndexExecutionPlan("Prod", searchIndex);
    expect(plan).toMatchObject({ schemaVersion: 1, indexId: searchIndex.id, mappings: { properties: {
      title: { type: "text", fields: { keyword: { type: "keyword" } } },
      summary: { type: "text" },
      price: { type: "double" },
      available: { type: "boolean" },
    } } });
  });

  it("compiles every portable predicate, bound, field path, and sort direction", () => {
    const predicates: Array<[RetrievalPredicate, unknown]> = [
      [{ kind: "matchAll" }, { match_all: {} }],
      [{ kind: "text", query: literal("shoe"), fields: ["title", "summary"] }, { multi_match: { query: "shoe", fields: ["title", "summary"] } }],
      [{ kind: "equals", field: "title", value: literal("Boot") }, { term: { "title.keyword": "Boot" } }],
      [{ kind: "in", field: "category", values: [literal("shoe"), literal("boot")] }, { terms: { category: ["shoe", "boot"] } }],
      [{ kind: "range", field: "price", lower: { value: literal(10), inclusive: true }, upper: { value: literal(20), inclusive: false } }, { range: { price: { gte: 10, lt: 20 } } }],
      [{ kind: "range", field: "price", lower: { value: literal(10), inclusive: false }, upper: { value: literal(20), inclusive: true } }, { range: { price: { gt: 10, lte: 20 } } }],
      [{ kind: "range", field: "price", lower: { value: literal(10), inclusive: true } }, { range: { price: { gte: 10 } } }],
      [{ kind: "range", field: "price", upper: { value: literal(20), inclusive: true } }, { range: { price: { lte: 20 } } }],
      [{ kind: "and", predicates: [{ kind: "equals", field: "available", value: literal(true) }] }, { bool: { must: [{ term: { available: true } }] } }],
      [{ kind: "or", predicates: [{ kind: "equals", field: "category", value: literal("shoe") }] }, { bool: { should: [{ term: { category: "shoe" } }], minimum_should_match: 1 } }],
      [{ kind: "not", predicate: { kind: "equals", field: "category", value: literal("shoe") } }, { bool: { must_not: [{ term: { category: "shoe" } }] } }],
    ];
    for (const [predicate, query] of predicates) {
      const retrieval = createRetrievalIrFromPredicate(searchIndex, predicate, {
        projection: ["title"], sort: [{ field: "title", direction: "ascending" }, { field: "price", direction: "descending" }], limit: 3, offset: 1,
      });
      expect(createOpenSearchQueryExecutionPlan("prod", searchIndex, retrieval)).toMatchObject({
        body: { from: 1, size: 3, _source: ["title"], query, sort: [{ "title.keyword": "asc" }, { price: "desc" }] },
      });
    }
  });

  it("fails closed for mismatched indexes, unknown fields, unbound values, and unsupported vector intent", () => {
    const base = createRetrievalIrFromPredicate(searchIndex, { kind: "matchAll" });
    expect(() => createOpenSearchQueryExecutionPlan("x", searchIndex, { ...base, indexId: "other" })).toThrow(OpenSearchPlanError);
    expect(() => createOpenSearchQueryExecutionPlan("x", searchIndex, {
      ...base, sort: [{ field: "missing", direction: "ascending" }], requirements: ["fieldSort", "offsetPagination"],
    })).toThrow("Unknown OpenSearch field");
    const summary = createRetrievalIrFromPredicate(searchIndex, { kind: "equals", field: "category", value: literal("shoe") });
    expect(createOpenSearchQueryExecutionPlan("x", searchIndex, {
      ...summary, predicate: { kind: "equals", field: "summary", value: literal("plain") },
    }).body.query).toEqual({ term: { summary: "plain" } });
    const exact = createRetrievalIrFromPredicate(searchIndex, { kind: "equals", field: "category", value: literal("shoe") });
    expect(() => createOpenSearchQueryExecutionPlan("x", searchIndex, {
      ...exact, predicate: { kind: "equals", field: "category", value: { kind: "parameter", name: "category" } },
    })).toThrow("Unbound retrieval parameter");
    const vectorIntent = createRetrievalIrFromPredicate(searchIndex, vector);
    expect(() => createOpenSearchQueryExecutionPlan("x", searchIndex, vectorIntent)).toThrow("vectorSearch");
  });
});

describe("OpenSearch HTTP adapters", () => {
  it("rejects unknown and cross-index text generations before transport I/O", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    const adapter = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", generationId: () => "g", fetch: fetch as typeof globalThis.fetch });
    const generation = await adapter.beginReindex(searchIndex);
    const other = { ...searchIndex, id: "search.other", name: "Other" };
    const calls = fetch.mock.calls.length;
    await expect(adapter.beginReindex(searchIndex)).rejects.toThrow("already exists");
    await expect(adapter.upsert(other, { id: "x", fields: {} }, generation)).rejects.toThrow("does not belong");
    await expect(adapter.activate(other, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(other, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(searchIndex, "unknown")).rejects.toThrow("does not belong");
    expect(fetch).toHaveBeenCalledTimes(calls);
  });

  it("executes the full text lifecycle, both total shapes, defaults, and 404 cleanup", async () => {
    const requests: Array<{ path: string; method: string; headers: Headers; body?: unknown }> = [];
    let search = 0;
    const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
      const path = new URL(String(input)).pathname;
      requests.push({ path, method: init.method ?? "GET", headers: new Headers(init.headers), ...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}) });
      if (path.endsWith("/_search")) {
        search++;
        return Response.json(search === 1
          ? { hits: { total: 2, hits: [{ _id: "1", _source: { title: "Boot" } }, { _source: { title: "ignored" } }] } }
          : search === 2 ? { hits: { hits: [{ _id: "2" }] } } : {});
      }
      if (init.method === "DELETE") return new Response("missing", { status: 404 });
      return new Response(null, { status: 204 });
    });
    const adapter = createOpenSearchAdapter({ endpoint: "https://search.test/", indexPrefix: "Prod", fetch: fetch as typeof globalThis.fetch, generationId: () => "G 1" });
    const generation = await adapter.beginReindex(searchIndex);
    await adapter.upsert(searchIndex, { id: "a/b", fields: { title: "Boot" } }, generation);
    await adapter.upsert(searchIndex, { id: "active", fields: {} });
    await adapter.activate(searchIndex, generation);
    const afterActivation = fetch.mock.calls.length;
    await expect(adapter.activate(searchIndex, generation)).rejects.toThrow("does not belong");
    await expect(adapter.upsert(searchIndex, { id: "late", fields: {} }, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(searchIndex, generation)).rejects.toThrow("does not belong");
    expect(fetch).toHaveBeenCalledTimes(afterActivation);
    await expect(adapter.delete(searchIndex, "missing/id")).resolves.toBeUndefined();
    const abandonedGeneration = await adapter.beginReindex(searchIndex);
    expect(abandonedGeneration).toBe(generation);
    await expect(adapter.abort(searchIndex, abandonedGeneration)).resolves.toBeUndefined();
    const retrieval = createRetrievalIrFromPredicate(searchIndex, { kind: "matchAll" }, { limit: 2 });
    await expect(adapter.query(searchIndex, retrieval)).resolves.toEqual({ items: [{ id: "1", fields: { title: "Boot" } }], total: 2, limit: 2, offset: 0 });
    await expect(adapter.query(searchIndex, retrieval)).resolves.toEqual({ items: [{ id: "2", fields: {} }], total: 1, limit: 2, offset: 0 });
    await expect(adapter.query(searchIndex, retrieval)).resolves.toEqual({ items: [], total: 0, limit: 2, offset: 0 });
    expect(generation).toMatch(/^prod-product-search-[a-f0-9]{16}-g-1-[a-f0-9]{12}$/);
    expect(requests.every(({ headers }) => headers.get("authorization") === null)).toBe(true);
    expect(requests.find(({ path }) => path.includes("_doc"))?.headers.get("content-type")).toBe("application/json");
    expect(requests.map(({ path }) => path)).toContain(`/${generation}/_doc/a%2Fb`);
  });

  it("uses the platform fetch and default generation source when not injected", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    const now = vi.spyOn(Date, "now").mockReturnValue(123);
    const uuid = vi.spyOn(crypto, "randomUUID").mockReturnValue("00000000-0000-4000-8000-000000000000");
    try {
      const adapter = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x" });
      await expect(adapter.beginReindex(searchIndex)).resolves.toMatch(/^x-product-search-[a-f0-9]{16}-123-00000000-0000-4000-8000-0000000-[a-f0-9]{12}$/);
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      uuid.mockRestore();
      now.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it("preserves non-404 failures, response details, basic auth, and empty success bodies", async () => {
    const responses = [
      new Response("secret detail", { status: 503 }),
      new Response("bad", { status: 500 }),
      new Response("", { status: 200 }),
    ];
    const fetch = vi.fn(async (_input: string | URL | Request, _init?: RequestInit) => responses.shift()!);
    const adapter = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", authentication: { kind: "basic", username: "u", password: "p" }, fetch: fetch as typeof globalThis.fetch, generationId: () => "g" });
    await expect(adapter.beginReindex(searchIndex)).rejects.toMatchObject({ name: "OpenSearchAdapterError", status: 503, message: expect.stringContaining("secret detail") });
    await expect(adapter.delete(searchIndex, "x")).rejects.toBeInstanceOf(OpenSearchAdapterError);
    await expect(adapter.abort(searchIndex, "g")).rejects.toBeInstanceOf(OpenSearchAdapterError);
    await expect(adapter.upsert(searchIndex, { id: "x", fields: {} })).resolves.toBeUndefined();
    expect(new Headers(fetch.mock.calls[0]?.[1]?.headers).get("authorization")).toBe(`Basic ${btoa("u:p")}`);

    const emptyResponses = [new Response(null, { status: 204 }), new Response("", { status: 500 })];
    const emptyFailure = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", generationId: () => "g", fetch: vi.fn(async () => emptyResponses.shift()!) as typeof globalThis.fetch });
    const emptyGeneration = await emptyFailure.beginReindex(searchIndex);
    await expect(emptyFailure.abort(searchIndex, emptyGeneration)).rejects.toThrow("failed (500)");
    const networkFailure = new Error("network down");
    const network = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", fetch: vi.fn(async () => { throw networkFailure; }) as typeof globalThis.fetch });
    await expect(network.delete(searchIndex, "x")).rejects.toBe(networkFailure);
    await expect(network.abort(searchIndex, "g")).rejects.toThrow("does not belong");
  });

  it("executes the complete OpenSearch vector lifecycle and maps missing metadata", async () => {
    const requests: Array<{ path: string; method: string; body?: unknown; headers: Headers }> = [];
    let searches = 0;
    const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
      const path = new URL(String(input)).pathname;
      requests.push({ path, method: String(init.method), headers: new Headers(init.headers), ...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}) });
      return path.endsWith("/_search")
        ? Response.json(++searches === 1 ? { hits: { hits: [{ _id: "one", _score: 0.75 }, { _id: "two", _score: 0.5, _source: { metadata: { category: "shoe", featured: true, rank: 2, note: null } } }] } } : {})
        : new Response("", { status: 200 });
    });
    const adapter = createOpenSearchVectorAdapter({ endpoint: "https://search.test/", indexPrefix: "Vec", apiKey: "key", fetch: fetch as typeof globalThis.fetch, generationId: () => "G 1" });
    const generation = await adapter.beginReindex(vectorIndex());
    await adapter.upsert(vectorIndex(), { id: "one", vector: [1, 0, 0], metadata: {} }, generation);
    await adapter.upsert(vectorIndex(), { id: "two", vector: [0, 1, 0], metadata: { category: "shoe" } });
    await adapter.delete(vectorIndex(), "one");
    await adapter.activate(vectorIndex(), generation);
    const afterActivation = fetch.mock.calls.length;
    await expect(adapter.activate(vectorIndex(), generation)).rejects.toThrow("does not belong");
    await expect(adapter.upsert(vectorIndex(), { id: "late", vector: [1, 0, 0], metadata: {} }, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(vectorIndex(), generation)).rejects.toThrow("does not belong");
    expect(fetch).toHaveBeenCalledTimes(afterActivation);
    await expect(adapter.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([
      { id: "one", score: 0.75, metadata: {} },
      { id: "two", score: 0.5, metadata: { category: "shoe", featured: true, rank: 2, note: null } },
    ]);
    await expect(adapter.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([]);
    expect(requests[0]?.headers.get("authorization")).toBe("ApiKey key");
    expect(requests.some(({ path }) => path.includes(generation))).toBe(true);
  });

  it("surfaces OpenSearch vector HTTP errors with bounded detail", async () => {
    const responses = [new Response("", { status: 200 }), new Response("x".repeat(600), { status: 500 })];
    const adapter = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "x", generationId: () => "g", fetch: vi.fn(async () => responses.shift()!) as typeof globalThis.fetch });
    const generation = await adapter.beginReindex(vectorIndex());
    await expect(adapter.abort(vectorIndex(), generation)).rejects.toThrow(/^OpenSearch vector request failed \(500\): x{500}$/);
    const fallbackGeneration = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "x", fetch: vi.fn(async () => new Response("", { status: 200 })) as typeof globalThis.fetch });
    await expect(fallbackGeneration.beginReindex(vectorIndex())).resolves.toMatch(/^x-product-meaning-[a-f0-9]{16}-\d+-[a-f0-9]{12}$/);
  });

  it("retains generation ownership when remote activation fails and consumes it only after success", async () => {
    const textResponses = [
      new Response(null, { status: 204 }), new Response("offline", { status: 503 }), new Response(null, { status: 204 }),
    ];
    const textFetch = vi.fn(async () => textResponses.shift()!);
    const text = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", generationId: () => "g", fetch: textFetch as typeof globalThis.fetch });
    const textGeneration = await text.beginReindex(searchIndex);
    await expect(text.activate(searchIndex, textGeneration)).rejects.toThrow("failed (503)");
    await expect(text.activate(searchIndex, textGeneration)).resolves.toBeUndefined();
    const textCalls = textFetch.mock.calls.length;
    await expect(text.activate(searchIndex, textGeneration)).rejects.toThrow("does not belong");
    expect(textFetch).toHaveBeenCalledTimes(textCalls);

    const vectorResponses = [
      new Response(null, { status: 204 }), new Response("offline", { status: 503 }), new Response(null, { status: 204 }),
    ];
    const vectorFetch = vi.fn(async () => vectorResponses.shift()!);
    const openVector = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "x", generationId: () => "g", fetch: vectorFetch as typeof globalThis.fetch });
    const vectorGeneration = await openVector.beginReindex(vectorIndex());
    await expect(openVector.activate(vectorIndex(), vectorGeneration)).rejects.toThrow("failed (503)");
    await expect(openVector.activate(vectorIndex(), vectorGeneration)).resolves.toBeUndefined();
    const vectorCalls = vectorFetch.mock.calls.length;
    await expect(openVector.abort(vectorIndex(), vectorGeneration)).rejects.toThrow("does not belong");
    expect(vectorFetch).toHaveBeenCalledTimes(vectorCalls);

    const qdrantResponses = [
      new Response(null, { status: 204 }), new Response("offline", { status: 503 }), new Response(null, { status: 204 }),
    ];
    const qdrantFetch = vi.fn(async () => qdrantResponses.shift()!);
    const qdrant = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "x", generationId: () => "g", fetch: qdrantFetch as typeof globalThis.fetch });
    const qdrantGeneration = await qdrant.beginReindex(vectorIndex());
    await expect(qdrant.activate(vectorIndex(), qdrantGeneration)).rejects.toThrow("failed with 503");
    await expect(qdrant.activate(vectorIndex(), qdrantGeneration)).resolves.toBeUndefined();
    const qdrantCalls = qdrantFetch.mock.calls.length;
    await expect(qdrant.upsert(vectorIndex(), { id: "late", vector: [1, 0, 0], metadata: {} }, qdrantGeneration)).rejects.toThrow("does not belong");
    expect(qdrantFetch).toHaveBeenCalledTimes(qdrantCalls);
  });
});

describe("portable vector plan translations", () => {
  const filters: RetrievalPredicate[] = [
    { kind: "equals", field: "category", value: literal("shoe") },
    { kind: "in", field: "category", values: [literal("shoe"), literal("boot")] },
    { kind: "range", field: "price", lower: { value: literal(1), inclusive: true }, upper: { value: literal(9), inclusive: false } },
    { kind: "range", field: "price", lower: { value: literal(1), inclusive: false }, upper: { value: literal(9), inclusive: true } },
    { kind: "range", field: "price", lower: { value: literal(1), inclusive: true } },
    { kind: "range", field: "price", upper: { value: literal(9), inclusive: false } },
    { kind: "and", predicates: [{ kind: "equals", field: "category", value: literal("shoe") }, { kind: "equals", field: "category", value: literal("boot") }] },
    { kind: "or", predicates: [{ kind: "equals", field: "category", value: literal("shoe") }] },
    { kind: "not", predicate: { kind: "equals", field: "category", value: literal("shoe") } },
    { kind: "matchAll" },
  ];

  it("maps all metrics and every metadata predicate for Qdrant, pgvector, and OpenSearch", () => {
    expect(createQdrantCollectionPlan(" My App ", vectorIndex("cosine"), " G 1 ").body.vectors.distance).toBe("Cosine");
    expect(createQdrantCollectionPlan("app", vectorIndex("dot"), "g").body.vectors.distance).toBe("Dot");
    expect(createQdrantCollectionPlan("app", vectorIndex("euclidean"), "g").body.vectors.distance).toBe("Euclid");
    expect(createOpenSearchVectorIndexPlan("app", vectorIndex("cosine")).body.mappings.properties.embedding.method.space_type).toBe("cosinesimil");
    expect(createOpenSearchVectorIndexPlan("app", vectorIndex("dot")).body.mappings.properties.embedding.method.space_type).toBe("innerproduct");
    expect(createOpenSearchVectorIndexPlan("app", vectorIndex("euclidean")).body.mappings.properties.embedding.method.space_type).toBe("l2");
    expect(createPgvectorSchemaPlan("valid", vectorIndex("cosine"))[2]).toContain("vector_cosine_ops");
    expect(createPgvectorSchemaPlan("valid", vectorIndex("dot"))[2]).toContain("vector_ip_ops");
    expect(createPgvectorSchemaPlan("valid", vectorIndex("euclidean"))[2]).toContain("vector_l2_ops");
    for (const filter of filters) {
      expect(createQdrantQueryPlan("app", vectorIndex(), vectorRetrieval(filter)).body).toHaveProperty("filter");
      expect(createOpenSearchVectorQueryPlan("app", vectorIndex(), vectorRetrieval(filter)).body.query).toHaveProperty("bool");
      expect(createPgvectorQueryPlan("table", vectorIndex(), vectorRetrieval(filter)).text).toContain(" WHERE ");
    }
    expect(createQdrantQueryPlan("app", vectorIndex(), vectorRetrieval()).body).not.toHaveProperty("filter");
    expect(createOpenSearchVectorQueryPlan("app", vectorIndex(), vectorRetrieval()).body.query).toHaveProperty("knn");
    expect(createPgvectorQueryPlan("table", vectorIndex(), vectorRetrieval()).text).not.toContain(" WHERE ");
  });

  it("rejects invalid identifiers, incompatible text intent, and unbound metadata values", () => {
    expect(createPgvectorSchemaPlan("!!!", vectorIndex())[1]).toMatch(/^CREATE TABLE "vector_[a-f0-9]{16}"/);
    expect(createPgvectorSchemaPlan("A/B", vectorIndex())[1]).not.toBe(createPgvectorSchemaPlan("A B", vectorIndex())[1]);
    const text = createRetrievalIrFromPredicate({ id: vectorIndex().id, name: vectorIndex().name, fields: [{ name: "category", capabilities: ["searchable"] }] }, { kind: "text", query: literal("x"), fields: ["category"] });
    expect(() => createQdrantQueryPlan("app", vectorIndex(), text)).toThrow(QdrantPlanError);
    expect(() => createPgvectorQueryPlan("table", vectorIndex(), text)).toThrow(PgvectorPlanError);
    expect(() => createOpenSearchVectorQueryPlan("app", vectorIndex(), text)).toThrow("OpenSearch k-NN cannot execute");
    const parameter = vectorRetrieval({ kind: "equals", field: "category", value: { kind: "parameter", name: "category" } });
    expect(() => createQdrantQueryPlan("app", vectorIndex(), parameter)).toThrow("Unbound retrieval parameter");
    expect(() => createPgvectorQueryPlan("table", vectorIndex(), parameter)).toThrow("Unbound retrieval parameter");
    expect(() => createOpenSearchVectorQueryPlan("app", vectorIndex(), parameter)).toThrow("Unbound retrieval parameter");
    for (const [name, plan] of [
      ["Qdrant", () => createQdrantQueryPlan("app", vectorIndex(), { ...vectorRetrieval(), indexId: "other" })],
      ["pgvector", () => createPgvectorQueryPlan("table", vectorIndex(), { ...vectorRetrieval(), indexId: "other" })],
      ["OpenSearch", () => createOpenSearchVectorQueryPlan("app", vectorIndex(), { ...vectorRetrieval(), indexId: "other" })],
    ] as const) expect(plan, name).toThrow("does not match");
    const wrongDimensions = { ...vectorRetrieval(), predicate: { ...vector, vector: [1, 2] } } as RetrievalIr;
    expect(() => createQdrantQueryPlan("app", vectorIndex(), wrongDimensions)).toThrow("3 finite dimensions");
    expect(() => createPgvectorQueryPlan("table", vectorIndex(), wrongDimensions)).toThrow("3 finite dimensions");
    expect(() => createOpenSearchVectorQueryPlan("app", vectorIndex(), wrongDimensions)).toThrow("3 finite dimensions");
  });
});

describe("Qdrant and pgvector adapter lifecycles", () => {
  it("binds generation tokens to their originating index and uses collision-resistant physical names", async () => {
    const other = { ...vectorIndex(), id: "vector.other", name: "A B" };
    const punctuation = { ...vectorIndex(), id: "vector.punctuation", name: "!!!" };

    const openFetch = vi.fn(async () => new Response(null, { status: 204 }));
    const open = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "!!!", generationId: () => "same", fetch: openFetch as typeof globalThis.fetch });
    const openGeneration = await open.beginReindex(vectorIndex());
    const openCalls = openFetch.mock.calls.length;
    await expect(open.beginReindex(vectorIndex())).rejects.toThrow("already exists");
    await expect(open.upsert(other, { id: "x", vector: [1, 0, 0], metadata: {} }, openGeneration)).rejects.toThrow("does not belong");
    await expect(open.activate(other, openGeneration)).rejects.toThrow("does not belong");
    await expect(open.abort(other, openGeneration)).rejects.toThrow("does not belong");
    await expect(open.abort(vectorIndex(), "unknown")).rejects.toThrow("does not belong");
    expect(openFetch).toHaveBeenCalledTimes(openCalls);
    await open.abort(vectorIndex(), openGeneration);
    const openAfterAbort = openFetch.mock.calls.length;
    await expect(open.activate(vectorIndex(), openGeneration)).rejects.toThrow("does not belong");
    expect(openFetch).toHaveBeenCalledTimes(openAfterAbort);
    expect(createOpenSearchVectorIndexPlan("!!!", punctuation).alias).toMatch(/^index-[a-f0-9]{16}$/);
    expect(createOpenSearchVectorIndexPlan("app", { ...other, name: "A/B" }).alias)
      .not.toBe(createOpenSearchVectorIndexPlan("app", other).alias);

    const qdrantFetch = vi.fn(async () => new Response(null, { status: 204 }));
    const qdrant = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "!!!", generationId: () => "same", fetch: qdrantFetch as typeof globalThis.fetch });
    const qdrantGeneration = await qdrant.beginReindex(vectorIndex());
    const qdrantCalls = qdrantFetch.mock.calls.length;
    await expect(qdrant.beginReindex(vectorIndex())).rejects.toThrow("already exists");
    await expect(qdrant.upsert(other, { id: "x", vector: [1, 0, 0], metadata: {} }, qdrantGeneration)).rejects.toThrow("does not belong");
    await expect(qdrant.activate(other, qdrantGeneration)).rejects.toThrow("does not belong");
    await expect(qdrant.abort(other, qdrantGeneration)).rejects.toThrow("does not belong");
    await expect(qdrant.abort(vectorIndex(), "unknown")).rejects.toThrow("does not belong");
    expect(qdrantFetch).toHaveBeenCalledTimes(qdrantCalls);
    await qdrant.abort(vectorIndex(), qdrantGeneration);
    const qdrantAfterAbort = qdrantFetch.mock.calls.length;
    await expect(qdrant.activate(vectorIndex(), qdrantGeneration)).rejects.toThrow("does not belong");
    expect(qdrantFetch).toHaveBeenCalledTimes(qdrantAfterAbort);
    expect(createQdrantCollectionPlan("!!!", punctuation, "???").collection).toMatch(/^[a-z0-9_-]+$/);
    expect(createQdrantCollectionPlan("app", { ...other, name: "A/B" }, "g").collection)
      .not.toBe(createQdrantCollectionPlan("app", other, "g").collection);

    const pgQuery = vi.fn(async () => ({ rows: [] }));
    const pgvector = createPgvectorAdapter({ client: { query: pgQuery } as never, namespace: "!!!", generationId: () => "same" });
    const pgGeneration = await pgvector.beginReindex(vectorIndex());
    const pgCalls = pgQuery.mock.calls.length;
    await expect(pgvector.beginReindex(vectorIndex())).rejects.toThrow("already exists");
    await expect(pgvector.upsert(other, { id: "x", vector: [1, 0, 0], metadata: {} }, pgGeneration)).rejects.toThrow("does not belong");
    await expect(pgvector.activate(other, pgGeneration)).rejects.toThrow("does not belong");
    await expect(pgvector.abort(other, pgGeneration)).rejects.toThrow("does not belong");
    await expect(pgvector.abort(vectorIndex(), "unknown")).rejects.toThrow("does not belong");
    expect(pgQuery).toHaveBeenCalledTimes(pgCalls);
    await pgvector.abort(vectorIndex(), pgGeneration);
    const pgAfterAbort = pgQuery.mock.calls.length;
    await expect(pgvector.activate(vectorIndex(), pgGeneration)).rejects.toThrow("does not belong");
    expect(pgQuery).toHaveBeenCalledTimes(pgAfterAbort);
  });

  it("executes Qdrant generations, alias replacement, fallback identities, empty results, 204, and errors", async () => {
    const requests: Array<{ path: string; method: string; body?: unknown }> = [];
    let query = 0;
    const fetch = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
      const path = new URL(String(input)).pathname;
      requests.push({ path, method: String(init.method), ...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}) });
      if (path.endsWith("/points/query")) {
        query++;
        return query === 1
          ? Response.json({ result: { points: [{ id: 42, score: 0.2 }, { id: "provider", score: 0.8, payload: { _slopmissle_id: "domain", category: "shoe", featured: true, rank: 2, note: null } }] } })
          : Response.json({});
      }
      return new Response(null, { status: 204 });
    });
    let generationNumber = 0;
    const adapter = createQdrantVectorAdapter({ endpoint: "https://qdrant.test/root/", namespace: "App", fetch: fetch as typeof globalThis.fetch, generationId: () => `G ${++generationNumber}` });
    const generation = await adapter.beginReindex(vectorIndex());
    await adapter.upsert(vectorIndex(), { id: "domain", vector: [1, 0, 0], metadata: { category: "shoe" } }, generation);
    await adapter.upsert(vectorIndex(), { id: "active", vector: [0, 1, 0], metadata: {} });
    await adapter.delete(vectorIndex(), "domain");
    await adapter.activate(vectorIndex(), generation);
    const afterActivation = fetch.mock.calls.length;
    await expect(adapter.activate(vectorIndex(), generation)).rejects.toThrow("does not belong");
    await expect(adapter.upsert(vectorIndex(), { id: "late", vector: [1, 0, 0], metadata: {} }, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(vectorIndex(), generation)).rejects.toThrow("does not belong");
    expect(fetch).toHaveBeenCalledTimes(afterActivation);
    const replacement = await adapter.beginReindex(vectorIndex());
    await adapter.activate(vectorIndex(), replacement);
    await expect(adapter.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([
      { id: "42", score: 0.2, metadata: {} }, { id: "domain", score: 0.8, metadata: { category: "shoe", featured: true, rank: 2, note: null } },
    ]);
    await expect(adapter.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([]);
    expect(generation).toMatch(/^app-vector-products-product-meaning-g-1-[a-f0-9]{16}$/);
    expect((requests.filter(({ path }) => path === "/collections/aliases")[1]?.body as { actions: unknown[] }).actions).toHaveLength(2);

    const failureResponses = [new Response(null, { status: 204 }), new Response("backend detail", { status: 503 })];
    const failing = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "x", generationId: () => "g", fetch: vi.fn(async () => failureResponses.shift()!) as typeof globalThis.fetch });
    const failingGeneration = await failing.beginReindex(vectorIndex());
    await expect(failing.abort(vectorIndex(), failingGeneration)).rejects.toThrow(`Qdrant DELETE /collections/${failingGeneration} failed with 503: backend detail`);

    const defaultGeneration = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "default", fetch: vi.fn(async () => new Response(null, { status: 204 })) as typeof globalThis.fetch });
    await expect(defaultGeneration.beginReindex(vectorIndex())).resolves.toMatch(/^default-vector-products-product-meaning-\d+-[a-f0-9]{16}$/);
  });

  it("executes pgvector inactive and active lifecycle paths and metric score mappings", async () => {
    const calls: Array<{ text: string; values?: readonly unknown[] }> = [];
    const rows: unknown[][] = [];
    const query = vi.fn(async (text: string, values?: readonly unknown[]) => {
      calls.push({ text, ...(values === undefined ? {} : { values }) });
      return { rows: rows.shift() ?? [] };
    });
    const client: PgvectorClient = {
      query: async <TResult extends Record<string, unknown>>(text: string, values?: readonly unknown[]) =>
        query(text, values) as Promise<{ rows: TResult[] }>,
    };
    const cosine = createPgvectorAdapter({ client, namespace: "My App", generationId: () => "G 1" });
    await expect(cosine.delete(vectorIndex(), "x")).resolves.toBeUndefined();
    await expect(cosine.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([]);
    await expect(cosine.upsert(vectorIndex(), { id: "x", vector: [1, 0, 0], metadata: {} })).rejects.toThrow("No active pgvector generation");
    const generation = await cosine.beginReindex(vectorIndex());
    await cosine.upsert(vectorIndex(), { id: "x", vector: [1, 0, 0], metadata: { category: "shoe" } }, generation);
    await cosine.activate(vectorIndex(), generation);
    const afterActivation = query.mock.calls.length;
    await expect(cosine.activate(vectorIndex(), generation)).rejects.toThrow("does not belong");
    await expect(cosine.upsert(vectorIndex(), { id: "late", vector: [1, 0, 0], metadata: {} }, generation)).rejects.toThrow("does not belong");
    await expect(cosine.abort(vectorIndex(), generation)).rejects.toThrow("does not belong");
    expect(query).toHaveBeenCalledTimes(afterActivation);
    await cosine.upsert(vectorIndex(), { id: "y", vector: [0, 1, 0], metadata: {} });
    await cosine.delete(vectorIndex(), "y");
    rows.push([{ id: "x", metadata: { category: "shoe", featured: true, rank: 2, note: null }, distance: "0.25" }]);
    await expect(cosine.query(vectorIndex(), vectorRetrieval())).resolves.toEqual([{ id: "x", score: 0.75, metadata: { category: "shoe", featured: true, rank: 2, note: null } }]);
    expect(generation).toBe("My App_vector.products_Product Meaning_G 1");
    expect(calls.some(({ text }) => text.includes("ON CONFLICT"))).toBe(true);
    expect(calls.some(({ text }) => text.startsWith("DELETE FROM"))).toBe(true);

    for (const [metric, distance, score] of [["dot", 2, -2], ["euclidean", 3, -3]] as const) {
      const adapter = createPgvectorAdapter({ client, namespace: metric, generationId: () => "active" });
      const active = await adapter.beginReindex(vectorIndex(metric));
      await adapter.activate(vectorIndex(metric), active);
      rows.push([{ id: metric, metadata: {}, distance }]);
      await expect(adapter.query(vectorIndex(metric), vectorRetrieval())).resolves.toEqual([{ id: metric, score, metadata: {} }]);
    }
    const defaultGeneration = createPgvectorAdapter({ client, namespace: "default" });
    await expect(defaultGeneration.beginReindex(vectorIndex())).resolves.toMatch(/^default_vector.products_Product Meaning_\d+$/);
  });

  it("rejects malformed vector documents and backend matches before exposing invalid runtime values", async () => {
    const badDocument = { id: "bad", vector: [1, Number.NaN], metadata: {} };
    const qdrantFetch = vi.fn(async () => Response.json({ result: { points: [{ id: {}, score: "high", payload: [] }] } }));
    const qdrant = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "x", fetch: qdrantFetch as typeof globalThis.fetch });
    await expect(qdrant.upsert(vectorIndex(), badDocument)).rejects.toThrow("3 finite dimensions");
    await expect(qdrant.query(vectorIndex(), vectorRetrieval())).rejects.toThrow("scalar id and finite score");

    const openSearchFetch = vi.fn(async () => Response.json({ hits: { hits: [{ _id: 1, _score: Number.NaN, _source: { metadata: [] } }] } }));
    const openSearch = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "x", fetch: openSearchFetch as typeof globalThis.fetch });
    await expect(openSearch.upsert(vectorIndex(), badDocument)).rejects.toThrow("3 finite dimensions");
    await expect(openSearch.query(vectorIndex(), vectorRetrieval())).rejects.toThrow("string id and finite score");

    const client = { query: vi.fn(async () => ({ rows: [{ id: 1, metadata: null, distance: "not-a-number" }] })) };
    const pgvector = createPgvectorAdapter({ client: client as never, namespace: "x", generationId: () => "active" });
    await expect(pgvector.upsert(vectorIndex(), badDocument)).rejects.toThrow("3 finite dimensions");
    const active = await pgvector.beginReindex(vectorIndex());
    client.query.mockClear();
    await pgvector.activate(vectorIndex(), active);
    await expect(pgvector.query(vectorIndex(), vectorRetrieval())).rejects.toThrow("string id, scalar metadata, and finite distance");
    expect(qdrantFetch).toHaveBeenCalledOnce();
    expect(openSearchFetch).toHaveBeenCalledOnce();
    expect(client.query).toHaveBeenCalledOnce();
    const malformedClient = { query: vi.fn(async () => ({ rows: null })) };
    const malformedRows = createPgvectorAdapter({ client: malformedClient as never, namespace: "x", generationId: () => "active" });
    const malformedActive = await malformedRows.beginReindex(vectorIndex());
    await malformedRows.activate(vectorIndex(), malformedActive);
    await expect(malformedRows.query(vectorIndex(), vectorRetrieval())).rejects.toThrow("rows must be an array");

    for (const [payload, message] of [
      [null, "response must be an object"],
      [{ result: [] }, "result must be an object"],
      [{ result: { points: {} } }, "points must be an array"],
      [{ result: { points: [null] } }, "point must be an object"],
      [{ result: { points: [{ id: "x", score: 1, payload: [] }] } }, "payload must contain scalar values"],
    ] as const) {
      const malformed = createQdrantVectorAdapter({ endpoint: "https://qdrant.test", namespace: "x", fetch: vi.fn(async () => Response.json(payload)) as typeof globalThis.fetch });
      await expect(malformed.query(vectorIndex(), vectorRetrieval())).rejects.toThrow(message);
    }
    for (const [payload, message] of [
      [null, "response must be an object"],
      [{ hits: { hits: {} } }, "hits must be an array"],
      [{ hits: { hits: [null] } }, "hit must be an object"],
      [{ hits: { hits: [{ _id: "x", _score: 1, _source: [] }] } }, "source must be an object"],
      [{ hits: { hits: [{ _id: "x", _score: 1, _source: { metadata: [] } }] } }, "metadata must contain scalar values"],
    ] as const) {
      const malformed = createOpenSearchVectorAdapter({ endpoint: "https://search.test", indexPrefix: "x", fetch: vi.fn(async () => Response.json(payload)) as typeof globalThis.fetch });
      await expect(malformed.query(vectorIndex(), vectorRetrieval())).rejects.toThrow(message);
    }
  });
});

describe("malformed OpenSearch search responses", () => {
  it.each([
    [[], "response must be an object"],
    [{ hits: [] }, "hits must be an object"],
    [{ hits: { hits: {} } }, "hit list must be an array"],
    [{ hits: { total: -1, hits: [] } }, "total must be a non-negative"],
    [{ hits: { hits: [null] } }, "hit must be an object"],
    [{ hits: { hits: [{ _id: 1 }] } }, "id must be a non-empty string"],
    [{ hits: { hits: [{ _id: "x", _source: [] }] } }, "source must be an object"],
  ])("rejects backend shape %#", async (payload, message) => {
    const adapter = createOpenSearchAdapter({ endpoint: "https://search.test", indexPrefix: "x", fetch: vi.fn(async () => Response.json(payload)) as typeof globalThis.fetch });
    await expect(adapter.query(searchIndex, createRetrievalIrFromPredicate(searchIndex, { kind: "matchAll" }))).rejects.toThrow(message);
  });
});
