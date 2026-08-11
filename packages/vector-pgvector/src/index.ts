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

export const pgvectorProfile: RetrievalCapabilityProfile = {
  name: "pgvector",
  capabilities: new Set(["vectorSearch", "exactFilter", "setFilter", "rangeFilter", "booleanLogic", "offsetPagination"]),
  allowApplicationFallback: false,
};

export class PgvectorPlanError extends Error {
  constructor(message: string) { super(message); this.name = "PgvectorPlanError"; }
}

const identifier = (value: string) => {
  const normalized = value.toLocaleLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "");
  const digest = createHash("sha256").update(value).digest("hex").slice(0, 16);
  return `"${(normalized || "vector").slice(0, 46)}_${digest}"`;
};
const rawValue = (value: RetrievalValue) => {
  if (value.kind === "parameter") throw new PgvectorPlanError(`Unbound retrieval parameter ${value.name}`);
  return value.value;
};
const validMetadata = (value: unknown): value is Record<string, string | number | boolean | null> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
  Object.values(value as Record<string, unknown>).every((item) =>
    item === null || typeof item === "string" || typeof item === "boolean" ||
    typeof item === "number" && Number.isFinite(item)
  );

function compileFilter(predicate: RetrievalPredicate, values: unknown[]): string {
  const add = (value: unknown) => { values.push(value); return `$${values.length}`; };
  const field = (name: string) => `metadata -> ${add(name)}`;
  switch (predicate.kind) {
    case "equals": return `${field(predicate.field)} = ${add(JSON.stringify(rawValue(predicate.value)))}::jsonb`;
    case "in": return `(${predicate.values.map((value) => `${field(predicate.field)} = ${add(JSON.stringify(rawValue(value)))}::jsonb`).join(" OR ")})`;
    case "range": {
      const clauses: string[] = [];
      if (predicate.lower) clauses.push(`(${field(predicate.field)} #>> '{}')::numeric ${predicate.lower.inclusive ? ">=" : ">"} ${add(rawValue(predicate.lower.value))}`);
      if (predicate.upper) clauses.push(`(${field(predicate.field)} #>> '{}')::numeric ${predicate.upper.inclusive ? "<=" : "<"} ${add(rawValue(predicate.upper.value))}`);
      return `(${clauses.join(" AND ")})`;
    }
    case "and": return `(${predicate.predicates.map((item) => compileFilter(item, values)).join(" AND ")})`;
    case "or": return `(${predicate.predicates.map((item) => compileFilter(item, values)).join(" OR ")})`;
    case "not": return `(NOT ${compileFilter(predicate.predicate, values)})`;
    case "matchAll": return "TRUE";
    case "text":
    case "vector": throw new PgvectorPlanError(`Unsupported pgvector metadata predicate ${predicate.kind}`);
  }
}

export function createPgvectorSchemaPlan(table: string, index: VectorIndexDefinition): string[] {
  const name = identifier(table);
  const operatorClass = index.metric === "cosine" ? "vector_cosine_ops" : index.metric === "dot" ? "vector_ip_ops" : "vector_l2_ops";
  return [
    "CREATE EXTENSION IF NOT EXISTS vector",
    `CREATE TABLE ${name} (id text PRIMARY KEY, embedding vector(${index.dimensions}) NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb)`,
    `CREATE INDEX ${identifier(`${table}_embedding_idx`)} ON ${name} USING hnsw (embedding ${operatorClass})`,
  ];
}

export function createPgvectorQueryPlan(table: string, index: VectorIndexDefinition, retrieval: RetrievalIr): { text: string; values: unknown[] } {
  if (retrieval.indexId !== index.id) {
    throw new PgvectorPlanError(`Retrieval index ${retrieval.indexId} does not match pgvector index ${index.id}`);
  }
  const compatibility = analyzeRetrievalCompatibility(retrieval, pgvectorProfile);
  if (!compatibility.compatible) throw new PgvectorPlanError(`pgvector cannot execute ${compatibility.unsupportedCapabilities.join(", ")}`);
  const { vector, filter } = splitVectorRetrieval(retrieval.predicate);
  if (vector.vector.length !== index.dimensions || vector.vector.some((coordinate) => !Number.isFinite(coordinate))) {
    throw new PgvectorPlanError(`pgvector query requires ${index.dimensions} finite dimensions`);
  }
  const values: unknown[] = [`[${vector.vector.join(",")}]`];
  const distance = index.metric === "cosine" ? "<=>" : index.metric === "dot" ? "<#>" : "<->";
  const where = filter ? ` WHERE ${compileFilter(filter, values)}` : "";
  values.push(retrieval.pagination.limit, retrieval.pagination.offset);
  return {
    text: `SELECT id, metadata, (embedding ${distance} $1::vector) AS distance FROM ${identifier(table)}${where} ORDER BY distance ASC, id ASC LIMIT $${values.length - 1} OFFSET $${values.length}`,
    values,
  };
}

export interface PgvectorClient {
  query<TResult extends Record<string, unknown> = Record<string, unknown>>(text: string, values?: readonly unknown[]): Promise<{ rows: TResult[] }>;
}

export function createPgvectorAdapter(options: {
  client: PgvectorClient;
  namespace: string;
  generationId?: () => string;
}): VectorStoreAdapter {
  const active = new Map<string, string>();
  const generations = new Map<string, string>();
  const base = (index: VectorIndexDefinition) => `${options.namespace}_${index.id}_${index.name}`;
  const indexIdentity = (index: VectorIndexDefinition) => `${index.id}\u0000${base(index)}`;
  const requireGeneration = (index: VectorIndexDefinition, generation: string): void => {
    if (generations.get(generation) !== indexIdentity(index)) {
      throw new PgvectorPlanError(`pgvector generation ${generation} does not belong to index ${index.id}`);
    }
  };
  return {
    retrieval: pgvectorProfile,
    async beginReindex(index) {
      const table = `${base(index)}_${options.generationId?.() ?? Date.now()}`;
      if (generations.has(table)) throw new PgvectorPlanError(`pgvector generation ${table} already exists`);
      for (const statement of createPgvectorSchemaPlan(table, index)) await options.client.query(statement);
      generations.set(table, indexIdentity(index));
      return table;
    },
    async upsert(index, document: VectorDocument, generation) {
      if (document.vector.length !== index.dimensions || document.vector.some((coordinate) => !Number.isFinite(coordinate))) {
        throw new PgvectorPlanError(`pgvector document requires ${index.dimensions} finite dimensions`);
      }
      const table = generation ?? active.get(index.id);
      if (!table) throw new PgvectorPlanError(`No active pgvector generation for ${index.name}`);
      if (generation !== undefined) requireGeneration(index, generation);
      await options.client.query(
        `INSERT INTO ${identifier(table)} (id, embedding, metadata) VALUES ($1, $2::vector, $3::jsonb) ON CONFLICT (id) DO UPDATE SET embedding = EXCLUDED.embedding, metadata = EXCLUDED.metadata`,
        [document.id, `[${document.vector.join(",")}]`, JSON.stringify(document.metadata)],
      );
    },
    async delete(index, documentId) {
      const table = active.get(index.id);
      if (!table) return;
      await options.client.query(`DELETE FROM ${identifier(table)} WHERE id = $1`, [documentId]);
    },
    async activate(index, generation) {
      requireGeneration(index, generation);
      active.set(index.id, generation);
      generations.delete(generation);
    },
    async abort(index, generation) { requireGeneration(index, generation); await options.client.query(`DROP TABLE IF EXISTS ${identifier(generation)}`); generations.delete(generation); },
    async query(index, retrieval): Promise<readonly VectorMatch[]> {
      const table = active.get(index.id);
      if (!table) return [];
      const plan = createPgvectorQueryPlan(table, index, retrieval);
      const result = await options.client.query<{ id: string; metadata: Record<string, string | number | boolean | null>; distance: number }>(plan.text, plan.values);
      if (!result || !Array.isArray(result.rows)) throw new PgvectorPlanError("pgvector response rows must be an array");
      return result.rows.map((row) => {
        const distance = Number(row.distance);
        if (typeof row.id !== "string" || !validMetadata(row.metadata) || !Number.isFinite(distance)) {
          throw new PgvectorPlanError("pgvector response row requires a string id, scalar metadata, and finite distance");
        }
        return {
          id: row.id,
          score: index.metric === "cosine" ? 1 - distance : -distance,
          metadata: row.metadata,
        };
      });
    },
  };
}
