import {
  analyzeRetrievalCompatibility,
  type RetrievalCapabilityProfile,
  type RetrievalIr,
  type RetrievalPredicate,
  type RetrievalValue,
} from "@slopmissle/ir";
import type { SearchIndexDefinition } from "@slopmissle/runtime";
import { createHash } from "node:crypto";

export const openSearchRetrievalProfile: RetrievalCapabilityProfile = {
  name: "opensearch",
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
};

export interface OpenSearchIndexExecutionPlan {
  schemaVersion: 1;
  indexId: string;
  alias: string;
  mappings: {
    dynamic: false;
    properties: Record<string, Record<string, unknown>>;
  };
}

export interface OpenSearchQueryExecutionPlan {
  schemaVersion: 1;
  indexId: string;
  alias: string;
  body: {
    from: number;
    size: number;
    _source: string[];
    query: Record<string, unknown>;
    sort: Array<Record<string, "asc" | "desc">>;
  };
}

export class OpenSearchPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OpenSearchPlanError";
  }
}

export function openSearchSegment(value: string): string {
  const digest = createHash("sha256").update(value).digest("hex").slice(0, 12);
  const slug = value.toLocaleLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|[._-]+$/g, "").slice(0, 35);
  return `${slug || "x"}-${digest}`;
}

export function openSearchAlias(indexPrefix: string, index: Pick<SearchIndexDefinition, "id" | "name">): string {
  const display = [indexPrefix, index.name]
    .map((value) => value.toLocaleLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^[._-]+|[._-]+$/g, ""))
    .filter(Boolean).join("-").slice(0, 70);
  const digest = createHash("sha256")
    .update(`${indexPrefix}\u0000${index.id}\u0000${index.name}`)
    .digest("hex").slice(0, 16);
  return `${display || "index"}-${digest}`;
}

function openSearchType(type: SearchIndexDefinition["fields"][number]["type"]): string {
  return type === "decimal" ? "double" : type;
}

function fieldPath(index: SearchIndexDefinition, name: string): string {
  const field = index.fields.find((candidate) => candidate.name === name);
  if (!field) throw new OpenSearchPlanError(`Unknown OpenSearch field ${name}`);
  return field.type === "text" &&
    (field.capabilities.includes("filterable") || field.capabilities.includes("sortable"))
    ? `${name}.keyword`
    : name;
}

function resolvedValue(value: RetrievalValue): string | number | boolean | null {
  if (value.kind === "parameter") {
    throw new OpenSearchPlanError(`Unbound retrieval parameter ${value.name}`);
  }
  return value.value;
}

function queryClause(
  index: SearchIndexDefinition,
  predicate: RetrievalPredicate,
): Record<string, unknown> {
  switch (predicate.kind) {
    case "matchAll": return { match_all: {} };
    case "text": return {
      multi_match: {
        query: resolvedValue(predicate.query),
        fields: predicate.fields,
      },
    };
    case "equals": return {
      term: { [fieldPath(index, predicate.field)]: resolvedValue(predicate.value) },
    };
    case "in": return {
      terms: { [fieldPath(index, predicate.field)]: predicate.values.map(resolvedValue) },
    };
    case "range": return {
      range: {
        [fieldPath(index, predicate.field)]: {
          ...(predicate.lower
            ? { [predicate.lower.inclusive ? "gte" : "gt"]: resolvedValue(predicate.lower.value) }
            : {}),
          ...(predicate.upper
            ? { [predicate.upper.inclusive ? "lte" : "lt"]: resolvedValue(predicate.upper.value) }
            : {}),
        },
      },
    };
    case "and": return { bool: { must: predicate.predicates.map((item) => queryClause(index, item)) } };
    case "or": return {
      bool: {
        should: predicate.predicates.map((item) => queryClause(index, item)),
        minimum_should_match: 1,
      },
    };
    case "not": return { bool: { must_not: [queryClause(index, predicate.predicate)] } };
    case "vector": throw new OpenSearchPlanError("This OpenSearch profile does not support vector retrieval");
  }
}

export function createOpenSearchIndexExecutionPlan(
  indexPrefix: string,
  index: SearchIndexDefinition,
): OpenSearchIndexExecutionPlan {
  return {
    schemaVersion: 1,
    indexId: index.id,
    alias: openSearchAlias(indexPrefix, index),
    mappings: {
      dynamic: false,
      properties: Object.fromEntries(index.fields.map((field) => [field.name, {
        type: openSearchType(field.type),
        ...(field.type === "text" &&
          (field.capabilities.includes("filterable") || field.capabilities.includes("sortable"))
          ? { fields: { keyword: { type: "keyword" } } }
          : {}),
      }])),
    },
  };
}

export function createOpenSearchQueryExecutionPlan(
  indexPrefix: string,
  index: SearchIndexDefinition,
  retrieval: RetrievalIr,
): OpenSearchQueryExecutionPlan {
  if (retrieval.indexId !== index.id) {
    throw new OpenSearchPlanError(
      `Retrieval index ${retrieval.indexId} does not match OpenSearch index ${index.id}`,
    );
  }
  const compatibility = analyzeRetrievalCompatibility(retrieval, openSearchRetrievalProfile);
  if (!compatibility.compatible) {
    throw new OpenSearchPlanError(
      `OpenSearch cannot execute ${compatibility.unsupportedCapabilities.join(", ")}: ${compatibility.reason}`,
    );
  }
  return {
    schemaVersion: 1,
    indexId: index.id,
    alias: openSearchAlias(indexPrefix, index),
    body: {
      from: retrieval.pagination.offset,
      size: retrieval.pagination.limit,
      _source: [...retrieval.projection],
      query: queryClause(index, retrieval.predicate),
      sort: retrieval.sort.map((sort) => ({
        [fieldPath(index, sort.field)]: sort.direction === "ascending" ? "asc" : "desc",
      })),
    },
  };
}
