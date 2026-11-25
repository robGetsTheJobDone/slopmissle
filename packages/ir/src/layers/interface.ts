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

/**
 * The closed style vocabulary. Every property has exactly one value kind, and
 * every kind lowers to both CSS and React Native, so a declared style never
 * looks different by target. Widen this table, not the hosts.
 */
export const designStylePropertyKinds = {
  background: "color",
  // With `background`, fades from that colour to this one. Targets that cannot
  // draw a gradient keep the solid `background`.
  gradientTo: "color",
  foreground: "color",
  // With `foreground`, fades the lettering itself; solid `foreground` elsewhere.
  foregroundTo: "color",
  gradientAngle: "angle",
  borderColor: "color",
  borderWidth: "length",
  borderStyle: "borderStyle",
  radius: "length",
  radiusTopLeft: "length",
  radiusTopRight: "length",
  radiusBottomLeft: "length",
  radiusBottomRight: "length",
  padding: "length",
  paddingX: "length",
  paddingY: "length",
  paddingTop: "length",
  paddingBottom: "length",
  paddingLeft: "length",
  paddingRight: "length",
  margin: "length",
  marginX: "length",
  marginY: "length",
  marginTop: "length",
  marginBottom: "length",
  gap: "length",
  width: "size",
  height: "size",
  minHeight: "length",
  maxWidth: "length",
  // How this element sits inside its parent stack or overlay.
  alignSelf: "selfAlignment",
  // Side-to-side placement inside an overlay, where `alignSelf` is top-to-bottom.
  justifySelf: "selfAlignment",
  grow: "factor",
  // How a stack distributes and wraps its own children.
  justify: "distribution",
  wrap: "wrap",
  // Lays a stack's children out top-to-bottom or side by side, overriding the
  // stack's own direction; with `at` a layout can change at a screen width.
  direction: "direction",
  // `hidden` takes the element off the screen; `shown` brings it back at a wider `at`.
  display: "display",
  overflow: "overflow",
  fontFamily: "font",
  fontSize: "length",
  fontWeight: "weight",
  lineHeight: "length",
  letterSpacing: "tracking",
  textAlign: "alignment",
  // Where content sits top-to-bottom inside a text or control that is taller
  // than its content. Stacks place their children with `align` instead.
  contentAlign: "alignment",
  opacity: "percent",
  elevation: "level",
  rotate: "angle",
  scale: "scale",
  translateX: "offset",
  translateY: "offset",
  // Eases changes between states. Targets without style transitions switch at once.
  transition: "duration",
  // Lifts the element out of the flow and fixes it, centred, to a screen edge,
  // above the content. `maxWidth` narrows it; a margin lifts it off the edge.
  pin: "edge",
} as const;

export type DesignStyleProperty = keyof typeof designStylePropertyKinds;
export type DesignStyleValueKind = (typeof designStylePropertyKinds)[DesignStyleProperty];

export const designStyleProperties = Object.keys(designStylePropertyKinds) as [
  DesignStyleProperty,
  ...DesignStyleProperty[],
];
export const designStylePropertySchema = z.enum(designStyleProperties);

/** `current` marks a navigation control whose route is the one on screen. */
export const designStyleStates = ["hover", "pressed", "focused", "disabled", "current"] as const;
export const designStyleStateSchema = z.enum(designStyleStates);
export type DesignStyleState = z.infer<typeof designStyleStateSchema>;

/** Named pieces a host renders inside one styled node: the insides of a form. */
export const designStyleParts = ["label", "input", "submit"] as const;
export const designStylePartSchema = z.enum(designStyleParts);
export type DesignStylePart = z.infer<typeof designStylePartSchema>;

/** Token categories a value kind accepts; an empty list means literals only. */
export const designStyleTokenCategories: Record<DesignStyleValueKind, readonly DesignTokenCategory[]> = {
  color: ["color"],
  length: ["spacing", "radius", "number"],
  size: ["spacing", "number"],
  font: ["typography"],
  weight: ["number"],
  percent: ["number"],
  duration: ["duration"],
  alignment: [],
  selfAlignment: [],
  distribution: [],
  wrap: [],
  direction: [],
  display: [],
  overflow: [],
  borderStyle: [],
  edge: [],
  level: [],
  angle: [],
  scale: [],
  offset: [],
  factor: [],
  tracking: [],
};

export const designStyleTextAlignments = ["start", "center", "end"] as const;
export const designStyleFontWeights = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
export const designStyleMaximumElevation = 5;

/** Kinds whose only values are a fixed set of words. */
export const designStyleKeywords = {
  alignment: designStyleTextAlignments,
  selfAlignment: ["start", "center", "end", "stretch"],
  distribution: ["start", "center", "end", "between"],
  wrap: ["wrap", "nowrap"],
  direction: ["vertical", "horizontal"],
  display: ["shown", "hidden"],
  overflow: ["hidden", "visible"],
  borderStyle: ["solid", "dashed", "dotted"],
  edge: ["top", "bottom"],
} as const satisfies Partial<Record<DesignStyleValueKind, readonly string[]>>;

const wholeNumberBetween = (value: string | number, minimum: number, maximum: number): boolean =>
  typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum;

/** Why a raw value is not valid for a value kind, or undefined when it is. */
export function designStyleValueProblem(
  kind: DesignStyleValueKind,
  value: string | number,
): string | undefined {
  switch (kind) {
    case "color":
      return typeof value === "string" && (value === "transparent" || /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(value))
        ? undefined
        : `expects a hex colour or "transparent"`;
    case "length":
      return typeof value === "number" && Number.isInteger(value) && value >= 0
        ? undefined
        : "expects a non-negative whole number of pixels";
    case "size":
      return value === "fill" || (typeof value === "number" && Number.isInteger(value) && value >= 0)
        ? undefined
        : `expects a non-negative whole number of pixels or "fill"`;
    case "font":
      return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9 _-]*$/.test(value)
        ? undefined
        : "expects a font family name";
    case "weight":
      return (designStyleFontWeights as readonly (string | number)[]).includes(value)
        ? undefined
        : "expects a weight from 100 to 900 in steps of 100";
    case "percent":
      return wholeNumberBetween(value, 0, 100) ? undefined : "expects a whole percentage from 0 to 100";
    case "level":
      return wholeNumberBetween(value, 0, designStyleMaximumElevation)
        ? undefined
        : `expects a whole level from 0 to ${designStyleMaximumElevation}`;
    case "angle":
      return wholeNumberBetween(value, -360, 360) ? undefined : "expects whole degrees from -360 to 360";
    case "scale":
      return wholeNumberBetween(value, 0, 400) ? undefined : "expects a whole percentage from 0 to 400";
    case "offset":
      return wholeNumberBetween(value, -2000, 2000) ? undefined : "expects a whole number of pixels from -2000 to 2000";
    case "factor":
      return wholeNumberBetween(value, 0, 12) ? undefined : "expects a whole share from 0 to 12";
    case "duration":
      return wholeNumberBetween(value, 0, 10000) ? undefined : "expects whole milliseconds from 0 to 10000";
    case "tracking":
      return typeof value === "number" && Number.isFinite(value) && value >= -20 && value <= 20
        ? undefined
        : "expects pixels from -20 to 20";
    case "alignment":
    case "selfAlignment":
    case "distribution":
    case "wrap":
    case "direction":
    case "display":
    case "overflow":
    case "edge":
    case "borderStyle": {
      const words: readonly string[] = designStyleKeywords[kind];
      return typeof value === "string" && words.includes(value)
        ? undefined
        : `expects ${words.map((word) => `"${word}"`).join(", ").replace(/, ([^,]*)$/, " or $1")}`;
    }
  }
}

export const designStyleValueSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("token"), tokenId: irIdSchema }).strict(),
  z.object({ kind: z.literal("literal"), value: z.union([z.string(), z.number()]) }).strict(),
]);
export type DesignStyleValue = z.infer<typeof designStyleValueSchema>;

export const designStyleDeclarationSchema = z.object({
  property: designStylePropertySchema,
  value: designStyleValueSchema,
}).strict();
export type DesignStyleDeclaration = z.infer<typeof designStyleDeclarationSchema>;

export const designStyleNodeSchema = z.object({
  ...namedNodeShape,
  kind: z.literal("designStyle"),
  /** The authored `style "…"` name this look applies to; absent on a pure base. */
  variant: z.string().min(1).optional(),
  /** A design style whose look this one starts from and overrides. */
  extendsId: irIdSchema.optional(),
  declarations: z.array(designStyleDeclarationSchema),
  states: z.array(z.object({
    state: designStyleStateSchema,
    declarations: z.array(designStyleDeclarationSchema).min(1),
  }).strict()),
  breakpoints: z.array(z.object({
    tokenId: irIdSchema,
    declarations: z.array(designStyleDeclarationSchema).min(1),
  }).strict()),
  parts: z.array(z.object({
    part: designStylePartSchema,
    declarations: z.array(designStyleDeclarationSchema).min(1),
  }).strict()).default([]),
}).strict();

export type DesignStyleNode = z.infer<typeof designStyleNodeSchema>;

/** One style with its whole `extends` chain folded in: later layers win per property. */
export interface ResolvedDesignStyle {
  declarations: DesignStyleDeclaration[];
  states: Array<{ state: DesignStyleState; declarations: DesignStyleDeclaration[] }>;
  breakpoints: Array<{ tokenId: string; declarations: DesignStyleDeclaration[] }>;
  parts: Array<{ part: DesignStylePart; declarations: DesignStyleDeclaration[] }>;
}

function layerDeclarations(
  base: readonly DesignStyleDeclaration[],
  over: readonly DesignStyleDeclaration[],
): DesignStyleDeclaration[] {
  const overridden = new Set(over.map((declaration) => declaration.property));
  return [...base.filter((declaration) => !overridden.has(declaration.property)), ...over];
}

function layerGroups<Group extends { declarations: DesignStyleDeclaration[] }>(
  base: readonly Group[],
  over: readonly Group[],
  key: (group: Group) => string,
): Group[] {
  const merged = base.map((group) => ({ ...group, declarations: [...group.declarations] }));
  for (const group of over) {
    const existing = merged.find((candidate) => key(candidate) === key(group));
    if (existing) existing.declarations = layerDeclarations(existing.declarations, group.declarations);
    else merged.push({ ...group, declarations: [...group.declarations] });
  }
  return merged;
}

/**
 * Folds a design style's `extends` chain, base first. Unknown bases and cycles
 * simply end the chain here; the analyzer reports them.
 */
export function resolveDesignStyle(
  style: DesignStyleNode,
  lookup: (id: string) => { kind: string } | undefined,
): ResolvedDesignStyle {
  const chain: DesignStyleNode[] = [];
  const seen = new Set<string>();
  let current: DesignStyleNode | undefined = style;
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    chain.unshift(current);
    const base: { kind: string } | undefined = current.extendsId === undefined ? undefined : lookup(current.extendsId);
    current = base?.kind === "designStyle" ? base as DesignStyleNode : undefined;
  }
  return chain.reduce<ResolvedDesignStyle>((resolved, layer) => ({
    declarations: layerDeclarations(resolved.declarations, layer.declarations),
    states: layerGroups(resolved.states, layer.states, (group) => group.state),
    breakpoints: layerGroups(resolved.breakpoints, layer.breakpoints, (group) => group.tokenId),
    parts: layerGroups(resolved.parts, layer.parts ?? [], (group) => group.part),
  }), { declarations: [], states: [], breakpoints: [], parts: [] });
}

/** Why a set of declarations in force together is not a drawable gradient. */
export function designStyleGradientProblem(
  declarations: readonly DesignStyleDeclaration[],
): string | undefined {
  const has = (property: DesignStyleProperty) => declarations.some((declaration) => declaration.property === property);
  if (has("gradientTo") && !has("background")) return "gradientTo needs a background to fade from";
  if (has("foregroundTo") && !has("foreground")) return "foregroundTo needs a foreground to fade from";
  if (has("gradientTo") && has("foregroundTo")) return "cannot fade both the background and the lettering";
  if (has("gradientAngle") && !has("gradientTo") && !has("foregroundTo")) return "gradientAngle needs gradientTo or foregroundTo";
  return undefined;
}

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
    }
  /** Switches the language the person reads the application in. */
  | { kind: "locale"; locale: string };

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
      /** Axes along which the rendered content tracks the pointer while dragged. */
      follow?: Array<"offsetX" | "offsetY"> | undefined;
      /** Checked in order when the drag ends; the first matching rule dispatches. */
      releases?: Array<{
        source: "offsetX" | "offsetY" | "velocityX" | "velocityY";
        operator: "==" | "!=" | "<" | "<=" | ">" | ">=";
        threshold: number;
        actionId: string;
        arguments: Array<{ name: string; value: Expression }>;
      }> | undefined;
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
      /** Types into one field of the owning component's local state. */
      kind: "input";
      stateId: string;
      field: string;
      label?: string | undefined;
      placeholder?: string | undefined;
      appearance?: RenderAppearance | undefined;
    }
  | {
      kind: "form";
      id: string;
      title?: string | undefined;
      actionId: string;
      /** Inputs the form always sends, alongside what its fields hold. */
      arguments?: Array<{ name: string; value: Expression }> | undefined;
      fields: Array<{
        name: string;
        label: string;
        input: "text" | "integer" | "money" | "boolean" | "enum" | "lookup" | "upload" | "date" | "time" | "datetime";
        currency?: string | undefined;
        assetId?: string | undefined;
        required: boolean;
        placeholder?: string | undefined;
        /** What the field shows before the person edits it. */
        initial?: Expression | undefined;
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
  | {
      kind: "button";
      label: string;
      handler: RenderHandler;
      appearance?: RenderAppearance | undefined;
      /** The button cannot be used while this is true. */
      disabledWhen?: Expression | undefined;
    }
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
  z.object({ kind: z.literal("locale"), locale: z.string().min(1) }),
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
      follow: z.array(z.enum(["offsetX", "offsetY"])).min(1).optional(),
      releases: z.array(z.object({
        source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
        operator: z.enum(["==", "!=", "<", "<=", ">", ">="]),
        threshold: z.number(),
        actionId: irIdSchema,
        arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()),
      }).strict()).min(1).optional(),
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
      kind: z.literal("input"),
      ...renderIdentitySchema,
      stateId: irIdSchema,
      field: z.string().min(1),
      label: z.string().min(1).optional(),
      placeholder: z.string().min(1).optional(),
      appearance: renderAppearanceSchema.optional(),
    }).strict(),
    z.object({
      kind: z.literal("form"),
      ...renderIdentitySchema,
      id: irIdSchema,
      title: z.string().min(1).optional(),
      actionId: irIdSchema,
      arguments: z.array(z.object({ name: z.string().min(1), value: expressionSchema }).strict()).optional(),
      fields: z.array(z.object({
        name: z.string().min(1),
        label: z.string().min(1),
        input: z.enum(["text", "integer", "money", "boolean", "enum", "lookup", "upload", "date", "time", "datetime"]),
        currency: z.string().length(3).optional(),
        assetId: irIdSchema.optional(),
        required: z.boolean(),
        placeholder: z.string().min(1).optional(),
        initial: expressionSchema.optional(),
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
      disabledWhen: expressionSchema.optional(),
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
