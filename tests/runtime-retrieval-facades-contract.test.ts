import { describe, expect, it, vi } from "vitest";
import { createRetrievalIrFromPredicate, type RetrievalIr, type RetrievalPredicate } from "@slopmissle/ir";
import {
  createDeterministicEmbeddingAdapter,
  createHttpEmbeddingAdapter,
  createMemorySearchAdapter,
  createMemoryVectorStoreAdapter,
  createSearchRuntime,
  createVectorRuntime,
  RuntimeSearchError,
  RuntimeVectorError,
  type EmbeddingAdapter,
  type SearchAdapter,
  type SearchIndexDefinition,
  type VectorIndexDefinition,
  type VectorStoreAdapter,
} from "@slopmissle/runtime";

const search: SearchIndexDefinition = {
  id: "search.one", name: "SearchOne", source: "Thing", documentId: "id",
  fields: [
    { name: "text", type: "text", capabilities: ["searchable", "stored"] },
    { name: "tag", type: "keyword", capabilities: ["filterable", "sortable", "stored"] },
    { name: "rank", type: "integer", capabilities: ["filterable", "sortable", "stored"] },
    { name: "flag", type: "boolean", capabilities: ["sortable", "stored"] },
    { name: "misc", type: "keyword", capabilities: ["sortable", "stored"] },
  ],
  refreshEvents: ["Changed"], consistency: "eventual",
};
const searchTwo = { ...search, id: "search.two", name: "SearchTwo" };

const vector: VectorIndexDefinition = {
  id: "vector.one", name: "VectorOne", source: "Thing", documentId: "id",
  inputFields: ["title", "body"], dimensions: 2, metric: "cosine",
  metadataFields: ["tag", "rank"], refreshEvents: ["Changed"], consistency: "eventual",
};
const vectorTwo = { ...vector, id: "vector.two", name: "VectorTwo" };
const embedding: EmbeddingAdapter = {
  name: "fixture", model: "fixture-v1", dimensions: 2,
  async embed(inputs) { return inputs.map((input) => input.includes("right") ? [1, 0] : [0, 1]); },
};

function retrieval(indexId: string, predicate: RetrievalPredicate, options: {
  sort?: RetrievalIr["sort"]; limit?: number; offset?: number;
} = {}): RetrievalIr {
  return createRetrievalIrFromPredicate(
    { id: indexId, name: indexId, fields: [
      { name: "text", capabilities: ["searchable", "stored"] },
      { name: "tag", capabilities: ["filterable", "sortable", "stored"] },
      { name: "rank", capabilities: ["filterable", "sortable", "stored"] },
      { name: "flag", capabilities: ["sortable", "stored"] },
      { name: "misc", capabilities: ["sortable", "stored"] },
    ] },
    predicate,
    {
      limit: options.limit ?? 20,
      offset: options.offset ?? 0,
      ...(options.sort === undefined ? {} : { sort: options.sort }),
    },
  );
}

describe("runtime search facade", () => {
  it("projects and delegates CRUD while validating names and scalar identifiers", async () => {
    const adapter = createMemorySearchAdapter();
    const runtime = createSearchRuntime({ definitions: [search], adapter });
    expect(runtime.project("SearchOne", { id: 7, text: "x", tag: "a", rank: 1 })).toEqual({
      id: "7", fields: { text: "x", tag: "a", rank: 1, flag: undefined, misc: undefined },
    });
    expect(() => runtime.project("missing", {})).toThrow("Unknown search index missing");
    expect(() => runtime.project("SearchOne", { id: null })).toThrow("requires scalar ID id");
    await runtime.upsert("SearchOne", { id: "x", text: "hello", tag: "a", rank: 1 });
    expect((await runtime.query("SearchOne")).items.map((item) => item.id)).toEqual(["x"]);
    await runtime.delete("SearchOne", "x");
    expect((await runtime.query("SearchOne")).items).toEqual([]);
    await expect(runtime.delete("missing", "x")).rejects.toThrow("Unknown search index missing");
  });

  it("validates pagination, filters, sorts, and provider compatibility", async () => {
    const memory = createMemorySearchAdapter();
    const runtime = createSearchRuntime({ definitions: [search], adapter: memory });
    for (const limit of [0, 1001, 1.5]) await expect(runtime.query("SearchOne", { limit })).rejects.toThrow("integer from 1 to 1000");
    for (const offset of [-1, 1.5]) await expect(runtime.query("SearchOne", { offset })).rejects.toThrow("non-negative integer");
    await expect(runtime.query("SearchOne", { filters: [{ field: "missing", operator: "equals", value: 1 }] })).rejects.toThrow("not filterable");
    await expect(runtime.query("SearchOne", { filters: [{ field: "rank", operator: "in", value: 1 }] })).rejects.toThrow("requires an array");
    await expect(runtime.query("SearchOne", { sort: [{ field: "text", direction: "ascending" }] })).rejects.toThrow("not sortable");
    const incompatible: SearchAdapter = { ...memory, retrieval: { name: "none", capabilities: new Set(), allowApplicationFallback: false } };
    await expect(createSearchRuntime({ definitions: [search], adapter: incompatible }).query("SearchOne", { text: "x" }))
      .rejects.toThrow(/provider none cannot execute .*textSearch/);
  });

  it("refreshes matching definitions, ignores unrelated events, and projects loaded or deleted entities", async () => {
    const adapter = createMemorySearchAdapter();
    const upsert = vi.spyOn(adapter, "upsert");
    const remove = vi.spyOn(adapter, "delete");
    const runtime = createSearchRuntime({ definitions: [search, searchTwo], adapter });
    const load = vi.fn(async (_source: string, id: string) => id === "1" ? { id: 1, text: "one", tag: "a", rank: 1 } : undefined);
    await runtime.refresh("Other", {}, load);
    expect(load).not.toHaveBeenCalled();
    await runtime.refresh("Changed", { id: 1 }, load);
    expect(upsert).toHaveBeenCalledTimes(2);
    await runtime.refresh("Changed", { id: "2" }, load);
    expect(remove).toHaveBeenCalledTimes(2);
    await expect(runtime.refresh("Changed", {}, load)).rejects.toThrow("lacks id");
  });

  it("aborts failed reindexes without masking the primary error and handles async sources", async () => {
    const memory = createMemorySearchAdapter();
    const abort = vi.fn(async () => { throw new Error("abort failed"); });
    const adapter: SearchAdapter = { ...memory, abort, async upsert() { throw new Error("primary"); } };
    const runtime = createSearchRuntime({ definitions: [search], adapter });
    await expect(runtime.reindex("SearchOne", [{ id: "x" }])).rejects.toThrow("primary");
    expect(abort).toHaveBeenCalledOnce();
    const ok = createSearchRuntime({ definitions: [search], adapter: memory });
    async function* rows() { yield { id: "1", text: "one" }; yield { id: "2", text: "two" }; }
    await expect(ok.reindex("SearchOne", rows())).resolves.toMatchObject({ documents: 2 });
  });

  it("binds memory generations to one index and consumes them on activation or abort", async () => {
    const adapter = createMemorySearchAdapter();
    const generation = await adapter.beginReindex(search);
    await expect(adapter.upsert(searchTwo, { id: "x", fields: {} }, generation)).rejects.toThrow("does not belong");
    await expect(adapter.activate(searchTwo, generation)).rejects.toThrow("does not belong");
    await expect(adapter.abort(searchTwo, generation)).rejects.toThrow("does not belong");
    await adapter.upsert(search, { id: "x", fields: { text: "x" } }, generation);
    await adapter.activate(search, generation);
    await expect(adapter.activate(search, generation)).rejects.toThrow("does not belong");
    await expect(adapter.upsert(search, { id: "y", fields: {} }, generation)).rejects.toThrow("does not belong");
    const aborted = await adapter.beginReindex(search);
    await adapter.abort(search, aborted);
    await expect(adapter.abort(search, aborted)).rejects.toThrow("does not belong");
  });

  it("evaluates every memory predicate and stable value ordering branch", async () => {
    const adapter = createMemorySearchAdapter();
    await adapter.upsert(search, { id: "b", fields: { text: " Hello World ", tag: "b", rank: 2, flag: true, misc: { z: 1 } } });
    await adapter.upsert(search, { id: "a", fields: { text: undefined, tag: "a", rank: 1, flag: false, misc: null } });
    await adapter.upsert(search, { id: "c", fields: { text: "other", tag: "c", rank: null, flag: false, misc: undefined } });
    const ids = async (predicate: RetrievalPredicate, sort: RetrievalIr["sort"] = []) =>
      (await adapter.query(search, retrieval(search.id, predicate, { sort }))).items.map((item) => item.id);
    await expect(ids({ kind: "matchAll" })).resolves.toEqual(["a", "b", "c"]);
    await expect(ids({ kind: "text", query: { kind: "literal", value: " hello " }, fields: ["text"] })).resolves.toEqual(["b"]);
    await expect(ids({ kind: "text", query: { kind: "literal", value: "" }, fields: ["text"] })).resolves.toHaveLength(3);
    await expect(ids({ kind: "equals", field: "tag", value: { kind: "literal", value: "a" } })).resolves.toEqual(["a"]);
    await expect(ids({ kind: "in", field: "tag", values: [{ kind: "literal", value: "a" }, { kind: "literal", value: "b" }] })).resolves.toEqual(["a", "b"]);
    await expect(ids({ kind: "range", field: "rank", lower: { value: { kind: "literal", value: 1 }, inclusive: false }, upper: { value: { kind: "literal", value: 2 }, inclusive: true } })).resolves.toEqual(["b"]);
    await expect(ids({ kind: "range", field: "rank", lower: { value: { kind: "literal", value: 1 }, inclusive: true }, upper: { value: { kind: "literal", value: 2 }, inclusive: false } })).resolves.toEqual(["a"]);
    const a = { kind: "equals", field: "tag", value: { kind: "literal", value: "a" } } as const;
    const b = { kind: "equals", field: "tag", value: { kind: "literal", value: "b" } } as const;
    await expect(ids({ kind: "and", predicates: [{ kind: "or", predicates: [a, b] }, { kind: "not", predicate: b }] })).resolves.toEqual(["a"]);
    await expect(ids({ kind: "matchAll" }, [{ field: "rank", direction: "descending" }])).resolves.toEqual(["c", "b", "a"]);
    await expect(ids({ kind: "matchAll" }, [{ field: "flag", direction: "ascending" }])).resolves.toEqual(["a", "c", "b"]);
    await expect(ids({ kind: "matchAll" }, [{ field: "misc", direction: "ascending" }])).resolves.toEqual(["b", "a", "c"]);
    await expect(ids({ kind: "equals", field: "tag", value: { kind: "parameter", name: "p" } })).rejects.toThrow("Unbound retrieval parameter p");
    await expect(ids({ kind: "vector", field: "embedding", vector: [1], neighbors: 1 })).rejects.toThrow("does not support vector");
    await expect(adapter.query(search, retrieval(searchTwo.id, { kind: "matchAll" }))).rejects.toThrow("does not match");
  });
});

describe("runtime vector facade", () => {
  it("projects scalar metadata, delegates CRUD, and validates embedding boundaries", async () => {
    const store = createMemoryVectorStoreAdapter();
    const runtime = createVectorRuntime({ definitions: [vector], embedding, store });
    await expect(runtime.project("missing", {})).rejects.toThrow("Unknown vector index");
    await expect(runtime.project("VectorOne", { id: null })).rejects.toThrow("requires scalar ID");
    await expect(runtime.project("VectorOne", { id: 1, title: 1, body: "x" })).rejects.toThrow("must be a string");
    for (const tag of [{}, Number.NaN, Number.POSITIVE_INFINITY]) {
      await expect(runtime.project("VectorOne", { id: 1, title: "right", body: "x", tag, rank: 1 })).rejects.toThrow("must be scalar");
    }
    await runtime.upsert("VectorOne", { id: 1, title: "right", body: "x", tag: null, rank: true });
    await runtime.delete("VectorOne", "1");
    const wrongDimensions = createVectorRuntime({ definitions: [vector], embedding: { ...embedding, dimensions: 3 }, store });
    await expect(wrongDimensions.project("VectorOne", { id: 1 })).rejects.toThrow("dimensions do not match");
    const wrongCount = createVectorRuntime({ definitions: [vector], embedding: { ...embedding, embed: async () => [] }, store });
    await expect(wrongCount.project("VectorOne", { id: 1, title: "x", body: "x" })).rejects.toThrow("wrong result count");
  });

  it("validates query shape, filters, compatibility, and text embedding cardinality", async () => {
    const store = createMemoryVectorStoreAdapter();
    const runtime = createVectorRuntime({ definitions: [vector], embedding, store });
    await expect(runtime.query("VectorOne", {})).rejects.toThrow("exactly one");
    await expect(runtime.query("VectorOne", { text: "x", vector: [1, 0] })).rejects.toThrow("exactly one");
    await expect(runtime.query("VectorOne", { vector: [1, Number.NaN] })).rejects.toThrow("finite dimensions");
    await expect(runtime.query("VectorOne", { vector: [1, 0], filters: [{ field: "missing", operator: "equals", value: "x" }] })).rejects.toThrow("not filterable");
    await expect(runtime.query("VectorOne", { vector: [1, 0], filters: [{ field: "tag", operator: "equals", value: [] }] })).rejects.toThrow("must be scalar");
    await expect(runtime.query("VectorOne", { vector: [1, 0], filters: [{ field: "tag", operator: "in", value: [] }] })).rejects.toThrow("requires values");
    await expect(runtime.query("VectorOne", { vector: [1, 0], filters: [{ field: "tag", operator: "in", value: "x" }] })).rejects.toThrow("requires values");
    await expect(runtime.query("VectorOne", { vector: [1, 0], filters: [{ field: "tag", operator: "in", value: ["x", {} as never] }] })).rejects.toThrow("must be scalar");
    const incompatible: VectorStoreAdapter = { ...store, retrieval: { name: "none", capabilities: new Set(), allowApplicationFallback: false } };
    await expect(createVectorRuntime({ definitions: [vector], embedding, store: incompatible }).query("VectorOne", { vector: [1, 0] }))
      .rejects.toThrow(/provider none cannot execute .*vectorSearch/);
    const wrongCount = createVectorRuntime({ definitions: [vector], embedding: { ...embedding, embed: async () => [[1, 0], [0, 1]] }, store });
    await expect(wrongCount.query("VectorOne", { text: "x" })).rejects.toThrow("wrong result count");
    const sparse = createVectorRuntime({ definitions: [vector], embedding: { ...embedding, embed: async () => Array(1) as number[][] }, store });
    await expect(sparse.query("VectorOne", { text: "x" })).rejects.toThrow("finite dimensions");
    await expect(sparse.project("VectorOne", { id: 1, title: "x", body: "x" })).rejects.toThrow("finite dimensions");
  });

  it("refreshes and reindexes while preserving primary failures over abort failures", async () => {
    const memory = createMemoryVectorStoreAdapter();
    const runtime = createVectorRuntime({ definitions: [vector], embedding, store: memory });
    const load = vi.fn(async (_source: string, id: string) => id === "1" ? { id: 1, title: "right", body: "x", tag: "a", rank: 1 } : undefined);
    await runtime.refresh("Other", {}, load);
    expect(load).not.toHaveBeenCalled();
    await runtime.refresh("Changed", { id: 1 }, load);
    await runtime.refresh("Changed", { id: 2 }, load);
    await expect(runtime.refresh("Changed", {}, load)).rejects.toThrow("lacks id");
    async function* rows() { yield { id: "1", title: "right", body: "x", tag: "a", rank: 1 }; }
    await expect(runtime.reindex("VectorOne", rows())).resolves.toMatchObject({ documents: 1 });
    const abort = vi.fn(async () => { throw new Error("abort failed"); });
    const failing: VectorStoreAdapter = { ...memory, abort, async upsert() { throw new Error("primary"); } };
    await expect(createVectorRuntime({ definitions: [vector], embedding, store: failing }).reindex("VectorOne", rows())).rejects.toThrow("primary");
    expect(abort).toHaveBeenCalledOnce();
  });

  it("binds and consumes memory vector generations", async () => {
    const store = createMemoryVectorStoreAdapter();
    const generation = await store.beginReindex(vector);
    const document = { id: "x", vector: [1, 0], metadata: { tag: "a" } };
    await expect(store.upsert(vectorTwo, document, generation)).rejects.toThrow("does not belong");
    await expect(store.activate(vectorTwo, generation)).rejects.toThrow("does not belong");
    await expect(store.abort(vectorTwo, generation)).rejects.toThrow("does not belong");
    await store.upsert(vector, document, generation);
    await store.activate(vector, generation);
    await expect(store.activate(vector, generation)).rejects.toThrow("does not belong");
    await expect(store.upsert(vector, document, generation)).rejects.toThrow("does not belong");
    const aborted = await store.beginReindex(vector);
    await store.abort(vector, aborted);
    await expect(store.abort(vector, aborted)).rejects.toThrow("does not belong");
    await expect(store.upsert(vector, { ...document, vector: [1] })).rejects.toThrow("finite dimensions");
  });

  it("evaluates vector predicate algebra, metrics, range bounds, and pagination", async () => {
    const make = async (definition: VectorIndexDefinition) => {
      const store = createMemoryVectorStoreAdapter();
      await store.upsert(definition, { id: "b", vector: [1, 0], metadata: { tag: "a", rank: 2 } });
      await store.upsert(definition, { id: "a", vector: [0, 0], metadata: { tag: "a", rank: 1 } });
      await store.upsert(definition, { id: "c", vector: [0, 1], metadata: { tag: "b", rank: null } });
      return store;
    };
    const store = await make(vector);
    const nearest: RetrievalPredicate = { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 10 };
    const raw = (predicate: RetrievalPredicate, limit = 20, offset = 0): RetrievalIr => ({
      ...retrieval(vector.id, nearest, { limit, offset }), predicate,
    });
    const run = (predicate: RetrievalPredicate, limit = 20, offset = 0) => store.query(vector, raw(predicate, limit, offset));
    await expect(run({ kind: "and", predicates: [nearest, { kind: "equals", field: "tag", value: { kind: "literal", value: "a" } }] })).resolves.toMatchObject([{ id: "b", score: 1 }, { id: "a", score: 0 }]);
    await expect(run({ kind: "or", predicates: [{ kind: "equals", field: "tag", value: { kind: "literal", value: "missing" } }, nearest] }, 1, 1)).resolves.toMatchObject([{ id: "a" }]);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "not", predicate: { kind: "in", field: "tag", values: [{ kind: "literal", value: "b" }] } }] })).resolves.toHaveLength(2);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "range", field: "rank", lower: { value: { kind: "literal", value: 1 }, inclusive: false }, upper: { value: { kind: "literal", value: 2 }, inclusive: true } }] })).resolves.toMatchObject([{ id: "b" }]);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "range", field: "rank", lower: { value: { kind: "literal", value: 1 }, inclusive: true } }] })).resolves.toHaveLength(2);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "range", field: "rank", upper: { value: { kind: "literal", value: 2 }, inclusive: false } }] })).resolves.toMatchObject([{ id: "a" }]);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "range", field: "rank", lower: { value: { kind: "literal", value: "x" }, inclusive: true }, upper: { value: { kind: "literal", value: "z" }, inclusive: true } }] })).resolves.toHaveLength(2);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "text", fields: ["tag"], query: { kind: "literal", value: "a" } }] })).resolves.toEqual([]);
    await expect(run({ kind: "and", predicates: [nearest, { kind: "equals", field: "tag", value: { kind: "parameter", name: "p" } }] })).rejects.toThrow("Unbound vector parameter p");
    await expect(store.query(vector, raw({ kind: "matchAll" }))).rejects.toThrow("requires a vector predicate");
    await expect(store.query(vector, retrieval(vectorTwo.id, nearest))).rejects.toThrow("does not match");
    for (const metric of ["dot", "euclidean"] as const) {
      const definition = { ...vector, id: `vector.${metric}`, metric };
      const metricStore = await make(definition);
      expect((await metricStore.query(definition, retrieval(definition.id, nearest)))[0]!.id).toBe("b");
    }
  });

  it("provides deterministic and HTTP embedding adapters across response/error shapes", async () => {
    const deterministic = createDeterministicEmbeddingAdapter({ dimensions: 2 });
    expect(deterministic).toMatchObject({ name: "deterministic-local", model: "deterministic-v1", dimensions: 2 });
    expect(await deterministic.embed(["AB", ""])).toEqual([[65 / 255, 66 / 255], [0, 0]]);
    expect(createDeterministicEmbeddingAdapter({ dimensions: 1, model: "custom" }).model).toBe("custom");

    const requests: RequestInit[] = [];
    const http = createHttpEmbeddingAdapter({ endpoint: "https://embed.test", model: "m", dimensions: 2, fetch: (async (_url, init) => {
      requests.push(init!); return Response.json({ embeddings: [[1, 0]] });
    }) as typeof fetch });
    expect(http.name).toBe("http-embeddings");
    await expect(http.embed(["x"])).resolves.toEqual([[1, 0]]);
    expect(new Headers(requests[0]!.headers).has("authorization")).toBe(false);

    const ordered = createHttpEmbeddingAdapter({ endpoint: "x", model: "m", dimensions: 2, protocol: "openai", apiKey: "k", fetch: (async () => Response.json({ data: [{ index: 1, embedding: [0, 1] }, { embedding: [1, 0] }] })) as typeof fetch });
    await expect(ordered.embed(["a", "b"])).resolves.toEqual([[1, 0], [0, 1]]);
    const failed = createHttpEmbeddingAdapter({ endpoint: "x", model: "m", dimensions: 2, fetch: (async () => new Response("x".repeat(600), { status: 503 })) as typeof fetch });
    await expect(failed.embed(["a"])).rejects.toThrow(new RegExp(`Embedding request failed \\(503\\): ${"x".repeat(500)}$`));
    for (const payload of [{}, { embeddings: [] }, { data: [{}] }, { embeddings: [[1, Number.NaN]] }]) {
      const malformed = createHttpEmbeddingAdapter({ endpoint: "x", model: "m", dimensions: 2, fetch: (async () => Response.json(payload)) as typeof fetch });
      await expect(malformed.embed(["a"])).rejects.toThrow(/wrong result count|finite dimensions/);
    }
    const priorFetch = globalThis.fetch;
    const defaultFetch = vi.fn(async () => Response.json({ data: [{ embedding: [1, 0] }] })) as typeof fetch;
    vi.stubGlobal("fetch", defaultFetch);
    try {
      await expect(createHttpEmbeddingAdapter({ endpoint: "x", model: "m", dimensions: 2, protocol: "openai" }).embed(["a"]))
        .resolves.toEqual([[1, 0]]);
    } finally {
      vi.stubGlobal("fetch", priorFetch);
    }
  });
});
