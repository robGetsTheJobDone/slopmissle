import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ApplicationPackageContext } from "@slopmissle/app-generator";
import { compileProject } from "@slopmissle/dsl";
import { RendererTemplatePackageError } from "@slopmissle/renderer-template";
import { expoApplicationTemplateTarget } from "@slopmissle/template-expo";
import { shadcnApplicationTemplateTarget } from "@slopmissle/template-shadcn";

function templateContext(): ApplicationPackageContext {
  const application = compileProject(
    readFileSync(resolve("examples/restaurant/app.slop"), "utf8"),
  ).application;
  const ui = JSON.parse(
    readFileSync(resolve("examples/restaurant/generated/application.ui.json"), "utf8"),
  ) as ApplicationPackageContext["ui"];
  return {
    application,
    applicationName: "LocalBistro",
    targetName: "Production",
    ui,
    manifest: {} as ApplicationPackageContext["manifest"],
  };
}

function emittedFile(
  target: ReturnType<typeof expoApplicationTemplateTarget> | ReturnType<typeof shadcnApplicationTemplateTarget>,
  context: ApplicationPackageContext,
  path: string,
): string {
  return target.emit(context).files?.find((file) => file.path === path)?.contents ?? "";
}

describe("application template target contracts", () => {
  it("fails both templates explicitly when canonical UI has no theme", () => {
    const context = templateContext();
    const withoutTheme = { ...context, ui: { ...context.ui, themes: [] } };
    expect(() => expoApplicationTemplateTarget().emit(withoutTheme)).toThrow(
      new RendererTemplatePackageError(["Expo native template requires an application design-token theme"]),
    );
    expect(() => shadcnApplicationTemplateTarget().emit(withoutTheme)).toThrow(
      /requires an application design-token theme/,
    );
  });

  it("emits deterministic Expo presentation variants and rejects undeclared responsive breakpoints", () => {
    const context = templateContext();
    const surface = structuredClone(context.ui.surfaces[0]!);
    const source = surface.nodes[0]!;
    const presentations = [
      ["image", "neutral", "regular", "comfortable"],
      ["control", "accent", "high", "compact"],
      ["component", "critical", "low", "comfortable"],
      ["component", "neutral", "regular", "compact"],
      ["collection", "critical", "regular", "compact"],
      ["collection", "neutral", "regular", "comfortable"],
      ["layout", "neutral", "regular", "comfortable"],
      ["layout", "neutral", "regular", "compact"],
      ["unknown", "neutral", "regular", "comfortable"],
    ] as const;
    surface.nodes = presentations.map(([recipe, tone, emphasis, density], index) => ({
      ...structuredClone(source),
      styleId: `synthetic.${index}`,
      presentation: {
        ...source.presentation,
        recipe,
        variant: `variant-${index}`,
        tone,
        emphasis,
        density,
      },
    })) as typeof surface.nodes;
    const synthetic = {
      ...context,
      ui: { ...context.ui, surfaces: [surface] },
    };
    const styles = emittedFile(expoApplicationTemplateTarget(), synthetic, "src/styles.ts");
    expect(styles).toContain('"variant-0": {}');
    expect(styles).toContain('"minHeight": 40');
    // Component instances are layout only until a design style says otherwise.
    expect(styles).not.toContain('"padding": 16');
    expect(styles).not.toContain('"padding": 10');
    expect(styles).toContain('"gap": 8');
    expect(styles).toContain('"gap": 16');
    expect(styles).toContain('"variant-8": {}');
    expect(styles.indexOf('"variant-0"')).toBeLessThan(styles.indexOf('"variant-8"'));

    const responsiveSurface = {
      ...structuredClone(context.ui.surfaces[0]!),
      responsiveColumns: [{ breakpoint: "tablet" }, null, {}],
    };
    expect(() => expoApplicationTemplateTarget().emit({
      ...context,
      ui: { ...context.ui, surfaces: [responsiveSurface] },
    })).toThrow(/viewport\.breakpoint\.tablet/);

    const fallbackTheme = structuredClone(context.ui.themes[0]!);
    fallbackTheme.tokens = fallbackTheme.tokens.filter((token) => token.role !== "component.background");
    const fallbackColor = fallbackTheme.tokens.find((token) => token.category === "color")!;
    fallbackTheme.tokens.push({
      ...structuredClone(fallbackColor),
      id: "design-token.synthetic-surface-card",
      name: "SyntheticSurfaceCard",
      role: "surface.card",
    });
    const surfaceCard = fallbackTheme.tokens.at(-1)!.values.find((value) => value.mode === "light")!.value;
    const fallbackShell = emittedFile(expoApplicationTemplateTarget(), {
      ...context,
      ui: { ...context.ui, surfaces: [], themes: [fallbackTheme] },
    }, "src/shell-styles.generated.ts");
    expect(fallbackShell).toContain(`"backgroundColor": ${JSON.stringify(String(surfaceCard))}`);
  });

  it("serializes Shadcn token units, alternate modes, and authentication assets", () => {
    const context = templateContext();
    const theme = structuredClone(context.ui.themes[0]!);
    const spacing = theme.tokens.find((token) => token.category === "spacing")!;
    spacing.values = spacing.values.map((value) => ({
      ...value,
      value: value.mode === "light" ? 12 : 13,
    }));
    const radius = theme.tokens.find((token) => token.category === "radius")!;
    radius.values = radius.values.map((value) => ({
      ...value,
      value: value.mode === "light" ? 9 : 10,
    }));
    const authentication = compileProject(
      readFileSync(resolve("examples/private-club/app.slop"), "utf8"),
    ).application.authentication!;
    const synthetic = {
      ...context,
      application: { ...context.application, authentication },
      ui: { ...context.ui, themes: [theme] },
    };
    const target = shadcnApplicationTemplateTarget("light");
    const contribution = target.emit(synthetic);
    const css = contribution.files?.find((file) => file.path === "src/theme.generated.css")?.contents ?? "";
    expect(css).toContain(`--slopmissle-${spacing.role.replaceAll(".", "-")}:12px`);
    expect(css).toContain(`--slopmissle-${radius.role.replaceAll(".", "-")}:9px`);
    expect(contribution.files?.map((file) => file.path)).toContain("src/authentication.generated.css");

    const darkCss = emittedFile(shadcnApplicationTemplateTarget("dark"), synthetic, "src/theme.generated.css");
    expect(darkCss).toContain(`--slopmissle-${spacing.role.replaceAll(".", "-")}:13px`);
    expect(darkCss).toContain(`--slopmissle-${radius.role.replaceAll(".", "-")}:10px`);

    // With no explicit mode the design system's `default` decides, and the
    // other mode stays reachable through data-slopmissle-mode.
    const darkByDefault = {
      ...synthetic,
      manifest: { ...synthetic.manifest, designSystem: { ...synthetic.manifest.designSystem!, defaultMode: "dark" } },
    };
    const defaulted = shadcnApplicationTemplateTarget().emit(darkByDefault);
    const defaultedCss = defaulted.files?.find((file) => file.path === "src/theme.generated.css")?.contents ?? "";
    // An application with sign-in pulls the authentication sheet in first.
    const [importRule, rootRule, alternateRule] = defaultedCss.split("\n");
    expect(importRule).toBe('@import "./authentication.generated.css";');
    expect(rootRule).toMatch(/^:root \{/);
    expect(rootRule).toContain(`--slopmissle-${radius.role.replaceAll(".", "-")}:10px`);
    expect(alternateRule).toMatch(/^:root\[data-slopmissle-mode="light"\] \{/);
    expect(alternateRule).toContain(`--slopmissle-${radius.role.replaceAll(".", "-")}:9px`);
    expect(defaulted.files?.find((file) => file.path === "src/renderer-template.config.generated.ts")?.contents)
      .toContain('export const templateMode = "dark";');
  });

  it("rejects colliding token roles and declaration-breaking CSS values", () => {
    const context = templateContext();
    const theme = structuredClone(context.ui.themes[0]!);
    const color = theme.tokens.find((token) => token.category === "color")!;
    theme.tokens.push(
      { ...structuredClone(color), id: "design-token.foo-dash", name: "FooDash", role: "content.foo-bar" },
      { ...structuredClone(color), id: "design-token.foo-dot", name: "FooDot", role: "content.foo.bar" },
    );
    expect(() => shadcnApplicationTemplateTarget().emit({
      ...context,
      ui: { ...context.ui, surfaces: [], themes: [theme] },
    })).toThrow(/content\.foo-bar and content\.foo\.bar collide/);

    const unsafeTheme = structuredClone(context.ui.themes[0]!);
    const unsafe = unsafeTheme.tokens.find((token) => token.category === "color")!;
    unsafe.values = unsafe.values.map((value) => ({ ...value, value: "red;}body{display:none" }));
    expect(() => shadcnApplicationTemplateTarget().emit({
      ...context,
      ui: { ...context.ui, surfaces: [], themes: [unsafeTheme] },
    })).toThrow(/unsafe CSS custom-property value/);
  });
});
