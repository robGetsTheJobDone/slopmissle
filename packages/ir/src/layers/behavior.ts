import { z } from "zod";
import { namedNodeShape } from "../base.js";
import { irIdSchema, mcpExposureSchema } from "../base.js";
import { typeExpressionSchema } from "./domain.js";

export const behaviorStubKinds = [] as const;

export const behaviorStubNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.enum(behaviorStubKinds),
});

export const actionNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("action"),
  mcp: mcpExposureSchema.optional(),
  /**
   * Shown before the server answers: the item of `serverStateId` whose
   * `itemField` equals the action input `inputName` leaves the list at once.
   */
  optimistic: z.object({
    kind: z.literal("hide"),
    serverStateId: irIdSchema,
    itemField: z.string().min(1),
    inputName: z.string().min(1),
  }).strict().optional(),
});

export const eventFieldSchema = z.object({
  name: z.string().min(1),
  valueType: typeExpressionSchema,
  required: z.boolean(),
});

export const eventNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("event"),
  fields: z.array(eventFieldSchema),
});

export const effectNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("effect"),
  handlerId: irIdSchema.optional(),
  handler: z.string().min(1).optional(),
});

export const workflowNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("workflow"),
  failurePolicy: z.enum(["halt", "continue"]),
});
