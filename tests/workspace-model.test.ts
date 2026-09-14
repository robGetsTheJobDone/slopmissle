import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel, type WorkspaceUiNode } from "@slopmissle/dsl";

const restaurant = readFileSync(new URL("../examples/restaurant/app.slop", import.meta.url), "utf8");
const privateClub = readFileSync(new URL("../examples/private-club/app.slop", import.meta.url), "utf8");

/** Independent oracle: every top-level `<kind> <Name>` line of the fixture. */
function expectedDeclarationIds(source: string): string[] {
  return source
    .split("\n")
    .flatMap((line) => {
      const match = /^(extern )?([a-zA-Z]+) ([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
      if (!match || match[2] === "app") return [];
      return [`${match[2]}:${match[3]}`];
    });
}

function flatten(nodes: WorkspaceUiNode[]): WorkspaceUiNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

describe("buildWorkspaceModel declarations", () => {
  it.each([
    ["restaurant", restaurant],
    ["private-club", privateClub],
  ])("lists every declaration kind of the %s example with grammar-derived kinds", (_name, source) => {
    const model = buildWorkspaceModel(source);
    expect(model.diagnostics).toEqual([]);
    expect(model.declarations.map((declaration) => declaration.id)).toEqual(expectedDeclarationIds(source));
    for (const declaration of model.declarations) {
      expect(source.slice(declaration.span.start, declaration.span.end)).toBe(declaration.source);
      expect(source.slice(declaration.nameSpan.start, declaration.nameSpan.end)).toBe(declaration.name);
      expect(declaration.source.startsWith(declaration.extern ? "extern " : declaration.kind)).toBe(true);
      expect(declaration.span.line).toBe(source.slice(0, declaration.span.start).split("\n").length);
      if (declaration.hasAuthoredIdentity) {
        expect(source.slice(declaration.identitySpan!.start, declaration.identitySpan!.end)).toBe(JSON.stringify(declaration.stableId));
      } else {
        expect(declaration.identitySpan).toBeUndefined();
      }
    }
  });

  it("derives categories, stable ids, and scalar properties from the AST", () => {
    const model = buildWorkspaceModel(restaurant);
    expect(model.app).toEqual({ name: "Bistro", stableId: "app.bistro" });
    const byId = new Map(model.declarations.map((declaration) => [declaration.id, declaration]));
    expect(byId.get("component:RestaurantToggle")).toMatchObject({
      stableId: "component.restaurant.toggle",
      hasAuthoredIdentity: true,
      category: "interface",
      extern: false,
      properties: { slots: ["context"], variants: ["compact"], emittedEvents: ["RestaurantActiveChanged"] },
    });
    expect(byId.get("designToken:ContentForeground")).toMatchObject({
      stableId: "design-token.content-foreground",
      hasAuthoredIdentity: false,
      category: "interface",
      properties: { role: "content.foreground", category: "color" },
    });
    expect(byId.get("persistence:PrimaryStore")).toMatchObject({
      category: "data",
      properties: { entities: ["Restaurant", "RestaurantGroup"] },
    });
    expect(byId.get("target:Production")).toMatchObject({
      kind: "target",
      stableId: "target.production",
      category: "runtime",
      properties: { persistence: "PrimaryStore", dialect: "postgres", deployment: "ProductionRuntime" },
    });
    expect(byId.get("query:SearchRestaurants")?.category).toBe("behavior");
    expect(byId.get("role:RestaurantAdmin")?.category).toBe("security");
    expect(byId.get("deployment:ProductionRuntime")?.category).toBe("runtime");
    expect(byId.get("shellLayout:MainShell")).toMatchObject({ kind: "shellLayout", stableId: "layout.main-shell", category: "interface" });
    expect(byId.get("blobAdapter:LocalMedia")?.properties).toMatchObject({ protocol: "s3", endpointConfigurationKey: "S3_ENDPOINT", pathStyle: "enabled" });
  });

  it("handles the private-club single-line designTokens, design systems, and four targets", () => {
    const model = buildWorkspaceModel(privateClub);
    const byId = new Map(model.declarations.map((declaration) => [declaration.id, declaration]));
    expect(model.declarations.filter((declaration) => declaration.kind === "designToken")).toHaveLength(22);
    expect(byId.get("designToken:ContentForeground")).toMatchObject({
      stableId: "design-token.content-foreground",
      properties: { role: "content.foreground", category: "color" },
      span: { line: 86, column: 1 },
    });
    expect(byId.get("designToken:ContentForeground")?.source).toBe('designToken ContentForeground { role "content.foreground" category color light "#17231e" dark "#f7f3e9" }');
    expect(byId.get("designSystem:AlderWeb")).toMatchObject({
      stableId: "design-system.club.web",
      properties: { template: "shadcn", assets: ["AlderMark"], modes: ["light", "dark"], defaultMode: "light" },
    });
    expect(byId.get("designSystem:AlderWeb")?.properties.tokens).toContain("ContentForeground");
    expect(model.declarations.filter((declaration) => declaration.kind === "target").map((declaration) => declaration.name)).toEqual(["Local", "Expo", "PostgresReact", "PostgresExpo"]);
  });

  it("flattens module declarations and marks extern declarations", () => {
    const model = buildWorkspaceModel(`app Modular
module Billing {
  entity Invoice { total: integer required }
}
extern function Round(value: decimal): integer purity pure determinism deterministic
capability Manage
`);
    expect(model.diagnostics).toEqual([]);
    expect(model.declarations.map((declaration) => [declaration.id, declaration.stableId, declaration.extern])).toEqual([
      ["entity:Invoice", "entity.invoice", false],
      ["function:Round", "extern-function.round", true],
      ["capability:Manage", "capability.manage", false],
    ]);
    expect(model.declarations[1]?.category).toBe("behavior");
  });
});

describe("buildWorkspaceModel ui trees", () => {
  it("walks component render trees with dot paths, kinds, scalar properties, and derived ids", () => {
    const model = buildWorkspaceModel(restaurant);
    const component = model.declarations.find((declaration) => declaration.id === "component:RestaurantToggle")!;
    const nodes = flatten(component.ui);
    expect(nodes.map((node) => [node.kind, node.path])).toEqual([
      ["stack", "renderTree.0"],
      ["text", "renderTree.0.children.0"],
      ["slot", "renderTree.0.children.1"],
      ["text", "renderTree.0.children.1.fallback.0"],
      ["when", "renderTree.0.children.2"],
      ["text", "renderTree.0.children.2.children.0"],
      ["text", "renderTree.0.children.3"],
      ["when", "renderTree.0.children.4"],
      ["button", "renderTree.0.children.4.children.0"],
    ]);
    expect(nodes[0]).toMatchObject({
      stableId: "component.restaurant.toggle#renderTree.0",
      properties: { direction: "horizontal", gap: 8, padding: 4, alignment: "center" },
    });
    expect(nodes[1]?.properties).toEqual({ text: 'restaurant.name + " restaurant"' });
    expect(nodes[2]?.properties).toEqual({ name: "context" });
    expect(nodes[8]?.properties).toMatchObject({ label: "Toggle active" });
    for (const node of nodes) {
      expect(restaurant.slice(node.span.start, node.span.end).startsWith(node.kind)).toBe(true);
    }
    const view = model.declarations.find((declaration) => declaration.id === "view:RestaurantList")!;
    expect(flatten(view.ui).map((node) => [node.kind, node.path])).toEqual([
      ["scroll", "renderTree.0"],
      ["repeat", "renderTree.0.children.0"],
      ["instance", "renderTree.0.children.0.children.0"],
      ["text", "renderTree.0.children.0.children.0.slotFills.0.children.0"],
    ]);
    expect(flatten(view.ui)[2]?.properties).toMatchObject({ component: "RestaurantToggle", name: "restaurantToggle", variants: "compact" });
  });

  it("prefers authored render identities and exposes appearance scalars", () => {
    const model = buildWorkspaceModel(privateClub);
    const navigation = model.declarations.find((declaration) => declaration.id === "component:ClubNavigation")!;
    const nodes = flatten(navigation.ui);
    expect(nodes[0]).toMatchObject({ stableId: "ui.club.navigation", kind: "stack", path: "renderTree.0", properties: { style: "navigation", gap: 12 } });
    const name = nodes.find((node) => node.stableId === "ui.club.navigation-name")!;
    expect(name).toMatchObject({
      kind: "text",
      path: "renderTree.0.children.0.children.1",
      properties: { text: '"Alder Club"', style: "nav-name", emphasis: "high" },
    });
    const admin = nodes.find((node) => node.stableId === "ui.club.navigation-admin")!;
    expect(admin).toMatchObject({ kind: "button", path: "renderTree.0.children.1.children.7.children.0", properties: { label: "Admin", handler: "navigate admin" } });
    const form = flatten(model.declarations.find((declaration) => declaration.id === "view:MembershipApplicationForm")!.ui).find((node) => node.kind === "form")!;
    expect(form).toMatchObject({ stableId: "ui.membership-application.form", properties: { name: "SubmitMembershipApplicationForm", action: "ApplyForClubMembership", title: "Your application", style: "card" } });
  });
});

describe("buildWorkspaceModel references, targets, roles, and principals", () => {
  it("records cross references with the grammar property as kind", () => {
    const model = buildWorkspaceModel(restaurant);
    const find = (from: string, to: string) => model.references.find((reference) => reference.from === from && reference.to === to);
    expect(find("deployment:ProductionRuntime", "cacheAdapter:ProductionRestaurantCache")?.kind).toBe("adapter");
    expect(find("policy:RestaurantAdminsCanManage", "mutation:SetRestaurantActive")?.kind).toBe("resources");
    expect(find("target:Production", "persistence:PrimaryStore")?.kind).toBe("persistence");
    expect(find("view:RestaurantList", "component:RestaurantToggle")?.kind).toBe("component");
    expect(find("searchIndex:RestaurantSearchProjection", "event:RestaurantActiveChanged")?.kind).toBe("refreshEvents");
    for (const reference of model.references) {
      const target = model.declarations.find((declaration) => declaration.id === reference.to)!;
      expect(restaurant.slice(reference.span.start, reference.span.end)).toBe(target.name);
      expect(reference.from).not.toBe(reference.to);
    }
  });

  it("merges build target profiles with deployment bindings and adapter environment keys", () => {
    const model = buildWorkspaceModel(restaurant);
    expect(model.targets).toHaveLength(2);
    const production = model.targets.find((target) => target.name === "Production")!;
    expect(production).toMatchObject({
      id: "target:Production",
      stableId: "target.production",
      persistenceId: "persistence.primary",
      dialect: "postgres",
      deploymentId: "deployment.production-runtime",
      environment: "production",
    });
    expect(production.bindings.map((binding) => binding.kind)).toEqual(["integration", "blob", "cache", "keyValue", "search", "embedding", "vector"]);
    expect(production.bindings).toEqual(expect.arrayContaining([
      { kind: "integration", adapterId: "integration:NotificationGateway", environmentKeys: ["NOTIFICATION_ENDPOINT"] },
      { kind: "blob", adapterId: "blobAdapter:ProductionMedia", environmentKeys: ["S3_REGION", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"] },
      { kind: "search", adapterId: "searchAdapter:ProductionRestaurantSearch", environmentKeys: ["OPENSEARCH_URL", "OPENSEARCH_USERNAME", "OPENSEARCH_PASSWORD"] },
      { kind: "embedding", adapterId: "embeddingProvider:ProductionRestaurantEmbeddings", environmentKeys: ["EMBEDDING_URL", "EMBEDDING_API_KEY"] },
    ]));
    const local = model.targets.find((target) => target.name === "Local")!;
    expect(local).toMatchObject({ dialect: "sqlite", environment: "local" });
    expect(local.bindings.find((binding) => binding.kind === "blob")?.environmentKeys).toContain("S3_ENDPOINT");
  });

  it("covers the private-club renderer, host, template, and design-system targets", () => {
    const model = buildWorkspaceModel(privateClub);
    expect(model.targets.map((target) => [target.name, target.dialect, target.renderer, target.host, target.template, target.designSystemId, target.environment])).toEqual([
      ["Local", "sqlite", "react-dom", "local-node", "shadcn", "design-system.club.web", "local"],
      ["Expo", "sqlite", "expo-native", "local-node-api", "expo-native", "design-system.club.native", "local"],
      ["PostgresReact", "postgres", "react-dom", "local-node", "shadcn", "design-system.club.web", "production"],
      ["PostgresExpo", "postgres", "expo-native", "local-node-api", "expo-native", "design-system.club.native", "production"],
    ]);
    expect(model.targets[0]?.bindings).toEqual([
      { kind: "integration", adapterId: "integration:PaymentGateway", environmentKeys: ["PAYMENT_GATEWAY_ENDPOINT"] },
      { kind: "integration", adapterId: "integration:MemberMessaging", environmentKeys: ["MEMBER_MESSAGING_ENDPOINT"] },
    ]);
  });

  it("lists roles with grants and principals with typed claims", () => {
    const model = buildWorkspaceModel(restaurant);
    expect(model.roles).toEqual([{ id: "role:RestaurantAdmin", stableId: "role.restaurant-admin", name: "RestaurantAdmin", grants: ["ManageRestaurants"] }]);
    expect(model.principals).toEqual([{
      id: "identity:User",
      name: "User",
      claims: [{ name: "email", type: "string", many: false }, { name: "roles", type: "string", many: true }],
    }]);
    const club = buildWorkspaceModel(privateClub);
    expect(club.roles).toHaveLength(6);
    expect(club.roles.find((role) => role.name === "ClubAdministrator")?.grants.length).toBeGreaterThan(1);
  });
});

describe("buildWorkspaceModel diagnostics", () => {
  it("returns a partial model plus syntax diagnostics instead of throwing", () => {
    const model = buildWorkspaceModel(`app Broken
entity Restaurant identity "entity.restaurant" {
  name: string required
}
query Places {
  from Restaurant
  select
}
view Later { title "Later" data Places }
`);
    expect(model.app).toEqual({ name: "Broken", stableId: "app.broken" });
    expect(model.declarations.map((declaration) => declaration.id)).toContain("entity:Restaurant");
    expect(model.diagnostics.length).toBeGreaterThan(0);
    expect(model.diagnostics[0]).toMatchObject({ code: "PARSER_ERROR", line: expect.any(Number), column: expect.any(Number) });
    expect(() => buildWorkspaceModel("")).not.toThrow();
    expect(buildWorkspaceModel("").declarations).toEqual([]);
    expect(buildWorkspaceModel("app Only").app?.stableId).toBe("app.only");
  });
});
