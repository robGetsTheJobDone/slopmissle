import {
  analyzeRetrievalCompatibility,
  splitVectorRetrieval,
  type RetrievalCapabilityProfile,
  type RetrievalIr,
  type RetrievalPredicate,
  type RetrievalValue,
} from "@slopmissle/ir";
import type { VectorDocument, VectorIndexDefinition, VectorMatch, VectorStoreAdapter } from "@slopmissle/runtime";
import { createHash } from "node:crypto";

export const qdrantVectorProfile: RetrievalCapabilityProfile = {
  name: "qdrant",
  capabilities: new Set(["vectorSearch", "exactFilter", "setFilter", "rangeFilter", "booleanLogic", "offsetPagination"]),
  allowApplicationFallback: false,
};

export class QdrantPlanError extends Error {
  constructor(message: string) { super(message); this.name = "QdrantPlanError"; }
}

const physicalName = (...values: string[]) => {
  const source = values.join("\u0000");
  const slug = values.join("-").toLocaleLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return `${slug || "collection"}-${createHash("sha256").update(source).digest("hex").slice(0, 16)}`;
};
async function pointId(value: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))).slice(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
const resolved = (value: RetrievalValue) => {
  if (value.kind === "parameter") throw new QdrantPlanError(`Unbound retrieval parameter ${value.name}`);
  return value.value;
};
const validPayload = (value: unknown): value is Record<string, string | number | boolean | null> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value as Record<string, unknown>).every((item) =>
    item === null || typeof item === "string" || typeof item === "boolean" ||
    typeof item === "number" && Number.isFinite(item)
  );

function qdrantFilter(predicate: RetrievalPredicate): Record<string, unknown> {
  switch (predicate.kind) {
    case "equals": return { key: predicate.field, match: { value: resolved(predicate.value) } };
    case "in": return { key: predicate.field, match: { any: predicate.values.map(resolved) } };
    case "range": return { key: predicate.field, range: {
      ...(predicate.lower ? { [predicate.lower.inclusive ? "gte" : "gt"]: resolved(predicate.lower.value) } : {}),
      ...(predicate.upper ? { [predicate.upper.inclusive ? "lte" : "lt"]: resolved(predicate.upper.value) } : {}),
    } };
    case "and": return { must: predicate.predicates.map(qdrantFilter) };
    case "or": return { should: predicate.predicates.map(qdrantFilter) };
    case "not": return { must_not: [qdrantFilter(predicate.predicate)] };
    case "matchAll": return { must: [] };
    case "text":
    case "vector": throw new QdrantPlanError(`Unsupported Qdrant metadata predicate ${predicate.kind}`);
  }
}

export interface QdrantCollectionPlan {
  collection: string;
  body: { vectors: { size: number; distance: "Cosine" | "Dot" | "Euclid" } };
}

export function createQdrantCollectionPlan(namespace: string, index: VectorIndexDefinition, generation: string): QdrantCollectionPlan {
  return {
    collection: physicalName(namespace, index.id, index.name, generation),
    body: { vectors: { size: index.dimensions, distance: index.metric === "cosine" ? "Cosine" : index.metric === "dot" ? "Dot" : "Euclid" } },
  };
}

export function createQdrantQueryPlan(namespace: string, index: VectorIndexDefinition, retrieval: RetrievalIr) {
  if (retrieval.indexId !== index.id) {
    throw new QdrantPlanError(`Retrieval index ${retrieval.indexId} does not match Qdrant index ${index.id}`);
  }
  const compatibility = analyzeRetrievalCompatibility(retrieval, qdrantVectorProfile);
  if (!compatibility.compatible) throw new QdrantPlanError(`Qdrant cannot execute ${compatibility.unsupportedCapabilities.join(", ")}`);
  const { vector, filter } = splitVectorRetrieval(retrieval.predicate);
  if (vector.vector.length !== index.dimensions || vector.vector.some((coordinate) => !Number.isFinite(coordinate))) {
    throw new QdrantPlanError(`Qdrant query requires ${index.dimensions} finite dimensions`);
  }
  return {
    alias: physicalName(namespace, index.id, index.name),
    body: {
      query: vector.vector,
      limit: retrieval.pagination.limit,
      offset: retrieval.pagination.offset,
      with_payload: true,
      ...(filter ? { filter: qdrantFilter(filter) } : {}),
    },
  };
}

export function createQdrantVectorAdapter(options: {
  endpoint: string;
  namespace: string;
  apiKey?: string;
  fetch?: typeof globalThis.fetch;
  generationId?: () => string;
}): VectorStoreAdapter {
  const fetch = options.fetch ?? globalThis.fetch;
  const aliases = new Map<string, string>();
  const generations = new Map<string, string>();
  const request = async (path: string, method: string, body?: unknown) => {
    const response = await fetch(new URL(path, options.endpoint), {
      method,
      headers: { "content-type": "application/json", ...(options.apiKey ? { "api-key": options.apiKey } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) throw new Error(`Qdrant ${method} ${path} failed with ${response.status}: ${await response.text()}`);
    return response.status === 204 ? {} : await response.json() as Record<string, unknown>;
  };
  const alias = (index: VectorIndexDefinition) => physicalName(options.namespace, index.id, index.name);
  const indexIdentity = (index: VectorIndexDefinition) => `${index.id}\u0000${alias(index)}`;
  const requireGeneration = (index: VectorIndexDefinition, generation: string): void => {
    if (generations.get(generation) !== indexIdentity(index)) {
      throw new QdrantPlanError(`Qdrant generation ${generation} does not belong to index ${index.id}`);
    }
  };
  return {
    retrieval: qdrantVectorProfile,
    async beginReindex(index) {
      const generation = options.generationId?.() ?? `${Date.now()}`;
      const plan = createQdrantCollectionPlan(options.namespace, index, generation);
      if (generations.has(plan.collection)) throw new QdrantPlanError(`Qdrant generation ${plan.collection} already exists`);
      await request(`/collections/${plan.collection}`, "PUT", plan.body);
      generations.set(plan.collection, indexIdentity(index));
      return plan.collection;
    },
    async upsert(index, document: VectorDocument, generation) {
      if (document.vector.length !== index.dimensions || document.vector.some((coordinate) => !Number.isFinite(coordinate))) {
        throw new QdrantPlanError(`Qdrant document requires ${index.dimensions} finite dimensions`);
      }
      if (generation !== undefined) requireGeneration(index, generation);
      await request(`/collections/${generation ?? alias(index)}/points?wait=true`, "PUT", {
        points: [{ id: await pointId(document.id), vector: document.vector, payload: { ...document.metadata, _slopmissle_id: document.id } }],
      });
    },
    async delete(index, documentId) { await request(`/collections/${alias(index)}/points/delete?wait=true`, "POST", { points: [await pointId(documentId)] }); },
    async activate(index, generation) {
      requireGeneration(index, generation);
      const name = alias(index);
      await request("/collections/aliases", "POST", { actions: [
        ...(aliases.has(name) ? [{ delete_alias: { alias_name: name } }] : []),
        { create_alias: { collection_name: generation, alias_name: name } },
      ] });
      aliases.set(name, generation);
      generations.delete(generation);
    },
    async abort(index, generation) { requireGeneration(index, generation); await request(`/collections/${generation}`, "DELETE"); generations.delete(generation); },
    async query(index, retrieval): Promise<readonly VectorMatch[]> {
      const plan = createQdrantQueryPlan(options.namespace, index, retrieval);
      const response = await request(`/collections/${plan.alias}/points/query`, "POST", plan.body);
      if (!response || typeof response !== "object" || Array.isArray(response)) {
        throw new QdrantPlanError("Qdrant response must be an object");
      }
      const result = response.result;
      if (result !== undefined && (!result || typeof result !== "object" || Array.isArray(result))) {
        throw new QdrantPlanError("Qdrant response result must be an object");
      }
      const points = (result as { points?: unknown } | undefined)?.points ?? [];
      if (!Array.isArray(points)) throw new QdrantPlanError("Qdrant response points must be an array");
      return points.map((input) => {
        if (!input || typeof input !== "object" || Array.isArray(input)) throw new QdrantPlanError("Qdrant response point must be an object");
        const point = input as { id?: unknown; score?: unknown; payload?: unknown };
        if ((typeof point.id !== "string" && typeof point.id !== "number") ||
          typeof point.score !== "number" || !Number.isFinite(point.score)) {
          throw new QdrantPlanError("Qdrant response point requires a scalar id and finite score");
        }
        if (point.payload !== undefined && !validPayload(point.payload)) {
          throw new QdrantPlanError("Qdrant response payload must contain scalar values");
        }
        const payload = { ...(point.payload ?? {}) };
        const id = typeof payload._slopmissle_id === "string" ? payload._slopmissle_id : String(point.id);
        delete payload._slopmissle_id;
        return { id, score: point.score, metadata: payload };
      });
    },
  };
}
