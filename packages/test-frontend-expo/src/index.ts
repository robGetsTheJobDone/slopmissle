import type { ApplicationTargetContributor } from "@slopmissle/app-generator";
import {
  createExpoRendererConformanceDriver,
  type ExpoComponentCatalog,
  type ExpoNativePrimitives,
} from "@slopmissle/expo";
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
} from "@slopmissle/test-harness";

export class ExpoFrontendBindingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExpoFrontendBindingError";
  }
}

/** The stack identity every export here agrees on. */
const stackId = "expo";

/**
 * Stand-in primitives for a suite that has no React Native runtime.
 *
 * The Expo host renders whatever element types it is handed, so plain intrinsic
 * names keep the node tree inspectable without pulling React Native into a test
 * process. A suite running on a device passes the real primitives instead.
 */
export function expoTestNativePrimitives(): ExpoNativePrimitives {
  return {
    View: "div",
    Text: "span",
    Pressable: "button",
    ScrollView: "section",
    TextInput: "input",
    Switch: "input",
    Image: "img",
  };
}

export interface ExpoRendererBindingOptions {
  /**
   * The Expo host has no built-in elements, so the primitives are required
   * rather than defaulted: a binding without them would render nothing.
   */
  readonly primitives: ExpoNativePrimitives;
  /** Components the host substitutes for the built-in Expo elements. */
  readonly catalog?: ExpoComponentCatalog;
}

/**
 * The Expo host, driven through its own renderer conformance driver.
 *
 * No `submitForm`: the Expo host builds forms from native primitives whose
 * submission runs through the surface's own press handler, so there is no form
 * handler to reach. Submit cases report as unsupported rather than pretending.
 */
export function expoRendererBinding(options: ExpoRendererBindingOptions): FrontendRendererBinding {
  if (!options.primitives.View || !options.primitives.Text || !options.primitives.Pressable) {
    throw new ExpoFrontendBindingError("Expo primitives must provide View, Text and Pressable");
  }
  const conformance = createExpoRendererConformanceDriver(options.primitives, options.catalog ?? {});
  return { ...conformance, id: stackId } as FrontendRendererBinding;
}

export interface ExpoFrontendDriverOptions extends Omit<FrontendDriverOptions, "renderer"> {
  /** Native primitives to render through. Defaults to the test stand-ins. */
  readonly primitives?: ExpoNativePrimitives;
  readonly catalog?: ExpoComponentCatalog;
}

/** The frontend driver mounting into the Expo host. */
export function createExpoFrontendTestDriver(options: ExpoFrontendDriverOptions): TestPlanDriver {
  return createFrontendTestDriver({
    ...options,
    renderer: expoRendererBinding({
      primitives: options.primitives ?? expoTestNativePrimitives(),
      ...(options.catalog ? { catalog: options.catalog } : {}),
    }),
  });
}

/** The stack descriptor a generated Expo frontend suite is emitted from. */
export function expoFrontendStack(options: FrontendStackOptions = {}): TestStackDescriptor {
  return frontendStack({
    ...options,
    id: stackId,
    driverModuleSpecifier: "@slopmissle/test-frontend-expo",
    driverFactory: "createExpoFrontendTestDriver",
  });
}

/** Contributes the Expo frontend suite to a generated application package. */
export function expoFrontendTestTarget(
  options: TestHarnessTargetOptions & FrontendStackOptions = {},
): ApplicationTargetContributor {
  return createTestHarnessTarget(
    {
      id: `test-frontend-${stackId}`,
      provides: ["tests:frontend"],
      stacks: () => [expoFrontendStack(options)],
      devDependencies: { "@slopmissle/test-frontend-expo": "workspace:*" },
    },
    { layers: ["frontend"], ...options },
  );
}
