import { z } from "zod";
import {
  assertRendererStyleTemplateCoverage,
  createInMemoryRendererTarget,
  createRendererStyleTemplate,
  inMemoryRendererHost,
  mountRenderer,
  rendererPlanSchema,
  rendererStyleTemplateSchema,
  resolveRendererStyle,
  snapshotInMemoryRenderer,
  type RendererPlan,
  type RendererStyleTemplate,
  type RendererPrimitive,
} from "@slopmissle/renderer";
import {
  uiCapabilitySchema,
  uiThemeSchema,
  type UiCapability,
  type UiNode,
  type UiTheme,
} from "@slopmissle/ui";

export const rendererTemplateContractVersion = 1 as const;
export const rendererTemplateUiIrVersion = 1 as const;
export const rendererTemplatePlanVersion = 1 as const;

export interface RendererTemplateDependency {
  name: string;
  versionRange?: string | undefined;
  optional: boolean;
}

export interface RendererTemplateCatalogEntry {
  component: string;
  description?: string | undefined;
  platforms: string[];
}

export interface RendererTemplateTokenRequirement {
  role: string;
  category: "color" | "spacing" | "radius" | "typography" | "duration" | "number";
  description?: string | undefined;
}

export interface RendererTemplatePackage {
  schemaVersion: 1;
  id: string;
  name: string;
  version: string;
  description?: string | undefined;
  compatibility: {
    rendererContract: 1;
    uiIr: 1;
    rendererPlan: 1;
  };
  platforms: string[];
  requiredHostCapabilities: UiCapability[];
  dependencies: RendererTemplateDependency[];
  catalog: RendererTemplateCatalogEntry[];
  tokenRequirements: RendererTemplateTokenRequirement[];
  styleTemplate: RendererStyleTemplate;
}

const semanticVersionSchema = z.string().regex(
  /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/,
  "Expected a semantic version such as 1.0.0",
);

export const rendererTemplatePackageSchema: z.ZodType<RendererTemplatePackage> = z.object({
  schemaVersion: z.literal(1),
  id: z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/),
  name: z.string().min(1),
  version: semanticVersionSchema,
  description: z.string().min(1).optional(),
  compatibility: z.object({
    rendererContract: z.literal(1),
    uiIr: z.literal(1),
    rendererPlan: z.literal(1),
  }).strict(),
  platforms: z.array(z.string().min(1)).min(1),
  requiredHostCapabilities: z.array(uiCapabilitySchema),
  dependencies: z.array(z.object({
    name: z.string().min(1),
    versionRange: z.string().min(1).optional(),
    optional: z.boolean(),
  }).strict()),
  catalog: z.array(z.object({
    component: z.string().min(1),
    description: z.string().min(1).optional(),
    platforms: z.array(z.string().min(1)).min(1),
  }).strict()).min(1),
  tokenRequirements: z.array(z.object({
    role: z.string().min(1),
    category: z.enum(["color", "spacing", "radius", "typography", "duration", "number"]),
    description: z.string().min(1).optional(),
  }).strict()),
  styleTemplate: rendererStyleTemplateSchema,
}).strict();

export class RendererTemplatePackageError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(issues.join("\n"));
    this.name = "RendererTemplatePackageError";
  }
}

function duplicateValues(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) duplicates.add(value);
    seen.add(value);
  }
  return [...duplicates];
}

export function createRendererTemplatePackage(
  input: RendererTemplatePackage,
): RendererTemplatePackage {
  const package_ = rendererTemplatePackageSchema.parse(input);
  createRendererStyleTemplate(package_.styleTemplate);
  const issues: string[] = [];
  for (const duplicate of duplicateValues(package_.platforms)) {
    issues.push(`Duplicate template platform ${duplicate}`);
  }
  for (const duplicate of duplicateValues(
    package_.catalog.map((entry) => entry.component),
  )) {
    issues.push(`Duplicate catalog component ${duplicate}`);
  }
  for (const duplicate of duplicateValues(
    package_.tokenRequirements.map((requirement) => requirement.role),
  )) {
    issues.push(`Duplicate token requirement ${duplicate}`);
  }
  for (const duplicate of duplicateValues(
    package_.requiredHostCapabilities,
  )) {
    issues.push(`Duplicate required host capability ${duplicate}`);
  }
  const catalog = new Set(package_.catalog.map((entry) => entry.component));
  const tokenRequirements = new Set(
    package_.tokenRequirements.map((requirement) => requirement.role),
  );
  for (const entry of package_.styleTemplate.entries) {
    if (!catalog.has(entry.component)) {
      issues.push(`Style entry references undeclared catalog component ${entry.component}`);
    }
    for (const token of Object.values(entry.tokenBindings)) {
      if (!tokenRequirements.has(token)) {
        issues.push(`Style entry references undeclared token requirement ${token}`);
      }
    }
  }
  if (issues.length > 0) throw new RendererTemplatePackageError([...new Set(issues)]);
  return package_;
}

export function parseRendererTemplatePackage(input: unknown): RendererTemplatePackage {
  return createRendererTemplatePackage(rendererTemplatePackageSchema.parse(input));
}

export function serializeRendererTemplatePackage(
  package_: RendererTemplatePackage,
): string {
  return `${JSON.stringify(createRendererTemplatePackage(package_), null, 2)}\n`;
}

export interface RendererTemplateEnvironment {
  rendererContract: number;
  uiIr: number;
  rendererPlan: number;
  platform: string;
  hostCapabilities: readonly UiCapability[];
}

export interface RendererTemplateCompatibilityReport {
  packageId: string;
  packageVersion: string;
  compatible: boolean;
  issues: string[];
}

export function assessRendererTemplateCompatibility(
  packageInput: RendererTemplatePackage,
  environment: RendererTemplateEnvironment,
): RendererTemplateCompatibilityReport {
  const package_ = createRendererTemplatePackage(packageInput);
  const issues: string[] = [];
  if (environment.rendererContract !== package_.compatibility.rendererContract) {
    issues.push(`Renderer contract ${environment.rendererContract} does not satisfy ${package_.compatibility.rendererContract}`);
  }
  if (environment.uiIr !== package_.compatibility.uiIr) {
    issues.push(`UI IR schema ${environment.uiIr} does not satisfy ${package_.compatibility.uiIr}`);
  }
  if (environment.rendererPlan !== package_.compatibility.rendererPlan) {
    issues.push(`Renderer Plan schema ${environment.rendererPlan} does not satisfy ${package_.compatibility.rendererPlan}`);
  }
  if (!package_.platforms.includes(environment.platform) && !package_.platforms.includes("universal")) {
    issues.push(`Template package ${package_.id} does not support platform ${environment.platform}`);
  }
  const capabilities = new Set(environment.hostCapabilities);
  for (const required of package_.requiredHostCapabilities) {
    if (!capabilities.has(required)) issues.push(`Host is missing capability ${required}`);
  }
  return {
    packageId: package_.id,
    packageVersion: package_.version,
    compatible: issues.length === 0,
    issues,
  };
}

export function assertRendererTemplateCompatibility(
  package_: RendererTemplatePackage,
  environment: RendererTemplateEnvironment,
): void {
  const report = assessRendererTemplateCompatibility(package_, environment);
  if (!report.compatible) throw new RendererTemplatePackageError(report.issues);
}

export function assertRendererTemplateTheme(
  packageInput: RendererTemplatePackage,
  themeInput: UiTheme,
  mode: string,
): void {
  const package_ = createRendererTemplatePackage(packageInput);
  const theme = uiThemeSchema.parse(themeInput);
  const issues: string[] = [];
  if (!theme.modes.includes(mode)) issues.push(`Theme ${theme.id} does not define mode ${mode}`);
  for (const requirement of package_.tokenRequirements) {
    const token = theme.tokens.find((candidate) => candidate.role === requirement.role);
    if (!token) {
      issues.push(`Theme ${theme.id} is missing required token ${requirement.role}`);
      continue;
    }
    if (token.category !== requirement.category) {
      issues.push(`Token ${requirement.role} must be ${requirement.category}, received ${token.category}`);
    }
    if (!token.values.some((value) => value.mode === mode)) {
      issues.push(`Token ${requirement.role} does not define mode ${mode}`);
    }
  }
  if (issues.length > 0) throw new RendererTemplatePackageError(issues);
}

const uiPrimitive: Record<UiNode["kind"], RendererPrimitive> = {
  container: "container",
  text: "text",
  asset: "text",
  image: "image",
  form: "form",
  control: "control",
  // An input is styled as a control by every template.
  input: "control",
  repeat: "collection",
  conditional: "fragment",
  component: "component",
  slot: "slot",
};

function visitUiNode(node: UiNode, visit: (node: UiNode) => void): void {
  visit(node);
  switch (node.kind) {
    case "container":
      node.children.forEach((child) => visitUiNode(child, visit));
      break;
    case "repeat":
      node.body.forEach((child) => visitUiNode(child, visit));
      node.boundaries?.loading.forEach((child) => visitUiNode(child, visit));
      node.boundaries?.empty.forEach((child) => visitUiNode(child, visit));
      node.boundaries?.error.forEach((child) => visitUiNode(child, visit));
      break;
    case "conditional":
      node.branches.flat().forEach((child) => visitUiNode(child, visit));
      break;
    case "component":
      node.children.forEach((child) => visitUiNode(child, visit));
      node.slots.flatMap((slot) => slot.children).forEach((child) => visitUiNode(child, visit));
      break;
    case "slot":
      node.fallback.forEach((child) => visitUiNode(child, visit));
      break;
    case "text":
    case "form":
    case "control":
      break;
  }
}

/** Proves every authored UI node can resolve its template recipe and theme tokens. */
export function assertRendererTemplateUiTheme(
  packageInput: RendererTemplatePackage,
  nodes: readonly UiNode[],
  theme: UiTheme,
  mode: string,
): void {
  const package_ = createRendererTemplatePackage(packageInput);
  const issues: string[] = [];
  try {
    assertRendererTemplateTheme(package_, theme, mode);
  } catch (error) {
    issues.push(...(error instanceof RendererTemplatePackageError
      ? error.issues
      : [error instanceof Error ? error.message : String(error)]));
  }
  for (const root of nodes) visitUiNode(root, (node) => {
    try {
      resolveRendererStyle(
        package_.styleTemplate,
        uiPrimitive[node.kind],
        node.presentation,
        { theme, mode },
      );
    } catch (error) {
      issues.push(error instanceof Error ? error.message : String(error));
    }
  });
  if (issues.length > 0) throw new RendererTemplatePackageError([...new Set(issues)]);
}

function semanticVersionParts(version: string): [number, number, number] {
  const [major = "0", minor = "0", patch = "0"] = version.split("-")[0]!.split(".");
  return [Number(major), Number(minor), Number(patch)];
}

function compareSemanticVersions(left: string, right: string): number {
  const a = semanticVersionParts(left);
  const b = semanticVersionParts(right);
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

export interface RendererTemplateRegistry {
  register(package_: RendererTemplatePackage): void;
  get(id: string, version?: string): RendererTemplatePackage | undefined;
  list(): RendererTemplatePackage[];
}

export function createRendererTemplateRegistry(): RendererTemplateRegistry {
  const packages = new Map<string, RendererTemplatePackage>();
  return {
    register: (input) => {
      const package_ = createRendererTemplatePackage(input);
      const key = `${package_.id}@${package_.version}`;
      if (packages.has(key)) {
        throw new RendererTemplatePackageError([`Template package ${key} is already registered`]);
      }
      packages.set(key, package_);
    },
    get: (id, version) => {
      if (version) return packages.get(`${id}@${version}`);
      return [...packages.values()]
        .filter((package_) => package_.id === id)
        .sort((left, right) => compareSemanticVersions(right.version, left.version))[0];
    },
    list: () => [...packages.values()].sort((left, right) =>
      left.id.localeCompare(right.id) ||
      compareSemanticVersions(right.version, left.version)
    ),
  };
}

export interface RendererTemplateConformanceProbe {
  name: string;
  run(context: {
    package_: RendererTemplatePackage;
    plan: RendererPlan;
    theme: UiTheme;
    mode: string;
  }): unknown | Promise<unknown>;
}

export interface RendererTemplateConformanceCheck {
  name: string;
  status: "passed" | "failed";
  message?: string | undefined;
}

export interface RendererTemplateConformanceReport {
  packageId: string;
  packageVersion: string;
  passed: boolean;
  checks: RendererTemplateConformanceCheck[];
}

export async function runRendererTemplateConformance(
  packageInput: RendererTemplatePackage,
  options: {
    plan: RendererPlan;
    theme: UiTheme;
    mode: string;
    platform: string;
    probes?: readonly RendererTemplateConformanceProbe[] | undefined;
  },
): Promise<RendererTemplateConformanceReport> {
  const checks: RendererTemplateConformanceCheck[] = [];
  let package_: RendererTemplatePackage;
  try {
    package_ = createRendererTemplatePackage(packageInput);
    checks.push({ name: "manifest", status: "passed" });
  } catch (error) {
    const ownString = (key: "id" | "version"): string => {
      if (!packageInput || typeof packageInput !== "object") return "<invalid>";
      try {
        const descriptor = Object.getOwnPropertyDescriptor(packageInput, key);
        return descriptor !== undefined && "value" in descriptor && typeof descriptor.value === "string"
          ? descriptor.value
          : "<invalid>";
      } catch {
        return "<invalid>";
      }
    };
    return {
      packageId: ownString("id"),
      packageVersion: ownString("version"),
      passed: false,
      checks: [{
        name: "manifest",
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      }],
    };
  }
  const run = async (name: string, operation: () => unknown | Promise<unknown>) => {
    try {
      await operation();
      checks.push({ name, status: "passed" });
    } catch (error) {
      checks.push({
        name,
        status: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };
  const parsedPlan = rendererPlanSchema.safeParse(options.plan);
  const parsedTheme = uiThemeSchema.safeParse(options.theme);
  checks.push(parsedPlan.success
    ? { name: "plan", status: "passed" }
    : { name: "plan", status: "failed", message: parsedPlan.error.message });
  checks.push(parsedTheme.success
    ? { name: "theme input", status: "passed" }
    : { name: "theme input", status: "failed", message: parsedTheme.error.message });
  await run("compatibility", () => assertRendererTemplateCompatibility(package_, {
    rendererContract: rendererTemplateContractVersion,
    uiIr: rendererTemplateUiIrVersion,
    rendererPlan: rendererTemplatePlanVersion,
    platform: options.platform,
    hostCapabilities: inMemoryRendererHost.capabilities,
  }));
  if (parsedTheme.success) await run("theme", () => assertRendererTemplateTheme(package_, parsedTheme.data, options.mode));
  if (parsedPlan.success && parsedTheme.success) await run("recipe coverage", () => assertRendererStyleTemplateCoverage(
    parsedPlan.data,
    package_.styleTemplate,
    { theme: parsedTheme.data, mode: options.mode },
  ));
  if (parsedPlan.success && parsedTheme.success) await run("reference host", () => {
    const target = createInMemoryRendererTarget();
    const instance = mountRenderer(
      parsedPlan.data,
      target,
      inMemoryRendererHost,
      { dispatch: () => undefined, navigate: () => undefined },
      package_.styleTemplate,
      { theme: parsedTheme.data, mode: options.mode },
    );
    try {
      if (!JSON.stringify(snapshotInMemoryRenderer(target)).includes(package_.styleTemplate.id)) {
        throw new Error("Reference host snapshot omitted the template identity");
      }
    } finally {
      instance.unmount();
    }
  });
  if (parsedPlan.success && parsedTheme.success) {
    const plan = parsedPlan.data;
    const theme = parsedTheme.data;
    for (const probe of options.probes ?? []) {
      await run(`probe: ${probe.name}`, () => probe.run({
        package_,
        plan,
        theme,
        mode: options.mode,
      }));
    }
  }
  return {
    packageId: package_.id,
    packageVersion: package_.version,
    passed: checks.every((check) => check.status === "passed"),
    checks,
  };
}

export async function assertRendererTemplateConformance(
  package_: RendererTemplatePackage,
  options: Parameters<typeof runRendererTemplateConformance>[1],
): Promise<RendererTemplateConformanceReport> {
  const report = await runRendererTemplateConformance(package_, options);
  const failures = report.checks.filter((check) => check.status === "failed");
  if (failures.length > 0) {
    throw new RendererTemplatePackageError(failures.map((failure) =>
      `${failure.name}: ${failure.message ?? "failed"}`
    ));
  }
  return report;
}
export * from "./design-styles.js";
export * from "./dom-mechanics.js";
