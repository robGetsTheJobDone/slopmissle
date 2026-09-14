/**
 * Resolves the renderer template package, React component catalog and CSS the
 * live preview must use so that it matches the application the generator emits.
 *
 * Generated DOM applications assemble their look from three layers:
 *   1. `theme.generated.css`  – `:root { --slopmissle-* }` custom properties for one mode
 *   2. `styles.css`           – the template's project stylesheet (shadcn foundation + semantic rules)
 *   3. a renderer template package + component catalog (`Button`, `Card`, `FormCard`, …)
 * This module reproduces exactly those layers for the design system the
 * application declares, and falls back to the semantic reference template plus
 * a minimal parity stylesheet when no design system is declared.
 */
import type { ApplicationIr } from "@slopmissle/ir";
import { extendRendererStyleTemplate, semanticRendererStyleTemplate } from "@slopmissle/renderer";
import { createRendererTemplatePackage, type RendererTemplatePackage } from "@slopmissle/renderer-template";
import type { UiIr, UiTheme } from "@slopmissle/ui";
import { createElement, forwardRef, type ElementType, type ForwardedRef } from "react";
import { emitShadcnProjectStyles } from "../../../packages/template-shadcn/src/project-styles.js";
import { createPreviewRendererPackage } from "./preview-package.js";

export type PreviewTemplateId = "shadcn" | "expo-native" | "semantic-reference";

export interface PreviewDesignSystem {
  id: string;
  name: string;
  template: string;
  modes: string[];
  defaultMode: string;
}

export interface ResolvedPreviewTemplate {
  /** Template that actually renders the preview. */
  templateId: PreviewTemplateId;
  /** Template the application asked for (differs from templateId when approximated). */
  requestedTemplate: string | undefined;
  source: "design-system" | "fallback";
  designSystem: PreviewDesignSystem | undefined;
  /** True when the preview cannot run the real template and renders a DOM approximation. */
  approximated: boolean;
  note: string | undefined;
  package_: RendererTemplatePackage;
  catalog: Readonly<Record<string, ElementType>>;
  modes: string[];
  defaultMode: string;
}

export interface ResolvePreviewTemplateOptions {
  application?: ApplicationIr | undefined;
  ui: UiIr;
  /** Pick a specific declared design system (falls back to the first DOM-capable one). */
  designSystemId?: string | undefined;
  /** Prefer a design system by its template id (e.g. "shadcn"). */
  template?: string | undefined;
}

type DesignSystemNode = Extract<ApplicationIr["nodes"][number], { kind: "designSystem" }>;

export function previewDesignSystems(application: ApplicationIr | undefined): PreviewDesignSystem[] {
  const nodes = Array.isArray(application?.nodes) ? application.nodes : [];
  return nodes
    .filter((node): node is DesignSystemNode => node.kind === "designSystem")
    .map((node) => ({ id: node.id, name: node.name, template: node.template, modes: [...node.modes], defaultMode: node.defaultMode }));
}

function className(...values: Array<string | undefined | null | false>): string {
  return values.filter((value): value is string => typeof value === "string" && value.length > 0).join(" ");
}

interface CatalogProps { className?: string | undefined; variant?: string | undefined; size?: string | undefined; asChild?: boolean | undefined; [key: string]: unknown }

const buttonVariantClass: Record<string, string> = { default: "slopmissle-button-default", outline: "slopmissle-button-outline", ghost: "slopmissle-button-ghost" };
const buttonSizeClass: Record<string, string> = { default: "slopmissle-button-default-size", sm: "slopmissle-button-sm", lg: "slopmissle-button-lg", icon: "slopmissle-button-icon" };

function catalogComponent(tag: string, baseClass: string, displayName: string) {
  const component = forwardRef((props: CatalogProps, ref: ForwardedRef<unknown>) => {
    const { className: extra, variant, size, asChild: _asChild, ...rest } = props;
    const classes = tag === "button"
      ? className(baseClass, buttonVariantClass[variant ?? "default"] ?? buttonVariantClass.default, buttonSizeClass[size ?? "default"] ?? buttonSizeClass.default, extra)
      : className(baseClass, extra);
    return createElement(tag, { ...rest, ref, className: classes });
  });
  component.displayName = displayName;
  return component as unknown as ElementType;
}

/** Plain React equivalents of the shadcn template's generated `renderer-template.tsx` components. */
export const shadcnPreviewCatalog: Readonly<Record<string, ElementType>> = {
  Button: catalogComponent("button", "slopmissle-button", "Button"),
  Input: catalogComponent("input", "slopmissle-input", "Input"),
  Label: catalogComponent("label", "slopmissle-label", "Label"),
  Card: catalogComponent("div", "slopmissle-card", "Card"),
  FormCard: catalogComponent("form", "slopmissle-card slopmissle-form-card", "FormCard"),
  CardTitle: catalogComponent("h2", "slopmissle-card-title", "CardTitle"),
};

const shadcnStyleTemplate = extendRendererStyleTemplate(semanticRendererStyleTemplate, {
  id: "shadcn.styles",
  name: "shadcn semantic styles",
  entries: [
    {
      selector: { primitive: "control", recipe: "control", variant: "primary" },
      component: "Button",
      resolvedVariant: "default",
      tokenBindings: {
        "control.background": "control.background",
        "control.foreground": "control.foreground",
        "control.radius": "control.radius",
        "control.spacing": "control.spacing",
      },
      properties: { variant: "default", size: "default" },
    },
    { selector: { primitive: "control", recipe: "control", variant: "secondary" }, component: "Button", resolvedVariant: "outline", tokenBindings: {}, properties: { variant: "outline", size: "sm" } },
    { selector: { primitive: "container", recipe: "layout", variant: "card" }, component: "Card", tokenBindings: {}, properties: {} },
    { selector: { primitive: "form", recipe: "control", variant: "card" }, component: "FormCard", tokenBindings: {}, properties: {} },
  ],
});

/** Mirrors `shadcnRendererTemplatePackage` from @slopmissle/template-shadcn (whose entry module needs node:fs). */
export const shadcnPreviewTemplatePackage: RendererTemplatePackage = createRendererTemplatePackage({
  schemaVersion: 1,
  id: "shadcn",
  name: "shadcn",
  version: "1.0.0",
  description: "DOM template package mapping semantic recipes to shadcn component keys and assets",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
  platforms: ["dom"],
  requiredHostCapabilities: ["accessibility", "actions", "semantic-styling"],
  dependencies: [
    { name: "@radix-ui/react-slot", optional: false },
    { name: "class-variance-authority", optional: false },
    { name: "clsx", optional: false },
    { name: "tailwind-merge", optional: false },
  ],
  catalog: [
    ...["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map((component) => ({ component, platforms: ["dom" as const] })),
    ...["Button", "Input", "Label", "Card", "CardTitle", "FormCard"].map((component) => ({ component, description: `shadcn ${component} source component`, platforms: ["dom" as const] })),
  ],
  tokenRequirements: [
    { role: "control.background", category: "color" },
    { role: "control.foreground", category: "color" },
    { role: "control.radius", category: "radius" },
    { role: "control.spacing", category: "spacing" },
  ],
  styleTemplate: shadcnStyleTemplate,
});

export function resolvePreviewTemplate(options: ResolvePreviewTemplateOptions): ResolvedPreviewTemplate {
  const theme = options.ui.themes[0];
  const themeModes = theme?.modes ?? ["light"];
  const preferredMode = themeModes.includes("light") ? "light" : themeModes[0] ?? "light";
  const systems = previewDesignSystems(options.application);
  const selected = (options.designSystemId ? systems.find((candidate) => candidate.id === options.designSystemId) : undefined)
    ?? (options.template ? systems.find((candidate) => candidate.template === options.template) : undefined)
    ?? systems.find((candidate) => candidate.template === "shadcn")
    ?? systems[0];
  if (!selected || !theme) {
    return {
      templateId: "semantic-reference",
      requestedTemplate: selected?.template,
      source: "fallback",
      designSystem: selected,
      approximated: false,
      note: selected ? undefined : "No design system declared; previewing with the semantic reference template.",
      package_: theme ? createPreviewRendererPackage(theme) : createRendererTemplatePackage({ ...shadcnPreviewTemplatePackage, styleTemplate: semanticRendererStyleTemplate, tokenRequirements: [] }),
      catalog: {},
      modes: themeModes,
      defaultMode: preferredMode,
    };
  }
  const modes = selected.modes.filter((mode) => themeModes.includes(mode));
  const base = { designSystem: selected, requestedTemplate: selected.template, source: "design-system" as const, modes: modes.length ? modes : themeModes, defaultMode: selected.defaultMode };
  if (selected.template === "shadcn") {
    return { ...base, templateId: "shadcn", approximated: false, note: undefined, package_: shadcnPreviewTemplatePackage, catalog: shadcnPreviewCatalog };
  }
  if (selected.template === "expo-native") {
    return {
      ...base,
      templateId: "shadcn",
      approximated: true,
      note: "Expo preview approximated: the native template is rendered with react-dom and the shadcn DOM styles.",
      package_: shadcnPreviewTemplatePackage,
      catalog: shadcnPreviewCatalog,
    };
  }
  return {
    ...base,
    templateId: "semantic-reference",
    approximated: true,
    note: `Template "${selected.template}" has no studio preview; rendering with the semantic reference template.`,
    package_: createPreviewRendererPackage(theme),
    catalog: {},
  };
}

export function cssTokenName(role: string): string {
  return `--slopmissle-${role.replaceAll(".", "-").replaceAll(/[^a-zA-Z0-9-]/g, "-")}`;
}

/** Same serialization as the shadcn template's `theme.generated.css` (spacing and radius tokens carry px units). */
export function themeVariablesCss(theme: UiTheme, mode: string): string {
  const declarations = theme.tokens.map((token) => {
    const selected = token.values.find((value) => value.mode === mode) ?? token.values[0];
    const raw = selected?.value ?? "";
    const value = typeof raw === "number" && ["spacing", "radius"].includes(token.category) ? `${raw}px` : String(raw).replaceAll(/[\x00-\x1f\x7f;{}]|\/\*|\*\//g, "");
    return `${cssTokenName(token.role)}:${value}`;
  });
  return `:root { ${declarations.join(";")} }`;
}

/** Minimal parity rules shared with the shadcn project stylesheet, used when no template stylesheet applies. */
export const parityStylesheet = [
  '[data-slopmissle-recipe="text"] { color: var(--slopmissle-content-foreground); }',
  '[data-slopmissle-recipe="text"][data-slopmissle-tone="accent"] { color: var(--slopmissle-accent-background); }',
  '[data-slopmissle-recipe="text"][data-slopmissle-tone="positive"] { color: var(--slopmissle-positive-background, var(--slopmissle-accent-background)); }',
  '[data-slopmissle-recipe="text"][data-slopmissle-tone="warning"] { color: var(--slopmissle-warning-background, var(--slopmissle-accent-background)); }',
  '[data-slopmissle-recipe="text"][data-slopmissle-tone="critical"] { color: var(--slopmissle-critical-background, var(--slopmissle-accent-background)); }',
  '[data-slopmissle-emphasis="high"] { font-weight: 800; }',
  '[data-slopmissle-emphasis="low"] { opacity: .72; }',
  '[data-slopmissle-recipe="control"][data-slopmissle-density="compact"] { min-height: 40px; }',
  '[data-slopmissle-recipe="control"][data-slopmissle-density="comfortable"] { min-height: 48px; }',
].join("\n");

/** The complete stylesheet to inject into the preview document for one theme mode. */
export function previewTemplateCss(template: ResolvedPreviewTemplate, ui: UiIr, theme: UiTheme, mode: string): string {
  const variables = themeVariablesCss(theme, mode);
  if (template.templateId === "shadcn") {
    const projectStyles = emitShadcnProjectStyles({ applicationName: ui.applicationName, ui } as Parameters<typeof emitShadcnProjectStyles>[0]);
    // The generated stylesheet imports theme.generated.css; the preview inlines it instead.
    return projectStyles.replace('@import "./theme.generated.css";', variables);
  }
  return `${variables}\n${parityStylesheet}\n`;
}
