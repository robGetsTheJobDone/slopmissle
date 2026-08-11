import { z } from "zod";
import { namedNodeShape } from "../base.js";
import { typeExpressionSchema } from "./domain.js";
import { expressionSchema } from "../expression.js";

export const stateStubKinds = [] as const;

export const stateStubNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.enum(stateStubKinds),
});

export const serverStateNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("serverState"),
});

export const localStateFieldSchema = z.object({
  name: z.string().min(1),
  valueType: typeExpressionSchema,
});

export const localStateNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("localState"),
  fields: z.array(localStateFieldSchema).min(1),
});

export const derivedStateNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("derivedState"),
  expression: expressionSchema,
  valueType: typeExpressionSchema,
});

export const sessionStateNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("sessionState"),
  mode: z.literal("authenticated"),
});
