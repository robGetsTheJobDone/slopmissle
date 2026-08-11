export type SearchFieldCapability = "searchable" | "filterable" | "sortable" | "stored";

export interface SearchIndexDefinition {
  id: string;
  name: string;
  source: string;
  documentId: string;
  fields: ReadonlyArray<{
    name: string;
    type: "text" | "keyword" | "integer" | "decimal" | "boolean" | "date";
    capabilities: readonly SearchFieldCapability[];
  }>;
  refreshEvents: readonly string[];
  consistency: "eventual";
}

export interface SearchDocument {
  id: string;
  fields: Readonly<Record<string, unknown>>;
}

export interface SearchFilter {
  field: string;
  operator: "equals" | "in";
  value: unknown;
}

export interface SearchSort {
  field: string;
  direction: "ascending" | "descending";
}

export interface SearchRequest {
  text?: string;
  filters?: readonly SearchFilter[];
  sort?: readonly SearchSort[];
  limit?: number;
  offset?: number;
}

export interface SearchResult {
  items: readonly SearchDocument[];
  total: number;
  limit: number;
  offset: number;
}

export interface SearchAdapter {
  retrieval: RetrievalCapabilityProfile;
  beginReindex(index: SearchIndexDefinition): Promise<string>;
  upsert(index: SearchIndexDefinition, document: SearchDocument, generation?: string): Promise<void>;
  delete(index: SearchIndexDefinition, documentId: string): Promise<void>;
  activate(index: SearchIndexDefinition, generation: string): Promise<void>;
  abort(index: SearchIndexDefinition, generation: string): Promise<void>;
  query(index: SearchIndexDefinition, retrieval: RetrievalIr): Promise<SearchResult>;
}

export class RuntimeSearchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RuntimeSearchError";
  }
}

function definitionByName(
  definitions: readonly SearchIndexDefinition[],
  name: string,
): SearchIndexDefinition {
  const definition = definitions.find((candidate) => candidate.name === name);
  if (!definition) throw new RuntimeSearchError(`Unknown search index ${name}`);
  return definition;
}

function project(
  definition: SearchIndexDefinition,
  entity: Readonly<Record<string, unknown>>,
): SearchDocument {
  const identifier = entity[definition.documentId];
  if (typeof identifier !== "string" && typeof identifier !== "number") {
    throw new RuntimeSearchError(
      `Search document ${definition.name} requires scalar ID ${definition.documentId}`,
    );
  }
  return {
    id: String(identifier),
    fields: Object.fromEntries(definition.fields.map((field) => [field.name, entity[field.name]])),
  };
}

export function createSearchRuntime(options: {
  definitions: readonly SearchIndexDefinition[];
  adapter: SearchAdapter;
}) {
  const validateRequest = (
    definition: SearchIndexDefinition,
    request: SearchRequest,
  ): Required<SearchRequest> => {
    const limit = request.limit ?? 20;
    const offset = request.offset ?? 0;
    if (!Number.isInteger(limit) || limit <= 0 || limit > 1_000) {
      throw new RuntimeSearchError("Search limit must be an integer from 1 to 1000");
    }
    if (!Number.isInteger(offset) || offset < 0) {
      throw new RuntimeSearchError("Search offset must be a non-negative integer");
    }
    const fields = new Map(definition.fields.map((field) => [field.name, field]));
    for (const filter of request.filters ?? []) {
      if (!fields.get(filter.field)?.capabilities.includes("filterable")) {
        throw new RuntimeSearchError(`Search field ${filter.field} is not filterable`);
      }
      if (filter.operator === "in" && !Array.isArray(filter.value)) {
        throw new RuntimeSearchError(`Search in-filter for ${filter.field} requires an array`);
      }
    }
    for (const sort of request.sort ?? []) {
      if (!fields.get(sort.field)?.capabilities.includes("sortable")) {
        throw new RuntimeSearchError(`Search field ${sort.field} is not sortable`);
      }
    }
    return {
      text: request.text ?? "",
      filters: [...(request.filters ?? [])],
      sort: [...(request.sort ?? [])],
      limit,
      offset,
    };
  };
  return {
    project(index: string, entity: Readonly<Record<string, unknown>>): SearchDocument {
      return project(definitionByName(options.definitions, index), entity);
    },
    async upsert(index: string, entity: Readonly<Record<string, unknown>>): Promise<void> {
      const definition = definitionByName(options.definitions, index);
      await options.adapter.upsert(definition, project(definition, entity));
    },
    async delete(index: string, documentId: string): Promise<void> {
      const definition = definitionByName(options.definitions, index);
      await options.adapter.delete(definition, documentId);
    },
    async query(index: string, request: SearchRequest = {}): Promise<SearchResult> {
      const definition = definitionByName(options.definitions, index);
      const retrieval = createRetrievalIr(definition, validateRequest(definition, request));
      const compatibility = analyzeRetrievalCompatibility(retrieval, options.adapter.retrieval);
      if (!compatibility.compatible) {
        throw new RuntimeSearchError(
          `Search provider ${compatibility.provider} cannot execute ${compatibility.unsupportedCapabilities.join(", ")}: ${compatibility.reason}`,
        );
      }
      return options.adapter.query(definition, retrieval);
    },
    async refresh(
      event: string,
      payload: Readonly<Record<string, unknown>>,
      load: (source: string, id: string) => Promise<Readonly<Record<string, unknown>> | undefined>,
    ): Promise<void> {
      for (const definition of options.definitions.filter(
        (candidate) => candidate.refreshEvents.includes(event),
      )) {
        const rawId = payload[definition.documentId];
        if (typeof rawId !== "string" && typeof rawId !== "number") {
          throw new RuntimeSearchError(
            `Search refresh event ${event} lacks ${definition.documentId}`,
          );
        }
        const id = String(rawId);
        const entity = await load(definition.source, id);
        if (entity) await options.adapter.upsert(definition, project(definition, entity));
        else await options.adapter.delete(definition, id);
      }
    },
    async reindex(
      index: string,
      source: AsyncIterable<Readonly<Record<string, unknown>>> | Iterable<Readonly<Record<string, unknown>>>,
    ): Promise<{ generation: string; documents: number }> {
      const definition = definitionByName(options.definitions, index);
      const generation = await options.adapter.beginReindex(definition);
      let documents = 0;
      try {
        for await (const entity of source) {
          await options.adapter.upsert(definition, project(definition, entity), generation);
          documents += 1;
        }
        await options.adapter.activate(definition, generation);
        return { generation, documents };
      } catch (error) {
        try { await options.adapter.abort(definition, generation); } catch { /* Preserve the indexing failure. */ }
        throw error;
      }
    },
  };
}

export function createMemorySearchAdapter(): SearchAdapter {
  const active = new Map<string, string>();
  const generations = new Map<string, Map<string, Map<string, SearchDocument>>>();
  const generationOwners = new Map<string, string>();
  let sequence = 0;
  const requireGeneration = (index: SearchIndexDefinition, generation: string): void => {
    if (generationOwners.get(generation) !== index.id) {
      throw new RuntimeSearchError(`Search generation ${generation} does not belong to ${index.name}`);
    }
  };
  const generationMap = (index: SearchIndexDefinition) => {
    let value = generations.get(index.id);
    if (!value) {
      value = new Map();
      generations.set(index.id, value);
    }
    return value;
  };
  const documents = (index: SearchIndexDefinition, generation?: string) => {
    const byGeneration = generationMap(index);
    const selected = generation ?? active.get(index.id) ?? "active";
    let values = byGeneration.get(selected);
    if (!values) {
      values = new Map();
      byGeneration.set(selected, values);
      if (!active.has(index.id) && generation === undefined) active.set(index.id, selected);
    }
    return values;
  };
  return {
    retrieval: {
      name: "memory-search",
      capabilities: new Set([
        "textSearch",
        "exactFilter",
        "setFilter",
        "rangeFilter",
        "booleanLogic",
        "fieldSort",
        "offsetPagination",
      ]),
      allowApplicationFallback: false,
    },
    async beginReindex(index) {
      const generation = `generation-${++sequence}`;
      generationMap(index).set(generation, new Map());
      generationOwners.set(generation, index.id);
      return generation;
    },
    async upsert(index, document, generation) {
      if (generation !== undefined) requireGeneration(index, generation);
      documents(index, generation).set(document.id, document);
    },
    async delete(index, documentId) {
      documents(index).delete(documentId);
    },
    async activate(index, generation) {
      requireGeneration(index, generation);
      active.set(index.id, generation);
      generationOwners.delete(generation);
    },
    async abort(index, generation) {
      requireGeneration(index, generation);
      generationMap(index).delete(generation);
      generationOwners.delete(generation);
    },
    async query(index, retrieval) {
      if (retrieval.indexId !== index.id) throw new RuntimeSearchError(`Retrieval index ${retrieval.indexId} does not match ${index.id}`);
      let values = [...documents(index).values()]
        .filter((document) => evaluateRetrievalPredicate(retrieval.predicate, document));
      values.sort((left, right) => {
        for (const sort of retrieval.sort) {
          const a = left.fields[sort.field];
          const b = right.fields[sort.field];
          const comparison = compareSearchValues(a, b);
          if (comparison !== 0) return sort.direction === "ascending" ? comparison : -comparison;
        }
        return left.id.localeCompare(right.id);
      });
      return {
        items: values.slice(
          retrieval.pagination.offset,
          retrieval.pagination.offset + retrieval.pagination.limit,
        ),
        total: values.length,
        limit: retrieval.pagination.limit,
        offset: retrieval.pagination.offset,
      };
    },
  };
}

function resolvedRetrievalValue(value: RetrievalValue): unknown {
  if (value.kind === "parameter") {
    throw new RuntimeSearchError(`Unbound retrieval parameter ${value.name}`);
  }
  return value.value;
}

function evaluateRetrievalPredicate(
  predicate: RetrievalPredicate,
  document: SearchDocument,
): boolean {
  switch (predicate.kind) {
    case "matchAll": return true;
    case "text": {
      const term = String(resolvedRetrievalValue(predicate.query)).trim().toLocaleLowerCase();
      return !term || predicate.fields.some((field) =>
        String(document.fields[field] ?? "").toLocaleLowerCase().includes(term)
      );
    }
    case "equals": return Object.is(
      document.fields[predicate.field],
      resolvedRetrievalValue(predicate.value),
    );
    case "in": return predicate.values.some((value) =>
      Object.is(document.fields[predicate.field], resolvedRetrievalValue(value))
    );
    case "range": {
      const actual = document.fields[predicate.field];
      if (actual === undefined || actual === null) return false;
      if (predicate.lower) {
        const comparison = compareSearchValues(actual, resolvedRetrievalValue(predicate.lower.value));
        if (comparison < 0 || comparison === 0 && !predicate.lower.inclusive) return false;
      }
      if (predicate.upper) {
        const comparison = compareSearchValues(actual, resolvedRetrievalValue(predicate.upper.value));
        if (comparison > 0 || comparison === 0 && !predicate.upper.inclusive) return false;
      }
      return true;
    }
    case "and": return predicate.predicates.every((item) =>
      evaluateRetrievalPredicate(item, document)
    );
    case "or": return predicate.predicates.some((item) =>
      evaluateRetrievalPredicate(item, document)
    );
    case "not": return !evaluateRetrievalPredicate(predicate.predicate, document);
    case "vector": throw new RuntimeSearchError("Memory search does not support vector retrieval");
  }
}

function compareSearchValues(left: unknown, right: unknown): number {
  if (Object.is(left, right)) return 0;
  if (left === undefined || left === null) return 1;
  if (right === undefined || right === null) return -1;
  if (typeof left === "number" && typeof right === "number") return left - right;
  if (typeof left === "string" && typeof right === "string") {
    return left.localeCompare(right);
  }
  if (typeof left === "boolean" && typeof right === "boolean") {
    return Number(left) - Number(right);
  }
  return String(left).localeCompare(String(right));
}
import {
  analyzeRetrievalCompatibility,
  createRetrievalIr,
  type RetrievalCapabilityProfile,
  type RetrievalIr,
  type RetrievalPredicate,
  type RetrievalValue,
} from "@slopmissle/ir";
