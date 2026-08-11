import { semanticRendererStyleTemplate } from "@slopmissle/renderer";
import { createRendererTemplatePackage } from "@slopmissle/renderer-template";
import type { UiTheme } from "@slopmissle/ui";

export function createPreviewRendererPackage(theme: UiTheme) {
  const tokenBindings = Object.fromEntries(theme.tokens.map((token) => [token.role, token.role]));
  const styleTemplate = {
    ...semanticRendererStyleTemplate,
    id: `slopmissle-editor-preview.${theme.id}`,
    name: `${theme.name} live preview styles`,
    entries: semanticRendererStyleTemplate.entries.map((entry) => ({ ...entry, tokenBindings })),
  };
  return createRendererTemplatePackage({
    schemaVersion: 1,
    id: "slopmissle-editor-preview",
    name: "Slopmissle Editor Preview",
    version: "1.0.0",
    description: "Sandboxed semantic preview using authored design tokens",
    compatibility: { rendererContract: 1, uiIr: 1, rendererPlan: 1 },
    platforms: ["dom"],
    requiredHostCapabilities: ["accessibility", "actions", "semantic-styling"],
    dependencies: [],
    catalog: ["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"]
      .map((component) => ({ component, platforms: ["dom" as const] })),
    tokenRequirements: theme.tokens.map((token) => ({ role: token.role, category: token.category })),
    styleTemplate,
  });
}
