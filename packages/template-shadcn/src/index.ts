import type {
  ApplicationPackageContext,
  ApplicationTargetContributor,
} from "@slopmissle/app-generator";
import {
  extendRendererStyleTemplate,
  semanticRendererStyleTemplate,
} from "@slopmissle/renderer";
import {
  assertRendererTemplateUiTheme,
  createRendererTemplatePackage,
  cssCustomPropertyName,
  emitDesignStyleCss,
  emitDomHostMechanicsCss,
  RendererTemplatePackageError,
} from "@slopmissle/renderer-template";
import { readFileSync } from "node:fs";
import { emitShadcnProjectStyles } from "./project-styles.js";

export { emitShadcnProjectStyles } from "./project-styles.js";

const styleTemplate = extendRendererStyleTemplate(semanticRendererStyleTemplate, {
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
    {
      selector: { primitive: "control", recipe: "control", variant: "secondary" },
      component: "Button",
      resolvedVariant: "outline",
      tokenBindings: {},
      properties: { variant: "outline", size: "sm" },
    },
    {
      selector: { primitive: "container", recipe: "layout", variant: "card" },
      component: "Card",
      tokenBindings: {},
      properties: {},
    },
    {
      selector: { primitive: "form", recipe: "control", variant: "card" },
      component: "FormCard",
      tokenBindings: {},
      properties: {},
    },
  ],
});

export const shadcnRendererTemplatePackage = createRendererTemplatePackage({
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
    ...["container", "text", "image", "control", "form", "component", "slot", "fragment", "collection"].map(
      (component) => ({ component, platforms: ["dom" as const] }),
    ),
    ...["Button", "Input", "Label", "Card", "CardTitle", "FormCard"].map((component) => ({
      component,
      description: `shadcn ${component} source component`,
      platforms: ["dom" as const],
    })),
  ],
  tokenRequirements: [
    { role: "control.background", category: "color" },
    { role: "control.foreground", category: "color" },
    { role: "control.radius", category: "radius" },
    { role: "control.spacing", category: "spacing" },
  ],
  styleTemplate,
});

const cssTokenName = cssCustomPropertyName;

/**
 * Declared design styles ride in the always-regenerated theme sheet, which the
 * project-owned styles.css already imports. Existing projects therefore pick
 * them up without touching their preserved stylesheet.
 */
function designStyleSheet(context: ApplicationPackageContext, mode: string): string {
  const css = emitDesignStyleCss(context.ui, mode);
  return css === "" ? "" : `\n${css}`;
}

function themeVariables(context: ApplicationPackageContext, mode: string): string {
  // emit validates the selected theme and mode before serialization, including
  // the required per-mode value for every token.
  const theme = context.ui.themes[0]!;
  const rolesByProperty = new Map<string, string>();
  return theme.tokens.map((token) => {
    const property = cssTokenName(token.role);
    const previousRole = rolesByProperty.get(property);
    if (previousRole !== undefined && previousRole !== token.role) {
      throw new RendererTemplatePackageError([
        `Theme token roles ${previousRole} and ${token.role} collide as CSS property ${property}`,
      ]);
    }
    rolesByProperty.set(property, token.role);
    const selected = token.values.find((value) => value.mode === mode)!;
    const raw = selected.value;
    if (typeof raw === "string" && (/[\x00-\x1f\x7f;{}]/.test(raw) || raw.includes("/*") || raw.includes("*/"))) {
      throw new RendererTemplatePackageError([
        `Theme token ${token.role} contains an unsafe CSS custom-property value`,
      ]);
    }
    const value = typeof raw === "number" && ["spacing", "radius"].includes(token.category)
      ? `${raw}px`
      : String(raw);
    return `${cssTokenName(token.role)}:${value}`;
  }).join(";");
}

/** Every non-default mode stays reachable: set `data-slopmissle-mode` on the root element. */
function alternateModeRules(context: ApplicationPackageContext, defaultMode: string): string {
  const modes = context.ui.themes[0]?.modes ?? [];
  return modes
    .filter((mode) => mode !== defaultMode)
    .map((mode) => `:root[data-slopmissle-mode="${mode}"] { ${themeVariables(context, mode)} }\n`)
    .join("");
}

function templateAsset(name: string): string {
  return readFileSync(new URL(`../assets/${name}`, import.meta.url), "utf8");
}

/** A DOM template package. It contributes assets; it does not alter Application IR. */
export function shadcnApplicationTemplateTarget(requestedMode?: string): ApplicationTargetContributor {
  return {
    id: "shadcn",
    role: "template",
    provides: ["template:dom", "template:react-dom", "template:shadcn"],
    requires: ["renderer:react"],
    emit: (context) => {
      // An explicit mode wins; otherwise the design system's `default` decides.
      const mode = requestedMode ?? context.manifest?.designSystem?.defaultMode ?? "light";
      const theme = context.ui.themes[0];
      if (!theme) throw new RendererTemplatePackageError([
        `Template ${shadcnRendererTemplatePackage.id} requires an application design-token theme`,
      ]);
      assertRendererTemplateUiTheme(
        shadcnRendererTemplatePackage,
        context.ui.surfaces.flatMap((surface) => surface.nodes),
        theme,
        mode,
      );
      return {
      dependencies: {
        "@radix-ui/react-slot": "^1.3.3",
        "@slopmissle/renderer-template": "workspace:*",
        "class-variance-authority": "^0.7.1",
        "clsx": "^2.1.1",
        "tailwind-merge": "^3.6.0",
      },
      files: [
        {
          path: "src/renderer-template.generated.tsx",
          contents: templateAsset("renderer-template.tsx"),
        },
        {
          path: "src/renderer-template.config.generated.ts",
          contents: `// Generated template data. Do not edit.\nexport const rendererTemplatePackageDocument = ${JSON.stringify(shadcnRendererTemplatePackage, null, 2)};\nexport const templateMode = ${JSON.stringify(mode)};\n`,
        },
        {
          path: "src/theme.generated.css",
          // The theme sheet is the one every project stylesheet imports, so the
          // sign-in screen's sheet rides along with it.
          contents: `${context.application.authentication ? '@import "./authentication.generated.css";\n' : ""}:root { ${themeVariables(context, mode)} }\n${alternateModeRules(context, mode)}\n${emitDomHostMechanicsCss()}${designStyleSheet(context, mode)}`,
        },
        ...(context.application.authentication ? [{
          path: "src/authentication.generated.css",
          contents: `.slopmissle-auth-shell{min-height:70vh;display:grid;place-items:center;padding:var(--slopmissle-layout-spacing);font-family:var(--slopmissle-content-typography);color:var(--slopmissle-content-foreground)}.slopmissle-auth-card{width:min(100%,460px);display:grid;gap:var(--slopmissle-collection-spacing);padding:calc(var(--slopmissle-layout-spacing) * 2);border:1px solid var(--slopmissle-border-default);border-radius:var(--slopmissle-component-radius);background:var(--slopmissle-component-background)}.slopmissle-auth-card h1,.slopmissle-auth-card p{margin:0}.slopmissle-auth-card h1{font-size:clamp(2rem,8vw,3.5rem);letter-spacing:-.055em;line-height:.95}.slopmissle-auth-card p{color:var(--slopmissle-content-muted);line-height:1.55}.slopmissle-auth-form{display:grid;gap:var(--slopmissle-collection-spacing)}.slopmissle-auth-form label{display:grid;gap:var(--slopmissle-control-spacing);font-weight:700}.slopmissle-auth-form input{min-height:48px;padding:0 var(--slopmissle-layout-spacing);border:1px solid var(--slopmissle-border-default);border-radius:var(--slopmissle-control-radius);background:transparent;color:inherit;font:inherit}.slopmissle-auth-button{min-height:48px;padding:0 var(--slopmissle-layout-spacing);border:0;border-radius:var(--slopmissle-control-radius);background:var(--slopmissle-control-background);color:var(--slopmissle-control-foreground);font:inherit;font-weight:800;cursor:pointer}.slopmissle-auth-button.secondary{border:1px solid var(--slopmissle-border-default);background:transparent;color:inherit}.slopmissle-auth-actions{display:flex;gap:var(--slopmissle-control-spacing);flex-wrap:wrap}.slopmissle-auth-error{color:var(--slopmissle-accent-background)!important}.slopmissle-auth-toolbar{position:fixed;right:var(--slopmissle-layout-spacing);bottom:var(--slopmissle-layout-spacing);z-index:1000;display:flex;gap:var(--slopmissle-control-spacing);padding:var(--slopmissle-control-spacing);border:1px solid var(--slopmissle-border-default);border-radius:var(--slopmissle-control-radius);background:var(--slopmissle-component-background)}.slopmissle-auth-toolbar button{min-height:38px;padding:0 var(--slopmissle-layout-spacing);border:0;border-radius:var(--slopmissle-control-radius);background:var(--slopmissle-control-background);color:var(--slopmissle-control-foreground);font-weight:800;cursor:pointer}.slopmissle-auth-list{display:grid;gap:var(--slopmissle-collection-spacing)}.slopmissle-auth-application{display:grid;gap:var(--slopmissle-control-spacing);padding:var(--slopmissle-layout-spacing);border:1px solid var(--slopmissle-border-default);border-radius:var(--slopmissle-control-radius)}.slopmissle-auth-application strong{overflow-wrap:anywhere}`,
        }] : []),
        {
          path: "src/styles.css",
          contents: emitShadcnProjectStyles(context),
          writeMode: "preserve",
        },
      ],
      };
    },
  };
}
