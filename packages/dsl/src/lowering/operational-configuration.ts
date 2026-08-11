import type { Node } from "@slopmissle/ir";
import { durationMilliseconds, type DurationUnit } from "@slopmissle/ir";
import type {
  ConfigurationDeclaration,
  FeatureFlagDeclaration,
} from "../generated/ast.js";
import type { IrGraphBuilder } from "./ir-graph-builder.js";

export interface LoweringFailure {
  code: string;
  message: string;
}

interface OperationalConfigurationContext {
  graph: IrGraphBuilder;
  root: string;
  configurationIdFor(name: string): string;
  defaultEnvironmentKey(name: string): string;
  stableId(identity: string | undefined, fallback: string): string;
  slug(value: string): string;
  fail(diagnostic: LoweringFailure): never;
}

type ConfigurationNode = Extract<Node, { kind: "configuration" }>;
type FeatureFlagNode = Extract<Node, { kind: "featureFlag" }>;

export function lowerFeatureFlagDeclaration(
  declaration: FeatureFlagDeclaration,
  context: OperationalConfigurationContext,
): void {
  const valueKind = declaration.valueKind as FeatureFlagNode["valueKind"];
  const lowerValue = (value: {
    stringValue?: string;
    integerValue?: number;
    booleanValue?: string;
    defaultString?: string;
    defaultInteger?: number;
    defaultBoolean?: string;
  }): string | number | boolean => {
    if (value.stringValue !== undefined) return value.stringValue;
    if (value.integerValue !== undefined) return value.integerValue;
    if (value.booleanValue !== undefined) return value.booleanValue === "true" || value.booleanValue === "enabled";
    if (value.defaultString !== undefined) return value.defaultString;
    if (value.defaultInteger !== undefined) return value.defaultInteger;
    if (value.defaultBoolean !== undefined) return value.defaultBoolean === "true" || value.defaultBoolean === "enabled";
    throw new Error("Missing feature value");
  };
  const matches = (value: string | number | boolean) => valueKind === "boolean"
    ? typeof value === "boolean"
    : valueKind === "integer" ? typeof value === "number" : typeof value === "string";
  const defaultValue = lowerValue(declaration);
  if (!matches(defaultValue)) context.fail({
    code: "FEATURE_DEFAULT_TYPE_MISMATCH",
    message: `Feature ${declaration.name} default does not match ${valueKind}`,
  });
  if (declaration.rolloutPercentage < 0 || declaration.rolloutPercentage > 100) context.fail({
    code: "INVALID_FEATURE_ROLLOUT",
    message: `Feature ${declaration.name} rollout must be between 0 and 100 percent`,
  });
  if (declaration.rolloutPercentage > 0 && declaration.rolloutPercentage < 100 && declaration.targeting === "global") {
    context.fail({
      code: "INVALID_FEATURE_TARGETING",
      message: `Feature ${declaration.name} percentage rollout requires principal or tenant targeting`,
    });
  }
  const environments: Record<string, string | number | boolean> = {};
  for (const override of declaration.overrides) {
    if (override.environment in environments) context.fail({
      code: "DUPLICATE_FEATURE_ENVIRONMENT",
      message: `Feature ${declaration.name} repeats environment ${override.environment}`,
    });
    const value = lowerValue(override);
    if (!matches(value)) context.fail({
      code: "FEATURE_ENVIRONMENT_TYPE_MISMATCH",
      message: `Feature ${declaration.name} environment ${override.environment} does not match ${valueKind}`,
    });
    environments[override.environment] = value;
  }
  const featureId = context.stableId(declaration.identity, `feature-flag.${context.slug(declaration.name)}`);
  context.graph.addNode({
    id: featureId,
    kind: "featureFlag",
    name: declaration.name,
    valueKind,
    defaultValue,
    environments,
    rolloutPercentage: declaration.rolloutPercentage,
    targeting: declaration.targeting as FeatureFlagNode["targeting"],
    whenUnavailable: declaration.unavailable as FeatureFlagNode["whenUnavailable"],
  });
  context.graph.addEdge({ kind: "contains", from: context.root, to: featureId });
}

export function lowerConfigurationDeclaration(
  declaration: ConfigurationDeclaration,
  context: OperationalConfigurationContext,
): void {
  const valueKind = declaration.valueKind as ConfigurationNode["valueKind"];
  let defaultValue: string | number | boolean | undefined;
  let authoredDefaultKind: typeof valueKind | undefined;
  if (declaration.defaultString !== undefined) {
    defaultValue = declaration.defaultString;
    authoredDefaultKind = valueKind === "url" ? "url" : "string";
  } else if (declaration.defaultBoolean !== undefined) {
    defaultValue = declaration.defaultBoolean === "true";
    authoredDefaultKind = "boolean";
  } else if (declaration.defaultDuration !== undefined) {
    defaultValue = durationMilliseconds(
      declaration.defaultDuration.value,
      declaration.defaultDuration.unit as DurationUnit,
    );
    authoredDefaultKind = "duration";
  } else if (declaration.defaultInteger !== undefined) {
    defaultValue = declaration.defaultInteger;
    authoredDefaultKind = "integer";
  }
  if (authoredDefaultKind !== undefined && authoredDefaultKind !== valueKind) context.fail({
    code: "CONFIGURATION_DEFAULT_TYPE_MISMATCH",
    message: `Configuration ${declaration.name} default does not match ${valueKind}`,
  });
  if (declaration.secret && defaultValue !== undefined) context.fail({
    code: "SECRET_CONFIGURATION_DEFAULT",
    message: `Secret configuration ${declaration.name} cannot embed a default value`,
  });
  if (valueKind === "url" && defaultValue !== undefined) {
    try {
      new URL(defaultValue as string);
    } catch {
      context.fail({
        code: "INVALID_CONFIGURATION_DEFAULT",
        message: `Configuration ${declaration.name} requires an absolute URL default`,
      });
    }
  }
  const environmentKey = declaration.environmentKey ?? context.defaultEnvironmentKey(declaration.name);
  if (new Set(declaration.environmentScopes).size !== declaration.environmentScopes.length) context.fail({
    code: "DUPLICATE_CONFIGURATION_SCOPE",
    message: `Configuration ${declaration.name} repeats an environment scope`,
  });
  const configurationId = context.configurationIdFor(declaration.name);
  context.graph.addNode({
    id: configurationId,
    kind: "configuration",
    name: declaration.name,
    valueKind,
    environmentKey,
    secret: declaration.secret,
    required: defaultValue === undefined,
    environmentScopes: [...new Set(declaration.environmentScopes)],
    ...(defaultValue === undefined ? {} : { defaultValue }),
  });
  context.graph.addEdge({ kind: "contains", from: context.root, to: configurationId });
}
