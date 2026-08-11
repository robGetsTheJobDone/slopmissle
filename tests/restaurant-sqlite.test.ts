import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import { sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";
import { lowerToRelational } from "@slopmissle/relational";
import {
  createInMemoryRendererConformanceDriver,
  createInMemoryRendererTarget,
  inMemoryRendererHost,
  mountReactiveRenderer,
  type InMemoryRendererNode,
} from "@slopmissle/renderer";
import {
  createRuntimePaginatedCollection,
  createRuntimeReactiveViewModel,
} from "@slopmissle/runtime";
import {
  createSqliteDatabaseAdapter,
  createSqliteDatabasePlan,
  emitSqlite,
} from "@slopmissle/sqlite";
import { lowerToUi } from "@slopmissle/ui";

describe("the runnable React and SQLite restaurant slice", () => {
  it("compiles its multi-page Slopmissle DSL and executes navigation, create, list, toggle, and event persistence", async () => {
    const source = readFileSync(resolve("examples/restaurant-sqlite/app.slop"), "utf8");
    const project = compileProject(source);
    const target = project.targets.find((candidate) => candidate.name === "Local");
    expect(target).toMatchObject({
      dialect: "sqlite",
      persistenceId: "persistence.local",
      renderer: "react-dom",
      host: "local-node",
      template: "shadcn",
      designSystemId: "design-system.local-bistro",
    });
    expect(project.application.nodes).toContainEqual(expect.objectContaining({
      kind: "designAsset",
      id: "design-asset.local-bistro.mark",
      assetKind: "logo",
    }));
    expect(project.application.nodes).toContainEqual(expect.objectContaining({
      kind: "designSystem",
      id: "design-system.local-bistro",
      template: "shadcn",
      defaultMode: "light",
    }));

    const relational = lowerToRelational(project.application, {
      persistenceId: target!.persistenceId,
    });
    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    database.exec(sqliteOutboxSchema);
    const persistence = createSqliteDatabaseAdapter({
      client: database,
      plan: createSqliteDatabasePlan(
        project.application,
        relational,
        target!.persistenceId,
      ),
    });

    await expect(persistence.verifySchema()).resolves.toBeUndefined();
    const id = await persistence.executeMutation<string>("AddRestaurant", {
      name: "Test Kitchen",
      capacity: 24,
    });
    await expect(persistence.query({
      query: "ListRestaurants",
      descriptor: null,
      parameters: { limit: 50, offset: 0 },
    })).resolves.toMatchObject({
      items: [{ id, name: "Test Kitchen", capacity: 24, active: true }],
      pageInfo: { hasMore: false },
    });

    const ui = lowerToUi(project.application);
    expect(ui.surfaces.filter((candidate) => candidate.kind === "view").map((view) => view.name))
      .toEqual(["RestaurantList", "BistroStory"]);
    const navigation = project.application.nodes.find((node) => node.kind === "navigation")!;
    expect(project.application.edges.filter((edge) =>
      edge.kind === "routes" && edge.from === navigation.id
    )).toMatchObject([
      { name: "restaurants", path: "/", order: 0, to: "view.restaurant.list" },
      { name: "story", path: "/story", order: 1, to: "view.bistro.story" },
    ]);
    const surface = ui.surfaces.find((candidate) => candidate.name === "RestaurantList")!;
    const collection = createRuntimePaginatedCollection({
      id: "test-restaurants",
      pageSize: 50,
      load: ({ limit, offset }) => persistence.query({
        query: "ListRestaurants",
        descriptor: null,
        parameters: { limit, offset },
      }),
    });
    const viewModel = createRuntimeReactiveViewModel(surface.nodes, {
      roots: { data: collection },
    });
    const targetRenderer = createInMemoryRendererTarget();
    const commands: unknown[] = [];
    const mounted = mountReactiveRenderer(
      viewModel,
      {
        surfaceId: surface.id,
        surfaceName: surface.name,
        capabilities: ui.capabilities,
      },
      targetRenderer,
      inMemoryRendererHost,
      { dispatch: (command) => { commands.push(command); }, navigate: () => undefined },
    );
    await collection.loadInitial();
    const findAsset = (
      nodes: readonly InMemoryRendererNode[],
    ): Extract<InMemoryRendererNode, { kind: "asset" }> | undefined => {
      for (const node of nodes) {
        if (node.kind === "asset") return node;
        if (node.kind === "container" || node.kind === "fragment") {
          const found = findAsset(node.children);
          if (found) return found;
        }
      }
      return undefined;
    };
    expect(findAsset(targetRenderer.nodes)?.binding).toMatchObject({
      assetId: "design-asset.local-bistro.mark",
      assetKind: "logo",
      source: "./assets/local-bistro-mark.svg",
      alt: "Local Bistro",
    });
    const findForm = (
      nodes: readonly InMemoryRendererNode[],
    ): Extract<InMemoryRendererNode, { kind: "form" }> | undefined => {
      for (const node of nodes) {
        if (node.kind === "form") return node;
        if (node.kind === "container" || node.kind === "fragment") {
          const found = findForm(node.children);
          if (found) return found;
        }
      }
      return undefined;
    };
    await findForm(targetRenderer.nodes)!.binding.submit({
      name: "Generated Form Kitchen",
      capacity: 31,
    });
    await createInMemoryRendererConformanceDriver().invokeControl(targetRenderer, 2);
    expect(commands).toEqual([
      {
        kind: "action",
        actionId: "action.restaurant.create",
        action: "CreateRestaurant",
        input: { name: "Generated Form Kitchen", capacity: 31 },
      },
      {
        kind: "action",
        actionId: "action.restaurant.toggle-active",
        action: "ToggleRestaurantActive",
        input: { id, active: false },
      },
    ]);

    await persistence.executeMutation("SetRestaurantActive", { id, active: false });
    expect(database.prepare("select active from restaurant where id = ?1").get(id))
      .toEqual({ active: 0 });
    const event = database.prepare(
      "select event_name, payload, status from slopmissle_outbox_events",
    ).get();
    expect(event).toMatchObject({
      event_name: "RestaurantActiveChanged",
      status: "pending",
    });
    expect(JSON.parse(String(event?.payload))).toEqual({ id, active: false });

    const story = ui.surfaces.find((candidate) => candidate.name === "BistroStory")!;
    const storyModel = createRuntimeReactiveViewModel(story.nodes, {
      roots: { data: collection },
    });
    const storyTarget = createInMemoryRendererTarget();
    const navigationCommands: unknown[] = [];
    const storyRenderer = mountReactiveRenderer(
      storyModel,
      {
        surfaceId: story.id,
        surfaceName: story.name,
        capabilities: ui.capabilities,
      },
      storyTarget,
      inMemoryRendererHost,
      {
        dispatch: () => undefined,
        navigate: (command) => { navigationCommands.push(command); },
      },
    );
    const rendererDriver = createInMemoryRendererConformanceDriver();
    await rendererDriver.invokeControl(storyTarget, 0);
    await rendererDriver.invokeControl(storyTarget, 1);
    expect(navigationCommands).toEqual([
      { kind: "navigation", route: "restaurants", arguments: {} },
      { kind: "navigation", route: "story", arguments: {} },
    ]);
    storyRenderer.dispose();
    storyModel.dispose();
    mounted.dispose();
    viewModel.dispose();
    collection.dispose();
    database.close();
  });
});
