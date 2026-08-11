import type {
  ApplicationPackageContext,
  ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import {
  assertRendererTemplateUiTheme,
  createRendererTemplatePackage,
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
    case "component": return { padding: compact ? 10 : 16, borderRadius: tokens["component.radius"], backgroundColor: tokens["component.background"] ?? tokens["surface.card"] };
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

function emitProjectStyles(context: ApplicationPackageContext, mode: string): string {
  const ids = new Set<string>();
  collectStyleIds(context.ui.surfaces, ids);
  const tokens = tokenValues(context, mode);
  const presentations = new Map<string, AuthoredPresentation>();
  collectPresentations(context.ui.surfaces, presentations);
  const variants = Object.fromEntries([...presentations].sort(([left], [right]) => left.localeCompare(right)).map(
    ([variant, presentation]) => [variant, presentationStyle(presentation, tokens)],
  ));
  const responsive = {};
  const idStyles = Object.fromEntries([...ids].sort().map((id) => [id, {}]));
  return `/* Project-owned Expo styles for ${context.applicationName}. Generated once; safe to edit. */\n` +
    `/* Every authored render identity is listed in ids for precise native overrides. */\n` +
    `export const projectStyles = ${JSON.stringify({ ids: idStyles, variants, responsive }, null, 2)} as const;\n`;
}

/** Native semantic template assets; Application IR remains framework-neutral. */
export function expoApplicationTemplateTarget(mode = "light"): ApplicationTargetContributor {
  return {
    id: "expo-native",
    role: "template",
    provides: ["template:native", "template:expo-native"],
    requires: ["renderer:native"],
    emit: (context) => {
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
              `export { projectStyles } from "./styles.js";\n` +
              `export const shellStyles = ${JSON.stringify(shellStyles(tokenValues(context, mode)), null, 2)} as const;\n` +
              `export const breakpoints = ${JSON.stringify(breakpointValues(context, mode), null, 2)} as const;\n`,
          },
        ],
      };
    },
  };
}
