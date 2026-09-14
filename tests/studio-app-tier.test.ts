// @vitest-environment jsdom
/**
 * Rail, app tier and search palette.
 *
 * The fixtures are built from the frozen `flow-model` and `labels` contract
 * types rather than from their implementations, so these tests hold while the
 * flow decomposition and label layer are still being written next door.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppTierEntry, Family, Flow, FlowColumn, FlowDecomposition, FlowMember } from "../apps/grammar-graph/src/flow-model.js";
import { families, flowColumns } from "../apps/grammar-graph/src/flow-model.js";
import type { Label, SearchHit } from "../apps/grammar-graph/src/labels.js";
import { mountRail, navigationEventName, familyPresentation, allFamilyPresentations, sameSurface, type RailState, type StudioNavigation } from "../apps/grammar-graph/src/rail.js";
import { mountAppTier, describeEntry, safeLabel, contractLabels, type LabelSource } from "../apps/grammar-graph/src/app-tier.js";
import { mountSearch, searchResults } from "../apps/grammar-graph/src/search.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

/** A miniature label table covering the kinds the fixture decomposition uses. */
const labelTable: Record<string, Label> = {
  entity: { keyword: "entity", human: "a thing", gloss: "A kind of record the app keeps.", aliases: ["entity", "thing", "model", "table", "record"] },
  view: { keyword: "view", human: "a screen", gloss: "A screen someone can open.", aliases: ["view", "screen", "page", "route"] },
  capability: { keyword: "capability", human: "who can", gloss: "A permission someone must hold.", aliases: ["capability", "permission", "who can", "can"] },
  role: { keyword: "role", human: "role", gloss: "A named group of people.", aliases: ["role", "group", "actor"] },
  designToken: { keyword: "designToken", human: "a style value", gloss: "One colour, size or spacing value.", aliases: ["designtoken", "token", "colour", "color"] },
  persistence: { keyword: "persistence", human: "storage", gloss: "Where records are stored.", aliases: ["persistence", "storage", "database", "db"] },
  action: { keyword: "action", human: "a move", gloss: "Something a person can do.", aliases: ["action", "button", "move"] },
  mutation: { keyword: "mutation", human: "a change", gloss: "A write to stored data.", aliases: ["mutation", "write", "change", "save"] },
  event: { keyword: "event", human: "something happened", gloss: "A fact broadcast after a change.", aliases: ["event", "signal", "notification"] },
  component: { keyword: "component", human: "a piece of a screen", gloss: "A reusable fragment of a screen.", aliases: ["component", "widget", "partial"] },
};

const labels: LabelSource = {
  labelFor(kind) {
    const label = labelTable[kind];
    if (label) return label;
    return { keyword: kind, human: kind, gloss: kind, aliases: [kind] };
  },
  searchKinds(term) {
    const needle = term.trim().toLowerCase().replace(/\s+/g, " ");
    const hits: SearchHit[] = [];
    for (const [kind, label] of Object.entries(labelTable)) {
      const exact = label.aliases.find((alias) => alias === needle);
      const prefix = label.aliases.find((alias) => alias.startsWith(needle));
      const matched = exact ?? prefix;
      if (!matched) continue;
      hits.push({ kind, label, matched, score: matched === label.keyword.toLowerCase() ? 100 : exact ? 90 : 70 });
    }
    return hits.sort((a, b) => b.score - a.score);
  },
};

function entry(id: string, family: Family, flowCount: number): AppTierEntry {
  return { id, stableId: id.replace(":", "."), family, flowCount };
}

function member(id: string, column: FlowColumn, sharedWith: string[] = [], depth = 0): FlowMember {
  return { id, stableId: id.replace(":", "."), column, sharedWith, depth };
}

function flow(id: string, name: string, members: FlowMember[], suggested = false): Flow {
  const byColumn = Object.fromEntries(flowColumns.map((column) => [column, members.filter((entry) => entry.column === column)])) as Record<FlowColumn, FlowMember[]>;
  return {
    id,
    name,
    rootKind: "screen",
    rootId: members[0]?.id ?? "",
    suggested,
    members,
    byColumn,
    emptyColumns: flowColumns.filter((column) => byColumn[column].length === 0),
  };
}

function decomposition(): FlowDecomposition {
  return {
    contractVersion: 1,
    flows: [
      flow("apply", "Apply for membership", [
        member("view:ApplyScreen", "trigger"),
        member("action:Submit", "actions", ["pay"]),
        member("mutation:CreateApplication", "changes"),
        member("event:Applied", "then", ["pay"]),
      ]),
      flow("pay", "Pay bills", [member("view:BillsScreen", "trigger"), member("action:Submit", "actions", ["apply"]), member("event:Applied", "then", ["apply"])], true),
    ],
    appTier: {
      things: [entry("entity:Member", "things", 4), entry("entity:Application", "things", 2)],
      screens: [entry("component:Header", "screens", 5)],
      moves: [],
      rules: [entry("capability:CanApply", "rules", 5), entry("role:ClubMember", "rules", 5)],
      reactions: [],
      look: [entry("designToken:brand", "look", 5)],
      plumbing: [entry("persistence:main", "plumbing", 5)],
    },
    unplaced: [],
    duplication: 1.68,
    coverage: 0.94,
  };
}

function railState(overrides: Partial<RailState> = {}): RailState {
  return { decomposition: decomposition(), surface: { kind: "app" }, ...overrides };
}

function host(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

function collect(element: HTMLElement): StudioNavigation[] {
  const seen: StudioNavigation[] = [];
  element.addEventListener(navigationEventName, (event) => seen.push((event as CustomEvent<StudioNavigation>).detail));
  return seen;
}

function click(element: Element | null | undefined): void {
  expect(element).toBeTruthy();
  (element as HTMLElement).dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function press(target: HTMLElement | Document, key: string, modifiers: { metaKey?: boolean; ctrlKey?: boolean } = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...modifiers });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  document.body.replaceChildren();
  document.head.replaceChildren();
});

// ---------------------------------------------------------------------------
// Rail
// ---------------------------------------------------------------------------

describe("rail", () => {
  it("renders both tiers separated by a rule, with per-family counts and a declare affordance", () => {
    const element = host();
    const rail = mountRail(element, railState());

    const nav = element.querySelector(".studio-rail");
    expect(nav).toBeTruthy();
    const separator = element.querySelector(".rail-separator");
    expect(separator).toBeTruthy();
    expect(separator!.getAttribute("role")).toBe("separator");

    // Flows above the rule, app families below it.
    const order = [...element.querySelectorAll(".rail-tier, .rail-separator")].map((node) => node.className);
    expect(order).toEqual(["rail-tier rail-tier-flows", "rail-separator", "rail-tier rail-tier-app"]);

    expect([...element.querySelectorAll(".rail-flow-name")].map((node) => node.textContent)).toEqual(["Apply for membership", "Pay bills"]);
    expect(element.querySelector(".rail-flow-suggested")?.textContent).toBe("suggested");

    // Every family appears with its count, including the empty ones.
    const rendered = [...element.querySelectorAll<HTMLElement>(".rail-family")].map((node) => [node.dataset["family"], node.querySelector(".rail-family-count")?.textContent]);
    expect(rendered).toEqual([["things", "2"], ["screens", "1"], ["moves", "0"], ["rules", "2"], ["reactions", "0"], ["look", "1"], ["plumbing", "1"]]);

    expect(element.querySelector(".rail-declare-flow")?.getAttribute("aria-label")).toBe("Declare a new flow");
    rail.dispose();
    expect(element.querySelector(".studio-rail")).toBeNull();
  });

  it("emits one navigation gesture for flows, families and the app home", () => {
    const element = host();
    const onNavigate = vi.fn();
    const rail = mountRail(element, railState(), { onNavigate });
    const events = collect(element);

    click(element.querySelector(`.rail-flow[data-flow-id="apply"]`));
    click(element.querySelector(`.rail-family[data-family="plumbing"]`));
    click(element.querySelector(".rail-app-home"));
    click(element.querySelector(".rail-declare-flow"));

    expect(events).toEqual([
      { type: "navigate", via: "rail", surface: { kind: "flow", flowId: "apply" }, select: undefined },
      { type: "navigate", via: "rail", surface: { kind: "app", family: "plumbing" }, select: undefined },
      { type: "navigate", via: "rail", surface: { kind: "app" }, select: undefined },
      { type: "declareFlow", via: "rail" },
    ]);
    expect(onNavigate).toHaveBeenCalledTimes(4);

    // Clicking the rail's chrome rather than an entry navigates nowhere.
    click(element.querySelector(".rail-tier-heading"));
    click(element.querySelector(".rail-families"));
    expect(events).toHaveLength(4);
    rail.dispose();
  });

  it("preserves the selection inside a flow across a round trip", () => {
    const element = host();
    const rail = mountRail(element, railState({ surface: { kind: "flow", flowId: "apply" }, selection: "action.Submit" }));
    const events = collect(element);

    // Leave for the app tier, then come back: the inner selection is replayed.
    rail.update(railState({ surface: { kind: "app", family: "things" } }));
    expect(rail.rememberedSelection("apply")).toBe("action.Submit");
    click(element.querySelector(`.rail-flow[data-flow-id="apply"]`));
    expect(events.at(-1)).toEqual({ type: "navigate", via: "rail", surface: { kind: "flow", flowId: "apply" }, select: "action.Submit" });

    // Re-selecting the flow you are already in does not clear it either.
    rail.update(railState({ surface: { kind: "flow", flowId: "apply" }, selection: "action.Submit" }));
    click(element.querySelector(`.rail-flow[data-flow-id="apply"]`));
    expect(events.at(-1)).toMatchObject({ select: "action.Submit" });

    // A flow never visited has nothing to restore.
    expect(rail.rememberedSelection("pay")).toBeUndefined();
    rail.dispose();
  });

  it("marks the active surface and handles an empty decomposition", () => {
    const element = host();
    const rail = mountRail(element, railState({ surface: { kind: "flow", flowId: "pay" } }));
    expect(element.querySelector(`.rail-flow[data-flow-id="pay"]`)?.getAttribute("aria-current")).toBe("true");
    expect(element.querySelector(".rail-app-home")?.hasAttribute("aria-current")).toBe(false);

    rail.update(railState({ surface: { kind: "app", family: "rules" } }));
    expect(element.querySelector(`.rail-family[data-family="rules"]`)?.classList.contains("is-active")).toBe(true);

    rail.update(railState({ surface: { kind: "app" } }));
    expect(element.querySelector(".rail-app-home")?.getAttribute("aria-current")).toBe("true");

    rail.update({ decomposition: { ...decomposition(), flows: [] }, surface: { kind: "app" } });
    expect(element.querySelector(".rail-flows-empty")?.textContent).toBe("No flows declared yet.");
    expect(element.querySelectorAll(".rail-flow")).toHaveLength(0);
    rail.dispose();
  });

  it("links its own stylesheet exactly once and compares surfaces", () => {
    const first = host();
    const second = host();
    const a = mountRail(first, railState());
    const b = mountRail(second, railState());
    expect(document.head.querySelectorAll(`link[data-studio-style="app-tier"]`)).toHaveLength(1);
    a.dispose();
    b.dispose();

    expect(sameSurface({ kind: "app" }, { kind: "app" })).toBe(true);
    expect(sameSurface({ kind: "app", family: "look" }, { kind: "app" })).toBe(false);
    expect(sameSurface({ kind: "flow", flowId: "a" }, { kind: "flow", flowId: "a" })).toBe(true);
    expect(sameSurface({ kind: "flow", flowId: "a" }, { kind: "app" })).toBe(false);

    expect(familyPresentation("plumbing").definition).toMatch(/storage, adapters, build targets/);
    expect(allFamilyPresentations().map((presentation) => presentation.family)).toEqual([...families]);
  });
});

// ---------------------------------------------------------------------------
// App tier
// ---------------------------------------------------------------------------

describe("app tier", () => {
  it("renders all seven families on one surface with no navigation depth", () => {
    const element = host();
    const tier = mountAppTier(element, { decomposition: decomposition() }, { labels });

    const sections = [...element.querySelectorAll<HTMLElement>(".app-family")];
    expect(sections.map((section) => section.dataset["family"])).toEqual([...families]);

    for (const section of sections) {
      const heading = section.querySelector(".app-family-heading")!;
      // Grouping, not a door: a heading is a heading, not a disclosure control.
      expect(heading.tagName).toBe("H2");
      expect(heading.closest("button")).toBeNull();
      expect(heading.querySelector("button")).toBeNull();
      expect(heading.hasAttribute("aria-expanded")).toBe(false);
      expect(heading.hasAttribute("aria-controls")).toBe(false);
      // Contents are on the surface, unconditionally.
      const list = section.querySelector<HTMLElement>(".app-family-entries")!;
      expect(list.hidden).toBe(false);
      expect(section.hidden).toBe(false);
      expect(list.querySelector("details, summary")).toBeNull();
    }

    // Clicking a heading changes nothing: every family stays visible.
    click(sections[3]!.querySelector(".app-family-heading"));
    expect([...element.querySelectorAll<HTMLElement>(".app-family")].filter((section) => section.hidden)).toHaveLength(0);
    expect(element.querySelectorAll(".app-entry")).toHaveLength(7);

    tier.dispose();
    expect(element.querySelector(".app-tier")).toBeNull();
  });

  it("gives every family a count and a positive definition, plumbing included", () => {
    const element = host();
    const tier = mountAppTier(element, { decomposition: decomposition() }, { labels });

    const counts = [...element.querySelectorAll<HTMLElement>(".app-family")].map((section) => [section.dataset["family"], section.querySelector<HTMLElement>(".app-family-count")?.dataset["count"]]);
    expect(counts).toEqual([["things", "2"], ["screens", "1"], ["moves", "0"], ["rules", "2"], ["reactions", "0"], ["look", "1"], ["plumbing", "1"]]);

    const plumbing = element.querySelector(`.app-family[data-family="plumbing"] .app-family-definition`)!;
    expect(plumbing.textContent).toContain("Where the app runs");
    expect(plumbing.textContent).not.toMatch(/everything else|leftover|misc/i);
    for (const definition of element.querySelectorAll(".app-family-definition")) expect(definition.textContent!.length).toBeGreaterThan(20);

    // Empty families still render, with a note rather than a hidden section.
    expect(element.querySelector(`.app-family[data-family="moves"] .app-family-empty`)?.textContent).toBe("Nothing here yet.");
    tier.dispose();
  });

  it("renders each entry with its flow count and both halves of the label", () => {
    const element = host();
    const tier = mountAppTier(element, { decomposition: decomposition(), selection: "capability.CanApply" }, { labels });

    const capability = element.querySelector<HTMLElement>(`.app-entry[data-stable-id="capability.CanApply"]`)!;
    expect(capability.dataset["kind"]).toBe("capability");
    expect(capability.querySelector(".app-entry-name")?.textContent).toBe("CanApply");
    expect(capability.querySelector(".dual-label-human")?.textContent).toBe("who can");
    expect(capability.querySelector(".dual-label-keyword")?.textContent).toBe("capability");
    expect(capability.querySelector<HTMLElement>(".app-entry-flow-count")?.dataset["flowCount"]).toBe("5");
    expect(capability.querySelector(".app-entry-flow-count")?.textContent).toBe("5 flows");
    expect(capability.getAttribute("aria-current")).toBe("true");

    const single = element.querySelector(`.app-entry[data-stable-id="entity.Application"] .app-entry-flow-count`);
    expect(single?.textContent).toBe("2 flows");

    tier.update({ decomposition: { ...decomposition(), appTier: { ...decomposition().appTier, things: [entry("entity:Solo", "things", 1)] }, unplaced: ["query:Orphan"] } });
    expect(element.querySelector(`.app-entry[data-stable-id="entity.Solo"] .app-entry-flow-count`)?.textContent).toBe("1 flow");
    expect(element.querySelector(".app-tier-unplaced")?.textContent).toContain("1 declarations");
    tier.dispose();
  });

  it("navigates to the owning family when an entry is chosen", () => {
    const element = host();
    const tier = mountAppTier(element, { decomposition: decomposition() }, { labels });
    const events = collect(element);

    click(element.querySelector(`.app-entry[data-stable-id="persistence.main"]`));
    expect(events).toEqual([{ type: "navigate", via: "app-tier", surface: { kind: "app", family: "plumbing" }, select: "persistence.main" }]);

    click(element.querySelector(".app-family-entries"));
    expect(events).toHaveLength(1);
    tier.dispose();
  });

  it("describes entries from the declaration id and survives an unimplemented label layer", () => {
    expect(describeEntry({ id: "entity:Member", stableId: "entity.Member" })).toEqual({ kind: "entity", name: "Member" });
    expect(describeEntry({ id: "bare", stableId: "bare.id" })).toEqual({ kind: "bare", name: "bare.id" });

    // A label layer that is not ready yet degrades to the keyword echoing itself.
    const throwing: LabelSource = { labelFor() { throw new Error("not implemented yet"); }, searchKinds() { throw new Error("not implemented yet"); } };
    expect(safeLabel(throwing, "entity")).toEqual({ keyword: "entity", human: "entity", gloss: "entity", aliases: ["entity"] });
    expect(searchResults("entity", decomposition(), { labels: throwing }).every((hit) => hit.type === "declaration")).toBe(true);
    // The real contract always answers with the canonical keyword.
    expect(safeLabel(contractLabels, "entity").keyword).toBe("entity");
    const element = host();
    const tier = mountAppTier(element, { decomposition: decomposition(), focusFamily: "look" });
    expect(element.querySelector(`.app-entry[data-stable-id="entity.Member"] .dual-label-keyword`)?.textContent).toBe("entity");
    expect(element.querySelector(`.app-family[data-family="look"]`)?.classList.contains("is-focused")).toBe(true);
    tier.dispose();
  });
});

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

describe("search", () => {
  it("answers with the canonical keyword beside the human phrase and names the matched alias", () => {
    const hits = searchResults("page", decomposition(), { labels });
    const view = hits.find((hit) => hit.keyword === "view")!;
    expect(view).toMatchObject({ type: "kind", keyword: "view", human: "a screen", matched: "page" });
  });

  it("reaches view from every synonym", () => {
    for (const term of ["screen", "page", "route", "view", "  ROUTE "]) {
      const hits = searchResults(term, decomposition(), { labels });
      expect(hits.some((hit) => hit.keyword === "view"), term).toBe(true);
    }
    expect(searchResults("   ", decomposition(), { labels })).toEqual([]);
  });

  it("finds declarations and routes them to their owning surface", () => {
    const hits = searchResults("submit", decomposition(), { labels });
    expect(hits[0]).toMatchObject({ type: "declaration", name: "Submit", keyword: "action", human: "a move", matched: "Submit", surface: { kind: "flow", flowId: "apply" } });

    const furniture = searchResults("CanApply", decomposition(), { labels });
    expect(furniture[0]).toMatchObject({ type: "declaration", select: "capability.CanApply", surface: { kind: "app", family: "rules" } });

    // A kind term also pulls in the declarations of that kind, tagged with the alias.
    const storage = searchResults("storage", decomposition(), { labels });
    expect(storage.find((hit) => hit.type === "declaration")).toMatchObject({ name: "main", keyword: "persistence", matched: "storage" });
    expect(storage.find((hit) => hit.type === "kind")).toMatchObject({ keyword: "persistence", surface: { kind: "app", family: "plumbing" } });

    // A kind with no app-tier furniture still lands on a family when one is known.
    expect(searchResults("button", decomposition(), { labels, familyOf: () => "moves" }).find((hit) => hit.type === "kind")).toMatchObject({ surface: { kind: "app", family: "moves" } });
    // ...and degrades to the app tier when the family map is not ready.
    expect(searchResults("button", decomposition(), { labels }).find((hit) => hit.type === "kind")).toMatchObject({ surface: { kind: "app" } });
  });

  it("opens on ⌘K, closes on escape, and shows an empty state before anything is typed", () => {
    const element = host();
    const palette = mountSearch(element, { decomposition: decomposition() }, { labels });
    expect(palette.isOpen()).toBe(false);

    const opened = press(document, "k", { metaKey: true });
    expect(opened.defaultPrevented).toBe(true);
    expect(palette.isOpen()).toBe(true);
    expect(element.querySelector(".search-empty")?.textContent).toContain("Type a name");
    expect(element.querySelectorAll(".search-result")).toHaveLength(0);
    expect(palette.results()).toEqual([]);

    press(document, "K", { ctrlKey: true });
    expect(palette.isOpen()).toBe(false);
    press(document, "j", { metaKey: true });
    expect(palette.isOpen()).toBe(false);

    palette.open();
    const input = element.querySelector<HTMLInputElement>(".search-input")!;
    input.value = "zzzz";
    input.dispatchEvent(new Event("input"));
    expect(element.querySelector(".search-none")?.textContent).toContain("zzzz");

    press(input, "Escape");
    expect(palette.isOpen()).toBe(false);
    expect(input.value).toBe("");
    palette.dispose();
    expect(element.querySelector(".search-palette")).toBeNull();
  });

  it("moves with the arrow keys and navigates on enter", () => {
    const element = host();
    const onNavigate = vi.fn();
    const palette = mountSearch(element, { decomposition: decomposition() }, { labels, onNavigate });
    const events = collect(element);

    palette.open();
    const input = element.querySelector<HTMLInputElement>(".search-input")!;
    input.value = "page";
    input.dispatchEvent(new Event("input"));

    const rows = () => [...element.querySelectorAll<HTMLElement>(".search-result")];
    expect(rows().length).toBeGreaterThan(0);
    expect(rows()[0]!.dataset["keyword"]).toBe("view");
    expect(rows()[0]!.dataset["matched"]).toBe("page");
    expect(rows()[0]!.querySelector(".dual-label-keyword")?.textContent).toBe("view");
    expect(rows()[0]!.querySelector(".dual-label-human")?.textContent).toBe("a screen");
    expect(rows()[0]!.querySelector(".search-result-matched")?.textContent).toBe("matched “page”");
    expect(rows()[0]!.getAttribute("aria-selected")).toBe("true");

    // Arrows wrap in both directions.
    const count = rows().length;
    press(input, "ArrowDown");
    expect(rows()[1 % count]!.classList.contains("is-active")).toBe(true);
    press(input, "ArrowUp");
    expect(rows()[0]!.classList.contains("is-active")).toBe(true);
    press(input, "ArrowUp");
    expect(rows()[count - 1]!.classList.contains("is-active")).toBe(true);
    press(input, "ArrowDown");
    expect(input.getAttribute("aria-activedescendant")).toBe("search-result-0");

    press(input, "Enter");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: "navigate", via: "search", surface: { kind: "app", family: "screens" }, select: undefined, matched: "page" });
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(palette.isOpen()).toBe(false);
    palette.dispose();
  });

  it("navigates to a declaration by click and keeps results in step with the model", () => {
    const element = host();
    const palette = mountSearch(element, { decomposition: decomposition() }, { labels, keyboardTarget: element });
    const events = collect(element);

    palette.open();
    const input = element.querySelector<HTMLInputElement>(".search-input")!;
    input.value = "CanApply";
    input.dispatchEvent(new Event("input"));
    click(element.querySelector(".search-result"));
    expect(events[0]).toMatchObject({ type: "navigate", via: "search", surface: { kind: "app", family: "rules" }, select: "capability.CanApply", matched: "CanApply" });

    // Arrow keys and enter on an empty list are inert.
    palette.open();
    press(input, "ArrowDown");
    press(input, "Enter");
    expect(events).toHaveLength(1);

    // An updated decomposition is searched while the palette stays open.
    input.value = "Solo";
    input.dispatchEvent(new Event("input"));
    expect(palette.results()).toEqual([]);
    palette.update({ decomposition: { ...decomposition(), appTier: { ...decomposition().appTier, things: [entry("entity:Solo", "things", 1)] } } });
    expect(palette.results()[0]).toMatchObject({ name: "Solo", select: "entity.Solo" });

    click(element.querySelector(".search-results"));
    expect(events).toHaveLength(1);
    palette.dispose();
  });
});
