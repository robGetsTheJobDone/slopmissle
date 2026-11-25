import { z } from "zod";
import type {
  RuntimeReactiveViewModel,
  RuntimeViewModelNode,
  RuntimeViewModelSnapshot,
} from "@slopmissle/runtime";
import {
  uiAccessibilitySchema,
  uiCapabilitySchema,
  uiInteractionSchema,
  uiPresentationSchema,
  type UiAccessibility,
  type UiCapability,
  type UiInteraction,
  type UiNode,
  type UiPresentation,
  type UiSemantics,
  type UiTheme,
} from "@slopmissle/ui";

export type RendererLayout = Extract<UiNode, { kind: "container" }>["layout"];
export type RendererPrimitive = "container" | "text" | "image" | "control" | "form" | "component" | "slot" | "fragment" | "collection";

export type RendererCommand =
  | {
      kind: "action";
      actionId: string;
      action: string;
      input: Record<string, unknown>;
    }
  | {
      kind: "navigation";
      route: string;
      arguments: Record<string, unknown>;
    }
  | {
      kind: "collection";
      collectionId: string;
      operation: "prepend" | "append" | "refresh";
    }
  | {
      kind: "state";
      stateId: string;
      field: string;
      value: unknown;
    }
  /** Switch the language the application is read in. */
  | { kind: "locale"; locale: string };

export type RendererControlCommand = RendererCommand;

const iso4217Currencies = new Set((
  "AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BOV BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD USN UYI UYU UYW UZS VED VES VND VUV WST XAF XAG XAU XBA XBB XBC XBD XCD XCG XDR XOF XPD XPF XPT XSU XTS XUA XXX YER ZAR ZMW ZWG"
).split(" "));

export interface RendererUploadSelection {
  filename: string;
  contentType: string;
  size: number;
  bytes: Blob | Uint8Array;
}

export interface RendererUploadedAsset {
  id: string;
}

export function currencyMinorUnitDigits(currency: string): number {
  const normalized = currency.toUpperCase();
  try {
    const supportedValuesOf = (Intl as typeof Intl & {
      supportedValuesOf?: (key: "currency") => string[];
    }).supportedValuesOf;
    if (supportedValuesOf ? !supportedValuesOf("currency").includes(normalized) : !iso4217Currencies.has(normalized)) {
      throw new Error("unsupported currency");
    }
    return new Intl.NumberFormat("en", { style: "currency", currency: normalized }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    throw new Error(`Unknown ISO currency ${currency}`);
  }
}

export function parseMoneyInputToMinorUnits(value: string, currency: string): number {
  const digits = currencyMinorUnitDigits(currency);
  const pattern = new RegExp(`^-?\\d+(?:\\.\\d{1,${Math.max(digits, 1)}})?$`);
  const text = value.trim();
  if (!pattern.test(text) || digits === 0 && text.includes(".")) {
    throw new Error(`Money value must use at most ${digits} decimal places for ${currency}`);
  }
  const negative = text.startsWith("-");
  const unsigned = negative ? text.slice(1) : text;
  const [whole, fraction = ""] = unsigned.split(".");
  const scale = 10 ** digits;
  const minor = Number(whole) * scale + Number(fraction.padEnd(digits, "0") || "0");
  const result = negative ? -minor : minor;
  if (!Number.isSafeInteger(result)) throw new Error("Money value exceeds the supported range");
  return result === 0 ? 0 : result;
}

/** Writes whole minor units back as the decimal text a person would type. */
export function formatMinorUnitsAsMoneyInput(minorUnits: number, currency: string): string {
  const digits = currencyMinorUnitDigits(currency);
  const negative = minorUnits < 0;
  const unsigned = String(Math.abs(Math.trunc(minorUnits))).padStart(digits + 1, "0");
  const text = digits === 0 ? unsigned : `${unsigned.slice(0, -digits)}.${unsigned.slice(-digits)}`;
  return negative ? `-${text}` : text;
}

/**
 * The text a form field shows for its declared initial value. Money becomes
 * decimal text in its currency; a timestamp becomes the local date and time
 * an HTML datetime-local input accepts when `temporal` is "local".
 */
export function formFieldInitialText(
  field: { input: string; currency?: string | undefined; initial?: string | number | boolean | undefined },
  temporal: "local" | "iso" = "iso",
): string {
  const initial = field.initial;
  if (initial === undefined || typeof initial === "boolean") return "";
  if (field.input === "money" && typeof initial === "number" && field.currency) {
    return formatMinorUnitsAsMoneyInput(initial, field.currency);
  }
  if (field.input === "datetime" && temporal === "local" && typeof initial === "string" && !Number.isNaN(Date.parse(initial))) {
    const date = new Date(initial);
    const part = (value: number) => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}T${part(date.getHours())}:${part(date.getMinutes())}`;
  }
  return String(initial);
}

export interface RendererCollectionContinuation {
  collectionId: string;
  loaded: boolean;
  phase: "idle" | "initial" | "prepend" | "append" | "refresh" | "error";
  lastOperation?: "initial" | "prepend" | "append" | "refresh" | undefined;
  strategy?: "offset" | "cursor" | undefined;
  prefetchAheadItems?: number | undefined;
  prefetchBehindItems?: number | undefined;
  window?: {
    maxRetainedItems: number;
    startIndex: number;
    evictedBefore: number;
    evictedAfter: number;
    lastEvictedCount: number;
    lastEvictedEdge?: "start" | "end" | undefined;
  } | undefined;
  restorationAnchor?: RendererCollectionScrollAnchor | undefined;
  freshness?: {
    source: "empty" | "checkpoint" | "network";
    connectivity: "online" | "offline";
    stale: boolean;
  } | undefined;
  reconciliation?: {
    added: number;
    updated: number;
    unchanged: number;
    removed: number;
    retainedRemoved: number;
  } | undefined;
  optimism?: {
    pending: number;
    replaying: boolean;
    queueMode?: "running" | "admission-paused" | "replay-paused" | "draining" |
      "maintenance" | undefined;
    failedMutationId?: string | undefined;
    failureKind?: "retryable" | "conflict" | "permanent" | undefined;
    nextRetryAt?: number | undefined;
    deadLetters?: number | undefined;
    blockedPartitions?: number | undefined;
    inFlightPartitions?: number | undefined;
    admissionAvailable?: number | undefined;
    saturatedPartitions?: number | undefined;
    rejectedAdmissions?: number | undefined;
  } | undefined;
  hasMore: boolean;
  hasPrevious?: boolean | undefined;
  error?: string | undefined;
}

export interface RendererCollectionScrollAnchor {
  collectionId: string;
  itemIdentity: string;
  logicalIndex: number;
}

export interface RendererResolvedScrollAnchor {
  index: number;
  logicalIndex: number;
}

export interface RendererNodeIdentity {
  nodeId?: string | undefined;
}

export type RendererPlanNode =
  | ({
      kind: "container";
      layout: RendererLayout;
      children: RendererPlanNode[];
    } & UiSemantics & RendererNodeIdentity)
  | ({ kind: "text"; value: string | number | boolean | null } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "image";
      source: string;
      alt: string;
      width?: number | undefined;
      height?: number | undefined;
      aspectRatio?: number | undefined;
      fit: "cover" | "contain" | "fill" | "none";
    } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "asset";
      assetId: string;
      assetKind: "logo" | "icon" | "illustration" | "font" | "texture";
      source: string;
      alt: string;
    } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "input";
      stateId: string;
      field: string;
      inputType: "text" | "integer" | "decimal" | "boolean";
      value: string | number | boolean | null;
      label?: string | undefined;
      placeholder?: string | undefined;
    } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "form";
      formId: string;
      title?: string | undefined;
      actionId: string;
      action: string;
      fixedInput?: Record<string, unknown> | undefined;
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
        initial?: string | number | boolean | undefined;
        options: string[];
        choices?: Array<{ value: string; label: string; searchText: string }> | undefined;
      }>;
      submitLabel: string;
    } & UiSemantics & RendererNodeIdentity)
  | ({ kind: "control"; label: string; command: RendererControlCommand } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "component";
      instanceId: string;
      componentId: string;
      props: Record<string, unknown>;
      slots: Array<{ name: string; children: RendererPlanNode[] }>;
      children: RendererPlanNode[];
      variants: string[];
    } & UiSemantics & RendererNodeIdentity)
  | ({ kind: "slot"; name: string; fallback: RendererPlanNode[] } & UiSemantics & RendererNodeIdentity)
  | ({ kind: "fragment"; identity: string; children: RendererPlanNode[] } & UiSemantics & RendererNodeIdentity)
  | ({
      kind: "collection";
      identity: string;
      items: Array<{
        index: number;
        identity: string;
        stableIdentity: boolean;
        children: RendererPlanNode[];
      }>;
      continuation?: RendererCollectionContinuation | undefined;
      boundary?: {
        kind: "loading" | "empty" | "error";
        children: RendererPlanNode[];
      } | undefined;
    } & UiSemantics & RendererNodeIdentity);

export interface RendererPlan {
  schemaVersion: 1;
  surfaceId: string;
  surfaceName: string;
  revision: number;
  capabilities: UiCapability[];
  nodes: RendererPlanNode[];
}

const rendererLayoutSchema = z.discriminatedUnion("kind", [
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
]);

const rendererCommandSchema: z.ZodType<RendererControlCommand> = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("action"),
    actionId: z.string().min(1),
    action: z.string().min(1),
    input: z.record(z.string(), z.unknown()),
  }).strict(),
  z.object({
    kind: z.literal("navigation"),
    route: z.string().min(1),
    arguments: z.record(z.string(), z.unknown()),
  }).strict(),
  z.object({
    kind: z.literal("collection"),
    collectionId: z.string().min(1),
    operation: z.enum(["prepend", "append", "refresh"]),
  }).strict(),
  z.object({
    kind: z.literal("state"),
    stateId: z.string().min(1),
    field: z.string().min(1),
    value: z.unknown(),
  }).strict(),
  z.object({ kind: z.literal("locale"), locale: z.string().min(1) }).strict(),
]);

const rendererSemanticsSchema = {
  nodeId: z.string().min(1).optional(),
  styleId: z.string().min(1).optional(),
  presentation: uiPresentationSchema,
  accessibility: uiAccessibilitySchema,
  interaction: uiInteractionSchema,
};

export const rendererPlanNodeSchema: z.ZodType<RendererPlanNode> = z.lazy(() =>
  z.discriminatedUnion("kind", [
    z.object({
      kind: z.literal("container"),
      layout: rendererLayoutSchema,
      children: z.array(rendererPlanNodeSchema),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("text"),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("image"),
      source: z.string(),
      alt: z.string(),
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      aspectRatio: z.number().positive().optional(),
      fit: z.enum(["cover", "contain", "fill", "none"]),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("asset"),
      assetId: z.string().min(1),
      assetKind: z.enum(["logo", "icon", "illustration", "font", "texture"]),
      source: z.string().min(1),
      alt: z.string(),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("input"),
      stateId: z.string().min(1),
      field: z.string().min(1),
      inputType: z.enum(["text", "integer", "decimal", "boolean"]),
      value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
      label: z.string().min(1).optional(),
      placeholder: z.string().min(1).optional(),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("form"),
      formId: z.string().min(1),
      title: z.string().min(1).optional(),
      actionId: z.string().min(1),
      action: z.string().min(1),
      fixedInput: z.record(z.string(), z.unknown()).optional(),
      fields: z.array(z.object({
        name: z.string().min(1), label: z.string().min(1),
        input: z.enum(["text", "integer", "money", "boolean", "enum", "lookup", "upload", "date", "time", "datetime"]), required: z.boolean(),
        currency: z.string().length(3).optional(),
        upload: z.object({
          assetId: z.string().min(1), asset: z.string().min(1),
          mediaTypes: z.array(z.string().min(1)).min(1), maximumBytes: z.number().int().positive(),
        }).strict().optional(),
        placeholder: z.string().min(1).optional(), options: z.array(z.string().min(1)).default([]),
        initial: z.union([z.string(), z.number(), z.boolean()]).optional(),
        choices: z.array(z.object({ value: z.string(), label: z.string(), searchText: z.string() }).strict()).optional(),
      }).strict()).min(1),
      submitLabel: z.string().min(1),
      ...rendererSemanticsSchema,
    }).strict().superRefine((form, context) => {
      const names = new Set<string>();
      form.fields.forEach((field, index) => {
        if (names.has(field.name)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields", index, "name"], message: `Duplicate form field name ${field.name}` });
        names.add(field.name);
        if (field.input === "upload" && field.upload === undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields", index, "upload"], message: "Upload fields require upload metadata" });
        if (field.input !== "upload" && field.upload !== undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields", index, "upload"], message: "Only upload fields may declare upload metadata" });
        if (field.input === "money" && field.currency === undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields", index, "currency"], message: "Money fields require a currency" });
        if (field.input !== "money" && field.currency !== undefined) context.addIssue({ code: z.ZodIssueCode.custom, path: ["fields", index, "currency"], message: "Only money fields may declare a currency" });
      });
    }),
    z.object({
      kind: z.literal("control"),
      label: z.string(),
      command: rendererCommandSchema,
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("component"),
      instanceId: z.string().min(1),
      componentId: z.string().min(1),
      props: z.record(z.string(), z.unknown()),
      slots: z.array(z.object({
        name: z.string().min(1),
        children: z.array(rendererPlanNodeSchema),
      }).strict()),
      children: z.array(rendererPlanNodeSchema),
      variants: z.array(z.string().min(1)),
      ...rendererSemanticsSchema,
    }).strict().superRefine((component, context) => {
      const slotNames = new Set<string>();
      component.slots.forEach((slot, index) => {
        if (slotNames.has(slot.name)) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["slots", index, "name"],
          message: `Duplicate component slot name ${slot.name}`,
        });
        slotNames.add(slot.name);
      });
      const variants = new Set<string>();
      component.variants.forEach((variant, index) => {
        if (variants.has(variant)) context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["variants", index],
          message: `Duplicate component variant ${variant}`,
        });
        variants.add(variant);
      });
    }),
    z.object({
      kind: z.literal("slot"),
      name: z.string().min(1),
      fallback: z.array(rendererPlanNodeSchema),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("fragment"),
      identity: z.string().min(1),
      children: z.array(rendererPlanNodeSchema),
      ...rendererSemanticsSchema,
    }).strict(),
    z.object({
      kind: z.literal("collection"),
      identity: z.string().min(1),
      items: z.array(z.object({
        index: z.number().int().nonnegative(),
        identity: z.string().min(1),
        stableIdentity: z.boolean(),
        children: z.array(rendererPlanNodeSchema),
      }).strict()),
      continuation: z.object({
        collectionId: z.string().min(1),
        loaded: z.boolean(),
        phase: z.enum(["idle", "initial", "prepend", "append", "refresh", "error"]),
        lastOperation: z.enum(["initial", "prepend", "append", "refresh"]).optional(),
        strategy: z.enum(["offset", "cursor"]).optional(),
        prefetchAheadItems: z.number().int().nonnegative().optional(),
        prefetchBehindItems: z.number().int().nonnegative().optional(),
        window: z.object({
          maxRetainedItems: z.number().int().positive(),
          startIndex: z.number().int(),
          evictedBefore: z.number().int().nonnegative(),
          evictedAfter: z.number().int().nonnegative(),
          lastEvictedCount: z.number().int().nonnegative(),
          lastEvictedEdge: z.enum(["start", "end"]).optional(),
        }).strict().optional(),
        restorationAnchor: z.object({
          collectionId: z.string().min(1),
          itemIdentity: z.string().min(1),
          logicalIndex: z.number().int(),
        }).strict().optional(),
        freshness: z.object({
          source: z.enum(["empty", "checkpoint", "network"]),
          connectivity: z.enum(["online", "offline"]),
          stale: z.boolean(),
        }).strict().optional(),
        reconciliation: z.object({
          added: z.number().int().nonnegative(),
          updated: z.number().int().nonnegative(),
          unchanged: z.number().int().nonnegative(),
          removed: z.number().int().nonnegative(),
          retainedRemoved: z.number().int().nonnegative(),
        }).strict().optional(),
        optimism: z.object({
          pending: z.number().int().nonnegative(),
          replaying: z.boolean(),
          queueMode: z.enum([
            "running",
            "admission-paused",
            "replay-paused",
            "draining",
            "maintenance",
          ]).optional(),
          failedMutationId: z.string().min(1).optional(),
          failureKind: z.enum(["retryable", "conflict", "permanent"]).optional(),
          nextRetryAt: z.number().nonnegative().finite().optional(),
          deadLetters: z.number().int().nonnegative().optional(),
          blockedPartitions: z.number().int().nonnegative().optional(),
          inFlightPartitions: z.number().int().nonnegative().optional(),
          admissionAvailable: z.number().int().nonnegative().optional(),
          saturatedPartitions: z.number().int().nonnegative().optional(),
          rejectedAdmissions: z.number().int().nonnegative().optional(),
        }).strict().optional(),
        hasMore: z.boolean(),
        hasPrevious: z.boolean().optional(),
        error: z.string().optional(),
      }).strict().optional(),
      boundary: z.object({
        kind: z.enum(["loading", "empty", "error"]),
        children: z.array(rendererPlanNodeSchema),
      }).strict().optional(),
      ...rendererSemanticsSchema,
    }).strict().superRefine((collection, context) => {
      const identities = new Set<string>();
      collection.items.forEach((item, index) => {
        if (identities.has(item.identity)) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["items", index, "identity"],
            message: `Duplicate collection item identity ${item.identity}`,
          });
        }
        identities.add(item.identity);
      });
      const window = collection.continuation?.window;
      if (collection.continuation?.restorationAnchor !== undefined &&
        collection.continuation.restorationAnchor.collectionId !== collection.continuation.collectionId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["continuation", "restorationAnchor", "collectionId"],
          message: `Collection restoration anchor ${collection.continuation.restorationAnchor.collectionId} does not match ${collection.continuation.collectionId}`,
        });
      }
      if (window !== undefined && collection.items.length > window.maxRetainedItems) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["continuation", "window", "maxRetainedItems"],
          message: "Collection window cannot contain more than maxRetainedItems",
        });
      }
    }),
  ]),
);

export const rendererPlanSchema: z.ZodType<RendererPlan> = z.object({
  schemaVersion: z.literal(1),
  surfaceId: z.string().min(1),
  surfaceName: z.string().min(1),
  revision: z.number().int().nonnegative(),
  capabilities: z.array(uiCapabilitySchema),
  nodes: z.array(rendererPlanNodeSchema),
}).strict().superRefine((plan, context) => {
  const seen = new Set<UiCapability>();
  plan.capabilities.forEach((capability, index) => {
    if (seen.has(capability)) context.addIssue({ code: z.ZodIssueCode.custom, path: ["capabilities", index], message: `Duplicate renderer capability ${capability}` });
    seen.add(capability);
  });
});

export interface RendererPlanOptions {
  surfaceId: string;
  surfaceName: string;
  capabilities: readonly UiCapability[];
}

function lowerRuntimeNodes(
  nodes: readonly RuntimeViewModelNode[],
  path: string,
): RendererPlanNode[] {
  return nodes.map((node, index): RendererPlanNode => {
    const identity = `${path}.${index}`;
    const styleIdentity = node.styleId === undefined ? {} : { styleId: node.styleId };
    switch (node.kind) {
      case "input":
        return {
          kind: "input",
          nodeId: identity,
          ...styleIdentity,
          stateId: node.stateId,
          field: node.field,
          inputType: node.inputType,
          // A field not yet typed into reads as empty, not as missing.
          value: typeof node.value === "string" || typeof node.value === "number" || typeof node.value === "boolean"
            ? node.value
            : null,
          ...(node.label === undefined ? {} : { label: node.label }),
          ...(node.placeholder === undefined ? {} : { placeholder: node.placeholder }),
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "container":
        return {
          kind: "container",
          nodeId: identity,
          ...styleIdentity,
          layout: node.layout,
          children: lowerRuntimeNodes(node.children, `${identity}.children`),
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "text":
        return {
          kind: "text",
          nodeId: identity,
          ...styleIdentity,
          value: node.value,
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "image":
        return {
          kind: "image",
          nodeId: identity,
          ...styleIdentity,
          source: node.source,
          alt: node.alt,
          ...(node.width === undefined ? {} : { width: node.width }),
          ...(node.height === undefined ? {} : { height: node.height }),
          ...(node.aspectRatio === undefined ? {} : { aspectRatio: node.aspectRatio }),
          fit: node.fit,
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "asset":
        return {
          kind: "asset",
          nodeId: identity,
          ...styleIdentity,
          assetId: node.assetId,
          assetKind: node.assetKind,
          source: node.source,
          alt: node.alt,
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "form":
        return {
          kind: "form",
          nodeId: identity,
          ...styleIdentity,
          formId: node.formId,
          ...(node.title === undefined ? {} : { title: node.title }),
          actionId: node.actionId,
          action: node.action,
          ...(node.fixedInput === undefined ? {} : { fixedInput: { ...node.fixedInput } }),
          fields: node.fields.map((field) => ({ ...field })),
          submitLabel: node.submitLabel,
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "button":
        return node.handler.kind === "dispatch"
          ? {
              kind: "control",
              nodeId: identity,
              ...styleIdentity,
              label: node.label,
              command: {
                kind: "action",
                actionId: node.handler.actionId,
                action: node.handler.action,
                input: node.handler.input,
              },
              presentation: node.presentation,
              accessibility: node.accessibility,
              interaction: node.interaction,
            }
          : node.handler.kind === "navigate" ? {
              kind: "control",
              nodeId: identity,
              ...styleIdentity,
              label: node.label,
              command: {
                kind: "navigation",
                route: node.handler.route,
                arguments: node.handler.arguments,
              },
              presentation: node.presentation,
              accessibility: node.accessibility,
              interaction: node.interaction,
            } : node.handler.kind === "state" ? {
              kind: "control",
              nodeId: identity,
              ...styleIdentity,
              label: node.label,
              command: {
                kind: "state",
                stateId: node.handler.stateId,
                field: node.handler.field,
                value: node.handler.value,
              },
              presentation: node.presentation,
              accessibility: node.accessibility,
              interaction: node.interaction,
            } : node.handler.kind === "locale" ? {
              kind: "control",
              nodeId: identity,
              ...styleIdentity,
              label: node.label,
              command: { kind: "locale", locale: node.handler.locale },
              presentation: node.presentation,
              accessibility: node.accessibility,
              interaction: node.interaction,
            } : {
              kind: "control",
              nodeId: identity,
              ...styleIdentity,
              label: node.label,
              command: {
                kind: "collection",
                collectionId: node.handler.collectionId,
                operation: node.handler.operation,
              },
              presentation: node.presentation,
              accessibility: node.accessibility,
              interaction: node.interaction,
            };
      case "conditional":
        return {
          kind: "fragment",
          nodeId: identity,
          ...styleIdentity,
          identity: `${identity}.condition.${node.condition ? "true" : "false"}`,
          children: lowerRuntimeNodes(node.children, `${identity}.condition`),
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "repeat":
        return {
          kind: "collection",
          nodeId: identity,
          ...styleIdentity,
          identity: `${identity}.repeat`,
          items: node.items.map((item) => ({
            index: item.index,
            identity: item.identity,
            stableIdentity: item.stableIdentity,
            children: lowerRuntimeNodes(
              item.children,
              `${identity}.repeat.${item.identity}`,
            ),
          })),
          ...(node.continuation === undefined
            ? {}
            : { continuation: node.continuation }),
          ...(node.boundary === undefined
            ? {}
            : {
                boundary: {
                  kind: node.boundary.kind,
                  children: lowerRuntimeNodes(
                    node.boundary.children,
                    `${identity}.boundary.${node.boundary.kind}`,
                  ),
                },
              }),
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "componentInstance":
        return {
          kind: "component",
          nodeId: identity,
          ...styleIdentity,
          instanceId: node.id,
          componentId: node.componentId,
          props: node.props,
          slots: node.slots.map((slot) => ({
            name: slot.slot,
            children: lowerRuntimeNodes(
              slot.children,
              `${identity}.slot.${slot.slot}`,
            ),
          })),
          children: lowerRuntimeNodes(node.children, `${identity}.children`),
          variants: [...node.variants],
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
      case "slot":
        return {
          kind: "slot",
          nodeId: identity,
          ...styleIdentity,
          name: node.name,
          fallback: lowerRuntimeNodes(node.fallback, `${identity}.fallback`),
          presentation: node.presentation,
          accessibility: node.accessibility,
          interaction: node.interaction,
        };
    }
  });
}

export function createRendererPlan(
  snapshot: RuntimeViewModelSnapshot,
  options: RendererPlanOptions,
): RendererPlan {
  return rendererPlanSchema.parse({
    schemaVersion: 1,
    surfaceId: options.surfaceId,
    surfaceName: options.surfaceName,
    revision: snapshot.revision,
    capabilities: [...new Set(options.capabilities)].sort(),
    nodes: lowerRuntimeNodes(snapshot.tree, options.surfaceId),
  });
}

export function parseRendererPlan(input: unknown): RendererPlan {
  return rendererPlanSchema.parse(input);
}

export function serializeRendererPlan(plan: RendererPlan): string {
  return `${JSON.stringify(rendererPlanSchema.parse(plan), null, 2)}\n`;
}

export interface RendererStyleSelector {
  primitive: RendererPrimitive;
  recipe: string;
  variant: string;
}

export interface RendererStyleTemplateEntry {
  selector: RendererStyleSelector;
  component: string;
  resolvedVariant?: string | undefined;
  tokenBindings: Record<string, string>;
  properties: Record<string, string | number | boolean>;
}

export interface RendererStyleTemplate {
  schemaVersion: 1;
  id: string;
  name: string;
  entries: RendererStyleTemplateEntry[];
}

export interface RendererStyleBinding {
  templateId: string;
  component: string;
  variant: string;
  tokenBindings: Record<string, string>;
  tokenValues: Record<string, string | number>;
  /**
   * The design-token category behind each resolved value. Hosts need it to
   * give a raw number its unit: a spacing or radius of 12 is 12px on the web.
   */
  tokenCategories?: Record<string, string> | undefined;
  properties: Record<string, string | number | boolean>;
}

export interface RendererThemeSelection {
  theme: UiTheme;
  mode: string;
}

const rendererPrimitiveSchema = z.enum([
  "container",
  "text",
  "image",
  "control",
  "form",
  "component",
  "slot",
  "fragment",
  "collection",
]);

export const rendererStyleTemplateSchema: z.ZodType<RendererStyleTemplate> = z.object({
  schemaVersion: z.literal(1),
  id: z.string().min(1),
  name: z.string().min(1),
  entries: z.array(z.object({
    selector: z.object({
      primitive: rendererPrimitiveSchema,
      recipe: z.string().min(1),
      variant: z.string().min(1),
    }).strict(),
    component: z.string().min(1),
    resolvedVariant: z.string().min(1).optional(),
    tokenBindings: z.record(z.string().min(1), z.string().min(1)),
    properties: z.record(
      z.string().min(1),
      z.union([z.string(), z.number(), z.boolean()]),
    ),
  }).strict()).min(1),
}).strict();

export class RendererStyleTemplateError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(issues.join("\n"));
    this.name = "RendererStyleTemplateError";
  }
}

export function createRendererStyleTemplate(
  input: RendererStyleTemplate,
): RendererStyleTemplate {
  const template = rendererStyleTemplateSchema.parse(input);
  const seen = new Set<string>();
  const issues: string[] = [];
  for (const entry of template.entries) {
    const key = [
      entry.selector.primitive,
      entry.selector.recipe,
      entry.selector.variant,
    ].join(":");
    if (seen.has(key)) issues.push(`Duplicate renderer style selector ${key}`);
    seen.add(key);
  }
  if (issues.length > 0) throw new RendererStyleTemplateError(issues);
  return template;
}

function rendererStyleSelectorKey(selector: RendererStyleSelector): string {
  return [selector.primitive, selector.recipe, selector.variant].join(":");
}

export function extendRendererStyleTemplate(
  baseInput: RendererStyleTemplate,
  extension: {
    id: string;
    name: string;
    entries: RendererStyleTemplateEntry[];
  },
): RendererStyleTemplate {
  const base = createRendererStyleTemplate(baseInput);
  const replacements = new Map(
    extension.entries.map((entry) => [rendererStyleSelectorKey(entry.selector), entry]),
  );
  const inherited = base.entries.filter(
    (entry) => !replacements.has(rendererStyleSelectorKey(entry.selector)),
  );
  return createRendererStyleTemplate({
    schemaVersion: 1,
    id: extension.id,
    name: extension.name,
    entries: [...extension.entries, ...inherited],
  });
}

export function serializeRendererStyleTemplate(
  template: RendererStyleTemplate,
): string {
  return `${JSON.stringify(createRendererStyleTemplate(template), null, 2)}\n`;
}

function styleEntryScore(
  entry: RendererStyleTemplateEntry,
  primitive: RendererPrimitive,
  presentation: UiPresentation,
): number {
  if (entry.selector.primitive !== primitive) return -1;
  if (entry.selector.recipe !== "*" && entry.selector.recipe !== presentation.recipe) return -1;
  if (entry.selector.variant !== "*" && entry.selector.variant !== presentation.variant) return -1;
  return (entry.selector.recipe === presentation.recipe ? 2 : 0) +
    (entry.selector.variant === presentation.variant ? 1 : 0);
}

export function resolveRendererStyle(
  templateInput: RendererStyleTemplate,
  primitive: RendererPrimitive,
  presentation: UiPresentation,
  themeSelection?: RendererThemeSelection,
): RendererStyleBinding {
  const template = createRendererStyleTemplate(templateInput);
  const entry = template.entries
    .map((candidate) => ({
      candidate,
      score: styleEntryScore(candidate, primitive, presentation),
    }))
    .filter((candidate) => candidate.score >= 0)
    .sort((left, right) => right.score - left.score)[0]?.candidate;
  if (!entry) {
    throw new RendererStyleTemplateError([
      `Renderer style template ${template.id} has no ${primitive}:${presentation.recipe}:${presentation.variant} recipe`,
    ]);
  }
  const tokenBindings = Object.fromEntries(
    presentation.tokenRoles.map((role) => [role, entry.tokenBindings[role] ?? role]),
  );
  const tokenValues: Record<string, string | number> = {};
  const tokenCategories: Record<string, string> = {};
  if (themeSelection) {
    if (!themeSelection.theme.modes.includes(themeSelection.mode)) {
      throw new RendererStyleTemplateError([
        `Theme ${themeSelection.theme.id} does not define mode ${themeSelection.mode}`,
      ]);
    }
    for (const [semanticRole, tokenReference] of Object.entries(tokenBindings)) {
      const token = themeSelection.theme.tokens.find(
        (candidate) =>
          candidate.id === tokenReference ||
          candidate.name === tokenReference ||
          candidate.role === tokenReference,
      );
      if (!token) {
        throw new RendererStyleTemplateError([
          `Theme ${themeSelection.theme.id} does not define token ${tokenReference} for ${semanticRole}`,
        ]);
      }
      const themed = token.values.find((value) => value.mode === themeSelection.mode);
      if (!themed) {
        throw new RendererStyleTemplateError([
          `Token ${token.id} does not define mode ${themeSelection.mode}`,
        ]);
      }
      tokenValues[semanticRole] = themed.value;
      tokenCategories[semanticRole] = token.category;
    }
  }
  return {
    templateId: template.id,
    component: entry.component,
    variant: entry.resolvedVariant ?? presentation.variant,
    tokenBindings,
    tokenValues,
    tokenCategories,
    properties: { ...entry.properties },
  };
}

export const semanticRendererStyleTemplate = createRendererStyleTemplate({
  schemaVersion: 1,
  id: "semantic-reference",
  name: "Semantic reference",
  entries: rendererPrimitiveSchema.options.map((primitive) => ({
    selector: { primitive, recipe: "*", variant: "*" },
    component: primitive,
    tokenBindings: {},
    properties: {},
  })),
});

export function assertRendererStyleTemplateCoverage(
  plan: RendererPlan,
  template: RendererStyleTemplate,
  themeSelection?: RendererThemeSelection,
): void {
  const issues: string[] = [];
  const visit = (node: RendererPlanNode): void => {
    try {
      resolveRendererStyle(
        template,
        node.kind === "asset" ? "text" : node.kind === "input" ? "control" : node.kind,
        node.presentation,
        themeSelection,
      );
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
    if (node.kind === "container" || node.kind === "fragment") {
      node.children.forEach(visit);
    } else if (node.kind === "collection") {
      node.items.forEach((item) => item.children.forEach(visit));
      node.boundary?.children.forEach(visit);
    } else if (node.kind === "component") {
      node.children.forEach(visit);
      node.slots.forEach((slot) => slot.children.forEach(visit));
    } else if (node.kind === "slot") node.fallback.forEach(visit);
  };
  plan.nodes.forEach(visit);
  if (issues.length > 0) {
    throw new RendererStyleTemplateError([...new Set(issues)]);
  }
}

export interface RendererHostSemantics {
  nodeId?: string | undefined;
  styleId?: string | undefined;
  presentation: UiPresentation;
  accessibility: UiAccessibility;
  interaction: UiInteraction;
  style: RendererStyleBinding;
  gesture?: {
    kind: "drag" | "swipe";
    threshold?: number | undefined;
    springTokenId?: string | undefined;
    durationTokenId?: string | undefined;
    update(sample: {
      offsetX: number;
      offsetY: number;
      velocityX: number;
      velocityY: number;
    }): void;
    release?(sample: {
      offsetX: number;
      offsetY: number;
      velocityX: number;
      velocityY: number;
    }): Promise<unknown>;
  } | undefined;
}

export interface RendererControlBinding {
  label: string;
  command: RendererControlCommand;
  semantics: RendererHostSemantics;
  invoke(): Promise<unknown>;
}

export interface RendererFormBinding {
  formId: string;
  title?: string | undefined;
  actionId: string;
  action: string;
  fields: ReadonlyArray<{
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
    /** What the field shows before the person edits it, in the action input's own units. */
    initial?: string | number | boolean | undefined;
    options: string[];
    choices?: Array<{ value: string; label: string; searchText: string }> | undefined;
  }>;
  submitLabel: string;
  semantics: RendererHostSemantics;
  upload(field: string, selection: RendererUploadSelection): Promise<RendererUploadedAsset>;
  submit(input: Record<string, unknown>): Promise<unknown>;
}

export interface RendererImageBinding {
  source: string;
  alt: string;
  width?: number | undefined;
  height?: number | undefined;
  aspectRatio?: number | undefined;
  fit: "cover" | "contain" | "fill" | "none";
  semantics: RendererHostSemantics;
}

/** A provider-neutral image source produced after authorizing an asset reference. */
export interface RendererResolvedAssetSource {
  uri: string;
  expiresAt?: number | undefined;
}

export type RendererAssetSourceResolver = (
  source: string,
) => Promise<RendererResolvedAssetSource>;

export interface RendererAssetBinding {
  assetId: string;
  assetKind: "logo" | "icon" | "illustration" | "font" | "texture";
  source: string;
  alt: string;
  semantics: RendererHostSemantics;
}

export interface RendererComponentBinding<TNode> {
  instanceId: string;
  componentId: string;
  props: Readonly<Record<string, unknown>>;
  slots: ReadonlyArray<{ name: string; children: readonly TNode[] }>;
  children: readonly TNode[];
  variants: readonly string[];
  semantics: RendererHostSemantics;
}

export interface RendererCollectionItem {
  index: number;
  identity: string;
  stableIdentity: boolean;
}

export interface RendererCollectionBinding<TNode> {
  identity: string;
  items: readonly RendererCollectionItem[];
  renderItem(item: RendererCollectionItem): readonly TNode[];
  continuation?: RendererCollectionContinuation & {
    requestPrepend(): Promise<unknown>;
    requestAppend(): Promise<unknown>;
    requestRefresh(): Promise<unknown>;
    reportVisibleRange(lastVisibleIndex: number): Promise<unknown>;
    reportVisibleWindow(
      firstVisibleIndex: number,
      lastVisibleIndex: number,
    ): Promise<unknown>;
    captureScrollAnchor(firstVisibleIndex: number): RendererCollectionScrollAnchor;
    resolveScrollAnchor(
      anchor: RendererCollectionScrollAnchor,
    ): RendererResolvedScrollAnchor | undefined;
  } | undefined;
  boundary?: {
    kind: "loading" | "empty" | "error";
    children: readonly TNode[];
  } | undefined;
  semantics: RendererHostSemantics;
}

/** One typed field of local state, edited in place. */
export interface RendererInputBinding {
  stateId: string;
  field: string;
  inputType: "text" | "integer" | "decimal" | "boolean";
  value: string | number | boolean | null;
  label?: string | undefined;
  placeholder?: string | undefined;
  semantics: RendererHostSemantics;
  /** Writes a new value; hosts pass the parsed value, never raw text for numbers. */
  change(value: string | number | boolean): Promise<unknown>;
}

export interface RendererHost<TNode, TTarget> {
  name: string;
  capabilities: readonly UiCapability[];
  createContainer(
    layout: RendererLayout,
    children: readonly TNode[],
    semantics: RendererHostSemantics,
  ): TNode;
  createText(
    value: string | number | boolean | null,
    semantics: RendererHostSemantics,
  ): TNode;
  createImage(binding: RendererImageBinding): TNode;
  createAsset(binding: RendererAssetBinding): TNode;
  createControl(binding: RendererControlBinding): TNode;
  /** Optional so existing hosts keep compiling; a plan with an input needs it. */
  createInput?(binding: RendererInputBinding): TNode;
  createForm(binding: RendererFormBinding): TNode;
  createComponent(binding: RendererComponentBinding<TNode>): TNode;
  createSlot(
    name: string,
    fallback: readonly TNode[],
    semantics: RendererHostSemantics,
  ): TNode;
  createFragment(
    identity: string,
    children: readonly TNode[],
    semantics: RendererHostSemantics,
  ): TNode;
  createCollection(binding: RendererCollectionBinding<TNode>): TNode;
  mount(target: TTarget, nodes: readonly TNode[]): void;
  update(target: TTarget, nodes: readonly TNode[]): void;
  unmount(target: TTarget): void;
}

export interface RendererCommandHandler {
  dispatch(command: Extract<RendererCommand, { kind: "action" }>): unknown | Promise<unknown>;
  navigate(command: Extract<RendererCommand, { kind: "navigation" }>): unknown | Promise<unknown>;
  collection?(
    command: Extract<RendererCommand, { kind: "collection" }>,
  ): unknown | Promise<unknown>;
  setState?(command: Extract<RendererCommand, { kind: "state" }>): unknown;
  setLocale?(command: Extract<RendererCommand, { kind: "locale" }>): unknown;
  collectionAnchor?(anchor: RendererCollectionScrollAnchor): unknown;
  uploadAsset?(asset: string, selection: RendererUploadSelection): Promise<RendererUploadedAsset>;
}

export class RendererCapabilityError extends Error {
  constructor(
    readonly host: string,
    readonly missing: readonly UiCapability[],
  ) {
    super(`Renderer host ${host} is missing capabilities: ${missing.join(", ")}`);
    this.name = "RendererCapabilityError";
  }
}

export function assertRendererHostCapabilities<TNode, TTarget>(
  plan: RendererPlan,
  host: RendererHost<TNode, TTarget>,
): void {
  const supported = new Set(host.capabilities);
  const missing = plan.capabilities.filter((capability) => !supported.has(capability));
  if (missing.length > 0) throw new RendererCapabilityError(host.name, missing);
}

function realizePlan<TNode, TTarget>(
  nodes: readonly RendererPlanNode[],
  host: RendererHost<TNode, TTarget>,
  commands: RendererCommandHandler,
  styleTemplate: RendererStyleTemplate,
  themeSelection?: RendererThemeSelection,
): TNode[] {
  const realize = (children: readonly RendererPlanNode[]): TNode[] =>
    realizePlan(children, host, commands, styleTemplate, themeSelection);
  const semantics = (
    primitive: RendererPrimitive,
    node: UiSemantics & RendererNodeIdentity,
  ): RendererHostSemantics => ({
    ...(node.nodeId === undefined ? {} : { nodeId: node.nodeId }),
    ...(node.styleId === undefined ? {} : { styleId: node.styleId }),
    presentation: node.presentation,
    accessibility: node.accessibility,
    interaction: node.interaction,
    ...(node.interaction.gesture === undefined ? {} : {
      gesture: {
        kind: node.interaction.gesture.kind,
        ...(node.interaction.gesture.threshold === undefined ? {} : { threshold: node.interaction.gesture.threshold }),
        ...(node.interaction.gesture.springTokenId === undefined ? {} : { springTokenId: node.interaction.gesture.springTokenId }),
        ...(node.interaction.gesture.durationTokenId === undefined ? {} : { durationTokenId: node.interaction.gesture.durationTokenId }),
        update: (sample: { offsetX: number; offsetY: number; velocityX: number; velocityY: number }) => {
          if (!commands.setState) throw new Error("No local state command handler");
          for (const assignment of node.interaction.gesture!.assignments) {
            commands.setState({
              kind: "state",
              stateId: assignment.stateId,
              field: assignment.field,
              value: sample[assignment.source],
            });
          }
        },
        release: (sample: { offsetX: number; offsetY: number; velocityX: number; velocityY: number }) => {
          // Rules are checked in authored order; only the first match dispatches,
          // so overlapping thresholds resolve the way they read.
          const release = node.interaction.gesture!.releases?.find((candidate) => {
            const actual = sample[candidate.source];
            return candidate.operator === "==" ? actual === candidate.threshold
              : candidate.operator === "!=" ? actual !== candidate.threshold
              : candidate.operator === "<" ? actual < candidate.threshold
              : candidate.operator === "<=" ? actual <= candidate.threshold
              : candidate.operator === ">" ? actual > candidate.threshold
              : actual >= candidate.threshold;
          });
          if (!release) return Promise.resolve(undefined);
          const input = Object.fromEntries(release.arguments.map((argument) => [
            argument.name,
            argument.source === undefined ? argument.value : sample[argument.source],
          ]));
          return Promise.resolve(commands.dispatch({
            kind: "action",
            actionId: release.actionId,
            action: release.action,
            input,
          }));
        },
      },
    }),
    style: resolveRendererStyle(
      styleTemplate,
      primitive,
      node.presentation,
      themeSelection,
    ),
  });
  return nodes.map((node): TNode => {
    switch (node.kind) {
      case "container":
        return host.createContainer(
          node.layout,
          realize(node.children),
          semantics("container", node),
        );
      case "text":
        return host.createText(node.value, semantics("text", node));
      case "image":
        return host.createImage({
          source: node.source,
          alt: node.alt,
          ...(node.width === undefined ? {} : { width: node.width }),
          ...(node.height === undefined ? {} : { height: node.height }),
          ...(node.aspectRatio === undefined ? {} : { aspectRatio: node.aspectRatio }),
          fit: node.fit,
          semantics: semantics("image", node),
        });
      case "asset":
        return host.createAsset({
          assetId: node.assetId,
          assetKind: node.assetKind,
          source: node.source,
          alt: node.alt,
          semantics: semantics("text", node),
        });
      case "input": {
        if (!host.createInput) throw new Error(`Renderer host ${host.name} cannot draw text inputs`);
        const input = node;
        return host.createInput({
          stateId: input.stateId,
          field: input.field,
          inputType: input.inputType,
          value: input.value,
          ...(input.label === undefined ? {} : { label: input.label }),
          ...(input.placeholder === undefined ? {} : { placeholder: input.placeholder }),
          semantics: semantics("control", input),
          change: (value) => Promise.resolve(commands.setState
            ? commands.setState({ kind: "state", stateId: input.stateId, field: input.field, value })
            : Promise.reject(new Error("No local state command handler"))),
        });
      }
      case "control":
        return host.createControl({
          label: node.label,
          command: node.command,
          semantics: semantics("control", node),
          invoke: () => Promise.resolve(
            node.command.kind === "action"
              ? commands.dispatch(node.command)
              : node.command.kind === "navigation"
                ? commands.navigate(node.command)
                : node.command.kind === "state"
                  ? commands.setState
                    ? commands.setState(node.command)
                    : Promise.reject(new Error("No local state command handler"))
                  : node.command.kind === "locale"
                    ? commands.setLocale
                      ? commands.setLocale(node.command)
                      : Promise.reject(new Error("No locale command handler"))
                  : commands.collection
                    ? commands.collection(node.command)
                    : Promise.reject(new Error("No collection command handler")),
          ),
        });
      case "form":
        return host.createForm({
          formId: node.formId,
          ...(node.title === undefined ? {} : { title: node.title }),
          actionId: node.actionId,
          action: node.action,
          fields: node.fields,
          submitLabel: node.submitLabel,
          semantics: semantics("form", node),
          upload: (fieldName, selection) => {
            const field = node.fields.find((candidate) => candidate.name === fieldName);
            if (!field?.upload) return Promise.reject(new Error(`Form field ${fieldName} is not an upload field`));
            if (!commands.uploadAsset) return Promise.reject(new Error("Renderer command handler does not support asset uploads"));
            return commands.uploadAsset(field.upload.asset, selection);
          },
          submit: (input) => Promise.resolve(commands.dispatch({
            kind: "action",
            actionId: node.actionId,
            action: node.action,
            input: { ...input, ...(node.fixedInput ?? {}) },
          })),
        });
      case "component":
        return host.createComponent({
          instanceId: node.instanceId,
          componentId: node.componentId,
          props: node.props,
          slots: node.slots.map((slot) => ({
            name: slot.name,
            children: realize(slot.children),
          })),
          children: realize(node.children),
          variants: node.variants,
          semantics: semantics("component", node),
        });
      case "slot":
        return host.createSlot(
          node.name,
          realize(node.fallback),
          semantics("slot", node),
        );
      case "fragment":
        return host.createFragment(
          node.identity,
          realize(node.children),
          semantics("fragment", node),
        );
      case "collection": {
        const plans = new Map(node.items.map((item) => [item.identity, item.children]));
        return host.createCollection({
          identity: node.identity,
          items: node.items.map(({ index, identity, stableIdentity }) => ({
            index,
            identity,
            stableIdentity,
          })),
          renderItem: (item) => realize(plans.get(item.identity) ?? []),
          ...(node.boundary === undefined
            ? {}
            : {
                boundary: {
                  kind: node.boundary.kind,
                  children: realize(node.boundary.children),
                },
              }),
          ...(node.continuation === undefined
            ? {}
            : {
                continuation: {
                  ...node.continuation,
                  requestPrepend: () => !node.continuation!.hasPrevious ||
                    ["initial", "prepend", "append", "refresh"].includes(
                      node.continuation!.phase,
                    )
                    ? Promise.resolve(undefined)
                    : commands.collection
                    ? Promise.resolve(commands.collection({
                      kind: "collection",
                      collectionId: node.continuation!.collectionId,
                      operation: "prepend",
                    }))
                    : Promise.reject(new Error(
                      `No collection command handler for ${node.continuation!.collectionId}`,
                    )),
                  requestAppend: () => !node.continuation!.hasMore ||
                    ["initial", "prepend", "append", "refresh"].includes(
                      node.continuation!.phase,
                    )
                    ? Promise.resolve(undefined)
                    : commands.collection
                    ? Promise.resolve(commands.collection({
                      kind: "collection",
                      collectionId: node.continuation!.collectionId,
                      operation: "append",
                    }))
                    : Promise.reject(new Error(
                      `No collection command handler for ${node.continuation!.collectionId}`,
                    )),
                  requestRefresh: () =>
                    ["initial", "prepend", "append", "refresh"].includes(
                      node.continuation!.phase,
                    )
                    ? Promise.resolve(undefined)
                    : commands.collection
                    ? Promise.resolve(commands.collection({
                      kind: "collection",
                      collectionId: node.continuation!.collectionId,
                      operation: "refresh",
                    }))
                    : Promise.reject(new Error(
                      `No collection command handler for ${node.continuation!.collectionId}`,
                    )),
                  reportVisibleRange: (lastVisibleIndex) => {
                    if (!Number.isInteger(lastVisibleIndex) || lastVisibleIndex < 0) {
                      return Promise.reject(new RangeError(
                        "Collection lastVisibleIndex must be a non-negative integer",
                      ));
                    }
                    const ahead = node.continuation!.prefetchAheadItems;
                    const remaining = node.items.length - 1 - lastVisibleIndex;
                    if (ahead === undefined || remaining > ahead) {
                      return Promise.resolve(undefined);
                    }
                    if (!node.continuation!.hasMore ||
                      ["initial", "prepend", "append", "refresh"].includes(
                        node.continuation!.phase,
                      )) {
                      return Promise.resolve(undefined);
                    }
                    return commands.collection
                      ? Promise.resolve(commands.collection({
                          kind: "collection",
                          collectionId: node.continuation!.collectionId,
                          operation: "append",
                        }))
                      : Promise.reject(new Error(
                          `No collection command handler for ${node.continuation!.collectionId}`,
                        ));
                  },
                  reportVisibleWindow: (firstVisibleIndex, lastVisibleIndex) => {
                    if (!Number.isInteger(firstVisibleIndex) ||
                      !Number.isInteger(lastVisibleIndex) ||
                      firstVisibleIndex < 0 || lastVisibleIndex < firstVisibleIndex ||
                      lastVisibleIndex >= node.items.length) {
                      return Promise.reject(new RangeError(
                        "Collection visible window must identify an ordered retained range",
                      ));
                    }
                    const behind = node.continuation!.prefetchBehindItems;
                    if (behind !== undefined && firstVisibleIndex <= behind &&
                      node.continuation!.hasPrevious &&
                      !["initial", "prepend", "append", "refresh"].includes(
                        node.continuation!.phase,
                      )) {
                      return commands.collection
                        ? Promise.resolve(commands.collection({
                            kind: "collection",
                            collectionId: node.continuation!.collectionId,
                            operation: "prepend",
                          }))
                        : Promise.reject(new Error(
                            `No collection command handler for ${node.continuation!.collectionId}`,
                          ));
                    }
                    const ahead = node.continuation!.prefetchAheadItems;
                    const remaining = node.items.length - 1 - lastVisibleIndex;
                    if (ahead === undefined || remaining > ahead ||
                      !node.continuation!.hasMore ||
                      ["initial", "prepend", "append", "refresh"].includes(
                        node.continuation!.phase,
                      )) {
                      return Promise.resolve(undefined);
                    }
                    return commands.collection
                      ? Promise.resolve(commands.collection({
                          kind: "collection",
                          collectionId: node.continuation!.collectionId,
                          operation: "append",
                        }))
                      : Promise.reject(new Error(
                          `No collection command handler for ${node.continuation!.collectionId}`,
                        ));
                  },
                  captureScrollAnchor: (firstVisibleIndex) => {
                    if (!Number.isInteger(firstVisibleIndex) || firstVisibleIndex < 0 ||
                      firstVisibleIndex >= node.items.length) {
                      throw new RangeError(
                        "Collection firstVisibleIndex must identify a retained item",
                      );
                    }
                    const item = node.items[firstVisibleIndex]!;
                    if (!item.stableIdentity) {
                      throw new Error(
                        "Collection scroll restoration requires stable item identities",
                      );
                    }
                    const anchor = {
                      collectionId: node.continuation!.collectionId,
                      itemIdentity: item.identity,
                      logicalIndex: (node.continuation!.window?.startIndex ?? 0) +
                        firstVisibleIndex,
                    };
                    commands.collectionAnchor?.(anchor);
                    return anchor;
                  },
                  resolveScrollAnchor: (anchor) => {
                    if (anchor.collectionId !== node.continuation!.collectionId) {
                      throw new Error(
                        `Scroll anchor ${anchor.collectionId} does not belong to collection ${node.continuation!.collectionId}`,
                      );
                    }
                    const index = node.items.findIndex(
                      (item) => item.stableIdentity && item.identity === anchor.itemIdentity,
                    );
                    return index < 0
                      ? undefined
                      : {
                          index,
                          logicalIndex: (node.continuation!.window?.startIndex ?? 0) + index,
                        };
                  },
                },
              }),
          semantics: semantics("collection", node),
        });
      }
    }
  });
}

export interface RendererInstance {
  readonly plan: RendererPlan;
  update(plan: RendererPlan): void;
  updateTheme(selection: RendererThemeSelection | undefined): void;
  unmount(): void;
}

export function mountRenderer<TNode, TTarget>(
  initialPlanInput: RendererPlan,
  target: TTarget,
  host: RendererHost<TNode, TTarget>,
  commands: RendererCommandHandler,
  styleTemplate: RendererStyleTemplate = semanticRendererStyleTemplate,
  themeSelection?: RendererThemeSelection,
): RendererInstance {
  let current = rendererPlanSchema.parse(initialPlanInput);
  let currentThemeSelection = themeSelection;
  let mounted = true;
  assertRendererHostCapabilities(current, host);
  assertRendererStyleTemplateCoverage(current, styleTemplate, currentThemeSelection);
  host.mount(
    target,
    realizePlan(current.nodes, host, commands, styleTemplate, currentThemeSelection),
  );
  return {
    get plan() {
      return current;
    },
    update: (nextInput) => {
      if (!mounted) throw new Error("Cannot update an unmounted renderer");
      const next = rendererPlanSchema.parse(nextInput);
      if (next.surfaceId !== current.surfaceId) {
        throw new Error(`Cannot replace renderer surface ${current.surfaceId} with ${next.surfaceId}`);
      }
      if (next.revision < current.revision) {
        throw new Error(`Renderer revision moved backwards from ${current.revision} to ${next.revision}`);
      }
      assertRendererHostCapabilities(next, host);
      assertRendererStyleTemplateCoverage(next, styleTemplate, currentThemeSelection);
      host.update(
        target,
        realizePlan(next.nodes, host, commands, styleTemplate, currentThemeSelection),
      );
      current = next;
    },
    updateTheme: (selection) => {
      if (!mounted) throw new Error("Cannot update theme on an unmounted renderer");
      assertRendererStyleTemplateCoverage(current, styleTemplate, selection);
      host.update(
        target,
        realizePlan(current.nodes, host, commands, styleTemplate, selection),
      );
      currentThemeSelection = selection;
    },
    unmount: () => {
      if (!mounted) return;
      mounted = false;
      host.unmount(target);
    },
  };
}

export interface ReactiveRendererInstance extends RendererInstance {
  dispose(): void;
}

export function mountReactiveRenderer<TNode, TTarget>(
  viewModel: RuntimeReactiveViewModel,
  planOptions: RendererPlanOptions,
  target: TTarget,
  host: RendererHost<TNode, TTarget>,
  commands: RendererCommandHandler,
  styleTemplate: RendererStyleTemplate = semanticRendererStyleTemplate,
  themeSelection?: RendererThemeSelection,
): ReactiveRendererInstance {
  const instance = mountRenderer(
    createRendererPlan(viewModel.snapshot, planOptions),
    target,
    host,
    {
      ...commands,
      collection: commands.collection ?? ((command) =>
        viewModel.invokeCollection(command.collectionId, command.operation)),
      collectionAnchor: commands.collectionAnchor ?? ((anchor) =>
        viewModel.setCollectionScrollAnchor(anchor.collectionId, anchor)),
    },
    styleTemplate,
    themeSelection,
  );
  const mountedRevision = viewModel.snapshot.revision;
  let active = true;
  let unsubscribe: (() => void) | undefined;
  try {
    unsubscribe = viewModel.subscribe((snapshot) => {
      if (!active || snapshot.revision === mountedRevision) return;
      instance.update(createRendererPlan(snapshot, planOptions));
    });
  } catch (error) {
    try {
      instance.unmount();
    } catch {
      // Subscription setup is the primary failure; cleanup must not replace it.
    }
    throw error;
  }
  let disposed = false;
  const cleanup = (): void => {
    if (disposed) return;
    disposed = true;
    active = false;
    let unsubscribeFailure: unknown;
    try {
      unsubscribe?.();
    } catch (error) {
      unsubscribeFailure = error;
    }
    let unmountFailure: unknown;
    try {
      instance.unmount();
    } catch (error) {
      unmountFailure = error;
    }
    if (unsubscribeFailure !== undefined) throw unsubscribeFailure;
    if (unmountFailure !== undefined) throw unmountFailure;
  };
  return {
    get plan() {
      return instance.plan;
    },
    update: (plan) => instance.update(plan),
    updateTheme: (selection) => instance.updateTheme(selection),
    unmount: cleanup,
    dispose: cleanup,
  };
}

export type InMemoryRendererNode =
  | {
      kind: "container";
      layout: RendererLayout;
      children: InMemoryRendererNode[];
      semantics: RendererHostSemantics;
    }
  | {
      kind: "text";
      value: string | number | boolean | null;
      semantics: RendererHostSemantics;
    }
  | { kind: "asset"; binding: RendererAssetBinding }
  | { kind: "image"; binding: RendererImageBinding }
  | { kind: "control"; binding: RendererControlBinding }
  | { kind: "form"; binding: RendererFormBinding }
  | { kind: "input"; binding: RendererInputBinding }
  | {
      kind: "component";
      binding: RendererComponentBinding<InMemoryRendererNode>;
    }
  | {
      kind: "slot";
      name: string;
      fallback: InMemoryRendererNode[];
      semantics: RendererHostSemantics;
    }
  | {
      kind: "fragment";
      identity: string;
      children: InMemoryRendererNode[];
      semantics: RendererHostSemantics;
    }
  | {
      kind: "collection";
      identity: string;
      items: Array<{
        index: number;
        identity: string;
        stableIdentity: boolean;
        children: InMemoryRendererNode[];
      }>;
      continuation?: RendererCollectionContinuation & {
        requestPrepend(): Promise<unknown>;
        requestAppend(): Promise<unknown>;
        requestRefresh(): Promise<unknown>;
        reportVisibleRange(lastVisibleIndex: number): Promise<unknown>;
        reportVisibleWindow(
          firstVisibleIndex: number,
          lastVisibleIndex: number,
        ): Promise<unknown>;
        captureScrollAnchor(firstVisibleIndex: number): RendererCollectionScrollAnchor;
        resolveScrollAnchor(
          anchor: RendererCollectionScrollAnchor,
        ): RendererResolvedScrollAnchor | undefined;
      } | undefined;
      boundary?: {
        kind: "loading" | "empty" | "error";
        children: InMemoryRendererNode[];
      } | undefined;
      semantics: RendererHostSemantics;
    };

export interface InMemoryRendererTarget {
  phase: "empty" | "mounted" | "unmounted";
  revision: number;
  nodes: InMemoryRendererNode[];
  lifecycle: Array<"mount" | "update" | "unmount">;
}

export function createInMemoryRendererTarget(): InMemoryRendererTarget {
  return { phase: "empty", revision: 0, nodes: [], lifecycle: [] };
}

const allUiCapabilities = [...uiCapabilitySchema.options];

export const inMemoryRendererHost: RendererHost<
  InMemoryRendererNode,
  InMemoryRendererTarget
> = {
  name: "in-memory-reference",
  capabilities: allUiCapabilities,
  createContainer: (layout, children, semantics) => ({
    kind: "container",
    layout,
    children: [...children],
    semantics,
  }),
  createText: (value, semantics) => ({ kind: "text", value, semantics }),
  createImage: (binding) => ({ kind: "image", binding }),
  createAsset: (binding) => ({ kind: "asset", binding }),
  createControl: (binding) => ({ kind: "control", binding }),
  createForm: (binding) => ({ kind: "form", binding }),
  createInput: (binding) => ({ kind: "input", binding }),
  createComponent: (binding) => ({ kind: "component", binding }),
  createSlot: (name, fallback, semantics) => ({
    kind: "slot",
    name,
    fallback: [...fallback],
    semantics,
  }),
  createFragment: (identity, children, semantics) => ({
    kind: "fragment",
    identity,
    children: [...children],
    semantics,
  }),
  createCollection: (binding) => ({
    kind: "collection",
    identity: binding.identity,
    items: binding.items.map((item) => ({
      ...item,
      children: [...binding.renderItem(item)],
    })),
    ...(binding.continuation === undefined
      ? {}
      : { continuation: binding.continuation }),
    ...(binding.boundary === undefined
      ? {}
      : {
          boundary: {
            kind: binding.boundary.kind,
            children: [...binding.boundary.children],
          },
        }),
    semantics: binding.semantics,
  }),
  mount: (target, nodes) => {
    if (target.phase !== "empty") throw new Error("Renderer target is not empty");
    target.phase = "mounted";
    target.revision += 1;
    target.nodes = [...nodes];
    target.lifecycle.push("mount");
  },
  update: (target, nodes) => {
    if (target.phase !== "mounted") throw new Error("Renderer target is not mounted");
    target.revision += 1;
    target.nodes = [...nodes];
    target.lifecycle.push("update");
  },
  unmount: (target) => {
    if (target.phase !== "mounted") throw new Error("Renderer target is not mounted");
    target.phase = "unmounted";
    target.revision += 1;
    target.nodes = [];
    target.lifecycle.push("unmount");
  },
};

function findInMemoryControls(
  nodes: readonly InMemoryRendererNode[],
): RendererControlBinding[] {
  const controls: RendererControlBinding[] = [];
  const visit = (node: InMemoryRendererNode): void => {
    if (node.kind === "control") controls.push(node.binding);
    else if (node.kind === "container" || node.kind === "fragment") {
      node.children.forEach(visit);
    } else if (node.kind === "collection") {
      node.items.forEach((item) => item.children.forEach(visit));
      node.boundary?.children.forEach(visit);
    } else if (node.kind === "slot") node.fallback.forEach(visit);
    else if (node.kind === "component") {
      node.binding.children.forEach(visit);
      node.binding.slots.forEach((slot) => slot.children.forEach(visit));
    }
  };
  nodes.forEach(visit);
  return controls;
}

function findInMemoryCollections(
  nodes: readonly InMemoryRendererNode[],
): Array<Extract<InMemoryRendererNode, { kind: "collection" }>> {
  const collections: Array<Extract<InMemoryRendererNode, { kind: "collection" }>> = [];
  const visit = (node: InMemoryRendererNode): void => {
    if (node.kind === "collection") {
      collections.push(node);
      node.items.forEach((item) => item.children.forEach(visit));
      node.boundary?.children.forEach(visit);
    } else if (node.kind === "container" || node.kind === "fragment") {
      node.children.forEach(visit);
    } else if (node.kind === "slot") node.fallback.forEach(visit);
    else if (node.kind === "component") {
      node.binding.children.forEach(visit);
      node.binding.slots.forEach((slot) => slot.children.forEach(visit));
    }
  };
  nodes.forEach(visit);
  return collections;
}

export function snapshotInMemoryRenderer(
  target: InMemoryRendererTarget,
): unknown {
  const strip = (node: InMemoryRendererNode): unknown => {
    if (node.kind === "control") {
      return {
        kind: "control",
        label: node.binding.label,
        command: node.binding.command,
        semantics: node.binding.semantics,
      };
    }
    if (node.kind === "form") {
      return {
        kind: "form",
        formId: node.binding.formId,
        title: node.binding.title,
        actionId: node.binding.actionId,
        action: node.binding.action,
        fields: node.binding.fields,
        submitLabel: node.binding.submitLabel,
        semantics: node.binding.semantics,
      };
    }
    if (node.kind === "container") {
      return {
        kind: "container",
        layout: node.layout,
        children: node.children.map(strip),
        semantics: node.semantics,
      };
    }
    if (node.kind === "text") return node;
    if (node.kind === "slot") {
      return {
        kind: "slot",
        name: node.name,
        fallback: node.fallback.map(strip),
        semantics: node.semantics,
      };
    }
    if (node.kind === "fragment") {
      return {
        kind: "fragment",
        identity: node.identity,
        children: node.children.map(strip),
        semantics: node.semantics,
      };
    }
    if (node.kind === "collection") {
      return {
        kind: "collection",
        identity: node.identity,
        items: node.items.map((item) => ({
          index: item.index,
          identity: item.identity,
          stableIdentity: item.stableIdentity,
          children: item.children.map(strip),
        })),
        ...(node.continuation === undefined
          ? {}
          : {
              continuation: {
                collectionId: node.continuation.collectionId,
                loaded: node.continuation.loaded,
                phase: node.continuation.phase,
                ...(node.continuation.lastOperation === undefined
                  ? {}
                  : { lastOperation: node.continuation.lastOperation }),
                ...(node.continuation.strategy === undefined
                  ? {}
                  : { strategy: node.continuation.strategy }),
                ...(node.continuation.prefetchAheadItems === undefined
                  ? {}
                  : { prefetchAheadItems: node.continuation.prefetchAheadItems }),
                ...(node.continuation.prefetchBehindItems === undefined
                  ? {}
                  : { prefetchBehindItems: node.continuation.prefetchBehindItems }),
                ...(node.continuation.window === undefined
                  ? {}
                  : { window: node.continuation.window }),
                ...(node.continuation.restorationAnchor === undefined
                  ? {}
                  : { restorationAnchor: node.continuation.restorationAnchor }),
                ...(node.continuation.freshness === undefined
                  ? {}
                  : { freshness: node.continuation.freshness }),
                ...(node.continuation.reconciliation === undefined
                  ? {}
                  : { reconciliation: node.continuation.reconciliation }),
                ...(node.continuation.optimism === undefined
                  ? {}
                  : { optimism: node.continuation.optimism }),
                hasMore: node.continuation.hasMore,
                ...(node.continuation.hasPrevious === undefined
                  ? {}
                  : { hasPrevious: node.continuation.hasPrevious }),
                ...(node.continuation.error === undefined
                  ? {}
                  : { error: node.continuation.error }),
              },
            }),
        ...(node.boundary === undefined
          ? {}
          : {
              boundary: {
                kind: node.boundary.kind,
                children: node.boundary.children.map(strip),
              },
            }),
        semantics: node.semantics,
      };
    }
    if (node.kind === "asset" || node.kind === "image") return node;
    if (node.kind === "input") {
      const { change: _change, ...binding } = node.binding;
      return { kind: "input", ...binding };
    }
    return {
      kind: "component",
      instanceId: node.binding.instanceId,
      componentId: node.binding.componentId,
      props: node.binding.props,
      slots: node.binding.slots.map((slot) => ({
        name: slot.name,
        children: slot.children.map(strip),
      })),
      children: node.binding.children.map(strip),
      variants: node.binding.variants,
      semantics: node.binding.semantics,
    };
  };
  return {
    phase: target.phase,
    revision: target.revision,
    nodes: target.nodes.map(strip),
    lifecycle: [...target.lifecycle],
  };
}

export interface RendererHostConformanceDriver<TNode, TTarget> {
  host: RendererHost<TNode, TTarget>;
  createTarget(): TTarget;
  snapshot(target: TTarget): unknown;
  invokeControl(target: TTarget, index: number): Promise<unknown>;
  invokeCollection(
    target: TTarget,
    index: number,
    operation: "prepend" | "append" | "refresh",
  ): Promise<unknown>;
}

export interface RendererHostConformanceCheck {
  name: string;
  status: "passed" | "failed";
  message?: string | undefined;
}

export interface RendererHostConformanceReport {
  host: string;
  passed: boolean;
  checks: RendererHostConformanceCheck[];
}

export async function runRendererHostConformance<TNode, TTarget>(
  driver: RendererHostConformanceDriver<TNode, TTarget>,
): Promise<RendererHostConformanceReport> {
  const checks: RendererHostConformanceCheck[] = [];
  const run = async (name: string, operation: () => unknown | Promise<unknown>) => {
    try {
      await operation();
      checks.push({ name, status: "passed" });
    } catch (error) {
      checks.push({
        name,
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };
  const target = driver.createTarget();
  const events: string[] = [];
  const conformanceSemantics = (
    recipe: UiPresentation["recipe"],
    variant: string,
    role: UiAccessibility["role"],
  ): UiSemantics => ({
    presentation: {
      recipe,
      variant,
      tone: recipe === "control" ? "accent" : "neutral",
      emphasis: recipe === "control" ? "high" : "regular",
      density: "comfortable",
      tokenRoles: [`${recipe}.foreground`],
    },
    accessibility: {
      role,
      live: "off",
      focus: recipe === "control" ? "automatic" : "none",
      hidden: false,
    },
    interaction: {
      focusable: recipe === "control",
      operable: recipe === "control",
    },
  });
  const plan: RendererPlan = {
    schemaVersion: 1,
    surfaceId: "conformance.surface",
    surfaceName: "ConformanceSurface",
    revision: 1,
    capabilities: [
      "accessibility",
      "actions",
      "components",
      "flex-layout",
      "navigation",
      "reactivity",
      "repetition",
      "semantic-styling",
      "slots",
    ],
    nodes: [{
      kind: "container",
      layout: { kind: "flex", direction: "vertical", gap: 4 },
      children: [
        {
          kind: "text",
          value: "ready",
          ...conformanceSemantics("text", "body", "text"),
        },
        {
          kind: "fragment",
          identity: "conformance.fragment",
          children: [{
            kind: "slot",
            name: "content",
            fallback: [{
              kind: "text",
              value: "fallback",
              ...conformanceSemantics("text", "body", "text"),
            }],
            ...conformanceSemantics("slot", "default", "region"),
          }],
          ...conformanceSemantics("layout", "fragment", "group"),
        },
        {
          kind: "component",
          instanceId: "conformance.component.instance",
          componentId: "component.conformance",
          props: { title: "Example" },
          slots: [{
            name: "detail",
            children: [{
              kind: "text",
              value: "slot content",
              ...conformanceSemantics("text", "body", "text"),
            }],
          }],
          children: [{
            kind: "text",
            value: "component child",
            ...conformanceSemantics("text", "body", "text"),
          }],
          variants: ["compact"],
          ...conformanceSemantics("component", "compact", "group"),
        },
        {
          kind: "collection",
          identity: "conformance.collection",
          items: [{
            index: 0,
            identity: "entity:string:item-1",
            stableIdentity: true,
            children: [{
              kind: "text",
              value: "collection item",
              ...conformanceSemantics("text", "body", "text"),
            }],
          }],
          continuation: {
            collectionId: "conformance.items",
            loaded: true,
            phase: "idle",
            lastOperation: "initial",
            hasMore: true,
          },
          boundary: {
            kind: "loading",
            children: [{
              kind: "text",
              value: "collection boundary",
              ...conformanceSemantics("text", "status", "status"),
            }],
          },
          ...conformanceSemantics("collection", "list", "list"),
        },
        {
          kind: "control",
          label: "Run",
          command: {
            kind: "action",
            actionId: "action.run",
            action: "Run",
            input: { value: 1 },
          },
          ...conformanceSemantics("control", "primary", "button"),
        },
        {
          kind: "control",
          label: "Open",
          command: { kind: "navigation", route: "details", arguments: { id: "1" } },
          ...conformanceSemantics("control", "link", "link"),
        },
      ],
      ...conformanceSemantics("layout", "flex", "group"),
    }],
  };
  let instance: RendererInstance | undefined;
  await run("mounts semantic primitives", () => {
    instance = mountRenderer(plan, target, driver.host, {
      dispatch: (command) => events.push(`action:${command.action}`),
      navigate: (command) => events.push(`navigation:${command.route}`),
      collection: (command) => events.push(
        `collection:${command.collectionId}:${command.operation}`,
      ),
    });
    const snapshot = JSON.stringify(driver.snapshot(target));
    if (
      !snapshot.includes("ready") ||
      !snapshot.includes("Run") ||
      !snapshot.includes("fallback") ||
      !snapshot.includes("collection item") ||
      !snapshot.includes("collection boundary") ||
      !snapshot.includes("component.conformance")
    ) {
      throw new Error("Mounted snapshot omitted renderer primitives");
    }
  });
  await run("routes action commands", async () => {
    await driver.invokeControl(target, 0);
    if (!events.includes("action:Run")) throw new Error("Action command was not routed");
  });
  await run("routes navigation commands", async () => {
    await driver.invokeControl(target, 1);
    if (!events.includes("navigation:details")) {
      throw new Error("Navigation command was not routed");
    }
  });
  await run("routes collection commands", async () => {
    await driver.invokeCollection(target, 0, "append");
    await driver.invokeCollection(target, 0, "refresh");
    if (!events.includes("collection:conformance.items:append") ||
      !events.includes("collection:conformance.items:refresh")) {
      throw new Error("Collection commands were not routed");
    }
  });
  await run("updates monotonically", () => {
    if (!instance) throw new Error("Renderer did not mount");
    instance.update({
      ...plan,
      revision: 2,
      nodes: [{
        kind: "text",
        value: "updated",
        ...conformanceSemantics("text", "body", "text"),
      }],
    });
    if (!JSON.stringify(driver.snapshot(target)).includes("updated")) {
      throw new Error("Updated snapshot was not committed");
    }
  });
  await run("unmounts deterministically", () => {
    if (!instance) throw new Error("Renderer did not mount");
    instance.unmount();
    instance.unmount();
    const snapshot = JSON.stringify(driver.snapshot(target));
    if (!snapshot.includes("unmount")) throw new Error("Unmount was not observable");
  });
  return {
    host: driver.host.name,
    passed: checks.every((check) => check.status === "passed"),
    checks,
  };
}

export function createInMemoryRendererConformanceDriver(): RendererHostConformanceDriver<
  InMemoryRendererNode,
  InMemoryRendererTarget
> {
  return {
    host: inMemoryRendererHost,
    createTarget: createInMemoryRendererTarget,
    snapshot: snapshotInMemoryRenderer,
    invokeControl: async (target, index) => {
      const control = findInMemoryControls(target.nodes)[index];
      if (!control) throw new Error(`Missing in-memory control ${index}`);
      return control.invoke();
    },
    invokeCollection: async (target, index, operation) => {
      const collection = findInMemoryCollections(target.nodes)[index];
      if (!collection?.continuation) {
        throw new Error(`Missing in-memory collection ${index}`);
      }
      return operation === "prepend"
        ? collection.continuation.requestPrepend()
        : operation === "append"
          ? collection.continuation.requestAppend()
          : collection.continuation.requestRefresh();
    },
  };
}

export async function assertRendererHostConformance<TNode, TTarget>(
  driver: RendererHostConformanceDriver<TNode, TTarget>,
): Promise<RendererHostConformanceReport> {
  const report = await runRendererHostConformance(driver);
  const failures = report.checks.filter((check) => check.status === "failed");
  if (failures.length > 0) {
    throw new Error(failures.map((failure) =>
      `${failure.name}: ${failure.message ?? "failed"}`
    ).join("\n"));
  }
  return report;
}
