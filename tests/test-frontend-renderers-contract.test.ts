// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import { createHarness, type TestPlanDriver, type TestValue } from "@slopmissle/test-harness";
import { UnsupportedTestStepError } from "@slopmissle/test-harness";
import { createFrontendTestDriver, type FrontendRendererBinding } from "@slopmissle/test-frontend";
import {
  createExpoFrontendTestDriver,
  expoFrontendStack,
  expoFrontendTestTarget,
  expoRendererBinding,
  expoTestNativePrimitives,
  ExpoFrontendBindingError,
} from "@slopmissle/test-frontend-expo";
import {
  createPreactDomFrontendTestDriver,
  preactDomFrontendStack,
  preactDomFrontendTestTarget,
  preactDomRendererBinding,
  PreactDomFrontendBindingError,
} from "@slopmissle/test-frontend-preact-dom";
import {
  createReactDomFrontendTestDriver,
  reactDomFrontendStack,
  reactDomFrontendTestTarget,
  reactDomRendererBinding,
  ReactDomFrontendBindingError,
} from "@slopmissle/test-frontend-react-dom";
import { lowerToTestPlan } from "@slopmissle/test-plan";

const application = compile(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const plan = lowerToTestPlan(application, { layers: ["frontend"] });

/** An application declaring forms, which the restaurant example does not. */
const club = compile(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
const clubPlan = lowerToTestPlan(club, { layers: ["frontend"] });

const submitCaseId =
  "case:frontend:form-submit:view-club-billing:view-club-billing-form-issue-billing-statement-form";
const conditionalFormCaseId =
  "case:frontend:form-submit:view-club-feed:view-club-feed-form-add-post-form";

const renderStep = plan.suites[0]?.cases[0]?.steps[0];
const renderedCaseId = plan.suites[0]?.cases[0]?.id ?? "";

const bindings: ReadonlyArray<() => FrontendRendererBinding> = [
  () => reactDomRendererBinding(),
  () => preactDomRendererBinding(),
  () => expoRendererBinding({ primitives: expoTestNativePrimitives() }),
];

/** Runs one render step so a target can be inspected before tear-down disposes it. */
async function renderOnce(binding: FrontendRendererBinding): Promise<unknown> {
  const targets: unknown[] = [];
  const watched = {
    ...binding,
    createTarget: () => {
      const target = binding.createTarget();
      targets.push(target);
      return target;
    },
  } as FrontendRendererBinding;
  const driver = createFrontendTestDriver({ application, renderer: watched });
  await driver.execute(renderStep!, {
    plan,
    caseId: renderedCaseId,
    layer: "frontend",
    inputs: {},
    history: [],
  });
  return targets[0];
}

describe("frontend test driver on the bound renderer hosts", () => {
  for (const binding of bindings) {
    it(`runs every frontend case against ${binding().id}`, async () => {
      const renderer = binding();
      const harness = createHarness(plan, createFrontendTestDriver({ application, renderer }));
      const suite = await harness.runSuite("frontend");
      const report = suite.cases
        .filter((result) => result.status === "failed")
        .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
        .join("\n");
      expect(report, report).toBe("");
      expect(suite.cases.length).toBeGreaterThan(0);
    });
  }
});

interface DomRenderer {
  readonly id: string;
  readonly bindingError: new (message: string) => Error;
  readonly binding: (catalog?: Readonly<Record<string, string>>) => FrontendRendererBinding;
  readonly driver: (catalog?: Readonly<Record<string, string>>) => TestPlanDriver;
  readonly clubDriver: () => TestPlanDriver;
  readonly stack: typeof reactDomFrontendStack;
  readonly target: typeof reactDomFrontendTestTarget;
  readonly driverFactory: string;
}

const domRenderers: readonly DomRenderer[] = [
  {
    id: "react-dom",
    bindingError: ReactDomFrontendBindingError,
    binding: (catalog) => reactDomRendererBinding(catalog as never),
    driver: (catalog) => catalog
      ? createReactDomFrontendTestDriver({ application, catalog: catalog as never })
      : createReactDomFrontendTestDriver({ application }),
    clubDriver: () => createReactDomFrontendTestDriver({ application: club }),
    stack: reactDomFrontendStack,
    target: reactDomFrontendTestTarget,
    driverFactory: "createReactDomFrontendTestDriver",
  },
  {
    id: "preact-dom",
    bindingError: PreactDomFrontendBindingError,
    binding: (catalog) => preactDomRendererBinding(catalog as never),
    driver: (catalog) => catalog
      ? createPreactDomFrontendTestDriver({ application, catalog: catalog as never })
      : createPreactDomFrontendTestDriver({ application }),
    clubDriver: () => createPreactDomFrontendTestDriver({ application: club }),
    stack: preactDomFrontendStack,
    target: preactDomFrontendTestTarget,
    driverFactory: "createPreactDomFrontendTestDriver",
  },
];

/** A rendered tree shaped the way the conformance targets keep one. */
function treeWithForms(...handlers: ReadonlyArray<(event: {
  preventDefault(): void;
  currentTarget: HTMLFormElement;
}) => unknown>): { node: unknown } {
  return {
    node: {
      type: "div",
      props: {
        children: [
          "a caption carrying no props at all",
          null,
          { type: "span", props: undefined },
          ...handlers.map((onSubmit, index) =>
            index === 0
              ? { type: "form", props: { onSubmit } }
              : [{ type: "form", props: { onSubmit } }]),
        ],
      },
    },
  };
}

describe.each(domRenderers)("$id form submission", (renderer) => {
  it("dispatches the form's declared action when a submit case reaches the surface", async () => {
    const harness = createHarness(clubPlan, renderer.clubDriver());
    const result = await harness.run(submitCaseId);

    expect(result.failures).toEqual([]);
    const submitted = result.observations.at(-1);
    expect(submitted?.allowed).toBe(true);
    expect(submitted?.actions).toEqual(["action.club.create-billing-statement"]);
  });

  it("blocks the submission when the mounted surface rendered no form", async () => {
    const harness = createHarness(clubPlan, renderer.clubDriver());
    const result = await harness.run(conditionalFormCaseId);

    const submitted = result.observations.at(-1);
    expect(submitted?.allowed).toBe(false);
    expect(submitted?.error).toBe("Rendered surface has no form at index 0");
    expect(submitted?.actions).toBeUndefined();
  });

  it("hands the host a form the case's own inputs can be read back from", async () => {
    const read: Array<Record<string, string>> = [];
    let prevented = 0;
    const capture = (event: { preventDefault(): void; currentTarget: HTMLFormElement }): string => {
      event.preventDefault();
      prevented += 1;
      read.push(Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>);
      return "dispatched";
    };
    const binding = renderer.binding();
    const returned = await binding.submitForm?.(
      treeWithForms(() => "the wrong form", capture) as never,
      1,
      {
        name: "Ada",
        capacity: 3,
        active: true,
        retired: false,
        notes: null,
        tags: ["dinner", "late"],
      } as Readonly<Record<string, TestValue>>,
    );

    expect(returned).toBe("dispatched");
    expect(prevented).toBe(1);
    expect(read).toEqual([{ name: "Ada", capacity: "3", active: "on", tags: '["dinner","late"]' }]);
  });

  it("refuses an index the rendered surface has no form at", async () => {
    const binding = renderer.binding();
    await expect(binding.submitForm?.(treeWithForms(() => undefined) as never, 2, {}))
      .rejects.toBeInstanceOf(renderer.bindingError);
    await expect(binding.submitForm?.(treeWithForms(() => undefined) as never, 2, {}))
      .rejects.toThrow("no form at index 2");
  });

  it("refuses to build a form when the suite runs without a document", async () => {
    const binding = renderer.binding();
    vi.stubGlobal("document", undefined);
    try {
      await expect(binding.submitForm?.(treeWithForms(() => undefined) as never, 0, { name: "Ada" }))
        .rejects.toThrow(/jsdom environment/);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders through the components the host substitutes for its own", async () => {
    const substituted = await renderOnce(renderer.binding({ text: "mark" }));
    const plain = await renderOnce(renderer.binding());

    expect(JSON.stringify(renderer.binding({ text: "mark" }).snapshot(substituted as never)))
      .toContain('"type":"mark"');
    expect(JSON.stringify(renderer.binding().snapshot(plain as never))).not.toContain('"type":"mark"');
  });

  it("mounts every frontend case through its own driver factory", async () => {
    const driver = renderer.driver({ text: "mark" });
    expect(driver.name).toBe(`frontend(${renderer.id})`);
    expect(driver.layer).toBe("frontend");

    const suite = await createHarness(plan, driver).runSuite("frontend");
    expect(suite.cases.filter((result) => result.status === "failed")).toEqual([]);
    expect(suite.cases.length).toBeGreaterThan(0);
  });

  it("describes the stack and the suite it contributes to a generated package", () => {
    expect(renderer.stack()).toMatchObject({
      id: renderer.id,
      layer: "frontend",
      driverModuleSpecifier: `@slopmissle/test-frontend-${renderer.id}`,
      driverFactory: renderer.driverFactory,
      environment: "jsdom",
    });

    const target = renderer.target();
    expect(target).toMatchObject({
      id: `test-frontend-${renderer.id}`,
      provides: ["tests:frontend"],
      role: "verification",
    });
    const emitted = target.emit({ application } as never);
    expect((emitted.files ?? []).map((file) => file.path))
      .toContain(`tests/frontend.${renderer.id}.generated.test.ts`);
    expect(emitted.devDependencies).toMatchObject({
      [`@slopmissle/test-frontend-${renderer.id}`]: "workspace:*",
    });
  });
});

describe("expo renderer binding", () => {
  const primitives = expoTestNativePrimitives();

  it("stands in for a React Native runtime with plain intrinsic element names", () => {
    expect(primitives).toMatchObject({ View: "div", Text: "span", Pressable: "button" });
  });

  it.each(["View", "Text", "Pressable"] as const)(
    "refuses primitives missing %s, which every surface needs",
    (missing) => {
      const incomplete = { ...primitives, [missing]: undefined } as typeof primitives;
      expect(() => expoRendererBinding({ primitives: incomplete }))
        .toThrow(ExpoFrontendBindingError);
      expect(() => expoRendererBinding({ primitives: incomplete }))
        .toThrow("must provide View, Text and Pressable");
    },
  );

  it("renders through the native primitives and components the host supplies", async () => {
    const native = await renderOnce(expoRendererBinding({ primitives: { ...primitives, Text: "mark" } }));
    const substituted = await renderOnce(expoRendererBinding({ primitives, catalog: { text: "mark" } }));
    const standIns = await renderOnce(expoRendererBinding({ primitives }));
    const snapshot = expoRendererBinding({ primitives }).snapshot;

    expect(JSON.stringify(snapshot(native as never))).toContain('"type":"mark"');
    expect(JSON.stringify(snapshot(substituted as never))).toContain('"type":"mark"');
    expect(JSON.stringify(snapshot(standIns as never))).toContain('"type":"span"');
    expect(JSON.stringify(snapshot(standIns as never))).not.toContain('"type":"mark"');
  });

  it("reports a submit interaction as unsupported rather than faking a dispatch", async () => {
    expect(expoRendererBinding({ primitives }).submitForm).toBeUndefined();

    const driver = createExpoFrontendTestDriver({ application });
    const context = { plan, caseId: renderedCaseId, layer: "frontend" as const, inputs: {}, history: [] };
    await driver.execute(renderStep!, context);
    await expect(driver.execute(
      { kind: "interact", targetId: "component.restaurant.toggle", interaction: "submit" },
      context,
    )).rejects.toBeInstanceOf(UnsupportedTestStepError);
  });

  it("mounts every frontend case through its own driver factory", async () => {
    const standIn = createExpoFrontendTestDriver({ application });
    expect(standIn.name).toBe("frontend(expo)");
    const suite = await createHarness(plan, standIn).runSuite("frontend");
    expect(suite.cases.filter((result) => result.status === "failed")).toEqual([]);

    const supplied = createExpoFrontendTestDriver({
      application,
      primitives: { ...primitives, Text: "mark" },
      catalog: { text: "mark" },
    });
    const suppliedSuite = await createHarness(plan, supplied).runSuite("frontend");
    expect(suppliedSuite.cases.filter((result) => result.status === "failed")).toEqual([]);
    expect(suppliedSuite.cases.length).toBe(suite.cases.length);
  });

  it("describes the stack and the suite it contributes to a generated package", () => {
    expect(expoFrontendStack()).toMatchObject({
      id: "expo",
      layer: "frontend",
      driverModuleSpecifier: "@slopmissle/test-frontend-expo",
      driverFactory: "createExpoFrontendTestDriver",
    });
    expect(expoFrontendStack()).not.toHaveProperty("environment");

    const target = expoFrontendTestTarget();
    expect(target).toMatchObject({
      id: "test-frontend-expo",
      provides: ["tests:frontend"],
      role: "verification",
    });
    const emitted = target.emit({ application } as never);
    expect((emitted.files ?? []).map((file) => file.path)).toContain("tests/frontend.expo.generated.test.ts");
    expect(emitted.devDependencies).toMatchObject({ "@slopmissle/test-frontend-expo": "workspace:*" });
  });
});
