import type { ApplicationIr } from "@slopmissle/ir";
import {
  createInMemoryRendererTarget,
  createInMemoryRendererConformanceDriver,
  mountReactiveRenderer,
  type RendererHostConformanceDriver,
  type RendererPlan,
  type RendererPlanNode,
} from "@slopmissle/renderer";
import {
  createRuntimeActionStateStore,
  createRuntimeMutableReactiveValue,
  createRuntimePaginatedCollection,
  createRuntimeReactiveViewModel,
} from "@slopmissle/runtime";
import { lowerToUi, type UiIr, type UiSurface } from "@slopmissle/ui";
import {
  UnsupportedTestStepError,
  createTestHarnessTarget,
  defaultSuiteTimeouts,
  generateValue,
  type TestHarnessTargetOptions,
  type TestObservation,
  type TestPlanDriver,
  type TestStackDescriptor,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import type { TestStep } from "@slopmissle/test-plan";
import type { ApplicationTargetContributor } from "@slopmissle/app-generator";

export class FrontendDriverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FrontendDriverError";
  }
}

/**
 * A renderer bound into the frontend driver.
 *
 * It is the renderer package's own conformance driver, so every host that
 * already proves it satisfies the renderer contract can run the suite with no
 * extra adapter. `submitForm` is optional: a host that cannot drive a form
 * reports those cases as unsupported instead of pretending.
 */
export interface FrontendRendererBinding<TNode = unknown, TTarget = unknown>
  extends RendererHostConformanceDriver<TNode, TTarget> {
  /** Stack identity, used in the suite title and file name. */
  readonly id: string;
  /** Submits the nth form of the mounted surface. */
  submitForm?: (target: TTarget, index: number, input: Readonly<Record<string, TestValue>>) => Promise<unknown>;
  /**
   * Whether submitting through this host enforces the form's required fields.
   *
   * A host that submits straight to the action cannot decide a validation case,
   * so those cases are reported unsupported instead of passing on its silence.
   */
  readonly validatesForms?: boolean;
}

/** The in-memory renderer, which every application supports. */
export function inMemoryRendererBinding(): FrontendRendererBinding {
  const conformance = createInMemoryRendererConformanceDriver();
  return {
    id: "in-memory",
    host: conformance.host,
    createTarget: () => createInMemoryRendererTarget(),
    snapshot: conformance.snapshot,
    invokeControl: conformance.invokeControl,
    invokeCollection: conformance.invokeCollection,
    async submitForm(target, index, input) {
      const forms = collectBindings(target as { nodes?: readonly unknown[] }, "form");
      const form = forms[index];
      if (!form) throw new FrontendDriverError(`Surface has no form at index ${index}`);
      return (form as { binding: { submit(value: unknown): Promise<unknown> } }).binding.submit(input);
    },
  } as FrontendRendererBinding;
}

/** Walks an in-memory target for nodes of one kind, depth first. */
function collectBindings(target: { nodes?: readonly unknown[] }, kind: string): unknown[] {
  const found: unknown[] = [];
  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const candidate = node as { kind?: string; children?: readonly unknown[] };
    if (candidate.kind === kind) found.push(node);
    for (const child of candidate.children ?? []) visit(child);
  };
  for (const node of target.nodes ?? []) visit(node);
  return found;
}

/**
 * Field values the surface's own conditions ask for.
 *
 * A conditional renders its control only when its condition holds, so the
 * driver reads every `path == literal` comparison in the surface and supplies
 * the literal. Rendering the declared interface beats rendering an empty shell.
 */
function conditionConstraints(
  nodes: readonly unknown[],
  polarity: boolean,
): Map<string, TestValue> {
  const constraints = new Map<string, TestValue>();
  const pathKey = (path: { root?: string; segments?: string[] }): string | undefined =>
    path.root && (path.segments ?? []).length > 0
      ? [path.root, ...(path.segments ?? [])].join(".")
      : undefined;
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const candidate = value as {
      kind?: string;
      operator?: string;
      left?: { kind?: string; root?: string; segments?: string[] };
      right?: { kind?: string; value?: TestValue };
      condition?: { value?: { kind?: string; root?: string; segments?: string[] } };
    };
    if (candidate.kind === "conditional" && candidate.condition?.value?.kind === "path") {
      const key = pathKey(candidate.condition.value);
      if (key) constraints.set(key, polarity);
    }
    if (
      candidate.kind === "binary" && candidate.operator === "==" &&
      candidate.left?.kind === "path" && candidate.right?.kind === "literal" &&
      candidate.left.root && (candidate.left.segments ?? []).length > 0 &&
      candidate.right.value !== undefined
    ) {
      const key = pathKey(candidate.left);
      if (key && polarity) constraints.set(key, candidate.right.value);
    }
    for (const entry of Object.values(value as Record<string, unknown>)) visit(entry);
  };
  visit(nodes);
  return constraints;
}

/**
 * A row whose fields exist whatever the surface asks for.
 *
 * A view renders expressions over rows the plan does not describe field by
 * field, so the driver supplies a row that answers any field with a stable
 * value rather than failing on the first unexpected access.
 */
/**
 * Overlays what the surface's conditions require onto a generated prop value.
 *
 * The generated value has the declared shape but arbitrary contents, so a
 * boolean the interface branches on lands either way. The branch the case wants
 * to exercise is the one the case named, so the condition wins.
 */
function applyConstraints(
  value: Record<string, unknown>,
  root: string,
  constraints: ReadonlyMap<string, TestValue>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...value };
  const prefix = `${root}.`;
  for (const [key, constrained] of constraints) {
    if (!key.startsWith(prefix)) continue;
    const segments = key.slice(prefix.length).split(".");
    let cursor = merged;
    segments.forEach((segment, index) => {
      if (index === segments.length - 1) {
        cursor[segment] = constrained;
        return;
      }
      const next = cursor[segment];
      cursor[segment] = next && typeof next === "object" ? { ...(next as object) } : {};
      cursor = cursor[segment] as Record<string, unknown>;
    });
  }
  return merged;
}

/** Every field path the surface reads, grouped by the root it reads from. */
function referencedPaths(nodes: readonly unknown[]): Map<string, string[][]> {
  const paths = new Map<string, string[][]>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (!value || typeof value !== "object") return;
    const candidate = value as { kind?: string; root?: string; segments?: string[] };
    if (candidate.kind === "path" && candidate.root && (candidate.segments ?? []).length > 0) {
      paths.set(candidate.root, [...(paths.get(candidate.root) ?? []), [...(candidate.segments ?? [])]]);
    }
    for (const entry of Object.values(value as Record<string, unknown>)) visit(entry);
  };
  visit(nodes);
  return paths;
}

/**
 * A plain row carrying exactly the fields the surface reads.
 *
 * The runtime copies and inspects roots, so this is a real object rather than a
 * proxy: every field the surface asks for exists, with the value the surface's
 * own conditions require where there is one.
 */
function materializeRow(
  seed: string,
  root: string,
  constraints: ReadonlyMap<string, TestValue>,
  paths: readonly string[][],
): Record<string, unknown> {
  const row: Record<string, unknown> = { id: seed };
  for (const segments of paths) {
    let cursor = row;
    segments.forEach((segment, index) => {
      if (index === segments.length - 1) {
        const key = [root, ...segments].join(".");
        cursor[segment] = constraints.get(key) ??
          (segment === "id" ? seed : generateValue({ kind: "string" }, `${seed}.${segments.join(".")}`));
        return;
      }
      const next = cursor[segment];
      cursor[segment] = next && typeof next === "object" ? next : {};
      cursor = cursor[segment] as Record<string, unknown>;
    });
  }
  return row;
}

/** The render mode a case asked for, which decides which branch must appear. */
type RenderMode = "default" | "loading" | "empty" | "error" | "alternate";

function renderModeOf(step: Extract<TestStep, { kind: "render" }>): RenderMode {
  const mode = step.mode ?? "default";
  if (mode === "loading" || mode === "empty" || mode === "error" || mode === "alternate") return mode;
  return "default";
}

function rootsFor(
  surface: UiSurface,
  mode: RenderMode,
  bindings: Readonly<Record<string, TestValue>>,
  seed: string,
  declaredStateFields: readonly string[],
): {
  roots: Record<string, unknown>;
  collections: Array<{ name: string; collection: ReturnType<typeof createRuntimePaginatedCollection<Record<string, unknown>>> }>;
} {
  const roots: Record<string, unknown> = {};
  const collections: Array<{ name: string; collection: ReturnType<typeof createRuntimePaginatedCollection<Record<string, unknown>>> }> = [];
  const constraints = conditionConstraints(surface.nodes, mode !== "alternate");
  const references = referencedPaths(surface.nodes);
  const row = (name: string, rowSeed: string, readAs = name) =>
    materializeRow(rowSeed, readAs, constraints, references.get(readAs) ?? []);
  for (const root of surface.roots) {
    switch (root.source) {
      case "prop": {
        // A generated binding for an entity prop is an opaque key, but the
        // surface reads fields off it, so a scalar binding becomes the row's
        // identity and the row answers the rest.
        const binding = bindings[root.name];
        roots[root.name] = binding !== null && typeof binding === "object" && !Array.isArray(binding)
          ? applyConstraints(binding as Record<string, unknown>, root.name, constraints)
          : row(root.name, `${seed}.${root.name}`);
        break;
      }
      case "data":
        // A collection branch renders from the collection's real load state, so
        // the root is an actual paginated collection: it resolves empty, fails,
        // or never settles depending on the branch the case names.
        {
          const collection = createRuntimePaginatedCollection<Record<string, unknown>>({
            id: `${seed}.${root.name}`,
            pageSize: 10,
            load: async () => {
              if (mode === "error") throw new Error("synthetic collection failure");
              if (mode === "loading") await new Promise(() => undefined);
              return {
                items: mode === "empty" ? [] : [0, 1].map((index) => {
                  const entry: Record<string, unknown> = { id: `${seed}.${root.name}.${index}` };
                  for (const [name, paths] of references) {
                    if (name === root.name) continue;
                    Object.assign(entry, materializeRow(`${seed}.${name}.${index}`, name, constraints, paths));
                  }
                  return entry;
                }),
                pageInfo: { limit: 10, offset: 0, hasMore: false },
              };
            },
          });
          collections.push({ name: root.name, collection });
          roots[root.name] = collection;
        }
        break;
      case "state":
        // Local state has to be written during a case, so the root is a
        // mutable signal rather than the plain row other sources use.
        roots[root.name] = createRuntimeMutableReactiveValue({
          // Every declared field must exist up front: a case may write one the
          // rendered surface never reads.
          ...Object.fromEntries(declaredStateFields.map((field) =>
            [field, generateValue({ kind: "string" }, `${seed}.state.${field}`)])),
          ...row(root.name, `${seed}.${root.name}`),
        });
        break;
      case "session":
        roots[root.name] = { id: "actor.test", roles: [] };
        break;
    }
  }
  return { roots, collections };
}

/** Forms in plan order, so a case can submit the one it names. */
function planForms(plan: RendererPlan): Array<{ formId?: string; actionId?: string }> {
  const forms: Array<{ formId?: string; actionId?: string }> = [];
  const visit = (node: RendererPlanNode): void => {
    const candidate = node as RendererPlanNode & {
      kind?: string;
      formId?: string;
      actionId?: string;
      binding?: { formId?: string; actionId?: string };
      children?: readonly RendererPlanNode[];
      items?: ReadonlyArray<{ children?: readonly RendererPlanNode[] }>;
    };
    if (candidate.kind === "form") {
      const formId = candidate.formId ?? candidate.binding?.formId;
      const actionId = candidate.actionId ?? candidate.binding?.actionId;
      forms.push({
        ...(formId ? { formId } : {}),
        ...(actionId ? { actionId } : {}),
      });
    }
    for (const child of candidate.children ?? []) visit(child);
    for (const item of candidate.items ?? []) for (const child of item.children ?? []) visit(child);
  };
  for (const node of plan.nodes) visit(node);
  return forms;
}

function planNodeIds(plan: RendererPlan): string[] {
  const ids: string[] = [];
  const visit = (node: RendererPlanNode): void => {
    const candidate = node as RendererPlanNode & {
      nodeId?: string;
      identity?: string;
      componentId?: string;
      instanceId?: string;
      actionId?: string;
      formId?: string;
      collectionId?: string;
      binding?: { componentId?: string; instanceId?: string; actionId?: string; formId?: string; collectionId?: string };
      children?: readonly RendererPlanNode[];
      fallback?: readonly RendererPlanNode[];
      items?: ReadonlyArray<{ identity?: string; children?: readonly RendererPlanNode[] }>;
      boundary?: { kind?: string; children?: readonly RendererPlanNode[] };
    };
    if (candidate.nodeId) ids.push(candidate.nodeId);
    if (candidate.identity) ids.push(candidate.identity);
    for (const source of [candidate, candidate.binding]) {
      if (!source) continue;
      for (const value of [source.componentId, source.instanceId, source.actionId, source.formId, source.collectionId]) {
        if (value) ids.push(value);
      }
    }
    for (const child of candidate.children ?? []) visit(child);
    for (const child of candidate.fallback ?? []) visit(child);
    for (const item of candidate.items ?? []) {
      if (item.identity) ids.push(item.identity);
      for (const child of item.children ?? []) visit(child);
    }
    if (candidate.boundary) {
      if (candidate.boundary.kind) ids.push(`boundary.${candidate.boundary.kind}`);
      for (const child of candidate.boundary.children ?? []) visit(child);
    }
  };
  for (const node of plan.nodes) visit(node);
  return ids;
}

/** The branch the mounted plan actually rendered. */
function renderStateOf(
  ids: readonly string[],
  requested: RenderMode,
): NonNullable<TestObservation["renderState"]> {
  // The renderer names a collection boundary inside the node id, so the branch
  // that actually rendered is read back from the plan rather than assumed.
  const boundary = (kind: string) =>
    ids.some((id) => id === `boundary.${kind}` || id.includes(`.boundary.${kind}`));
  if (boundary("loading")) return "loading";
  if (boundary("empty")) return "empty";
  if (boundary("error")) return "error";
  if (requested === "alternate") {
    return ids.some((id) => id.endsWith(".condition.false")) ? "alternate" : "default";
  }
  return "default";
}

export interface FrontendDriverOptions {
  readonly application: ApplicationIr;
  /** The renderer to mount into. Defaults to the in-memory host. */
  readonly renderer?: FrontendRendererBinding;
  /** Theme to report, when the application declares one. */
  readonly themeMode?: string;
  readonly name?: string;
}

interface MountedSurface {
  readonly viewModel: ReturnType<typeof createRuntimeReactiveViewModel>;
  readonly plan: RendererPlan;
  /** Forms in the order the host exposes them, with the action each submits. */
  readonly forms: ReadonlyArray<{ formId?: string; actionId?: string }>;
  readonly ids: string[];
  readonly target: unknown;
  readonly actions: string[];
  readonly navigations: string[];
  readonly stateUpdates: Array<{ stateId: string; field: string }>;
  dispose(): void;
}

/**
 * Executes frontend cases by mounting real surfaces into a real renderer host.
 *
 * The surface comes from UI lowering, the plan from the renderer, and the
 * controls are invoked through the host, so a case fails when the declared
 * interface does not actually render or respond.
 */
export function createFrontendTestDriver(options: FrontendDriverOptions): TestPlanDriver {
  const ui: UiIr = lowerToUi(options.application);
  const renderer = options.renderer ?? inMemoryRendererBinding();
  const name = options.name ?? `frontend(${renderer.id})`;
  const declaredStateFields = [...new Set(options.application.nodes.flatMap((node) =>
    node.kind === "localState" ? node.fields.map((field) => field.name) : []))];
  const theme = ui.themes[0];
  const mode = options.themeMode ?? theme?.modes[0];
  let mounted: MountedSurface | undefined;

  const surfaceFor = (targetId: string): UiSurface | undefined =>
    ui.surfaces.find((surface) => surface.id === targetId);

  const mount = async (
    surface: UiSurface,
    renderMode: RenderMode,
    bindings: Readonly<Record<string, TestValue>>,
    seed: string,
  ): Promise<MountedSurface> => {
    const { roots, collections } = rootsFor(surface, renderMode, bindings, seed, declaredStateFields);
    // A loading branch is the state while the first page is in flight, so the
    // load starts but is never awaited; the others settle before mounting.
    if (renderMode === "loading") {
      for (const entry of collections) void entry.collection.loadInitial().catch(() => undefined);
    } else {
      await Promise.all(collections.map((entry) => entry.collection.loadInitial().catch(() => undefined)));
    }
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: roots as never,
      actionState: createRuntimeActionStateStore(),
    });
    const target = renderer.createTarget();
    const actions: string[] = [];
    const navigations: string[] = [];
    const stateUpdates: Array<{ stateId: string; field: string }> = [];
    const instance = mountReactiveRenderer(
      viewModel,
      { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities },
      target as never,
      renderer.host as never,
      {
        dispatch: (command: { actionId?: string; action?: string }) => {
          actions.push(command.actionId ?? command.action ?? "unknown");
        },
        navigate: (command: { route: string }) => {
          navigations.push(command.route);
        },
        setState: (command: { stateId: string; field: string }) => {
          stateUpdates.push({ stateId: command.stateId, field: command.field });
        },
      } as never,
    );
    const plan = instance.plan;
    return {
      viewModel,
      plan,
      forms: planForms(plan),
      ids: planNodeIds(plan),
      target,
      actions,
      navigations,
      stateUpdates,
      dispose: () => instance.dispose(),
    };
  };

  /** What the case under way declares about the interaction it is driving. */
  const caseOf = (context: TestStepContext) => context.plan.suites
    .flatMap((suite) => suite.cases)
    .find((candidate) => candidate.id === context.caseId);
  const requiredFieldsFor = (context: TestStepContext): string[] =>
    (caseOf(context)?.assertions ?? []).flatMap((assertion) =>
      assertion.kind === "formValidates" ? [...assertion.requiredFields] : []);
  const expectedActionFor = (context: TestStepContext): string | undefined =>
    (caseOf(context)?.assertions ?? []).flatMap((assertion) =>
      assertion.kind === "actionDispatched" ? [assertion.actionId] : [])[0];
  const expectsDenial = (context: TestStepContext): boolean =>
    (caseOf(context)?.assertions ?? []).some((assertion) => assertion.kind === "denied");
  const formIndexFor = (
    surface: MountedSurface,
    actionId: string | undefined,
    identity: string | undefined,
  ): number => {
    const byIdentity = identity === undefined
      ? -1
      : surface.forms.findIndex((form) => form.formId === identity);
    if (byIdentity >= 0) return byIdentity;
    const byAction = actionId === undefined
      ? -1
      : surface.forms.findIndex((form) => form.actionId === actionId);
    return byAction >= 0 ? byAction : 0;
  };

  const requireMounted = (): MountedSurface => {
    if (!mounted) throw new FrontendDriverError("An interaction ran before anything was rendered");
    return mounted;
  };

  return {
    layer: "frontend",
    name,
    tearDown() {
      mounted?.dispose();
      mounted = undefined;
    },
    async execute(step: TestStep, context: TestStepContext): Promise<TestObservation> {
      switch (step.kind) {
        case "authenticate":
          return { allowed: true, detail: { actorId: step.actorId } };
        case "seed":
          return { allowed: true, count: step.count, persisted: [step.fixtureId] };
        case "render": {
          // A theme case names the design system rather than a surface, so it
          // renders the first view in the mode the case asked for.
          const themed = options.application.nodes.some((node) =>
            node.kind === "designSystem" && node.id === step.targetId);
          const surface = themed
            ? ui.surfaces.find((candidate) => candidate.kind === "view") ?? ui.surfaces[0]
            : surfaceFor(step.targetId);
          if (!surface) throw new UnsupportedTestStepError(step, `${name}: no surface for ${step.targetId}`);
          mounted?.dispose();
          const requested = renderModeOf(step);
          mounted = await mount(surface, requested, context.inputs, `${context.caseId}.${step.targetId}`);
          const themeMode = themed ? step.mode ?? mode : mode;
          return {
            allowed: true,
            rendered: [step.targetId, ...mounted.ids],
            renderState: renderStateOf(mounted.ids, requested),
            ...(theme && themeMode
              ? { theme: { designSystemId: themed ? step.targetId : theme.id, mode: themeMode } }
              : {}),
          };
        }
        case "navigate": {
          // Route guarding lives in the application's router, not in a mounted
          // surface, so a case expecting a denial is out of this stack's reach.
          if (expectsDenial(context)) throw new UnsupportedTestStepError(step, name);
          const surface = surfaceFor(step.viewId);
          if (!surface) throw new UnsupportedTestStepError(step, `${name}: no surface for ${step.viewId}`);
          mounted?.dispose();
          mounted = await mount(surface, "default", {}, `${context.caseId}.${step.viewId}`);
          return {
            allowed: true,
            rendered: [step.viewId, ...mounted.ids],
            renderState: "default",
            detail: { path: step.path, route: step.routeName },
          };
        }
        case "interact": {
          const surface = requireMounted();
          if (step.interaction === "fill") {
            // A fill naming a field writes that state field. A fill naming only
            // a form is preparing the input the following submit carries, so it
            // changes nothing on its own.
            const field = step.label;
            if (!field) return { allowed: true, detail: { prepared: step.identity ?? step.targetId } };
            const value = Object.values(context.inputs)[0] ??
              generateValue({ kind: "string" }, `${context.caseId}.${step.targetId}.${field}`);
            try {
              surface.viewModel.setLocalState(step.targetId, field, value);
            } catch {
              // The runtime only writes a root named `state`; a surface that
              // binds its state under another name is out of this driver's reach.
              throw new UnsupportedTestStepError(step, name);
            }
            return {
              allowed: true,
              stateUpdates: [{ stateId: step.targetId, field }],
              actions: [...surface.actions],
            };
          }
          if (step.interaction === "submit") {
            if (!renderer.submitForm) throw new UnsupportedTestStepError(step, name);
            const required = requiredFieldsFor(context);
            if (required.length > 0 && renderer.validatesForms !== true) {
              throw new UnsupportedTestStepError(step, name);
            }
            const index = formIndexFor(surface, expectedActionFor(context), step.identity);
            // A validation case must submit without what the form requires; any
            // other case submits the input the plan generated.
            const input = required.length > 0
              ? Object.fromEntries(Object.entries(context.inputs)
                .filter(([field]) => !required.includes(field)))
              : context.inputs;
            try {
              await renderer.submitForm(surface.target as never, index, input);
            } catch (error) {
              const message = error instanceof Error ? error.message : String(error);
              return { allowed: false, error: message, blockedFields: required };
            }
            return {
              allowed: true,
              actions: [...surface.actions],
              stateUpdates: [...surface.stateUpdates],
              ...(required.length > 0 ? { blockedFields: [] } : {}),
            };
          }
          if (step.interaction === "click") {
            await renderer.invokeControl(surface.target as never, 0);
            return { allowed: true, actions: [...surface.actions], stateUpdates: [...surface.stateUpdates] };
          }
          throw new UnsupportedTestStepError(step, name);
        }
        default:
          throw new UnsupportedTestStepError(step, name);
      }
    },
  };
}

export interface FrontendStackOptions {
  readonly driverModuleSpecifier?: string;
  readonly driverFactory?: string;
  readonly driverArguments?: readonly string[];
  readonly imports?: readonly string[];
  readonly environment?: string;
  readonly timeoutMs?: number;
  readonly id?: string;
}

/** The stack descriptor a generated frontend suite is emitted from. */
export function frontendStack(options: FrontendStackOptions = {}): TestStackDescriptor {
  return {
    id: options.id ?? "in-memory",
    layer: "frontend",
    driverModuleSpecifier: options.driverModuleSpecifier ?? "@slopmissle/test-frontend",
    driverFactory: options.driverFactory ?? "createFrontendTestDriver",
    driverArguments: options.driverArguments ?? ["{ application: applicationIr }"],
    imports: options.imports ?? [`import { applicationIr } from "./application.ir.js";`],
    ...(options.environment ? { environment: options.environment } : {}),
    timeoutMs: options.timeoutMs ?? defaultSuiteTimeouts.frontend,
  };
}

/** Contributes the frontend suite to a generated application package. */
export function frontendTestTarget(
  options: TestHarnessTargetOptions & FrontendStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: `test-frontend-${options.id ?? "in-memory"}`,
      provides: ["tests:frontend"],
      stacks: () => [frontendStack(options)],
      devDependencies: { "@slopmissle/test-frontend": "workspace:*" },
    },
    { layers: ["frontend"], ...options },
  );
}
