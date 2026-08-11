import {
  analyzeRetrievalCompatibility,
  splitVectorRetrieval,
  type RetrievalCapabilityProfile,
  type RetrievalIr,
  type RetrievalPredicate,
  type RetrievalValue,
} from "@slopmissle/ir";
import type { VectorDocument, VectorIndexDefinition, VectorMatch, VectorStoreAdapter } from "@slopmissle/runtime";
import { openSearchAlias, openSearchSegment } from "./plan.js";

export const openSearchVectorProfile: RetrievalCapabilityProfile = {
  name: "opensearch-knn",
  capabilities: new Set(["vectorSearch", "exactFilter", "setFilter", "rangeFilter", "booleanLogic", "offsetPagination"]),
  allowApplicationFallback: false,
};

const value = (item: RetrievalValue) => {
  if (item.kind === "parameter") throw new Error(`Unbound retrieval parameter ${item.name}`);
  return item.value;
};
const field = (name: string) => `metadata.${name}`;
const validMetadata = (value: unknown): value is Record<string, string | number | boolean | null> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value as Record<string, unknown>).every((item) =>
    item === null || typeof item === "string" || typeof item === "boolean" ||
    typeof item === "number" && Number.isFinite(item)
  );

function filterClause(predicate: RetrievalPredicate): Record<string, unknown> {
  switch (predicate.kind) {
    case "equals": return { term: { [field(predicate.field)]: value(predicate.value) } };
    case "in": return { terms: { [field(predicate.field)]: predicate.values.map(value) } };
    case "range": return { range: { [field(predicate.field)]: {
      ...(predicate.lower ? { [predicate.lower.inclusive ? "gte" : "gt"]: value(predicate.lower.value) } : {}),
      ...(predicate.upper ? { [predicate.upper.inclusive ? "lte" : "lt"]: value(predicate.upper.value) } : {}),
    } } };
    case "and": return { bool: { must: predicate.predicates.map(filterClause) } };
    case "or": return { bool: { should: predicate.predicates.map(filterClause), minimum_should_match: 1 } };
    case "not": return { bool: { must_not: [filterClause(predicate.predicate)] } };
    case "matchAll": return { match_all: {} };
    case "text":
    case "vector": throw new Error(`Unsupported OpenSearch vector metadata predicate ${predicate.kind}`);
  }
}

export function createOpenSearchVectorIndexPlan(prefix: string, index: VectorIndexDefinition) {
  const alias = openSearchAlias(prefix, index);
  const spaceType = index.metric === "cosine" ? "cosinesimil" : index.metric === "dot" ? "innerproduct" : "l2";
  return {
    alias,
    body: {
      settings: { index: { knn: true } },
      mappings: { dynamic: false, properties: {
        embedding: { type: "knn_vector", dimension: index.dimensions, method: { name: "hnsw", engine: "lucene", space_type: spaceType } },
        metadata: { type: "object", dynamic: true },
      } },
    },
  };
}

export function createOpenSearchVectorQueryPlan(prefix: string, index: VectorIndexDefinition, retrieval: RetrievalIr) {
  if (retrieval.indexId !== index.id) {
    throw new Error(`Retrieval index ${retrieval.indexId} does not match OpenSearch vector index ${index.id}`);
  }
  const compatibility = analyzeRetrievalCompatibility(retrieval, openSearchVectorProfile);
  if (!compatibility.compatible) throw new Error(`OpenSearch k-NN cannot execute ${compatibility.unsupportedCapabilities.join(", ")}`);
  const { vector, filter } = splitVectorRetrieval(retrieval.predicate);
  if (vector.vector.length !== index.dimensions || vector.vector.some((coordinate) => !Number.isFinite(coordinate))) {
    throw new Error(`OpenSearch vector query requires ${index.dimensions} finite dimensions`);
  }
  const knn = { knn: { embedding: { vector: vector.vector, k: vector.neighbors } } };
  return {
    alias: openSearchAlias(prefix, index),
    body: {
      from: retrieval.pagination.offset,
      size: retrieval.pagination.limit,
      _source: ["metadata"],
      query: filter ? { bool: { must: [knn], filter: [filterClause(filter)] } } : knn,
    },
  };
}

export function createOpenSearchVectorAdapter(options: {
  endpoint: string;
  indexPrefix: string;
  apiKey?: string;
  fetch?: typeof globalThis.fetch;
  generationId?: () => string;
}): VectorStoreAdapter {
  const fetch = options.fetch ?? globalThis.fetch;
  const request = async (path: string, method: string, body?: unknown) => {
    const response = await fetch(`${options.endpoint.replace(/\/$/, "")}${path}`, {
      method,
      headers: { "content-type": "application/json", ...(options.apiKey ? { authorization: `ApiKey ${options.apiKey}` } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`OpenSearch vector request failed (${response.status}): ${(await response.text()).slice(0, 500)}`);
    const text = await response.text();
    return text ? JSON.parse(text) as Record<string, unknown> : {};
  };
  const alias = (index: VectorIndexDefinition) => createOpenSearchVectorIndexPlan(options.indexPrefix, index).alias;
  const generations = new Map<string, string>();
  const indexIdentity = (index: VectorIndexDefinition) => `${index.id}\u0000${alias(index)}`;
  const requireGeneration = (index: VectorIndexDefinition, generation: string): void => {
    if (generations.get(generation) !== indexIdentity(index)) {
      throw new Error(`OpenSearch vector generation ${generation} does not belong to index ${index.id}`);
    }
  };
  const assertDocument = (index: VectorIndexDefinition, document: VectorDocument): void => {
    if (document.vector.length !== index.dimensions || document.vector.some((coordinate) => !Number.isFinite(coordinate))) {
      throw new Error(`OpenSearch vector document requires ${index.dimensions} finite dimensions`);
    }
  };
  return {
    retrieval: openSearchVectorProfile,
    async beginReindex(index) {
      const plan = createOpenSearchVectorIndexPlan(options.indexPrefix, index);
      const generation = `${plan.alias}-${openSearchSegment(options.generationId?.() ?? `${Date.now()}`)}`;
      if (generations.has(generation)) throw new Error(`OpenSearch vector generation ${generation} already exists`);
      await request(`/${encodeURIComponent(generation)}`, "PUT", plan.body);
      generations.set(generation, indexIdentity(index));
      return generation;
    },
    async upsert(index, document: VectorDocument, generation) {
      assertDocument(index, document);
      if (generation !== undefined) requireGeneration(index, generation);
      await request(`/${encodeURIComponent(generation ?? alias(index))}/_doc/${encodeURIComponent(document.id)}`, "PUT", {
        embedding: document.vector, metadata: document.metadata,
      });
    },
    async delete(index, documentId) { await request(`/${encodeURIComponent(alias(index))}/_doc/${encodeURIComponent(documentId)}`, "DELETE"); },
    async activate(index, generation) {
      requireGeneration(index, generation);
      await request("/_aliases", "POST", { actions: [
        { remove: { index: `${alias(index)}-*`, alias: alias(index), must_exist: false } },
        { add: { index: generation, alias: alias(index), is_write_index: true } },
      ] });
      generations.delete(generation);
    },
    async abort(index, generation) { requireGeneration(index, generation); await request(`/${encodeURIComponent(generation)}`, "DELETE"); generations.delete(generation); },
    async query(index, retrieval): Promise<readonly VectorMatch[]> {
      const plan = createOpenSearchVectorQueryPlan(options.indexPrefix, index, retrieval);
      const response = await request(`/${encodeURIComponent(plan.alias)}/_search`, "POST", plan.body);
      if (!response || typeof response !== "object" || Array.isArray(response)) {
        throw new Error("OpenSearch vector response must be an object");
      }
      const hits = (response.hits as { hits?: unknown } | undefined)?.hits ?? [];
      if (!Array.isArray(hits)) throw new Error("OpenSearch vector response hits must be an array");
      return hits.map((input) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("OpenSearch vector response hit must be an object");
        const hit = input as { _id?: unknown; _score?: unknown; _source?: unknown };
        if (typeof hit._id !== "string" || typeof hit._score !== "number" || !Number.isFinite(hit._score)) {
          throw new Error("OpenSearch vector response hit requires a string id and finite score");
        }
        const source = hit._source;
        if (source !== undefined && (!source || typeof source !== "object" || Array.isArray(source))) {
          throw new Error("OpenSearch vector response source must be an object");
        }
        const metadata = (source as { metadata?: unknown } | undefined)?.metadata;
        if (metadata !== undefined && !validMetadata(metadata)) {
          throw new Error("OpenSearch vector response metadata must contain scalar values");
        }
        return { id: hit._id, score: hit._score, metadata: metadata ?? {} };
      });
    },
  };
}
