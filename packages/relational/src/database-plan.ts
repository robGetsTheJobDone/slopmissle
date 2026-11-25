import { z } from "zod";
import {
  authorizationPredicateSchema,
  principalValueType,
  type ApplicationIr,
  type AuthorizationPredicate,
  type Node,
  type ProviderExpression,
  type TypeExpression,
} from "@slopmissle/ir";
import type { RelationalIr } from "./index.js";
import { relationalSchemaFingerprint } from "./index.js";
import {
  emitProviderSqlExpression,
  emitProviderSqlQuery,
  type ProviderSqlDialect,
  type ProviderSqlExternBinding,
} from "./provider-sql.js";

export type DatabaseValueCodec =
  | { kind: "scalar"; type: "string" | "integer" | "decimal" | "boolean" | "date" | "timestamp" }
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "nullable"; value: DatabaseValueCodec }
  | { kind: "list"; item: DatabaseValueCodec }
  | { kind: "object"; fields: Array<{ name: string; codec: DatabaseValueCodec }> }
  | { kind: "union"; members: DatabaseValueCodec[] };

function databaseCodecsEqual(left: DatabaseValueCodec, right: DatabaseValueCodec): boolean {
  if (left.kind !== right.kind) return false;
  if (left.kind === "scalar" && right.kind === "scalar") return left.type === right.type;
  if (left.kind === "literal" && right.kind === "literal") return Object.is(left.value, right.value);
  if (left.kind === "nullable" && right.kind === "nullable") return databaseCodecsEqual(left.value, right.value);
  if (left.kind === "list" && right.kind === "list") return databaseCodecsEqual(left.item, right.item);
  if (left.kind === "object" && right.kind === "object") {
    return left.fields.length === right.fields.length && left.fields.every((field, index) => {
      const other = right.fields[index];
      return other?.name === field.name && databaseCodecsEqual(field.codec, other.codec);
    });
  }
  if (left.kind === "union" && right.kind === "union") {
    return left.members.length === right.members.length && left.members.every((member, index) =>
      databaseCodecsEqual(member, right.members[index]!));
  }
  return false;
}

export const databaseValueCodecSchema: z.ZodType<DatabaseValueCodec> = z.lazy(() => z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("scalar"), type: z.enum(["string", "integer", "decimal", "boolean", "date", "timestamp"]) }),
  z.object({ kind: z.literal("literal"), value: z.union([z.string(), z.number(), z.boolean(), z.null()]) }),
  z.object({ kind: z.literal("nullable"), value: databaseValueCodecSchema }),
  z.object({ kind: z.literal("list"), item: databaseValueCodecSchema }),
  z.object({
    kind: z.literal("object"),
    fields: z.array(z.object({ name: z.string().min(1), codec: databaseValueCodecSchema })),
  }).superRefine((value, context) => {
    const names = new Set<string>();
    value.fields.forEach((field, index) => {
      if (names.has(field.name)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate database object codec field ${field.name}`,
          path: ["fields", index, "name"],
        });
      }
      names.add(field.name);
    });
  }),
  z.object({ kind: z.literal("union"), members: z.array(databaseValueCodecSchema).min(2) }),
]));

export const databaseParameterSchema = z.object({
  name: z.string().min(1),
  index: z.number().int().positive(),
  codec: databaseValueCodecSchema,
  defaultValue: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
}).superRefine((parameter, context) => {
  if (parameter.defaultValue === undefined) return;
  try {
    encodeDatabaseValue(parameter.defaultValue, parameter.codec, "postgres");
  } catch (error) {
    context.addIssue({
      code: "custom",
      message: `Database parameter default does not match its codec: ${error instanceof Error ? error.message : "invalid default"}`,
      path: ["defaultValue"],
    });
  }
});

export const databaseEntityPlanSchema = z.object({
  id: z.string().min(1),
  sourceEntityId: z.string().min(1),
  name: z.string().min(1),
  table: z.string().min(1),
  codec: databaseValueCodecSchema,
  fields: z.array(z.object({ name: z.string().min(1), column: z.string().min(1), codec: databaseValueCodecSchema, required: z.boolean() })),
}).superRefine((entity, context) => {
  if (entity.codec.kind !== "object") {
    context.addIssue({ code: "custom", message: "Database entity row codec must be an object", path: ["codec"] });
    return;
  }
  const fieldNames = new Set<string>();
  const columns = new Set<string>();
  entity.fields.forEach((field, index) => {
    if (fieldNames.has(field.name)) {
      context.addIssue({ code: "custom", message: `Duplicate database entity field name ${field.name}`, path: ["fields", index, "name"] });
    }
    if (columns.has(field.column)) {
      context.addIssue({ code: "custom", message: `Duplicate database entity field column ${field.column}`, path: ["fields", index, "column"] });
    }
    if (field.name === "id" || field.column === "id") {
      context.addIssue({ code: "custom", message: "Database entity id is represented only by the row codec", path: ["fields", index, field.name === "id" ? "name" : "column"] });
    }
    if (field.required === (field.codec.kind === "nullable")) {
      context.addIssue({ code: "custom", message: `Database entity field ${field.name} requiredness does not match its codec`, path: ["fields", index, "required"] });
    }
    fieldNames.add(field.name);
    columns.add(field.column);
  });
  const rowByName = new Map(entity.codec.fields.map((field) => [field.name, field.codec]));
  const idCodec = rowByName.get("id");
  if (!idCodec || idCodec.kind !== "scalar" || idCodec.type !== "string") {
    context.addIssue({ code: "custom", message: "Database entity row codec requires a scalar string id field", path: ["codec", "fields"] });
  }
  entity.fields.forEach((field, index) => {
    const rowCodec = rowByName.get(field.name);
    if (!rowCodec) {
      context.addIssue({ code: "custom", message: `Database entity row codec is missing field ${field.name}`, path: ["codec", "fields"] });
    } else if (!databaseCodecsEqual(rowCodec, field.codec)) {
      context.addIssue({ code: "custom", message: `Database entity field ${field.name} codec does not match its row codec`, path: ["fields", index, "codec"] });
    }
  });
  entity.codec.fields.forEach((field, index) => {
    if (field.name !== "id" && !fieldNames.has(field.name)) {
      context.addIssue({ code: "custom", message: `Database entity row codec has undeclared field ${field.name}`, path: ["codec", "fields", index, "name"] });
    }
  });
});
export type DatabaseEntityPlan = z.infer<typeof databaseEntityPlanSchema>;

export const databaseQueryPlanSchema = z.object({
  id: z.string().min(1),
  sourceQueryId: z.string().min(1),
  name: z.string().min(1),
  sql: z.string().min(1),
  parameters: z.array(databaseParameterSchema),
  cardinality: z.enum(["one", "optionalOne", "many", "page"]),
  resultCodec: databaseValueCodecSchema,
  dependencies: z.array(z.string().min(1)),
  statementName: z.string().min(1),
  authorization: z.object({
    id: z.string(),
    permissionId: z.string(),
    permissionName: z.string(),
    sourceAlias: z.string(),
    predicate: authorizationPredicateSchema,
    relationships: z.array(z.object({
      id: z.string(),
      fieldName: z.string(),
      targetTable: z.string(),
      cardinality: z.enum(["one", "optionalOne", "many"]),
    })),
  }).optional(),
  page: z.object({ limitParameter: z.string().min(1).optional(), literalLimit: z.number().int().positive().optional(), offsetParameter: z.string().min(1).optional(), literalOffset: z.number().int().nonnegative().optional() }).optional(),
}).superRefine((query, context) => {
  if (query.resultCodec.kind !== "object") {
    context.addIssue({ code: "custom", message: "Database query row result codec must be an object", path: ["resultCodec"] });
  }
  const parameterNames = new Set<string>();
  const parameterIndexes = new Set<number>();
  query.parameters.forEach((parameter, index) => {
    if (parameterNames.has(parameter.name)) {
      context.addIssue({ code: "custom", message: `Duplicate database query parameter name ${parameter.name}`, path: ["parameters", index, "name"] });
    }
    if (parameterIndexes.has(parameter.index)) {
      context.addIssue({ code: "custom", message: `Duplicate database query parameter index ${parameter.index}`, path: ["parameters", index, "index"] });
    }
    parameterNames.add(parameter.name);
    parameterIndexes.add(parameter.index);
  });
  const relationshipIds = new Set<string>();
  query.authorization?.relationships.forEach((relationship, index) => {
    if (relationshipIds.has(relationship.id)) {
      context.addIssue({ code: "custom", message: `Duplicate database authorization relationship id ${relationship.id}`, path: ["authorization", "relationships", index, "id"] });
    }
    relationshipIds.add(relationship.id);
  });
  if (query.cardinality !== "page") {
    if (query.page !== undefined) {
      context.addIssue({ code: "custom", message: "Only page-cardinality queries may declare page metadata", path: ["page"] });
    }
    return;
  }
  if (!query.page) {
    context.addIssue({ code: "custom", message: "Page-cardinality query requires page metadata", path: ["page"] });
    return;
  }
  const limitSources = Number(query.page.limitParameter !== undefined) + Number(query.page.literalLimit !== undefined);
  if (limitSources !== 1) {
    context.addIssue({ code: "custom", message: "Page query requires exactly one limit source", path: ["page"] });
  }
  const offsetSources = Number(query.page.offsetParameter !== undefined) + Number(query.page.literalOffset !== undefined);
  if (offsetSources > 1) {
    context.addIssue({ code: "custom", message: "Page query may declare at most one offset source", path: ["page"] });
  }
  const integerCompatible = (codec: DatabaseValueCodec, source: "limit" | "offset"): boolean => {
    if (codec.kind === "scalar") return codec.type === "integer";
    if (codec.kind === "nullable") return integerCompatible(codec.value, source);
    if (codec.kind === "literal") {
      return typeof codec.value === "number"
        && Number.isInteger(codec.value)
        && (source === "limit" ? codec.value > 0 : codec.value >= 0);
    }
    return false;
  };
  const parameterByName = new Map(query.parameters.map((parameter) => [parameter.name, parameter]));
  if (query.page.limitParameter && !parameterNames.has(query.page.limitParameter)) {
    context.addIssue({ code: "custom", message: `Unknown page limit parameter ${query.page.limitParameter}`, path: ["page", "limitParameter"] });
  } else if (query.page.limitParameter && !integerCompatible(parameterByName.get(query.page.limitParameter)!.codec, "limit")) {
    context.addIssue({ code: "custom", message: `Page limit parameter ${query.page.limitParameter} must use an integer-compatible codec`, path: ["page", "limitParameter"] });
  } else if (query.page.limitParameter) {
    const parameter = parameterByName.get(query.page.limitParameter)!;
    if (parameter.defaultValue !== undefined && (typeof parameter.defaultValue !== "number" || !Number.isInteger(parameter.defaultValue) || parameter.defaultValue <= 0)) {
      context.addIssue({ code: "custom", message: `Page limit parameter ${query.page.limitParameter} default must be a positive integer`, path: ["parameters", query.parameters.indexOf(parameter), "defaultValue"] });
    }
  }
  if (query.page.offsetParameter && !parameterNames.has(query.page.offsetParameter)) {
    context.addIssue({ code: "custom", message: `Unknown page offset parameter ${query.page.offsetParameter}`, path: ["page", "offsetParameter"] });
  } else if (query.page.offsetParameter && !integerCompatible(parameterByName.get(query.page.offsetParameter)!.codec, "offset")) {
    context.addIssue({ code: "custom", message: `Page offset parameter ${query.page.offsetParameter} must use an integer-compatible codec`, path: ["page", "offsetParameter"] });
  } else if (query.page.offsetParameter) {
    const parameter = parameterByName.get(query.page.offsetParameter)!;
    if (parameter.defaultValue !== undefined && (typeof parameter.defaultValue !== "number" || !Number.isInteger(parameter.defaultValue) || parameter.defaultValue < 0)) {
      context.addIssue({ code: "custom", message: `Page offset parameter ${query.page.offsetParameter} default must be a nonnegative integer`, path: ["parameters", query.parameters.indexOf(parameter), "defaultValue"] });
    }
  }
});
export type DatabaseQueryPlan = z.infer<typeof databaseQueryPlanSchema>;

function databaseQueryInvocationResultCodec(query: DatabaseQueryPlan): DatabaseValueCodec {
  if (query.cardinality === "one") return query.resultCodec;
  if (query.cardinality === "optionalOne") return { kind: "nullable", value: query.resultCodec };
  if (query.cardinality === "many") return { kind: "list", item: query.resultCodec };
  return {
    kind: "object",
    fields: [
      { name: "items", codec: { kind: "list", item: query.resultCodec } },
      {
        name: "pageInfo",
        codec: {
          kind: "object",
          fields: [
            { name: "limit", codec: { kind: "scalar", type: "integer" } },
            { name: "offset", codec: { kind: "scalar", type: "integer" } },
            { name: "hasMore", codec: { kind: "scalar", type: "boolean" } },
          ],
        },
      },
    ],
  };
}

function mutationQueryContractIssues(
  step: Extract<DatabaseMutationStep, { kind: "query" }>,
  query: DatabaseQueryPlan,
): string[] {
  const issues: string[] = [];
  const parameters = new Map(query.parameters.map((parameter) => [parameter.name, parameter]));
  const supplied = new Set<string>();
  for (const argument of step.arguments) {
    if (!parameters.has(argument.parameter)) issues.push(`unknown argument ${argument.parameter}`);
    supplied.add(argument.parameter);
  }
  for (const parameter of query.parameters) {
    if (parameter.defaultValue === undefined && !supplied.has(parameter.name)) issues.push(`missing required argument ${parameter.name}`);
  }
  if (step.assign) {
    const expected = databaseQueryInvocationResultCodec(query);
    if (!step.resultCodec || !databaseCodecsEqual(step.resultCodec, expected)) issues.push("assigned result codec does not match target query cardinality");
  }
  return issues;
}

const databasePhysicalParameterSchema = z.object({
  index: z.number().int().positive(),
  // `principal` reads the signed-in caller the executor is given.
  source: z.enum(["input", "local", "principal"]),
  name: z.string().min(1),
  path: z.array(z.string()),
});

const databasePhysicalParametersSchema = z.array(databasePhysicalParameterSchema).superRefine((parameters, context) => {
  const indexes = new Set<number>();
  parameters.forEach((parameter, position) => {
    if (indexes.has(parameter.index)) {
      context.addIssue({ code: "custom", message: `Duplicate physical SQL parameter index ${parameter.index}`, path: [position, "index"] });
    }
    indexes.add(parameter.index);
    const expected = position + 1;
    if (parameter.index !== expected) {
      context.addIssue({ code: "custom", message: `Physical SQL parameter at position ${expected} must use binding index ${expected}; received ${parameter.index}`, path: [position, "index"] });
    }
  });
});

const databaseMutationLeafStepSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sql"), location: z.string(), sql: z.string(), parameters: databasePhysicalParametersSchema, assign: z.string().optional(), resultCodec: databaseValueCodecSchema.optional(), resultShape: z.enum(["row", "value"]).optional() }),
  z.object({ kind: z.literal("query"), location: z.string(), queryId: z.string().min(1), arguments: z.array(z.object({ parameter: z.string().min(1), source: z.enum(["input", "local", "principal"]), name: z.string().min(1), path: z.array(z.string()) })), assign: z.string().optional(), resultCodec: databaseValueCodecSchema.optional() }),
  z.object({ kind: z.literal("assert"), location: z.string(), sql: z.string(), parameters: databasePhysicalParametersSchema, message: z.string() }),
  z.object({ kind: z.literal("return"), location: z.string(), sql: z.string(), parameters: databasePhysicalParametersSchema, resultCodec: databaseValueCodecSchema }),
  z.object({ kind: z.literal("outbox"), location: z.string(), event: z.string(), maxAttempts: z.number().int().positive(), fields: z.array(z.object({ name: z.string().min(1), sql: z.string(), parameters: databasePhysicalParametersSchema, resultCodec: databaseValueCodecSchema })) }),
]);

type DatabaseMutationLeafStep = z.infer<typeof databaseMutationLeafStepSchema>;
export type DatabaseMutationStep = DatabaseMutationLeafStep | {
  kind: "if";
  location: string;
  sql: string;
  parameters: z.infer<typeof databasePhysicalParametersSchema>;
  then: DatabaseMutationStep[];
  otherwise: DatabaseMutationStep[];
};

export const databaseMutationStepSchema: z.ZodType<DatabaseMutationStep> = z.lazy(() => z.union([
  databaseMutationLeafStepSchema,
  z.object({
    kind: z.literal("if"),
    location: z.string(),
    sql: z.string(),
    parameters: databasePhysicalParametersSchema,
    then: z.array(databaseMutationStepSchema),
    otherwise: z.array(databaseMutationStepSchema),
  }),
]));

export const databaseMutationPlanSchema = z.object({
  id: z.string().min(1),
  sourceMutationId: z.string().min(1),
  name: z.string().min(1),
  transactional: z.literal(true),
  inputs: z.array(databaseParameterSchema),
  resultCodec: databaseValueCodecSchema.optional(),
  /** The caller's shape, present when a step reads the signed-in caller. */
  principalCodec: databaseValueCodecSchema.optional(),
  dependencies: z.array(z.string().min(1)),
  steps: z.array(databaseMutationStepSchema),
}).superRefine((mutation, context) => {
  const inputNames = new Set<string>();
  const inputIndexes = new Set<number>();
  mutation.inputs.forEach((input, index) => {
    if (inputNames.has(input.name)) {
      context.addIssue({ code: "custom", message: `Duplicate database mutation input name ${input.name}`, path: ["inputs", index, "name"] });
    }
    if (inputIndexes.has(input.index)) {
      context.addIssue({ code: "custom", message: `Duplicate database mutation input index ${input.index}`, path: ["inputs", index, "index"] });
    }
    inputNames.add(input.name);
    inputIndexes.add(input.index);
  });
  const returns: Array<{ step: Extract<DatabaseMutationStep, { kind: "return" }>; path: Array<string | number> }> = [];
  const validateSteps = (steps: readonly DatabaseMutationStep[], path: Array<string | number>): boolean => {
    let guaranteedReturn = false;
    steps.forEach((step, index) => {
    const stepPath = [...path, index];
    if (guaranteedReturn) {
      context.addIssue({ code: "custom", message: "Database mutation return step must be terminal on every path", path: stepPath });
    }
    if (step.kind === "if") {
      const thenReturns = validateSteps(step.then, [...stepPath, "then"]);
      const otherwiseReturns = validateSteps(step.otherwise, [...stepPath, "otherwise"]);
      guaranteedReturn ||= thenReturns && otherwiseReturns;
      return;
    }
    if (step.kind === "query") {
      const argumentNames = new Set<string>();
      step.arguments.forEach((argument, argumentIndex) => {
        if (argumentNames.has(argument.parameter)) {
          context.addIssue({ code: "custom", message: `Duplicate mutation query argument parameter ${argument.parameter}`, path: [...stepPath, "arguments", argumentIndex, "parameter"] });
        }
        argumentNames.add(argument.parameter);
      });
      if (step.assign && !step.resultCodec) {
        context.addIssue({ code: "custom", message: "Assigned query mutation step requires a result codec", path: [...stepPath, "resultCodec"] });
      }
      return;
    }
    if (step.kind === "outbox") {
      const fieldNames = new Set<string>();
      step.fields.forEach((field, fieldIndex) => {
        if (fieldNames.has(field.name)) {
          context.addIssue({ code: "custom", message: `Duplicate mutation outbox field name ${field.name}`, path: [...stepPath, "fields", fieldIndex, "name"] });
        }
        fieldNames.add(field.name);
      });
      return;
    }
    if (step.kind === "return") {
      returns.push({ step, path: stepPath });
      guaranteedReturn = true;
      return;
    }
    if (step.kind !== "sql") return;
    if (step.resultCodec && !step.resultShape) {
      context.addIssue({ code: "custom", message: "SQL mutation step with a result codec requires an explicit result shape", path: [...stepPath, "resultShape"] });
    }
    if (step.resultShape && !step.resultCodec) {
      context.addIssue({ code: "custom", message: "SQL mutation step result shape requires a result codec", path: [...stepPath, "resultCodec"] });
    }
    if (step.resultShape === "row" && step.resultCodec?.kind !== "object") {
      context.addIssue({ code: "custom", message: "SQL mutation row result shape requires an object codec", path: [...stepPath, "resultCodec"] });
    }
    if (step.assign && (!step.resultCodec || !step.resultShape)) {
      context.addIssue({ code: "custom", message: "Assigned SQL mutation step requires a result codec and result shape", path: [...stepPath, "assign"] });
    }
  });
    return guaranteedReturn;
  };
  const complete = validateSteps(mutation.steps, ["steps"]);
  if (mutation.resultCodec) {
    const containsConditional = (steps: readonly DatabaseMutationStep[]): boolean => steps.some((step) => step.kind === "if");
    if (!containsConditional(mutation.steps) && returns.length !== 1) {
      context.addIssue({ code: "custom", message: `Database mutation with a declared result requires exactly one return step; received ${returns.length}`, path: ["steps"] });
    }
    if (!complete) {
      context.addIssue({ code: "custom", message: "Database mutation with a declared result requires a return on every execution path", path: ["steps"] });
    }
    for (const returned of returns) {
      if (!databaseCodecsEqual(returned.step.resultCodec, mutation.resultCodec)) {
        context.addIssue({ code: "custom", message: "Database mutation return codec must exactly match its declared result codec", path: [...returned.path, "resultCodec"] });
      }
    }
  } else if (returns.length > 0) {
    context.addIssue({ code: "custom", message: "Database mutation without a declared result cannot contain a return step", path: returns[0]!.path });
  }
});
export type DatabaseMutationPlan = z.infer<typeof databaseMutationPlanSchema>;

export const databasePlanManifestSchema = z.object({
  schemaVersion: z.literal(1),
  applicationId: z.string().min(1),
  persistenceId: z.string().min(1),
  schemaFingerprint: z.string().regex(/^[a-f0-9]{16}$/),
  dialect: z.enum(["postgres", "sqlite"]),
  entities: z.array(databaseEntityPlanSchema),
  queries: z.array(databaseQueryPlanSchema),
  mutations: z.array(databaseMutationPlanSchema),
  outbox: z.object({ id: z.string(), name: z.string(), retries: z.number().int().nonnegative(), backoff: z.enum(["fixed", "exponential"]) }).optional(),
  externFunctions: z.array(z.object({ id: z.string(), sqlName: z.string(), purity: z.enum(["pure", "readonly"]), determinism: z.enum(["deterministic", "nondeterministic"]) })),
}).superRefine((manifest, context) => {
  const uniqueProperty = <T extends Record<string, unknown>>(
    values: readonly T[],
    collection: "entities" | "queries" | "mutations" | "externFunctions",
    property: keyof T & string,
  ) => {
    const seen = new Set<unknown>();
    values.forEach((value, index) => {
      const identifier = value[property];
      if (seen.has(identifier)) {
        context.addIssue({ code: "custom", message: `Duplicate database ${collection} ${property} ${String(identifier)}`, path: [collection, index, property] });
      }
      seen.add(identifier);
    });
  };
  uniqueProperty(manifest.entities, "entities", "id");
  uniqueProperty(manifest.entities, "entities", "sourceEntityId");
  uniqueProperty(manifest.entities, "entities", "name");
  uniqueProperty(manifest.entities, "entities", "table");
  uniqueProperty(manifest.queries, "queries", "id");
  uniqueProperty(manifest.queries, "queries", "sourceQueryId");
  uniqueProperty(manifest.queries, "queries", "name");
  uniqueProperty(manifest.queries, "queries", "statementName");
  uniqueProperty(manifest.mutations, "mutations", "id");
  uniqueProperty(manifest.mutations, "mutations", "sourceMutationId");
  uniqueProperty(manifest.mutations, "mutations", "name");
  uniqueProperty(manifest.externFunctions, "externFunctions", "id");
  uniqueProperty(manifest.externFunctions, "externFunctions", "sqlName");

  const uniqueLookupNamespace = <T extends Record<string, unknown>>(
    values: readonly T[],
    collection: "entities" | "queries" | "mutations",
    properties: readonly (keyof T & string)[],
  ) => {
    const seen = new Map<unknown, number>();
    values.forEach((value, index) => properties.forEach((property) => {
      const identifier = value[property];
      const previous = seen.get(identifier);
      if (previous !== undefined && previous !== index) {
        context.addIssue({ code: "custom", message: `Ambiguous database ${collection} lookup identifier ${String(identifier)}`, path: [collection, index, property] });
      } else {
        seen.set(identifier, index);
      }
    }));
  };
  uniqueLookupNamespace(manifest.entities, "entities", ["name", "sourceEntityId"]);
  uniqueLookupNamespace(manifest.queries, "queries", ["name", "sourceQueryId"]);
  uniqueLookupNamespace(manifest.mutations, "mutations", ["name", "sourceMutationId"]);

  const queryByIdentifier = new Map(manifest.queries.flatMap((query) => [[query.name, query], [query.sourceQueryId, query]] as const));
  manifest.mutations.forEach((mutation, mutationIndex) => mutation.steps.forEach((step, stepIndex) => {
    if (step.kind !== "query") return;
    const query = queryByIdentifier.get(step.queryId);
    if (!query) {
      context.addIssue({ code: "custom", message: `Mutation query step references unknown manifest query ${step.queryId}`, path: ["mutations", mutationIndex, "steps", stepIndex, "queryId"] });
      return;
    }
    for (const issue of mutationQueryContractIssues(step, query)) {
      context.addIssue({ code: "custom", message: `Mutation query step ${issue}`, path: ["mutations", mutationIndex, "steps", stepIndex, issue.startsWith("assigned") ? "resultCodec" : "arguments"] });
    }
  }));
});
export type DatabasePlanManifest = z.infer<typeof databasePlanManifestSchema>;

function resolveType(type: TypeExpression, nodes: ReadonlyMap<string, Node>, seen = new Set<string>()): TypeExpression {
  if (type.kind !== "named") return type;
  if (seen.has(type.typeId)) throw new Error(`Cyclic database codec type ${type.typeId}`);
  const declaration = nodes.get(type.typeId);
  if (!declaration || declaration.kind !== "type") throw new Error(`Unknown database codec type ${type.typeId}`);
  return resolveType(declaration.value, nodes, new Set([...seen, type.typeId]));
}

export type DatabaseCodecContext = "parameter" | "storage" | "result";

/** A field that is not `required` stores null whatever its declared type. */
function nullableUnlessRequired(codec: DatabaseValueCodec, required: boolean): DatabaseValueCodec {
  return required || codec.kind === "nullable" ? codec : { kind: "nullable", value: codec };
}

export function databaseCodecForType(
  type: TypeExpression,
  application: ApplicationIr,
  context: DatabaseCodecContext = "result",
): DatabaseValueCodec {
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const codec = (input: TypeExpression, expandEntityRow = false): DatabaseValueCodec => {
    const value = resolveType(input, nodes);
    if (value.kind === "primitive") return { kind: "scalar", type: value.name === "text" ? "string" : value.name };
    if (value.kind === "literal") return { kind: "literal", value: value.value };
    if (value.kind === "optional") return { kind: "nullable", value: codec(value.value) };
    if (value.kind === "list") return { kind: "list", item: codec(value.item) };
    if (value.kind === "object") return { kind: "object", fields: value.fields.map((field) => ({ name: field.name, codec: codec(field.valueType) })) };
    if (value.kind === "union") return { kind: "union", members: value.members.map((member) => codec(member)) };
    if (value.kind === "named") throw new Error(`Unresolved database codec type ${value.typeId}`);
    if (!expandEntityRow) return { kind: "scalar", type: "string" };
    const entity = nodes.get(value.entityId);
    if (!entity || entity.kind !== "entity") throw new Error(`Unknown database codec entity ${value.entityId}`);
    const fields = application.edges
      .filter((edge) => edge.kind === "contains" && edge.from === entity.id)
      .map((edge) => nodes.get(edge.to))
      .filter((node): node is Extract<Node, { kind: "field" }> => node?.kind === "field")
      .map((field) => ({ name: field.name, codec: nullableUnlessRequired(codec(field.valueType), field.required) }));
    return { kind: "object", fields: [{ name: "id", codec: { kind: "scalar", type: "string" } }, ...fields] };
  };
  return codec(type, context === "result");
}

function queryResultCodec(query: Extract<Node, { kind: "query" }>, application: ApplicationIr): DatabaseValueCodec {
  if (query.resultType) return databaseCodecForType(query.resultType, application);
  const bindings = application.provider?.expressions.filter((binding) => binding.ownerId === query.id) ?? [];
  if (query.selections.length > 0) {
    return {
      kind: "object",
      fields: query.selections.map((selection) => {
        const type = bindings.find((binding) => binding.location === `selection.${selection.name}`)?.expression.valueType;
        if (!type) throw new Error(`Query ${query.name} selection ${selection.name} has no provider value type`);
        return { name: selection.name, codec: databaseCodecForType(type, application) };
      }),
    };
  }
  const source = application.edges.find((edge) => edge.kind === "reads" && edge.from === query.id);
  if (!source) throw new Error(`Query ${query.name} has no source`);
  return databaseCodecForType({ kind: "reference", entityId: source.to }, application);
}

function mutationQueryResultCodec(query: Extract<Node, { kind: "query" }>, application: ApplicationIr): DatabaseValueCodec {
  const item = queryResultCodec(query, application);
  if (query.cardinality === "one") return item;
  if (query.cardinality === "optionalOne") return { kind: "nullable", value: item };
  if (query.cardinality === "many") return { kind: "list", item };
  return {
    kind: "object",
    fields: [
      { name: "items", codec: { kind: "list", item } },
      {
        name: "pageInfo",
        codec: {
          kind: "object",
          fields: [
            { name: "limit", codec: { kind: "scalar", type: "integer" } },
            { name: "offset", codec: { kind: "scalar", type: "integer" } },
            { name: "hasMore", codec: { kind: "scalar", type: "boolean" } },
          ],
        },
      },
    ],
  };
}

function providerExpressionDependencies(expression: ProviderExpression, into = new Set<string>()): Set<string> {
  if (expression.kind === "relation") {
    into.add(expression.relationId);
    providerExpressionDependencies(expression.source, into);
  } else if (expression.kind === "call") {
    if (expression.target.kind !== "builtinFunction") into.add(expression.target.id);
    expression.arguments.forEach((argument) => providerExpressionDependencies(argument, into));
  } else if (expression.kind === "binary" || expression.kind === "elementWise") {
    providerExpressionDependencies(expression.left, into);
    providerExpressionDependencies(expression.right, into);
  } else if (expression.kind === "member") {
    providerExpressionDependencies(expression.object, into);
  } else if (expression.kind === "project") {
    providerExpressionDependencies(expression.collection, into);
  } else if (expression.kind === "unary" || expression.kind === "aggregate") {
    providerExpressionDependencies(expression.operand, into);
  } else if (expression.kind === "conditional") {
    providerExpressionDependencies(expression.condition, into);
    providerExpressionDependencies(expression.whenTrue, into);
    providerExpressionDependencies(expression.whenFalse, into);
  } else if (expression.kind === "object") {
    expression.fields.forEach((field) => providerExpressionDependencies(field.value, into));
  } else if (expression.kind === "list") {
    expression.items.forEach((item) => providerExpressionDependencies(item, into));
  }
  return into;
}

export interface DatabasePlanEmitterOptions {
  persistenceId: string;
  dialect: ProviderSqlDialect;
  externFunctions?: ReadonlyMap<string, ProviderSqlExternBinding>;
}

/** A mutation emits an event, but its persistence boundary has nowhere durable to put it. */
export class MissingOutboxError extends Error {
  readonly code = "MISSING_OUTBOX";
  constructor(readonly mutation: string, readonly event: string, readonly persistenceId: string) {
    super(
      `MISSING_OUTBOX: Mutation ${mutation} emits ${event}, but ${persistenceId} has no outbox. `
      + `Declare one: outbox <Name> { using <Persistence> retries 4 backoff exponential }`,
    );
    this.name = "MissingOutboxError";
  }
}

/**
 * A plan may carry outbox steps without an outbox: nothing fails until a
 * mutation actually emits. Anything about to run the plan against a real
 * database should call this first.
 */
export function assertDatabasePlanOutbox(plan: DatabasePlanManifest, persistenceId: string): void {
  if (plan.outbox) return;
  const emitted = (steps: readonly DatabaseMutationStep[]): string | undefined => {
    for (const step of steps) {
      if (step.kind === "outbox") return step.event;
      if (step.kind === "if") {
        const nested = emitted(step.then) ?? emitted(step.otherwise);
        if (nested) return nested;
      }
    }
    return undefined;
  };
  for (const mutation of plan.mutations) {
    const event = emitted(mutation.steps);
    if (event) throw new MissingOutboxError(mutation.name, event, persistenceId);
  }
}

export function createDatabasePlanManifest(
  application: ApplicationIr,
  relational: RelationalIr,
  options: DatabasePlanEmitterOptions,
): DatabasePlanManifest {
  if (!application.provider) throw new Error("Application has no provider expression IR");
  const selectedOutbox = application.nodes.find((node): node is Extract<Node, { kind: "outbox" }> => node.kind === "outbox" && node.persistenceId === options.persistenceId);
  const tables = relational.databases.flatMap((database) => database.tables);
  const queries = application.nodes
    .filter((node): node is Extract<Node, { kind: "query" }> => node.kind === "query")
    .map((query): DatabaseQueryPlan => {
      const bindings = application.provider!.expressions.filter((binding) => binding.ownerId === query.id);
      const dependencies = new Set<string>([
        ...bindings.flatMap((binding) => binding.dependencies),
        ...bindings.flatMap((binding) => [...providerExpressionDependencies(binding.expression)]),
      ]);
      const read = application.edges.find((edge) => edge.kind === "reads" && edge.from === query.id);
      if (read) dependencies.add(read.to);
      const page = query.cardinality === "page" ? {
        ...(query.pagination.limit?.kind === "path" && query.pagination.limit.target.kind === "parameter" ? { limitParameter: query.pagination.limit.target.name } : {}),
        ...(query.pagination.limit?.kind === "literal" && typeof query.pagination.limit.value === "number" ? { literalLimit: query.pagination.limit.value } : {}),
        ...(query.pagination.offset?.kind === "path" && query.pagination.offset.target.kind === "parameter" ? { offsetParameter: query.pagination.offset.target.name } : {}),
        ...(query.pagination.offset?.kind === "literal" && typeof query.pagination.offset.value === "number" ? { literalOffset: query.pagination.offset.value } : {}),
      } : undefined;
      return {
        id: `database-query:${query.id}`,
        sourceQueryId: query.id,
        name: query.name,
        statementName: `slopmissle_${options.dialect.name}_${query.id.replace(/[^A-Za-z0-9_]/g, "_")}`,
        sql: emitProviderSqlQuery(query.id, {
          application,
          relational,
          ...(options.externFunctions ? { externFunctions: options.externFunctions } : {}),
          pageLookahead: true,
        }, options.dialect),
        parameters: query.parameters.map((parameter, index) => ({ name: parameter.name, index: index + 1, codec: databaseCodecForType(parameter.valueType, application, "parameter"), ...(parameter.defaultValue !== undefined ? { defaultValue: parameter.defaultValue } : {}) })),
        cardinality: query.cardinality,
        resultCodec: queryResultCodec(query, application),
        dependencies: [...dependencies].sort(),
        ...(application.authorization.visibilityPredicates.find((predicate) => predicate.queryId === query.id) ? (() => {
          const visibility = application.authorization.visibilityPredicates.find((predicate) => predicate.queryId === query.id)!;
          const relationships = application.authorization.relationships.flatMap((relationship) => {
            if (relationship.subject.kind !== "resource") return [];
            const targetEntityId = relationship.subject.entityId;
            const target = tables.find((table) => table.sourceNodeId === targetEntityId);
            return target ? [{ id: relationship.id, fieldName: relationship.fieldName, targetTable: target.name, cardinality: relationship.cardinality }] : [];
          });
          return { authorization: { id: visibility.id, permissionId: visibility.permissionId, permissionName: application.authorization.permissions.find((permission) => permission.id === visibility.permissionId)?.name ?? visibility.permissionId, sourceAlias: visibility.alias, predicate: visibility.predicate, relationships } };
        })() : {}),
        ...(page ? { page } : {}),
      };
    });
  const externFunctions = [...(options.externFunctions ?? [])].map(([id, binding]) => ({ id, ...binding }));
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const entities = application.nodes
    .filter((node): node is Extract<Node, { kind: "entity" }> => node.kind === "entity")
    .flatMap((entity) => {
      const table = tables.find((candidate) => candidate.sourceNodeId === entity.id);
      if (!table) return [];
      const fields = application.edges
        .filter((edge) => edge.kind === "contains" && edge.from === entity.id)
        .map((edge) => nodes.get(edge.to))
        .filter((node): node is Extract<Node, { kind: "field" }> => node?.kind === "field")
        .map((field) => {
          const column = table.columns.find((candidate) => candidate.sourceNodeId === field.id);
          if (!column) throw new Error(`Entity ${entity.name} field ${field.name} has no relational column`);
          return { name: field.name, column: column.name, codec: nullableUnlessRequired(databaseCodecForType(field.valueType, application, "storage"), field.required), required: field.required };
        });
      return [{ id: `database-entity:${entity.id}`, sourceEntityId: entity.id, name: entity.name, table: table.name, codec: databaseCodecForType({ kind: "reference", entityId: entity.id }, application), fields }];
    });
  const mutations = application.nodes
    .filter((node): node is Extract<Node, { kind: "mutation" }> => node.kind === "mutation")
    .map((mutation): DatabaseMutationPlan => {
      const steps: DatabaseMutationStep[] = [];
      if (mutation.operation === "update") {
        const write = application.edges.find((edge) => edge.kind === "writes" && edge.from === mutation.id);
        const definition = entities.find((entity) => entity.sourceEntityId === write?.to);
        if (!write || !definition || !mutation.keyInput) throw new Error(`Direct mutation ${mutation.name} has no relational update target`);
        const parameters: Array<{ index: number; source: "input" | "local" | "principal"; name: string; path: string[] }> = [];
        const assignments = application.edges
          .filter((edge): edge is Extract<ApplicationIr["edges"][number], { kind: "assigns" }> => edge.kind === "assigns" && edge.from === mutation.id)
          .map((edge) => {
            const field = application.nodes.find((node) => node.id === edge.to);
            const fieldPlan = definition.fields.find((candidate) => candidate.name === field?.name);
            if (!fieldPlan) throw new Error(`Direct mutation ${mutation.name} assigns an unknown field`);
            if (edge.value.kind === "expression") throw new Error(`Direct mutation ${mutation.name} expression assignments require statement syntax`);
            const value = edge.value.kind === "literal"
              ? emitProviderSqlExpression({ kind: "literal", value: edge.value.value, valueType: null }, { application, relational }, options.dialect)
              : (() => {
                  const parameter = { index: parameters.length + 1, source: "input" as const, name: edge.value.name, path: [] };
                  parameters.push(parameter);
                  return options.dialect.parameter(parameter.index);
                })();
            return `"${fieldPlan.column}" = ${value}`;
          });
        const keyIndex = parameters.length + 1;
        parameters.push({ index: keyIndex, source: "input", name: mutation.keyInput, path: [] });
        steps.push({
          kind: "sql",
          location: "directUpdate",
          sql: `update "${definition.table}" set ${assignments.join(", ")} where "id" = ${options.dialect.parameter(keyIndex)} returning *`,
          parameters,
          resultCodec: definition.codec,
          resultShape: "row",
        });
        return {
          id: `database-mutation:${mutation.id}`,
          sourceMutationId: mutation.id,
          name: mutation.name,
          transactional: true,
          inputs: mutation.inputs.map((input, index) => ({ name: input.name, index: index + 1, codec: databaseCodecForType(input.valueType, application, "parameter") })),
          dependencies: [definition.sourceEntityId],
          steps,
        };
      }
      let activeSteps = steps;
      const assignedOwnerFields = (entityId: string): string[] => {
        const operation = application.authorization.operations.find((candidate) => candidate.operationId === mutation.id);
        return (operation?.serverAssignments ?? []).flatMap((assignment) => {
          const relationship = application.authorization.relationships.find((candidate) => candidate.id === assignment.relationshipId);
          return relationship && relationship.resourceEntityId === entityId ? [relationship.fieldName] : [];
        });
      };
      const bindingFor = (location: string) => {
        const binding = application.provider!.expressions.find((candidate) => candidate.ownerId === mutation.id && candidate.location === location);
        if (!binding) throw new Error(`Mutation ${mutation.name} has no provider expression for ${location}`);
        const parameters: Array<{ index: number; source: "input" | "local" | "principal"; name: string; path: string[] }> = [];
        const sql = emitProviderSqlExpression(binding.expression, {
          application,
          relational,
          ...(options.externFunctions ? { externFunctions: options.externFunctions } : {}),
          strictReferences: true,
          bindRuntimeValue(reference, path) {
            const source = reference.target.kind === "parameter"
              ? "input" as const
              : reference.target.kind === "builtin" && reference.target.name === "principal"
                ? "principal" as const
                : "local" as const;
            const existing = parameters.find((parameter) => parameter.source === source && parameter.name === reference.target.name && parameter.path.join(".") === path.join("."));
            if (existing) return options.dialect.parameter(existing.index);
            const parameter = { index: parameters.length + 1, source, name: reference.target.name, path: [...path] };
            parameters.push(parameter);
            return options.dialect.parameter(parameter.index);
          },
        }, options.dialect);
        return { binding, sql, parameters };
      };
      const entityPlan = (entityId: string) => {
        const found = entities.find((entity) => entity.sourceEntityId === entityId);
        if (!found) throw new Error(`Mutation ${mutation.name} entity ${entityId} is outside the selected persistence boundary`);
        return found;
      };
      const emitCreate = (location: string, entityId: string, fields: Array<{ name: string; value: unknown }>, assign?: string) => {
        const definition = entityPlan(entityId);
        const compiled = fields.map((field) => ({ field: definition.fields.find((candidate) => candidate.name === field.name), expression: bindingFor(`${location}.${field.name}`) }));
        if (compiled.some((item) => !item.field)) throw new Error(`Mutation ${mutation.name} creates an unknown field`);
        const parameters: Array<{ index: number; source: "input" | "local" | "principal"; name: string; path: string[] }> = [
          { index: 1, source: "local", name: "$generatedId", path: [] },
        ];
        const values = [options.dialect.parameter(1), ...compiled.map((item) => {
          const shifted = item.expression.parameters.map((parameter) => ({ ...parameter, index: parameter.index + parameters.length }));
          const sql = shifted.reduce((current, parameter, index) => current.replaceAll(options.dialect.parameter(index + 1), options.dialect.parameter(parameter.index)), item.expression.sql);
          parameters.push(...shifted);
          return sql;
        })];
        // A relationship assigned from the caller fills its field with the caller's id.
        const ownerColumns = assignedOwnerFields(entityId)
          .filter((name) => !fields.some((field) => field.name === name))
          .map((name) => {
            const field = definition.fields.find((candidate) => candidate.name === name);
            if (!field) throw new Error(`Mutation ${mutation.name} assigns unknown owner field ${name}`);
            parameters.push({ index: parameters.length + 1, source: "principal", name: "principal", path: ["id"] });
            values.push(options.dialect.parameter(parameters.length));
            return field.column;
          });
        const columns = ["id", ...compiled.map((item) => item.field!.column), ...ownerColumns];
        const sql = `insert into "${definition.table}" (${columns.map((column) => `"${column}"`).join(", ")}) values (${values.join(", ")}) returning *`;
        activeSteps.push({ kind: "sql", location, sql, parameters, ...(assign ? { assign } : {}), resultCodec: definition.codec, resultShape: "row" });
      };
      const emitStatements = (statements: typeof mutation.statements, branch = "statement"): void => statements.forEach((statement, index) => {
        const location = `${branch}.${index}`;
        if (statement.kind === "let") {
          if (statement.value.kind === "create") {
            emitCreate(`${location}.create`, statement.value.entityId, statement.value.fields, statement.name);
          } else if (statement.value.kind === "query") {
            const queryOperation = statement.value;
            const query = application.nodes.find((node) => node.id === queryOperation.queryId);
            if (!query || query.kind !== "query") throw new Error(`Mutation ${mutation.name} references unknown query ${queryOperation.queryId}`);
            const arguments_ = queryOperation.arguments.map((argument, argumentIndex) => {
              const caller = argument.kind === "path" && argument.target.kind === "builtin" && argument.target.name === "principal";
              if (argument.kind !== "path" || (!caller && (argument.segments.length > 0 || argument.target.kind !== "parameter" && argument.target.kind !== "local"))) {
                throw new Error(`Mutation ${mutation.name} query arguments must currently be direct input, local or principal references`);
              }
              return {
                parameter: query.parameters[argumentIndex]!.name,
                source: caller ? "principal" as const : argument.target.kind === "parameter" ? "input" as const : "local" as const,
                name: caller ? "principal" : argument.target.name,
                path: caller ? [...argument.segments] : [],
              };
            });
            activeSteps.push({ kind: "query", location, queryId: query.id, arguments: arguments_, assign: statement.name, resultCodec: mutationQueryResultCodec(query, application) });
          } else if (statement.value.kind === "invoke") {
            throw new Error(`Mutation ${mutation.name} cannot place integration invocation ${statement.value.operation} inside a database plan`);
          } else {
            const compiled = bindingFor(`${location}.let`);
            if (!compiled.binding.expression.valueType) throw new Error(`Mutation ${mutation.name} local ${statement.name} has no database type`);
            activeSteps.push({ kind: "sql", location, sql: `select ${compiled.sql} as "value"`, parameters: compiled.parameters, assign: statement.name, resultCodec: databaseCodecForType(compiled.binding.expression.valueType, application, "storage"), resultShape: "value" });
          }
        } else if (statement.kind === "if") {
          const condition = bindingFor(`${location}.condition`);
          const thenSteps: DatabaseMutationStep[] = [];
          const otherwiseSteps: DatabaseMutationStep[] = [];
          activeSteps.push({
            kind: "if",
            location,
            sql: `select ${condition.sql} as "ok"`,
            parameters: condition.parameters,
            then: thenSteps,
            otherwise: otherwiseSteps,
          });
          const parentSteps = activeSteps;
          activeSteps = thenSteps;
          emitStatements(statement.then, `${location}.then`);
          activeSteps = otherwiseSteps;
          emitStatements(statement.otherwise, `${location}.otherwise`);
          activeSteps = parentSteps;
        } else if (statement.kind === "create") {
          emitCreate(`${location}.create`, statement.entityId, statement.fields);
        } else if (statement.kind === "update") {
          const definition = entityPlan(statement.entityId);
          const key = bindingFor(`${location}.key`);
          const compiledFields = statement.fields.map((field) => ({ field: definition.fields.find((candidate) => candidate.name === field.name), expression: bindingFor(`${location}.update.${field.name}`) }));
          const parameters = [...key.parameters];
          const keySql = key.sql;
          const assignments = compiledFields.map((item) => {
            if (!item.field) throw new Error(`Mutation ${mutation.name} updates an unknown field`);
            const offset = parameters.length;
            let sql = item.expression.sql;
            item.expression.parameters.forEach((parameter) => {
              sql = sql.replaceAll(options.dialect.parameter(parameter.index), options.dialect.parameter(parameter.index + offset));
              parameters.push({ ...parameter, index: parameter.index + offset });
            });
            return `"${item.field.column}" = ${sql}`;
          });
          activeSteps.push({ kind: "sql", location, sql: `update "${definition.table}" set ${assignments.join(", ")} where "id" = ${keySql} returning *`, parameters, resultCodec: definition.codec, resultShape: "row" });
        } else if (statement.kind === "delete") {
          const definition = entityPlan(statement.entityId);
          const key = bindingFor(`${location}.key`);
          activeSteps.push({ kind: "sql", location, sql: `delete from "${definition.table}" where "id" = ${key.sql}`, parameters: key.parameters });
        } else if (statement.kind === "assert") {
          const condition = bindingFor(`${location}.condition`);
          activeSteps.push({ kind: "assert", location, sql: `select ${condition.sql} as "ok"`, parameters: condition.parameters, message: statement.message });
        } else if (statement.kind === "return") {
          const value = bindingFor(`${location}.return`);
          if (!value.binding.expression.valueType) throw new Error(`Mutation ${mutation.name} return has no database type`);
          activeSteps.push({ kind: "return", location, sql: `select ${value.sql} as "value"`, parameters: value.parameters, resultCodec: databaseCodecForType(value.binding.expression.valueType, application, "storage") });
        } else if (statement.kind === "emit") {
          const event = application.nodes.find((node) => node.id === statement.eventId);
          if (!event || event.kind !== "event") throw new Error(`Mutation ${mutation.name} emits unknown event ${statement.eventId}`);
          activeSteps.push({
            kind: "outbox",
            location,
            event: event.name,
            maxAttempts: (selectedOutbox?.retries ?? 7) + 1,
            fields: statement.fields.map((field) => {
              const value = bindingFor(`${location}.emit.${field.name}`);
              if (!value.binding.expression.valueType) throw new Error(`Mutation ${mutation.name} outbox field ${field.name} has no database type`);
              return { name: field.name, sql: `select ${value.sql} as "value"`, parameters: value.parameters, resultCodec: databaseCodecForType(value.binding.expression.valueType, application, "storage") };
            }),
          });
        } else if (statement.kind === "query") {
          throw new Error(`Mutation ${mutation.name} has an unbound query statement; bind it with let for database execution`);
        } else if (statement.kind === "invoke") {
          throw new Error(`Mutation ${mutation.name} contains ${statement.kind}, which requires an application runtime boundary`);
        }
      });
      emitStatements(mutation.statements);
      return {
        id: `database-mutation:${mutation.id}`,
        sourceMutationId: mutation.id,
        name: mutation.name,
        transactional: true,
        inputs: mutation.inputs.map((input, index) => ({ name: input.name, index: index + 1, codec: databaseCodecForType(input.valueType, application, "parameter") })),
        ...(mutation.resultType ? { resultCodec: databaseCodecForType(mutation.resultType, application, "storage") } : {}),
        ...(() => {
          const callerType = principalValueType(application);
          return callerType && JSON.stringify(steps).includes('"source":"principal"')
            ? { principalCodec: databaseCodecForType(callerType, application, "parameter") }
            : {};
        })(),
        dependencies: [...new Set(application.provider!.expressions.filter((binding) => binding.ownerId === mutation.id).flatMap((binding) => binding.dependencies))].sort(),
        steps,
      };
    });
  return databasePlanManifestSchema.parse({
    schemaVersion: 1,
    applicationId: application.root,
    persistenceId: options.persistenceId,
    schemaFingerprint: relationalSchemaFingerprint(relational),
    dialect: options.dialect.name,
    entities,
    queries,
    mutations,
    ...(selectedOutbox ? { outbox: { id: selectedOutbox.id, name: selectedOutbox.name, retries: selectedOutbox.retries, backoff: selectedOutbox.backoff } } : {}),
    externFunctions,
  });
}

export function parseDatabasePlanManifest(input: unknown): DatabasePlanManifest {
  return databasePlanManifestSchema.parse(input);
}

export function serializeDatabasePlanManifest(manifest: DatabasePlanManifest): string {
  return `${JSON.stringify(parseDatabasePlanManifest(manifest), null, 2)}\n`;
}

const snakeName = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();

const databaseParameterPath = (path: string, member: string | number): string =>
  typeof member === "number"
    ? `${path}[${member}]`
    : /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(member)
      ? `${path}.${member}`
      : `${path}[${JSON.stringify(member)}]`;

function databaseParameterError(path: string, topLevel: string, nested: string): Error {
  return new Error(path === "$" ? topLevel : `Database parameter at ${path} ${nested}`);
}

function databaseResultError(path: string, topLevel: string, nested: string): Error {
  return new Error(path === "$" ? topLevel : `Database result at ${path} ${nested}`);
}

const hasOwn = (value: object, property: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, property);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function codecAcceptsNull(codec: DatabaseValueCodec): boolean {
  if (codec.kind === "nullable") return true;
  if (codec.kind === "literal") return codec.value === null;
  return codec.kind === "union" && codec.members.some(codecAcceptsNull);
}

function stringifyDatabaseParameter(value: unknown, path: string): string {
  try {
    const result = JSON.stringify(value);
    if (result === undefined) throw new TypeError("JSON.stringify returned undefined");
    return result;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw databaseParameterError(
      path,
      `Database parameter could not be serialized as JSON: ${detail}`,
      `could not be serialized as JSON: ${detail}`,
    );
  }
}

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const parsed = match && new Date(`${value}T00:00:00.000Z`);
  return Boolean(
    parsed &&
    !Number.isNaN(parsed.getTime()) &&
    parsed.getUTCFullYear() === Number(match![1]) &&
    parsed.getUTCMonth() + 1 === Number(match![2]) &&
    parsed.getUTCDate() === Number(match![3]),
  );
}

function isValidTimestamp(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    !Number.isNaN(Date.parse(value));
}

function encodeDatabaseValueAt(
  value: unknown,
  codec: DatabaseValueCodec,
  dialect: "postgres" | "sqlite",
  path: string,
  nestedJson = false,
): unknown {
  if (codec.kind === "union") {
    const failures: string[] = [];
    for (const member of codec.members) {
      try {
        const encoded = encodeDatabaseValueAt(value, member, dialect, path, true);
        return nestedJson ? encoded : stringifyDatabaseParameter(encoded, path);
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    const summary = failures.map((failure, index) => `member ${index + 1}: ${failure}`).join("; ");
    throw databaseParameterError(
      path,
      `Database parameter does not match its union codec (${summary})`,
      `does not match its union codec (${summary})`,
    );
  }
  if (value === null) {
    if (codec.kind === "nullable" || codec.kind === "literal" && codec.value === null) return null;
    throw databaseParameterError(path, "Database parameter is unexpectedly null", "is unexpectedly null");
  }
  if (codec.kind === "nullable") return encodeDatabaseValueAt(value, codec.value, dialect, path, nestedJson);
  if (codec.kind === "literal") {
    if (value !== codec.value) {
      throw databaseParameterError(
        path,
        `Database parameter must equal ${JSON.stringify(codec.value)}`,
        `must equal ${JSON.stringify(codec.value)}`,
      );
    }
    return value;
  }
  if (codec.kind === "scalar") {
    if (codec.type === "boolean") {
      if (typeof value !== "boolean") {
        throw databaseParameterError(path, "Database boolean parameter must be boolean", "must be boolean");
      }
      return nestedJson ? value : dialect === "sqlite" ? (value ? 1 : 0) : value;
    }
    if (codec.type === "integer" || codec.type === "decimal") {
      if (typeof value !== "number" || !Number.isFinite(value) || codec.type === "integer" && !Number.isInteger(value)) {
        throw databaseParameterError(path, `Database ${codec.type} parameter is invalid`, `is not a valid ${codec.type}`);
      }
      return value;
    }
    if (typeof value !== "string") {
      throw databaseParameterError(
        path,
        `Database ${codec.type} parameter must be a string`,
        codec.type === "string" ? "must be a string" : `must be a ${codec.type} string`,
      );
    }
    if (codec.type === "date") {
      if (!isValidCalendarDate(value)) {
        throw databaseParameterError(path, "Database date parameter must be an ISO 8601 calendar date", "must be an ISO 8601 calendar date");
      }
    }
    if (codec.type === "timestamp" && !isValidTimestamp(value)) {
      throw databaseParameterError(path, "Database timestamp parameter must be an RFC 3339 date-time", "must be an RFC 3339 date-time");
    }
    return value;
  }
  if (codec.kind === "list") {
    if (!Array.isArray(value)) {
      throw databaseParameterError(path, "Database parameter must be a list", "must be a list");
    }
    const canonical = value.map((item, index) =>
      encodeDatabaseValueAt(item, codec.item, dialect, databaseParameterPath(path, index), true));
    return nestedJson ? canonical : stringifyDatabaseParameter(canonical, path);
  }
  if (codec.kind === "object") {
    if (!isPlainRecord(value)) {
      throw databaseParameterError(path, "Database parameter must be a plain object", "must be a plain object");
    }
    const canonical: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    codec.fields.forEach((field) => {
      const fieldPath = databaseParameterPath(path, field.name);
      if (!hasOwn(value, field.name)) {
        if (codecAcceptsNull(field.codec)) {
          canonical[field.name] = null;
          return;
        }
        throw databaseParameterError(fieldPath, `Database parameter is missing required field ${field.name}`, "is missing");
      }
      canonical[field.name] = encodeDatabaseValueAt(value[field.name], field.codec, dialect, fieldPath, true);
    });
    return nestedJson ? canonical : stringifyDatabaseParameter(canonical, path);
  }
}

export function encodeDatabaseValue(value: unknown, codec: DatabaseValueCodec, dialect: "postgres" | "sqlite"): unknown {
  return encodeDatabaseValueAt(value, codec, dialect, "$");
}

type DatabaseDecodeContext = "database" | "json" | "row";

function decodeDatabaseValueAt(
  value: unknown,
  codec: DatabaseValueCodec,
  dialect: "postgres" | "sqlite",
  path: string,
  context: DatabaseDecodeContext,
): unknown {
  if (codec.kind === "union") {
    let candidate = value;
    if (context !== "json" && dialect === "sqlite" && typeof value === "string") {
      try {
        candidate = JSON.parse(value);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        throw databaseResultError(path, `Database result contains malformed union JSON: ${detail}`, `contains malformed union JSON: ${detail}`);
      }
    }
    const failures: string[] = [];
    for (const member of codec.members) {
      try {
        return decodeDatabaseValueAt(candidate, member, dialect, path, "json");
      } catch (error) {
        failures.push(error instanceof Error ? error.message : String(error));
      }
    }
    const summary = failures.map((failure, index) => `member ${index + 1}: ${failure}`).join("; ");
    throw databaseResultError(
      path,
      `Database result does not match its union codec (${summary})`,
      `does not match its union codec (${summary})`,
    );
  }
  if (value === null || value === undefined) {
    if (codec.kind === "nullable" || codec.kind === "literal" && codec.value === null) return null;
    throw databaseResultError(path, "Database result is unexpectedly null", "is unexpectedly null");
  }
  if (codec.kind === "nullable") return decodeDatabaseValueAt(value, codec.value, dialect, path, context);
  if (codec.kind === "literal") {
    if (value !== codec.value) {
      throw databaseResultError(path, `Database result must equal ${JSON.stringify(codec.value)}`, `must equal ${JSON.stringify(codec.value)}`);
    }
    return value;
  }
  if (codec.kind === "scalar") {
    if (codec.type === "boolean") {
      if (typeof value === "boolean") return value;
      if (dialect === "sqlite" && (value === 0 || value === 1)) return value === 1;
      throw databaseResultError(path, "Database result is not boolean", "is not boolean");
    }
    if (codec.type === "integer" || codec.type === "decimal") {
      const number = typeof value === "number"
        ? value
        : context !== "json" && typeof value === "string" && value.trim() !== ""
          ? Number(value)
          : Number.NaN;
      if (!Number.isFinite(number) || codec.type === "integer" && !Number.isInteger(number)) {
        throw databaseResultError(path, `Database result is not ${codec.type}`, `is not ${codec.type}`);
      }
      return number;
    }
    if (codec.type === "string") {
      if (typeof value !== "string") throw databaseResultError(path, "Database result is not string", "is not string");
      return value;
    }
    if (typeof value !== "string" && !(value instanceof Date)) {
      throw databaseResultError(path, `Database result is not ${codec.type}`, `is not ${codec.type}`);
    }
    if (codec.type === "date") {
      const candidate = value instanceof Date
        ? `${value.getUTCFullYear().toString().padStart(4, "0")}-${(value.getUTCMonth() + 1).toString().padStart(2, "0")}-${value.getUTCDate().toString().padStart(2, "0")}`
        : value;
      if (!isValidCalendarDate(candidate)) {
        throw databaseResultError(path, "Database result is not an ISO 8601 calendar date", "is not an ISO 8601 calendar date");
      }
      return candidate;
    }
    if (codec.type === "timestamp") {
      const candidate = value instanceof Date
        ? value.toISOString()
        : dialect === "sqlite" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value)
          // Existing SQLite databases may contain values created by the old
          // CURRENT_TIMESTAMP default. Normalize them at the adapter boundary.
          ? `${value.replace(" ", "T")}Z`
          : value;
      if (!isValidTimestamp(candidate)) {
        throw databaseResultError(path, "Database result is not an RFC 3339 date-time", "is not an RFC 3339 date-time");
      }
      return candidate;
    }
  }
  let parsed = value;
  let childContext: DatabaseDecodeContext = context === "row" ? "database" : "json";
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw databaseResultError(path, `Database result contains malformed JSON: ${detail}`, `contains malformed JSON: ${detail}`);
    }
    childContext = "json";
  }
  if (codec.kind === "list") {
    if (!Array.isArray(parsed)) throw databaseResultError(path, "Database result is not a list", "is not a list");
    return parsed.map((item, index) => decodeDatabaseValueAt(item, codec.item, dialect, databaseParameterPath(path, index), "json"));
  }
  if (codec.kind === "object") {
    if (!isPlainRecord(parsed)) throw databaseResultError(path, "Database result is not a plain object", "is not a plain object");
    return Object.fromEntries(codec.fields.map((field) => {
      const snake = snakeName(field.name);
      const raw = hasOwn(parsed, field.name)
        ? parsed[field.name]
        : hasOwn(parsed, snake)
          ? parsed[snake]
          : undefined;
      return [field.name, decodeDatabaseValueAt(raw, field.codec, dialect, databaseParameterPath(path, field.name), childContext)];
    }));
  }
}

export function decodeDatabaseValue(value: unknown, codec: DatabaseValueCodec, dialect: "postgres" | "sqlite"): unknown {
  return decodeDatabaseValueAt(value, codec, dialect, "$", "database");
}

export function decodeDatabaseRowValue(value: unknown, codec: DatabaseValueCodec, dialect: "postgres" | "sqlite"): unknown {
  return decodeDatabaseValueAt(value, codec, dialect, "$", "row");
}

export function materializeDatabaseQueryResult(
  plan: DatabaseQueryPlan,
  rows: readonly Record<string, unknown>[],
  parameters: Readonly<Record<string, unknown>>,
  dialect: "postgres" | "sqlite",
): unknown {
  const decoded = rows.map((row) => decodeDatabaseRowValue(row, plan.resultCodec, dialect));
  if (plan.cardinality === "one") {
    if (decoded.length !== 1) throw new Error(`Query ${plan.name} expected exactly one row, received ${decoded.length}`);
    return decoded[0];
  }
  if (plan.cardinality === "optionalOne") {
    if (decoded.length > 1) throw new Error(`Query ${plan.name} expected at most one row, received ${decoded.length}`);
    return decoded[0] ?? null;
  }
  if (plan.cardinality === "many") return decoded;
  const pageValue = (
    kind: "limit" | "offset",
    parameterName: string | undefined,
    literal: number | undefined,
    fallback: number,
  ): number => {
    const configured = parameterName
      ? (() => {
          if (!hasOwn(parameters, parameterName)) {
            throw new Error(`Query ${plan.name} requires page ${kind} parameter ${parameterName}`);
          }
          return parameters[parameterName];
        })()
      : literal;
    if (configured === undefined) return fallback;
    const valid = typeof configured === "number" && Number.isFinite(configured) && Number.isInteger(configured) &&
      (kind === "limit" ? configured > 0 : configured >= 0);
    if (!valid) {
      throw new Error(`Query ${plan.name} page ${kind} must be a ${kind === "limit" ? "positive" : "nonnegative"} integer`);
    }
    return configured;
  };
  const limit = pageValue("limit", plan.page?.limitParameter, plan.page?.literalLimit, decoded.length);
  const offset = pageValue("offset", plan.page?.offsetParameter, plan.page?.literalOffset, 0);
  const hasMore = decoded.length > limit;
  return { items: decoded.slice(0, limit), pageInfo: { limit, offset, hasMore } };
}

export interface DatabaseMutationRunner {
  all(sql: string, values: readonly unknown[]): Promise<Record<string, unknown>[]>;
  executeQuery(queryId: string, parameters: Record<string, unknown>): Promise<unknown>;
  resolveQuery?(queryId: string): DatabaseQueryPlan | undefined;
  generateId(): string;
  enqueueOutbox?(event: string, payload: unknown, options?: { maxAttempts?: number }): Promise<string>;
}

function runtimePath(value: unknown, path: readonly string[]): unknown {
  let current = value;
  for (const member of path) {
    if (!current || typeof current !== "object") throw new Error(`Cannot read mutation runtime path ${path.join(".")}`);
    if (Array.isArray(current) && member === "count") {
      current = current.length;
      continue;
    }
    current = (current as Record<string, unknown>)[member];
  }
  return current;
}

function databaseCodecAtPath(codec: DatabaseValueCodec, path: readonly string[], location: string): DatabaseValueCodec {
  if (path.length === 0) return codec;
  if (codec.kind === "nullable") return databaseCodecAtPath(codec.value, path, location);
  if (codec.kind === "union") {
    const members = codec.members.flatMap((member) => {
      try {
        return [databaseCodecAtPath(member, path, location)];
      } catch {
        return [];
      }
    });
    if (members.length === 0) throw new Error(`Cannot derive database codec for mutation runtime path ${location}`);
    const unique = members.filter((member, index) => !members.slice(0, index).some((candidate) => databaseCodecsEqual(candidate, member)));
    if (unique.length === 1) return unique[0]!;
    return { kind: "union", members: unique };
  }
  const [member, ...remaining] = path;
  if (codec.kind === "object") {
    const field = codec.fields.find((candidate) => candidate.name === member);
    if (!field) throw new Error(`Cannot derive database codec for mutation runtime path ${location}`);
    return databaseCodecAtPath(field.codec, remaining, location);
  }
  if (codec.kind === "list" && member === "count" && remaining.length === 0) {
    return { kind: "scalar", type: "integer" };
  }
  if (codec.kind === "list" && /^\d+$/.test(member!)) {
    return databaseCodecAtPath(codec.item, remaining, location);
  }
  throw new Error(`Cannot derive database codec for mutation runtime path ${location}`);
}

function assertDatabaseMutationResultContract(plan: DatabaseMutationPlan): void {
  const returns: Array<Extract<DatabaseMutationStep, { kind: "return" }>> = [];
  const returnsOnEveryPath = (steps: readonly DatabaseMutationStep[]): boolean => {
    let guaranteed = false;
    for (const [index, step] of steps.entries()) {
      if (guaranteed) {
        throw new Error(`Mutation ${plan.name} has an unreachable step after a terminal return`);
      }
      if (step.kind === "return") {
        returns.push(step);
        guaranteed = true;
      } else if (step.kind === "if") {
        const thenReturns = returnsOnEveryPath(step.then);
        const otherwiseReturns = returnsOnEveryPath(step.otherwise);
        guaranteed = thenReturns && otherwiseReturns;
      }
      if (guaranteed && index !== steps.length - 1) {
        throw new Error(`Mutation ${plan.name} return step must be terminal on every path`);
      }
    }
    return guaranteed;
  };
  const complete = returnsOnEveryPath(plan.steps);
  if (!plan.resultCodec) {
    if (returns.length > 0) throw new Error(`Mutation ${plan.name} has a return step but no declared result codec`);
    return;
  }
  if (!complete) throw new Error(`Mutation ${plan.name} requires a return step on every execution path`);
  for (const step of returns) {
    if (!databaseCodecsEqual(step.resultCodec, plan.resultCodec)) {
      throw new Error(`Mutation ${plan.name} return codec does not match its declared result codec`);
    }
  }
}

function assertPhysicalParameterBindings(
  parameters: readonly { index: number; source: "input" | "local" | "principal"; name: string; path: string[] }[],
  location: string,
): void {
  const indexes = new Set<number>();
  parameters.forEach((parameter, position) => {
    if (indexes.has(parameter.index)) throw new Error(`${location} has duplicate physical SQL parameter index ${parameter.index}`);
    indexes.add(parameter.index);
    const expected = position + 1;
    if (parameter.index !== expected) {
      throw new Error(`${location} physical SQL parameter at position ${expected} must use binding index ${expected}; received ${parameter.index}`);
    }
  });
}

function assertDatabaseMutationStepBindings(plan: DatabaseMutationPlan, runner: DatabaseMutationRunner): void {
  const visit = (steps: readonly DatabaseMutationStep[]): void => {
  for (const step of steps) {
    if (step.kind === "if") {
      assertPhysicalParameterBindings(step.parameters, `Mutation ${plan.name} if step ${step.location}`);
      visit(step.then);
      visit(step.otherwise);
      continue;
    }
    if (step.kind === "query") {
      const parameters = new Set<string>();
      for (const argument of step.arguments) {
        if (parameters.has(argument.parameter)) throw new Error(`Mutation ${plan.name} query step ${step.location} has duplicate argument parameter ${argument.parameter}`);
        parameters.add(argument.parameter);
      }
      const resolved = runner.resolveQuery?.(step.queryId);
      if (!resolved) throw new Error(`Mutation ${plan.name} query step ${step.location} cannot resolve target query ${step.queryId}`);
      const parsed = databaseQueryPlanSchema.safeParse(resolved);
      if (!parsed.success) throw new Error(`Mutation ${plan.name} query step ${step.location} resolved an invalid query plan`);
      const query = parsed.data;
      if (query.name !== step.queryId && query.sourceQueryId !== step.queryId) {
        throw new Error(`Mutation ${plan.name} query step ${step.location} resolver returned mismatched query ${query.sourceQueryId}`);
      }
      const issues = mutationQueryContractIssues(step, query);
      if (issues[0]) throw new Error(`Mutation ${plan.name} query step ${step.location} ${issues[0]}`);
      continue;
    }
    if (step.kind === "outbox") {
      const names = new Set<string>();
      for (const field of step.fields) {
        if (names.has(field.name)) throw new Error(`Mutation ${plan.name} outbox step ${step.location} has duplicate field name ${field.name}`);
        names.add(field.name);
        assertPhysicalParameterBindings(field.parameters, `Mutation ${plan.name} outbox field ${field.name}`);
      }
      continue;
    }
    assertPhysicalParameterBindings(step.parameters, `Mutation ${plan.name} ${step.kind} step ${step.location}`);
  }
  };
  visit(plan.steps);
}

/** What a mutation knows beyond its input: who is calling. */
export interface DatabaseMutationContext {
  principal?: Readonly<Record<string, unknown>> | undefined;
}

export async function executeDatabaseMutationPlan(
  plan: DatabaseMutationPlan,
  input: Readonly<Record<string, unknown>>,
  dialect: "postgres" | "sqlite",
  runner: DatabaseMutationRunner,
  context: DatabaseMutationContext = {},
): Promise<unknown> {
  assertDatabaseMutationResultContract(plan);
  assertDatabaseMutationStepBindings(plan, runner);
  if (!isPlainRecord(input)) throw new Error(`Mutation ${plan.name} input must be a plain object`);
  const inputNames = new Set<string>();
  const inputIndexes = new Set<number>();
  for (const parameter of plan.inputs) {
    if (inputNames.has(parameter.name)) throw new Error(`Mutation ${plan.name} has duplicate input name ${parameter.name}`);
    if (inputIndexes.has(parameter.index)) throw new Error(`Mutation ${plan.name} has duplicate input index ${parameter.index}`);
    inputNames.add(parameter.name);
    inputIndexes.add(parameter.index);
  }
  const unknownInputs = Object.keys(input).filter((name) => !inputNames.has(name));
  if (unknownInputs.length > 0) throw new Error(`Mutation ${plan.name} received unknown input ${unknownInputs[0]}`);
  const normalizedInputs = new Map<string, { value: unknown; codec: DatabaseValueCodec }>();
  for (const parameter of plan.inputs) {
    const supplied = hasOwn(input, parameter.name) ? input[parameter.name] : parameter.defaultValue;
    if (supplied === undefined) throw new Error(`Missing mutation input value ${parameter.name}`);
    const normalized = encodeDatabaseValueAt(supplied, parameter.codec, dialect, `$input.${parameter.name}`, true);
    normalizedInputs.set(parameter.name, { value: normalized, codec: parameter.codec });
  }
  const locals = new Map<string, { value: unknown; codec: DatabaseValueCodec }>();
  const runtimeValue = (parameter: { source: "input" | "local" | "principal"; name: string; path: string[] }): { value: unknown; codec: DatabaseValueCodec } => {
    if (parameter.source === "principal") {
      if (!context.principal) throw new Error(`Mutation ${plan.name} needs a signed-in caller`);
      if (!plan.principalCodec) throw new Error(`Mutation ${plan.name} reads the caller but has no principal codec`);
      return {
        value: runtimePath(context.principal, parameter.path),
        codec: databaseCodecAtPath(plan.principalCodec, parameter.path, `principal.${parameter.path.join(".")}`),
      };
    }
    const root = parameter.source === "input" ? normalizedInputs.get(parameter.name) : locals.get(parameter.name);
    if (!root) throw new Error(`Missing mutation ${parameter.source} value ${parameter.name}`);
    return {
      value: runtimePath(root.value, parameter.path),
      codec: databaseCodecAtPath(root.codec, parameter.path, `${parameter.name}${parameter.path.length ? `.${parameter.path.join(".")}` : ""}`),
    };
  };
  const valuesFor = (parameters: Array<{ source: "input" | "local" | "principal"; name: string; path: string[] }>) => parameters.map((parameter) => {
    if (parameter.source === "local" && parameter.name === "$generatedId") return runner.generateId();
    const resolved = runtimeValue(parameter);
    return encodeDatabaseValue(resolved.value, resolved.codec, dialect);
  });
  const executeSteps = async (steps: readonly DatabaseMutationStep[]): Promise<{ returned: true; value: unknown } | undefined> => {
  for (const step of steps) {
    if (step.kind === "if") {
      const rows = await runner.all(step.sql, valuesFor(step.parameters));
      const condition = rows[0]?.ok;
      const branch = condition === true || condition === 1 || condition === 1n
        ? step.then
        : step.otherwise;
      const result = await executeSteps(branch);
      if (result) return result;
      continue;
    }
    if (step.kind === "outbox") {
      if (!runner.enqueueOutbox) throw new Error(`Mutation ${plan.name} emits ${step.event}, but this database adapter has no transactional outbox`);
      const payload: Record<string, unknown> = {};
      for (const field of step.fields) {
        const rows = await runner.all(field.sql, valuesFor(field.parameters));
        if (!rows[0]) throw new Error(`Mutation ${plan.name} outbox field ${field.name} produced no row`);
        payload[field.name] = decodeDatabaseValue(rows[0].value, field.resultCodec, dialect);
      }
      await runner.enqueueOutbox(step.event, payload, { maxAttempts: step.maxAttempts });
      continue;
    }
    if (step.kind === "query") {
      const parameters = Object.fromEntries(step.arguments.map((argument) => {
        const resolved = runtimeValue(argument);
        return [argument.parameter, resolved.value];
      }));
      const result = await runner.executeQuery(step.queryId, parameters);
      if (step.assign) {
        if (!step.resultCodec) throw new Error(`Mutation ${plan.name} query assignment ${step.assign} has no result codec`);
        locals.set(step.assign, { value: result, codec: step.resultCodec });
      }
      continue;
    }
    const rows = await runner.all(step.sql, valuesFor(step.parameters));
    if (step.kind === "assert") {
      const ok = rows[0]?.ok;
      if (!(ok === true || ok === 1 || ok === 1n)) throw new Error(step.message);
      continue;
    }
    if (step.kind === "return") {
      if (!rows[0]) throw new Error(`Mutation ${plan.name} return produced no row`);
      return { returned: true, value: decodeDatabaseValue(rows[0].value, step.resultCodec, dialect) };
    }
    if (step.assign) {
      if (!rows[0]) throw new Error(`Mutation ${plan.name} assignment ${step.assign} produced no row`);
      if (!step.resultCodec || !step.resultShape) {
        throw new Error(`Mutation ${plan.name} assignment ${step.assign} has no explicit result representation`);
      }
      const raw = step.resultShape === "row" ? rows[0] : rows[0].value;
      const decoded = step.resultShape === "row"
        ? decodeDatabaseRowValue(raw, step.resultCodec, dialect)
        : decodeDatabaseValue(raw, step.resultCodec, dialect);
      locals.set(step.assign, { value: decoded, codec: step.resultCodec });
    }
  }
  return undefined;
  };
  return (await executeSteps(plan.steps))?.value;
}

export interface DatabaseAuthorizationInput {
  principal: {
    id: string;
    roles: string[];
    memberships?: Array<{ role: string; resourceId: string }>;
    [key: string]: unknown;
  };
  permission: string;
  predicate: unknown;
}

export function applyDatabaseAuthorization(
  plan: DatabaseQueryPlan,
  authorization: DatabaseAuthorizationInput | undefined,
  dialect: ProviderSqlDialect,
  parameterOffset: number,
): { sql: string; values: unknown[] } {
  if (!plan.authorization) return { sql: plan.sql, values: [] };
  const relationshipIds = new Set<string>();
  for (const relationship of plan.authorization.relationships) {
    if (relationshipIds.has(relationship.id)) throw new Error(`Query ${plan.name} has duplicate authorization relationship id ${relationship.id}`);
    relationshipIds.add(relationship.id);
  }
  if (!authorization) throw new Error(`Query ${plan.name} requires database authorization`);
  if (authorization.permission !== plan.authorization.permissionId && authorization.permission !== plan.authorization.permissionName) {
    throw new Error(`Query ${plan.name} authorization permission does not match its plan`);
  }
  let predicateMatches = false;
  try {
    if (isPlainRecord(authorization.predicate)) {
      const id = Object.getOwnPropertyDescriptor(authorization.predicate, "id");
      predicateMatches = Boolean(id && "value" in id && typeof id.value === "string" && id.value === plan.authorization.id);
    }
  } catch {
    predicateMatches = false;
  }
  if (!predicateMatches) throw new Error(`Query ${plan.name} authorization predicate does not match its plan`);
  const values: unknown[] = [];
  const bind = (value: unknown) => {
    values.push(value);
    return dialect.parameter(parameterOffset + values.length);
  };
  const read = (root: unknown, path: readonly string[]) => path.reduce<unknown>((current, member) =>
    current && typeof current === "object" ? (current as Record<string, unknown>)[member] : undefined,
  root);
  const sqlName = (value: string) => value.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const expression = (value: Extract<AuthorizationPredicate, { kind: "expression" }>["expression"], resourceAlias: string): string => {
    if (value.kind === "literal") return bind(value.value);
    if (value.kind === "path") {
      if (value.root === "resource") {
        if (value.segments.length !== 1) throw new Error("Nested resource authorization paths require an explicit relation plan");
        return `${quote(resourceAlias)}.${quote(sqlName(value.segments[0]!))}`;
      }
      if (value.root === "principal") return bind(read(authorization.principal, value.segments));
      throw new Error(`Authorization context path ${value.root} cannot be lowered to SQL`);
    }
    if (value.kind === "binary") {
      if (value.operator === "append") throw new Error(`Authorization operator ${value.operator} cannot be lowered to SQL`);
      if ((value.operator === "contains" || value.operator === "has") && value.left.kind === "path" && value.left.root === "principal") {
        const collection = read(authorization.principal, value.left.segments);
        const member = value.right.kind === "literal"
          ? value.right.value
          : value.right.kind === "path" && value.right.root === "principal"
            ? read(authorization.principal, value.right.segments)
            : undefined;
        if (member === undefined) throw new Error(`Authorization operator ${value.operator} has a non-contextual member`);
        return bind(Array.isArray(collection) ? collection.includes(member) : typeof collection === "string" ? collection.includes(String(member)) : false);
      }
      if ((value.operator === "==" || value.operator === "!=") && value.right.kind === "literal" && value.right.value === null) {
        return `(${expression(value.left, resourceAlias)} is ${value.operator === "!=" ? "not " : ""}null)`;
      }
      if ((value.operator === "==" || value.operator === "!=") && value.left.kind === "literal" && value.left.value === null) {
        return `(${expression(value.right, resourceAlias)} is ${value.operator === "!=" ? "not " : ""}null)`;
      }
      if (value.operator === "has") throw new Error(`Authorization operator ${value.operator} cannot be lowered to SQL for a resource value`);
      const left = expression(value.left, resourceAlias);
      const right = expression(value.right, resourceAlias);
      if (value.operator === "contains") return `(${left} like ('%' || ${right} || '%'))`;
      const operator = { or: "or", and: "and", "==": "=", "!=": "<>", "<": "<", "<=": "<=", ">": ">", ">=": ">=", "+": "+", "-": "-", "*": "*", "/": "/" }[value.operator];
      return `(${left} ${operator} ${right})`;
    }
    if (value.kind === "unary") return value.operator === "not" ? `(not ${expression(value.operand, resourceAlias)})` : `(-${expression(value.operand, resourceAlias)})`;
    if (value.kind === "conditional") return `(case when ${expression(value.condition, resourceAlias)} then ${expression(value.whenTrue, resourceAlias)} else ${expression(value.whenFalse, resourceAlias)} end)`;
    throw new Error(`Authorization expression ${value.kind} cannot be lowered to SQL`);
  };
  let relatedIndex = 0;
  const predicate = (value: AuthorizationPredicate, resourceAlias: string): string => {
    if (value.kind === "constant") return value.value ? "true" : "false";
    if (value.kind === "expression") return expression(value.expression, resourceAlias);
    if (value.kind === "not") return `(not ${predicate(value.predicate, resourceAlias)})`;
    if (value.kind === "all" || value.kind === "any") {
      if (value.predicates.length === 0) return value.kind === "all" ? "true" : "false";
      return `(${value.predicates.map((member) => predicate(member, resourceAlias)).join(value.kind === "all" ? " and " : " or ")})`;
    }
    if (value.kind === "scopedRole") {
      const resourceIds = authorization.principal.memberships?.filter((membership) => membership.role === value.roleName).map((membership) => membership.resourceId) ?? [];
      if (resourceIds.length === 0) return "false";
      return `${quote(resourceAlias)}.${quote(sqlName(value.fieldName))} in (${resourceIds.map(bind).join(", ")})`;
    }
    if (value.kind === "related") {
      const relationship = plan.authorization!.relationships.find((candidate) => candidate.id === value.relationshipId);
      if (!relationship) throw new Error(`Related authorization predicate ${value.relationshipId} has no planned SQL relationship`);
      if (relationship.cardinality === "many") throw new Error(`Related authorization predicate ${value.relationshipId} has unsupported many cardinality`);
      const alias = `slopmissle_auth_related_${relatedIndex++}`;
      return `exists (select 1 from ${quote(relationship.targetTable)} as ${quote(alias)} where ${quote(alias)}.${quote("id")} = ${quote(resourceAlias)}.${quote(sqlName(relationship.fieldName))} and ${predicate(value.predicate, alias)})`;
    }
    throw new Error(`Authorization predicate ${value.kind} cannot be lowered to SQL`);
  };
  const clause = predicate(plan.authorization.predicate, sqlName(plan.authorization.sourceAlias));
  const source = plan.sql.replace(/;\s*$/, "");
  const positions = ["\ngroup by ", "\norder by ", "\nlimit ", "\noffset "]
    .map((token) => source.toLowerCase().indexOf(token))
    .filter((position) => position >= 0);
  const split = positions.length ? Math.min(...positions) : source.length;
  const head = source.slice(0, split);
  const tail = source.slice(split);
  const sql = `${head}${head.toLowerCase().includes("\nwhere ") ? " and " : "\nwhere "}${clause}${tail};`;
  return { sql, values };
}
