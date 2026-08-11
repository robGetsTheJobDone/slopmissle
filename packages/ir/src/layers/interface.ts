import { z } from "zod";
import { irIdSchema, namedNodeShape } from "../base.js";
import { expressionSchema, type Expression } from "../expression.js";
import { typeExpressionSchema } from "./domain.js";

export const interfaceStubKinds = [] as const;

export const designTokenCategorySchema = z.enum([
  "color",
  "spacing",
  "radius",
  "typography",
  "duration",
  "number",
]);
export type DesignTokenCategory = z.infer<typeof designTokenCategorySchema>;

export const designTokenNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("designToken"),
  role: z.string().regex(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9-]*)+$/),
  category: designTokenCategorySchema,
  values: z.array(z.object({
    mode: z.string().min(1),
    value: z.union([z.string(), z.number()]),
  }).strict()).min(2),
}).strict();

export const designAssetNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("designAsset"),
  assetKind: z.enum(["logo", "icon", "illustration", "font", "texture"]),
  source: z.string().min(1),
  alt: z.string(),
}).strict();

export const designSystemNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("designSystem"),
  template: z.string().min(1),
  assetIds: z.array(irIdSchema),
  tokenIds: z.array(irIdSchema).min(1),
  modes: z.array(z.string().min(1)).min(1),
  defaultMode: z.string().min(1),
}).strict();

export type RenderPath = Extract<Expression, { kind: "path" }>;
export type RenderValue = Expression;

export interface RenderAppearance {
  variant: string;
  tone?: "neutral" | "accent" | "positive" | "warning" | "critical" | undefined;
  emphasis?: "low" | "regular" | "high" | undefined;
  density?: "compact" | "comfortable" | undefined;
}

export type RenderHandler =
  | {
      kind: "dispatch";
      actionId: string;
      arguments?: Array<{ name: string; value: Expression }> | undefined;
    }
  | {
      kind: "navigate";
      route: string;
      arguments: Array<{ name: string; value: Expression }>;
    }
  | {
      kind: "set";
      stateId: string;
      field: string;
      value: Expression;
    };

export type RenderNode = (
  | {
      kind: "stack";
      direction: "vertical" | "horizontal";
      gap?: number | undefined;
      padding?: number | undefined;
      alignment?: string | undefined;
      appearance?: RenderAppearance | undefined;
      children: RenderNode[];
    }
  | {
      kind: "grid";
      columns: number;
      gap?: number | undefined;
      responsiveColumns: Array<{ breakpoint: string; columns: number }>;
      children: RenderNode[];
    }
  | { kind: "split"; ratio?: number | undefined; children: RenderNode[] }
  | { kind: "overlay"; children: RenderNode[] }
  | {
      kind: "scroll";
      axis: "vertical" | "horizontal" | "both";
      children: RenderNode[];
    }
  | { kind: "slot"; name: string; fallback: RenderNode[] }
  | {
      kind: "componentInstance";
      id: string;
      componentId: string;
      bindings: Array<{ prop: string; value: Expression }>;
      slots: Array<{ slot: string; children: RenderNode[] }>;
      children: RenderNode[];
      variants: string[];
    }
  | {
      kind: "conditional";
      condition: Expression;
      children: RenderNode[];
      alternate: RenderNode[];
    }
  | {
      kind: "repeat";
      item: string;
      collection: Expression;
      children: RenderNode[];
      loading: RenderNode[];
      empty: RenderNode[];
      error: RenderNode[];
      retryLabel?: string | undefined;
    }
  | {
      kind: "gesture";
      gesture: "drag" | "swipe";
      assignments: Array<{
        stateId: string;
        field: string;
        source: "offsetX" | "offsetY" | "velocityX" | "velocityY";
      }>;
      threshold?: number | undefined;
      springTokenId?: string | undefined;
      durationTokenId?: string | undefined;
      release?: {
        source: "offsetX" | "offsetY" | "velocityX" | "velocityY";
        operator: "==" | "!=" | "<" | "<=" | ">" | ">=";
        threshold: number;
        actionId: string;
        arguments: Array<{ name: string; value: Expression }>;
      } | undefined;
      children: RenderNode[];
    }
  | { kind: "text"; value: RenderValue; format?: { kind: "date" | "datetime" | "money"; currency?: string | undefined; locale?: string | undefined } | undefined; appearance?: RenderAppearance | undefined }
  | { kind: "asset"; assetId: string; appearance?: RenderAppearance | undefined }
  | {
      kind: "image";
      source: RenderValue;
      alt: RenderValue;
      width?: number | undefined;
      height?: number | undefined;
      aspectRatio?: number | undefined;
      fit: "cover" | "contain" | "fill" | "none";
      appearance?: RenderAppearance | undefined;
    }
  | {
      kind: "form";
      id: string;
      title?: string | undefined;
      actionId: string;
      fields: Array<{
        name: string;
        label: string;
        input: "text" | "integer" | "money" | "boolean" | "enum" | "lookup" | "upload" | "date" | "time" | "datetime";
        currency?: string | undefined;
        assetId?: string | undefined;
        required: boolean;
        placeholder?: string | undefined;
        options: string[];
        lookup?: {
          source: Expression;
          valueField: string;
          displayFields: string[];
          searchFields: string[];
        } | undefined;
      }>;
      submitLabel: string;
      appearance?: RenderAppearance | undefined;
    }
  | { kind: "button"; label: string; handler: RenderHandler; appearance?: RenderAppearance | undefined }
) & { identity?: string | undefined };

const renderValueSchema = expressionSchema;
const renderAppearanceSchema = z.object({
  variant: z.string().min(1),
  tone: z.enum(["neutral", "accent", "positive", "warning", "critical"]).optional(),
  emphasis: z.enum(["low", "regular", "high"]).optional(),
  density: z.enum(["compact", "comfortable"]).optional(),
}).strict();
const renderIdentitySchema = { identity: z.string().min(1).optional() };

const renderHandlerSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("dispatch"),
    actionId: irIdSchema,
    arguments: z.array(
      z.object({ name: z.string().min(1), value: expressionSchema }),
    ).optional(),
  }),
  z.object({
    kind: z.literal("navigate"),
    route: z.string().min(1),
    arguments: z.array(
      z.object({ name: z.string().min(1), value: expressionSchema }),
    ),
  }),
  z.object({
    kind: z.literal("set"),
    stateId: irIdSchema,
    field: z.string().min(1),
    value: expressionSchema,
  }),
]);

export const renderNodeSchema: z.ZodType<RenderNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("stack"),
      ...renderIdentitySchema,
      direction: z.enum(["vertical", "horizontal"]),
      gap: z.number().int().nonnegative().optional(),
      padding: z.number().int().nonnegative().optional(),
      alignment: z.string().min(1).optional(),
      appearance: renderAppearanceSchema.optional(),
      children: z.array(renderNodeSchema).min(1),
    }),
    z.object({
      kind: z.literal("grid"),
      ...renderIdentitySchema,
      columns: z.number().int().positive(),
      gap: z.number().int().nonnegative().optional(),
      responsiveColumns: z.array(
        z.object({
          breakpoint: z.string().min(1),
          columns: z.number().int().positive(),
        }),
      ),
      children: z.array(renderNodeSchema).min(1),
    }),
    z.object({
      kind: z.literal("split"),
      ...renderIdentitySchema,
      ratio: z.number().positive().optional(),
      children: z.array(renderNodeSchema).min(2),
    }),
    z.object({
      kind: z.literal("overlay"),
      ...renderIdentitySchema,
      children: z.array(renderNodeSchema).min(1),
    }),
    z.object({
      kind: z.literal("scroll"),
      ...renderIdentitySchema,
      axis: z.enum(["vertical", "horizontal", "both"]),
      children: z.array(renderNodeSchema).min(1),
    }),
    z.object({
      kind: z.literal("slot"),
      ...renderIdentitySchema,
      name: z.string().min(1),
      fallback: z.array(renderNodeSchema),
    }),
    z.object({
      kind: z.literal("componentInstance"),
      ...renderIdentitySchema,
      id: irIdSchema,
      componentId: irIdSchema,
      bindings: z.array(
        z.object({ prop: z.string().min(1), value: expressionSchema }),
      ),
      slots: z.array(
        z.object({ slot: z.string().min(1), children: z.array(renderNodeSchema) }),
      ),
      children: z.array(renderNodeSchema),
      variants: z.array(z.string().min(1)),
    }),
    z.object({
      kind: z.literal("conditional"),
      ...renderIdentitySchema,
      condition: expressionSchema,
      children: z.array(renderNodeSchema).min(1),
      alternate: z.array(renderNodeSchema),
    }),
    z.object({
      kind: z.literal("repeat"),
      ...renderIdentitySchema,
      item: z.string().min(1),
      collection: expressionSchema,
      children: z.array(renderNodeSchema).min(1),
      loading: z.array(renderNodeSchema).default([]),
      empty: z.array(renderNodeSchema).default([]),
      error: z.array(renderNodeSchema).default([]),
      retryLabel: z.string().min(1).optional(),
    }),
    z.object({
      kind: z.literal("gesture"),
      ...renderIdentitySchema,
      gesture: z.enum(["drag", "swipe"]),
      assignments: z.array(z.object({
        stateId: irIdSchema,
        field: z.string().min(1),
        source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
      }).strict()).min(1),
      threshold: z.number().nonnegative().optional(),
      springTokenId: irIdSchema.optional(),
      durationTokenId: irIdSchema.optional(),
      release: z.object({
        source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
        operator: z.enum(["==", "!=", "<", "<=", ">", ">="]),
        threshold: z.number(),
        actionId: irIdSchema,
        arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()),
      }).strict().optional(),
      children: z.array(renderNodeSchema).min(1),
    }),
    z.object({
      kind: z.literal("text"),
      ...renderIdentitySchema,
      value: renderValueSchema,
      format: z.object({
        kind: z.enum(["date", "datetime", "money"]),
        currency: z.string().length(3).optional(),
        locale: z.string().min(2).optional(),
      }).strict().optional(),
      appearance: renderAppearanceSchema.optional(),
    }),
    z.object({
      kind: z.literal("asset"),
      ...renderIdentitySchema,
      assetId: irIdSchema,
      appearance: renderAppearanceSchema.optional(),
    }).strict(),
    z.object({
      kind: z.literal("image"),
      ...renderIdentitySchema,
      source: renderValueSchema,
      alt: renderValueSchema,
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      aspectRatio: z.number().positive().optional(),
      fit: z.enum(["cover", "contain", "fill", "none"]),
      appearance: renderAppearanceSchema.optional(),
    }).strict(),
    z.object({
      kind: z.literal("form"),
      ...renderIdentitySchema,
      id: irIdSchema,
      title: z.string().min(1).optional(),
      actionId: irIdSchema,
      fields: z.array(z.object({
        name: z.string().min(1),
        label: z.string().min(1),
        input: z.enum(["text", "integer", "money", "boolean", "enum", "lookup", "upload", "date", "time", "datetime"]),
        currency: z.string().length(3).optional(),
        assetId: irIdSchema.optional(),
        required: z.boolean(),
        placeholder: z.string().min(1).optional(),
        options: z.array(z.string().min(1)).default([]),
        lookup: z.object({
          source: expressionSchema,
          valueField: z.string().min(1),
          displayFields: z.array(z.string().min(1)).min(1),
          searchFields: z.array(z.string().min(1)).min(1),
        }).strict().optional(),
      }).strict()).min(1),
      submitLabel: z.string().min(1),
      appearance: renderAppearanceSchema.optional(),
    }).strict(),
    z.object({
      kind: z.literal("button"),
      ...renderIdentitySchema,
      label: z.string().min(1),
      handler: renderHandlerSchema,
      appearance: renderAppearanceSchema.optional(),
    }),
  ]),
);

export const componentNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("component"),
  props: z
    .array(z.object({ name: z.string().min(1), valueType: typeExpressionSchema }))
    .default([]),
  slots: z.array(z.string().min(1)).default([]),
  variants: z.array(z.string().min(1)).default([]),
  renderTree: z.array(renderNodeSchema).default([]),
  emittedEventIds: z.array(irIdSchema).default([]),
  componentType: z.literal("button").optional(),
  label: z.string().min(1).optional(),
});

export const layoutNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("layout"),
  layoutType: z.literal("shell").default("shell"),
  regions: z.array(z.string().min(1)).min(1),
});

export const navigationNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("navigation"),
  startRoute: z.string().min(1),
  presentation: z.enum(["embedded", "tabs"]).default("embedded"),
  placement: z.enum(["top", "bottom"]).default("top"),
});
