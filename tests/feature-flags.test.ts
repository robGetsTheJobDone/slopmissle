import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { assembleRuntime, createMemoryFeatureFlagProvider, createRuntimeFeatureFlagSnapshot } from "@slopmissle/runtime";
import { emitRuntimeBootstrap, emitTypeScript } from "@slopmissle/typescript";

const source = `app Features
feature NewSearch {
  type boolean
  default enabled
  environment production = enabled
  environment staging = disabled
  rollout 25 percent
  key principal
  whenUnavailable useDefault
}
feature SearchVariant {
  type string
  default "classic"
  environment production = "semantic"
  rollout 100 percent
  key global
  whenUnavailable fail
}
entity Record { value: string }
persistence Store { stores Record consistency transactional }
target Production { persistence Store dialect postgres }
`;

describe("feature flags", () => {
  it("lowers typed environment and rollout policy into generated contracts", () => {
    const project = compileProject(source);
    expect(project.application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "featureFlag", name: "NewSearch", defaultValue: true, environments: { production: true, staging: false }, rolloutPercentage: 25, targeting: "principal" }),
      expect.objectContaining({ kind: "featureFlag", name: "SearchVariant", defaultValue: "classic", environments: { production: "semantic" } }),
    ]));
    const manifest = assembleRuntime(project.application, project.targets[0]!);
    expect(manifest.featureFlags).toHaveLength(2);
    expect(emitTypeScript(project.application)).toContain('"NewSearch": boolean');
    expect(emitRuntimeBootstrap(manifest)).toContain("resolveRuntimeFeatureFlags");
  });

  it("rejects invalid types, rollouts, targeting, and duplicate environments", () => {
    expect(() => compileProject(source.replace("default enabled", 'default "yes"'))).toThrow("FEATURE_DEFAULT_TYPE_MISMATCH");
    expect(() => compileProject(source.replace("rollout 25 percent", "rollout 101 percent"))).toThrow("INVALID_FEATURE_ROLLOUT");
    expect(() => compileProject(source.replace("key principal", "key global"))).toThrow("INVALID_FEATURE_TARGETING");
    expect(() => compileProject(source.replace("environment staging = disabled", "environment production = disabled"))).toThrow("DUPLICATE_FEATURE_ENVIRONMENT");
  });

  it("holds one deterministic value for an entire request snapshot", async () => {
    const definition = {
      id: "feature.new-search", name: "NewSearch", valueKind: "boolean" as const,
      defaultValue: true, environments: {}, rolloutPercentage: 50,
      targeting: "principal" as const, whenUnavailable: "useDefault" as const,
    };
    const provider = createMemoryFeatureFlagProvider();
    const first = await createRuntimeFeatureFlagSnapshot([definition], provider, { environment: "production", principalId: "user-1" });
    const captured = first.get<boolean>("NewSearch");
    const repeated = await createRuntimeFeatureFlagSnapshot([definition], provider, { environment: "production", principalId: "user-1" });
    expect(repeated.get("NewSearch")).toBe(captured);
    await provider.set("NewSearch", "production", false);
    expect(first.get<boolean>("NewSearch")).toBe(captured);
    const second = await createRuntimeFeatureFlagSnapshot([definition], provider, { environment: "production", principalId: "user-1" });
    expect(second.get("NewSearch")).toBe(false);
  });

  it("uses declared fallback or fails closed when the provider is unavailable", async () => {
    const provider = { async get(): Promise<never> { throw new Error("secret backend detail"); } };
    const base = {
      id: "feature.safe", name: "Safe", valueKind: "boolean" as const, defaultValue: false,
      environments: {}, rolloutPercentage: 100, targeting: "global" as const,
    };
    expect((await createRuntimeFeatureFlagSnapshot([{ ...base, whenUnavailable: "useDefault" }], provider, { environment: "production" })).get("Safe")).toBe(false);
    await expect(createRuntimeFeatureFlagSnapshot([{ ...base, whenUnavailable: "fail" }], provider, { environment: "production" }))
      .rejects.toThrow("Feature provider unavailable for Safe");
  });
});
