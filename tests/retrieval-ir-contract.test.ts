import { describe, expect, it } from "vitest";
import {
  RetrievalLoweringError,
  analyzeRetrievalCompatibility,
  bindRetrievalParameters,
  createRetrievalIr,
  createRetrievalIrFromPredicate,
  lowerProviderExpressionToRetrieval,
  retrievalIrSchema,
  retrievalPredicateSchema,
  retrievalRequirements,
  splitVectorRetrieval,
  type ProviderExpression,
  type ProviderIr,
  type RetrievalIndexShape,
  type RetrievalPredicate,
  type RetrievalValue,
} from "@slopmissle/ir";

const index: RetrievalIndexShape = {
  id: "search-index.catalog",
  name: "Catalog",
  fields: [
    { name: "title", capabilities: ["searchable", "filterable", "sortable", "stored"] },
    { name: "category", capabilities: ["filterable", "stored"] },
    { name: "score", capabilities: ["filterable", "sortable"] },
    { name: "internal", capabilities: [] },
  ],
};

const parameter = (name: string): RetrievalValue => ({ kind: "parameter", name });

describe("retrieval IR contracts", () => {
  it("creates match-all and compound request plans with capability-derived projections", () => {
    expect(createRetrievalIr(index, {
      text: "   ", filters: [], sort: [], limit: 10, offset: 0,
    })).toMatchObject({
      predicate: { kind: "matchAll" },
      projection: ["title", "category"],
      requirements: ["offsetPagination"],
    });
    expect(createRetrievalIr(index, {
      text: "", filters: [{ field: "category", operator: "equals", value: "food" }],
      sort: [], limit: 10, offset: 0,
    }).predicate).toEqual({
      kind: "equals", field: "category", value: { kind: "literal", value: "food" },
    });

    const plan = createRetrievalIr(index, {
      text: "pizza",
      filters: [
        { field: "category", operator: "equals", value: "food" },
        { field: "score", operator: "in", value: [1, 2] },
      ],
      sort: [{ field: "title", direction: "descending" }],
      limit: 25,
      offset: 5,
    });
    expect(plan.predicate).toMatchObject({
      kind: "and",
      predicates: [
        { kind: "text", fields: ["title"] },
        { kind: "equals", field: "category" },
        { kind: "in", field: "score" },
      ],
    });
    expect(plan.requirements).toEqual([
      "booleanLogic", "exactFilter", "fieldSort", "offsetPagination", "setFilter", "textSearch",
    ]);
  });

  it("rejects invalid request scalar and set-filter values", () => {
    expect(() => createRetrievalIr(index, {
      text: "", filters: [{ field: "category", operator: "equals", value: { nested: true } }],
      sort: [], limit: 10, offset: 0,
    })).toThrow("Filter category requires a scalar value");
    expect(() => createRetrievalIr(index, {
      text: "", filters: [{ field: "category", operator: "in", value: [] }],
      sort: [], limit: 10, offset: 0,
    })).toThrow("requires at least one value");
    expect(() => createRetrievalIr(index, {
      text: "", filters: [{ field: "category", operator: "in", value: ["ok", {}] }],
      sort: [], limit: 10, offset: 0,
    })).toThrow("Set filter category requires a scalar value");
  });

  it("rejects unknown fields and fields lacking operation capabilities", () => {
    const build = (
      predicate: RetrievalPredicate,
      options: Parameters<typeof createRetrievalIrFromPredicate>[2] = {},
    ) => createRetrievalIrFromPredicate(index, predicate, options);

    expect(() => build({ kind: "equals", field: "missing", value: { kind: "literal", value: 1 } }))
      .toThrowError(new RetrievalLoweringError("Filter references unknown index field missing"));
    expect(() => build({ kind: "equals", field: "internal", value: { kind: "literal", value: 1 } }))
      .toThrow("must be filterable");
    expect(() => build({ kind: "in", field: "missing", values: [{ kind: "literal", value: 1 }] }))
      .toThrowError(new RetrievalLoweringError("Filter references unknown index field missing"));
    expect(() => build({ kind: "in", field: "internal", values: [{ kind: "literal", value: 1 }] }))
      .toThrowError(new RetrievalLoweringError("Filter field internal must be filterable"));
    expect(() => build({ kind: "text", fields: ["category"], query: { kind: "literal", value: "x" } }))
      .toThrowError(new RetrievalLoweringError("Text search field category must be searchable"));
    expect(() => build({ kind: "matchAll" }, { sort: [{ field: "category", direction: "ascending" }] }))
      .toThrowError(new RetrievalLoweringError("Sort field category must be sortable"));
    expect(() => build({ kind: "matchAll" }, { projection: ["score"] }))
      .toThrowError(new RetrievalLoweringError("Projection field score must be stored"));
    expect(() => build({ kind: "matchAll" }, { projection: ["missing"] }))
      .toThrow("unknown index field missing");
    expect(() => build({
      kind: "not",
      predicate: { kind: "or", predicates: [
        { kind: "range", field: "internal", lower: { value: { kind: "literal", value: 1 }, inclusive: true } },
      ] },
    })).toThrow("must be filterable");
    expect(() => build({
      kind: "and", predicates: [
        { kind: "matchAll" },
        { kind: "equals", field: "missing", value: { kind: "literal", value: 1 } },
      ],
    })).toThrowError(new RetrievalLoweringError("Filter references unknown index field missing"));
    expect(() => createRetrievalIrFromPredicate({
      ...index,
      fields: [...index.fields, { name: "title", capabilities: ["stored"] }],
    }, { kind: "matchAll" })).toThrow("declares duplicate field title");
    expect(() => build({ kind: "vector", field: "embeding", vector: [1, 0], neighbors: 2 }))
      .toThrow("Vector retrieval field must be the canonical embedding field, received embeding");
    expect(() => build(
      { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      { projection: ["title"] },
    )).toThrow("Vector retrieval projection must exactly match the index stored metadata fields");
    expect(() => build(
      { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      { projection: ["title", "title"] },
    )).toThrow("Vector retrieval projection must exactly match the index stored metadata fields");
    expect(() => build(
      { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      { projection: ["category", "title"] },
    )).toThrow("Vector retrieval projection must exactly match the index stored metadata fields");
    expect(build({ kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 }).projection)
      .toEqual(["title", "category"]);
    const vector = { kind: "vector" as const, field: "embedding", vector: [1, 0], neighbors: 2 };
    expect(() => build({ kind: "or", predicates: [vector, { kind: "matchAll" }] }))
      .toThrowError(new RetrievalLoweringError("Vector retrieval requires a vector predicate, optionally ANDed with metadata filters"));
    expect(() => build({ kind: "and", predicates: [
      { kind: "and", predicates: [vector, { kind: "matchAll" }] },
      { kind: "equals", field: "category", value: { kind: "literal", value: "food" } },
    ] })).toThrow("Vector retrieval requires exactly one direct vector predicate");
    expect(() => build({ kind: "and", predicates: [
      vector,
      { kind: "or", predicates: [vector, { kind: "matchAll" }] },
    ] })).toThrow("Vector retrieval cannot nest a vector predicate inside metadata filters");
    expect(() => build({ kind: "not", predicate: vector }))
      .toThrowError(new RetrievalLoweringError("Vector retrieval requires a vector predicate, optionally ANDed with metadata filters"));
  });

  it("reports a stable lowering error when text has no searchable field", () => {
    const build = () => createRetrievalIr({
      id: "search-index.private",
      name: "Private",
      fields: [{ name: "code", capabilities: ["filterable", "stored"] }],
    }, { text: "needle", filters: [], sort: [], limit: 10, offset: 0 });
    expect(build).toThrowError(new RetrievalLoweringError("Text search requires at least one searchable index field"));
    try {
      build();
    } catch (error) {
      expect(error).toMatchObject({ name: "RetrievalLoweringError" });
    }
  });

  it("collects every predicate requirement recursively", () => {
    const predicate: RetrievalPredicate = {
      kind: "and",
      predicates: [
        { kind: "text", fields: ["title"], query: { kind: "literal", value: "x" } },
        { kind: "equals", field: "title", value: { kind: "literal", value: "x" } },
        { kind: "in", field: "category", values: [{ kind: "literal", value: "x" }] },
        { kind: "range", field: "score", lower: { value: { kind: "literal", value: 1 }, inclusive: true } },
        { kind: "or", predicates: [{ kind: "matchAll" }, { kind: "not", predicate: { kind: "matchAll" } }] },
        { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      ],
    };
    expect([...retrievalRequirements(predicate)].sort()).toEqual([
      "booleanLogic", "exactFilter", "rangeFilter", "setFilter", "textSearch", "vectorSearch",
    ]);
    expect([...retrievalRequirements({
      kind: "or", predicates: [{ kind: "matchAll" }, { kind: "matchAll" }],
    })]).toEqual(["booleanLogic"]);
    expect([...retrievalRequirements({ kind: "not", predicate: { kind: "matchAll" } })])
      .toEqual(["booleanLogic"]);
  });

  it("requires at least one range bound", () => {
    expect(() => retrievalPredicateSchema.parse({ kind: "range", field: "score" }))
      .toThrow("A retrieval range requires a lower or upper bound");
    expect(retrievalPredicateSchema.parse({
      kind: "range", field: "score", upper: { value: { kind: "literal", value: 10 }, inclusive: false },
    })).toMatchObject({ kind: "range", field: "score" });
  });

  it("validates every predicate schema variant and its nested payload exactly", () => {
    const scalarValues = ["value", 3.5, true, null];
    for (const value of scalarValues) {
      expect(retrievalPredicateSchema.parse({
        kind: "equals", field: "longField", value: { kind: "literal", value },
      })).toEqual({ kind: "equals", field: "longField", value: { kind: "literal", value } });
    }
    expect(retrievalPredicateSchema.parse({
      kind: "text", fields: ["title", "description"], query: parameter("queryName"),
    })).toEqual({
      kind: "text", fields: ["title", "description"], query: parameter("queryName"),
    });
    expect(retrievalPredicateSchema.parse({
      kind: "in", field: "longField", values: [{ kind: "literal", value: 1 }, parameter("choice")],
    })).toMatchObject({ kind: "in", field: "longField" });
    expect(retrievalPredicateSchema.parse({
      kind: "range", field: "longField",
      lower: { value: parameter("minimum"), inclusive: false },
      upper: { value: { kind: "literal", value: 9 }, inclusive: true },
    })).toEqual({
      kind: "range", field: "longField",
      lower: { value: parameter("minimum"), inclusive: false },
      upper: { value: { kind: "literal", value: 9 }, inclusive: true },
    });
    expect(retrievalPredicateSchema.parse({
      kind: "and", predicates: [{ kind: "matchAll" }, { kind: "matchAll" }],
    })).toEqual({ kind: "and", predicates: [{ kind: "matchAll" }, { kind: "matchAll" }] });
    expect(retrievalPredicateSchema.parse({
      kind: "or", predicates: [{ kind: "matchAll" }, { kind: "matchAll" }],
    })).toEqual({ kind: "or", predicates: [{ kind: "matchAll" }, { kind: "matchAll" }] });
    expect(retrievalPredicateSchema.parse({ kind: "not", predicate: { kind: "matchAll" } }))
      .toEqual({ kind: "not", predicate: { kind: "matchAll" } });
    expect(retrievalPredicateSchema.parse({
      kind: "vector", field: "embedding", vector: [0.25, -1], neighbors: 7,
    })).toEqual({ kind: "vector", field: "embedding", vector: [0.25, -1], neighbors: 7 });

    for (const malformed of [
      { kind: "text", fields: [], query: { kind: "literal", value: "x" } },
      { kind: "text", fields: [""], query: { kind: "literal", value: "x" } },
      { kind: "equals", field: "", value: { kind: "literal", value: 1 } },
      { kind: "in", field: "field", values: [] },
      { kind: "and", predicates: [] },
      { kind: "or", predicates: [] },
      { kind: "vector", field: "embedding", vector: [Number.POSITIVE_INFINITY], neighbors: 1 },
      { kind: "vector", field: "embedding", vector: [1], neighbors: 0 },
      { kind: "vector", field: "wrong", vector: [1], neighbors: 1 },
    ]) {
      expect(retrievalPredicateSchema.safeParse(malformed).success).toBe(false);
    }
    const rangeFailure = retrievalPredicateSchema.safeParse({ kind: "range", field: "score" });
    expect(rangeFailure.success).toBe(false);
    if (!rangeFailure.success) {
      expect(rangeFailure.error.issues).toContainEqual(expect.objectContaining({
        code: "custom", path: [], message: "A retrieval range requires a lower or upper bound",
      }));
    }
    const vectorFailure = retrievalPredicateSchema.safeParse({
      kind: "vector", field: "wrong", vector: [1], neighbors: 1,
    });
    expect(vectorFailure.success).toBe(false);
    if (!vectorFailure.success) {
      expect(vectorFailure.error.issues).toContainEqual(expect.objectContaining({
        code: "custom", path: ["field"], message: "Vector retrieval field must be the canonical embedding field",
      }));
    }
  });

  it("binds parameters throughout recursive predicate shapes without changing literals or vectors", () => {
    const retrieval = createRetrievalIrFromPredicate(index, {
      kind: "and",
      predicates: [
        { kind: "text", fields: ["title"], query: parameter("text") },
        { kind: "equals", field: "category", value: parameter("category") },
        { kind: "in", field: "score", values: [parameter("first"), { kind: "literal", value: 2 }] },
        { kind: "range", field: "score", lower: { value: parameter("lower"), inclusive: true }, upper: { value: parameter("upper"), inclusive: false } },
        { kind: "or", predicates: [{ kind: "not", predicate: { kind: "equals", field: "title", value: parameter("excluded") } }] },
        { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      ],
    });
    const bound = bindRetrievalParameters(retrieval, {
      text: "pizza", category: "food", first: 1, lower: 0, upper: 10, excluded: "bad",
    });
    expect(bound.predicate).toEqual({
      kind: "and",
      predicates: [
        { kind: "text", fields: ["title"], query: { kind: "literal", value: "pizza" } },
        { kind: "equals", field: "category", value: { kind: "literal", value: "food" } },
        { kind: "in", field: "score", values: [{ kind: "literal", value: 1 }, { kind: "literal", value: 2 }] },
        {
          kind: "range", field: "score",
          lower: { value: { kind: "literal", value: 0 }, inclusive: true },
          upper: { value: { kind: "literal", value: 10 }, inclusive: false },
        },
        {
          kind: "or",
          predicates: [{
            kind: "not",
            predicate: { kind: "equals", field: "title", value: { kind: "literal", value: "bad" } },
          }],
        },
        { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 2 },
      ],
    });
    expect(() => bindRetrievalParameters(retrieval, {})).toThrow("Missing retrieval parameter text");
    const upperOnly = createRetrievalIrFromPredicate(index, {
      kind: "range", field: "score", upper: { value: parameter("upper"), inclusive: true },
    });
    expect(bindRetrievalParameters(upperOnly, { upper: 4 }).predicate).toMatchObject({
      kind: "range", upper: { value: { kind: "literal", value: 4 } },
    });
    const lowerOnly = createRetrievalIrFromPredicate(index, {
      kind: "range", field: "score", lower: { value: parameter("lower"), inclusive: false },
    });
    expect(bindRetrievalParameters(lowerOnly, { lower: 2 }).predicate).toMatchObject({
      kind: "range", lower: { value: { kind: "literal", value: 2 } },
    });
    const matchAll = createRetrievalIrFromPredicate(index, { kind: "matchAll" });
    expect(bindRetrievalParameters(matchAll, {}).predicate).toEqual({ kind: "matchAll" });
  });

  it("reports provider compatibility and both rejection explanations", () => {
    const exact = createRetrievalIrFromPredicate(index, {
      kind: "equals", field: "category", value: { kind: "literal", value: "food" },
    });
    expect(analyzeRetrievalCompatibility(exact, {
      name: "complete", capabilities: new Set(exact.requirements), allowApplicationFallback: false,
    })).toEqual({
      provider: "complete", compatible: true, mode: "provider", unsupportedCapabilities: [],
    });
    expect(analyzeRetrievalCompatibility(exact, {
      name: "strict", capabilities: new Set(), allowApplicationFallback: false,
    })).toEqual({
      provider: "strict", compatible: false, mode: "rejected",
      unsupportedCapabilities: ["exactFilter", "offsetPagination"],
      reason: "The selected provider lacks required retrieval capabilities",
    });
    expect(analyzeRetrievalCompatibility(exact, {
      name: "fallback", capabilities: new Set(), allowApplicationFallback: true,
    })).toEqual({
      provider: "fallback", compatible: false, mode: "rejected",
      unsupportedCapabilities: ["exactFilter", "offsetPagination"],
      reason: "Application fallback is unsafe for retrieval operators that affect result membership or order",
    });
    for (const forged of [
      { ...exact, requirements: ["offsetPagination"] as typeof exact.requirements },
      { ...exact, requirements: [...exact.requirements, "textSearch"] as typeof exact.requirements },
      { ...exact, requirements: [...exact.requirements, "exactFilter"] as typeof exact.requirements },
    ]) {
      expect(() => analyzeRetrievalCompatibility(forged, {
        name: "forged", capabilities: new Set(), allowApplicationFallback: false,
      })).toThrow("Retrieval requirements do not match derived capabilities");
    }
    expect(() => analyzeRetrievalCompatibility({
      ...exact, requirements: exact.requirements.slice(0, -1),
    }, {
      name: "prefix-missing", capabilities: new Set(), allowApplicationFallback: false,
    })).toThrowError(new RetrievalLoweringError(
      "Retrieval requirements do not match derived capabilities: expected exactFilter, offsetPagination",
    ));
    expect(() => analyzeRetrievalCompatibility({
      ...exact, requirements: ["exactFilter", "textSearch"],
    }, {
      name: "one-mismatch", capabilities: new Set(), allowApplicationFallback: false,
    })).toThrowError(new RetrievalLoweringError(
      "Retrieval requirements do not match derived capabilities: expected exactFilter, offsetPagination",
    ));
    const unordered = { ...exact, requirements: [...exact.requirements].reverse() };
    expect(retrievalIrSchema.parse(unordered).requirements).toEqual(unordered.requirements);
    expect(analyzeRetrievalCompatibility(unordered, {
      name: "unordered", capabilities: new Set(exact.requirements), allowApplicationFallback: false,
    })).toEqual({
      provider: "unordered", compatible: true, mode: "provider", unsupportedCapabilities: [],
    });
  });

  it("rejects malformed or semantically forged whole retrieval documents", () => {
    const valid = createRetrievalIrFromPredicate(index, {
      kind: "equals", field: "category", value: { kind: "literal", value: "food" },
    }, { sort: [{ field: "title", direction: "ascending" }], limit: 10, offset: 0 });
    expect(retrievalIrSchema.parse(valid)).toEqual(valid);
    const malformed = [
      { ...valid, schemaVersion: 2 },
      { ...valid, indexId: "" },
      { ...valid, pagination: { limit: 0, offset: 0 } },
      { ...valid, pagination: { limit: 10, offset: -1 } },
      { ...valid, predicate: { kind: "range", field: "score" } },
      { ...valid, predicate: { kind: "vector", field: "embedding", vector: [], neighbors: 1 } },
      {
        ...valid,
        predicate: { kind: "vector", field: "embeding", vector: [1, 0], neighbors: 1 },
        requirements: ["offsetPagination", "vectorSearch"],
        sort: [],
      },
      { ...valid, requirements: ["offsetPagination"] },
      { ...valid, requirements: [...valid.requirements, "vectorSearch"] },
      { ...valid, requirements: [...valid.requirements, "fieldSort"] },
      { ...valid, sort: [], requirements: valid.requirements },
      { ...valid, projection: ["title", "title"] },
      {
        ...valid,
        predicate: { kind: "or", predicates: [
          { kind: "vector", field: "embedding", vector: [1, 0], neighbors: 1 },
          { kind: "matchAll" },
        ] },
        requirements: ["booleanLogic", "offsetPagination", "vectorSearch"],
        sort: [],
        projection: [],
      },
    ];
    malformed.forEach((document) => expect(retrievalIrSchema.safeParse(document).success).toBe(false));

    const requirementFailures = [
      { ...valid, requirements: [...valid.requirements, valid.requirements[0]!] },
      { ...valid, requirements: valid.requirements.slice(1) },
      { ...valid, requirements: valid.requirements.slice(0, -1) },
      { ...valid, requirements: [...valid.requirements, "vectorSearch"] },
      { ...valid, requirements: valid.requirements.map((item) => item === "exactFilter" ? "setFilter" : item) },
      { ...valid, requirements: valid.requirements.map((item) => item === "offsetPagination" ? "rangeFilter" : item) },
    ];
    for (const document of requirementFailures) {
      const result = retrievalIrSchema.safeParse(document);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toContainEqual(expect.objectContaining({
          code: "custom",
          path: ["requirements"],
          message: "Retrieval requirements must exactly match derived capabilities: exactFilter, fieldSort, offsetPagination",
        }));
      }
    }
    const projectionFailure = retrievalIrSchema.safeParse({ ...valid, projection: ["title", "title"] });
    expect(projectionFailure.success).toBe(false);
    if (!projectionFailure.success) {
      expect(projectionFailure.error.issues).toContainEqual(expect.objectContaining({
        code: "custom", path: ["projection"], message: "Retrieval projection fields must be unique",
      }));
    }
    const vectorShapeFailure = retrievalIrSchema.safeParse({
      ...valid,
      predicate: { kind: "or", predicates: [
        { kind: "vector", field: "embedding", vector: [1], neighbors: 1 },
        { kind: "matchAll" },
      ] },
      sort: [], projection: [], requirements: ["booleanLogic", "offsetPagination", "vectorSearch"],
    });
    expect(vectorShapeFailure.success).toBe(false);
    if (!vectorShapeFailure.success) {
      expect(vectorShapeFailure.error.issues).toContainEqual(expect.objectContaining({
        code: "custom", path: ["predicate"],
        message: "Vector retrieval requires a vector predicate, optionally ANDed with metadata filters",
      }));
    }
  });
});

describe("provider expression retrieval lowering", () => {
  const provider: ProviderIr = {
    schemaVersion: 1,
    applicationId: "app.catalog",
    functions: [],
    externFunctions: [],
    expressions: [],
    requirements: [],
  };
  const reference = (name: string, kind: "queryAlias" | "parameter" = "queryAlias"): ProviderExpression => ({
    kind: "reference",
    target: kind === "parameter"
      ? { kind: "parameter", name, ownerId: "query.catalog" }
      : { kind: "queryAlias", name, queryId: "query.catalog", entityId: "entity.item" },
    path: [], valueType: null, origin: kind,
  });
  const field = (name: string): ProviderExpression => ({
    kind: "member", object: reference("item"), member: name, valueType: null,
  });
  const literal = (value: string | number): ProviderExpression => ({ kind: "literal", value, valueType: null });
  const binary = (operator: Extract<ProviderExpression, { kind: "binary" }>["operator"], left: ProviderExpression, right: ProviderExpression): ProviderExpression => ({
    kind: "binary", operator, left, right, valueType: null,
  });
  const lower = (expression: ProviderExpression) => lowerProviderExpressionToRetrieval({
    provider, expression, root: "item", fields: new Set(["title", "score"]),
  });

  it("lowers equality, inequality, boolean composition, and directional ranges", () => {
    expect(lower(binary("==", field("title"), reference("expected", "parameter"))))
      .toEqual({ kind: "equals", field: "title", value: { kind: "parameter", name: "expected" } });
    expect(lower(binary("!=", literal("bad"), field("title"))))
      .toEqual({ kind: "not", predicate: { kind: "equals", field: "title", value: { kind: "literal", value: "bad" } } });
    expect(lower(binary(">=", field("score"), literal(10))))
      .toEqual({ kind: "range", field: "score", lower: { value: { kind: "literal", value: 10 }, inclusive: true } });
    expect(lower(binary(">", literal(10), field("score"))))
      .toEqual({ kind: "range", field: "score", upper: { value: { kind: "literal", value: 10 }, inclusive: false } });
    expect(lower(binary("<", field("score"), literal(1))))
      .toEqual({ kind: "range", field: "score", upper: { value: { kind: "literal", value: 1 }, inclusive: false } });
    expect(lower(binary("<=", field("score"), literal(5))))
      .toEqual({ kind: "range", field: "score", upper: { value: { kind: "literal", value: 5 }, inclusive: true } });
    expect(lower(binary("<", literal(1), field("score"))))
      .toEqual({ kind: "range", field: "score", lower: { value: { kind: "literal", value: 1 }, inclusive: false } });
    expect(lower(binary("<=", literal(5), field("score"))))
      .toEqual({ kind: "range", field: "score", lower: { value: { kind: "literal", value: 5 }, inclusive: true } });
    expect(lower(binary("or", binary("<", field("score"), literal(1)), binary("<=", field("score"), literal(5)))))
      .toEqual({ kind: "or", predicates: [
        { kind: "range", field: "score", upper: { value: { kind: "literal", value: 1 }, inclusive: false } },
        { kind: "range", field: "score", upper: { value: { kind: "literal", value: 5 }, inclusive: true } },
      ] });
    expect(lower(binary("and", binary("==", field("title"), literal("x")), binary("==", field("title"), literal("y")))))
      .toMatchObject({ kind: "and", predicates: [{ kind: "equals" }, { kind: "equals" }] });
    expect(lower(binary("and",
      binary("and", binary("==", field("title"), literal("x")), binary("==", field("title"), literal("y"))),
      binary("==", field("title"), literal("z")),
    ))).toMatchObject({ kind: "and", predicates: [{ kind: "equals" }, { kind: "equals" }, { kind: "equals" }] });
  });

  it("rejects unsupported shapes, ambiguous fields, values, roots, and operators", () => {
    expect(() => lower(literal(1))).toThrow("do not support literal expressions");
    expect(() => lower(binary("==", field("title"), field("score"))))
      .toThrow("require one indexed field");
    expect(() => lower(binary("==", field("title"), {
      kind: "object", fields: [], valueType: { kind: "object", fields: [] },
    }))).toThrow("require one indexed field");
    const forgedLiteral = {
      kind: "literal", value: { nested: true }, valueType: null,
    } as unknown as ProviderExpression;
    expect(() => lower(binary("==", field("title"), forgedLiteral)))
      .toThrowError(new RetrievalLoweringError("Provider predicate requires a scalar value"));
    expect(() => lower(binary("==", {
      kind: "member", object: reference("other"), member: "title", valueType: null,
    }, literal("x")))).toThrow("require one indexed field");
    expect(() => lower(binary("==", {
      kind: "member", object: reference("item"), member: "unknown", valueType: null,
    }, literal("x")))).toThrow("require one indexed field");
    expect(() => lower(binary("contains", field("title"), literal("x"))))
      .toThrow("do not support contains");
    expect(() => lower(binary("==", {
      kind: "member", object: field("title"), member: "nested", valueType: null,
    }, literal("x")))).toThrow("Retrieval comparisons require one indexed field and one literal or parameter");
    expect(() => lower(binary("==", {
      kind: "member", object: literal(1), member: "title", valueType: null,
    }, literal("x")))).toThrowError(new RetrievalLoweringError(
      "Retrieval comparisons require one indexed field and one literal or parameter",
    ));
    const rootedPath = reference("item") as Extract<ProviderExpression, { kind: "reference" }>;
    expect(() => lower(binary("==", {
      kind: "member", object: { ...rootedPath, path: ["nested"] }, member: "title", valueType: null,
    }, literal("x")))).toThrow("Retrieval comparisons require one indexed field and one literal or parameter");
    expect(() => lower(binary("==", field("title"), reference("alias"))))
      .toThrow("Retrieval comparisons require one indexed field and one literal or parameter");
    const parameterPath = reference("parameter", "parameter") as Extract<ProviderExpression, { kind: "reference" }>;
    expect(() => lower(binary("==", field("title"), { ...parameterPath, path: ["nested"] })))
      .toThrow("Retrieval comparisons require one indexed field and one literal or parameter");
    expect(() => lower(binary("==", reference("left", "parameter"), reference("right", "parameter"))))
      .toThrow("Retrieval comparisons require one indexed field and one literal or parameter");
  });
});

describe("vector retrieval splitting", () => {
  const vector = { kind: "vector" as const, field: "embedding", vector: [1, 0], neighbors: 2 };
  const filter = { kind: "equals" as const, field: "category", value: { kind: "literal" as const, value: "food" } };

  it("splits bare, singly filtered, and multiply filtered vectors", () => {
    expect(splitVectorRetrieval(vector)).toEqual({ vector });
    expect(splitVectorRetrieval({ kind: "and", predicates: [vector] })).toEqual({ vector });
    expect(splitVectorRetrieval({ kind: "and", predicates: [vector, filter] })).toEqual({ vector, filter });
    expect(splitVectorRetrieval({ kind: "and", predicates: [vector, filter, { ...filter, field: "title" }] }))
      .toMatchObject({ vector, filter: { kind: "and", predicates: [filter, { ...filter, field: "title" }] } });
  });

  it("rejects missing, duplicate, and non-conjunctive vector predicates", () => {
    expect(() => splitVectorRetrieval(filter)).toThrowError(new RetrievalLoweringError(
      "Vector retrieval requires a vector predicate, optionally ANDed with metadata filters",
    ));
    expect(() => splitVectorRetrieval({ kind: "and", predicates: [filter] })).toThrow("exactly one vector");
    expect(() => splitVectorRetrieval({ kind: "and", predicates: [vector, vector] })).toThrow("exactly one vector");
  });
});
