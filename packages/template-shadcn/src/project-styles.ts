import type { ApplicationPackageContext } from "@slopmissle/app-generator";

interface CssRule {
  selector: string;
  declarations: Record<string, string>;
}

function rule(selector: string, declarations: Record<string, string>): CssRule {
  return { selector, declarations };
}

function serializeRule(value: CssRule): string {
  const declarations = Object.entries(value.declarations)
    .map(([property, declaration]) => `  ${property}: ${declaration};`)
    .join("\n");
  return `${value.selector} {\n${declarations}\n}`;
}

const foundationRules: CssRule[] = [
  rule(":root", {
    "font-family": "var(--slopmissle-content-typography, Inter), ui-sans-serif, system-ui, sans-serif",
    color: "var(--slopmissle-content-foreground, #17211b)",
    background: "var(--slopmissle-surface-canvas, #f4f7f3)",
  }),
  rule("*", { "box-sizing": "border-box" }),
  rule("body", {
    margin: "0",
    "min-width": "320px",
    "min-height": "100vh",
    background: "var(--slopmissle-surface-canvas, #f4f7f3)",
  }),
  rule("button, input", { font: "inherit" }),
  rule("button", {
    appearance: "none",
    border: "0",
    cursor: "pointer",
  }),
  rule("button:focus-visible, input:focus-visible", {
    outline: "3px solid color-mix(in srgb, var(--slopmissle-accent-background, #176b45) 25%, transparent)",
    "outline-offset": "2px",
  }),
  rule("#root", {
    // Set a number design token with role `layout.content-width` to change the page width.
    width: "min(calc(var(--slopmissle-layout-content-width, 1120) * 1px), calc(100% - 32px))",
    margin: "0 auto",
    padding: "56px 0 80px",
  }),
  rule(".slopmissle-button", {
    display: "inline-flex",
    "align-items": "center",
    "justify-content": "center",
    "border-radius": "var(--slopmissle-control-radius, 10px)",
    "font-weight": "800",
    "white-space": "nowrap",
  }),
  rule(".slopmissle-button-default", {
    background: "var(--slopmissle-control-background, #176b45)",
    color: "var(--slopmissle-control-foreground, #fff)",
  }),
  rule(".slopmissle-button-outline", {
    border: "1px solid var(--slopmissle-border-default, #dce5dc)",
    background: "var(--slopmissle-surface-card, #fff)",
    color: "var(--slopmissle-content-foreground, #17211b)",
  }),
  rule(".slopmissle-button-default-size", { padding: "12px 16px" }),
  rule(".slopmissle-button-sm", { padding: "8px 11px", "font-size": ".8rem" }),
  rule(".slopmissle-button-lg", { padding: "14px 20px" }),
  rule(".slopmissle-button-icon", { width: "40px", height: "40px" }),
  rule(".slopmissle-input", {
    width: "100%",
    padding: "12px 13px",
    color: "var(--slopmissle-content-foreground, #17211b)",
    background: "var(--slopmissle-surface-subtle, #f7f9f7)",
    border: "1px solid var(--slopmissle-border-default, #dce5dc)",
    "border-radius": "var(--slopmissle-control-radius, 10px)",
  }),
  rule(".slopmissle-label", {
    display: "grid",
    gap: "7px",
    "font-size": ".86rem",
    "font-weight": "700",
    color: "var(--slopmissle-content-muted, #637067)",
  }),
  rule(".slopmissle-card", {
    background: "var(--slopmissle-surface-card, #fff)",
    border: "1px solid var(--slopmissle-border-default, #dce5dc)",
    "border-radius": "var(--slopmissle-component-radius, 18px)",
    "box-shadow": "0 1px 2px #15251a0a, 0 18px 50px #15251a0b",
  }),
  rule(".slopmissle-card-title", { margin: "0", "font-size": "1.25rem", "letter-spacing": "-.02em" }),
  rule(".slopmissle-form-card", { display: "grid", gap: "18px", padding: "24px" }),
];

const semanticRules: CssRule[] = [
  // Text takes the colour of what contains it, so a panel sets its lettering
  // once. Quiet text is a quieter colour, never a see-through one.
  rule('[data-slopmissle-recipe="text"][data-slopmissle-emphasis="low"]', { color: "var(--slopmissle-content-muted, inherit)" }),
  rule('[data-slopmissle-recipe="text"][data-slopmissle-tone="accent"]', { color: "var(--slopmissle-accent-background)" }),
  rule('[data-slopmissle-recipe="text"][data-slopmissle-tone="positive"]', { color: "var(--slopmissle-positive-background, var(--slopmissle-accent-background))" }),
  rule('[data-slopmissle-recipe="text"][data-slopmissle-tone="warning"]', { color: "var(--slopmissle-warning-background, var(--slopmissle-accent-background))" }),
  rule('[data-slopmissle-recipe="text"][data-slopmissle-tone="critical"]', { color: "var(--slopmissle-critical-background, var(--slopmissle-accent-background))" }),
  rule('[data-slopmissle-emphasis="high"]', { "font-weight": "800" }),
  rule('[data-slopmissle-recipe="control"]', { "border-radius": "var(--slopmissle-control-radius)" }),
  rule('[data-slopmissle-recipe="control"][data-slopmissle-density="compact"]', { "min-height": "40px" }),
  rule('[data-slopmissle-recipe="control"][data-slopmissle-density="comfortable"]', { "min-height": "48px" }),
  rule('[data-slopmissle-recipe="collection"]', { gap: "var(--slopmissle-collection-spacing)" }),
];

function collectVariants(value: unknown, variants: Set<string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectVariants(item, variants));
    return;
  }
  if (value === null || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const presentation = record.presentation;
  if (presentation && typeof presentation === "object") {
    const variant = (presentation as Record<string, unknown>).variant;
    if (typeof variant === "string") variants.add(variant);
  }
  Object.values(record).forEach((item) => collectVariants(item, variants));
}

export function emitShadcnPreviewStyles(ui: ApplicationPackageContext["ui"], applicationName: string): string {
  const variants = new Set<string>();
  collectVariants(ui.surfaces, variants);
  const selected = [...variants]
    .sort();
  return [
    `/* Project-owned styles for ${applicationName}. */`,
    "/* Target one node with [data-slopmissle-id=\"<canonical-surface-id>.<render-path>\"]. */",
    "/* Actions, forms, components, collections, and routes expose their canonical IDs too. */",
    `/* Authored variants (project vocabulary, intentionally unstyled by the framework): ${selected.join(", ")} */`,
    "",
    ...[...foundationRules, ...semanticRules].map(serializeRule).flatMap((value) => [value, ""]),
  ].join("\n");
}

export function emitShadcnProjectStyles(context: ApplicationPackageContext): string {
  return `@import "./theme.generated.css";\n${emitShadcnPreviewStyles(context.ui, context.applicationName)}`;
}
