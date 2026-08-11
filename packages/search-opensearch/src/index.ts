import type {
  SearchAdapter,
  SearchDocument,
  SearchIndexDefinition,
  SearchResult,
} from "@slopmissle/runtime";
import {
  createOpenSearchIndexExecutionPlan,
  createOpenSearchQueryExecutionPlan,
  openSearchAlias,
  openSearchRetrievalProfile,
  openSearchSegment,
} from "./plan.js";

export * from "./plan.js";
export * from "./vector.js";

export interface OpenSearchAdapterOptions {
  endpoint: string;
  indexPrefix: string;
  authentication?:
    | { kind: "none" }
    | { kind: "basic"; username: string; password: string };
  fetch?: typeof globalThis.fetch;
  generationId?: () => string;
}

export class OpenSearchAdapterError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "OpenSearchAdapterError";
  }
}

export function createOpenSearchAdapter(options: OpenSearchAdapterOptions): SearchAdapter {
  const requestFetch = options.fetch ?? globalThis.fetch;
  const endpoint = options.endpoint.replace(/\/$/, "");
  const authentication = options.authentication ?? { kind: "none" as const };
  const generationId = options.generationId ?? (() => `${Date.now()}-${crypto.randomUUID()}`);
  const alias = (index: SearchIndexDefinition) => openSearchAlias(options.indexPrefix, index);
  const generations = new Map<string, string>();
  const indexIdentity = (index: SearchIndexDefinition) => `${index.id}\u0000${alias(index)}`;
  const requireGeneration = (index: SearchIndexDefinition, generation: string): void => {
    if (generations.get(generation) !== indexIdentity(index)) {
      throw new OpenSearchAdapterError(`OpenSearch generation ${generation} does not belong to index ${index.id}`);
    }
  };
  const request = async (path: string, init: RequestInit = {}): Promise<unknown> => {
    const headers = new Headers(init.headers);
    headers.set("accept", "application/json");
    if (init.body !== undefined) headers.set("content-type", "application/json");
    if (authentication.kind === "basic") {
      headers.set("authorization", `Basic ${btoa(`${authentication.username}:${authentication.password}`)}`);
    }
    const response = await requestFetch(`${endpoint}${path}`, { ...init, headers });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new OpenSearchAdapterError(
        `OpenSearch request ${init.method ?? "GET"} ${path} failed (${response.status})${detail ? `: ${detail}` : ""}`,
        response.status,
      );
    }
    if (response.status === 204) return undefined;
    const text = await response.text();
    return text ? JSON.parse(text) : undefined;
  };
  return {
    retrieval: openSearchRetrievalProfile,
    async beginReindex(index) {
      const plan = createOpenSearchIndexExecutionPlan(options.indexPrefix, index);
      const generation = `${plan.alias}-${openSearchSegment(generationId())}`;
      if (generations.has(generation)) throw new OpenSearchAdapterError(`OpenSearch generation ${generation} already exists`);
      await request(`/${encodeURIComponent(generation)}`, {
        method: "PUT",
        body: JSON.stringify({ mappings: plan.mappings }),
      });
      generations.set(generation, indexIdentity(index));
      return generation;
    },
    async upsert(index, document, generation) {
      if (generation !== undefined) requireGeneration(index, generation);
      await request(`/${encodeURIComponent(generation ?? alias(index))}/_doc/${encodeURIComponent(document.id)}`, {
        method: "PUT",
        body: JSON.stringify(document.fields),
      });
    },
    async delete(index, documentId) {
      try {
        await request(`/${encodeURIComponent(alias(index))}/_doc/${encodeURIComponent(documentId)}`, {
          method: "DELETE",
        });
      } catch (error) {
        if (!(error instanceof OpenSearchAdapterError) || error.status !== 404) throw error;
      }
    },
    async activate(index, generation) {
      requireGeneration(index, generation);
      await request("/_aliases", {
        method: "POST",
        body: JSON.stringify({ actions: [
          { remove: { index: `${alias(index)}-*`, alias: alias(index), must_exist: false } },
          { add: { index: generation, alias: alias(index), is_write_index: true } },
        ] }),
      });
      generations.delete(generation);
    },
    async abort(_index, generation) {
      requireGeneration(_index, generation);
      try {
        await request(`/${encodeURIComponent(generation)}`, { method: "DELETE" });
        generations.delete(generation);
      } catch (error) {
        if (!(error instanceof OpenSearchAdapterError) || error.status !== 404) throw error;
        generations.delete(generation);
      }
    },
    async query(index, retrieval) {
      const plan = createOpenSearchQueryExecutionPlan(options.indexPrefix, index, retrieval);
      const result = await request(`/${encodeURIComponent(plan.alias)}/_search`, {
        method: "POST",
        body: JSON.stringify(plan.body),
      });
      if (!result || typeof result !== "object" || Array.isArray(result)) {
        throw new OpenSearchAdapterError("OpenSearch search response must be an object");
      }
      const hitsEnvelope = (result as { hits?: unknown }).hits;
      if (hitsEnvelope !== undefined && (!hitsEnvelope || typeof hitsEnvelope !== "object" || Array.isArray(hitsEnvelope))) {
        throw new OpenSearchAdapterError("OpenSearch search response hits must be an object");
      }
      const rawHits = (hitsEnvelope as { hits?: unknown } | undefined)?.hits ?? [];
      if (!Array.isArray(rawHits)) throw new OpenSearchAdapterError("OpenSearch search response hit list must be an array");
      const totalInput = (hitsEnvelope as { total?: unknown } | undefined)?.total;
      const totalValue = totalInput && typeof totalInput === "object" && !Array.isArray(totalInput)
        ? (totalInput as { value?: unknown }).value
        : totalInput;
      const total = totalValue === undefined ? rawHits.length : totalValue;
      if (!Number.isSafeInteger(total) || (total as number) < 0) {
        throw new OpenSearchAdapterError("OpenSearch search response total must be a non-negative safe integer");
      }
      return {
        items: rawHits.flatMap((input): SearchDocument[] => {
          if (!input || typeof input !== "object" || Array.isArray(input)) {
            throw new OpenSearchAdapterError("OpenSearch search response hit must be an object");
          }
          const hit = input as { _id?: unknown; _source?: unknown };
          if (hit._id === undefined) return [];
          if (typeof hit._id !== "string" || !hit._id) {
            throw new OpenSearchAdapterError("OpenSearch search response hit id must be a non-empty string");
          }
          if (hit._source !== undefined && (!hit._source || typeof hit._source !== "object" || Array.isArray(hit._source))) {
            throw new OpenSearchAdapterError("OpenSearch search response source must be an object");
          }
          return [{ id: hit._id, fields: (hit._source ?? {}) as Record<string, unknown> }];
        }),
        total: total as number,
        limit: retrieval.pagination.limit,
        offset: retrieval.pagination.offset,
      } satisfies SearchResult;
    },
  };
}
