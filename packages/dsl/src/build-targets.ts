/**
 * Build-target resolution shared by `compileProject` and the studio workspace
 * model, so both derive identical `BuildTargetProfile`s from one implementation.
 */
import {
  isDeploymentDeclaration,
  isDesignSystemDeclaration,
  isPersistenceDeclaration,
  type BuildTarget,
  type Declaration,
} from "./generated/ast.js";
import type { BuildTargetProfile, CompileDiagnostic, RelationalDialect } from "./index.js";

export function slug(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase();
}

export interface BuildTargetResolution {
  targets: BuildTargetProfile[];
  diagnostics: CompileDiagnostic[];
}

export function buildTargetProfiles(model: {
  declarations: Declaration[];
  targets: BuildTarget[];
}): BuildTargetResolution {
  const persistenceDeclarations = new Map(
    model.declarations
      .filter(isPersistenceDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const deploymentDeclarations = new Map(
    model.declarations
      .filter(isDeploymentDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const designSystemDeclarations = new Map(
    model.declarations
      .filter(isDesignSystemDeclaration)
      .map((declaration) => [declaration.name, declaration]),
  );
  const targetNames = new Set<string>();
  const diagnostics: CompileDiagnostic[] = [];
  const targets = model.targets.map((target): BuildTargetProfile => {
    if (targetNames.has(target.name)) {
      diagnostics.push({
        code: "DUPLICATE_BUILD_TARGET",
        message: `Duplicate build target: ${target.name}`,
      });
    }
    targetNames.add(target.name);
    const persistenceName = target.persistence.$refText;
    const persistence = persistenceDeclarations.get(persistenceName);
    if (!persistence) {
      diagnostics.push({
        code: "UNKNOWN_TARGET_PERSISTENCE",
        message: `Build target ${target.name} references unknown persistence: ${persistenceName}`,
      });
    }
    const deploymentName = target.deployment?.$refText;
    const deployment = deploymentName
      ? deploymentDeclarations.get(deploymentName)
      : undefined;
    if (deploymentName && !deployment) {
      diagnostics.push({
        code: "UNKNOWN_TARGET_DEPLOYMENT",
        message: `Build target ${target.name} references unknown deployment: ${deploymentName}`,
      });
    }
    const designSystemName = target.designSystem?.$refText;
    const designSystem = designSystemName
      ? designSystemDeclarations.get(designSystemName)
      : undefined;
    if (designSystemName && !designSystem) {
      diagnostics.push({
        code: "UNKNOWN_TARGET_DESIGN_SYSTEM",
        message: `Build target ${target.name} references unknown design system: ${designSystemName}`,
      });
    }
    if (target.template && designSystem) {
      diagnostics.push({
        code: "AMBIGUOUS_TARGET_DESIGN_SYSTEM",
        message: `Build target ${target.name} cannot select both template and designSystem`,
      });
    }
    return {
      name: target.name,
      persistenceId:
        persistence?.identity ?? `persistence.${slug(persistenceName)}`,
      dialect: target.dialect as RelationalDialect,
      ...(deploymentName
        ? {
            deploymentId:
              deployment?.identity ?? `deployment.${slug(deploymentName)}`,
          }
        : {}),
      ...(target.renderer ? { renderer: target.renderer } : {}),
      ...(target.host ? { host: target.host } : {}),
      ...(target.template || designSystem ? { template: target.template ?? designSystem!.template } : {}),
      ...(designSystemName
        ? { designSystemId: designSystem?.identity ?? `design-system.${slug(designSystemName)}` }
        : {}),
    };
  });
  return { targets, diagnostics };
}
