import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import {
  createPreactDomRendererConformanceDriver,
  type PreactDomComponentCatalog,
  type PreactDomConformanceTarget,
} from "@slopmissle/preact-dom";
import {
  createFrontendTestDriver,
  frontendStack,
  type FrontendDriverOptions,
  type FrontendRendererBinding,
  type FrontendStackOptions,
} from "@slopmissle/test-frontend";
import {
  createTestHarnessTarget,
  type TestHarnessTargetOptions,
  type TestPlanDriver,
  type TestStackDescriptor,
  type TestValue,
} from "@slopmissle/test-harness";

export class PreactDomFrontendBindingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PreactDomFrontendBindingError";
  }
}

/** The stack identity every export here agrees on. */
const stackId = "preact-dom";

type PreactSubmitHandler = (
  event: { preventDefault(): void; currentTarget: HTMLFormElement },
) => unknown;

/**
 * Every `onSubmit` the rendered tree carries, in render order.
 *
 * The conformance target keeps the vnode tree rather than a DOM, so a form is
 * reached through the prop the host attached, not a query selector.
 */
function submitHandlers(node: unknown): PreactSubmitHandler[] {
  if (Array.isArray(node)) return node.flatMap(submitHandlers);
  if (!node || typeof node !== "object" || !("type" in node) || !("props" in node)) return [];
  const props = (node as { props?: Record<string, unknown> }).props ?? {};
  const own = typeof props.onSubmit === "function" ? [props.onSubmit as PreactSubmitHandler] : [];
  return [...own, ...submitHandlers(props.children)];
}

/**
 * A detached form element carrying the case's inputs.
 *
 * The host reads submitted values through `new FormData(event.currentTarget)`,
 * so the driver hands it a real form rather than second-guessing the host's own
 * coercion of each field. A boolean is expressed the way a checkbox is: present
 * when true, absent when false.
 */
function formElementFor(input: Readonly<Record<string, TestValue>>): HTMLFormElement {
  if (typeof document === "undefined") {
    throw new PreactDomFrontendBindingError(
      "Submitting a Preact DOM form needs a document; run the suite in the jsdom environment",
    );
  }
  const form = document.createElement("form");
  for (const [name, value] of Object.entries(input)) {
    if (value === null || value === undefined || value === false) continue;
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = name;
    field.value = value === true
      ? "on"
      : typeof value === "object"
        ? JSON.stringify(value)
        : String(value);
    form.append(field);
  }
  return form;
}

/** The Preact DOM host, driven through its own renderer conformance driver. */
export function preactDomRendererBinding(
  catalog: PreactDomComponentCatalog = {},
): FrontendRendererBinding {
  const conformance = createPreactDomRendererConformanceDriver(catalog);
  return {
    ...conformance,
    id: stackId,
    async submitForm(
      target: unknown,
      index: number,
      input: Readonly<Record<string, TestValue>>,
    ): Promise<unknown> {
      const handler = submitHandlers((target as PreactDomConformanceTarget).node)[index];
      if (!handler) {
        throw new PreactDomFrontendBindingError(`Rendered surface has no form at index ${index}`);
      }
      const result = handler({ preventDefault: () => undefined, currentTarget: formElementFor(input) });
      // The host submits from a detached async chain, so let it settle before
      // the caller reads what the surface dispatched.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      return result;
    },
  } as FrontendRendererBinding;
}

export interface PreactDomFrontendDriverOptions extends Omit<FrontendDriverOptions, "renderer"> {
  /** Components the host substitutes for the built-in Preact elements. */
  readonly catalog?: PreactDomComponentCatalog;
}

/** The frontend driver mounting into Preact DOM. */
export function createPreactDomFrontendTestDriver(
  options: PreactDomFrontendDriverOptions,
): TestPlanDriver {
  return createFrontendTestDriver({
    ...options,
    renderer: preactDomRendererBinding(options.catalog),
  });
}

/** The stack descriptor a generated Preact DOM frontend suite is emitted from. */
export function preactDomFrontendStack(options: FrontendStackOptions = {}): TestStackDescriptor {
  return frontendStack({
    ...options,
    id: stackId,
    driverModuleSpecifier: "@slopmissle/test-frontend-preact-dom",
    driverFactory: "createPreactDomFrontendTestDriver",
    environment: "jsdom",
  });
}

/** Contributes the Preact DOM frontend suite to a generated application package. */
export function preactDomFrontendTestTarget(
  options: TestHarnessTargetOptions & FrontendStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: `test-frontend-${stackId}`,
      provides: ["tests:frontend"],
      stacks: () => [preactDomFrontendStack(options)],
      devDependencies: { "@slopmissle/test-frontend-preact-dom": "workspace:*" },
    },
    { layers: ["frontend"], ...options },
  );
}
