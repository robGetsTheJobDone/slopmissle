import { describe, expect, it } from "vitest";
import type { ApplicationIr, Expression, Node } from "@slopmissle/ir";
import { lowerToTestPlan, type TestCase, type TestPlanIr } from "@slopmissle/test-plan";
import { parsedNodeFixtures } from "./fixtures/ir-node-fixtures.js";

const authorization = {
  schemaVersion: 1 as const,
  defaultEffect: "deny" as const,
  relationships: [],
  permissions: [],
  operations: [],
  visibilityPredicates: [],
};

const literal = (value: string | number | boolean | null): Expression => ({ kind: "literal", value });

/**
 * A graph whose declarations point at things that are missing, unreachable, or
 * unattached. The plan must still lower, and must report what it could not
 * build rather than dropping the declaration silently.
 */
function degenerateApplication(): ApplicationIr {
  const root = { ...parsedNodeFixtures.application, id: "application.degenerate", name: "Degenerate" };
  const capability = { ...parsedNodeFixtures.capability, id: "capability.unheld", name: "Unheld" };
  const role = { ...parsedNodeFixtures.role, id: "role.bystander", name: "Bystander" };
  const session = { ...parsedNodeFixtures.sessionState, id: "session-state.bare", name: "BareSession" };

  const record = { ...parsedNodeFixtures.entity, id: "entity.record", name: "Record" };
  const danglingReference = {
    ...parsedNodeFixtures.field,
    id: "field.record-owner",
    name: "owner",
    valueType: { kind: "reference" as const, entityId: "entity.absent" },
    required: true,
  };
  const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.main", name: "Main" };

  const unreachableRelation = {
    ...parsedNodeFixtures.relation,
    id: "relation.unattached",
    name: "Unattached",
    relationType: "manyToOne" as const,
    property: "parent",
    inverse: "children",
    required: true,
    joinEntityId: undefined,
  };

  const query = {
    ...parsedNodeFixtures.query,
    id: "query.unheld-list",
    name: "UnheldList",
    parameters: [],
    sourceAlias: "record",
    traversals: [{ path: { kind: "path" as const, root: "record", segments: ["owner"] }, alias: "owner", optional: true }],
    predicate: undefined,
    orderBy: [],
    pagination: {},
    groupBy: [],
    selections: [],
    cardinality: "many" as const,
    resultType: undefined,
  };
  const mutation = {
    ...parsedNodeFixtures.mutation,
    id: "mutation.typed",
    name: "TypedMutation",
    operation: "statements" as const,
    inputs: [],
    transactional: false,
    resultType: { kind: "primitive" as const, name: "string" as const },
    statements: [],
  };

  const namedEffect = {
    ...parsedNodeFixtures.effect,
    id: "effect.named",
    name: "NamedEffect",
    handlerId: undefined,
    handler: "observe",
  };
  const namedJob = {
    ...parsedNodeFixtures.job,
    id: "job.named",
    name: "NamedJob",
    handlerId: undefined,
    handler: "observe",
    execution: "background" as const,
    retry: { retries: 1, backoff: "fixed" as const },
  };
  const event = { ...parsedNodeFixtures.event, id: "event.happened", name: "Happened", fields: [] };

  const danglingRateLimit = {
    ...parsedNodeFixtures.rateLimit,
    id: "rate-limit.dangling",
    name: "DanglingLimit",
    namespace: "records",
    key: "global" as const,
    permits: 1,
    windowSeconds: 1,
    burst: 0,
    unavailable: "allow" as const,
  };
  const danglingIdempotency = {
    ...parsedNodeFixtures.idempotencyPolicy,
    id: "idempotency-policy.dangling",
    name: "DanglingIdempotency",
    namespace: "records",
    requirement: "optional" as const,
    retentionSeconds: 60,
  };
  const danglingConsistency = {
    ...parsedNodeFixtures.consistency,
    id: "consistency.dangling",
    name: "DanglingConsistency",
    resourceId: "entity.absent",
    invariant: literal(true),
    concurrency: "pessimistic" as const,
    conflictRetries: 0,
    isolation: "snapshot" as const,
    partitionBy: "id",
  };

  const action = { ...parsedNodeFixtures.action, id: "action.unwired", name: "UnwiredAction" };
  const emptyNavigation = {
    ...parsedNodeFixtures.navigation,
    id: "navigation.empty",
    name: "EmptyNavigation",
    startRoute: "missing",
    presentation: "embedded" as const,
    placement: "top" as const,
  };

  const nodes: Node[] = [
    root, capability, role, session,
    record, danglingReference, persistence, unreachableRelation,
    query, mutation, namedEffect, namedJob, event,
    danglingRateLimit, danglingIdempotency, danglingConsistency,
    action, emptyNavigation,
  ] as Node[];

  const edges: ApplicationIr["edges"] = [
    { kind: "stores", from: persistence.id, to: record.id },
    { kind: "contains", from: record.id, to: danglingReference.id },
    { kind: "relatesFrom", from: unreachableRelation.id, to: record.id },
    { kind: "reads", from: query.id, to: record.id },
    { kind: "requires", from: query.id, to: capability.id },
    { kind: "writes", from: mutation.id, to: record.id },
    { kind: "handles", from: namedEffect.id, to: event.id },
    { kind: "limits", from: danglingRateLimit.id, to: "node.absent" },
    { kind: "governsIdempotency", from: danglingIdempotency.id, to: "node.absent" },
  ];

  return { schemaVersion: 1, root: root.id, nodes, edges, authorization, authentication: null };
}

const plan: TestPlanIr = lowerToTestPlan(degenerateApplication());

function cases(kind: string): TestCase[] {
  return plan.suites.flatMap((suite) => suite.cases).filter((testCase) => testCase.kind === kind);
}

describe("test-plan lowering over a graph with missing and unattached declarations", () => {
  it("falls back to the system actor when no role holds the required capability", () => {
    expect(plan.actors.map((actor) => actor.id))
      .toEqual(["actor.anonymous", "actor.unprivileged", "actor.role-bystander", "actor.system"]);
    expect(plan.actors[2]).not.toHaveProperty("identityId");
    expect(plan.actors[2]).not.toHaveProperty("sessionStateId");
    expect(cases("query")[0]?.actorId).toBe("actor.system");
  });

  it("keeps a dangling reference field seedable and reports the fixture it needs", () => {
    expect(plan.fixtures.map((fixture) => fixture.id)).toEqual(["fixture.entity-record"]);
    expect(plan.fixtures[0]?.fields).toEqual([
      {
        name: "owner",
        sourceNodeId: "field.record-owner",
        generator: { kind: "reference", entityId: "entity.absent", fixtureId: "fixture.entity-absent" },
        required: true,
        referenceFixtureId: "fixture.entity-absent",
      },
      {
        name: "parent",
        sourceNodeId: "relation.unattached",
        generator: { kind: "string" },
        required: true,
      },
    ]);
    expect(plan.fixtures[0]?.dependsOn).toEqual([]);
    expect(plan.seedOrder).toEqual(["fixture.entity-record"]);
    expect(plan.diagnostics.some((diagnostic) => diagnostic.code === "TEST_PLAN_FIXTURE_MISSING")).toBe(true);
    expect(cases("consistency")[0]?.fixtureIds).toEqual([]);
    expect(cases("consistency")[0]?.steps.map((step) => step.kind)).toEqual(["concurrently"]);
  });

  it("plans a query with traversals but no predicate, and a mutation with only a result type", () => {
    expect(cases("query-filter")[0]?.assertions).toEqual([{ kind: "allowed" }]);
    expect(cases("mutation")[0]?.assertions).toContainEqual({
      kind: "resultType",
      valueType: { kind: "primitive", name: "string" },
    });
    expect(cases("rollback")).toEqual([]);
  });

  it("plans handler assertions from a handler name when no handler node is bound", () => {
    expect(cases("effect")[0]?.assertions).toContainEqual({ kind: "handlerInvoked", handler: "observe" });
    expect(cases("job-retry")[0]?.assertions).toContainEqual({ kind: "handlerInvoked", handler: "observe" });
  });

  it("skips rate limits and idempotency policies whose target is missing", () => {
    expect(cases("rate-limit")).toEqual([]);
    expect(cases("idempotency")).toEqual([]);
  });

  it("plans an unwired action and a navigation with no routes", () => {
    const journey = cases("journey")[0];
    expect(journey?.actorId).toBe("actor.anonymous");
    expect(journey?.steps.map((step) => step.kind)).toEqual(["authenticate", "dispatchAction"]);
    expect(cases("route-walk")).toEqual([]);
    expect(cases("exploration")[0]?.steps.at(-1)).toEqual({ kind: "drive", goal: "Accomplish UnwiredAction" });
    expect(cases("authentication")[0]?.assertions).toEqual([{ kind: "noErrors" }]);
    expect(cases("authentication")[0]?.steps).toEqual([{ kind: "authenticate", actorId: "actor.system" }]);
  });
});
