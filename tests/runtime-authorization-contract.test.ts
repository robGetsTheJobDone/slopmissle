import { describe, expect, it } from "vitest";
import {
  AuthorizationDeniedError,
  createAuthorizationEngine,
  createAuthorizationEngineFromManifest,
  evaluateAuthorizationExpression,
  evaluateAuthorizationPredicate,
  type AuthorizationManifest,
} from "@slopmissle/runtime";
import type { Expression } from "@slopmissle/ir";

const literal = (value: string | number | boolean | null): Expression => ({ kind: "literal", value });
const path = (root: string, ...segments: string[]): Expression => ({ kind: "path", root, segments, target: { kind: "builtin", name: root } } as Expression);
const binary = (operator: Extract<Expression, { kind: "binary" }>["operator"], left: Expression, right: Expression): Expression => ({ kind: "binary", operator, left, right });

const relationships: AuthorizationManifest["relationships"] = [
  { id: "relationship.owner", name: "Owner", resourceEntityId: "entity.document", subject: { kind: "principal", identityId: "identity.user" }, fieldId: "field.document.owner", fieldName: "ownerId", cardinality: "one", mutability: "immutable" },
  { id: "relationship.editors", name: "Editors", resourceEntityId: "entity.document", subject: { kind: "principal", identityId: "identity.user" }, fieldId: "field.document.editors", fieldName: "editorIds", cardinality: "many", mutability: "mutable" },
  { id: "relationship.project", name: "Project", resourceEntityId: "entity.document", subject: { kind: "resource", entityId: "entity.project" }, fieldId: "field.document.project", fieldName: "projectId", cardinality: "one", mutability: "immutable" },
  { id: "relationship.project-owner", name: "ProjectOwner", resourceEntityId: "entity.project", subject: { kind: "principal", identityId: "identity.user" }, fieldId: "field.project.owner", fieldName: "ownerId", cardinality: "one", mutability: "immutable" },
];

const permission = (id: string, allows: AuthorizationManifest["permissions"][number]["allows"], extras: Partial<AuthorizationManifest["permissions"][number]> = {}): AuthorizationManifest["permissions"][number] => ({
  id: `permission.${id}`,
  name: id,
  resourceEntityId: "entity.document",
  allows,
  restrictions: [],
  denies: [],
  fields: { read: null, write: null },
  ...extras,
});

const permissions: AuthorizationManifest["permissions"] = [
  permission("Everyone", [{ kind: "everyone" }], { fields: { read: ["title"], write: [] } }),
  permission("Authenticated", [{ kind: "authenticated" }]),
  permission("Administrator", [{ kind: "role", roleId: "role.admin", roleName: "Admin" }]),
  permission("Owner", [{ kind: "relationship", relationshipId: "relationship.owner" }]),
  permission("Editor", [{ kind: "relationship", relationshipId: "relationship.editors" }]),
  permission("ScopedEditor", [{ kind: "scopedRole", roleId: "role.editor", roleName: "Editor", relationshipId: "relationship.project" }]),
  permission("Conditional", [{ kind: "condition", expression: path("resource", "open") }]),
  permission("Delegated", [{ kind: "permission", permissionId: "permission.Authenticated" }]),
  permission("ProjectOwner", [{ kind: "relationship", relationshipId: "relationship.project-owner" }], { resourceEntityId: "entity.project" }),
  permission("RelatedProjectOwner", [{ kind: "relatedPermission", relationshipId: "relationship.project", permissionId: "permission.ProjectOwner" }]),
  permission("Denied", [{ kind: "everyone" }], { denies: [{ kind: "role", roleId: "role.blocked", roleName: "Blocked" }] }),
  permission("Restricted", [{ kind: "everyone" }], { restrictions: [path("resource", "open")] }),
  permission("CycleA", [{ kind: "permission", permissionId: "permission.CycleB" }]),
  permission("CycleB", [{ kind: "permission", permissionId: "permission.CycleA" }]),
];

const manifest = (overrides: Partial<AuthorizationManifest> = {}): AuthorizationManifest => ({
  schemaVersion: 1,
  defaultEffect: "deny",
  relationships,
  permissions,
  operations: [],
  visibilityPredicates: [],
  ...overrides,
});

const input = (overrides: Record<string, unknown> = {}) => ({
  principal: { id: "user-1", roles: [], memberships: [] },
  resource: { ownerId: "user-1", editorIds: ["user-1"], projectId: "project-1", open: true },
  context: { relatedResources: { "relationship.project": { ownerId: "user-1" } } },
  ...overrides,
}) as never;

describe("runtime authorization contracts", () => {
  it("evaluates every expression variant and operator without trusting prototypes", () => {
    const context = input();
    const cases: Array<[Expression, unknown]> = [
      [literal(true), true],
      [path("principal", "id"), "user-1"],
      [path("resource", "ownerId"), "user-1"],
      [path("context", "flag"), undefined],
      [path("context", "flag"), "context-value"],
      [binary("or", literal(false), literal(true)), true],
      [binary("or", literal(false), literal(false)), false],
      [binary("and", literal(true), literal(false)), false],
      [binary("and", literal(true), literal(true)), true],
      [binary("and", literal(1), literal(2)), undefined],
      [binary("==", literal(1), literal(1)), true],
      [binary("==", literal(1), literal(2)), false],
      [binary("!=", literal(1), literal(2)), true],
      [binary("!=", literal(1), literal(1)), false],
      [binary("!=", literal(2), literal(1)), true],
      [binary("<", literal(1), literal(2)), true],
      [binary("<", literal(2), literal(2)), false],
      [binary("<=", literal(2), literal(2)), true],
      [binary("<=", literal(3), literal(2)), false],
      [binary(">", literal(2), literal(1)), true],
      [binary(">", literal(2), literal(2)), false],
      [binary(">=", literal(2), literal(2)), true],
      [binary(">=", literal(1), literal(2)), false],
      [binary("contains", { kind: "list", items: [literal("x")] }, literal("x")), true],
      [binary("contains", literal("text"), literal("ex")), true],
      [binary("contains", literal(1), literal(1)), false],
      [binary("contains", literal(1), literal("1")), false],
      [binary("contains", literal("1"), literal(1)), false],
      [binary("has", { kind: "object", fields: [{ name: "x", value: literal(1) }] }, literal("x")), true],
      [binary("has", { kind: "list", items: [literal("x")] }, literal("x")), true],
      [binary("has", literal(null), literal("x")), false],
      [binary("has", { kind: "object", fields: [{ name: "x", value: literal(1) }] }, literal(1)), false],
      [binary("has", { kind: "object", fields: [{ name: "1", value: literal(1) }] }, literal(1)), false],
      [binary("has", literal("x"), literal("length")), false],
      [binary("has", { kind: "object", fields: [] }, literal("missing")), false],
      [binary("append", { kind: "list", items: [literal(1)] }, { kind: "list", items: [literal(2)] }), [1, 2]],
      [binary("append", { kind: "list", items: [literal(1)] }, literal(2)), [1, 2]],
      [binary("append", { kind: "list", items: [literal(1)] }, literal("two")), [1, "two"]],
      [binary("append", { kind: "list", items: [literal(1)] }, literal(true)), [1, true]],
      [binary("append", { kind: "list", items: [literal(1)] }, literal(null)), [1, null]],
      [binary("append", literal("a"), literal("b")), "ab"],
      [binary("append", literal("a"), literal(1)), undefined],
      [binary("+", literal(2), literal(3)), 5],
      [binary("-", literal(5), literal(3)), 2],
      [binary("*", literal(2), literal(3)), 6],
      [binary("/", literal(6), literal(3)), 2],
      [{ kind: "unary", operator: "not", operand: literal(false) }, true],
      [{ kind: "unary", operator: "-", operand: literal(2) }, -2],
      [{ kind: "conditional", condition: literal(true), whenTrue: literal("yes"), whenFalse: literal("no") }, "yes"],
      [{ kind: "conditional", condition: literal(false), whenTrue: literal("yes"), whenFalse: literal("no") }, "no"],
      [{ kind: "object", fields: [{ name: "x", value: literal(1) }] }, { x: 1 }],
      [{ kind: "list", items: [literal(1), literal(2)] }, [1, 2]],
    ];
    for (const [expression, expected] of cases) {
      const evaluationInput = expression.kind === "path" && expression.root === "context" && expected === "context-value"
        ? input({ context: { flag: "context-value" } })
        : context;
      expect(evaluateAuthorizationExpression(expression, evaluationInput)).toEqual(expected);
    }
    expect(() => evaluateAuthorizationExpression({ kind: "aggregate", function: "count", operand: literal(1) }, context)).toThrow(/Aggregates/);
    expect(() => evaluateAuthorizationExpression({ kind: "call", callee: { kind: "builtinFunction", name: "now" }, arguments: [] }, context)).toThrow(/Calls/);

    const inherited = Object.create({ ownerId: "user-1" }) as Record<string, unknown>;
    expect(evaluateAuthorizationExpression(path("resource", "ownerId"), input({ resource: inherited }))).toBeUndefined();
    expect(evaluateAuthorizationExpression(path("context", "missing"), input({ context: undefined }))).toBeUndefined();
    const callable = Object.assign(() => undefined, { secret: "forged" });
    expect(evaluateAuthorizationExpression(path("resource", "callable", "secret"), input({ resource: { callable } }))).toBeUndefined();
    let coercionCalls = 0;
    const coercible = {
      valueOf() { coercionCalls += 1; return 1; },
      toString() { coercionCalls += 1; return "trusted"; },
    };
    expect(evaluateAuthorizationExpression(binary("<", path("resource", "value"), literal(2)), input({ resource: { value: coercible } }))).toBe(false);
    expect(evaluateAuthorizationExpression(binary("+", path("resource", "value"), literal(2)), input({ resource: { value: coercible } }))).toBeNaN();
    expect(evaluateAuthorizationExpression(binary("-", path("resource", "value"), literal(2)), input({ resource: { value: coercible } }))).toBeNaN();
    expect(evaluateAuthorizationExpression(binary("*", path("resource", "value"), literal(2)), input({ resource: { value: coercible } }))).toBeNaN();
    expect(evaluateAuthorizationExpression(binary("/", path("resource", "value"), literal(2)), input({ resource: { value: coercible } }))).toBeNaN();
    expect(evaluateAuthorizationExpression({ kind: "unary", operator: "-", operand: path("resource", "value") }, input({ resource: { value: coercible } }))).toBeNaN();
    expect(evaluateAuthorizationExpression(binary("append", path("resource", "value"), literal("x")), input({ resource: { value: coercible } }))).toBeUndefined();
    expect(coercionCalls).toBe(0);
    const descriptorThrowingObject = new Proxy({}, {
      getPrototypeOf() { return Object.prototype; },
      getOwnPropertyDescriptor() { throw new Error("descriptor trap"); },
    });
    expect(evaluateAuthorizationExpression(
      binary("has", path("resource", "value"), literal("allowed")),
      input({ resource: { value: descriptorThrowingObject } }),
    )).toBe(false);
    const accessorObject = {
      get allowed() { coercionCalls += 1; return true; },
    };
    expect(evaluateAuthorizationExpression(
      binary("has", path("resource", "value"), literal("allowed")),
      input({ resource: { value: accessorObject } }),
    )).toBe(false);
    expect(coercionCalls).toBe(0);
  });

  it("evaluates every rule, denial reason, field restriction, and recursion boundary", () => {
    const engine = createAuthorizationEngineFromManifest(manifest());
    expect(createAuthorizationEngine({ authorization: manifest() } as never).decide("Everyone", input()).allowed).toBe(true);
    expect(engine.decide("missing", input())).toMatchObject({ allowed: false, reason: "unknown-permission" });
    expect(engine.decide("Everyone", input())).toMatchObject({ allowed: true, reason: "granted", fields: { read: ["title"], write: [] } });
    expect(engine.decide("Authenticated", input()).allowed).toBe(true);
    expect(engine.decide("Authenticated", input({ principal: { id: null, roles: [] } })).allowed).toBe(false);
    expect(engine.decide("Administrator", input({ principal: { id: "u", roles: ["Admin"] } })).allowed).toBe(true);
    expect(engine.decide("Administrator", input({ principal: { id: "u", roles: ["Viewer"] } })).allowed).toBe(false);
    expect(engine.decide("Owner", input()).allowed).toBe(true);
    expect(engine.decide("Editor", input()).allowed).toBe(true);
    expect(engine.decide("Editor", input({ resource: { editorIds: "user-1" } })).allowed).toBe(false);
    expect(engine.decide("Editor", input({ resource: { editorIds: ["other"] } })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: { id: "u", roles: [], memberships: [{ role: "Editor", resourceId: "project-1" }] } })).allowed).toBe(true);
    expect(engine.decide("Conditional", input()).allowed).toBe(true);
    expect(engine.decide("Delegated", input()).allowed).toBe(true);
    expect(engine.decide("RelatedProjectOwner", input()).allowed).toBe(true);
    expect(engine.decide("Denied", input({ principal: { id: "u", roles: ["Blocked"] } }))).toMatchObject({ allowed: false, reason: "explicit-deny" });
    expect(engine.decide("Restricted", input({ resource: { open: false } }))).toMatchObject({ allowed: false, reason: "restricted" });
    expect(engine.decide("Restricted", input())).toMatchObject({ allowed: true, reason: "granted" });
    expect(engine.decide("CycleA", input())).toEqual({
      allowed: false,
      permissionId: "permission.CycleA",
      permissionName: "CycleA",
      reason: "no-grant",
    });
    const invalidRelationships = createAuthorizationEngineFromManifest(manifest({ permissions: [
      permission("MissingRelationship", [{ kind: "relationship", relationshipId: "relationship.missing" }]),
      permission("ResourceRelationship", [{ kind: "relationship", relationshipId: "relationship.project" }]),
      permission("MissingScopedRelationship", [{ kind: "scopedRole", roleId: "role.editor", roleName: "Editor", relationshipId: "relationship.missing" }]),
      permission("PrincipalScopedRelationship", [{ kind: "scopedRole", roleId: "role.editor", roleName: "Editor", relationshipId: "relationship.owner" }]),
    ] }));
    expect(invalidRelationships.decide("MissingRelationship", input()).allowed).toBe(false);
    expect(invalidRelationships.decide("ResourceRelationship", input()).allowed).toBe(false);
    expect(invalidRelationships.decide("ResourceRelationship", input({ resource: { projectId: "user-1" } })).allowed).toBe(false);
    expect(invalidRelationships.decide("MissingScopedRelationship", input()).allowed).toBe(false);
    expect(invalidRelationships.decide("PrincipalScopedRelationship", input({ principal: { id: "u", roles: [], memberships: [{ role: "Editor", resourceId: "user-1" }] } })).allowed).toBe(false);
    const restrictedInput = input({ resource: { open: false } });
    const restrictedDecision = engine.decide("Restricted", restrictedInput);
    try {
      engine.assert("Restricted", restrictedInput);
      throw new Error("Expected authorization denial");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthorizationDeniedError);
      expect(error).toMatchObject({
        name: "AuthorizationDeniedError",
        code: "AUTHORIZATION_DENIED",
        message: "Permission Restricted denied: restricted",
        decision: restrictedDecision,
      });
    }
    expect(() => engine.assert("Everyone", input())).not.toThrow();

    let expressionIndexReads = 0;
    const accessorTags: unknown[] = [];
    Object.defineProperty(accessorTags, "0", {
      configurable: true,
      get() { expressionIndexReads += 1; return "allowed"; },
    });
    const tagsContainAllowed = binary("contains", path("resource", "tags"), literal("allowed"));
    const expressionEngine = createAuthorizationEngineFromManifest(manifest({
      permissions: [
        permission("ConditionTags", [{ kind: "condition", expression: tagsContainAllowed }]),
        permission("RestrictedTags", [{ kind: "everyone" }], { restrictions: [tagsContainAllowed] }),
      ],
      visibilityPredicates: [{
        id: "visibility.tags",
        name: "Tags",
        queryId: "query.tags",
        permissionId: "permission.ConditionTags",
        entityId: "entity.document",
        alias: "document",
        predicate: { kind: "expression", expression: tagsContainAllowed },
      }],
    }));
    const accessorTagInput = input({ resource: { tags: accessorTags } });
    expect(expressionEngine.decide("ConditionTags", accessorTagInput)).toMatchObject({ allowed: false, reason: "no-grant" });
    expect(expressionEngine.decide("RestrictedTags", accessorTagInput)).toMatchObject({ allowed: false, reason: "restricted" });
    expect(expressionEngine.visible("Tags", accessorTagInput)).toBe(false);
    expect(evaluateAuthorizationExpression(binary("has", path("resource", "tags"), literal("allowed")), accessorTagInput)).toBe(false);
    expect(evaluateAuthorizationExpression(binary("append", path("resource", "tags"), literal("allowed")), accessorTagInput)).toBeUndefined();
    expect(evaluateAuthorizationExpression(binary("append", { kind: "list", items: [literal("safe")] }, path("resource", "tags")), accessorTagInput)).toBeUndefined();
    expect(expressionIndexReads).toBe(0);
  });

  it("snapshots principals once and requires actual booleans at authorization sinks", () => {
    const engine = createAuthorizationEngineFromManifest(manifest({ visibilityPredicates: [{
      id: "visibility.expression",
      name: "Expression",
      queryId: "query.q",
      permissionId: "permission.Conditional",
      entityId: "entity.document",
      alias: "document",
      predicate: { kind: "expression", expression: path("resource", "open") },
    }] }));
    const volatilePrincipal = (
      property: "id" | "roles" | "memberships",
      initial: unknown,
      escalated: unknown,
    ) => {
      let reads = 0;
      const target = { id: "user-1", roles: [], memberships: [] } as Record<string, unknown>;
      target[property] = initial;
      return {
        principal: new Proxy(target, {
          getOwnPropertyDescriptor(candidate, key) {
            if (key === property) {
              reads += 1;
              return {
                configurable: true,
                enumerable: true,
                writable: true,
                value: reads === 1 ? initial : escalated,
              };
            }
            return Reflect.getOwnPropertyDescriptor(candidate, key);
          },
        }),
        reads: () => reads,
      };
    };

    const roles = volatilePrincipal("roles", [], ["Admin"]);
    expect(engine.decide("Administrator", input({ principal: roles.principal })).allowed).toBe(false);
    expect(roles.reads()).toBe(1);
    const memberships = volatilePrincipal("memberships", [], [{ role: "Editor", resourceId: "project-1" }]);
    expect(engine.decide("ScopedEditor", input({ principal: memberships.principal })).allowed).toBe(false);
    expect(memberships.reads()).toBe(1);
    let membershipGetterReads = 0;
    const membershipGetterPrincipal = { id: "user-1", roles: [] } as Record<string, unknown>;
    Object.defineProperty(membershipGetterPrincipal, "memberships", {
      get() { membershipGetterReads += 1; return [{ role: "Editor", resourceId: "project-1" }]; },
    });
    expect(engine.decide("ScopedEditor", input({ principal: membershipGetterPrincipal })).allowed).toBe(false);
    expect(membershipGetterReads).toBe(0);
    const id = volatilePrincipal("id", null, "user-1");
    expect(engine.decide("Authenticated", input({ principal: id.principal })).allowed).toBe(false);
    expect(id.reads()).toBe(1);
    const ownerId = volatilePrincipal("id", null, "user-1");
    expect(engine.decide("Owner", input({ principal: ownerId.principal })).allowed).toBe(false);
    expect(ownerId.reads()).toBe(1);
    expect(() => engine.assert("Everyone", input({ principal: null }))).toThrow(AuthorizationDeniedError);

    for (const nonBoolean of ["false", {}, [], 1]) {
      const nonBooleanInput = input({ resource: { open: nonBoolean } });
      expect(engine.decide("Conditional", nonBooleanInput)).toMatchObject({ allowed: false, reason: "no-grant" });
      expect(engine.decide("Restricted", nonBooleanInput)).toMatchObject({ allowed: false, reason: "restricted" });
      expect(engine.visible("Expression", nonBooleanInput)).toBe(false);
      expect(evaluateAuthorizationExpression(binary("or", literal(false), literal(nonBoolean as never)), input())).toBeUndefined();
      expect(evaluateAuthorizationExpression(binary("or", literal(nonBoolean as never), literal(false)), input())).toBeUndefined();
      expect(evaluateAuthorizationExpression(binary("and", literal(true), literal(nonBoolean as never)), input())).toBeUndefined();
      expect(evaluateAuthorizationExpression(binary("and", literal(nonBoolean as never), literal(true)), input())).toBeUndefined();
      expect(evaluateAuthorizationExpression({ kind: "unary", operator: "not", operand: literal(nonBoolean as never) }, input())).toBeUndefined();
      expect(evaluateAuthorizationExpression({
        kind: "conditional",
        condition: literal(nonBoolean as never),
        whenTrue: literal(false),
        whenFalse: literal(true),
      }, input())).toBeUndefined();
    }
    expect(() => engine.assert("Administrator", input({ principal: { id: "user-1", roles: ["Admin"] } }))).not.toThrow();
    expect(evaluateAuthorizationPredicate({
      kind: "related",
      relationshipId: "relationship.project",
      predicate: {
        kind: "expression",
        expression: binary("==", path("resource", "ownerId"), path("principal", "id")),
      },
    }, input({ context: { relatedResources: { "relationship.project": { ownerId: "other" } } } }))).toBe(false);
  });

  it("evaluates every visibility predicate recursively", () => {
    const predicates: AuthorizationManifest["visibilityPredicates"] = [
      { id: "visibility.constant", name: "Constant", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "document", predicate: { kind: "constant", value: true } },
      { id: "visibility.expression", name: "Expression", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "document", predicate: { kind: "expression", expression: path("resource", "open") } },
      { id: "visibility.all", name: "All", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "document", predicate: { kind: "all", predicates: [{ kind: "constant", value: true }, { kind: "not", predicate: { kind: "constant", value: false } }] } },
      { id: "visibility.any", name: "Any", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "document", predicate: { kind: "any", predicates: [{ kind: "constant", value: false }, { kind: "constant", value: true }] } },
      { id: "visibility.scoped", name: "Scoped", queryId: "query.q", permissionId: "permission.ScopedEditor", entityId: "entity.document", alias: "document", predicate: { kind: "scopedRole", roleName: "Editor", relationshipId: "relationship.project", fieldName: "projectId" } },
      { id: "visibility.related", name: "Related", queryId: "query.q", permissionId: "permission.ProjectOwner", entityId: "entity.document", alias: "document", predicate: { kind: "related", relationshipId: "relationship.project", predicate: { kind: "expression", expression: binary("==", path("resource", "ownerId"), path("principal", "id")) } } },
    ];
    const memberships = input({ principal: { id: "user-1", roles: [], memberships: [{ role: "Editor", resourceId: "project-1" }] } });
    for (const predicate of predicates) expect(evaluateAuthorizationPredicate(predicate.predicate, memberships)).toBe(true);
    expect(evaluateAuthorizationPredicate({ kind: "all", predicates: [{ kind: "constant", value: true }, { kind: "constant", value: false }] }, memberships)).toBe(false);
    expect(evaluateAuthorizationPredicate({ kind: "scopedRole", roleName: "Editor", relationshipId: "relationship.project", fieldName: "projectId" }, input({ principal: { id: null, roles: [] } }))).toBe(false);
    expect(evaluateAuthorizationPredicate({ kind: "scopedRole", roleName: "Editor", relationshipId: "relationship.project", fieldName: "projectId" }, input({ principal: { id: "u", roles: [], memberships: [{ role: "Viewer", resourceId: "project-1" }] } }))).toBe(false);
    expect(evaluateAuthorizationPredicate({ kind: "scopedRole", roleName: "Editor", relationshipId: "relationship.project", fieldName: "missing" }, memberships)).toBe(false);
    const engine = createAuthorizationEngineFromManifest(manifest({ visibilityPredicates: predicates }));
    for (const predicate of predicates) expect(engine.visible(predicate.name, memberships)).toBe(true);
    expect(engine.visible("visibility.constant", memberships)).toBe(true);
    expect(engine.visible("missing", memberships)).toBe(false);
    expect(evaluateAuthorizationPredicate({ kind: "related", relationshipId: "missing", predicate: { kind: "constant", value: true } }, memberships)).toBe(false);
    for (const relatedResources of [null, true, { "relationship.project": null }]) {
      expect(evaluateAuthorizationPredicate(
        { kind: "related", relationshipId: "relationship.project", predicate: { kind: "constant", value: true } },
        input({ context: { relatedResources } }),
      )).toBe(false);
    }
    const callableRelatedResources = Object.assign(() => undefined, {
      "relationship.project": { ownerId: "user-1" },
    });
    expect(evaluateAuthorizationPredicate(
      { kind: "related", relationshipId: "relationship.project", predicate: { kind: "constant", value: true } },
      input({ context: { relatedResources: callableRelatedResources } }),
    )).toBe(false);
    const callableRelated = Object.assign(() => undefined, { ownerId: "user-1" });
    expect(evaluateAuthorizationPredicate(
      { kind: "related", relationshipId: "relationship.project", predicate: { kind: "constant", value: true } },
      input({ context: { relatedResources: { "relationship.project": callableRelated } } }),
    )).toBe(false);
  });

  it("rejects ambiguous manifests and denies malformed or prototype-forged principals/resources", () => {
    expect(() => createAuthorizationEngineFromManifest(manifest({ permissions: [permissions[0]!, { ...permissions[1]!, name: permissions[0]!.id }] }))).toThrow(/Duplicate authorization permission reference/);
    const duplicateVisibility = [
      { id: "visibility.one", name: "One", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "x", predicate: { kind: "constant", value: true } as const },
      { id: "visibility.two", name: "visibility.one", queryId: "query.q", permissionId: "permission.Everyone", entityId: "entity.document", alias: "x", predicate: { kind: "constant", value: true } as const },
    ];
    expect(() => createAuthorizationEngineFromManifest(manifest({ visibilityPredicates: duplicateVisibility }))).toThrow(/Duplicate authorization visibility predicate reference/);
    expect(() => createAuthorizationEngineFromManifest(manifest({ relationships: [relationships[0]!, { ...relationships[1]!, name: relationships[0]!.id }] }))).toThrow(/Duplicate authorization relationship reference/);
    expect(() => createAuthorizationEngineFromManifest({ schemaVersion: 2 })).toThrow();

    const engine = createAuthorizationEngineFromManifest(manifest());
    expect(engine.decide("Everyone", input({ principal: { id: null, roles: [] } })).allowed).toBe(true);
    expect(engine.decide("ScopedEditor", input({ principal: { id: null, roles: [] } })).allowed).toBe(false);
    expect(engine.decide("Denied", input({ principal: { id: null, roles: ["Blocked"] } }))).toMatchObject({
      allowed: false,
      reason: "explicit-deny",
    });
    expect(engine.decide("Authenticated", input({ principal: null })).allowed).toBe(false);
    expect(engine.decide("Everyone", input({ principal: null })).allowed).toBe(false);
    expect(engine.decide("Everyone", input({ principal: { id: "", roles: [] } })).allowed).toBe(false);
    expect(engine.decide("Everyone", input({ principal: { id: 1, roles: [] } })).allowed).toBe(false);
    expect(engine.decide("Authenticated", input({ principal: { roles: [] } }))).toMatchObject({ allowed: false, reason: "no-grant" });
    expect(engine.decide("Everyone", input({ principal: { roles: [] } })).allowed).toBe(false);
    expect(engine.decide("Everyone", input({ principal: { id: "user-1" } })).allowed).toBe(false);
    expect(engine.decide("Administrator", input({ principal: { id: "u", roles: null } }))).toMatchObject({ allowed: false, reason: "no-grant" });
    expect(engine.decide("Everyone", input({ principal: { id: "u", roles: null } })).allowed).toBe(false);
    expect(engine.decide("Denied", input({ principal: { id: "u", roles: ["Blocked", 1] } }))).toMatchObject({ allowed: false, reason: "no-grant" });
    const inheritedPrincipal = Object.create({ id: "user-1", roles: ["Admin"], memberships: [{ role: "Editor", resourceId: "project-1" }] });
    expect(engine.decide("Authenticated", input({ principal: inheritedPrincipal })).allowed).toBe(false);
    expect(engine.decide("Everyone", input({ principal: inheritedPrincipal })).allowed).toBe(false);
    expect(engine.decide("Administrator", input({ principal: inheritedPrincipal })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: inheritedPrincipal })).allowed).toBe(false);
    expect(engine.decide("Owner", input({ principal: { id: null, roles: [] }, resource: { ownerId: null } })).allowed).toBe(false);
    expect(engine.decide("Owner", input({ principal: { id: null, roles: [] }, resource: { ownerId: undefined } })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: { id: "u", roles: [], memberships: [{ role: "Viewer", resourceId: "project-1" }] } })).allowed).toBe(false);
    for (const memberships of [null, {}, [null], [{ role: 1, resourceId: "project-1" }], [{ role: "Editor", resourceId: 1 }], [{ role: "Editor" }], [Object.create({ role: "Editor", resourceId: "project-1" })]]) {
      expect(engine.decide("ScopedEditor", input({ principal: { id: "u", roles: [], memberships } })).allowed).toBe(false);
      expect(engine.decide("Everyone", input({ principal: { id: "u", roles: [], memberships } })).allowed).toBe(false);
    }
    const callableMembership = Object.assign(() => undefined, {
      role: "Editor",
      resourceId: "project-1",
    });
    expect(engine.decide("ScopedEditor", input({ principal: {
      id: "u",
      roles: [],
      memberships: [callableMembership],
    } }))).toMatchObject({ allowed: false, reason: "no-grant" });
    expect(engine.decide("ScopedEditor", input({
      principal: { id: "u", roles: [], memberships: [{ role: "Editor", resourceId: 1 }] },
      resource: { projectId: 1 },
    }))).toMatchObject({ allowed: false, reason: "no-grant" });
    const inherited = Object.create({ ownerId: "user-1", projectId: "project-1" }) as Record<string, unknown>;
    expect(engine.decide("Owner", input({ resource: inherited })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ resource: inherited, principal: { id: "u", roles: [], memberships: [{ role: "Editor", resourceId: "project-1" }] } })).allowed).toBe(false);
    const relatedResources = Object.create({ "relationship.project": { ownerId: "user-1" } });
    expect(engine.decide("RelatedProjectOwner", input({ context: { relatedResources } })).allowed).toBe(false);
    const inheritedContext = Object.create({ relatedResources: { "relationship.project": { ownerId: "user-1" } } });
    expect(engine.decide("RelatedProjectOwner", input({ context: inheritedContext })).allowed).toBe(false);
    expect(evaluateAuthorizationExpression(path("principal", "id"), input({ principal: null }))).toBeUndefined();
    expect(evaluateAuthorizationPredicate(
      { kind: "constant", value: true },
      input({ principal: null }),
    )).toBe(false);
    expect(engine.visible("missing", input({ principal: null }))).toBe(false);
    const visibilityEngine = createAuthorizationEngineFromManifest(manifest({ visibilityPredicates: [{
      id: "visibility.constant",
      name: "Constant",
      queryId: "query.q",
      permissionId: "permission.Everyone",
      entityId: "entity.document",
      alias: "document",
      predicate: { kind: "constant", value: true },
    }] }));
    expect(visibilityEngine.visible("Constant", input({ principal: null }))).toBe(false);
    const nullPrototypePrincipal = Object.assign(Object.create(null), { id: null, roles: [] });
    expect(engine.decide("Everyone", input({ principal: nullPrototypePrincipal })).allowed).toBe(true);
    const nonPlainPrincipal = Object.assign(new Date(), { id: "user-1", roles: [] });
    expect(engine.decide("Everyone", input({ principal: nonPlainPrincipal })).allowed).toBe(false);
    const callablePrincipal = Object.assign(() => undefined, { id: "user-1", roles: [] });
    expect(engine.decide("Everyone", input({ principal: callablePrincipal })).allowed).toBe(false);
    const objectPrototypeCallable = Object.setPrototypeOf(
      Object.assign(() => undefined, { id: "user-1", roles: [] }),
      Object.prototype,
    );
    expect(engine.decide("Everyone", input({ principal: objectPrototypeCallable })).allowed).toBe(false);
    const nonPlainResource = Object.assign(new Date(), { ownerId: "user-1" });
    expect(engine.decide("Owner", input({ resource: nonPlainResource })).allowed).toBe(false);
    const callableRelatedResources = Object.assign(() => undefined, {
      "relationship.project": { ownerId: "user-1" },
    });
    expect(engine.decide("RelatedProjectOwner", input({ context: { relatedResources: callableRelatedResources } })).allowed).toBe(false);
    const callableRelated = Object.assign(() => undefined, { ownerId: "user-1" });
    expect(engine.decide("RelatedProjectOwner", input({ context: { relatedResources: { "relationship.project": callableRelated } } })).allowed).toBe(false);
    const relatedEveryone = createAuthorizationEngineFromManifest(manifest({ permissions: [
      permission("RelatedEveryone", [{
        kind: "relatedPermission",
        relationshipId: "relationship.project",
        permissionId: "permission.Everyone",
      }]),
      permission("Everyone", [{ kind: "everyone" }]),
    ] }));
    expect(relatedEveryone.decide("RelatedEveryone", input({ context: {
      relatedResources: { "relationship.project": callableRelated },
    } })).allowed).toBe(false);
    expect(relatedEveryone.decide("RelatedEveryone", input({ context: { relatedResources: {} } })).allowed).toBe(false);

    const arrayRelatedResources = Object.assign([], {
      "relationship.project": { ownerId: "user-1" },
    });
    expect(engine.decide("RelatedProjectOwner", input({ context: { relatedResources: arrayRelatedResources } })).allowed).toBe(false);
    expect(evaluateAuthorizationPredicate(
      { kind: "related", relationshipId: "relationship.project", predicate: { kind: "constant", value: true } },
      input({ context: { relatedResources: arrayRelatedResources } }),
    )).toBe(false);

    let getterCalls = 0;
    const getterPrincipal = {
      get id() { getterCalls += 1; return "user-1"; },
      roles: [],
    };
    expect(engine.decide("Everyone", input({ principal: getterPrincipal })).allowed).toBe(false);
    const getterResource = {
      get ownerId() { getterCalls += 1; return "user-1"; },
    };
    expect(engine.decide("Owner", input({ resource: getterResource })).allowed).toBe(false);
    expect(evaluateAuthorizationExpression(path("resource", "ownerId"), input({ resource: getterResource }))).toBeUndefined();
    const getterContext = {
      get relatedResources() { getterCalls += 1; return { "relationship.project": { ownerId: "user-1" } }; },
    };
    expect(engine.decide("RelatedProjectOwner", input({ context: getterContext })).allowed).toBe(false);
    const getterRelatedResources = {
      get ["relationship.project"]() { getterCalls += 1; return { ownerId: "user-1" }; },
    };
    expect(engine.decide("RelatedProjectOwner", input({ context: { relatedResources: getterRelatedResources } })).allowed).toBe(false);
    expect(getterCalls).toBe(0);

    let indexGetterCalls = 0;
    const accessorRoles: unknown[] = [];
    Object.defineProperty(accessorRoles, "0", {
      configurable: true,
      get() { indexGetterCalls += 1; return "Admin"; },
    });
    expect(engine.decide("Administrator", input({ principal: { id: "user-1", roles: accessorRoles } })).allowed).toBe(false);
    const accessorMemberships: unknown[] = [];
    Object.defineProperty(accessorMemberships, "0", {
      configurable: true,
      get() { indexGetterCalls += 1; return { role: "Editor", resourceId: "project-1" }; },
    });
    expect(engine.decide("ScopedEditor", input({ principal: { id: "user-1", roles: [], memberships: accessorMemberships } })).allowed).toBe(false);
    const accessorEditors: unknown[] = [];
    Object.defineProperty(accessorEditors, "0", {
      configurable: true,
      get() { indexGetterCalls += 1; return "user-1"; },
    });
    expect(engine.decide("Editor", input({ resource: { editorIds: accessorEditors } })).allowed).toBe(false);
    expect(indexGetterCalls).toBe(0);
    expect(engine.decide("Administrator", input({ principal: { id: "user-1", roles: new Array(1) } })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: { id: "user-1", roles: [], memberships: new Array(1) } })).allowed).toBe(false);
    expect(engine.decide("Editor", input({ resource: { editorIds: new Array(1) } })).allowed).toBe(false);
    class DerivedAuthorizationArray<T> extends Array<T> {}
    expect(engine.decide("Administrator", input({ principal: {
      id: "user-1",
      roles: new DerivedAuthorizationArray("Admin"),
    } })).allowed).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: {
      id: "user-1",
      roles: [],
      memberships: new DerivedAuthorizationArray({ role: "Editor", resourceId: "project-1" }),
    } })).allowed).toBe(false);
    expect(engine.decide("Editor", input({ resource: {
      editorIds: new DerivedAuthorizationArray("user-1"),
    } })).allowed).toBe(false);

    const arrayDescriptorProxy = new Proxy(["Admin"], {
      getOwnPropertyDescriptor() { throw new Error("array descriptor trap"); },
    });
    expect(() => engine.decide("Administrator", input({ principal: { id: "user-1", roles: arrayDescriptorProxy } }))).not.toThrow();
    expect(engine.decide("Administrator", input({ principal: { id: "user-1", roles: arrayDescriptorProxy } })).allowed).toBe(false);

    const volatileMembershipPrincipal = () => {
      let membershipReads = 0;
      return new Proxy({ id: "user-1", roles: [], memberships: [] }, {
        getOwnPropertyDescriptor(target, property) {
          if (property === "memberships") {
            membershipReads += 1;
            return Reflect.getOwnPropertyDescriptor(
              { memberships: membershipReads === 1 ? [] : new Array(1) },
              "memberships",
            );
          }
          return Reflect.getOwnPropertyDescriptor(target, property);
        },
      });
    };
    expect(evaluateAuthorizationPredicate(
      { kind: "scopedRole", roleName: "Editor", relationshipId: "relationship.project", fieldName: "projectId" },
      input({ principal: volatileMembershipPrincipal() }),
    )).toBe(false);
    expect(engine.decide("ScopedEditor", input({ principal: volatileMembershipPrincipal() })).allowed).toBe(false);
    const volatileRolesPrincipal = () => {
      let roleReads = 0;
      return new Proxy({ id: "user-1", roles: [] }, {
        getOwnPropertyDescriptor(target, property) {
          if (property === "roles") {
            roleReads += 1;
            return Reflect.getOwnPropertyDescriptor(
              { roles: roleReads === 1 ? [] : new Array(1) },
              "roles",
            );
          }
          return Reflect.getOwnPropertyDescriptor(target, property);
        },
      });
    };
    expect(() => engine.decide("Administrator", input({ principal: volatileRolesPrincipal() }))).not.toThrow();
    expect(engine.decide("Administrator", input({ principal: volatileRolesPrincipal() })).allowed).toBe(false);

    const throwingProxy = new Proxy({}, {
      getPrototypeOf() { throw new Error("prototype trap"); },
      getOwnPropertyDescriptor() { throw new Error("descriptor trap"); },
    });
    expect(() => engine.decide("Everyone", input({ principal: throwingProxy }))).not.toThrow();
    expect(engine.decide("Everyone", input({ principal: throwingProxy })).allowed).toBe(false);
    expect(() => engine.decide("Owner", input({ resource: throwingProxy }))).not.toThrow();
    expect(engine.decide("Owner", input({ resource: throwingProxy })).allowed).toBe(false);
    const prototypeThrowingDataProxy = new Proxy({ id: "user-1", roles: [] }, {
      getPrototypeOf() { throw new Error("prototype trap"); },
      getOwnPropertyDescriptor(target, property) { return Reflect.getOwnPropertyDescriptor(target, property); },
    });
    expect(engine.decide("Everyone", input({ principal: prototypeThrowingDataProxy })).allowed).toBe(false);
    const descriptorThrowingProxy = new Proxy({ id: "user-1", roles: [] }, {
      getPrototypeOf() { return Object.prototype; },
      getOwnPropertyDescriptor() { throw new Error("descriptor trap"); },
    });
    expect(engine.decide("Everyone", input({ principal: descriptorThrowingProxy })).allowed).toBe(false);
    expect(engine.decide("Owner", input({ resource: descriptorThrowingProxy })).allowed).toBe(false);
  });
});
