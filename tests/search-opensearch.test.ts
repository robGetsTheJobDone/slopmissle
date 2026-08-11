import { describe, expect, it } from "vitest";
import { createRetrievalIr } from "@slopmissle/ir";
import type { SearchIndexDefinition } from "@slopmissle/runtime";
import { createOpenSearchAdapter, openSearchAlias, openSearchSegment } from "@slopmissle/search-opensearch";

const definition: SearchIndexDefinition = {
  id: "search-index.restaurant",
  name: "RestaurantSearch",
  source: "Restaurant",
  documentId: "id",
  fields: [
    { name: "name", type: "text", capabilities: ["searchable", "filterable", "stored"] },
    { name: "capacity", type: "integer", capabilities: ["filterable", "sortable", "stored"] },
  ],
  refreshEvents: ["RestaurantChanged"],
  consistency: "eventual",
};

describe("OpenSearch search adapter", () => {
  it("creates typed generations, atomically swaps aliases, and translates portable queries", async () => {
    const requests: Array<{ url: string; init: RequestInit; body?: unknown }> = [];
    const fetch = async (input: string | URL | Request, init: RequestInit = {}) => {
      const url = String(input);
      requests.push({
        url,
        init,
        ...(typeof init.body === "string" ? { body: JSON.parse(init.body) } : {}),
      });
      const responseBody = url.endsWith("/_search")
        ? { hits: { total: { value: 1 }, hits: [{ _id: "r1", _source: { name: "Pizza", capacity: 20 } }] } }
        : { acknowledged: true };
      return new Response(JSON.stringify(responseBody), { status: 200 });
    };
    const adapter = createOpenSearchAdapter({
      endpoint: "https://search.example.test/",
      indexPrefix: "bistro-production",
      authentication: { kind: "basic", username: "search-user", password: "secret" },
      fetch: fetch as typeof globalThis.fetch,
      generationId: () => "generation-1",
    });

    const generation = await adapter.beginReindex(definition);
    const alias = openSearchAlias("bistro-production", definition);
    expect(generation).toBe(`${alias}-${openSearchSegment("generation-1")}`);
    expect(requests[0]?.body).toMatchObject({
      mappings: {
        dynamic: false,
        properties: {
          name: { type: "text", fields: { keyword: { type: "keyword" } } },
          capacity: { type: "integer" },
        },
      },
    });
    await adapter.upsert(definition, { id: "r1", fields: { name: "Pizza", capacity: 20 } }, generation);
    await adapter.activate(definition, generation);
    const result = await adapter.query(definition, createRetrievalIr(definition, {
      text: "pizza",
      filters: [{ field: "name", operator: "equals", value: "Pizza" }],
      sort: [{ field: "capacity", direction: "descending" }],
      limit: 10,
      offset: 0,
    }));

    expect(requests[2]?.body).toEqual({ actions: [
      {
        remove: {
          index: `${alias}-*`,
          alias,
          must_exist: false,
        },
      },
      {
        add: {
          index: generation,
          alias,
          is_write_index: true,
        },
      },
    ] });
    expect(requests[3]?.body).toMatchObject({
      from: 0,
      size: 10,
      _source: ["name", "capacity"],
      query: {
        bool: {
          must: [
            { multi_match: { query: "pizza", fields: ["name"] } },
            { term: { "name.keyword": "Pizza" } },
          ],
        },
      },
      sort: [{ capacity: "desc" }],
    });
    expect(new Headers(requests[0]?.init.headers).get("authorization"))
      .toBe(`Basic ${btoa("search-user:secret")}`);
    expect(result).toEqual({
      items: [{ id: "r1", fields: { name: "Pizza", capacity: 20 } }],
      total: 1,
      limit: 10,
      offset: 0,
    });
  });
});
