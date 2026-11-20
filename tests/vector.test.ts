import { describe, expect, it } from "vitest";
import { compileProject, CompileError } from "@slopmissle/dsl";
import { createRetrievalIrFromPredicate } from "@slopmissle/ir";
import {
  assembleRuntime,
  createHttpEmbeddingAdapter,
  createMemoryVectorStoreAdapter,
  createVectorRuntime,
  type EmbeddingAdapter,
  type VectorIndexDefinition,
} from "@slopmissle/runtime";
import { createQdrantCollectionPlan, createQdrantQueryPlan, createQdrantVectorAdapter } from "@slopmissle/vector-qdrant";
import { createPgvectorQueryPlan, createPgvectorSchemaPlan } from "@slopmissle/vector-pgvector";
import { createOpenSearchVectorIndexPlan, createOpenSearchVectorQueryPlan } from "@slopmissle/search-opensearch";
import { emitTypeScript } from "@slopmissle/typescript";

const source = `app SemanticSearch
entity Article {
  headline: string required
  details: string required
  tag: string required
}
persistence Primary { stores Article consistency transactional }
outbox Events { using Primary retries 4 backoff exponential }
event ArticleChanged { id: string required }
mutation ChangeArticle(id: string) {
  transaction { emit ArticleChanged { id: id } }
}
vectorIndex ArticleMeaning identity "vector-index.article" {
  source Article
  documentId id
  embed headline, details
  dimensions 3
  metric cosine
  metadata tag
  refreshOn ArticleChanged
  consistency eventual
}
embeddingProvider LocalEmbeddings {
  for ArticleMeaning
  protocol local
  model "test-embedding-v1"
  dimensions 3
  authentication none
}
vectorAdapter LocalVectors {
  for ArticleMeaning
  protocol qdrant
  url "QDRANT_URL"
  namespace "semantic-local"
  authentication none
}
deployment LocalRuntime {
  environment local
  bindEmbedding LocalEmbeddings
  bindVector LocalVectors
}
target Local { persistence Primary dialect sqlite deployment LocalRuntime }`;

const definition: VectorIndexDefinition = {
  id: "vector-index.article",
  name: "ArticleMeaning",
  source: "Article",
  documentId: "id",
  inputFields: ["headline", "details"],
  dimensions: 3,
  metric: "cosine",
  metadataFields: ["tag"],
  refreshEvents: ["ArticleChanged"],
  consistency: "eventual",
};

describe("vector indexes and provider execution plans", () => {
  it("lowers deployment-selected embedding and vector providers into canonical and runtime IR", () => {
    const project = compileProject(source);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "vectorIndex", id: "vector-index.article", dimensions: 3, metric: "cosine" }),
      expect.objectContaining({ kind: "embeddingProvider", protocol: "local", model: "test-embedding-v1" }),
      expect.objectContaining({ kind: "vectorAdapter", protocol: "qdrant", namespace: "semantic-local" }),
    ]));
    expect(assembleRuntime(project.application, project.targets[0]!).vectorIndexes).toEqual([
      expect.objectContaining({
        name: "ArticleMeaning",
        inputFields: ["headline", "details"],
        embedding: expect.objectContaining({ protocol: "local", dimensions: 3 }),
        adapter: expect.objectContaining({ protocol: "qdrant", urlConfigurationKey: "QDRANT_URL" }),
      }),
    ]);
    expect(emitTypeScript(project.application)).toContain("applicationVectorIndexes");
  });

  it("rejects dimension drift and non-text embedding inputs", () => {
    expect(() => compileProject(source.replace("dimensions 3\n  authentication", "dimensions 4\n  authentication")))
      .toThrowError(CompileError);
    expect(() => compileProject(source.replace("tag: string required", "tag: integer required").replace("embed headline, details", "embed headline, tag")))
      .toThrowError(CompileError);
  });

  it("embeds, reindexes, filters, and ranks through the reference runtime", async () => {
    const embedding: EmbeddingAdapter = {
      name: "test", model: "test-v1", dimensions: 3,
      async embed(inputs) {
        return inputs.map((input) => input.toLowerCase().includes("pizza") ? [1, 0, 0] : [0, 1, 0]);
      },
    };
    const runtime = createVectorRuntime({
      definitions: [definition], embedding, store: createMemoryVectorStoreAdapter(),
    });
    await runtime.reindex("ArticleMeaning", [
      { id: "pizza", headline: "Pizza", details: "Italian food", tag: "food" },
      { id: "taco", headline: "Tacos", details: "Mexican food", tag: "food" },
      { id: "travel", headline: "Rome", details: "Travel guide", tag: "travel" },
    ]);
    const result = await runtime.query("ArticleMeaning", {
      text: "best pizza", filters: [{ field: "tag", operator: "equals", value: "food" }], limit: 2,
    });
    expect(result.map((item) => item.id)).toEqual(["pizza", "taco"]);
    await expect(runtime.query("ArticleMeaning", { vector: [1, 2] })).rejects.toThrow("3 finite dimensions");
  });

  it("produces inspectable Qdrant, pgvector, and OpenSearch k-NN plans from the same retrieval IR", () => {
    const retrieval = createRetrievalIrFromPredicate(
      { id: definition.id, name: definition.name, fields: [{ name: "tag", capabilities: ["filterable", "stored"] }] },
      { kind: "and", predicates: [
        { kind: "vector", field: "embedding", vector: [1, 0, 0], neighbors: 5 },
        { kind: "equals", field: "tag", value: { kind: "literal", value: "food" } },
      ] },
      { limit: 5 },
    );

    expect(createQdrantCollectionPlan("app", definition, "g1")).toMatchObject({
      body: { vectors: { size: 3, distance: "Cosine" } },
    });
    expect(createQdrantQueryPlan("app", definition, retrieval).body).toMatchObject({
      query: [1, 0, 0], filter: { key: "tag", match: { value: "food" } },
    });
    expect(createPgvectorSchemaPlan("article_g1", definition)[2]).toContain("vector_cosine_ops");
    const pg = createPgvectorQueryPlan("article_g1", definition, retrieval);
    expect(pg.text).toContain("embedding <=> $1::vector");
    expect(pg.values).toContain('"food"');
    expect(createOpenSearchVectorIndexPlan("app", definition).body).toMatchObject({
      settings: { index: { knn: true } },
      mappings: { properties: { embedding: { type: "knn_vector", dimension: 3 } } },
    });
    expect(createOpenSearchVectorQueryPlan("app", definition, retrieval).body).toMatchObject({
      query: { bool: { must: [{ knn: { embedding: { vector: [1, 0, 0], k: 5 } } }] } },
    });
  });

  it("executes OpenAI-compatible embedding requests and Qdrant plans over real HTTP shapes", async () => {
    const embeddingRequests: Array<{ headers: Headers; body: unknown }> = [];
    const embedding = createHttpEmbeddingAdapter({
      endpoint: "https://embedding.example.test/v1/embeddings",
      model: "model-v1",
      dimensions: 3,
      apiKey: "secret",
      protocol: "openai",
      fetch: (async (_input, init) => {
        embeddingRequests.push({ headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
        return Response.json({ data: [
          { index: 1, embedding: [0, 1, 0] },
          { index: 0, embedding: [1, 0, 0] },
        ] });
      }) as typeof globalThis.fetch,
    });
    await expect(embedding.embed(["first", "second"])).resolves.toEqual([[1, 0, 0], [0, 1, 0]]);
    expect(embeddingRequests[0]).toMatchObject({
      body: { model: "model-v1", input: ["first", "second"], dimensions: 3 },
    });
    expect(embeddingRequests[0]!.headers.get("authorization")).toBe("Bearer secret");

    const requests: Array<{ url: string; body?: unknown }> = [];
    const qdrant = createQdrantVectorAdapter({
      endpoint: "https://qdrant.example.test",
      namespace: "app",
      apiKey: "qdrant-secret",
      generationId: () => "g1",
      fetch: (async (input, init) => {
        const url = String(input);
        requests.push({ url, ...(typeof init?.body === "string" ? { body: JSON.parse(init.body) } : {}) });
        return Response.json(url.endsWith("/points/query")
          ? { result: { points: [{ id: "provider-id", score: 0.9, payload: { _slopmissle_id: "article-1", tag: "food" } }] } }
          : { result: true });
      }) as typeof globalThis.fetch,
    });
    const generation = await qdrant.beginReindex(definition);
    await qdrant.upsert(definition, { id: "article-1", vector: [1, 0, 0], metadata: { tag: "food" } }, generation);
    await qdrant.activate(definition, generation);
    const retrieval = createRetrievalIrFromPredicate(
      { id: definition.id, name: definition.name, fields: [{ name: "tag", capabilities: ["filterable"] }] },
      { kind: "vector", field: "embedding", vector: [1, 0, 0], neighbors: 1 },
      { limit: 1 },
    );
    await expect(qdrant.query(definition, retrieval)).resolves.toEqual([
      { id: "article-1", score: 0.9, metadata: { tag: "food" } },
    ]);
    expect(requests[1]?.body).toMatchObject({
      points: [{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), payload: { _slopmissle_id: "article-1" } }],
    });
  });
});
