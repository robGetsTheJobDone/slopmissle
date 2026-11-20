import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import {
  createHarness,
  defaultSuiteTimeouts,
  UnsupportedTestStepError,
  type TestStepContext,
  type TestValue,
} from "@slopmissle/test-harness";
import {
  createFrontendTestDriver,
  frontendStack,
  frontendTestTarget,
  FrontendDriverError,
  inMemoryRendererBinding,
} from "@slopmissle/test-frontend";
import { lowerToTestPlan } from "@slopmissle/test-plan";

const application = compile(readFileSync(resolve("examples/restaurant/app.slop"), "utf8"));
const plan = lowerToTestPlan(application, { layers: ["frontend"] });

function driver() {
  return createFrontendTestDriver({ application, renderer: inMemoryRendererBinding() });
}

describe("frontend test driver on the in-memory renderer", () => {
  it("runs every frontend case of the example against a real renderer", async () => {
    const harness = createHarness(plan, driver());
    const suite = await harness.runSuite("frontend");
    const report = suite.cases
      .filter((result) => result.status === "failed")
      .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
      .join("\n");
    expect(report, report).toBe("");
    expect(suite.cases.length).toBeGreaterThan(0);
  });

  it("mounts a view and reports the plan nodes it rendered", async () => {
    const harness = createHarness(plan, driver());
    const result = await harness.run("case:frontend:view:view-restaurant-list");
    const render = result.observations.at(-1);
    expect(render?.rendered ?? []).toContain("view.restaurant.list");
    expect((render?.rendered ?? []).length).toBeGreaterThan(1);
    expect(render?.theme).toBeDefined();
  });

  it("reports the empty branch when the bound collection has no rows", async () => {
    const harness = createHarness(plan, driver());
    const empty = plan.suites
      .flatMap((suite) => suite.cases)
      .find((testCase) => testCase.kind === "collection-empty");
    if (!empty) return;
    const result = await harness.run(empty.id);
    expect(result.observations.at(-1)?.renderState).toBe("empty");
  });

  it("refuses to interact before anything is rendered", async () => {
    const instance = driver();
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "interact", targetId: "component.restaurant.toggle", interaction: "click" },
      { plan, caseId: "case.absent", layer: "frontend", inputs: {}, history: [] },
    ))).rejects.toThrow(FrontendDriverError);
  });
});

const clubApplication = compile(readFileSync(resolve("examples/private-club/app.slop"), "utf8"));
const clubPlan = lowerToTestPlan(clubApplication, { layers: ["frontend"] });

function clubDriver() {
  return createFrontendTestDriver({ application: clubApplication, renderer: inMemoryRendererBinding() });
}

function withoutFormSupport(binding: ReturnType<typeof inMemoryRendererBinding>) {
  const { submitForm: _unsupported, ...rest } = binding;
  return rest;
}

function clubContext(caseId: string, inputs: Record<string, TestValue> = {}): TestStepContext {
  return { plan: clubPlan, caseId, layer: "frontend", inputs, history: [] };
}

const tinderApplication = compile(readFileSync(resolve("examples/tinder/app.slop"), "utf8"));
const tinderPlan = lowerToTestPlan(tinderApplication, { layers: ["frontend"] });

describe("frontend driver across applications with forms, routes and conditionals", () => {
  it.each([
    ["private club", clubApplication, clubPlan] as const,
    ["tinder", tinderApplication, tinderPlan] as const,
  ])("runs every frontend case of the %s example without a failure", async (_name, app, casePlan) => {
    const harness = createHarness(casePlan, createFrontendTestDriver({ application: app }));
    const suite = await harness.runSuite("frontend");
    const report = suite.cases
      .filter((result) => result.status === "failed")
      .map((result) => `${result.caseId}: ${result.failures.join("; ")}`)
      .join("\n");
    expect(report, report).toBe("");
    expect(suite.cases.filter((result) => result.status === "passed").length).toBeGreaterThan(10);
  });
});

describe("frontend rendering of a collection view's branches", () => {
  it("mounts the branch the render mode asks for", async () => {
    const instance = clubDriver();
    const observed: Array<[string, string | undefined]> = [];
    for (const mode of ["default", "loading", "empty", "error", "alternate"] as const) {
      const rendered = await instance.execute(
        { kind: "render", targetId: "view.club.billing", bindings: [], ...(mode === "default" ? {} : { mode }) },
        clubContext(`case.mode.${mode}`),
      );
      expect(rendered.allowed).toBe(true);
      expect(rendered.rendered).toContain("view.club.billing");
      observed.push([mode, rendered.renderState]);
    }
    expect(observed).toEqual([
      ["default", "default"],
      ["loading", "loading"],
      ["empty", "empty"],
      ["error", "error"],
      ["alternate", "alternate"],
    ]);
    await instance.tearDown?.("case.mode");
  });

  it("gives the collection rows the surface can read fields off", async () => {
    const instance = clubDriver();
    const rendered = await instance.execute(
      { kind: "render", targetId: "view.club.members", bindings: [] },
      clubContext("case.rows"),
    );
    expect(rendered.renderState).toBe("default");
    expect((rendered.rendered ?? []).filter((id) => id.includes(".repeat.")).length).toBeGreaterThan(0);
    await instance.tearDown?.("case.rows");
  });

  it("renders a view in the requested mode when the step names a design system", async () => {
    const instance = clubDriver();
    const rendered = await instance.execute(
      { kind: "render", targetId: "design-system.club.web", bindings: [], mode: "dark" },
      clubContext("case.theme-case"),
    );
    expect(rendered.allowed).toBe(true);
    expect(rendered.theme).toEqual({ designSystemId: "design-system.club.web", mode: "dark" });
    await instance.tearDown?.("case.theme-case");
  });

  it("reports the theme mode the options name", async () => {
    const instance = createFrontendTestDriver({ application: clubApplication, themeMode: "dark" });
    const rendered = await instance.execute(
      { kind: "render", targetId: "view.club.billing", bindings: [] },
      clubContext("case.theme"),
    );
    expect(rendered.theme?.mode).toBe("dark");
    await instance.tearDown?.("case.theme");
  });
});

describe("frontend interaction with a mounted surface", () => {
  it("submits the form the case names and reports what it dispatched", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.membership-application", bindings: [] },
      clubContext("case.submit"),
    );
    const submitted = await instance.execute(
      {
        kind: "interact",
        targetId: "view.club.membership-application",
        interaction: "submit",
        identity: "ui.membership-application.form",
      },
      clubContext("case.submit", { applicantName: "Ada", email: "ada@example.test" }),
    );
    expect(submitted.allowed).toBe(true);
    expect(submitted.blockedFields).toBeUndefined();
    expect(submitted.actions).toBeDefined();
    await instance.tearDown?.("case.submit");
  });

  it("reports the error and the fields when the host has no such form", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.admin", bindings: [] },
      clubContext("case.formless"),
    );
    const submitted = await instance.execute(
      { kind: "interact", targetId: "view.club.admin", interaction: "submit" },
      clubContext("case.formless", { headline: "News" }),
    );
    expect(submitted.allowed).toBe(false);
    expect(submitted.error).toContain("no form at index 0");
    expect(submitted.blockedFields).toEqual([]);
    await instance.tearDown?.("case.formless");
  });

  it("leaves a validation case unsupported unless the host enforces required fields", async () => {
    const validationCase = clubPlan.suites
      .flatMap((suite) => suite.cases)
      .find((testCase) => testCase.assertions.some((assertion) => assertion.kind === "formValidates"));
    expect(validationCase).toBeDefined();
    const silent = createHarness(clubPlan, createFrontendTestDriver({ application: clubApplication }));
    expect((await silent.run(validationCase?.id ?? "")).status).toBe("unsupported");

    const validating = createHarness(clubPlan, createFrontendTestDriver({
      application: clubApplication,
      renderer: { ...inMemoryRendererBinding(), validatesForms: true },
    }));
    const result = await validating.run(validationCase?.id ?? "");
    expect(result.status).not.toBe("unsupported");
    expect(result.observations.at(-1)?.blockedFields).toEqual([]);
  });

  it("reports a host that refuses a submit with something other than an error", async () => {
    const instance = createFrontendTestDriver({
      application: clubApplication,
      renderer: {
        ...inMemoryRendererBinding(),
        submitForm: async () => {
          throw "the form closed before the case reached it";
        },
      },
    });
    await instance.execute(
      { kind: "render", targetId: "view.club.membership-application", bindings: [] },
      clubContext("case.odd-rejection"),
    );
    expect(await instance.execute(
      { kind: "interact", targetId: "view.club.membership-application", interaction: "submit" },
      clubContext("case.odd-rejection", { applicantName: "Ada" }),
    )).toEqual({
      allowed: false,
      error: "the form closed before the case reached it",
      blockedFields: [],
    });
    await instance.tearDown?.("case.odd-rejection");
  });

  it("leaves a submit unsupported when the renderer cannot drive a form", async () => {
    const instance = createFrontendTestDriver({
      application: clubApplication,
      renderer: withoutFormSupport(inMemoryRendererBinding()),
    });
    await instance.execute(
      { kind: "render", targetId: "view.club.membership-application", bindings: [] },
      clubContext("case.no-submit"),
    );
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "interact", targetId: "view.club.membership-application", interaction: "submit" },
      clubContext("case.no-submit"),
    ))).rejects.toThrow(UnsupportedTestStepError);
    await instance.tearDown?.("case.no-submit");
  });

  it("treats a fill that names only a form as preparing the submit that follows", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.membership-application", bindings: [] },
      clubContext("case.prepare"),
    );
    expect(await instance.execute(
      {
        kind: "interact",
        targetId: "view.club.membership-application",
        interaction: "fill",
        identity: "ui.membership-application.form",
      },
      clubContext("case.prepare"),
    )).toEqual({ allowed: true, detail: { prepared: "ui.membership-application.form" } });
    expect(await instance.execute(
      { kind: "interact", targetId: "view.club.membership-application", interaction: "fill" },
      clubContext("case.prepare"),
    )).toEqual({ allowed: true, detail: { prepared: "view.club.membership-application" } });
    await instance.tearDown?.("case.prepare");
  });

  it("writes a named field through the view model the surface is bound to", async () => {
    const instance = createFrontendTestDriver({ application });
    await instance.execute(
      { kind: "render", targetId: "component.restaurant.toggle", bindings: [] },
      { plan, caseId: "case.fill", layer: "frontend", inputs: {}, history: [] },
    );
    const filled = await instance.execute(
      { kind: "interact", targetId: "local-state.restaurant-toggle-ui", interaction: "fill", label: "showInactive" },
      { plan, caseId: "case.fill", layer: "frontend", inputs: { showInactive: true }, history: [] },
    );
    expect(filled.allowed).toBe(true);
    expect(filled.stateUpdates).toEqual([{ stateId: "local-state.restaurant-toggle-ui", field: "showInactive" }]);
    await instance.tearDown?.("case.fill");
  });

  it("leaves a fill unsupported when the surface binds no writable state root", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.billing", bindings: [] },
      clubContext("case.unwritable"),
    );
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "interact", targetId: "local-state.absent", interaction: "fill", label: "note" },
      clubContext("case.unwritable"),
    ))).rejects.toThrow(UnsupportedTestStepError);
    await instance.tearDown?.("case.unwritable");
  });

  it("dispatches the command behind a clicked control", async () => {
    const instance = createFrontendTestDriver({ application });
    await instance.execute(
      { kind: "render", targetId: "component.restaurant.toggle", bindings: [] },
      { plan, caseId: "case.click", layer: "frontend", inputs: {}, history: [] },
    );
    const clicked = await instance.execute(
      { kind: "interact", targetId: "component.restaurant.toggle", interaction: "click" },
      { plan, caseId: "case.click", layer: "frontend", inputs: {}, history: [] },
    );
    expect(clicked.allowed).toBe(true);
    expect([...(clicked.actions ?? []), ...(clicked.stateUpdates ?? [])].length).toBeGreaterThan(0);
    await instance.tearDown?.("case.click");
  });

  it("mounts the view a navigate step names and reports the route it took", async () => {
    const instance = clubDriver();
    const navigated = await instance.execute(
      { kind: "navigate", path: "/admin/billing", routeName: "billing", viewId: "view.club.billing" },
      clubContext("case.navigate"),
    );
    expect(navigated.allowed).toBe(true);
    expect(navigated.renderState).toBe("default");
    expect(navigated.rendered).toContain("view.club.billing");
    expect(navigated.detail).toEqual({ path: "/admin/billing", route: "billing" });
    await instance.tearDown?.("case.navigate");
  });

  it("leaves a route the case expects to be refused to the router", async () => {
    const guarded = clubPlan.suites
      .flatMap((suite) => suite.cases)
      .find((testCase) => testCase.assertions.some((assertion) => assertion.kind === "denied"));
    expect(guarded).toBeDefined();
    const harness = createHarness(clubPlan, clubDriver());
    const result = await harness.run(guarded?.id ?? "");
    expect(result.status).toBe("unsupported");
    expect(result.unsupportedSteps).toContain("navigate");
  });

  it("records a seed step and an authenticate step without touching the renderer", async () => {
    const instance = clubDriver();
    expect(await instance.execute(
      { kind: "seed", fixtureId: "fixture.entity-club-member", count: 3 },
      clubContext("case.seed"),
    )).toEqual({ allowed: true, count: 3, persisted: ["fixture.entity-club-member"] });
    expect(await instance.execute(
      { kind: "authenticate", actorId: "actor.club" },
      clubContext("case.seed"),
    )).toEqual({ allowed: true, detail: { actorId: "actor.club" } });
  });

  it("refuses a step or an interaction it cannot run", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.billing", bindings: [] },
      clubContext("case.unsupported"),
    );
    for (const step of [
      { kind: "render", targetId: "view.absent", bindings: [] },
      { kind: "navigate", path: "/absent", routeName: "absent", viewId: "view.absent" },
      { kind: "interact", targetId: "view.club.billing", interaction: "hover" },
      { kind: "runWorkflow", workflowId: "workflow.absent" },
    ] as never[]) {
      await expect(Promise.resolve().then(() => instance.execute(step, clubContext("case.unsupported"))))
        .rejects.toThrow(UnsupportedTestStepError);
    }
    await instance.tearDown?.("case.unsupported");
  });

  it("releases the mounted surface when the case tears down", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.billing", bindings: [] },
      clubContext("case.teardown"),
    );
    await instance.tearDown?.("case.teardown");
    await expect(Promise.resolve().then(() => instance.execute(
      { kind: "interact", targetId: "view.club.billing", interaction: "click" },
      clubContext("case.teardown"),
    ))).rejects.toThrow(FrontendDriverError);
  });
});

describe("the in-memory renderer binding", () => {
  it("refuses a form index the mounted surface does not have", async () => {
    const binding = inMemoryRendererBinding();
    const target = binding.createTarget();
    await expect(binding.submitForm?.(target, 0, {})).rejects.toThrow(FrontendDriverError);
  });

  it("refuses a target that holds no nodes at all", async () => {
    const binding = inMemoryRendererBinding();
    await expect(binding.submitForm?.({}, 0, {})).rejects.toThrow(FrontendDriverError);
    await expect(binding.submitForm?.({ nodes: ["not a node", null] }, 0, {}))
      .rejects.toThrow(FrontendDriverError);
  });
});

describe("the frontend stack descriptor", () => {
  it("describes the suite a generated package emits", () => {
    expect(frontendStack()).toEqual({
      id: "in-memory",
      layer: "frontend",
      driverModuleSpecifier: "@slopmissle/test-frontend",
      driverFactory: "createFrontendTestDriver",
      driverArguments: ["{ application: applicationIr }"],
      imports: [`import { applicationIr } from "./application.ir.js";`],
      timeoutMs: defaultSuiteTimeouts.frontend,
    });
  });

  it("carries the host overrides a renderer-specific stack supplies", () => {
    const stack = frontendStack({
      id: "react-dom",
      driverModuleSpecifier: "@slopmissle/test-frontend-react-dom",
      driverFactory: "createReactDomTestDriver",
      driverArguments: ["{ application: applicationIr, renderer }"],
      imports: [`import { renderer } from "./renderer.js";`],
      environment: "jsdom",
      timeoutMs: 4321,
    });
    expect(stack.id).toBe("react-dom");
    expect(stack.driverFactory).toBe("createReactDomTestDriver");
    expect(stack.imports).toEqual([`import { renderer } from "./renderer.js";`]);
    expect(stack.environment).toBe("jsdom");
    expect(stack.timeoutMs).toBe(4321);
  });

  it("contributes the generated frontend suite to an application package", () => {
    const contribution = frontendTestTarget().emit({ application } as never);
    expect((contribution.files ?? []).map((file) => file.path)).toContain("tests/frontend.in-memory.generated.test.ts");
    expect(contribution.devDependencies?.["@slopmissle/test-frontend"]).toBe("workspace:*");
    const suite = (contribution.files ?? []).find((file) => file.path.endsWith("frontend.in-memory.generated.test.ts"));
    expect(suite?.contents).toContain("createFrontendTestDriver");
  });
});

const themelessApplication = compile(`app Bare

entity Note identity "entity.bare.note" {
  body: string required identity "field.bare.note.body"
}

persistence Store identity "persistence.bare" {
  stores Note
  consistency transactional
}
outbox Events { using Store retries 4 backoff exponential }

query ListNotes identity "query.bare.list" (
  limit: integer = 10
): page<object { id: string body: string }> {
  from Note as note
  order by note.body ascending
  limit limit
  select {
    id: note.id
    body: note.body
  }
}

event NoteAdded identity "event.bare.added" {
  id: string required
}

subscription NoteUpdates identity "subscription.bare.updates" {
  on NoteAdded
}

mutation AddNote identity "mutation.bare.add" (
  noteBody: string
): string {
  transaction {
    let note = create Note { body: noteBody }
    emit NoteAdded { id: note.id }
    return note.id
  }
}

serverState Notes identity "server-state.bare.notes" {
  query ListNotes
  refreshOn NoteUpdates
}

type NoteMeta identity "type.bare.note-meta" = object {
  active: boolean
  label: string
}

type NoteSummary identity "type.bare.note-summary" = object {
  id: string
  meta: NoteMeta
}

component NoteRow identity "component.bare.row" {
  stack vertical identity "ui.bare.row" gap 4 {
    text "Note" identity "ui.bare.row.label"
    button "Expand" identity "ui.bare.row.expand" { set NoteUi.expanded = true }
  }
}

component NoteFlag identity "component.bare.flag" (flag: boolean) {
  stack vertical identity "ui.bare.flag" gap 4 {
    when flag {
      text "Flagged" identity "ui.bare.flag.on"
    }
  }
}

component NoteCard identity "component.bare.card" (note: NoteSummary, other: NoteMeta) {
  stack vertical identity "ui.bare.card" gap 4 {
    when note.meta.active {
      text note.meta.label identity "ui.bare.card.label"
    }
    when other.active {
      text other.label identity "ui.bare.card.other"
    }
  }
}

localState NoteUi identity "local-state.bare.ui" {
  owner NoteRow
  field expanded: boolean
}

derivedState NoteCollapsed identity "derived-state.bare.collapsed" {
  from NoteUi.expanded
  compute not
  exposeTo NoteRow
}

view NoteList identity "view.bare.list" {
  title "Notes"
  data Notes
  stack vertical identity "ui.bare.page" gap 8 {
    text "Notes" identity "ui.bare.heading"
    instance NoteRow as noteRow identity "ui.bare.row-instance" {
    }
  }
}

target Production { persistence Store dialect sqlite }
`);
const themelessPlan = lowerToTestPlan(themelessApplication, { layers: ["frontend"] });

describe("frontend rendering without a declared theme", () => {
  it("reports no theme when the application declares no design system", async () => {
    const instance = createFrontendTestDriver({ application: themelessApplication });
    const rendered = await instance.execute(
      { kind: "render", targetId: "view.bare.list", bindings: [] },
      { plan: themelessPlan, caseId: "case.themeless", layer: "frontend", inputs: {}, history: [] },
    );
    expect(rendered.allowed).toBe(true);
    expect(rendered.theme).toBeUndefined();
    await instance.tearDown?.("case.themeless");
  });

  it("records the local state a clicked control sets", async () => {
    const instance = createFrontendTestDriver({ application: themelessApplication });
    await instance.execute(
      { kind: "render", targetId: "component.bare.row", bindings: [] },
      { plan: themelessPlan, caseId: "case.set-state", layer: "frontend", inputs: {}, history: [] },
    );
    const clicked = await instance.execute(
      { kind: "interact", targetId: "component.bare.row", interaction: "click" },
      { plan: themelessPlan, caseId: "case.set-state", layer: "frontend", inputs: {}, history: [] },
    );
    expect(clicked.allowed).toBe(true);
    expect(clicked.stateUpdates).toEqual([{ stateId: "local-state.bare.ui", field: "expanded" }]);
    await instance.tearDown?.("case.set-state");
  });

  it("overlays the conditions the surface declares onto the binding the case supplies", async () => {
    const instance = createFrontendTestDriver({ application: themelessApplication });
    const render = async (note: TestValue, mode?: "alternate") => instance.execute(
      { kind: "render", targetId: "component.bare.card", bindings: [], ...(mode ? { mode } : {}) },
      {
        plan: themelessPlan,
        caseId: "case.binding",
        layer: "frontend",
        inputs: { note, other: { active: false, label: "other" } },
        history: [],
      },
    );
    const held = (observation: { rendered?: readonly string[] }, polarity: string) =>
      (observation.rendered ?? []).filter((id) => id.endsWith(`.condition.${polarity}`)).length;

    const nested = await render({ id: "n", meta: { active: false, label: "kept" } });
    expect(held(nested, "true")).toBe(2);

    const missing = await render({ id: "n" });
    expect(held(missing, "true")).toBe(2);

    const flipped = await render({ id: "n", meta: { active: true, label: "kept" } }, "alternate");
    expect(held(flipped, "false")).toBe(2);
    expect(flipped.renderState).toBe("alternate");
    await instance.tearDown?.("case.binding");
  });

  it("renders a branch whose condition names a root with no field path", async () => {
    const instance = createFrontendTestDriver({ application: themelessApplication });
    const rendered = await instance.execute(
      { kind: "render", targetId: "component.bare.flag", bindings: [] },
      { plan: themelessPlan, caseId: "case.flag", layer: "frontend", inputs: { flag: true }, history: [] },
    );
    expect(rendered.allowed).toBe(true);
    expect((rendered.rendered ?? []).filter((id) => id.includes(".condition."))).toHaveLength(2);
    await instance.tearDown?.("case.flag");
  });
});

describe("frontend rendering details", () => {
  it("falls back to the driver's own mode when a themed render names none", async () => {
    const instance = clubDriver();
    const rendered = await instance.execute(
      { kind: "render", targetId: "design-system.club.web", bindings: [] },
      clubContext("case.theme-default"),
    );
    expect(rendered.theme?.designSystemId).toBe("design-system.club.web");
    expect(rendered.theme?.mode).toBe("dark");
    await instance.tearDown?.("case.theme-default");
  });

  it("reports the default branch when an alternate render finds no condition to flip", async () => {
    const instance = createFrontendTestDriver({ application });
    const rendered = await instance.execute(
      { kind: "render", targetId: "view.restaurant.list", bindings: [], mode: "alternate" },
      { plan, caseId: "case.no-condition", layer: "frontend", inputs: {}, history: [] },
    );
    expect(rendered.renderState).toBe("default");
    await instance.tearDown?.("case.no-condition");
  });

  it("submits the form whose plan identity the step names", async () => {
    const instance = clubDriver();
    await instance.execute(
      { kind: "render", targetId: "view.club.membership-application", bindings: [] },
      clubContext("case.form-identity"),
    );
    const submitted = await instance.execute(
      {
        kind: "interact",
        targetId: "view.club.membership-application",
        interaction: "submit",
        identity: "view.club.membership-application.form.submit-membership-application-form",
      },
      clubContext("case.form-identity", { applicantName: "Ada" }),
    );
    expect(submitted.allowed).toBe(true);
    await instance.tearDown?.("case.form-identity");
  });

  it("follows the navigation command behind a clicked link", async () => {
    const instance = createFrontendTestDriver({ application: tinderApplication });
    await instance.execute(
      { kind: "render", targetId: "component.kindred.navigation", bindings: [] },
      { plan: tinderPlan, caseId: "case.nav", layer: "frontend", inputs: {}, history: [] },
    );
    const clicked = await instance.execute(
      { kind: "interact", targetId: "component.kindred.navigation", interaction: "click" },
      { plan: tinderPlan, caseId: "case.nav", layer: "frontend", inputs: {}, history: [] },
    );
    expect(clicked).toEqual({ allowed: true, actions: [], stateUpdates: [] });
    await instance.tearDown?.("case.nav");
  });
});

const chromeApplication = compile(`app Chrome

designToken Ink identity "design-token.chrome.ink" { role "content.foreground" category color light "#101010" dark "#f0f0f0" }

designAsset ChromeMark identity "design-asset.chrome.mark" {
  kind logo
  source "./assets/chrome.svg"
  alt "Chrome"
}

designSystem ChromeSystem identity "design-system.chrome" {
  template "shadcn"
  assets ChromeMark
  tokens Ink
  modes light, dark
  default light
}

component Badge identity "component.chrome.badge" {
  stack vertical identity "ui.chrome.badge" gap 4 {
    text "Badge" identity "ui.chrome.badge.text"
  }
}
`);
const chromePlan = lowerToTestPlan(chromeApplication, { layers: ["frontend"] });

describe("frontend rendering of an application with no view", () => {
  it("renders the only surface it has when a themed step names the design system", async () => {
    const instance = createFrontendTestDriver({ application: chromeApplication });
    const rendered = await instance.execute(
      { kind: "render", targetId: "design-system.chrome", bindings: [] },
      { plan: chromePlan, caseId: "case.chrome", layer: "frontend", inputs: {}, history: [] },
    );
    expect(rendered.allowed).toBe(true);
    expect(rendered.theme).toEqual({ designSystemId: "design-system.chrome", mode: "dark" });
    expect((rendered.rendered ?? []).length).toBeGreaterThan(1);
    await instance.tearDown?.("case.chrome");
  });
});
