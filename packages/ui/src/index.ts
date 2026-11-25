import { z } from "zod";
import {
  applicationIrSchema,
  callableName,
  designStylePartSchema,
  designStylePropertyKinds,
  designStylePropertySchema,
  resolveDesignStyle,
  designStyleStateSchema,
  designStyleTokenCategories,
  designStyleValueProblem,
  applicationLocalization,
  isTextType,
  expressionSchema,
  type ApplicationIr,
  type DesignStylePart,
  type DesignStyleProperty,
  type DesignStyleState,
  type Expression,
  type Node,
  type RenderNode,
  type RenderAppearance,
  viewRouteParameters,
} from "@slopmissle/ir";

export const uiCapabilitySchema = z.enum([
  "accessibility",
  "actions",
  "components",
  "conditionals",
  "flex-layout",
  "forms",
  "grid-layout",
  "images",
  "asset-upload",
  "navigation",
  "overlay-layout",
  "reactivity",
  "repetition",
  "scroll-layout",
  "semantic-styling",
  "split-layout",
  "slots",
]);
export type UiCapability = z.infer<typeof uiCapabilitySchema>;

export type UiExpressionDependency =
  | {
      kind: "root";
      source: "prop" | "data" | "state" | "session" | "route" | "repeat";
      root: string;
      path: string[];
    }
  | {
      kind: "actionState";
      actionId: string;
      action: string;
      member: "status" | "pending" | "pendingCount" | "error";
    };

export interface UiResolvedExpression {
  value: Expression;
  dependencies: UiExpressionDependency[];
}

export interface UiPresentation {
  recipe: "layout" | "text" | "image" | "control" | "component" | "slot" | "collection";
  variant: string;
  tone: "neutral" | "accent" | "positive" | "warning" | "critical";
  emphasis: "low" | "regular" | "high";
  density: "compact" | "comfortable";
  tokenRoles: string[];
}

export interface UiAccessibility {
  role: "group" | "text" | "image" | "button" | "link" | "region" | "status" | "list" | "none";
  label?: string | undefined;
  description?: string | undefined;
  live: "off" | "polite" | "assertive";
  focus: "none" | "automatic" | "programmatic";
  hidden: boolean;
}

export interface UiInteraction {
  focusable: boolean;
  operable: boolean;
  gesture?: {
    kind: "drag" | "swipe";
    assignments: Array<{
      stateId: string;
      field: string;
      source: "offsetX" | "offsetY" | "velocityX" | "velocityY";
    }>;
    threshold?: number | undefined;
    springTokenId?: string | undefined;
    durationTokenId?: string | undefined;
    /** Present when the rendered content itself tracks the pointer. */
    follow?: {
      axes: Array<"offsetX" | "offsetY">;
      /** Role of the duration token that times the return to rest. */
      settleRole?: string | undefined;
    } | undefined;
    /** Checked in order when the drag ends; the first matching rule dispatches. */
    releases?: UiGestureRelease[] | undefined;
  } | undefined;
}

export interface UiGestureRelease {
  source: "offsetX" | "offsetY" | "velocityX" | "velocityY";
  operator: "==" | "!=" | "<" | "<=" | ">" | ">=";
  threshold: number;
  actionId: string;
  action: string;
  arguments: Array<{
    name: string;
    source?: "offsetX" | "offsetY" | "velocityX" | "velocityY" | undefined;
    value?: string | number | boolean | null | undefined;
    /** Read from the surrounding render scope (props, repeat item, data) when the gesture is bound. */
    expression?: UiResolvedExpression | undefined;
  }>;
}

export interface UiSemantics {
  styleId?: string | undefined;
  presentation: UiPresentation;
  accessibility: UiAccessibility;
  interaction: UiInteraction;
}

export const uiPresentationSchema: z.ZodType<UiPresentation> = z.object({
  recipe: z.enum(["layout", "text", "image", "control", "component", "slot", "collection"]),
  variant: z.string().min(1),
  tone: z.enum(["neutral", "accent", "positive", "warning", "critical"]),
  emphasis: z.enum(["low", "regular", "high"]),
  density: z.enum(["compact", "comfortable"]),
  tokenRoles: z.array(z.string().min(1)),
}).strict();

export const uiAccessibilitySchema: z.ZodType<UiAccessibility> = z.object({
  role: z.enum(["group", "text", "image", "button", "link", "region", "status", "list", "none"]),
  label: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  live: z.enum(["off", "polite", "assertive"]),
  focus: z.enum(["none", "automatic", "programmatic"]),
  hidden: z.boolean(),
}).strict();

export const uiInteractionSchema: z.ZodType<UiInteraction> = z.object({
  focusable: z.boolean(),
  operable: z.boolean(),
  gesture: z.object({
    kind: z.enum(["drag", "swipe"]),
    assignments: z.array(z.object({
      stateId: z.string().min(1),
      field: z.string().min(1),
      source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
    }).strict()).min(1),
    threshold: z.number().nonnegative().optional(),
    springTokenId: z.string().min(1).optional(),
    durationTokenId: z.string().min(1).optional(),
    follow: z.object({
      axes: z.array(z.enum(["offsetX", "offsetY"])).min(1),
      settleRole: z.string().min(1).optional(),
    }).strict().optional(),
    releases: z.array(z.object({
      source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]),
      operator: z.enum(["==", "!=", "<", "<=", ">", ">="]),
      threshold: z.number(),
      actionId: z.string().min(1),
      action: z.string().min(1),
      arguments: z.array(z.object({
        name: z.string().min(1),
        source: z.enum(["offsetX", "offsetY", "velocityX", "velocityY"]).optional(),
        value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
        expression: z.lazy(() => uiResolvedExpressionSchema).optional(),
      }).strict().superRefine((argument, context) => {
        const provided = [argument.source, argument.value, argument.expression].filter((candidate) => candidate !== undefined).length;
        if (provided !== 1) context.addIssue({ code: "custom", message: "Gesture release argument requires exactly one source, literal value, or expression" });
      })),
    }).strict()).min(1).optional(),
  }).strict().optional(),
}).strict();

const uiSemanticsSchema = {
  styleId: z.string().min(1).optional(),
  presentation: uiPresentationSchema,
  accessibility: uiAccessibilitySchema,
  interaction: uiInteractionSchema,
};

const uiExpressionDependencySchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("root"),
    source: z.enum(["prop", "data", "state", "session", "route", "repeat"]),
    root: z.string().min(1),
    path: z.array(z.string().min(1)),
  }).strict(),
  z.object({
    kind: z.literal("actionState"),
    actionId: z.string().min(1),
    action: z.string().min(1),
    member: z.enum(["status", "pending", "pendingCount", "error"]),
  }).strict(),
]);

export const uiResolvedExpressionSchema: z.ZodType<UiResolvedExpression> =
  z.object({
    value: expressionSchema,
    dependencies: z.array(uiExpressionDependencySchema),
  }).strict();

export type UiNode =
  | {
      kind: "container";
      layout:
        | {
            kind: "flex";
            direction: "vertical" | "horizontal";
            gap?: number | undefined;
            padding?: number | undefined;
            alignment?: string | undefined;
          }
        | {
            kind: "grid";
            columns: number;
            gap?: number | undefined;
            responsiveColumns: Array<{ breakpoint: string; columns: number }>;
          }
        | { kind: "split"; ratio?: number | undefined }
        | { kind: "overlay" }
        | { kind: "scroll"; axis: "vertical" | "horizontal" | "both" };
      children: UiNode[];
    } & UiSemantics
  | ({ kind: "text"; value: UiResolvedExpression; format?: { kind: "date" | "datetime" | "money"; currency?: string | undefined; locale?: string | undefined } | undefined } & UiSemantics)
  | ({
      kind: "image";
      source: UiResolvedExpression;
      alt: UiResolvedExpression;
      width?: number | undefined;
      height?: number | undefined;
      aspectRatio?: number | undefined;
      fit: "cover" | "contain" | "fill" | "none";
    } & UiSemantics)
  | ({
      kind: "asset";
      assetId: string;
      assetKind: "logo" | "icon" | "illustration" | "font" | "texture";
      source: string;
      alt: string;
    } & UiSemantics)
  | ({
      /** Types into one field of the component's local state. */
      kind: "input";
      stateId: string;
      field: string;
      inputType: "text" | "integer" | "decimal" | "boolean";
      value: UiResolvedExpression;
      label?: string | undefined;
      placeholder?: string | undefined;
    } & UiSemantics)
  | ({
      kind: "form";
      formId: string;
      title?: string | undefined;
      actionId: string;
      action: string;
      /** Inputs the form always sends, alongside what its fields hold. */
      arguments?: Array<{ name: string; value: UiResolvedExpression }> | undefined;
      fields: Array<{
        name: string;
        label: string;
        input: "text" | "integer" | "money" | "boolean" | "enum" | "lookup" | "upload" | "date" | "time" | "datetime";
        currency?: string | undefined;
        upload?: {
          assetId: string;
          asset: string;
          mediaTypes: string[];
          maximumBytes: number;
        } | undefined;
        required: boolean;
        placeholder?: string | undefined;
        initial?: UiResolvedExpression | undefined;
        options: string[];
        lookup?: {
          source: UiResolvedExpression;
          valueField: string;
          displayFields: string[];
          searchFields: string[];
        } | undefined;
      }>;
      submitLabel: string;
    } & UiSemantics)
  | ({
      kind: "control";
      label: string;
      handler:
        | {
            kind: "action";
            actionId: string;
            action: string;
            input: Array<{ name: string; value: UiResolvedExpression }>;
          }
        | {
            kind: "navigation";
            route: string;
            arguments: Array<{ name: string; value: UiResolvedExpression }>;
          }
        | {
            kind: "state";
            stateId: string;
            field: string;
            value: UiResolvedExpression;
          }
        | { kind: "locale"; locale: string };
      /** While true, the control cannot be used. */
      disabled?: UiResolvedExpression | undefined;
    } & UiSemantics)
  | ({
      kind: "repeat";
      source: UiResolvedExpression;
      item: string;
      body: UiNode[];
      boundaries?: {
        loading: UiNode[];
        empty: UiNode[];
        error: UiNode[];
        retry?: ({ label: string } & UiSemantics) | undefined;
      } | undefined;
    } & UiSemantics)
  | ({
      kind: "conditional";
      condition: UiResolvedExpression;
      branches: [UiNode[], UiNode[]];
    } & UiSemantics)
  | ({
      kind: "component";
      instanceId: string;
      componentId: string;
      component: string;
      /** `text: true` marks a `text` prop: a literal bound to it is translated. */
      props: Array<{ name: string; value: UiResolvedExpression; text?: true | undefined }>;
      slots: Array<{ name: string; children: UiNode[] }>;
      children: UiNode[];
      variants: string[];
    } & UiSemantics)
  | ({ kind: "slot"; name: string; fallback: UiNode[] } & UiSemantics);

const namedResolvedBindingSchema = z.object({
  name: z.string().min(1),
  value: uiResolvedExpressionSchema,
}).strict();

export const uiNodeSchema: z.ZodType<UiNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("container"),
      layout: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("flex"),
          direction: z.enum(["vertical", "horizontal"]),
          gap: z.number().nonnegative().optional(),
          padding: z.number().nonnegative().optional(),
          alignment: z.string().min(1).optional(),
        }).strict(),
        z.object({
          kind: z.literal("grid"),
          columns: z.number().int().positive(),
          gap: z.number().nonnegative().optional(),
          responsiveColumns: z.array(z.object({
            breakpoint: z.string().min(1),
            columns: z.number().int().positive(),
          }).strict()),
        }).strict(),
        z.object({ kind: z.literal("split"), ratio: z.number().positive().optional() }).strict(),
        z.object({ kind: z.literal("overlay") }).strict(),
        z.object({
          kind: z.literal("scroll"),
          axis: z.enum(["vertical", "horizontal", "both"]),
        }).strict(),
      ]),
      children: z.array(uiNodeSchema),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("text"),
      value: uiResolvedExpressionSchema,
      format: z.object({
        kind: z.enum(["date", "datetime", "money"]),
        currency: z.string().length(3).optional(),
        locale: z.string().min(2).optional(),
      }).strict().optional(),
      ...uiSemanticsSchema,
    }).strict().superRefine((text, context) => {
      if (text.format?.kind === "money" && text.format.currency === undefined) context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["format", "currency"],
        message: "Money text requires a currency",
      });
      if (text.format?.kind !== "money" && text.format?.currency !== undefined) context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["format", "currency"],
        message: "Only money text may declare a currency",
      });
    }),
    z.object({
      kind: z.literal("image"),
      source: uiResolvedExpressionSchema,
      alt: uiResolvedExpressionSchema,
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      aspectRatio: z.number().positive().optional(),
      fit: z.enum(["cover", "contain", "fill", "none"]),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("asset"),
      assetId: z.string().min(1),
      assetKind: z.enum(["logo", "icon", "illustration", "font", "texture"]),
      source: z.string().min(1),
      alt: z.string(),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("input"),
      stateId: z.string().min(1),
      field: z.string().min(1),
      inputType: z.enum(["text", "integer", "decimal", "boolean"]),
      value: uiResolvedExpressionSchema,
      label: z.string().min(1).optional(),
      placeholder: z.string().min(1).optional(),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("form"),
      formId: z.string().min(1),
      title: z.string().min(1).optional(),
      actionId: z.string().min(1),
      action: z.string().min(1),
      arguments: z.array(z.object({ name: z.string().min(1), value: uiResolvedExpressionSchema }).strict()).optional(),
      fields: z.array(z.object({
        name: z.string().min(1),
        label: z.string().min(1),
        input: z.enum(["text", "integer", "money", "boolean", "enum", "lookup", "upload", "date", "time", "datetime"]),
        currency: z.string().length(3).optional(),
        upload: z.object({
          assetId: z.string().min(1),
          asset: z.string().min(1),
          mediaTypes: z.array(z.string().min(1)).min(1),
          maximumBytes: z.number().int().positive(),
        }).strict().optional(),
        required: z.boolean(),
        placeholder: z.string().min(1).optional(),
        initial: uiResolvedExpressionSchema.optional(),
        options: z.array(z.string().min(1)).default([]),
        lookup: z.object({
          source: uiResolvedExpressionSchema,
          valueField: z.string().min(1),
          displayFields: z.array(z.string().min(1)).min(1),
          searchFields: z.array(z.string().min(1)).min(1),
        }).strict().optional(),
      }).strict()).min(1),
      submitLabel: z.string().min(1),
      ...uiSemanticsSchema,
    }).strict().superRefine((form, context) => {
      const names = new Set<string>();
      form.fields.forEach((field, index) => {
        if (names.has(field.name)) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", index, "name"],
          message: `Duplicate form field name ${field.name}`,
        });
        names.add(field.name);
        if (field.input === "upload" && field.upload === undefined) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", index, "upload"],
          message: "Upload fields require upload metadata",
        });
        if (field.input !== "upload" && field.upload !== undefined) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", index, "upload"],
          message: "Only upload fields may declare upload metadata",
        });
        if (field.input === "money" && field.currency === undefined) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", index, "currency"],
          message: "Money fields require a currency",
        });
        if (field.input !== "money" && field.currency !== undefined) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fields", index, "currency"],
          message: "Only money fields may declare a currency",
        });
      });
    }),
    z.object({
      kind: z.literal("control"),
      label: z.string().min(1),
      handler: z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("action"),
          actionId: z.string().min(1),
          action: z.string().min(1),
          input: z.array(namedResolvedBindingSchema),
        }).strict(),
        z.object({
          kind: z.literal("navigation"),
          route: z.string().min(1),
          arguments: z.array(namedResolvedBindingSchema),
        }).strict(),
        z.object({
          kind: z.literal("state"),
          stateId: z.string().min(1),
          field: z.string().min(1),
          value: uiResolvedExpressionSchema,
        }).strict(),
        z.object({ kind: z.literal("locale"), locale: z.string().min(1) }).strict(),
      ]),
      disabled: uiResolvedExpressionSchema.optional(),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("repeat"),
      source: uiResolvedExpressionSchema,
      item: z.string().min(1),
      body: z.array(uiNodeSchema),
      boundaries: z.object({
        loading: z.array(uiNodeSchema),
        empty: z.array(uiNodeSchema),
        error: z.array(uiNodeSchema),
        retry: z.object({
          label: z.string().min(1),
          ...uiSemanticsSchema,
        }).strict().optional(),
      }).strict().optional(),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("conditional"),
      condition: uiResolvedExpressionSchema,
      branches: z.tuple([z.array(uiNodeSchema), z.array(uiNodeSchema)]),
      ...uiSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("component"),
      instanceId: z.string().min(1),
      componentId: z.string().min(1),
      component: z.string().min(1),
      props: z.array(z.object({
        name: z.string().min(1),
        value: uiResolvedExpressionSchema,
        text: z.literal(true).optional(),
      }).strict()),
      slots: z.array(z.object({
        name: z.string().min(1),
        children: z.array(uiNodeSchema),
      }).strict()),
      children: z.array(uiNodeSchema),
      variants: z.array(z.string().min(1)),
      ...uiSemanticsSchema,
    }).strict().superRefine((component, context) => {
      const unique = (values: readonly string[], path: "props" | "slots" | "variants", label: string) => {
        const seen = new Set<string>();
        values.forEach((value, index) => {
          if (seen.has(value)) context.addIssue({ code: z.ZodIssueCode.custom, path: [path, index], message: `Duplicate component ${label} ${value}` });
          seen.add(value);
        });
      };
      unique(component.props.map((prop) => prop.name), "props", "prop");
      unique(component.slots.map((slot) => slot.name), "slots", "slot");
      unique(component.variants, "variants", "variant");
    }),
    z.object({
      kind: z.literal("slot"),
      name: z.string().min(1),
      fallback: z.array(uiNodeSchema),
      ...uiSemanticsSchema,
    }).strict(),
  ]),
);

export interface UiSurface {
  id: string;
  name: string;
  kind: "component" | "view";
  roots: Array<{
    name: string;
    source: "prop" | "data" | "state" | "session" | "route";
  }>;
  nodes: UiNode[];
}

export interface UiThemeToken {
  id: string;
  name: string;
  role: string;
  category: "color" | "spacing" | "radius" | "typography" | "duration" | "number";
  values: Array<{ mode: string; value: string | number }>;
}

export interface UiTheme {
  id: string;
  name: string;
  modes: string[];
  tokens: UiThemeToken[];
}

/** A style value with its token already resolved, so hosts need no graph. */
export type UiStyleValue =
  | {
      kind: "token";
      tokenId: string;
      role: string;
      category: UiThemeToken["category"];
    }
  | { kind: "literal"; value: string | number };

export interface UiStyleDeclaration {
  property: DesignStyleProperty;
  value: UiStyleValue;
}

/** The declared look of one authored variant, identical for every target. */
export interface UiStyle {
  id: string;
  name: string;
  variant: string;
  declarations: UiStyleDeclaration[];
  states: Array<{ state: DesignStyleState; declarations: UiStyleDeclaration[] }>;
  breakpoints: Array<{
    tokenId: string;
    role: string;
    /** The role's last segment, e.g. `tablet` for `viewport.breakpoint.tablet`. */
    breakpoint: string;
    declarations: UiStyleDeclaration[];
  }>;
  /** Looks for the pieces a host draws inside the node; present only when declared. */
  parts?: Array<{ part: DesignStylePart; declarations: UiStyleDeclaration[] }> | undefined;
}

export interface UiIr {
  schemaVersion: 1;
  applicationId: string;
  applicationName: string;
  capabilities: UiCapability[];
  surfaces: UiSurface[];
  themes: UiTheme[];
  /** Present only when the application declares design styles. */
  styles?: UiStyle[] | undefined;
  /** Present only when the application is offered in more than its default language. */
  localization?: UiLocalization | undefined;
}

export interface UiLocalization {
  defaultLocale: string;
  locales: string[];
  /** Per non-default locale: text in the default language -> text in that locale. */
  messages: Record<string, Record<string, string>>;
}

const uiTokenCategorySchema = z.enum(["color", "spacing", "radius", "typography", "duration", "number"]);

const uiStyleDeclarationSchema: z.ZodType<UiStyleDeclaration> = z.object({
  property: designStylePropertySchema,
  value: z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("token"),
      tokenId: z.string().min(1),
      role: z.string().min(1),
      category: uiTokenCategorySchema,
    }).strict(),
    z.object({ kind: z.literal("literal"), value: z.union([z.string(), z.number()]) }).strict(),
  ]),
}).strict().superRefine((declaration, context) => {
  // Hosts splice these values into CSS and native styles, so a UI IR document
  // is only valid if every value already fits the property's closed kind.
  const valueKind = designStylePropertyKinds[declaration.property];
  if (declaration.value.kind === "literal") {
    const problem = designStyleValueProblem(valueKind, declaration.value.value);
    if (problem !== undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ["value", "value"], message: `Style property ${declaration.property} ${problem}` });
  } else if (!designStyleTokenCategories[valueKind].includes(declaration.value.category)) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["value", "category"], message: `Style property ${declaration.property} cannot take a ${declaration.value.category} design token` });
  }
});

export const uiStyleSchema: z.ZodType<UiStyle> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  variant: z.string().min(1),
  declarations: z.array(uiStyleDeclarationSchema),
  states: z.array(z.object({
    state: designStyleStateSchema,
    declarations: z.array(uiStyleDeclarationSchema).min(1),
  }).strict()),
  breakpoints: z.array(z.object({
    tokenId: z.string().min(1),
    role: z.string().min(1),
    breakpoint: z.string().min(1),
    declarations: z.array(uiStyleDeclarationSchema).min(1),
  }).strict()),
  parts: z.array(z.object({
    part: designStylePartSchema,
    declarations: z.array(uiStyleDeclarationSchema).min(1),
  }).strict()).min(1).optional(),
}).strict();

export const uiThemeSchema: z.ZodType<UiTheme> = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  modes: z.array(z.string().min(1)).min(1),
  tokens: z.array(z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    role: z.string().min(1),
    category: z.enum(["color", "spacing", "radius", "typography", "duration", "number"]),
    values: z.array(z.object({
      mode: z.string().min(1),
      value: z.union([z.string(), z.number()]),
    }).strict()).min(1),
  }).strict()),
}).strict().superRefine((theme, context) => {
  const duplicate = (values: readonly string[], path: string, label: string) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) context.addIssue({ code: z.ZodIssueCode.custom, path: [path, index], message: `Duplicate ${label} ${value}` });
      seen.add(value);
    });
  };
  duplicate(theme.modes, "modes", "theme mode");
  duplicate(theme.tokens.map((token) => token.id), "tokens", "theme token id");
  duplicate(theme.tokens.map((token) => token.name), "tokens", "theme token name");
  duplicate(theme.tokens.map((token) => token.role), "tokens", "theme token role");
  const modes = new Set(theme.modes);
  theme.tokens.forEach((token, tokenIndex) => {
    const valueModes = token.values.map((value) => value.mode);
    const seen = new Set<string>();
    valueModes.forEach((mode, valueIndex) => {
      if (seen.has(mode)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["tokens", tokenIndex, "values", valueIndex, "mode"], message: `Duplicate token mode ${mode}` });
      seen.add(mode);
      if (!modes.has(mode)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["tokens", tokenIndex, "values", valueIndex, "mode"], message: `Token mode ${mode} is not declared by theme` });
    });
    theme.modes.forEach((mode) => {
      if (!seen.has(mode)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["tokens", tokenIndex, "values"], message: `Token ${token.role} does not define theme mode ${mode}` });
    });
  });
});

const uiSurfaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["component", "view"]),
  roots: z.array(z.object({
    name: z.string().min(1),
    source: z.enum(["prop", "data", "state", "session", "route"]),
  }).strict()),
  nodes: z.array(uiNodeSchema),
}).strict().superRefine((surface, context) => {
  const roots = new Set<string>();
  surface.roots.forEach((root, index) => {
    if (roots.has(root.name)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["roots", index, "name"], message: `Duplicate UI root ${root.name}` });
    roots.add(root.name);
  });
});

export const uiIrSchema: z.ZodType<UiIr> = z.object({
  schemaVersion: z.literal(1),
  applicationId: z.string().min(1),
  applicationName: z.string().min(1),
  capabilities: z.array(uiCapabilitySchema),
  surfaces: z.array(uiSurfaceSchema),
  themes: z.array(uiThemeSchema),
  styles: z.array(uiStyleSchema).min(1).optional(),
  localization: z.object({
    defaultLocale: z.string().min(1),
    locales: z.array(z.string().min(1)).min(1),
    messages: z.record(z.string().min(1), z.record(z.string().min(1), z.string().min(1))),
  }).strict().optional(),
}).strict().superRefine((ui, context) => {
  const check = (values: readonly string[], path: "capabilities" | "surfaces" | "themes" | "styles", label: string) => {
    const seen = new Set<string>();
    values.forEach((value, index) => {
      if (seen.has(value)) context.addIssue({ code: z.ZodIssueCode.custom, path: [path, index], message: `Duplicate ${label} ${value}` });
      seen.add(value);
    });
  };
  check(ui.capabilities, "capabilities", "UI capability");
  check(ui.surfaces.map((surface) => surface.id), "surfaces", "UI surface id");
  check(ui.surfaces.map((surface) => surface.name), "surfaces", "UI surface name");
  check(ui.themes.map((theme) => theme.id), "themes", "UI theme id");
  check(ui.themes.map((theme) => theme.name), "themes", "UI theme name");
  check((ui.styles ?? []).map((style) => style.id), "styles", "UI style id");
  check((ui.styles ?? []).map((style) => style.variant), "styles", "UI style variant");
});

export interface UiDiagnostic {
  code: string;
  message: string;
  targetId: string;
}

export interface UiRenderTarget {
  name: string;
  capabilities: readonly UiCapability[];
}

export class UiCapabilityError extends Error {
  constructor(
    readonly target: string,
    readonly missing: readonly UiCapability[],
  ) {
    super(`UI target ${target} is missing capabilities: ${missing.join(", ")}`);
    this.name = "UiCapabilityError";
  }
}

export function assertUiTargetCapabilities(
  uiInput: UiIr,
  target: UiRenderTarget,
): void {
  const ui = uiIrSchema.parse(uiInput);
  const supported = new Set(target.capabilities);
  const missing = ui.capabilities.filter((capability) => !supported.has(capability));
  if (missing.length > 0) throw new UiCapabilityError(target.name, missing);
}

export class UiLoweringError extends Error {
  constructor(readonly diagnostics: readonly UiDiagnostic[]) {
    super(diagnostics.map((diagnostic) =>
      `${diagnostic.code}: ${diagnostic.message}`
    ).join("\n"));
    this.name = "UiLoweringError";
  }
}

function expressionChildren(expression: Expression): Expression[] {
  switch (expression.kind) {
    case "literal":
    case "path": return [];
    case "unary":
    case "aggregate": return [expression.operand];
    case "binary": return [expression.left, expression.right];
    case "call": return expression.arguments;
    case "conditional": return [
      expression.condition,
      expression.whenTrue,
      expression.whenFalse,
    ];
    case "object": return expression.fields.map((field) => field.value);
    case "list": return expression.items;
  }
}

function semanticIntent(
  recipe: UiPresentation["recipe"],
  variant: string,
  accessibility: Pick<UiAccessibility, "role"> & Partial<UiAccessibility>,
  tokenRoles: string[],
  appearance?: RenderAppearance,
  styleId?: string,
): UiSemantics {
  return {
    ...(styleId === undefined ? {} : { styleId }),
    presentation: {
      recipe,
      variant: appearance?.variant ?? variant,
      tone: appearance?.tone ?? (recipe === "control" ? "accent" : "neutral"),
      emphasis: appearance?.emphasis ?? (recipe === "control" ? "high" : "regular"),
      density: appearance?.density ?? (variant === "compact" ? "compact" : "comfortable"),
      tokenRoles,
    },
    accessibility: {
      role: accessibility.role,
      ...(accessibility.label === undefined ? {} : { label: accessibility.label }),
      ...(accessibility.description === undefined
        ? {}
        : { description: accessibility.description }),
      live: accessibility.live ?? "off",
      focus: accessibility.focus ?? "none",
      hidden: accessibility.hidden ?? false,
    },
    interaction: {
      focusable: accessibility.focus !== undefined && accessibility.focus !== "none",
      operable: recipe === "control",
    },
  };
}

export function lowerToUi(applicationInput: ApplicationIr): UiIr {
  const application = applicationIrSchema.parse(applicationInput);
  const nodes = new Map(application.nodes.map((node) => [node.id, node]));
  const applicationRoots = application.nodes.filter((node) => node.kind === "application");
  const root = nodes.get(application.root);
  if (applicationRoots.length !== 1 || root?.kind !== "application") {
    throw new UiLoweringError([{
      code: "UI_APPLICATION_ROOT_MISSING",
      message: "UI lowering requires one application root",
      targetId: "application",
    }]);
  }
  const diagnostics: UiDiagnostic[] = [];
  const capabilities = new Set<UiCapability>([
    "accessibility",
    "reactivity",
    "semantic-styling",
  ]);

  const lowerSurface = (
    owner: Extract<Node, { kind: "component" | "view" }>,
  ): UiSurface => {
    const propRoots = owner.kind === "component"
      ? new Set(owner.props.map((prop) => prop.name))
      : new Set<string>();
    const roots: UiSurface["roots"] = owner.kind === "component"
      ? owner.props.map((prop) => ({ name: prop.name, source: "prop" as const }))
      : application.edges.some(
          (edge) => edge.kind === "binds" && edge.from === owner.id,
        )
        ? [{ name: "data", source: "data" }]
        : [];
    if (
      owner.kind === "component" &&
      application.edges.some((edge) => edge.kind === "ownedBy" && edge.to === owner.id)
    ) roots.push({ name: "state", source: "state" });
    if (application.nodes.some((node) => node.kind === "sessionState")) {
      roots.push({ name: "session", source: "session" });
    }
    if (owner.kind === "view" && viewRouteParameters(owner.id, application).length > 0) {
      roots.push({ name: "route", source: "route" });
    }
    // Further lists the view reads are data roots under their own names.
    const namedData = new Set(owner.kind === "view" ? (owner.additionalData ?? []).map((more) => more.name) : []);
    for (const name of namedData) roots.push({ name, source: "data" });

    const resolveExpression = (
      value: Expression,
      lexical: ReadonlySet<string>,
    ): UiResolvedExpression => {
      const dependencies: UiExpressionDependency[] = [];
      const visit = (expression: Expression): void => {
        if (expression.kind === "path") {
          const source = expression.target.kind === "local" && lexical.has(expression.target.name)
            ? "repeat"
            : expression.target.kind === "prop" && propRoots.has(expression.target.name)
              ? "prop"
              : expression.target.kind === "state"
                ? "state"
                : expression.target.kind === "session"
                  ? "session"
                  : expression.target.kind === "builtin" && (expression.target.name === "data" || namedData.has(expression.target.name))
                    ? "data"
                    : expression.target.kind === "builtin" && expression.target.name === "route" && owner.kind === "view"
                      ? "route"
                      : undefined;
          if (!source) {
            diagnostics.push({
              code: "UI_UNRESOLVED_EXPRESSION_ROOT",
              message: `${owner.kind} ${owner.name} cannot resolve UI root ${expression.root}`,
              targetId: owner.id,
            });
          } else {
            dependencies.push({
              kind: "root",
              source,
              root: expression.root,
              path: [...expression.segments],
            });
          }
        } else if (expression.kind === "call" && callableName(expression.callee).startsWith("actionState.")) {
          const callee = callableName(expression.callee);
          const [, actionName, member] = callee.split(".");
          const action = application.nodes.find(
            (node) => node.kind === "action" && node.name === actionName,
          );
          if (!action || !member || !["status", "pending", "pendingCount", "error"].includes(member)) {
            diagnostics.push({
              code: "UI_UNRESOLVED_ACTION_STATE",
              message: `${owner.kind} ${owner.name} cannot resolve ${callee}`,
              targetId: owner.id,
            });
          } else {
            dependencies.push({
              kind: "actionState",
              actionId: action.id,
              action: action.name,
              member: member as "status" | "pending" | "pendingCount" | "error",
            });
            capabilities.add("actions");
          }
        }
        expressionChildren(expression).forEach(visit);
      };
      visit(value);
      const unique = new Map(
        dependencies.map((dependency) => [JSON.stringify(dependency), dependency]),
      );
      return { value, dependencies: [...unique.values()] };
    };

    const lowerTree = (
      tree: readonly RenderNode[],
      lexical: ReadonlySet<string>,
    ): UiNode[] => tree.map((node): UiNode => {
      if (node.kind === "asset") {
        const asset = nodes.get(node.assetId);
        if (asset?.kind !== "designAsset") diagnostics.push({
          code: "UI_UNRESOLVED_DESIGN_ASSET",
          message: `${owner.kind} ${owner.name} cannot resolve design asset ${node.assetId}`,
          targetId: owner.id,
        });
        return {
          kind: "asset",
          assetId: node.assetId,
          assetKind: asset?.kind === "designAsset" ? asset.assetKind : "illustration",
          source: asset?.kind === "designAsset" ? asset.source : "about:blank",
          alt: asset?.kind === "designAsset" ? asset.alt : "",
          ...semanticIntent(
            "text",
            asset?.kind === "designAsset" ? asset.assetKind : "asset",
            { role: "none", label: asset?.kind === "designAsset" ? asset.alt : undefined },
            ["content.foreground", "content.typography"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "image") {
        capabilities.add("images");
        return {
          kind: "image",
          source: resolveExpression(node.source, lexical),
          alt: resolveExpression(node.alt, lexical),
          ...(node.width === undefined ? {} : { width: node.width }),
          ...(node.height === undefined ? {} : { height: node.height }),
          ...(node.aspectRatio === undefined ? {} : { aspectRatio: node.aspectRatio }),
          fit: node.fit,
          ...semanticIntent(
            "image",
            "image",
            { role: "image", label: "Image" },
            ["content.foreground"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "text") {
        const value = resolveExpression(node.value, lexical);
        const announcesStatus = value.dependencies.some(
          (dependency) => dependency.kind === "actionState",
        );
        return {
          kind: "text",
          value,
          ...(node.format === undefined ? {} : { format: { ...node.format } }),
          ...semanticIntent(
            "text",
            announcesStatus ? "status" : "body",
            {
              role: announcesStatus ? "status" : "text",
              live: announcesStatus ? "polite" : "off",
            },
            ["content.foreground", "content.typography"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "button") {
        const feedback = {
          ...(node.disabledWhen === undefined ? {} : { disabled: resolveExpression(node.disabledWhen, lexical) }),
        };
        if (node.handler.kind === "dispatch") {
          const action = nodes.get(node.handler.actionId);
          capabilities.add("actions");
          if (action?.kind !== "action") {
            diagnostics.push({
              code: "UI_UNRESOLVED_ACTION",
              message: `${owner.kind} ${owner.name} cannot resolve action ${node.handler.actionId}`,
              targetId: owner.id,
            });
          }
          return {
            kind: "control",
            label: node.label,
            ...feedback,
            handler: {
              kind: "action",
              actionId: node.handler.actionId,
              action: action?.kind === "action" ? action.name : "UnknownAction",
              input: (node.handler.arguments ?? []).map((argument) => ({
                name: argument.name,
                value: resolveExpression(argument.value, lexical),
              })),
            },
            ...semanticIntent(
              "control",
              "primary",
              { role: "button", label: node.label, focus: "automatic" },
              ["control.background", "control.foreground", "control.radius", "control.spacing"],
              node.appearance,
              node.identity,
            ),
          };
        }
        if (node.handler.kind === "set") {
          return {
            kind: "control",
            label: node.label,
            ...feedback,
            handler: {
              kind: "state",
              stateId: node.handler.stateId,
              field: node.handler.field,
              value: resolveExpression(node.handler.value, lexical),
            },
            ...semanticIntent(
              "control",
              "secondary",
              { role: "button", label: node.label, focus: "automatic" },
              ["control.background", "control.foreground", "control.radius", "control.spacing"],
              node.appearance,
              node.identity,
            ),
          };
        }
        if (node.handler.kind === "locale") {
          return {
            kind: "control",
            label: node.label,
            ...feedback,
            handler: { kind: "locale", locale: node.handler.locale },
            ...semanticIntent(
              "control",
              "secondary",
              { role: "button", label: node.label, focus: "automatic" },
              ["control.background", "control.foreground", "control.radius", "control.spacing"],
              node.appearance,
              node.identity,
            ),
          };
        }
        capabilities.add("navigation");
        return {
          kind: "control",
          label: node.label,
          ...feedback,
          handler: {
            kind: "navigation",
            route: node.handler.route,
            arguments: node.handler.arguments.map((argument) => ({
              name: argument.name,
              value: resolveExpression(argument.value, lexical),
            })),
          },
          ...semanticIntent(
            "control",
            "link",
            { role: "link", label: node.label, focus: "automatic" },
            ["link.foreground", "focus.ring"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "input") {
        capabilities.add("forms");
        const state = nodes.get(node.stateId);
        const field = state?.kind === "localState"
          ? state.fields.find((candidate) => candidate.name === node.field)
          : undefined;
        const primitive = field?.valueType.kind === "primitive" ? field.valueType.name : undefined;
        if (!field || !["string", "integer", "decimal", "boolean"].includes(primitive ?? "")) {
          diagnostics.push({
            code: "UI_INPUT_FIELD_UNRESOLVED",
            message: `${owner.kind} ${owner.name} cannot type into ${node.stateId}.${node.field}`,
            targetId: owner.id,
          });
        }
        return {
          kind: "input",
          stateId: node.stateId,
          field: node.field,
          inputType: primitive === "integer" || primitive === "decimal" || primitive === "boolean" ? primitive : "text",
          value: resolveExpression({
            kind: "path",
            root: "state",
            segments: [node.field],
            target: { kind: "state", name: "state", stateId: node.stateId },
          }, lexical),
          ...(node.label === undefined ? {} : { label: node.label }),
          ...(node.placeholder === undefined ? {} : { placeholder: node.placeholder }),
          ...semanticIntent(
            "control",
            "input",
            { role: "none", ...(node.label === undefined ? {} : { label: node.label }), focus: "automatic" },
            ["control.radius", "control.spacing"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "form") {
        capabilities.add("actions");
        capabilities.add("forms");
        if (node.fields.some((field) => field.input === "upload")) capabilities.add("asset-upload");
        const action = nodes.get(node.actionId);
        if (action?.kind !== "action") diagnostics.push({
          code: "UI_UNRESOLVED_FORM_ACTION",
          message: `${owner.kind} ${owner.name} cannot resolve form action ${node.actionId}`,
          targetId: owner.id,
        });
        return {
          kind: "form",
          formId: node.id,
          ...(node.title === undefined ? {} : { title: node.title }),
          actionId: node.actionId,
          action: action?.kind === "action" ? action.name : "UnknownAction",
          ...(node.arguments === undefined ? {} : {
            arguments: node.arguments.map((argument) => ({ name: argument.name, value: resolveExpression(argument.value, lexical) })),
          }),
          fields: node.fields.map((field) => {
            const asset = field.assetId === undefined ? undefined : nodes.get(field.assetId);
            if (field.input === "upload" && asset?.kind !== "asset") diagnostics.push({
              code: "UI_UNRESOLVED_FORM_ASSET",
              message: `${owner.kind} ${owner.name} cannot resolve upload asset ${field.assetId ?? "(missing)"}`,
              targetId: owner.id,
            });
            return {
              name: field.name,
              label: field.label,
              input: field.input,
              required: field.required,
              ...(field.currency === undefined ? {} : { currency: field.currency }),
              ...(field.placeholder === undefined ? {} : { placeholder: field.placeholder }),
              ...(field.initial === undefined ? {} : { initial: resolveExpression(field.initial, lexical) }),
              options: [...field.options],
              ...(asset?.kind === "asset" ? {
                upload: {
                  assetId: asset.id,
                  asset: asset.name,
                  mediaTypes: [...asset.mediaTypes],
                  maximumBytes: asset.maximumBytes,
                },
              } : {}),
              ...(field.lookup === undefined ? {} : {
                lookup: { ...field.lookup, source: resolveExpression(field.lookup.source, lexical) },
              }),
            };
          }),
          submitLabel: node.submitLabel,
          ...semanticIntent(
            "control",
            "form",
            { role: "group", label: node.title ?? node.submitLabel },
            ["control.background", "control.foreground", "control.radius", "control.spacing"],
            node.appearance,
            node.identity,
          ),
        };
      }
      if (node.kind === "conditional") {
        capabilities.add("conditionals");
        return {
          kind: "conditional",
          condition: resolveExpression(node.condition, lexical),
          branches: [
            lowerTree(node.children, lexical),
            lowerTree(node.alternate, lexical),
          ],
          ...semanticIntent(
            "layout",
            "conditional",
            { role: "group" },
            ["layout.spacing"],
            undefined,
            node.identity,
          ),
        };
      }
      if (node.kind === "repeat") {
        capabilities.add("repetition");
        const childScope = new Set(lexical);
        childScope.add(node.item);
        return {
          kind: "repeat",
          source: resolveExpression(node.collection, lexical),
          item: node.item,
          body: lowerTree(node.children, childScope),
          boundaries: {
            loading: lowerTree(node.loading, lexical),
            empty: lowerTree(node.empty, lexical),
            error: lowerTree(node.error, lexical),
            ...(node.retryLabel === undefined
              ? {}
              : {
                  retry: {
                    label: node.retryLabel,
                    ...semanticIntent(
                      "control",
                      "retry",
                      { role: "button", label: node.retryLabel, focus: "automatic" },
                      [
                        "control.background",
                        "control.foreground",
                        "control.radius",
                        "control.spacing",
                        "focus.ring",
                      ],
                    ),
                  },
                }),
          },
          ...semanticIntent(
            "collection",
            "list",
            { role: "list" },
            ["collection.spacing"],
            undefined,
            node.identity,
          ),
        };
      }
      if (node.kind === "gesture") {
        const settleToken = node.durationTokenId === undefined ? undefined : nodes.get(node.durationTokenId);
        const releases: UiGestureRelease[] = (node.releases ?? []).map((release) => {
          const releaseAction = nodes.get(release.actionId);
          return {
            source: release.source,
            operator: release.operator,
            threshold: release.threshold,
            actionId: release.actionId,
            action: releaseAction?.kind === "action" ? releaseAction.name : "UnknownAction",
            arguments: release.arguments.map((argument) => {
              if (argument.value.kind === "path" && argument.value.segments.length === 0 && ["offsetX", "offsetY", "velocityX", "velocityY"].includes(argument.value.root)) {
                return { name: argument.name, source: argument.value.root as "offsetX" | "offsetY" | "velocityX" | "velocityY" };
              }
              if (argument.value.kind === "literal") return { name: argument.name, value: argument.value.value };
              // Anything else is read from the render scope, like a button's arguments.
              return { name: argument.name, expression: resolveExpression(argument.value, lexical) };
            }),
          };
        });
        const semantics = semanticIntent(
          "layout",
          node.gesture,
          { role: "group" },
          ["layout.spacing"],
          undefined,
          node.identity,
        );
        return {
          kind: "container",
          layout: { kind: "overlay" },
          children: lowerTree(node.children, lexical),
          ...semantics,
          interaction: {
            ...semantics.interaction,
            operable: true,
            gesture: {
              kind: node.gesture,
              assignments: node.assignments.map((assignment) => ({ ...assignment })),
              ...(node.threshold === undefined ? {} : { threshold: node.threshold }),
              ...(node.springTokenId === undefined ? {} : { springTokenId: node.springTokenId }),
              ...(node.durationTokenId === undefined ? {} : { durationTokenId: node.durationTokenId }),
              ...(node.follow === undefined ? {} : {
                follow: {
                  axes: node.follow,
                  ...(settleToken?.kind === "designToken" ? { settleRole: settleToken.role } : {}),
                },
              }),
              ...(releases.length === 0 ? {} : { releases }),
            },
          },
        };
      }
      if (node.kind === "componentInstance") {
        capabilities.add("components");
        if (node.slots.length > 0) capabilities.add("slots");
        const component = nodes.get(node.componentId);
        if (component?.kind !== "component") {
          diagnostics.push({
            code: "UI_UNRESOLVED_COMPONENT",
            message: `${owner.kind} ${owner.name} cannot resolve component ${node.componentId}`,
            targetId: owner.id,
          });
        }
        return {
          kind: "component",
          instanceId: node.id,
          componentId: node.componentId,
          component: component?.kind === "component" ? component.name : "UnknownComponent",
          props: node.bindings.map((binding) => ({
            name: binding.prop,
            value: resolveExpression(binding.value, lexical),
            ...(component?.kind === "component" && component.props.some((prop) => prop.name === binding.prop && isTextType(prop.valueType))
              ? { text: true as const }
              : {}),
          })),
          slots: node.slots.map((slot) => ({
            name: slot.slot,
            children: lowerTree(slot.children, lexical),
          })),
          children: lowerTree(node.children, lexical),
          variants: [...node.variants],
          ...semanticIntent(
            "component",
            node.variants[0] ?? "default",
            { role: "group" },
            ["component.background", "component.foreground", "component.radius"],
            undefined,
            node.identity,
          ),
        };
      }
      if (node.kind === "slot") {
        capabilities.add("slots");
        return {
          kind: "slot",
          name: node.name,
          fallback: lowerTree(node.fallback, lexical),
          ...semanticIntent(
            "slot",
            "default",
            { role: "region", label: node.name },
            ["slot.spacing"],
            undefined,
            node.identity,
          ),
        };
      }
      const layout: Extract<UiNode, { kind: "container" }>["layout"] =
        node.kind === "stack"
          ? {
              kind: "flex",
              direction: node.direction,
              ...(node.gap !== undefined ? { gap: node.gap } : {}),
              ...(node.padding !== undefined ? { padding: node.padding } : {}),
              ...(node.alignment !== undefined ? { alignment: node.alignment } : {}),
            }
          : node.kind === "grid"
            ? {
                kind: "grid",
                columns: node.columns,
                ...(node.gap !== undefined ? { gap: node.gap } : {}),
                responsiveColumns: [...node.responsiveColumns],
              }
            : node.kind === "split"
              ? { kind: "split", ...(node.ratio !== undefined ? { ratio: node.ratio } : {}) }
              : node.kind === "overlay"
                ? { kind: "overlay" }
                : { kind: "scroll", axis: node.axis };
      capabilities.add(
        layout.kind === "flex"
          ? "flex-layout"
          : layout.kind === "grid"
            ? "grid-layout"
            : layout.kind === "overlay"
              ? "overlay-layout"
              : layout.kind === "scroll"
                ? "scroll-layout"
                : "split-layout",
      );
      return {
        kind: "container",
        layout,
        children: lowerTree(node.children, lexical),
        ...semanticIntent(
          "layout",
          layout.kind,
          { role: "group" },
          ["layout.spacing"],
          node.kind === "stack" ? node.appearance : undefined,
          node.identity,
        ),
      };
    });

    return {
      id: owner.id,
      name: owner.name,
      kind: owner.kind,
      roots,
      nodes: lowerTree(owner.renderTree, new Set()),
    };
  };

  const surfaces = application.nodes
    .filter((node): node is Extract<Node, { kind: "component" | "view" }> =>
      node.kind === "component" || node.kind === "view"
    )
    .map(lowerSurface);
  const designTokens = application.nodes.filter(
    (node) => node.kind === "designToken",
  );
  const themes: UiTheme[] = designTokens.length === 0
    ? []
    : [{
        id: `${root.id}.theme`,
        name: `${root.name}Theme`,
        modes: [...new Set(designTokens.flatMap(
          (token) => token.values.map((value) => value.mode),
        ))].sort(),
        tokens: [...designTokens].sort((left, right) =>
          left.role.localeCompare(right.role)
        ).map((token) => ({
          id: token.id,
          name: token.name,
          role: token.role,
          category: token.category,
          values: [...token.values].sort((left, right) =>
            left.mode.localeCompare(right.mode)
          ),
        })),
      }];
  const lowerStyleDeclarations = (
    styleId: string,
    declarations: Extract<Node, { kind: "designStyle" }>["declarations"],
  ): UiStyleDeclaration[] => declarations.flatMap((declaration): UiStyleDeclaration[] => {
    if (declaration.value.kind === "literal") return [{ property: declaration.property, value: declaration.value }];
    const token = nodes.get(declaration.value.tokenId);
    if (token?.kind !== "designToken") {
      diagnostics.push({
        code: "UI_STYLE_TOKEN_MISSING",
        message: `Design style ${styleId} references unknown design token ${declaration.value.tokenId}`,
        targetId: styleId,
      });
      return [];
    }
    return [{
      property: declaration.property,
      value: { kind: "token", tokenId: token.id, role: token.role, category: token.category },
    }];
  });
  // A style without a variant is only a base for others to extend. The rest
  // arrive with their extends chain already folded in, so hosts see one look.
  const styles: UiStyle[] = application.nodes
    .filter((node): node is Extract<Node, { kind: "designStyle" }> & { variant: string } =>
      node.kind === "designStyle" && node.variant !== undefined)
    .sort((left, right) => left.variant.localeCompare(right.variant))
    .map((node) => ({ node, style: resolveDesignStyle(node, (id) => nodes.get(id)) }))
    .map(({ node, style }) => ({
      id: node.id,
      name: node.name,
      variant: node.variant,
      declarations: lowerStyleDeclarations(node.id, style.declarations),
      states: style.states.map((state) => ({
        state: state.state,
        declarations: lowerStyleDeclarations(node.id, state.declarations),
      })),
      ...(style.parts.length === 0 ? {} : {
        parts: style.parts.map((part) => ({
          part: part.part,
          declarations: lowerStyleDeclarations(node.id, part.declarations),
        })),
      }),
      breakpoints: style.breakpoints.flatMap((breakpoint) => {
        const token = nodes.get(breakpoint.tokenId);
        if (token?.kind !== "designToken" || !token.role.startsWith("viewport.breakpoint.")) {
          diagnostics.push({
            code: "UI_STYLE_BREAKPOINT_MISSING",
            message: `Design style ${node.id} references unknown breakpoint token ${breakpoint.tokenId}`,
            targetId: node.id,
          });
          return [];
        }
        return [{
          tokenId: token.id,
          role: token.role,
          breakpoint: token.role.slice("viewport.breakpoint.".length),
          declarations: lowerStyleDeclarations(node.id, breakpoint.declarations),
        }];
      }),
    }));
  // `contentAlign` places content inside a text or a control. A stack already
  // owns the placement of its children, and would silently ignore it.
  const contentAligned = new Map(styles.filter((style) =>
    [style.declarations, ...style.states.map((state) => state.declarations), ...style.breakpoints.map((entry) => entry.declarations)]
      .some((declarations) => declarations.some((declaration) => declaration.property === "contentAlign"))
  ).map((style) => [style.variant, style]));
  if (contentAligned.size > 0) {
    const reported = new Set<string>();
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(visit); return; }
      if (value === null || typeof value !== "object") return;
      const node = value as { kind?: unknown; presentation?: { variant?: unknown } };
      const variant = node.presentation?.variant;
      if (node.kind === "container" && typeof variant === "string" && !reported.has(variant)) {
        const style = contentAligned.get(variant);
        if (style) {
          reported.add(variant);
          diagnostics.push({
            code: "UI_STYLE_CONTENT_ALIGN_ON_CONTAINER",
            message: `Design style ${style.name} sets contentAlign, but "${variant}" styles a stack or grid; place its children with the stack's own align instead`,
            targetId: style.id,
          });
        }
      }
      Object.values(value).forEach(visit);
    };
    visit(surfaces);
  }
  if (diagnostics.length > 0) throw new UiLoweringError(diagnostics);
  const localization = applicationLocalization(application);
  return uiIrSchema.parse({
    schemaVersion: 1,
    applicationId: root.id,
    applicationName: root.name,
    capabilities: [...capabilities].sort(),
    surfaces,
    themes,
    ...(styles.length === 0 ? {} : { styles }),
    ...(localization === undefined ? {} : { localization }),
  });
}

export function parseUiIr(input: unknown): UiIr {
  return uiIrSchema.parse(input);
}

export function serializeUiIr(ui: UiIr): string {
  return `${JSON.stringify(uiIrSchema.parse(ui), null, 2)}\n`;
}
