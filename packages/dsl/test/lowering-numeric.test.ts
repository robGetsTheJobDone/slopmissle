import { describe, expect, it } from "vitest";
import type { ConfigurationDeclaration, FeatureFlagDeclaration } from "../src/generated/ast.js";
import { IrGraphBuilder } from "../src/lowering/ir-graph-builder.js";
import { lowerConfigurationDeclaration, lowerFeatureFlagDeclaration } from "../src/lowering/operational-configuration.js";

const graphContext = () => {
  const graph = new IrGraphBuilder((id) => { throw new Error(`duplicate:${id}`); });
  return {
    graph,
    root: "app.test",
    configurationIdFor: (name: string) => `configuration.${name.toLowerCase()}`,
    defaultEnvironmentKey: (name: string) => name.toUpperCase(),
    stableId: (identity: string | undefined, fallback: string) => identity ?? fallback,
    slug: (value: string) => value.toLowerCase(),
    fail: ({ code }: { code: string }) => { throw new Error(code); },
  };
};

const feature = (overrides: Record<string, unknown> = {}): FeatureFlagDeclaration => ({
  $type: "FeatureFlagDeclaration", name: "Checkout", valueKind: "boolean",
  defaultBoolean: "false", rolloutPercentage: 0, targeting: "global",
  unavailable: "useDefault", overrides: [], ...overrides,
} as unknown as FeatureFlagDeclaration);

const configuration = (overrides: Record<string, unknown> = {}): ConfigurationDeclaration => ({
  $type: "ConfigurationDeclaration", name: "Endpoint", valueKind: "string",
  secret: false, environmentScopes: [], ...overrides,
} as unknown as ConfigurationDeclaration);

describe("operational declaration lowering branches", () => {
  it("lowers every feature value representation and stable identity", () => {
    const context = graphContext();
    lowerFeatureFlagDeclaration(feature({ name: "Text", valueKind: "string", defaultBoolean: undefined, defaultString: "off", overrides: [
      { environment: "string", stringValue: "on" }, { environment: "defaultString", defaultString: "fallback" },
    ] }), context as never);
    lowerFeatureFlagDeclaration(feature({ name: "Count", valueKind: "integer", defaultBoolean: undefined, defaultInteger: 0, overrides: [
      { environment: "integer", integerValue: 1 }, { environment: "defaultInteger", defaultInteger: 2 },
    ] }), context as never);
    lowerFeatureFlagDeclaration(feature({ identity: "feature.custom", defaultBoolean: "enabled", overrides: [
      { environment: "boolean", booleanValue: "true" }, { environment: "disabled", booleanValue: "disabled" },
      { environment: "defaultBoolean", defaultBoolean: "enabled" },
    ] }), context as never);
    expect(context.graph.nodes).toMatchObject([
      { id: "feature-flag.text", defaultValue: "off" },
      { id: "feature-flag.count", defaultValue: 0 },
      { id: "feature.custom", defaultValue: true },
    ]);
    expect(context.graph.edges).toHaveLength(3);
  });

  it.each([
    [feature({ defaultBoolean: undefined }), "Missing feature value"],
    [feature({ valueKind: "integer", defaultString: "wrong", defaultBoolean: undefined }), "FEATURE_DEFAULT_TYPE_MISMATCH"],
    [feature({ rolloutPercentage: -1 }), "INVALID_FEATURE_ROLLOUT"],
    [feature({ rolloutPercentage: 50 }), "INVALID_FEATURE_TARGETING"],
    [feature({ overrides: [{ environment: "staging", booleanValue: "true" }, { environment: "staging", booleanValue: "false" }] }), "DUPLICATE_FEATURE_ENVIRONMENT"],
    [feature({ overrides: [{ environment: "staging", integerValue: 1 }] }), "FEATURE_ENVIRONMENT_TYPE_MISMATCH"],
  ])("rejects malformed feature branch %#", (declaration, message) => {
    expect(() => lowerFeatureFlagDeclaration(declaration, graphContext() as never)).toThrow(message);
  });

  it("lowers string, URL, boolean, duration, integer, and absent configuration defaults", () => {
    const cases = [
      configuration({ name: "Text", defaultString: "x", environmentKey: "TEXT" }),
      configuration({ name: "Url", valueKind: "url", defaultString: "https://example.test", environmentScopes: ["prod"] }),
      configuration({ name: "Bool", valueKind: "boolean", defaultBoolean: "true" }),
      configuration({ name: "Duration", valueKind: "duration", defaultDuration: { value: 2, unit: "seconds" } }),
      configuration({ name: "Integer", valueKind: "integer", defaultInteger: 3 }),
      configuration({ name: "Required" }),
    ];
    const context = graphContext();
    for (const declaration of cases) lowerConfigurationDeclaration(declaration, context as never);
    expect(context.graph.nodes.map((node) => node.kind === "configuration" ? [node.name, node.required, node.defaultValue] : [])).toEqual([
      ["Text", false, "x"], ["Url", false, "https://example.test"], ["Bool", false, true],
      ["Duration", false, 2_000], ["Integer", false, 3], ["Required", true, undefined],
    ]);
  });

  it.each([
    [configuration({ valueKind: "integer", defaultString: "wrong" }), "CONFIGURATION_DEFAULT_TYPE_MISMATCH"],
    [configuration({ secret: true, defaultString: "embedded" }), "SECRET_CONFIGURATION_DEFAULT"],
    [configuration({ valueKind: "url", defaultString: "relative" }), "INVALID_CONFIGURATION_DEFAULT"],
    [configuration({ environmentScopes: ["prod", "prod"] }), "DUPLICATE_CONFIGURATION_SCOPE"],
  ])("rejects malformed configuration branch %#", (declaration, message) => {
    expect(() => lowerConfigurationDeclaration(declaration, graphContext() as never)).toThrow(message);
  });
});
