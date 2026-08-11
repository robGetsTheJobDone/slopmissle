import { z } from "zod";

export const irIdSchema = z
  .string()
  .min(1)
  .regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)*$/);

export const namedNodeShape = {
  id: irIdSchema,
  name: z.string().min(1),
  description: z.string().min(1).optional(),
};
