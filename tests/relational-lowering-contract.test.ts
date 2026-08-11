import { describe, expect, it } from "vitest";
import type { ApplicationIr, Node, TypeExpression } from "@slopmissle/ir";
import { lowerToRelational } from "@slopmissle/relational";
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
  const root = { ...parsedNodeFixtures.application, id: "application.relational", name: "Relational" };
  return { schemaVersion: 1, root: root.id, nodes: [root, ...nodes], edges, authorization, authentication: null };
}

const primitive = (name: "string" | "integer" | "decimal" | "boolean" | "date" | "timestamp"): TypeExpression => ({ kind: "primitive", name });

describe("full relational lowering contract", () => {
  it("lowers every storage type, nullability source, reference, name, and persistence selection exactly", () => {
    const source = { ...parsedNodeFixtures.entity, id: "entity.SourceRecord", name: "SourceRecord" };
    const target = { ...parsedNodeFixtures.entity, id: "entity.TargetRecord", name: "TargetRecord" };
    const secondaryEntity = { ...parsedNodeFixtures.entity, id: "entity.SecondaryRecord", name: "SecondaryRecord" };
    const alias = { ...parsedNodeFixtures.type, id: "type.OptionalAlias", name: "OptionalAlias", value: { kind: "optional" as const, value: primitive("string") } };
    const fieldTypes: Array<[string, TypeExpression, boolean]> = [
      ["TextValue", primitive("string"), true],
      ["IntegerValue", primitive("integer"), true],
      ["DecimalValue", primitive("decimal"), true],
      ["BooleanValue", primitive("boolean"), true],
      ["DateValue", primitive("date"), true],
      ["TimestampValue", primitive("timestamp"), true],
      ["LiteralValue", { kind: "literal", value: "fixed" }, true],
      ["ListValue", { kind: "list", item: primitive("string") }, true],
      ["ObjectValue", { kind: "object", fields: [{ name: "value", valueType: primitive("string") }] }, true],
      ["UnionValue", { kind: "union", members: [primitive("string"), primitive("integer")] }, true],
      ["TargetRef", { kind: "reference", entityId: target.id }, true],
      ["OptionalTargetRef", { kind: "optional", value: { kind: "reference", entityId: target.id } }, true],
      ["NamedOptional", { kind: "named", typeId: alias.id }, true],
      ["NotRequired", primitive("string"), false],
    ];
    const fields = fieldTypes.map(([name, valueType, required], index) => ({
      ...parsedNodeFixtures.field,
      id: `field.source.${index}`,
      name,
      valueType,
      required,
    }));
    const primary = { ...parsedNodeFixtures.persistence, id: "persistence.PrimaryStore", name: "PrimaryStore" };
    const secondary = { ...parsedNodeFixtures.persistence, id: "persistence.SecondaryStore", name: "SecondaryStore" };
    const ir = application(
      [source, target, secondaryEntity, alias, ...fields, primary, secondary],
      [
        { kind: "stores", from: primary.id, to: source.id },
        { kind: "stores", from: primary.id, to: target.id },
        { kind: "stores", from: secondary.id, to: secondaryEntity.id },
        ...fields.map((field) => ({ kind: "contains" as const, from: source.id, to: field.id })),
      ],
    );

    expect(lowerToRelational(ir)).toMatchSnapshot();
    expect(lowerToRelational(ir, { persistenceId: secondary.id })).toMatchSnapshot();
    expect(lowerToRelational(ir, { persistenceId: "persistence.missing" })).toEqual({ schemaVersion: 1, databases: [] });
  });

  it("lowers owning relation directions, uniqueness, generated and declared many-to-many tables, and checks exactly", () => {
    const author = { ...parsedNodeFixtures.entity, id: "entity.Author", name: "Author" };
    const book = { ...parsedNodeFixtures.entity, id: "entity.Book", name: "Book" };
    const membership = { ...parsedNodeFixtures.entity, id: "entity.Authorship", name: "Authorship" };
    const payload = { ...parsedNodeFixtures.field, id: "field.authorship.RoleName", name: "RoleName", valueType: primitive("string"), required: true };
    const oneToOne = { ...parsedNodeFixtures.relation, id: "relation.AuthorProfile", name: "AuthorProfile", relationType: "oneToOne" as const, property: "ProfileBook", inverse: "ProfileAuthor", required: true };
    const oneToMany = { ...parsedNodeFixtures.relation, id: "relation.AuthorBooks", name: "AuthorBooks", relationType: "oneToMany" as const, property: "Books", inverse: "Author", required: false };
    const generatedMany = { ...parsedNodeFixtures.relation, id: "relation.AuthorFavorites", name: "AuthorFavorites", relationType: "manyToMany" as const, property: "Favorites", inverse: "Fans", required: false, joinEntityId: undefined };
    const declaredMany = { ...parsedNodeFixtures.relation, id: "relation.AuthorWorks", name: "AuthorWorks", relationType: "manyToMany" as const, property: "Works", inverse: "Writers", required: false, joinEntityId: membership.id };
    const numericInvariant = { ...parsedNodeFixtures.invariant, id: "invariant.author-positive", name: "PositiveScore", entityId: author.id, condition: { kind: "binary" as const, operator: ">=" as const, left: { kind: "path" as const, root: "ScoreValue", segments: [], target: { kind: "local" as const, name: "ScoreValue", ownerId: "invariant.author-positive" } }, right: { kind: "literal" as const, value: 1 } } };
    const genericInvariant = { ...parsedNodeFixtures.invariant, id: "invariant.AuthorGeneric", name: "Generic", entityId: author.id, condition: { kind: "literal" as const, value: true } };
    const missingFieldInvariant = { ...numericInvariant, id: "invariant.author-missing", name: "MissingField", condition: { ...numericInvariant.condition, left: { ...numericInvariant.condition.left, root: "Missing", target: { ...numericInvariant.condition.left.target, name: "Missing" } } } };
    const unsupportedOperatorInvariant = { ...numericInvariant, id: "invariant.author-equality", name: "Equality", condition: { ...numericInvariant.condition, operator: "==" as const } };
    const nonLiteralInvariant = { ...numericInvariant, id: "invariant.author-non-literal", name: "NonLiteral", condition: { ...numericInvariant.condition, right: { ...numericInvariant.condition.left } } };
    const stringInvariant = { ...numericInvariant, id: "invariant.author-string", name: "String", condition: { ...numericInvariant.condition, right: { kind: "literal" as const, value: "one" } } };
    const literalLeftInvariant = { ...numericInvariant, id: "invariant.author-literal-left", name: "LiteralLeft", condition: { ...numericInvariant.condition, left: { kind: "literal" as const, value: 2 } } };
    const deprecation = { ...parsedNodeFixtures.deprecation, id: "deprecation.author", name: "AuthorDeprecation", entityId: author.id, field: "ScoreValue", replacement: { entityId: author.id, field: "ScoreValue" } };
    const score = { ...parsedNodeFixtures.field, id: "field.author.ScoreValue", name: "ScoreValue", valueType: primitive("integer"), required: true };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.Relations", name: "RelationStore" };
    const relations = [oneToOne, oneToMany, generatedMany, declaredMany];
    const edges: ApplicationIr["edges"] = [
      { kind: "stores", from: persistence.id, to: author.id },
      { kind: "stores", from: persistence.id, to: book.id },
      { kind: "stores", from: persistence.id, to: membership.id },
      { kind: "contains", from: author.id, to: score.id },
      { kind: "contains", from: membership.id, to: payload.id },
      { kind: "constrains", from: numericInvariant.id, to: author.id },
      { kind: "constrains", from: genericInvariant.id, to: author.id },
      ...relations.flatMap((relation) => [
        { kind: "relatesFrom" as const, from: relation.id, to: author.id },
        { kind: "relatesTo" as const, from: relation.id, to: book.id },
      ]),
    ];

    expect(lowerToRelational(application([
      author, book, membership, payload, score, ...relations, numericInvariant, genericInvariant, missingFieldInvariant, unsupportedOperatorInvariant, nonLiteralInvariant, stringInvariant, literalLeftInvariant, deprecation, persistence,
    ], edges))).toMatchSnapshot();
  });

  it("rejects unknown and cyclic named storage types and invalid reference targets with stable failures", () => {
    const entity = { ...parsedNodeFixtures.entity, id: "entity.Invalid", name: "Invalid" };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.Invalid", name: "Invalid" };
    const lowerField = (valueType: TypeExpression) => lowerToRelational(application([
      entity,
      { ...parsedNodeFixtures.field, id: "field.invalid", name: "Invalid", valueType, required: true },
      persistence,
    ], [
      { kind: "stores", from: persistence.id, to: entity.id },
      { kind: "contains", from: entity.id, to: "field.invalid" },
    ]));

    expect(() => lowerField({ kind: "named", typeId: "type.missing" })).toThrow("Unknown type type.missing");
    const cycle = { ...parsedNodeFixtures.type, id: "type.cycle", name: "Cycle", value: { kind: "named" as const, typeId: "type.cycle" } };
    const cyclic = application([entity, cycle, { ...parsedNodeFixtures.field, id: "field.invalid", name: "Invalid", valueType: cycle.value, required: true }, persistence], [
      { kind: "stores", from: persistence.id, to: entity.id }, { kind: "contains", from: entity.id, to: "field.invalid" },
    ]);
    expect(() => lowerToRelational(cyclic)).toThrow("Cyclic type type.cycle");
    expect(() => lowerField({ kind: "reference", entityId: "entity.missing" })).toThrow("Reference field field.invalid has no target entity");
    const notAType = { ...parsedNodeFixtures.entity, id: "type.not-a-type", name: "NotAType" };
    expect(() => lowerToRelational(application([entity, notAType, {
      ...parsedNodeFixtures.field, id: "field.invalid", name: "Invalid", valueType: { kind: "named", typeId: notAType.id }, required: true,
    }, persistence], [
      { kind: "stores", from: persistence.id, to: entity.id }, { kind: "contains", from: entity.id, to: "field.invalid" },
    ]))).toThrow("Unknown type type.not-a-type");
    const nonEntityTarget = { ...parsedNodeFixtures.type, id: "type.reference-target", name: "ReferenceTarget", value: primitive("string") };
    expect(() => lowerToRelational(application([entity, nonEntityTarget, {
      ...parsedNodeFixtures.field, id: "field.invalid", name: "Invalid", valueType: { kind: "reference", entityId: nonEntityTarget.id }, required: true,
    }, persistence], [
      { kind: "stores", from: persistence.id, to: entity.id }, { kind: "contains", from: entity.id, to: "field.invalid" },
    ]))).toThrow("Reference field field.invalid has no target entity");
  });

  it("ignores misleading graph edges and non-entity/non-field nodes while preserving relation ownership", () => {
    const a = { ...parsedNodeFixtures.entity, id: "entity.a", name: "Alpha" };
    const b = { ...parsedNodeFixtures.entity, id: "entity.b", name: "Beta" };
    const c = { ...parsedNodeFixtures.entity, id: "entity.c", name: "Gamma" };
    const d = { ...parsedNodeFixtures.entity, id: "entity.d", name: "Delta" };
    const field = { ...parsedNodeFixtures.field, id: "field.a.name", name: "Name", valueType: primitive("string"), required: true };
    const noise = { ...parsedNodeFixtures.type, id: "type.noise", name: "Noise", value: primitive("string") };
    const direct = { ...parsedNodeFixtures.relation, id: "relation.a-b", name: "AlphaBeta", relationType: "oneToOne" as const, property: "Beta", inverse: "Alphas", required: true, joinEntityId: c.id };
    const otherDirect = { ...parsedNodeFixtures.relation, id: "relation.c-d-direct", name: "GammaDeltaDirect", relationType: "manyToOne" as const, property: "Delta", inverse: "GammasDirect", required: true };
    const many = { ...parsedNodeFixtures.relation, id: "relation.c-d", name: "GammaDelta", relationType: "manyToMany" as const, property: "Deltas", inverse: "Gammas", required: false, joinEntityId: undefined };
    const partial = { ...parsedNodeFixtures.relation, id: "relation.partial", name: "Partial", relationType: "oneToOne" as const, property: "Partial", inverse: "PartialInverse", required: false };
    const orphan = { ...parsedNodeFixtures.relation, id: "relation.orphan", name: "Orphan", relationType: "oneToOne" as const, property: "Orphan", inverse: "OrphanInverse", required: false };
    const persistence = { ...parsedNodeFixtures.persistence, id: "persistence.graph", name: "Graph" };
    const edges: ApplicationIr["edges"] = [
      { kind: "stores", from: persistence.id, to: a.id }, { kind: "stores", from: persistence.id, to: b.id },
      { kind: "stores", from: persistence.id, to: c.id }, { kind: "stores", from: persistence.id, to: d.id },
      { kind: "stores", from: persistence.id, to: field.id },
      { kind: "stores", from: persistence.id, to: "entity.missing" },
      { kind: "contains", from: persistence.id, to: a.id },
      { kind: "contains", from: a.id, to: field.id }, { kind: "contains", from: a.id, to: noise.id }, { kind: "contains", from: a.id, to: "field.missing" }, { kind: "stores", from: a.id, to: field.id },
      { kind: "relatesFrom", from: direct.id, to: a.id }, { kind: "relatesTo", from: direct.id, to: b.id },
      { kind: "relatesFrom", from: otherDirect.id, to: c.id }, { kind: "relatesTo", from: otherDirect.id, to: d.id },
      { kind: "contains", from: many.id, to: b.id }, { kind: "relatesFrom", from: many.id, to: c.id }, { kind: "relatesTo", from: many.id, to: d.id },
      { kind: "relatesFrom", from: partial.id, to: a.id }, { kind: "contains", from: partial.id, to: b.id },
      { kind: "relatesFrom", from: noise.id, to: a.id }, { kind: "relatesTo", from: noise.id, to: b.id },
      { kind: "contains", from: orphan.id, to: a.id }, { kind: "contains", from: orphan.id, to: b.id },
    ];
    expect(lowerToRelational(application([a, b, c, d, field, noise, direct, otherDirect, many, partial, orphan, persistence], edges))).toMatchSnapshot();
  });
});
