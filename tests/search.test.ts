import { describe, expect, it } from "vitest";
import { compileProject, CompileError } from "@slopmissle/dsl";
import {
  assembleRuntime,
  createMemorySearchAdapter,
  createSearchRuntime,
  type SearchAdapter,
  type SearchIndexDefinition,
} from "@slopmissle/runtime";
import { emitTypeScript } from "@slopmissle/typescript";

const definition: SearchIndexDefinition = {
  id: "search-index.restaurant",
  name: "RestaurantSearch",
  source: "Restaurant",
  documentId: "id",
  fields: [
    { name: "name", type: "text", capabilities: ["searchable", "stored"] },
    { name: "city", type: "keyword", capabilities: ["filterable", "stored"] },
    { name: "capacity", type: "integer", capabilities: ["filterable", "sortable", "stored"] },
  ],
  refreshEvents: ["RestaurantChanged"],
  consistency: "eventual",
};

const source = `app Searchable
entity Restaurant {
  name: string required
  city: string required
  capacity: integer required
}
persistence Primary { stores Restaurant consistency transactional }
outbox Events { using Primary retries 4 backoff exponential }
event RestaurantChanged { id: string required }
mutation ChangeRestaurant(id: string) {
  transaction { emit RestaurantChanged { id: id } }
}
searchIndex RestaurantSearch identity "search-index.restaurant" {
  source Restaurant
  documentId id
  field name searchable, stored
  field city filterable, stored
  field capacity filterable, sortable, stored
  refreshOn RestaurantChanged
  consistency eventual
}
searchAdapter LocalSearch {
  for RestaurantSearch
  protocol opensearch
  url "OPENSEARCH_URL"
  indexPrefix "searchable-local"
  authentication none
}
deployment LocalRuntime { environment local bindSearch LocalSearch }
target Local { persistence Primary dialect sqlite deployment LocalRuntime }
`;

describe("search-index projections", () => {
  it("lowers portable search intent into IR, runtime assembly, and generated metadata", () => {
    const project = compileProject(source);
    const assembly = assembleRuntime(project.application, project.targets[0]!);
    expect(assembly.searchIndexes).toEqual([expect.objectContaining({
      id: "search-index.restaurant",
      name: "RestaurantSearch",
      source: "Restaurant",
      documentId: "id",
      refreshEvents: ["RestaurantChanged"],
      consistency: "eventual",
      adapter: expect.objectContaining({
        protocol: "opensearch",
        urlConfigurationKey: "OPENSEARCH_URL",
        indexPrefix: "searchable-local",
        authentication: "none",
      }),
    })]);
    expect(assembly.searchIndexes[0]?.fields).toEqual([
      { name: "name", type: "text", capabilities: ["searchable", "stored"] },
      { name: "city", type: "keyword", capabilities: ["filterable", "stored"] },
      { name: "capacity", type: "integer", capabilities: ["filterable", "sortable", "stored"] },
    ]);
    expect(emitTypeScript(project.application)).toContain("applicationSearchIndexes");
  });

  it("rejects non-text searchable fields and refresh events without the document ID", () => {
    expect(() => compileProject(source.replace("field capacity filterable, sortable, stored", "field capacity searchable")))
      .toThrowError(CompileError);
    expect(() => compileProject(source.replace("event RestaurantChanged { id: string required }", "event RestaurantChanged { changed: boolean required }")))
      .toThrowError(CompileError);
  });

  it("queries projected documents with text, filters, stable sorting, and pagination", async () => {
    const runtime = createSearchRuntime({ definitions: [definition], adapter: createMemorySearchAdapter() });
    await runtime.reindex("RestaurantSearch", [
      { id: "1", name: "Pizza Place", city: "Rome", capacity: 20 },
      { id: "2", name: "Pizza Garden", city: "Rome", capacity: 40 },
      { id: "3", name: "Taco House", city: "Lima", capacity: 30 },
    ]);

    const result = await runtime.query("RestaurantSearch", {
      text: "pizza",
      filters: [{ field: "city", operator: "equals", value: "Rome" }],
      sort: [{ field: "capacity", direction: "descending" }],
      limit: 1,
      offset: 1,
    });
    expect(result).toMatchObject({ total: 2, limit: 1, offset: 1 });
    expect(result.items.map((item) => item.id)).toEqual(["1"]);
    await expect(runtime.query("RestaurantSearch", {
      filters: [{ field: "name", operator: "equals", value: "Pizza Place" }],
    })).rejects.toThrow("not filterable");
  });

  it("refreshes from events and removes projections whose source no longer exists", async () => {
    const runtime = createSearchRuntime({ definitions: [definition], adapter: createMemorySearchAdapter() });
    let entity: Readonly<Record<string, unknown>> | undefined = {
      id: "1", name: "Pizza Place", city: "Rome", capacity: 20,
    };
    const load = async () => entity;
    await runtime.refresh("RestaurantChanged", { id: "1" }, load);
    expect((await runtime.query("RestaurantSearch", { text: "pizza" })).items).toHaveLength(1);
    entity = undefined;
    await runtime.refresh("RestaurantChanged", { id: "1" }, load);
    expect((await runtime.query("RestaurantSearch", { text: "pizza" })).items).toHaveLength(0);
  });

  it("keeps the active generation when a replacement reindex fails", async () => {
    const memory = createMemorySearchAdapter();
    let rejectId: string | undefined;
    const adapter: SearchAdapter = {
      ...memory,
      async upsert(index, document, generation) {
        if (generation && document.id === rejectId) throw new Error("projection failed");
        await memory.upsert(index, document, generation);
      },
    };
    const runtime = createSearchRuntime({ definitions: [definition], adapter });
    await runtime.reindex("RestaurantSearch", [
      { id: "old", name: "Original", city: "Rome", capacity: 10 },
    ]);
    rejectId = "broken";
    await expect(runtime.reindex("RestaurantSearch", [
      { id: "new", name: "Replacement", city: "Rome", capacity: 20 },
      { id: "broken", name: "Broken", city: "Rome", capacity: 30 },
    ])).rejects.toThrow("projection failed");

    expect((await runtime.query("RestaurantSearch")).items.map((item) => item.id)).toEqual(["old"]);
  });
});
