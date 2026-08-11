import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import {
  analyzeRetrievalCompatibility,
  bindRetrievalParameters,
  createRetrievalIrFromPredicate,
  lowerProviderExpressionToRetrieval,
} from "@slopmissle/ir";
import {
  createOpenSearchQueryExecutionPlan,
  openSearchRetrievalProfile,
} from "@slopmissle/search-opensearch";
import type { SearchIndexDefinition } from "@slopmissle/runtime";

const index: SearchIndexDefinition = {
  id: "search-index.restaurant",
  name: "RestaurantSearch",
  source: "Restaurant",
  documentId: "id",
  fields: [
    { name: "code", type: "keyword", capabilities: ["filterable", "sortable", "stored"] },
  ],
  refreshEvents: [],
  consistency: "eventual",
};

describe("provider-neutral retrieval IR", () => {
  it("inlines Slopmissle functions, binds request parameters, and creates an OpenSearch plan", () => {
    const application = compile(`app RetrievalFunctions
entity Restaurant { code: string required }
persistence Primary { stores Restaurant consistency transactional }
function HasCode(value: string, expected: string): boolean {
  return value == expected
}
query Eligible(expected: string): many<object { code: string }> {
  from Restaurant as restaurant
  where HasCode(restaurant.code, expected)
  select { code: restaurant.code }
}`);
    const provider = application.provider!;
    const predicateBinding = provider.expressions.find((item) =>
      item.ownerKind === "query" && item.location === "predicate"
    )!;
    const predicate = lowerProviderExpressionToRetrieval({
      provider,
      expression: predicateBinding.expression,
      root: "restaurant",
      fields: new Set(["code"]),
    });

    expect(predicate).toMatchObject({
      kind: "equals",
      field: "code",
      value: { kind: "parameter", name: "expected" },
    });

    const unbound = createRetrievalIrFromPredicate(index, predicate, {
      sort: [{ field: "code", direction: "descending" }],
      limit: 20,
      projection: ["code"],
    });
    expect(unbound.requirements).toEqual([
      "exactFilter",
      "fieldSort",
      "offsetPagination",
    ]);
    expect(() => createOpenSearchQueryExecutionPlan("app", index, unbound))
      .toThrow("Unbound retrieval parameter expected");

    const bound = bindRetrievalParameters(unbound, { expected: "open" });
    expect(createOpenSearchQueryExecutionPlan("app", index, bound).body).toMatchObject({
      from: 0,
      size: 20,
      _source: ["code"],
      query: { term: { code: "open" } },
      sort: [{ code: "desc" }],
    });
  });

  it("rejects unsupported vector algebra before an adapter can change page semantics", () => {
    const retrieval = createRetrievalIrFromPredicate(index, {
      kind: "vector",
      field: "embedding",
      vector: [0.1, 0.2],
      neighbors: 5,
    });
    expect(analyzeRetrievalCompatibility(retrieval, openSearchRetrievalProfile)).toMatchObject({
      compatible: false,
      mode: "rejected",
      unsupportedCapabilities: ["vectorSearch"],
    });
    expect(() => createOpenSearchQueryExecutionPlan("app", index, retrieval))
      .toThrow("OpenSearch cannot execute vectorSearch");
  });
});
