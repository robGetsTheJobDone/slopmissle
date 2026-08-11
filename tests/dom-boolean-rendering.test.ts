import { renderToStaticMarkup } from "react-dom/server";
import type { VNode } from "preact";
import { renderToString as renderPreactToString } from "preact-render-to-string";
import { describe, expect, it } from "vitest";
import { createReactDomRendererHost } from "@slopmissle/react-dom";
import { createPreactDomRendererHost } from "@slopmissle/preact-dom";
import type { RendererHostSemantics } from "@slopmissle/renderer";

const semantics: RendererHostSemantics = {
  presentation: {
    recipe: "text",
    variant: "body",
    tone: "neutral",
    emphasis: "regular",
    density: "comfortable",
    tokenRoles: [],
  },
  accessibility: {
    role: "text",
    live: "off",
    focus: "none",
    hidden: false,
  },
  interaction: { focusable: false, operable: false },
  style: {
    templateId: "test",
    component: "text",
    variant: "body",
    tokenBindings: {},
    tokenValues: {},
    properties: {},
  },
};

describe("DOM renderer boolean text", () => {
  it.each([true, false])("renders %s visibly through React DOM", (value) => {
    const node = createReactDomRendererHost().createText(value, semantics);
    expect(renderToStaticMarkup(node)).toContain(`>${String(value)}</span>`);
  });

  it.each([true, false])("renders %s visibly through Preact DOM", (value) => {
    const node = createPreactDomRendererHost().createText(value, semantics);
    expect(renderPreactToString(node as VNode)).toContain(`>${String(value)}</span>`);
  });

  it("renders a canonical design asset through React and Preact DOM", () => {
    const binding = {
      assetId: "design-asset.bistro-mark",
      assetKind: "logo" as const,
      source: "/assets/bistro.abc123.svg",
      alt: "Bistro",
      semantics,
    };
    const react = renderToStaticMarkup(createReactDomRendererHost().createAsset(binding));
    const preact = renderPreactToString(
      createPreactDomRendererHost().createAsset(binding) as VNode,
    );
    for (const markup of [react, preact]) {
      expect(markup).toContain('src="/assets/bistro.abc123.svg"');
      expect(markup).toContain('alt="Bistro"');
      expect(markup).toContain('data-slopmissle-asset-id="design-asset.bistro-mark"');
    }
  });

  it("does not expose an unresolved protected asset ID as an image URL", () => {
    const binding = {
      source: "asset-instance-123",
      alt: "Member portrait",
      width: 160,
      height: 160,
      fit: "cover" as const,
      semantics,
    };
    const resolver = async () => ({ uri: "https://app.test/assets/downloads/grant" });
    const react = renderToStaticMarkup(
      createReactDomRendererHost({ resolveAssetSource: resolver }).createImage(binding),
    );
    const preact = renderPreactToString(
      createPreactDomRendererHost({ resolveAssetSource: resolver }).createImage(binding) as VNode,
    );
    for (const markup of [react, preact]) {
      expect(markup).toContain('data-slopmissle-asset-state="loading"');
      expect(markup).not.toContain("asset-instance-123");
    }
  });
});
