import { z } from "zod";
import { irIdSchema, mcpExposureSchema, namedNodeShape } from "../base.js";
import { expressionSchema, type Expression } from "../expression.js";
import { typeExpressionSchema } from "./domain.js";

export const dataStubKinds = [] as const;

export const dataStubNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.enum(dataStubKinds),
});

export const queryNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("query"),
  mcp: mcpExposureSchema.optional(),
  /** Anyone may run it, signed in or not. */
  public: z.literal(true).optional(),
  parameters: z
    .array(
      z.object({
        name: z.string().min(1),
        valueType: typeExpressionSchema,
        defaultValue: z
          .union([z.string(), z.number(), z.boolean(), z.null()])
          .optional(),
      }),
    )
    .default([]),
  sourceAlias: z.string().min(1).default("source"),
  traversals: z
    .array(
      z.object({
        path: z.object({
          kind: z.literal("path"),
          root: z.string().min(1),
          segments: z.array(z.string().min(1)).min(1),
        }),
        alias: z.string().min(1),
        optional: z.boolean(),
      }),
    )
    .default([]),
  predicate: expressionSchema.optional(),
  orderBy: z
    .array(
      z.object({
        expression: expressionSchema,
        direction: z.enum(["ascending", "descending"]),
      }),
    )
    .default([]),
  pagination: z
    .object({
      limit: expressionSchema.optional(),
      offset: expressionSchema.optional(),
    })
    .default({}),
  groupBy: z.array(expressionSchema).default([]),
  selections: z
    .array(
      z.object({
        name: z.string().min(1),
        expression: expressionSchema,
      }),
    )
    .default([]),
  cardinality: z.enum(["one", "optionalOne", "many", "page"]),
  resultType: typeExpressionSchema.optional(),
});

export const searchIndexNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("searchIndex"),
  documentId: z.string().min(1),
  fields: z.array(z.object({
    name: z.string().min(1),
    type: z.enum(["text", "keyword", "integer", "decimal", "boolean", "date"]),
    capabilities: z.array(z.enum([
      "searchable",
      "filterable",
      "sortable",
      "stored",
    ])).min(1),
  })).min(1),
  consistency: z.literal("eventual"),
});

export const vectorIndexNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("vectorIndex"),
  documentId: z.string().min(1),
  inputFields: z.array(z.string().min(1)).min(1),
  dimensions: z.number().int().positive(),
  metric: z.enum(["cosine", "dot", "euclidean"]),
  metadataFields: z.array(z.string().min(1)),
  consistency: z.literal("eventual"),
});

export const mutationInputSchema = z.object({
  name: z.string().min(1),
  valueType: typeExpressionSchema,
  required: z.boolean(),
});

export type QueryMutationOperation = {
  kind: "query";
  queryId: string;
  arguments: Expression[];
};

export type CreateMutationOperation = {
  kind: "create";
  entityId: string;
  fields: Array<{ name: string; value: Expression }>;
};

export type InvokeMutationOperation = {
  kind: "invoke";
  integrationId: string;
  operation: string;
  arguments: Array<{ name: string; value: Expression }>;
};

export type MutationStatement =
  | {
      kind: "let";
      name: string;
      value:
        | QueryMutationOperation
        | CreateMutationOperation
        | InvokeMutationOperation
        | Expression;
    }
  | QueryMutationOperation
  | CreateMutationOperation
  | {
      kind: "update";
      entityId: string;
      key: Expression;
      fields: Array<{ name: string; value: Expression }>;
    }
  | { kind: "delete"; entityId: string; key: Expression }
  | { kind: "assert"; condition: Expression; message: string }
  | {
      kind: "if";
      condition: Expression;
      then: MutationStatement[];
      otherwise: MutationStatement[];
    }
  | InvokeMutationOperation
  | {
      kind: "emit";
      eventId: string;
      fields: Array<{ name: string; value: Expression }>;
    }
  | { kind: "return"; value: Expression };

const expressionFieldSchema = z.object({
  name: z.string().min(1),
  value: expressionSchema,
});

const queryMutationOperationSchema = z.object({
  kind: z.literal("query"),
  queryId: irIdSchema,
  arguments: z.array(expressionSchema),
});

const createMutationOperationSchema = z.object({
  kind: z.literal("create"),
  entityId: irIdSchema,
  fields: z.array(expressionFieldSchema),
});

const invokeMutationOperationSchema = z.object({
  kind: z.literal("invoke"),
  integrationId: irIdSchema,
  operation: z.string().min(1),
  arguments: z.array(expressionFieldSchema),
});

const mutationValueSchema = z.union([
  queryMutationOperationSchema,
  createMutationOperationSchema,
  invokeMutationOperationSchema,
  expressionSchema,
]);

export const mutationStatementSchema: z.ZodType<MutationStatement> = z.lazy(() => z.union([
  z.object({
    kind: z.literal("let"),
    name: z.string().min(1),
    value: mutationValueSchema,
  }),
  queryMutationOperationSchema,
  createMutationOperationSchema,
  z.object({
    kind: z.literal("update"),
    entityId: irIdSchema,
    key: expressionSchema,
    fields: z.array(expressionFieldSchema).min(1),
  }),
  z.object({
    kind: z.literal("delete"),
    entityId: irIdSchema,
    key: expressionSchema,
  }),
  z.object({
    kind: z.literal("assert"),
    condition: expressionSchema,
    message: z.string().min(1),
  }),
  z.object({
    kind: z.literal("if"),
    condition: expressionSchema,
    then: z.array(mutationStatementSchema).min(1),
    otherwise: z.array(mutationStatementSchema).default([]),
  }),
  invokeMutationOperationSchema,
  z.object({
    kind: z.literal("emit"),
    eventId: irIdSchema,
    fields: z.array(expressionFieldSchema),
  }),
  z.object({ kind: z.literal("return"), value: expressionSchema }),
]));

export const mutationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("mutation"),
  /** Anyone may run it, signed in or not. */
  public: z.literal(true).optional(),
  operation: z.enum(["update", "statements"]),
  keyInput: z.string().min(1).optional(),
  inputs: z.array(mutationInputSchema).default([]),
  transactional: z.boolean().default(false),
  resultType: typeExpressionSchema.optional(),
  statements: z.array(mutationStatementSchema).default([]),
});

export const transactionNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("transaction"),
});

export const subscriptionNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("subscription"),
});
