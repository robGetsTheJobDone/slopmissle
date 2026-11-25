import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import type { ApplicationIr, Node, TypeExpression } from "@slopmissle/ir";
import {
  lowerToTestPlan,
  serializeTestPlan,
  summarizeTestPlan,
  testPlanFingerprint,
  testPlanIrSchema,
  TestPlanLoweringError,
  type TestCase,
  type TestPlanIr,
} from "@slopmissle/test-plan";
import { parsedNodeFixtures } from "./fixtures/ir-node-fixtures.js";

const authorization = {
  schemaVersion: 1 as const,
  defaultEffect: "deny" as const,
  relationships: [],
  permissions: [],
  operations: [],
  visibilityPredicates: [],
};

function application(nodes: Node[], edges: ApplicationIr["edges"]): ApplicationIr {
  const root = { ...parsedNodeFixtures.application, id: "application.plan", name: "Plan" };
  return { schemaVersion: 1, root: root.id, nodes: [root, ...nodes], edges, authorization, authentication: null };
}

function allCases(plan: TestPlanIr): TestCase[] {
  return plan.suites.flatMap((suite) => suite.cases);
}

function caseById(plan: TestPlanIr, id: string): TestCase {
  const found = allCases(plan).find((testCase) => testCase.id === id);
  if (!found) throw new Error(`Missing case ${id}. Have: ${allCases(plan).map((entry) => entry.id).join(", ")}`);
  return found;
}

const restaurantSource = readFileSync(resolve("examples/restaurant/app.slop"), "utf8");
const restaurantIr = (): ApplicationIr => compile(restaurantSource);

describe("test-plan lowering", () => {
  it("rejects an application graph without its root node", () => {
    const ir = application([], []);
    expect(() => lowerToTestPlan({ ...ir, nodes: ir.nodes.slice(1), root: "application.plan" }))
      .toThrow(TestPlanLoweringError);
    try {
      const broken = application([], []);
      lowerToTestPlan({ ...broken, nodes: broken.nodes.slice(1) });
    } catch (error) {
      expect((error as TestPlanLoweringError).diagnostics).toEqual([{
        code: "TEST_PLAN_APPLICATION_ROOT_MISSING",
        message: "Test-plan lowering requires the application root node",
      }]);
    }
  });

  it("derives actors from roles, capabilities, identity, and session state", () => {
    const capability = { ...parsedNodeFixtures.capability, id: "capability.manage", name: "Manage" };
    const role = { ...parsedNodeFixtures.role, id: "role.admin", name: "Admin" };
    const identity = { ...parsedNodeFixtures.identity, id: "identity.user", name: "User", claims: [] };
    const session = { ...parsedNodeFixtures.sessionState, id: "session-state.user", name: "UserSession" };
    const plan = lowerToTestPlan(application(
      [capability, role, identity, session],
      [
        { kind: "grants", from: role.id, to: capability.id },
        { kind: "holdsRole", from: session.id, to: role.id },
        { kind: "represents", from: session.id, to: identity.id },
      ],
    ));
    expect(plan.actors).toEqual([
      { id: "actor.anonymous", kind: "anonymous", name: "Anonymous", roleIds: [], capabilityIds: [] },
      {
        id: "actor.unprivileged",
        kind: "identified",
        name: "Unprivileged",
        roleIds: [],
        capabilityIds: [],
        identityId: identity.id,
      },
      {
        id: "actor.role-admin",
        kind: "role",
        name: "Admin",
        sourceNodeId: role.id,
        roleIds: [role.id],
        capabilityIds: [capability.id],
        identityId: identity.id,
        sessionStateId: session.id,
      },
      { id: "actor.system", kind: "system", name: "System", roleIds: [role.id], capabilityIds: [capability.id] },
    ]);
  });

  it("lowers every field type, reference, and relation into a seedable fixture graph", () => {
    const group = { ...parsedNodeFixtures.entity, id: "entity.group", name: "Group" };
    const member = { ...parsedNodeFixtures.entity, id: "entity.member", name: "Member" };
    const alias = {
      ...parsedNodeFixtures.type,
      id: "type.alias",
      name: "Alias",
      value: { kind: "optional" as const, value: { kind: "primitive" as const, name: "string" as const } },
    };
    const cyclic = { ...parsedNodeFixtures.type, id: "type.cyclic", name: "Cyclic", value: { kind: "named" as const, typeId: "type.cyclic" } };
    const fieldTypes: Array<[string, TypeExpression]> = [
      ["Text", { kind: "primitive", name: "string" }],
      ["Count", { kind: "primitive", name: "integer" }],
      ["Amount", { kind: "primitive", name: "decimal" }],
      ["Flag", { kind: "primitive", name: "boolean" }],
      ["Day", { kind: "primitive", name: "date" }],
      ["At", { kind: "primitive", name: "timestamp" }],
      ["Fixed", { kind: "literal", value: "constant" }],
      ["Tags", { kind: "list", item: { kind: "primitive", name: "string" } }],
      ["Shape", { kind: "object", fields: [{ name: "inner", valueType: { kind: "primitive", name: "string" } }] }],
      ["Either", { kind: "union", members: [{ kind: "primitive", name: "string" }, { kind: "primitive", name: "integer" }] }],
      ["Owner", { kind: "reference", entityId: group.id }],
      ["MaybeOwner", { kind: "optional", value: { kind: "reference", entityId: group.id } }],
      ["Aliased", { kind: "named", typeId: alias.id }],
      ["Broken", { kind: "named", typeId: cyclic.id }],
      ["Missing", { kind: "named", typeId: "type.absent" }],
    ];
    const fields = fieldTypes.map(([name, valueType], index) => ({
      ...parsedNodeFixtures.field,
      id: `field.member-${index}`,
      name,
      valueType,
      required: index % 2 === 0,
    }));
    const relation = {
      ...parsedNodeFixtures.relation,
      id: "relation.group-members",
      name: "GroupMembers",
      relationType: "oneToMany" as const,
      property: "members",
      inverse: "group",
      required: true,
      joinEntityId: undefined,
    };
    const optionalRelation = {
      ...parsedNodeFixtures.relation,
      id: "relation.member-sponsor",
      name: "MemberSponsor",
      relationType: "manyToOne" as const,
      property: "sponsor",
      inverse: "sponsored",
      required: false,
      joinEntityId: undefined,
    };
    const joinTable = {
      ...parsedNodeFixtures.relation,
      id: "relation.group-partners",
      name: "GroupPartners",
      relationType: "manyToMany" as const,
      property: "partners",
      inverse: "partnerOf",
      required: false,
      joinEntityId: undefined,
    };
    const invariant = {
      ...parsedNodeFixtures.invariant,
      id: "invariant.member-count",
      name: "MemberCount",
      entityId: member.id,
      message: "Count must be positive",
      condition: {
        kind: "binary" as const,
        operator: ">" as const,
        left: { kind: "path" as const, root: "Count", segments: [], target: { kind: "local" as const, name: "Count", ownerId: "invariant.member-count" } },
        right: { kind: "literal" as const, value: 0 },
      },
    };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.main", name: "Main" };
    const plan = lowerToTestPlan(application(
      [group, member, alias, cyclic, ...fields, relation, optionalRelation, joinTable, invariant, persistence],
      [
        { kind: "stores", from: persistence.id, to: group.id },
        { kind: "stores", from: persistence.id, to: member.id },
        ...fields.map((field) => ({ kind: "contains" as const, from: member.id, to: field.id })),
        { kind: "relatesFrom", from: relation.id, to: group.id },
        { kind: "relatesTo", from: relation.id, to: member.id },
        { kind: "relatesFrom", from: optionalRelation.id, to: member.id },
        { kind: "relatesTo", from: optionalRelation.id, to: member.id },
        { kind: "relatesFrom", from: joinTable.id, to: group.id },
        { kind: "relatesTo", from: joinTable.id, to: member.id },
        { kind: "constrains", from: invariant.id, to: member.id },
      ],
    ));

    expect(plan.fixtures.map((fixture) => fixture.id)).toEqual(["fixture.entity-group", "fixture.entity-member"]);
    expect(plan.seedOrder).toEqual(["fixture.entity-group", "fixture.entity-member"]);
    const memberFixture = plan.fixtures[1];
    expect(memberFixture).toMatchObject({
      name: "MemberFactory",
      entityId: member.id,
      persistenceId: persistence.id,
      dependsOn: ["fixture.entity-group"],
      invariants: [{ invariantId: invariant.id, message: "Count must be positive" }],
    });
    expect(memberFixture?.fields).toMatchSnapshot();
  });

  it("lowers a complete application into backend, frontend, end-to-end, and agent suites", () => {
    const plan = lowerToTestPlan(restaurantIr());
    expect(plan.suites.map((suite) => suite.layer)).toEqual(["backend", "frontend", "e2e", "agent", "eval"]);
    expect(plan.suites.map((suite) => suite.harness.runner)).toEqual(["node", "dom", "browser", "agent", "eval"]);

    expect(caseById(plan, "case:backend:query:query-restaurant-search")).toMatchObject({
      layer: "backend",
      actorId: "actor.role-restaurant-admin",
      assertions: expect.arrayContaining([{ kind: "allowed" }, { kind: "cardinality", cardinality: "page" }]),
    });
    expect(caseById(plan, "case:backend:authorization:query-restaurant-search").assertions)
      .toContainEqual({ kind: "denied", reason: "capability" });
    expect(caseById(plan, "case:backend:mutation:mutation-restaurant-set-active").assertions)
      .toContainEqual({ kind: "eventEmitted", eventId: "event.restaurant.active-changed", count: "once" });
    expect(caseById(plan, "case:backend:mutation-guard:mutation-restaurant-set-active:0").assertions)
      .toContainEqual({ kind: "mutationRejected", message: "Restaurant id is required" });
    // The example's transactional mutation makes a single write, so a failure
    // could leave nothing partial behind and no rollback case is planned.
    expect(allCases(plan).filter((testCase) => testCase.kind === "rollback")).toEqual([]);
    expect(caseById(plan, "case:backend:invariant:invariant-restaurant-capacity-positive").steps)
      .toContainEqual({
        kind: "seed",
        fixtureId: "fixture.entity-restaurant",
        count: 1,
        violateInvariantId: "invariant.restaurant.capacity-positive",
      });
    const toggle = allCases(plan).find((testCase) =>
      testCase.kind === "journey" && testCase.sourceNodeIds.includes("action.restaurant.toggle-active"));
    expect(toggle).toMatchObject({
      actorId: "actor.role-restaurant-admin",
      steps: expect.arrayContaining([
        { kind: "authenticate", actorId: "actor.role-restaurant-admin" },
        { kind: "navigate", path: "/restaurants", routeName: "restaurants", viewId: "view.restaurant.list" },
        expect.objectContaining({ kind: "interact", interaction: "click", label: "Toggle active" }),
      ]),
      assertions: expect.arrayContaining([
        expect.objectContaining({ kind: "actionDispatched", actionId: "action.restaurant.toggle-active" }),
      ]),
    });
    expect(toggle?.sourceNodeIds).toContain("component.restaurant.toggle");

    const summary = summarizeTestPlan(plan);
    expect(summary.totalCases).toBe(allCases(plan).length);
    expect(summary.coveredNodes).toBe(plan.coverage.length);
    expect(summary.uncoveredNodes).toBe(plan.uncovered.length);
    expect(summary.byPriority.critical).toBeGreaterThan(0);
  });

  it("plans the declared swipe releases in Ember's rendered card", () => {
    const plan = lowerToTestPlan(compile(readFileSync("examples/ember/app.slop", "utf8")), { layers: ["e2e"] });
    const swipes = allCases(plan).filter((testCase) =>
      testCase.kind === "journey" && testCase.steps.some((step) => step.kind === "interact" && step.interaction === "swipe"));
    expect(swipes).toHaveLength(2);
    expect(swipes.map((testCase) => testCase.steps.find((step) => step.kind === "interact"))).toMatchObject([
      {
        kind: "interact",
        identity: "ui.ember.swipe-card.gesture",
        componentInstanceIds: [expect.any(String)],
        gestureRelease: { index: 0, source: "offsetX", operator: ">", threshold: 110 },
      },
      {
        kind: "interact",
        identity: "ui.ember.swipe-card.gesture",
        componentInstanceIds: [expect.any(String)],
        gestureRelease: { index: 1, source: "offsetX", operator: "<", threshold: -110 },
      },
    ]);
    for (const [index, testCase] of swipes.entries()) {
      expect(testCase.steps.map((step) => step.kind)).toEqual(["seed", "authenticate", "navigate", "interact", "readRecord"]);
      expect(testCase.steps[0]).toMatchObject({
        fixtureId: "fixture.entity-ember-profile",
        fieldValues: [{ name: "verdict", value: "unseen" }],
      });
      expect(testCase.assertions).toContainEqual({
        kind: "recordFieldEquals", stepIndex: 4, field: "verdict", value: index === 0 ? "like" : "pass",
      });
      expect(testCase.assertions).toContainEqual({
        kind: "eventEmitted", stepIndex: 3, eventId: "event.ember.swiped", count: "once",
      });
      expect(testCase.assertions.some((assertion) => assertion.kind === "eventEmitted" &&
        assertion.eventId === "event.ember.sparked")).toBe(false);
    }
  });

  it("derives the applicant and reviewer controls from Private Club's graph", () => {
    const plan = lowerToTestPlan(compile(readFileSync("examples/private-club/app.slop", "utf8")), { layers: ["e2e"] });
    const journeys = allCases(plan).filter((testCase) => testCase.kind === "journey" && !testCase.tags.includes("handoff"));
    const apply = journeys.find((testCase) => testCase.sourceNodeIds.includes("action.club.apply-for-membership"));
    expect(apply).toMatchObject({
      actorId: "actor.role-club-applicant",
      steps: [
        { kind: "authenticate" },
        { kind: "navigate", path: "/apply" },
        {
          kind: "interact", interaction: "submit", identity: "ui.membership-application.form",
          fields: expect.arrayContaining([
            { name: "planName", required: true, generator: { kind: "literal", value: "Founding Household" } },
          ]),
        },
        { kind: "readRecord", key: { stepIndex: 2 } },
      ],
    });
    const approve = journeys.find((testCase) => testCase.sourceNodeIds.includes("action.club.approve-membership"));
    expect(approve).toMatchObject({
      actorId: "actor.role-club-membership-manager",
      steps: [
        { kind: "seed", fieldValues: [{ name: "status", value: "pending" }] },
        { kind: "authenticate" },
        { kind: "navigate", path: "/admin/applications" },
        { kind: "interact", interaction: "click", identity: "ui.membership-applications.approve" },
        { kind: "readRecord" },
      ],
    });
    const handoff = allCases(plan).find((testCase) => testCase.tags.includes("handoff") &&
      testCase.sourceNodeIds.includes("action.club.apply-for-membership") &&
      testCase.sourceNodeIds.includes("action.club.approve-membership"));
    expect(handoff?.steps).toMatchObject([
      { kind: "authenticate", actorId: "actor.role-club-applicant" },
      { kind: "navigate", path: "/apply" },
      { kind: "interact", identity: "ui.membership-application.form" },
      { kind: "readRecord", key: { stepIndex: 2 } },
      { kind: "authenticate", actorId: "actor.role-club-membership-manager" },
      { kind: "navigate", path: "/admin/applications" },
      { kind: "interact", identity: "ui.membership-applications.approve", inputFromResult: { name: "id", stepIndex: 2 } },
      { kind: "readRecord", key: { stepIndex: 2 } },
    ]);
    expect(handoff?.assertions).toContainEqual({
      kind: "recordFieldEquals", stepIndex: 7, field: "status", value: "approved",
    });
  });

  it("restricts the plan to the requested layers", () => {
    const plan = lowerToTestPlan(restaurantIr(), { layers: ["backend", "eval"] });
    expect(plan.suites.map((suite) => suite.layer)).toEqual(["backend", "eval"]);
    expect(plan.uncovered.map((entry) => entry.kind)).toContain("view");
    expect(plan.diagnostics.every((diagnostic) => diagnostic.code === "TEST_PLAN_NODE_UNCOVERED")).toBe(true);
  });

  it("serializes to a stable document and fingerprint", () => {
    const first = lowerToTestPlan(restaurantIr());
    const second = lowerToTestPlan(restaurantIr());
    expect(serializeTestPlan(first)).toEqual(serializeTestPlan(second));
    expect(testPlanFingerprint(first)).toEqual(testPlanFingerprint(second));
    expect(testPlanFingerprint(first)).toMatch(/^[0-9a-f]{16}$/);
    expect(testPlanIrSchema.parse(JSON.parse(serializeTestPlan(first)))).toEqual(first);
  });

  it("rejects a plan whose references do not resolve", () => {
    const plan = lowerToTestPlan(restaurantIr());
    const withUnknownActor = {
      ...plan,
      suites: plan.suites.map((suite, index) => index === 0
        ? { ...suite, cases: suite.cases.map((testCase) => ({ ...testCase, actorId: "actor.absent" })) }
        : suite),
    };
    expect(() => testPlanIrSchema.parse(withUnknownActor)).toThrow(/unknown actor/);
    expect(() => testPlanIrSchema.parse({ ...plan, seedOrder: ["fixture.absent"] })).toThrow(/unknown fixture/);
    expect(() => testPlanIrSchema.parse({ ...plan, actors: [...plan.actors, plan.actors[0]] })).toThrow(/Duplicate actor ID/);
    expect(() => testPlanIrSchema.parse({
      ...plan,
      coverage: [{ sourceNodeId: "entity.restaurant", kind: "entity", caseIds: ["case.absent"] }],
    })).toThrow(/unknown case/);
    expect(() => testPlanIrSchema.parse({
      ...plan,
      fixtures: plan.fixtures.map((fixture) => ({ ...fixture, dependsOn: ["fixture.absent"] })),
    })).toThrow(/unknown fixture/);
    expect(() => testPlanIrSchema.parse({
      ...plan,
      suites: plan.suites.map((suite) => ({ ...suite, layer: "backend" as const })),
    })).toThrow(/Duplicate suite layer/);

    const firstSuite = plan.suites[0];
    const firstCase = firstSuite?.cases[0];
    if (!firstSuite || !firstCase) throw new Error("Expected a backend case to mutate");
    const withBrokenCase = (overrides: Partial<TestCase>) => ({
      ...plan,
      suites: [{ ...firstSuite, cases: [{ ...firstCase, ...overrides }] }, ...plan.suites.slice(1)],
    });
    expect(() => testPlanIrSchema.parse(withBrokenCase({ fixtureIds: ["fixture.absent"] })))
      .toThrow(/references unknown fixture/);
    expect(() => testPlanIrSchema.parse(withBrokenCase({
      steps: [{ kind: "seed", fixtureId: "fixture.absent", count: 1 }],
    }))).toThrow(/seeds unknown fixture/);
    expect(() => testPlanIrSchema.parse(withBrokenCase({
      steps: [{ kind: "authenticate", actorId: "actor.absent" }],
    }))).toThrow(/authenticates unknown actor/);
    expect(() => testPlanIrSchema.parse(withBrokenCase({ layer: "frontend" })))
      .toThrow(/does not match suite layer/);
  });
});
