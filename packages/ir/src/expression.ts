import { z } from "zod";
import { irIdSchema } from "./base.js";

export interface ParameterSymbol { kind: "parameter"; name: string; ownerId: string }
export interface LocalSymbol { kind: "local"; name: string; ownerId: string }
export interface QueryAliasSymbol {
  kind: "queryAlias";
  name: string;
  queryId: string;
  entityId: string;
}
export interface StateSymbol { kind: "state"; name: string; stateId: string }
export interface PropSymbol { kind: "prop"; name: string; componentId: string }
export interface SessionSymbol {
  kind: "session";
  name: string;
  sessionStateId?: string | undefined;
}
export interface BuiltinSymbol { kind: "builtin"; name: string }

export type ReferenceTarget =
  | ParameterSymbol
  | LocalSymbol
  | QueryAliasSymbol
  | StateSymbol
  | PropSymbol
  | SessionSymbol
  | BuiltinSymbol;

export interface ReferenceExpression {
  kind: "path";
  root: string;
  segments: string[];
  target: ReferenceTarget;
}

export interface FunctionSymbol {
  kind: "function";
  id: string;
  name: string;
}

export interface ExternFunctionSymbol {
  kind: "externFunction";
  id: string;
  name: string;
}

export interface BuiltinFunctionSymbol {
  kind: "builtinFunction";
  name: string;
}

export type CallableDeclaration =
  | FunctionSymbol
  | ExternFunctionSymbol
  | BuiltinFunctionSymbol;

export function callableName(callable: CallableDeclaration): string {
  return callable.name;
}

export type Expression =
  | { kind: "literal"; value: string | number | boolean | null }
  | ReferenceExpression
  | {
      kind: "binary";
      operator:
        | "or"
        | "and"
        | "=="
        | "!="
        | "<"
        | "<="
        | ">"
        | ">="
        | "contains"
        | "has"
        | "append"
        | "+"
        | "-"
        | "*"
        | "/";
      left: Expression;
      right: Expression;
    }
  | { kind: "unary"; operator: "not" | "-"; operand: Expression }
  | {
      kind: "aggregate";
      function: "count" | "sum" | "average" | "minimum" | "maximum";
      operand: Expression;
    }
  | { kind: "call"; callee: CallableDeclaration; arguments: Expression[] }
  | {
      kind: "conditional";
      condition: Expression;
      whenTrue: Expression;
      whenFalse: Expression;
    }
  | {
      kind: "object";
      fields: Array<{ name: string; value: Expression }>;
    }
  | { kind: "list"; items: Expression[] };

export const expressionSchema: z.ZodType<Expression> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("literal"),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
    }).strict(),
    z.object({
      kind: z.literal("path"),
      root: z.string().min(1),
      segments: z.array(z.string().min(1)),
      target: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("parameter"),
          name: z.string().min(1),
          ownerId: irIdSchema,
        }).strict(),
        z.object({
          kind: z.literal("local"),
          name: z.string().min(1),
          ownerId: irIdSchema,
        }).strict(),
        z.object({
          kind: z.literal("queryAlias"),
          name: z.string().min(1),
          queryId: irIdSchema,
          entityId: irIdSchema,
        }).strict(),
        z.object({
          kind: z.literal("state"),
          name: z.string().min(1),
          stateId: irIdSchema,
        }).strict(),
        z.object({
          kind: z.literal("prop"),
          name: z.string().min(1),
          componentId: irIdSchema,
        }).strict(),
        z.object({
          kind: z.literal("session"),
          name: z.string().min(1),
          sessionStateId: irIdSchema.optional(),
        }).strict(),
        z.object({
          kind: z.literal("builtin"),
          name: z.string().min(1),
        }).strict(),
      ]),
    }).strict().superRefine((value, context) => {
      if (value.root !== value.target.name) {
        context.addIssue({
          code: "custom",
          path: ["target", "name"],
          message: "Reference target name must match the source root",
        });
      }
    }).strict(),
    z.object({
      kind: z.literal("binary"),
      operator: z.enum([
        "or",
        "and",
        "==",
        "!=",
        "<",
        "<=",
        ">",
        ">=",
        "contains",
        "has",
        "append",
        "+",
        "-",
        "*",
        "/",
      ]),
      left: expressionSchema,
      right: expressionSchema,
    }).strict(),
    z.object({
      kind: z.literal("unary"),
      operator: z.enum(["not", "-"]),
      operand: expressionSchema,
    }).strict(),
    z.object({
      kind: z.literal("aggregate"),
      function: z.enum(["count", "sum", "average", "minimum", "maximum"]),
      operand: expressionSchema,
    }).strict(),
    z.object({
      kind: z.literal("call"),
      callee: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("function"),
          id: irIdSchema,
          name: z.string().min(1),
        }).strict(),
        z.object({
          kind: z.literal("externFunction"),
          id: irIdSchema,
          name: z.string().min(1),
        }).strict(),
        z.object({
          kind: z.literal("builtinFunction"),
          name: z.string().min(1),
        }).strict(),
      ]),
      arguments: z.array(expressionSchema),
    }).strict(),
    z.object({
      kind: z.literal("conditional"),
      condition: expressionSchema,
      whenTrue: expressionSchema,
      whenFalse: expressionSchema,
    }).strict(),
    z.object({
      kind: z.literal("object"),
      fields: z.array(
        z.object({ name: z.string().min(1), value: expressionSchema }).strict(),
      ),
    }).strict(),
    z.object({ kind: z.literal("list"), items: z.array(expressionSchema) }).strict(),
  ]),
);

/** @deprecated Use Expression. */
export type QueryExpression = Expression;
/** @deprecated Use expressionSchema. */
export const queryExpressionSchema = expressionSchema;
