import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// PR #1 rewrote the shadcn renderer template to be React 19-idiomatic:
// every component is a plain function component whose ref arrives through
// React.ComponentProps as a regular prop, instead of a React.forwardRef
// wrapper with a manual displayName. These tests lock that in for the
// template asset and for every checked-in application that embeds it.

const templateAssetPath = resolve(
  "packages/template-shadcn/assets/renderer-template.tsx",
);

const embeddedCopies = [
  "examples/private-club/generated/src/renderer-template.generated.tsx",
  "examples/private-club/generated-postgres-react/src/renderer-template.generated.tsx",
  "examples/restaurant-sqlite/generated/src/renderer-template.generated.tsx",
  "examples/tinder/generated/src/renderer-template.generated.tsx",
] as const;

const components = [
  { name: "Button", props: "ButtonProps" },
  { name: "Input", props: 'React.ComponentProps<"input">' },
  { name: "Label", props: 'React.ComponentProps<"label">' },
  { name: "Card", props: 'React.ComponentProps<"div">' },
  { name: "FormCard", props: 'React.ComponentProps<"form">' },
  { name: "CardTitle", props: 'React.ComponentProps<"h2">' },
] as const;

const templateAsset = readFileSync(templateAssetPath, "utf8");

describe("shadcn renderer template emits React 19-idiomatic components", () => {
  it("no longer uses the deprecated forwardRef API anywhere in the template", () => {
    expect(templateAsset).not.toContain("forwardRef");
  });

  it("no longer assigns manual displayName metadata", () => {
    expect(templateAsset).not.toContain("displayName");
  });

  it.each(components)(
    "declares $name as a plain function component typed by $props",
    ({ name, props }) => {
      // Plain function declaration, not `export const X = React.forwardRef(...)`.
      expect(templateAsset).toMatch(new RegExp(`export function ${name}\\(`));
      expect(templateAsset).not.toMatch(
        new RegExp(`export const ${name}\\s*=`),
      );
      // The props type carries ref as a regular prop (React 19 semantics):
      // ButtonProps extends React.ComponentProps<"button">, the rest use
      // React.ComponentProps<"element"> directly.
      const declaration = templateAsset.slice(
        templateAsset.indexOf(`export function ${name}(`),
      );
      expect(declaration.slice(0, declaration.indexOf(")"))).toContain(props);
    },
  );

  it("types ButtonProps over React.ComponentProps so ref flows as a prop", () => {
    expect(templateAsset).toMatch(
      /export interface ButtonProps\s+extends React\.ComponentProps<"button">/,
    );
    // The old shape spelled out element types for forwardRef; those must not
    // come back.
    expect(templateAsset).not.toMatch(/HTML\w+Element/);
  });

  it("spreads remaining props without threading a separate ref argument", () => {
    // forwardRef render callbacks received `(props, ref)` and re-attached
    // `ref={ref}`; the React 19 shape has neither.
    expect(templateAsset).not.toMatch(/\bref=\{ref\}/);
    expect(templateAsset).not.toMatch(/,\s*ref\)\s*=>/);
  });

  it("keeps the full component catalog exported", () => {
    const catalog = templateAsset.slice(
      templateAsset.indexOf("export const componentCatalog"),
    );
    for (const { name } of components) expect(catalog).toContain(`  ${name},`);
  });

  it.each(embeddedCopies)(
    "embeds the template byte-for-byte in %s",
    (copy) => {
      // The app generator copies the asset verbatim, so every checked-in
      // React application must carry the exact React 19 template.
      expect(readFileSync(resolve(copy), "utf8")).toBe(templateAsset);
    },
  );
});

describe("the template asset typechecks inside this repository", () => {
  it("is included in the repo tsconfig via packages/**/*.tsx", () => {
    const tsconfig = readFileSync(resolve("tsconfig.json"), "utf8");
    expect(JSON.parse(tsconfig).include).toContain("packages/**/*.tsx");
  });

  it("ships the generation-time config stub the asset imports", () => {
    const stub = readFileSync(
      resolve(
        "packages/template-shadcn/assets/renderer-template.config.generated.d.ts",
      ),
      "utf8",
    );
    expect(stub).toContain(
      "export declare const rendererTemplatePackageDocument: unknown;",
    );
    expect(stub).toContain("export declare const templateMode: string;");
  });
});
