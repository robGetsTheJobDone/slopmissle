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
 * a minimal parity stylesheet when no design system is declared. The shadcn
 * layers come from `@slopmissle/template-shadcn` itself — the same package the
 * generator uses — rather than from a local mirror; build.mjs aliases that
 * package's generator-only `node:fs` import to a browser stub.
 */
import type { ApplicationIr } from "@slopmissle/ir";
import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import { createRendererTemplatePackage, type RendererTemplatePackage } from "@slopmissle/renderer-template";
import { emitShadcnProjectStyles, shadcnRendererTemplatePackage } from "@slopmissle/template-shadcn";
import type { UiIr, UiTheme } from "@slopmissle/ui";
import { createElement, forwardRef, type ElementType, type ForwardedRef } from "react";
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

/**
 * The real shadcn renderer template package. `@slopmissle/template-shadcn` also
 * exposes a generator-only asset reader that imports `node:fs`; build.mjs
 * aliases that module to `node-fs-browser.ts` so the preview can depend on the
 * package the generator itself uses instead of mirroring it here.
 */
export const shadcnPreviewTemplatePackage: RendererTemplatePackage = shadcnRendererTemplatePackage;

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

  // Controls. The renderer already applies the declared control background and
  // foreground, so a correct colour used to render as a raw black block: this
  // sheet gave controls a min-height and nothing else - no padding, no radius,
  // no affordance. Everything below reads a declared token with a literal
  // fallback, so an app declaring fewer tokens still looks deliberate.
  '[data-slopmissle-recipe="control"] {' +
    ' display: inline-flex; align-items: center; justify-content: center;' +
    ' padding: 0 calc(var(--slopmissle-control-spacing, 8px) * 1.5);' +
    ' border: 0; border-radius: var(--slopmissle-control-radius, 6px);' +
    ' font: inherit; font-weight: 600; line-height: 1;' +
    ' cursor: pointer; transition: filter .12s ease, opacity .12s ease;' +
    ' }',
  '[data-slopmissle-recipe="control"]:hover:not(:disabled) { filter: brightness(1.12); }',
  '[data-slopmissle-recipe="control"]:active:not(:disabled) { filter: brightness(.92); }',
  '[data-slopmissle-recipe="control"]:disabled { opacity: .5; cursor: not-allowed; }',
  '[data-slopmissle-recipe="control"]:focus-visible {' +
    ' outline: 2px solid var(--slopmissle-accent-background, currentColor); outline-offset: 2px; }',

  // Surfaces. Without a radius and padding every card reads as a bare rule.
  '[data-slopmissle-recipe="component"], [data-slopmissle-recipe="surface"] {' +
    ' border-radius: var(--slopmissle-component-radius, 8px);' +
    ' background: var(--slopmissle-component-background, transparent);' +
    ' color: var(--slopmissle-component-foreground, inherit); }',

  // Fields, so forms are not bare text on a ground.
  '[data-slopmissle-recipe="field"] input, [data-slopmissle-recipe="field"] select,' +
    ' [data-slopmissle-recipe="field"] textarea {' +
    ' width: 100%; padding: calc(var(--slopmissle-control-spacing, 8px) * .75)' +
    ' var(--slopmissle-control-spacing, 8px);' +
    ' border: 1px solid var(--slopmissle-border-default, currentColor);' +
    ' border-radius: var(--slopmissle-control-radius, 6px);' +
    ' background: transparent; color: inherit; font: inherit; }',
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
