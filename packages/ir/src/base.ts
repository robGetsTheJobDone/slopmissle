import { z } from "zod";

export const irIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/);

/**
 * A query or action offered to AI clients as an MCP tool. Present only when
 * the declaration opted in; everything else stays unreachable over MCP.
 */
export const mcpToolNamePattern = /^[a-zA-Z0-9_-]{1,64}$/;

export const mcpExposureSchema = z.object({
  tool: z.string().regex(mcpToolNamePattern),
  title: z.string().min(1).optional(),
  description: z.string().min(1),
  readOnly: z.boolean(),
  destructive: z.boolean(),
  idempotent: z.boolean(),
  /** Capabilities an MCP caller needs on top of the declaration's own rules. */
  capabilityIds: z.array(irIdSchema),
}).strict();

export type McpExposure = z.infer<typeof mcpExposureSchema>;

export const namedNodeShape = {
  id: irIdSchema,
  name: z.string().min(1),
  description: z.string().min(1).optional(),
};
