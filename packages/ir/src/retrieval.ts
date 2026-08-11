import { z } from "zod";
import {
  inlineProviderFunctions,
  type ProviderExpression,
  type ProviderIr,
} from "./provider.js";

const retrievalScalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
export type RetrievalScalar = z.infer<typeof retrievalScalarSchema>;

export const retrievalValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("literal"), value: retrievalScalarSchema }),
  z.object({ kind: z.literal("parameter"), name: z.string().min(1) }),
]);
export type RetrievalValue = z.infer<typeof retrievalValueSchema>;

export type RetrievalPredicate =
  | { kind: "matchAll" }
  | { kind: "text"; fields: string[]; query: RetrievalValue }
  | { kind: "equals"; field: string; value: RetrievalValue }
  | { kind: "in"; field: string; values: RetrievalValue[] }
  | {
      kind: "range";
      field: string;
      lower?: { value: RetrievalValue; inclusive: boolean } | undefined;
      upper?: { value: RetrievalValue; inclusive: boolean } | undefined;
    }
  | { kind: "and"; predicates: RetrievalPredicate[] }
  | { kind: "or"; predicates: RetrievalPredicate[] }
  | { kind: "not"; predicate: RetrievalPredicate }
  | { kind: "vector"; field: string; vector: number[]; neighbors: number };

export const retrievalPredicateSchema: z.ZodType<RetrievalPredicate> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("matchAll") }),
    z.object({
      kind: z.literal("text"),
      fields: z.array(z.string().min(1)).min(1),
      query: retrievalValueSchema,
    }),
    z.object({
      kind: z.literal("equals"),
      field: z.string().min(1),
      value: retrievalValueSchema,
    }),
    z.object({
      kind: z.literal("in"),
      field: z.string().min(1),
      values: z.array(retrievalValueSchema).min(1),
    }),
    z.object({
      kind: z.literal("range"),
      field: z.string().min(1),
      lower: z.object({ value: retrievalValueSchema, inclusive: z.boolean() }).optional(),
      upper: z.object({ value: retrievalValueSchema, inclusive: z.boolean() }).optional(),
    }).refine((value) => value.lower !== undefined || value.upper !== undefined, {
      message: "A retrieval range requires a lower or upper bound",
    }),
    z.object({
      kind: z.literal("and"),
      predicates: z.array(retrievalPredicateSchema).min(1),
    }),
    z.object({
      kind: z.literal("or"),
      predicates: z.array(retrievalPredicateSchema).min(1),
    }),
    z.object({ kind: z.literal("not"), predicate: retrievalPredicateSchema }),
    z.object({
      kind: z.literal("vector"),
      field: z.string().min(1),
      vector: z.array(z.number().finite()).min(1),
      neighbors: z.number().int().positive(),
    }).refine((value) => value.field === "embedding", {
      path: ["field"],
      message: "Vector retrieval field must be the canonical embedding field",
    }),
  ]),
);

export const retrievalCapabilitySchema = z.enum([
  "textSearch",
  "exactFilter",
  "setFilter",
  "rangeFilter",
  "booleanLogic",
  "fieldSort",
  "offsetPagination",
  "vectorSearch",
]);
export type RetrievalCapability = z.infer<typeof retrievalCapabilitySchema>;

export const retrievalIrSchema = z.object({
  schemaVersion: z.literal(1),
  indexId: z.string().min(1),
  indexName: z.string().min(1),
  predicate: retrievalPredicateSchema,
  sort: z.array(z.object({
    field: z.string().min(1),
    direction: z.enum(["ascending", "descending"]),
  })),
  pagination: z.object({
    limit: z.number().int().positive().max(1_000),
    offset: z.number().int().nonnegative(),
  }),
  // Projection selects stored document fields. For vector retrieval it records
  // the complete stored metadata shape returned by VectorMatch; current vector
  // adapters return that fixed metadata contract rather than a narrowed subset.
  projection: z.array(z.string().min(1)),
  requirements: z.array(retrievalCapabilitySchema),
}).superRefine((value, context) => {
  const expected = expectedRetrievalRequirements(value.predicate, value.sort);
  const actual = [...value.requirements].sort();
  if (new Set(value.requirements).size !== value.requirements.length ||
    actual.length !== expected.length || actual.some((item, index) => item !== expected[index])) {
    context.addIssue({
      code: "custom",
      path: ["requirements"],
      message: `Retrieval requirements must exactly match derived capabilities: ${expected.join(", ")}`,
    });
  }
  if (new Set(value.projection).size !== value.projection.length) {
    context.addIssue({
      code: "custom",
      path: ["projection"],
      message: "Retrieval projection fields must be unique",
    });
  }
  const vectorShapeError = vectorPredicateShapeError(value.predicate);
  if (vectorShapeError) {
    context.addIssue({ code: "custom", path: ["predicate"], message: vectorShapeError });
  }
});
export type RetrievalIr = z.infer<typeof retrievalIrSchema>;

export interface RetrievalIndexShape {
  id: string;
  name: string;
  fields: ReadonlyArray<{
    name: string;
    capabilities: readonly ("searchable" | "filterable" | "sortable" | "stored")[];
  }>;
}

export interface RetrievalRequestShape {
  text: string;
  filters: ReadonlyArray<{
    field: string;
    operator: "equals" | "in";
    value: unknown;
  }>;
  sort: ReadonlyArray<{ field: string; direction: "ascending" | "descending" }>;
  limit: number;
  offset: number;
}

export class RetrievalLoweringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetrievalLoweringError";
  }
}

function literal(value: unknown, context: string): RetrievalValue {
  const parsed = retrievalScalarSchema.safeParse(value);
  if (!parsed.success) throw new RetrievalLoweringError(`${context} requires a scalar value`);
  return { kind: "literal", value: parsed.data };
}

export function retrievalRequirements(
  predicate: RetrievalPredicate,
  into = new Set<RetrievalCapability>(),
): Set<RetrievalCapability> {
  switch (predicate.kind) {
    case "text": into.add("textSearch"); break;
    case "equals": into.add("exactFilter"); break;
    case "in": into.add("setFilter"); break;
    case "range": into.add("rangeFilter"); break;
    case "and":
    case "or":
      into.add("booleanLogic");
      predicate.predicates.forEach((item) => retrievalRequirements(item, into));
      break;
    case "not":
      into.add("booleanLogic");
      retrievalRequirements(predicate.predicate, into);
      break;
    case "vector": into.add("vectorSearch"); break;
    case "matchAll": break;
  }
  return into;
}

function expectedRetrievalRequirements(
  predicate: RetrievalPredicate,
  sort: ReadonlyArray<unknown>,
): RetrievalCapability[] {
  const requirements = retrievalRequirements(predicate);
  if (sort.length > 0) requirements.add("fieldSort");
  requirements.add("offsetPagination");
  return [...requirements].sort();
}

function predicateContainsVector(predicate: RetrievalPredicate): boolean {
  if (predicate.kind === "vector") return true;
  if (predicate.kind === "and" || predicate.kind === "or") {
    return predicate.predicates.some(predicateContainsVector);
  }
  return predicate.kind === "not" && predicateContainsVector(predicate.predicate);
}

function vectorPredicateShapeError(predicate: RetrievalPredicate): string | undefined {
  if (!predicateContainsVector(predicate) || predicate.kind === "vector") return undefined;
  if (predicate.kind !== "and") {
    return "Vector retrieval requires a vector predicate, optionally ANDed with metadata filters";
  }
  const directVectors = predicate.predicates.filter((item) => item.kind === "vector");
  if (directVectors.length !== 1) return "Vector retrieval requires exactly one direct vector predicate";
  if (predicate.predicates.some((item) => item.kind !== "vector" && predicateContainsVector(item))) {
    return "Vector retrieval cannot nest a vector predicate inside metadata filters";
  }
  return undefined;
}

function and(predicates: RetrievalPredicate[]): RetrievalPredicate {
  const flattened = predicates.flatMap((predicate) =>
    predicate.kind === "matchAll" ? [] : predicate.kind === "and" ? predicate.predicates : [predicate]
  );
  return flattened.length === 0
    ? { kind: "matchAll" }
    : flattened.length === 1
      ? flattened[0]!
      : { kind: "and", predicates: flattened };
}

export function createRetrievalIr(
  index: RetrievalIndexShape,
  request: RetrievalRequestShape,
): RetrievalIr {
  const searchable = index.fields
    .filter((field) => field.capabilities.includes("searchable"))
    .map((field) => field.name);
  // Treat an empty request as an explicit identity predicate. Keeping the
  // identity in the input also makes compound normalization responsible for
  // removing match-all terms in one place.
  const predicates: RetrievalPredicate[] = [{ kind: "matchAll" }];
  if (request.text.trim()) {
    if (searchable.length === 0) {
      throw new RetrievalLoweringError("Text search requires at least one searchable index field");
    }
    predicates.push({ kind: "text", fields: searchable, query: literal(request.text, "Search text") });
  }
  for (const filter of request.filters) {
    if (filter.operator === "equals") {
      predicates.push({ kind: "equals", field: filter.field, value: literal(filter.value, `Filter ${filter.field}`) });
    } else {
      if (!Array.isArray(filter.value) || filter.value.length === 0) {
        throw new RetrievalLoweringError(`Set filter ${filter.field} requires at least one value`);
      }
      predicates.push({
        kind: "in",
        field: filter.field,
        values: filter.value.map((value) => literal(value, `Set filter ${filter.field}`)),
      });
    }
  }
  return createRetrievalIrFromPredicate(index, and(predicates), {
    sort: request.sort,
    limit: request.limit,
    offset: request.offset,
  });
}

export function createRetrievalIrFromPredicate(
  index: RetrievalIndexShape,
  predicate: RetrievalPredicate,
  options: {
    sort?: ReadonlyArray<{ field: string; direction: "ascending" | "descending" }>;
    limit?: number;
    offset?: number;
    projection?: ReadonlyArray<string>;
  } = {},
): RetrievalIr {
  const sort = options.sort ?? [];
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  const duplicateField = index.fields.find((field, fieldIndex) =>
    index.fields.findIndex((candidate) => candidate.name === field.name) !== fieldIndex
  );
  if (duplicateField) {
    throw new RetrievalLoweringError(`Index ${index.name} declares duplicate field ${duplicateField.name}`);
  }
  const fields = new Map(index.fields.map((field) => [field.name, field]));
  const requireFieldCapability = (
    fieldName: string,
    capability: "searchable" | "filterable" | "sortable" | "stored",
    context: string,
  ): void => {
    const field = fields.get(fieldName);
    if (!field) throw new RetrievalLoweringError(`${context} references unknown index field ${fieldName}`);
    if (!field.capabilities.includes(capability)) {
      throw new RetrievalLoweringError(`${context} field ${fieldName} must be ${capability}`);
    }
  };
  const validatePredicate = (value: RetrievalPredicate): void => {
    switch (value.kind) {
      case "text":
        value.fields.forEach((field) => requireFieldCapability(field, "searchable", "Text search"));
        break;
      case "equals":
      case "in":
      case "range":
        requireFieldCapability(value.field, "filterable", "Filter");
        break;
      case "and":
      case "or":
        value.predicates.forEach(validatePredicate);
        break;
      case "not":
        validatePredicate(value.predicate);
        break;
      case "matchAll":
        break;
      case "vector":
        if (value.field !== "embedding") {
          throw new RetrievalLoweringError(`Vector retrieval field must be the canonical embedding field, received ${value.field}`);
        }
        break;
    }
  };
  validatePredicate(predicate);
  const vectorShapeError = vectorPredicateShapeError(predicate);
  if (vectorShapeError) throw new RetrievalLoweringError(vectorShapeError);
  sort.forEach((item) => requireFieldCapability(item.field, "sortable", "Sort"));
  const vectorRetrieval = predicateContainsVector(predicate);
  const storedFields = index.fields
    .filter((field) => field.capabilities.includes("stored"))
    .map((field) => field.name);
  if (vectorRetrieval && options.projection &&
    (options.projection.length !== storedFields.length ||
      options.projection.some((field, index) => field !== storedFields[index]))) {
    throw new RetrievalLoweringError(
      "Vector retrieval projection must exactly match the index stored metadata fields",
    );
  }
  const projection = options.projection
    ? [...options.projection]
    : storedFields;
  projection.forEach((field) => requireFieldCapability(field, "stored", "Projection"));
  const requirements = expectedRetrievalRequirements(predicate, sort);
  return retrievalIrSchema.parse({
    schemaVersion: 1,
    indexId: index.id,
    indexName: index.name,
    predicate,
    sort: [...sort],
    pagination: { limit, offset },
    projection,
    requirements,
  });
}

export interface RetrievalCapabilityProfile {
  name: string;
  capabilities: ReadonlySet<RetrievalCapability>;
  allowApplicationFallback: boolean;
}

export interface RetrievalCompatibilityReport {
  provider: string;
  compatible: boolean;
  mode: "provider" | "application" | "rejected";
  unsupportedCapabilities: RetrievalCapability[];
  reason?: string;
}

export function analyzeRetrievalCompatibility(
  retrieval: RetrievalIr,
  profile: RetrievalCapabilityProfile,
): RetrievalCompatibilityReport {
  const expectedRequirements = expectedRetrievalRequirements(retrieval.predicate, retrieval.sort);
  const actualRequirements = [...retrieval.requirements].sort();
  if (new Set(retrieval.requirements).size !== retrieval.requirements.length ||
    actualRequirements.length !== expectedRequirements.length ||
    actualRequirements.some((item, index) => item !== expectedRequirements[index])) {
    throw new RetrievalLoweringError(
      `Retrieval requirements do not match derived capabilities: expected ${expectedRequirements.join(", ")}`,
    );
  }
  const unsupportedCapabilities = expectedRequirements
    .filter((requirement) => !profile.capabilities.has(requirement))
    .sort();
  if (unsupportedCapabilities.length === 0) {
    return { provider: profile.name, compatible: true, mode: "provider", unsupportedCapabilities };
  }
  // Every current retrieval operator affects membership, ordering, scoring, totals, or page boundaries.
  // Post-retrieval application fallback would therefore change observable search semantics.
  return {
    provider: profile.name,
    compatible: false,
    mode: "rejected",
    unsupportedCapabilities,
    reason: profile.allowApplicationFallback
      ? "Application fallback is unsafe for retrieval operators that affect result membership or order"
      : "The selected provider lacks required retrieval capabilities",
  };
}

function fieldReference(
  expression: ProviderExpression,
  root: string,
  allowedFields: ReadonlySet<string>,
): string | undefined {
  if (expression.kind !== "member") return undefined;
  const members: string[] = [];
  let current: ProviderExpression = expression;
  while (current.kind === "member") {
    members.unshift(current.member);
    current = current.object;
  }
  if (current.kind !== "reference" || current.target.name !== root || current.path.length !== 0 || members.length !== 1) {
    return undefined;
  }
  return allowedFields.has(members[0]!) ? members[0] : undefined;
}

function retrievalValue(expression: ProviderExpression): RetrievalValue | undefined {
  if (expression.kind === "literal") return literal(expression.value, "Provider predicate");
  if (expression.kind === "reference" && expression.target.kind === "parameter" && expression.path.length === 0) {
    return { kind: "parameter", name: expression.target.name };
  }
  return undefined;
}

export function lowerProviderExpressionToRetrieval(options: {
  provider: ProviderIr;
  expression: ProviderExpression;
  root: string;
  fields: ReadonlySet<string>;
}): RetrievalPredicate {
  const lowered = inlineProviderFunctions(options.provider, options.expression);
  const visit = (expression: ProviderExpression): RetrievalPredicate => {
    if (expression.kind !== "binary") {
      throw new RetrievalLoweringError(`Retrieval predicates do not support ${expression.kind} expressions`);
    }
    if (expression.operator === "and" || expression.operator === "or") {
      const predicates = [visit(expression.left), visit(expression.right)];
      return expression.operator === "and" ? and(predicates) : { kind: "or", predicates };
    }
    const leftField = fieldReference(expression.left, options.root, options.fields);
    const rightField = fieldReference(expression.right, options.root, options.fields);
    const field = leftField ?? rightField;
    const value = leftField ? retrievalValue(expression.right) : rightField ? retrievalValue(expression.left) : undefined;
    if (!field || !value || leftField && rightField) {
      throw new RetrievalLoweringError("Retrieval comparisons require one indexed field and one literal or parameter");
    }
    if (expression.operator === "==") return { kind: "equals", field, value };
    if (expression.operator === "!=") return { kind: "not", predicate: { kind: "equals", field, value } };
    if (["<", "<=", ">", ">="].includes(expression.operator)) {
      const operator = leftField
        ? expression.operator
        : ({ "<": ">", "<=": ">=", ">": "<", ">=": "<=" } as const)[expression.operator as "<" | "<=" | ">" | ">="];
      return operator === ">" || operator === ">="
        ? { kind: "range", field, lower: { value, inclusive: operator === ">=" } }
        : { kind: "range", field, upper: { value, inclusive: operator === "<=" } };
    }
    throw new RetrievalLoweringError(`Retrieval predicates do not support ${expression.operator}`);
  };
  return retrievalPredicateSchema.parse(visit(lowered));
}

export function bindRetrievalParameters(
  retrieval: RetrievalIr,
  parameters: Readonly<Record<string, RetrievalScalar>>,
): RetrievalIr {
  const bindValue = (value: RetrievalValue): RetrievalValue => {
    if (value.kind === "literal") return value;
    if (!Object.hasOwn(parameters, value.name)) {
      throw new RetrievalLoweringError(`Missing retrieval parameter ${value.name}`);
    }
    return { kind: "literal", value: parameters[value.name]! };
  };
  const bindPredicate = (predicate: RetrievalPredicate): RetrievalPredicate => {
    switch (predicate.kind) {
      case "text": return { ...predicate, query: bindValue(predicate.query) };
      case "equals": return { ...predicate, value: bindValue(predicate.value) };
      case "in": return { ...predicate, values: predicate.values.map(bindValue) };
      case "range": return {
        ...predicate,
        ...(predicate.lower ? { lower: { ...predicate.lower, value: bindValue(predicate.lower.value) } } : {}),
        ...(predicate.upper ? { upper: { ...predicate.upper, value: bindValue(predicate.upper.value) } } : {}),
      };
      case "and":
      case "or": return { ...predicate, predicates: predicate.predicates.map(bindPredicate) };
      case "not": return { ...predicate, predicate: bindPredicate(predicate.predicate) };
      case "matchAll":
      case "vector": return predicate;
    }
  };
  return retrievalIrSchema.parse({ ...retrieval, predicate: bindPredicate(retrieval.predicate) });
}

export function splitVectorRetrieval(predicate: RetrievalPredicate): {
  vector: Extract<RetrievalPredicate, { kind: "vector" }>;
  filter?: RetrievalPredicate | undefined;
} {
  if (predicate.kind === "vector") return { vector: predicate };
  if (predicate.kind !== "and") {
    throw new RetrievalLoweringError("Vector retrieval requires a vector predicate, optionally ANDed with metadata filters");
  }
  const vectors = predicate.predicates.filter(
    (item): item is Extract<RetrievalPredicate, { kind: "vector" }> => item.kind === "vector",
  );
  if (vectors.length !== 1) throw new RetrievalLoweringError("Vector retrieval requires exactly one vector predicate");
  const filters = predicate.predicates.filter((item) => item.kind !== "vector");
  return {
    vector: vectors[0]!,
    ...(filters.length === 0
      ? {}
      : { filter: filters.length === 1 ? filters[0]! : { kind: "and" as const, predicates: filters } }),
  };
}
