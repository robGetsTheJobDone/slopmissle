import type {
  ApplicationPackageContext,
  ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import {
  assertRendererTemplateUiTheme,
  createRendererTemplatePackage,
  emitDesignStyleNative,
  RendererTemplatePackageError,
} from "@slopmissle/renderer-template";

export const expoNativeRendererTemplatePackage = createRendererTemplatePackage({
  schemaVersion: 1,
  id: "expo-native",
  name: "Expo native semantic primitives",
  version: "1.0.0",
  description: "Native semantic template for Expo and React Native primitive catalogs",
  compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
  platforms: ["native"],
  requiredHostCapabilities: [
    "accessibility", "actions", "components", "flex-layout", "navigation",
    "reactivity", "semantic-styling", "slots",
  ],
  dependencies: [
    { name: "expo", versionRange: ">=54 <58", optional: false },
    { name: "react-native", versionRange: ">=0.81 <0.87", optional: false },
  ],
  catalog: [
    ...["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map(
      (component) => ({ component, platforms: ["native" as const] }),
    ),
  ],
  tokenRequirements: [],
  styleTemplate: semanticRendererStyleTemplate,
});

function tokenValues(context: ApplicationPackageContext, mode: string): Record<string, string | number> {
  // Every caller first validates this theme and mode through
  // assertRendererTemplateUiTheme, so a matching value is guaranteed here.
  const theme = context.ui.themes[0]!;
  return Object.fromEntries(theme.tokens.map((token) => {
    const selected = token.values.find((value) => value.mode === mode)!;
    return [token.role, selected.value];
  }));
}

function collectStyleIds(value: unknown, ids: Set<string>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectStyleIds(item, ids));
    return;
  }
  if (value === null || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  if (typeof record.styleId === "string") ids.add(record.styleId);
  Object.values(record).forEach((item) => collectStyleIds(item, ids));
}

interface AuthoredPresentation {
  recipe: string;
  tone: string;
  emphasis: string;
  density: string;
}

function collectPresentations(value: unknown, presentations: Map<string, AuthoredPresentation>): void {
  if (Array.isArray(value)) {
    value.forEach((item) => collectPresentations(item, presentations));
    return;
  }
  if (value === null || typeof value !== "object") return;
  const record = value as Record<string, unknown>;
  const candidate = record.presentation;
  if (candidate && typeof candidate === "object") {
    const presentation = candidate as Record<string, unknown>;
    if (
      typeof presentation.variant === "string" &&
      typeof presentation.recipe === "string" &&
      typeof presentation.tone === "string" &&
      typeof presentation.emphasis === "string" &&
      typeof presentation.density === "string"
    ) presentations.set(presentation.variant, presentation as unknown as AuthoredPresentation);
  }
  Object.values(record).forEach((item) => collectPresentations(item, presentations));
}

function presentationStyle(
  presentation: AuthoredPresentation,
  tokens: Record<string, string | number>,
): Record<string, unknown> {
  const foreground = presentation.tone === "accent"
    ? tokens["accent.background"]
    : presentation.tone === "critical"
      ? tokens["critical.background"] ?? tokens["accent.background"]
      : tokens["content.foreground"];
  const weight = presentation.emphasis === "high" ? "800" : presentation.emphasis === "low" ? "400" : "600";
  const compact = presentation.density === "compact";
  switch (presentation.recipe) {
    case "text": return { color: foreground, fontWeight: weight };
    case "image": return {};
    case "control": return { minHeight: compact ? 40 : 48, paddingHorizontal: compact ? 10 : 14, paddingVertical: compact ? 8 : 12, borderRadius: tokens["control.radius"] };
    // Like the web scaffold, a component instance is layout only until a
    // design style gives it a surface.
    case "component": return {};
    case "collection": return { gap: compact ? 8 : 12 };
    case "layout": return { gap: compact ? 10 : 16 };
    default: return {};
  }
}

function shellStyles(tokens: Record<string, string | number>) {
  return {
    tabBar: { minHeight: 64, flexDirection: "row", alignItems: "stretch", padding: 6, gap: 4, marginHorizontal: 12, marginVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: String(tokens["border.default"]), backgroundColor: String(tokens["component.background"] ?? tokens["surface.card"]) },
    tab: { flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderRadius: 14 },
    tabSelected: { backgroundColor: String(tokens["control.background"]) },
    tabText: { color: String(tokens["content.muted"]), fontSize: 12, fontWeight: "800" },
    tabTextSelected: { color: String(tokens["control.foreground"]) },
    applicationRoot: { flex: 1, backgroundColor: String(tokens["surface.canvas"]) },
    // The screen column. `layout.content-width` caps it on wide screens, as it
    // caps the page on the web; a phone is narrower than any sensible cap.
    content: typeof tokens["layout.content-width"] === "number"
      ? { flex: 1, width: "100%", maxWidth: tokens["layout.content-width"], alignSelf: "center" }
      : { flex: 1 },
  };
}

function breakpointValues(context: ApplicationPackageContext, mode: string): Record<string, number> {
  const tokens = tokenValues(context, mode);
  const breakpoints = Object.fromEntries(Object.entries(tokens).flatMap(([role, value]) =>
    role.startsWith("viewport.breakpoint.") && typeof value === "number"
      ? [[role.slice("viewport.breakpoint.".length), value] as const]
      : [],
  ));
  const required = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(visit); return; }
    if (!value || typeof value !== "object") return;
    const record = value as Record<string, unknown>;
    if (Array.isArray(record.responsiveColumns)) {
      for (const entry of record.responsiveColumns) {
        if (entry && typeof entry === "object" && typeof (entry as Record<string, unknown>).breakpoint === "string") required.add(String((entry as Record<string, unknown>).breakpoint));
      }
    }
    Object.values(record).forEach(visit);
  };
  visit(context.ui.surfaces);
  const missing = [...required].filter((name) => breakpoints[name] === undefined);
  if (missing.length > 0) throw new RendererTemplatePackageError(missing.map((name) => `Expo responsive grid requires numeric design token viewport.breakpoint.${name}`));
  return breakpoints;
}

/**
 * Layers the project-owned styles.ts over the generated design styles, so the
 * hand-edited file stays the escape hatch and the declarations stay the default.
 */
function emitDesignStyleModule(context: ApplicationPackageContext, mode: string): string {
  if ((context.ui.styles ?? []).length === 0) return `export { projectStyles } from "./styles.js";\n`;
  const tokens = tokenValues(context, mode);
  const presentations = new Map<string, AuthoredPresentation>();
  collectPresentations(context.ui.surfaces, presentations);
  const design = emitDesignStyleNative(context.ui, mode);
  // Recipe defaults (control height, text weight) sit under the declared look.
  const variants = Object.fromEntries(Object.entries(design.variants).map(([variant, style]) => {
    const presentation = presentations.get(variant);
    return [variant, { ...(presentation ? presentationStyle(presentation, tokens) : {}), ...style }];
  }));
  return `import { projectStyles as authoredStyles } from "./styles.js";\n` +
    `type StyleMap = Readonly<Record<string, Readonly<Record<string, unknown>>>>;\n` +
    `type StyleLayer = { ids?: StyleMap; variants?: StyleMap };\n` +
    `type StyleSheet = StyleLayer & { responsive?: Readonly<Record<string, StyleLayer>>; states?: Readonly<Record<string, StyleLayer>>; parts?: Readonly<Record<string, StyleLayer>> };\n` +
    `function layerMaps(base: StyleMap = {}, over: StyleMap = {}): StyleMap {\n` +
    `  const merged: Record<string, Readonly<Record<string, unknown>>> = { ...base };\n` +
    `  for (const [key, style] of Object.entries(over)) merged[key] = { ...merged[key], ...style };\n` +
    `  return merged;\n` +
    `}\n` +
    `function layer(base: StyleLayer = {}, over: StyleLayer = {}): StyleLayer {\n` +
    `  return { ids: layerMaps(base.ids, over.ids), variants: layerMaps(base.variants, over.variants) };\n` +
    `}\n` +
    `function layerGroups(base: Readonly<Record<string, StyleLayer>> = {}, over: Readonly<Record<string, StyleLayer>> = {}) {\n` +
    `  return Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over)])].map((key) => [key, layer(base[key], over[key])]));\n` +
    `}\n` +
    `/** Generated from designStyle declarations. Do not edit: change the .slop source. */\n` +
    `export const designStyles: StyleSheet = ${JSON.stringify({ variants, states: design.states, responsive: design.responsive, parts: design.parts }, null, 2)};\n` +
    `const authored: StyleSheet = authoredStyles;\n` +
    `export const projectStyles: StyleSheet = {\n` +
    `  ...layer(designStyles, authored),\n` +
    `  responsive: layerGroups(designStyles.responsive, authored.responsive),\n` +
    `  states: layerGroups(designStyles.states, authored.states),\n` +
    `  parts: layerGroups(designStyles.parts, authored.parts),\n` +
    `};\n`;
}

function emitProjectStyles(context: ApplicationPackageContext, mode: string): string {
  const ids = new Set<string>();
  collectStyleIds(context.ui.surfaces, ids);
  const tokens = tokenValues(context, mode);
  const presentations = new Map<string, AuthoredPresentation>();
  collectPresentations(context.ui.surfaces, presentations);
  // A variant with a declared design style is owned by that declaration; the
  // scaffold leaves it empty so a stale default cannot shadow the declared look.
  const declared = new Set((context.ui.styles ?? []).map((style) => style.variant));
  const variants = Object.fromEntries([...presentations].sort(([left], [right]) => left.localeCompare(right)).map(
    ([variant, presentation]) => [variant, declared.has(variant) ? {} : presentationStyle(presentation, tokens)],
  ));
  const responsive = {};
  const idStyles = Object.fromEntries([...ids].sort().map((id) => [id, {}]));
  return `/* Project-owned Expo styles for ${context.applicationName}. Generated once; safe to edit. */\n` +
    `/* Every authored render identity is listed in ids for precise native overrides. */\n` +
    `export const projectStyles = ${JSON.stringify({ ids: idStyles, variants, responsive }, null, 2)} as const;\n`;
}

/** Native semantic template assets; Application IR remains framework-neutral. */
export function expoApplicationTemplateTarget(requestedMode?: string): ApplicationTargetContributor {
  return {
    id: "expo-native",
    role: "template",
    provides: ["template:native", "template:expo-native"],
    requires: ["renderer:native"],
    emit: (context) => {
      // An explicit mode wins; otherwise the design system's `default` decides.
      const mode = requestedMode ?? context.manifest?.designSystem?.defaultMode ?? "light";
      const theme = context.ui.themes[0];
      if (!theme) throw new RendererTemplatePackageError([
        "Expo native template requires an application design-token theme",
      ]);
      assertRendererTemplateUiTheme(
        expoNativeRendererTemplatePackage,
        context.ui.surfaces.flatMap((surface) => surface.nodes),
        theme,
        mode,
      );
      return {
        dependencies: { "@slopmissle/renderer-template": "workspace:*" },
        files: [
          {
            path: "src/renderer-template.generated.ts",
            contents: `import { parseRendererTemplatePackage } from "@slopmissle/renderer-template";\nexport const rendererTemplatePackage = parseRendererTemplatePackage(${JSON.stringify(expoNativeRendererTemplatePackage, null, 2)});\nexport const templateMode = ${JSON.stringify(mode)};\nexport const componentCatalog = {};\n`,
          },
          {
            path: "src/styles.ts",
            contents: emitProjectStyles(context, mode),
            writeMode: "preserve",
          },
          {
            path: "src/shell-styles.generated.ts",
            contents: `// Generated from canonical design tokens and renderer shell semantics. Do not edit.\n` +
              emitDesignStyleModule(context, mode) +
              `export const shellStyles = ${JSON.stringify(shellStyles(tokenValues(context, mode)), null, 2)} as const;\n` +
              `export const breakpoints = ${JSON.stringify(breakpointValues(context, mode), null, 2)} as const;\n`,
          },
        ],
      };
    },
  };
}
