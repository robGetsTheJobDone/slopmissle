import { z } from "zod";
import { irIdSchema, namedNodeShape } from "../base.js";
import { expressionSchema } from "../expression.js";

export const domainStubKinds = [] as const;

export const domainStubNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.enum(domainStubKinds),
});

export const relationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("relation"),
  relationType: z.enum(["oneToOne", "oneToMany", "manyToOne", "manyToMany"]),
  property: z.string().min(1),
  inverse: z.string().min(1),
  joinEntityId: irIdSchema.optional(),
  required: z.boolean(),
});

export const invariantNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("invariant"),
  entityId: irIdSchema,
  condition: expressionSchema,
  message: z.string().min(1),
});

export type TypeExpression =
  /**
   * `text` is words written for a person to read: it is translated, and so may
   * only be shown. Everything else is data and is never translated.
   */
  | { kind: "primitive"; name: "string" | "integer" | "decimal" | "boolean" | "date" | "timestamp" | "text" }
  | { kind: "literal"; value: string | number | boolean | null }
  | { kind: "named"; typeId: string }
  | { kind: "optional"; value: TypeExpression }
  | { kind: "list"; item: TypeExpression }
  | { kind: "reference"; entityId: string }
  | {
      kind: "object";
      fields: Array<{ name: string; valueType: TypeExpression }>;
    }
  | { kind: "union"; members: TypeExpression[] };

export const typeExpressionSchema: z.ZodType<TypeExpression> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("primitive"),
      name: z.enum(["string", "integer", "decimal", "boolean", "date", "timestamp", "text"]),
    }),
    z.object({
      kind: z.literal("literal"),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
    }),
    z.object({ kind: z.literal("named"), typeId: irIdSchema }),
    z.object({ kind: z.literal("optional"), value: typeExpressionSchema }),
    z.object({ kind: z.literal("list"), item: typeExpressionSchema }),
    z.object({ kind: z.literal("reference"), entityId: irIdSchema }),
    z.object({
      kind: z.literal("object"),
      fields: z.array(
        z.object({ name: z.string().min(1), valueType: typeExpressionSchema }),
      ),
    }),
    z.object({
      kind: z.literal("union"),
      members: z.array(typeExpressionSchema).min(2),
    }),
  ]),
);

export const typeNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("type"),
  value: typeExpressionSchema,
});

export const functionNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("function"),
  parameters: z.array(z.object({
    name: z.string().min(1),
    valueType: typeExpressionSchema,
  })),
  resultType: typeExpressionSchema,
  body: expressionSchema,
  purity: z.literal("pure"),
  determinism: z.literal("deterministic"),
});

export type FunctionDeclaration = z.infer<typeof functionNodeSchema>;
