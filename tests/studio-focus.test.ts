// @vitest-environment jsdom
/**
 * Focus routing, the permission matrix, and the surfaces they route to.
 *
 * The bug under test: clicking a Move, Rule, Thing or token dispatched a
 * selection and nothing visible happened, because the cell detail only ever
 * rendered the expanded column of the currently open flow. A click must always
 * produce something.
 *
 * These run against the real examples through `buildWorkspaceModel` and
 * `decompose`, not fixtures, because the whole claim is that every declaration
 * a real application contains routes somewhere.
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { buildWorkspaceModel, type WorkspaceDeclaration, type WorkspaceModel } from "@slopmissle/dsl";
import { decompose, familyOf, type FlowDecomposition } from "../apps/grammar-graph/src/flow-model.js";
import { focusFor, permissionMatrix, type FocusTarget } from "../apps/grammar-graph/src/focus.js";
import { mountDetailSurface, parseTokenValues } from "../apps/grammar-graph/src/detail-surface.js";
import { mountCellDetail } from "../apps/grammar-graph/src/cell-detail.js";
import { createStore, initialState, type StudioStore } from "../apps/grammar-graph/src/store.js";
import type { Proposer } from "../apps/grammar-graph/src/proposals.js";
import { anonymousSubject } from "../apps/grammar-graph/src/safety.js";

// ---------------------------------------------------------------------------
// Real models
// ---------------------------------------------------------------------------

function example(name: string): string {
  return readFileSync(`examples/${name}/app.slop`, "utf8");
}

interface Fixture {
  name: string;
  source: string;
  model: WorkspaceModel;
  decomposition: FlowDecomposition;
}

function load(name: string, source = example(name)): Fixture {
  const model = buildWorkspaceModel(source);
  return { name, source, model, decomposition: decompose(model) };
}

const club = load("private-club");
const restaurant = load("restaurant");
const fixtures = [club, restaurant];

function firstOfKind(fixture: Fixture, kind: string): WorkspaceDeclaration {
  const found = fixture.model.declarations.find((declaration) => declaration.kind === kind);
  if (!found) throw new Error(`${fixture.name} has no ${kind}`);
  return found;
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

describe("focusFor", () => {
  for (const fixture of fixtures) {
    it(`routes every declaration in ${fixture.name} without throwing`, () => {
      expect(fixture.model.declarations.length).toBeGreaterThan(20);
      for (const declaration of fixture.model.declarations) {
        const target = (): FocusTarget => focusFor(declaration.id, fixture.model, fixture.decomposition);
        expect(target).not.toThrow();
        const routed = target();
        expect(routed).toBeDefined();
        expect(routed.stableId).toBe(declaration.stableId);
        // Routing by stable id must agree with routing by declaration id.
        expect(focusFor(declaration.stableId, fixture.model, fixture.decomposition)).toEqual(routed);
      }
    });
  }

  it("routes a role to the permission matrix", () => {
    const role = firstOfKind(club, "role");
    const target = focusFor(role.id, club.model, club.decomposition);
    expect(target).toEqual({ kind: "matrix", stableId: role.stableId, subjectKind: "role" });
  });

  it("routes a capability and a policy to the matrix too", () => {
    expect(focusFor(firstOfKind(club, "capability").id, club.model, club.decomposition).kind).toBe("matrix");
    expect(focusFor(firstOfKind(club, "policy").id, club.model, club.decomposition)).toMatchObject({
      kind: "matrix",
      subjectKind: "policy",
    });
  });

  it("routes an entity to the schema", () => {
    const entity = firstOfKind(club, "entity");
    expect(focusFor(entity.id, club.model, club.decomposition)).toEqual({ kind: "schema", stableId: entity.stableId });
  });

  it("routes a designToken to the swatches", () => {
    const token = firstOfKind(club, "designToken");
    expect(focusFor(token.id, club.model, club.decomposition)).toEqual({ kind: "tokens", stableId: token.stableId });
  });

  it("routes an adapter to the config form", () => {
    const adapter = firstOfKind(restaurant, "blobAdapter");
    expect(focusFor(adapter.id, restaurant.model, restaurant.decomposition)).toEqual({
      kind: "config",
      stableId: adapter.stableId,
    });
  });

  it("routes a mutation to its owning flow with the changes column expanded", () => {
    const inFlow = new Set(club.decomposition.flows.flatMap((flow) => flow.members.map((member) => member.id)));
    const mutation = club.model.declarations.find((entry) => entry.kind === "mutation" && inFlow.has(entry.id));
    expect(mutation).toBeDefined();
    const target = focusFor(mutation!.id, club.model, club.decomposition);
    expect(target.kind).toBe("flow");
    expect(target).toMatchObject({ column: "changes", stableId: mutation!.stableId });
  });

  it("falls back to source for an id with no declaration behind it", () => {
    expect(focusFor("nothing.at.all", club.model, club.decomposition)).toEqual({
      kind: "source",
      stableId: "nothing.at.all",
    });
  });

  it("never routes a Thing, Look or Plumbing declaration to a dead end", () => {
    for (const fixture of fixtures) {
      for (const declaration of fixture.model.declarations) {
        const family = familyOf(declaration.kind);
        const target = focusFor(declaration.id, fixture.model, fixture.decomposition);
        if (family === "things") expect(target.kind).toBe("schema");
        if (family === "look") expect(target.kind).toBe("tokens");
        if (family === "plumbing") expect(target.kind).toBe("config");
      }
    }
  });
});

// ---------------------------------------------------------------------------
// The matrix
// ---------------------------------------------------------------------------

describe("permissionMatrix", () => {
  const matrix = permissionMatrix(club.model);

  it("covers every role plus anonymous against every authorizable operation", () => {
    const roles = club.model.roles.map((role) => role.name);
    expect(matrix.subjects).toContain(anonymousSubject);
    for (const role of roles) expect(matrix.subjects).toContain(role);
    const operations = club.model.declarations.filter((entry) => entry.kind === "query" || entry.kind === "mutation");
    expect(matrix.operations).toHaveLength(operations.length);
    expect(matrix.cells).toHaveLength(matrix.subjects.length * matrix.operations.length);
  });

  it("resolves capabilities through roles", () => {
    // ClubMember is granted ViewMemberPortal, which ListClubEvents requires.
    const operation = club.model.declarations.find((entry) => entry.name === "ListClubEvents");
    const cell = matrix.cells.find((entry) => entry.subject === "ClubMember" && entry.operation === operation?.id);
    expect(cell?.allowed).toBe(true);
    expect(cell?.via).toContain("ViewMemberPortal");
  });

  it("explains every decision, naming the deciding capability or policy", () => {
    for (const cell of matrix.cells) {
      expect(cell.via.length).toBeGreaterThan(0);
      if (!cell.allowed) continue;
      const operation = matrix.operations.find((entry) => entry.id === cell.operation);
      const declaration = club.model.declarations.find((entry) => entry.id === cell.operation);
      const required = declaration?.properties["capabilities"];
      const names = Array.isArray(required) ? required : [];
      // Either an ungated operation, a capability the role holds, or a policy.
      const namesCapability = names.some((capability) => cell.via.includes(capability));
      const namesPolicy = /^policy \w+/.test(cell.via);
      expect(namesCapability || namesPolicy || cell.via.startsWith("ungated")).toBe(true);
      expect(operation).toBeDefined();
    }
  });

  it("finds no public operation in private-club or restaurant", () => {
    // Both examples gate every query and mutation. This is the reassuring case,
    // and it is what makes the ungated case below meaningful.
    expect(matrix.publicOperations).toEqual([]);
    expect(permissionMatrix(restaurant.model).publicOperations).toEqual([]);
  });

  it("marks an ungated operation reachable by anonymous and lists it as public", () => {
    // The same real application with one `requires` line taken off.
    const index = club.source.indexOf("query ListClubEvents");
    expect(index).toBeGreaterThan(-1);
    const head = club.source.slice(0, index);
    const tail = club.source.slice(index).replace("  requires ViewMemberPortal\n", "");
    const opened = load("private-club", head + tail);

    const operation = opened.model.declarations.find((entry) => entry.name === "ListClubEvents");
    expect(operation).toBeDefined();
    const openedMatrix = permissionMatrix(opened.model);
    expect(openedMatrix.publicOperations).toContain(operation!.id);

    const cell = openedMatrix.cells.find(
      (entry) => entry.subject === anonymousSubject && entry.operation === operation!.id,
    );
    expect(cell?.allowed).toBe(true);
    expect(cell?.via).toContain("ungated");

    // Everything else stays shut to the unauthenticated caller.
    const otherAnonymous = openedMatrix.cells.filter(
      (entry) => entry.subject === anonymousSubject && entry.operation !== operation!.id,
    );
    expect(otherAnonymous.every((entry) => !entry.allowed)).toBe(true);
    expect(otherAnonymous[0]?.via).toMatch(/^requires /);
  });
});

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

describe("mountDetailSurface", () => {
  let host: HTMLElement;

  beforeEach(() => {
    document.body.replaceChildren();
    host = document.createElement("div");
    document.body.append(host);
  });

  function mount(fixture: Fixture, theme: "light" | "dark" = "light") {
    return mountDetailSurface(host, {
      source: () => ({ model: fixture.model, theme, decomposition: fixture.decomposition }),
      styles: false,
    });
  }

  const cases: Array<[string, () => { fixture: Fixture; target: FocusTarget }]> = [
    ["matrix", () => ({ fixture: club, target: focusFor(firstOfKind(club, "role").id, club.model, club.decomposition) })],
    ["schema", () => ({ fixture: club, target: focusFor(firstOfKind(club, "entity").id, club.model, club.decomposition) })],
    ["tokens", () => ({ fixture: club, target: focusFor(firstOfKind(club, "designToken").id, club.model, club.decomposition) })],
    [
      "config",
      () => ({ fixture: restaurant, target: focusFor(firstOfKind(restaurant, "blobAdapter").id, restaurant.model, restaurant.decomposition) }),
    ],
    ["source", () => ({ fixture: club, target: { kind: "source", stableId: firstOfKind(club, "invariant").stableId } })],
    [
      "flow",
      () => {
        const flow = club.decomposition.flows[0];
        if (!flow?.members[0]) throw new Error("private-club decomposed to no flows");
        return { fixture: club, target: { kind: "flow", flowId: flow.id, column: flow.members[0].column, stableId: flow.members[0].stableId } };
      },
    ],
  ];

  for (const [kind, build] of cases) {
    it(`renders non-empty DOM for a ${kind} target`, () => {
      const { fixture, target } = build();
      expect(target.kind).toBe(kind);
      const surface = mount(fixture);
      surface.show(target);
      expect(host.querySelector(`.detail-surface[data-kind="${kind}"]`)).not.toBeNull();
      expect(host.querySelector(`.detail-${kind}`)).not.toBeNull();
      // Human label over the canonical keyword over the gloss, on every surface.
      expect(host.querySelector(".detail-human")?.textContent).toBeTruthy();
      expect(host.querySelector(".detail-keyword")?.textContent).toBeTruthy();
      expect(host.querySelector(".detail-gloss")?.textContent).toBeTruthy();
      expect((host.textContent ?? "").trim().length).toBeGreaterThan(20);
      surface.dispose();
    });
  }

  it("makes public operations impossible to miss, and says so when there are none", () => {
    const surface = mount(club);
    surface.show(focusFor(firstOfKind(club, "role").id, club.model, club.decomposition));
    const banner = host.querySelector(".detail-public");
    expect(banner?.classList.contains("is-closed")).toBe(true);
    expect(banner?.textContent).toContain("without signing in");

    const index = club.source.indexOf("query ListClubEvents");
    const opened = load("private-club", club.source.slice(0, index) + club.source.slice(index).replace("  requires ViewMemberPortal\n", ""));
    const openedSurface = mountDetailSurface(host, {
      source: () => ({ model: opened.model, decomposition: opened.decomposition }),
      styles: false,
    });
    openedSurface.show(focusFor(firstOfKind(opened, "role").id, opened.model, opened.decomposition));
    const loud = host.querySelector(".detail-public");
    expect(loud?.classList.contains("is-open")).toBe(true);
    expect(loud?.textContent).toContain("ListClubEvents");
    // The row itself is marked, not only the banner.
    const operation = opened.model.declarations.find((entry) => entry.name === "ListClubEvents");
    expect(host.querySelector(`tr[data-operation="${operation?.id}"]`)?.classList.contains("is-public")).toBe(true);
    openedSurface.dispose();
  });

  it("highlights the focused role as a column of the grid", () => {
    const role = firstOfKind(club, "role");
    const surface = mount(club);
    surface.show(focusFor(role.id, club.model, club.decomposition));
    const focused = host.querySelector("th.detail-grid-subject.is-focused");
    expect(focused?.textContent).toBe(role.name);
    surface.dispose();
  });

  it("shows an entity's fields, relations and the flows that use it", () => {
    const entity = club.model.declarations.find((declaration) => declaration.kind === "entity" && declaration.name === "MembershipAccount");
    expect(entity).toBeDefined();
    const surface = mount(club);
    surface.show(focusFor(entity!.id, club.model, club.decomposition));
    expect(host.querySelectorAll(".detail-field").length).toBeGreaterThan(0);
    expect(host.querySelectorAll(".detail-relation").length).toBeGreaterThan(0);
    expect(host.querySelector(".detail-schema")?.textContent).toContain("Used by");
    surface.dispose();
  });

  it("resolves token swatches for the current theme", () => {
    const token = club.model.declarations.find((declaration) => declaration.name === "ContentForeground");
    expect(token).toBeDefined();
    expect(parseTokenValues(token!.source)).toEqual({ light: "#17231e", dark: "#f7f3e9" });

    const light = mount(club, "light");
    light.show(focusFor(token!.id, club.model, club.decomposition));
    const lightSwatch = host.querySelector(`.detail-swatch[data-stable-id="${token!.stableId}"]`);
    expect(lightSwatch?.classList.contains("is-focused")).toBe(true);
    expect(lightSwatch?.querySelector(".detail-swatch-value")?.textContent).toBe("#17231e");
    light.dispose();

    const dark = mount(club, "dark");
    dark.show(focusFor(token!.id, club.model, club.decomposition));
    expect(host.querySelector(`.detail-swatch[data-stable-id="${token!.stableId}"] .detail-swatch-value`)?.textContent).toBe("#f7f3e9");
    dark.dispose();
  });

  it("lists the environment keys an adapter needs", () => {
    const adapter = restaurant.model.declarations.find((declaration) => declaration.name === "ProductionMedia");
    expect(adapter).toBeDefined();
    const surface = mount(restaurant);
    surface.show(focusFor(adapter!.id, restaurant.model, restaurant.decomposition));
    const keys = [...host.querySelectorAll(".detail-environment-key")].map((node) => node.textContent);
    expect(keys).toContain("S3_BUCKET");
    expect(host.querySelectorAll(".detail-form-field").length).toBeGreaterThan(0);
    surface.dispose();
  });

  it("shows identity and position on the source fallback", () => {
    const declaration = firstOfKind(club, "invariant");
    const surface = mount(club);
    surface.show({ kind: "source", stableId: declaration.stableId });
    const text = host.querySelector(".detail-source")?.textContent ?? "";
    expect(text).toContain(declaration.stableId);
    expect(text).toContain(`line ${declaration.span.line}`);
    expect(host.querySelector(".detail-source-code")?.textContent).toBe(declaration.source);
    surface.dispose();
  });

  it("empties on an undefined target", () => {
    const surface = mount(club);
    surface.show(focusFor(firstOfKind(club, "role").id, club.model, club.decomposition));
    surface.show(undefined);
    expect(host.querySelector(".detail-body")).toBeNull();
    expect(surface.target()).toBeUndefined();
    surface.dispose();
  });
});

// ---------------------------------------------------------------------------
// The dead click
// ---------------------------------------------------------------------------

describe("mountCellDetail falls back to the detail surface", () => {
  const proposer: Proposer = { propose: async () => false };
  let host: HTMLElement;
  let store: StudioStore;

  beforeEach(() => {
    document.body.replaceChildren();
    host = document.createElement("div");
    document.body.append(host);
    store = createStore({ ...initialState("private-club/app.slop"), source: club.source, model: club.model });
  });

  function mount() {
    return mountCellDetail(host, store, proposer, {
      flow: club.decomposition.flows[0],
      decomposition: () => club.decomposition,
      styles: false,
    });
  }

  it("still renders the expanded column for a declaration that IS in it", () => {
    const flow = club.decomposition.flows[0];
    const member = flow?.byColumn.trigger[0] ?? flow?.members[0];
    expect(member).toBeDefined();
    const panel = mount();
    panel.open(member!.column);
    store.dispatch({ type: "select", stableId: member!.stableId, origin: "graph" });
    expect(host.querySelector(".cell-detail")).not.toBeNull();
    expect(host.querySelector(`.cell-detail-entry[data-stable-id="${member!.stableId}"]`)).not.toBeNull();
    // Nothing is duplicated: the member is on screen, so no fallback surface.
    expect(host.querySelector(".cell-detail-fallback .detail-body")).toBeNull();
    panel.dispose();
  });

  it("renders detail rather than nothing for a declaration outside the open column", () => {
    const role = firstOfKind(club, "role");
    const panel = mount();
    panel.open("changes");
    store.dispatch({ type: "select", stableId: role.stableId, origin: "graph" });
    // The old behaviour: the role is not in `changes`, so nothing appeared.
    expect(host.querySelector(".cell-detail-fallback .detail-matrix")).not.toBeNull();
    expect((host.querySelector(".cell-detail-fallback")?.textContent ?? "").length).toBeGreaterThan(20);
    panel.dispose();
  });

  it("renders detail when no column is open at all", () => {
    const token = firstOfKind(club, "designToken");
    const panel = mount();
    store.dispatch({ type: "select", stableId: token.stableId, origin: "graph" });
    expect(panel.column()).toBeUndefined();
    expect(host.querySelector(".cell-detail")).toBeNull();
    expect(host.querySelector(".cell-detail-fallback .detail-tokens")).not.toBeNull();
    panel.dispose();
  });

  it("routes every app-tier declaration to something visible", () => {
    const panel = mount();
    panel.open("changes");
    const appTier = Object.values(club.decomposition.appTier).flat();
    expect(appTier.length).toBeGreaterThan(10);
    for (const entry of appTier) {
      store.dispatch({ type: "select", stableId: entry.stableId, origin: "graph" });
      const fallback = host.querySelector(".cell-detail-fallback");
      expect(fallback, `${entry.id} rendered nothing`).not.toBeNull();
      expect((fallback?.textContent ?? "").trim().length, `${entry.id} rendered nothing`).toBeGreaterThan(20);
    }
    panel.dispose();
  });

  it("clears the fallback when the selection is cleared", () => {
    const role = firstOfKind(club, "role");
    const panel = mount();
    panel.open("changes");
    store.dispatch({ type: "select", stableId: role.stableId, origin: "graph" });
    expect(host.querySelector(".cell-detail-fallback .detail-matrix")).not.toBeNull();
    store.dispatch({ type: "select", stableId: undefined, origin: "none" });
    expect(host.querySelector(".cell-detail-fallback .detail-body")).toBeNull();
    panel.dispose();
  });
});
