// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { compile } from "@slopmissle/dsl";
import type { ApplicationIr } from "@slopmissle/ir";
import { lowerToUi } from "@slopmissle/ui";
import { createRuntimeActionStateStore, createRuntimeReactiveViewModel } from "@slopmissle/runtime";
import { renderReactDomViewModelToString } from "@slopmissle/react-dom";
import { shadcnRendererTemplatePackage } from "@slopmissle/template-shadcn";
import { availableRoles, deriveFixtures, synthesizeValue, type PreviewPage } from "../apps/grammar-graph/src/preview-fixtures.js";
import { previewTemplateCss, resolvePreviewTemplate, shadcnPreviewTemplatePackage, themeVariablesCss } from "../apps/grammar-graph/src/preview-template.js";

const restaurantSource = readFileSync("examples/restaurant/app.slop", "utf8");
const clubSource = readFileSync("examples/private-club/app.slop", "utf8");
const restaurant = compile(restaurantSource);
const club = compile(clubSource);
const restaurantUi = lowerToUi(restaurant);
const clubUi = lowerToUi(club);
const emphasisRule = /\[data-slopmissle-emphasis="high"\]\s*\{\s*font-weight:\s*800;?\s*\}/;

function boundViews(application: ApplicationIr): Array<{ id: string; name: string }> {
  return application.nodes.flatMap((node) =>
    node.kind === "view" && application.edges.some((edge) => edge.kind === "binds" && edge.from === node.id) ? [{ id: node.id, name: node.name }] : []);
}

function renderView(application: ApplicationIr, ui: ReturnType<typeof lowerToUi>, viewName: string, role: string): string {
  const template = resolvePreviewTemplate({ application, ui });
  const fixtures = deriveFixtures(application, { role, seed: 7 });
  const surface = ui.surfaces.find((candidate) => candidate.kind === "view" && candidate.name === viewName)!;
  const components = Object.fromEntries(ui.surfaces.filter((candidate) => candidate.kind === "component").map((candidate) => [candidate.id, candidate.nodes]));
  const roots: Record<string, unknown> = {};
  for (const root of surface.roots) {
    if (root.source === "data") roots[root.name] = fixtures.surfaces[surface.id];
    else if (root.source === "session") roots[root.name] = fixtures.session;
    else roots[root.name] = {};
  }
  const model = createRuntimeReactiveViewModel(surface.nodes, { roots, components, actionState: createRuntimeActionStateStore() });
  const theme = ui.themes[0]!;
  const result = renderReactDomViewModelToString(
    model,
    { surfaceId: surface.id, surfaceName: surface.name, capabilities: ui.capabilities },
    { package_: template.package_, theme, mode: template.defaultMode, catalog: template.catalog },
  );
  model.dispose();
  return result.html;
}

describe("studio preview template resolution", () => {
  it("falls back to the semantic reference template for the restaurant example, with parity emphasis rules", () => {
    const template = resolvePreviewTemplate({ application: restaurant, ui: restaurantUi });
    expect(template.source).toBe("fallback");
    expect(template.templateId).toBe("semantic-reference");
    expect(template.approximated).toBe(false);
    expect(template.package_.styleTemplate.id).toContain("slopmissle-editor-preview");
    const css = previewTemplateCss(template, restaurantUi, restaurantUi.themes[0]!, "light");
    expect(css).toMatch(emphasisRule);
    expect(css).toContain('[data-slopmissle-emphasis="low"]');
    expect(css).toContain("--slopmissle-layout-spacing:12px");
    expect(css).toContain("--slopmissle-content-foreground:#18181b");
    expect(previewTemplateCss(template, restaurantUi, restaurantUi.themes[0]!, "dark")).toContain("--slopmissle-content-foreground:#fafafa");
  });

  it("resolves the shadcn design system for the private club and injects the generated project stylesheet", () => {
    const template = resolvePreviewTemplate({ application: club, ui: clubUi });
    expect(template.source).toBe("design-system");
    expect(template.templateId).toBe("shadcn");
    expect(template.designSystem?.id).toBe("design-system.club.web");
    expect(template.approximated).toBe(false);
    expect(template.modes).toEqual(["light", "dark"]);
    expect(template.defaultMode).toBe("light");
    expect(Object.keys(template.catalog).sort()).toEqual(["Button", "Card", "CardTitle", "FormCard", "Input", "Label"]);
    const css = previewTemplateCss(template, clubUi, clubUi.themes[0]!, "light");
    expect(css).toMatch(emphasisRule);
    expect(css).toContain(".slopmissle-button-default");
    expect(css).not.toContain("@import");
    expect(css).toContain("--slopmissle-layout-spacing:16px");
    expect(css).toContain("--slopmissle-component-radius:20px");
    expect(css).toContain("--slopmissle-viewport-breakpoint-tablet:768");
    expect(css).toContain("Project-owned styles for AlderClub");
    const dark = previewTemplateCss(template, clubUi, clubUi.themes[0]!, "dark");
    expect(dark).toContain("--slopmissle-component-background:#1a211c");
    expect(dark).not.toBe(css);
    expect(themeVariablesCss(clubUi.themes[0]!, "light")).toBe(readFileSync("examples/private-club/generated/src/theme.generated.css", "utf8").trim());
  });

  it("mirrors the real shadcn renderer template package so the preview resolves styles like a generated app", () => {
    expect(shadcnPreviewTemplatePackage.styleTemplate).toEqual(shadcnRendererTemplatePackage.styleTemplate);
    expect(shadcnPreviewTemplatePackage.tokenRequirements).toEqual(shadcnRendererTemplatePackage.tokenRequirements);
    expect(shadcnPreviewTemplatePackage.catalog).toEqual(shadcnRendererTemplatePackage.catalog);
    expect(shadcnPreviewTemplatePackage.id).toBe(shadcnRendererTemplatePackage.id);
  });

  it("approximates expo-native design systems with the DOM template and says so", () => {
    const template = resolvePreviewTemplate({ application: club, ui: clubUi, designSystemId: "design-system.club.native" });
    expect(template.designSystem?.id).toBe("design-system.club.native");
    expect(template.requestedTemplate).toBe("expo-native");
    expect(template.templateId).toBe("shadcn");
    expect(template.approximated).toBe(true);
    expect(template.note).toContain("Expo preview approximated");
    expect(resolvePreviewTemplate({ application: club, ui: clubUi, template: "expo-native" }).approximated).toBe(true);
    expect(resolvePreviewTemplate({ application: club, ui: clubUi, template: "shadcn" }).approximated).toBe(false);
  });

  it("falls back when no application IR or an unknown template is supplied", () => {
    expect(resolvePreviewTemplate({ ui: clubUi }).source).toBe("fallback");
    const unknown = { ...club, nodes: club.nodes.map((node) => node.kind === "designSystem" ? { ...node, template: "custom-kit" } : node) } as ApplicationIr;
    const template = resolvePreviewTemplate({ application: unknown, ui: clubUi });
    expect(template.templateId).toBe("semantic-reference");
    expect(template.approximated).toBe(true);
    expect(template.note).toContain("custom-kit");
    expect(previewTemplateCss(template, clubUi, clubUi.themes[0]!, "light")).toMatch(emphasisRule);
  });
});

describe("studio preview fixtures", () => {
  it("lists roles from the role declarations of both examples", () => {
    expect(availableRoles(restaurant)).toEqual(["RestaurantAdmin"]);
    expect(availableRoles(club)).toEqual(["ClubMember", "ClubApplicant", "MembershipManager", "FinanceOfficer", "EventsManager", "ClubAdministrator"]);
    expect(availableRoles(undefined)).toEqual([]);
  });

  it.each([
    ["restaurant", restaurant, "RestaurantAdmin"],
    ["private club", club, "ClubAdministrator"],
  ])("derives a value for every query bound by any %s view", (_name, application, role) => {
    const fixtures = deriveFixtures(application, { role, seed: 3 });
    const views = boundViews(application);
    expect(views.length).toBeGreaterThan(0);
    for (const view of views) {
      const page = fixtures.surfaces[view.id] as PreviewPage;
      expect(page, view.name).toBeDefined();
      expect(fixtures.surfaces[view.name]).toBe(page);
      expect(page.items.length).toBeGreaterThan(0);
      expect(page.pageInfo).toEqual({ limit: expect.any(Number), offset: 0, hasMore: false });
      expect(page.total).toBe(page.items.length);
    }
    expect(fixtures.roles).toEqual(availableRoles(application));
    expect(fixtures.role).toBe(role);
    expect(fixtures.data).toBe(fixtures.surfaces[views[0]!.id]);
    expect(fixtures.session.principal).toMatchObject({ id: `preview-${role.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase()}`, roles: [role] });
    expect(fixtures.session.principal?.email).toMatch(/^[a-z-]+@example\.com$/);
    const queryNames = new Set(application.nodes.flatMap((node) => node.kind === "query" ? [node.name] : []));
    for (const key of Object.keys(fixtures.queries)) expect(queryNames.has(key) || key.startsWith("query."), key).toBe(true);
  });

  it("shapes items from the declared page result type with readable, typed field values", () => {
    const fixtures = deriveFixtures(club, { role: "ClubMember", seed: 11 });
    const members = fixtures.queries.ListMemberAccounts as PreviewPage;
    expect(members.pageInfo.limit).toBe(50);
    for (const item of members.items) {
      expect(typeof item.id).toBe("string");
      expect(item.email).toMatch(/@example\.com$/);
      expect(item.memberName).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
      expect(Number.isInteger(item.balanceCents)).toBe(true);
      expect(typeof item.autoPay).toBe("boolean");
    }
    const events = fixtures.queries.ListClubEvents as PreviewPage;
    expect(events.pageInfo.limit).toBe(30);
    for (const item of events.items) expect(String(item.startsAt)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const restaurants = deriveFixtures(restaurant, { role: "RestaurantAdmin" }).queries.SearchRestaurants as PreviewPage;
    expect(restaurants.pageInfo.limit).toBe(20);
    for (const item of restaurants.items) {
      expect(typeof item.name).toBe("string");
      expect(Number.isInteger(item.capacity)).toBe(true);
      expect(typeof item.active).toBe("boolean");
      expect(Number.isInteger(item.groupCount)).toBe(true);
    }
  });

  it("is deterministic for a seed and varies across seeds and roles", () => {
    const first = deriveFixtures(club, { role: "FinanceOfficer", seed: 42 });
    const second = deriveFixtures(club, { role: "FinanceOfficer", seed: 42 });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(JSON.stringify(deriveFixtures(club, { role: "FinanceOfficer", seed: 43 }).queries)).not.toBe(JSON.stringify(first.queries));
    expect(deriveFixtures(club, { role: "ClubMember", seed: 42 }).session.principal?.roles).toEqual(["ClubMember"]);
    expect(deriveFixtures(club, { role: "anonymous", seed: 42 }).session).toEqual({});
  });

  it("synthesizes every field type deterministically", () => {
    const nodes = new Map(restaurant.nodes.map((node) => [node.id, node]));
    const type = nodes.get("type.restaurant-metadata");
    expect(type?.kind).toBe("type");
    const next = () => 0.5;
    const value = synthesizeValue((type as { value: Parameters<typeof synthesizeValue>[0] }).value, "metadata", { next, index: 0, nodes, depth: 0 }) as Record<string, unknown>;
    expect(value.tags).toEqual([expect.any(String), expect.any(String)]);
    expect(typeof value.note).toBe("string");
    expect(value.group).toBe("restaurant-group-1");
    expect(typeof value.status).toBe("string");
    expect(synthesizeValue({ kind: "optional", value: { kind: "primitive", name: "string" } }, "note", { next, index: 2, nodes, depth: 0 })).toBeNull();
    expect(synthesizeValue({ kind: "primitive", name: "date" }, "dueAt", { next, index: 0, nodes, depth: 0 })).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(synthesizeValue({ kind: "primitive", name: "decimal" }, "price", { next, index: 0, nodes, depth: 0 })).toBeTypeOf("number");
    expect(synthesizeValue({ kind: "literal", value: "fixed" }, "x", { next, index: 0, nodes, depth: 0 })).toBe("fixed");
    expect(synthesizeValue({ kind: "union", members: [{ kind: "primitive", name: "boolean" }, { kind: "primitive", name: "string" }] }, "flag", { next, index: 0, nodes, depth: 0 })).toBeTypeOf("boolean");
  });
});

describe("studio preview rendering with derived fixtures", () => {
  it("renders the private club review view with shadcn styles and emphasis attributes from the source", () => {
    expect(clubSource).toContain("emphasis high");
    const html = renderView(club, clubUi, "MembershipApplicationReview", "ClubAdministrator");
    expect(html).toContain('data-slopmissle-emphasis="high"');
    expect(html).toContain('data-slopmissle-template="shadcn.styles"');
    expect(html).toMatch(/@example\.com/);
  });

  it("renders the restaurant view with derived fixtures and emphasis when the source declares it", () => {
    const source = restaurantSource.replace('text restaurant.name + " restaurant"', 'text restaurant.name + " restaurant" identity "ui.restaurant.name" style "item-title" emphasis high');
    expect(source).not.toBe(restaurantSource);
    const application = compile(source);
    const ui = lowerToUi(application);
    const html = renderView(application, ui, "RestaurantList", "RestaurantAdmin");
    expect(html).toContain('data-slopmissle-emphasis="high"');
    expect(html).toMatch(/data-slopmissle-style-id="ui\.restaurant\.name"[^>]*data-slopmissle-emphasis="high"/);
    expect(html).toContain(" restaurant");
    expect(renderView(restaurant, restaurantUi, "RestaurantList", "RestaurantAdmin")).toContain('data-slopmissle-template="slopmissle-editor-preview');
  });
});

describe("studio preview iframe protocol with application IR", () => {
  const mount = vi.fn();
  beforeEach(() => {
    vi.resetModules();
    mount.mockClear();
    vi.doMock("@slopmissle/react-dom", () => ({ mountReactDomRenderer: (...args: unknown[]) => { mount(...args); return { dispose() {} }; } }));
    document.open(); document.write(readFileSync("apps/grammar-graph/preview.html", "utf8")); document.close();
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { callback(0); return 1; });
    HTMLElement.prototype.scrollIntoView = vi.fn();
  });

  const update = (data: Record<string, unknown>) => window.dispatchEvent(new MessageEvent("message", {
    source: window, origin: window.location.origin, data: { protocol: 1, source: "slopmissle-editor", kind: "update", ...data },
  }));

  it("derives fixtures, injects the design-system stylesheet, stamps the document, and reports the template", async () => {
    const posted = vi.spyOn(window, "postMessage").mockImplementation(() => undefined);
    await import("../apps/grammar-graph/src/preview.js");
    update({ ui: clubUi, application: club, role: "ClubAdministrator", seed: 5, theme: "dark", viewport: "phone", surfaceId: "MemberDirectory" });
    expect(mount).toHaveBeenCalledOnce();
    const [model, plan, , , options] = mount.mock.calls[0]! as [{ snapshot: { tree: unknown[] } }, { surfaceName: string }, unknown, unknown, { package_: { id: string }; mode: string; catalog: Record<string, unknown> }];
    expect(plan.surfaceName).toBe("MemberDirectory");
    expect(options.package_.id).toBe("shadcn");
    expect(options.mode).toBe("dark");
    expect(Object.keys(options.catalog)).toContain("Button");
    expect(JSON.stringify(model.snapshot.tree)).toContain("@example.com");
    const css = document.getElementById("slopmissle-preview-template")?.textContent ?? "";
    expect(css).toMatch(emphasisRule);
    expect(css).toContain("--slopmissle-component-background:#1a211c");
    expect(document.documentElement.dataset).toMatchObject({ slopmissleTemplate: "shadcn", slopmissleTemplateSource: "design-system", slopmissleDesignSystem: "design-system.club.web", slopmissleMode: "dark", slopmissleViewport: "phone" });
    expect(document.querySelector(".preview-template-badge")).toBeNull();
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({
      kind: "ready", role: "ClubAdministrator", fixturesDerived: true,
      template: expect.objectContaining({ id: "shadcn", source: "design-system", approximated: false, designSystemId: "design-system.club.web" }),
    }), window.location.origin);

    update({ ui: clubUi, application: club, designSystemId: "design-system.club.native", role: "anonymous", mode: "light" });
    expect(document.querySelector(".preview-template-badge")?.textContent).toBe("Expo preview approximated");
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ kind: "ready", template: expect.objectContaining({ approximated: true, requestedTemplate: "expo-native" }) }), window.location.origin);

    update({ ui: restaurantUi, application: restaurant, role: "RestaurantAdmin", mode: "light" });
    expect(document.documentElement.dataset.slopmissleTemplateSource).toBe("fallback");
    expect(document.documentElement.dataset.slopmissleDesignSystem).toBeUndefined();
    expect(document.querySelector(".preview-template-badge")).toBeNull();
    expect(document.getElementById("slopmissle-preview-template")?.textContent).toMatch(emphasisRule);

    update({ ui: restaurantUi, application: restaurant, state: "empty" });
    expect(mount).toHaveBeenCalledTimes(4);
    update({ ui: restaurantUi, fixtures: { data: { items: [] } }, state: "loading" });
    expect(document.querySelector(".boundary-loading")).not.toBeNull();
    update({ ui: restaurantUi });
    expect(posted).toHaveBeenCalledWith(expect.objectContaining({ kind: "runtime-error", message: "Preview fixtures must be an object" }), window.location.origin);
    expect(mount).toHaveBeenCalledTimes(4);
  });
});
