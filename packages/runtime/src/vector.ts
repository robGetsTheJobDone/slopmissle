import {
  analyzeRetrievalCompatibility,
  createRetrievalIrFromPredicate,
  type RetrievalCapabilityProfile,
  type RetrievalIr,
  type RetrievalPredicate,
  type RetrievalScalar,
  type RetrievalValue,
} from "@slopmissle/ir";

export type VectorMetric = "cosine" | "dot" | "euclidean";

export interface VectorIndexDefinition {
  id: string;
  name: string;
  source: string;
  documentId: string;
  inputFields: readonly string[];
  dimensions: number;
  metric: VectorMetric;
  metadataFields: readonly string[];
  refreshEvents: readonly string[];
  consistency: "eventual";
}

export interface EmbeddingAdapter {
  readonly name: string;
  readonly model: string;
  readonly dimensions: number;
  embed(inputs: readonly string[]): Promise<readonly number[][]>;
}

export interface VectorDocument {
  id: string;
  vector: readonly number[];
  metadata: Readonly<Record<string, RetrievalScalar>>;
}

export interface VectorMatch {
  id: string;
  score: number;
  metadata: Readonly<Record<string, RetrievalScalar>>;
}

export interface VectorStoreAdapter {
  readonly retrieval: RetrievalCapabilityProfile;
  beginReindex(index: VectorIndexDefinition): Promise<string>;
  upsert(index: VectorIndexDefinition, document: VectorDocument, generation?: string): Promise<void>;
  delete(index: VectorIndexDefinition, documentId: string): Promise<void>;
  activate(index: VectorIndexDefinition, generation: string): Promise<void>;
  abort(index: VectorIndexDefinition, generation: string): Promise<void>;
  query(index: VectorIndexDefinition, retrieval: RetrievalIr): Promise<readonly VectorMatch[]>;
}

export interface VectorQueryRequest {
  text?: string;
  vector?: readonly number[];
  filters?: readonly {
    field: string;
    operator: "equals" | "in";
    value: RetrievalScalar | readonly RetrievalScalar[];
  }[];
  limit?: number;
  offset?: number;
}

export class RuntimeVectorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeVectorError";
  }
}

function validateVector(vector: readonly number[], dimensions: number, context: string): number[] {
  if (vector.length !== dimensions || vector.some((value) => !Number.isFinite(value))) {
    throw new RuntimeVectorError(`${context} requires ${dimensions} finite dimensions`);
  }
  return [...vector];
}

function scalar(value: unknown, context: string): RetrievalScalar {
  if (value === null || typeof value === "string" || typeof value === "boolean" || typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  throw new RuntimeVectorError(`${context} must be scalar`);
}

function literal(value: RetrievalScalar): RetrievalValue {
  return { kind: "literal", value };
}

function definitionByName(definitions: readonly VectorIndexDefinition[], name: string): VectorIndexDefinition {
  const definition = definitions.find((item) => item.name === name);
  if (!definition) throw new RuntimeVectorError(`Unknown vector index ${name}`);
  return definition;
}

export function createVectorRuntime(options: {
  definitions: readonly VectorIndexDefinition[];
  embedding: EmbeddingAdapter;
  store: VectorStoreAdapter;
}) {
  const project = async (
    definition: VectorIndexDefinition,
    entity: Readonly<Record<string, unknown>>,
  ): Promise<VectorDocument> => {
    if (options.embedding.dimensions !== definition.dimensions) {
      throw new RuntimeVectorError(
        `Embedding adapter ${options.embedding.name} dimensions do not match ${definition.name}`,
      );
    }
    const rawId = entity[definition.documentId];
    if (typeof rawId !== "string" && typeof rawId !== "number") {
      throw new RuntimeVectorError(`${definition.name} requires scalar ID ${definition.documentId}`);
    }
    const input = definition.inputFields.map((field) => {
      const value = entity[field];
      if (typeof value !== "string") throw new RuntimeVectorError(`Embedding input ${field} must be a string`);
      return value;
    }).join("\n");
    const vectors = await options.embedding.embed([input]);
    if (vectors.length !== 1) throw new RuntimeVectorError("Embedding adapter returned the wrong result count");
    return {
      id: String(rawId),
      vector: validateVector(vectors[0] ?? [], definition.dimensions, `Embedding ${definition.name}`),
      metadata: Object.fromEntries(definition.metadataFields.map((field) => [
        field,
        scalar(entity[field], `Vector metadata ${field}`),
      ])),
    };
  };

  return {
    project: async (index: string, entity: Readonly<Record<string, unknown>>) =>
      project(definitionByName(options.definitions, index), entity),
    async upsert(index: string, entity: Readonly<Record<string, unknown>>): Promise<void> {
      const definition = definitionByName(options.definitions, index);
      await options.store.upsert(definition, await project(definition, entity));
    },
    async delete(index: string, documentId: string): Promise<void> {
      const definition = definitionByName(options.definitions, index);
      await options.store.delete(definition, documentId);
    },
    async query(index: string, request: VectorQueryRequest): Promise<readonly VectorMatch[]> {
      const definition = definitionByName(options.definitions, index);
      if ((request.text === undefined) === (request.vector === undefined)) {
        throw new RuntimeVectorError("Vector query requires exactly one of text or vector");
      }
      const embedded = request.vector
        ? validateVector(request.vector, definition.dimensions, "Query vector")
        : await (async () => {
            const vectors = await options.embedding.embed([request.text!]);
            if (vectors.length !== 1) throw new RuntimeVectorError("Embedding adapter returned the wrong result count");
            return validateVector(vectors[0] ?? [], definition.dimensions, "Query embedding");
          })();
      const predicates: RetrievalPredicate[] = [{
        kind: "vector", field: "embedding", vector: embedded, neighbors: request.limit ?? 10,
      }];
      for (const filter of request.filters ?? []) {
        if (!definition.metadataFields.includes(filter.field)) {
          throw new RuntimeVectorError(`Vector metadata field ${filter.field} is not filterable`);
        }
        if (filter.operator === "equals") {
          predicates.push({ kind: "equals", field: filter.field, value: literal(scalar(filter.value, filter.field)) });
        } else {
          if (!Array.isArray(filter.value) || filter.value.length === 0) {
            throw new RuntimeVectorError(`Vector set filter ${filter.field} requires values`);
          }
          predicates.push({
            kind: "in",
            field: filter.field,
            values: filter.value.map((value) => literal(scalar(value, filter.field))),
          });
        }
      }
      const retrieval = createRetrievalIrFromPredicate(
        { id: definition.id, name: definition.name, fields: definition.metadataFields.map((name) => ({ name, capabilities: ["filterable", "stored"] })) },
        predicates.length === 1 ? predicates[0]! : { kind: "and", predicates },
        { limit: request.limit ?? 10, offset: request.offset ?? 0, projection: definition.metadataFields },
      );
      const compatibility = analyzeRetrievalCompatibility(retrieval, options.store.retrieval);
      if (!compatibility.compatible) {
        throw new RuntimeVectorError(
          `Vector provider ${compatibility.provider} cannot execute ${compatibility.unsupportedCapabilities.join(", ")}: ${compatibility.reason}`,
        );
      }
      return options.store.query(definition, retrieval);
    },
    async refresh(
      event: string,
      payload: Readonly<Record<string, unknown>>,
      load: (source: string, id: string) => Promise<Readonly<Record<string, unknown>> | undefined>,
    ): Promise<void> {
      for (const definition of options.definitions.filter((item) => item.refreshEvents.includes(event))) {
        const rawId = payload[definition.documentId];
        if (typeof rawId !== "string" && typeof rawId !== "number") {
          throw new RuntimeVectorError(`Vector refresh event ${event} lacks ${definition.documentId}`);
        }
        const id = String(rawId);
        const entity = await load(definition.source, id);
        if (entity) await options.store.upsert(definition, await project(definition, entity));
        else await options.store.delete(definition, id);
      }
    },
    async reindex(
      index: string,
      source: AsyncIterable<Readonly<Record<string, unknown>>> | Iterable<Readonly<Record<string, unknown>>>,
    ): Promise<{ generation: string; documents: number }> {
      const definition = definitionByName(options.definitions, index);
      const generation = await options.store.beginReindex(definition);
      let documents = 0;
      try {
        for await (const entity of source) {
          await options.store.upsert(definition, await project(definition, entity), generation);
          documents += 1;
        }
        await options.store.activate(definition, generation);
        return { generation, documents };
      } catch (error) {
        try { await options.store.abort(definition, generation); } catch { /* Preserve the indexing failure. */ }
        throw error;
      }
    },
  };
}

function score(metric: VectorMetric, left: readonly number[], right: readonly number[]): number {
  const dot = left.reduce((sum, value, index) => sum + value * right[index]!, 0);
  if (metric === "dot") return dot;
  if (metric === "euclidean") {
    return -Math.sqrt(left.reduce((sum, value, index) => sum + (value - right[index]!) ** 2, 0));
  }
  const leftNorm = Math.sqrt(left.reduce((sum, value) => sum + value ** 2, 0));
  const rightNorm = Math.sqrt(right.reduce((sum, value) => sum + value ** 2, 0));
  return leftNorm === 0 || rightNorm === 0 ? 0 : dot / (leftNorm * rightNorm);
}

function vectorPredicate(predicate: RetrievalPredicate): Extract<RetrievalPredicate, { kind: "vector" }> | undefined {
  if (predicate.kind === "vector") return predicate;
  if (predicate.kind === "and" || predicate.kind === "or") {
    return predicate.predicates.map(vectorPredicate).find(Boolean);
  }
  if (predicate.kind === "not") return vectorPredicate(predicate.predicate);
  return undefined;
}

function matches(predicate: RetrievalPredicate, metadata: Readonly<Record<string, RetrievalScalar>>): boolean {
  const value = (item: RetrievalValue): RetrievalScalar => {
    if (item.kind === "parameter") throw new RuntimeVectorError(`Unbound vector parameter ${item.name}`);
    return item.value;
  };
  switch (predicate.kind) {
    case "vector":
    case "matchAll": return true;
    case "equals": return metadata[predicate.field] === value(predicate.value);
    case "in": return predicate.values.some((item) => metadata[predicate.field] === value(item));
    case "and": return predicate.predicates.every((item) => matches(item, metadata));
    case "or": return predicate.predicates.some((item) => matches(item, metadata));
    case "not": return !matches(predicate.predicate, metadata);
    case "range": {
      const actual = metadata[predicate.field];
      if (typeof actual !== "number") return false;
      const lower = predicate.lower ? value(predicate.lower.value) : undefined;
      const upper = predicate.upper ? value(predicate.upper.value) : undefined;
      return (typeof lower !== "number" || (predicate.lower!.inclusive ? actual >= lower : actual > lower)) &&
        (typeof upper !== "number" || (predicate.upper!.inclusive ? actual <= upper : actual < upper));
    }
    case "text": return false;
  }
}

export function createMemoryVectorStoreAdapter(): VectorStoreAdapter {
  const active = new Map<string, string>();
  const generations = new Map<string, Map<string, Map<string, VectorDocument>>>();
  const generationOwners = new Map<string, string>();
  let sequence = 0;
  const requireGeneration = (index: VectorIndexDefinition, generation: string): void => {
    if (generationOwners.get(generation) !== index.id) {
      throw new RuntimeVectorError(`Vector generation ${generation} does not belong to ${index.name}`);
    }
  };
  const documents = (index: VectorIndexDefinition, generation?: string) => {
    let indexGenerations = generations.get(index.id);
    if (!indexGenerations) { indexGenerations = new Map(); generations.set(index.id, indexGenerations); }
    const selected = generation ?? active.get(index.id) ?? "active";
    let values = indexGenerations.get(selected);
    if (!values) { values = new Map(); indexGenerations.set(selected, values); }
    if (!active.has(index.id) && generation === undefined) active.set(index.id, selected);
    return values;
  };
  return {
    retrieval: {
      name: "memory-vector",
      capabilities: new Set(["vectorSearch", "exactFilter", "setFilter", "rangeFilter", "booleanLogic", "offsetPagination"]),
      allowApplicationFallback: false,
    },
    async beginReindex(index) {
      const generation = `generation-${++sequence}`;
      documents(index, generation);
      generationOwners.set(generation, index.id);
      return generation;
    },
    async upsert(index, document, generation) {
      validateVector(document.vector, index.dimensions, `Vector document ${document.id}`);
      if (generation !== undefined) requireGeneration(index, generation);
      documents(index, generation).set(document.id, document);
    },
    async delete(index, documentId) { documents(index).delete(documentId); },
    async activate(index, generation) {
      requireGeneration(index, generation);
      active.set(index.id, generation);
      generationOwners.delete(generation);
    },
    async abort(index, generation) {
      requireGeneration(index, generation);
      generations.get(index.id)?.delete(generation);
      generationOwners.delete(generation);
    },
    async query(index, retrieval) {
      if (retrieval.indexId !== index.id) throw new RuntimeVectorError(`Retrieval index ${retrieval.indexId} does not match ${index.id}`);
      const nearest = vectorPredicate(retrieval.predicate);
      if (!nearest) throw new RuntimeVectorError("Vector retrieval requires a vector predicate");
      return [...documents(index).values()]
        .filter((document) => matches(retrieval.predicate, document.metadata))
        .map((document) => ({ id: document.id, score: score(index.metric, nearest.vector, document.vector), metadata: document.metadata }))
        .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
        .slice(retrieval.pagination.offset, retrieval.pagination.offset + retrieval.pagination.limit);
    },
  };
}

export function createDeterministicEmbeddingAdapter(options: {
  model?: string;
  dimensions: number;
}): EmbeddingAdapter {
  return {
    name: "deterministic-local",
    model: options.model ?? "deterministic-v1",
    dimensions: options.dimensions,
    async embed(inputs) {
      return inputs.map((input) => {
        const output = Array.from({ length: options.dimensions }, () => 0);
        for (let index = 0; index < input.length; index += 1) {
          output[index % options.dimensions]! += input.charCodeAt(index)! / 255;
        }
        return output;
      });
    },
  };
}

export function createHttpEmbeddingAdapter(options: {
  endpoint: string;
  model: string;
  dimensions: number;
  apiKey?: string;
  protocol?: "http" | "openai";
  fetch?: typeof globalThis.fetch;
}): EmbeddingAdapter {
  const fetch = options.fetch ?? globalThis.fetch;
  return {
    name: options.protocol === "openai" ? "openai-embeddings" : "http-embeddings",
    model: options.model,
    dimensions: options.dimensions,
    async embed(inputs) {
      const response = await fetch(options.endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: options.model,
          input: inputs,
          dimensions: options.dimensions,
        }),
      });
      if (!response.ok) {
        throw new RuntimeVectorError(`Embedding request failed (${response.status}): ${(await response.text()).slice(0, 500)}`);
      }
      const payload = await response.json() as {
        data?: Array<{ index?: number; embedding?: number[] }>;
        embeddings?: number[][];
      };
      const vectors = payload.embeddings ?? payload.data
        ?.slice()
        .sort((left, right) => (left.index ?? 0) - (right.index ?? 0))
        .map((item) => item.embedding ?? []);
      if (!vectors || vectors.length !== inputs.length) {
        throw new RuntimeVectorError("Embedding provider returned the wrong result count");
      }
      return vectors.map((vector) => validateVector(vector, options.dimensions, "Embedding response"));
    },
  };
}
