// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildWorkspaceModel } from "@slopmissle/dsl";
import { decompose, flowColumns, type Flow, type FlowColumn, type FlowMember } from "../apps/grammar-graph/src/flow-model.js";
import { blankLabelFor, flowIr } from "../apps/grammar-graph/src/flow-ir.js";
import { labelFor, type Label } from "../apps/grammar-graph/src/labels.js";
import { createStore, initialState, type StudioStore } from "../apps/grammar-graph/src/store.js";
import {
  safeLabel,
  splitMemberId,
  stripBudget,
  stripHeadings,
  stripLayout,
  stripStackBreakpoint,
  stripSummary,
  stripView,
} from "../apps/grammar-graph/src/strip-model.js";
import { mountStrip, stripCreateEvent, stripExitEvent, stripSelectEvent, stripSharedEvent } from "../apps/grammar-graph/src/strip.js";

const restaurantSource = readFileSync("examples/restaurant/app.slop", "utf8");
const restaurant = buildWorkspaceModel(restaurantSource);

/** Fixtures are built from the frozen contract types, never from the decomposer. */
function member(id: string, column: FlowColumn, extra: Partial<FlowMember> = {}): FlowMember {
  return { id, stableId: extra.stableId ?? `stable.${id}`, column, sharedWith: extra.sharedWith ?? [], depth: extra.depth ?? 1 };
}

function flowOf(members: FlowMember[], extra: Partial<Flow> = {}): Flow {
  const byColumn = { trigger: [], actions: [], changes: [], then: [] } as Record<FlowColumn, FlowMember[]>;
  for (const entry of members) byColumn[entry.column].push(entry);
  return {
    id: extra.id ?? "flow.apply",
    name: extra.name ?? "Apply for membership",
    rootKind: extra.rootKind ?? "screen",
    rootId: extra.rootId ?? members[0]?.id ?? "view:Apply",
    suggested: extra.suggested ?? false,
    members,
    byColumn,
    emptyColumns: flowColumns.filter((column) => byColumn[column].length === 0),
  };
}

/** A label resolver that keeps human and keyword distinguishable in assertions. */
const testLabel = (kind: string): Label => ({ keyword: kind, human: `human ${kind}`, gloss: `a ${kind}`, aliases: [kind] });

/** Every declaration in the fixture flows resolves except the ones named `missing:`. */
function modelStore(): StudioStore {
  const store = createStore(initialState("restaurant/app.slop"));
  store.dispatch({ type: "load", fileName: "restaurant/app.slop", source: restaurantSource });
  return store;
}

const realIds = restaurant.declarations.map((declaration) => declaration.id);
const someId = (kind: string): string => realIds.find((id) => id.startsWith(`${kind}:`)) ?? realIds[0]!;

function mount(flow: Flow | undefined, options: Parameters<typeof mountStrip>[2] = {}): { host: HTMLElement; panel: ReturnType<typeof mountStrip> } {
  const host = document.createElement("div");
  document.body.append(host);
  const panel = mountStrip(host, modelStore(), { label: testLabel, ...(flow ? { flow } : {}), ...options });
  return { host, panel };
}

const columnsOf = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(".flow-strip-column")];

describe("strip view model", () => {
  it("always projects the four columns in their fixed order", () => {
    const view = stripView(flowOf([member(someId("entity"), "changes")]), { declaration: () => ({ kind: "entity", name: "Restaurant" }) });
    expect(view.columns.map((column) => column.column)).toEqual(["trigger", "actions", "changes", "then"]);
    expect(view.columns.map((column) => column.heading)).toEqual(["TRIGGER", "ACTIONS", "CHANGES", "THEN"]);
    expect(stripHeadings.then).toBe("THEN");
  });

  it("marks empty beats blank instead of padding or collapsing them", () => {
    const view = stripView(flowOf([member("view:Apply", "trigger")]), { declaration: () => ({ kind: "view", name: "Apply" }) });
    const then = view.columns.find((column) => column.column === "then")!;
    expect(then.empty).toBe(true);
    expect(then.collapsed).toBe(false);
    // A blank beat is a claim about the app, so it is worded as one, per column
    // AND per root kind. "no consequences" would be a label for the UI, not a fact.
    expect(then.blankLabel).toBe(blankLabelFor("then", "screen"));
    expect(then.blankLabel).toBe("nothing happens after the press");
  });

  it("collapses non-empty columns once the flow exceeds the budget", () => {
    const members = Array.from({ length: 6 }, (_, index) => member(`entity:E${index}`, index < 3 ? "changes" : "actions"));
    const context = { declaration: () => ({ kind: "entity", name: "E" }), budget: 4 };
    const view = stripView(flowOf(members), context);
    expect(view.overBudget).toBe(true);
    expect(view.columns.filter((column) => column.collapsed).map((column) => column.column)).toEqual(["actions", "changes"]);
    expect(view.columns.find((column) => column.column === "trigger")!.collapsed).toBe(false);
    expect(stripSummary(view)).toContain("over budget");
    const expanded = stripView(flowOf(members), { ...context, expanded: ["changes"] });
    expect(expanded.columns.find((column) => column.column === "changes")!.collapsed).toBe(false);
    expect(stripView(flowOf(members), { declaration: context.declaration }).overBudget).toBe(false);
    expect(stripBudget).toBe(27);
  });

  it("falls back to the keyword when the label layer cannot answer", () => {
    const unimplemented = (): Label => { throw new Error("labelFor is not implemented yet"); };
    expect(safeLabel("entity", unimplemented)).toEqual({ keyword: "entity", human: "entity", gloss: "", aliases: ["entity"] });
    expect(safeLabel("notAGrammarKeyword").keyword).toBe("notAGrammarKeyword");
    expect(typeof safeLabel("entity", labelFor).human).toBe("string");
    expect(safeLabel("entity", testLabel).human).toBe("human entity");
    expect(splitMemberId("capability:ApplyMember")).toEqual({ kind: "capability", name: "ApplyMember" });
    expect(splitMemberId("orphan")).toEqual({ kind: "orphan", name: "orphan" });
  });

  it("stacks only at phone width", () => {
    expect(stripLayout(1200)).toBe("columns");
    expect(stripLayout(stripStackBreakpoint)).toBe("stacked");
    expect(stripLayout(400)).toBe("stacked");
    expect(stripLayout(0)).toBe("columns");
  });
});

describe("strip panel", () => {
  it("renders four columns in order even when three of them are empty", () => {
    const { host } = mount(flowOf([member(someId("entity"), "changes")]));
    const rendered = columnsOf(host);
    expect(rendered).toHaveLength(4);
    expect(rendered.map((column) => column.dataset.column)).toEqual(["trigger", "actions", "changes", "then"]);
    const blanks = rendered.filter((column) => column.classList.contains("is-empty"));
    expect(blanks).toHaveLength(3);
    for (const blank of blanks) expect(blank.querySelector(".flow-strip-blank")!.textContent!.length).toBeGreaterThan(0);
    expect(host.querySelector('[data-column="then"] .flow-strip-blank')!.textContent).toBe(blankLabelFor("then", "screen"));
  });

  it("keeps the empty column in the DOM for a worker flow with no screen", () => {
    const { host } = mount(flowOf([member("schedule:Nightly", "trigger"), member("event:Swept", "then")], { rootKind: "schedule" }));
    expect(host.querySelector<HTMLElement>(".flow-strip")!.dataset.rootKind).toBe("schedule");
    const rendered = columnsOf(host);
    expect(rendered.map((column) => column.dataset.column)).toEqual(["trigger", "actions", "changes", "then"]);
    expect(rendered[1]!.classList.contains("is-empty")).toBe(true);
    // The worker's ACTIONS blank says something different from a screen's.
    expect(rendered[1]!.querySelector(".flow-strip-blank")!.textContent).toBe(blankLabelFor("actions", "schedule"));
    expect(rendered[1]!.querySelector(".flow-strip-blank")!.textContent).not.toBe(blankLabelFor("actions", "screen"));
    expect(rendered[1]!.isConnected).toBe(true);
  });

  it("renders the human phrase and the canonical keyword in every cell", () => {
    const { host } = mount(flowOf([member(someId("entity"), "changes"), member(someId("query"), "trigger")]));
    const cells = [...host.querySelectorAll<HTMLElement>(".flow-strip-cell")];
    expect(cells.length).toBe(2);
    for (const cell of cells) {
      const human = cell.querySelector(".flow-strip-human")!.textContent!;
      const keyword = cell.querySelector(".flow-strip-keyword")!.textContent!;
      expect(keyword.length).toBeGreaterThan(0);
      expect(human).toBe(`human ${keyword}`);
      expect(cell.querySelector(".flow-strip-name")!.textContent!.length).toBeGreaterThan(0);
    }
  });

  it("shows the shared-with badge only when the declaration belongs to other flows", () => {
    const shared = member(someId("entity"), "changes", { sharedWith: ["flow.browse", "flow.pay"] });
    const names: Record<string, string> = { "flow.browse": "Browse events", "flow.pay": "Pay bills" };
    const { host } = mount(flowOf([shared, member(someId("query"), "trigger")]), { flowName: (id) => names[id] ?? id });
    const badges = host.querySelectorAll(".flow-strip-shared");
    expect(badges).toHaveLength(1);
    const badge = badges[0] as HTMLButtonElement;
    expect(badge.textContent).toBe("shared ×2");
    expect(host.querySelector<HTMLElement>(".flow-strip-shared-list")!.hidden).toBe(true);
    const seen: string[][] = [];
    host.addEventListener(stripSharedEvent, (event) => seen.push((event as CustomEvent<{ flowIds: string[] }>).detail.flowIds));
    badge.click();
    expect(seen).toEqual([["flow.browse", "flow.pay"]]);
    const list = host.querySelector<HTMLElement>(".flow-strip-shared-list")!;
    expect(list.hidden).toBe(false);
    expect([...list.querySelectorAll("li")].map((item) => item.textContent)).toEqual(["Browse events", "Pay bills"]);
  });

  it("keeps disabled nodes present, struck through and dimmed", () => {
    const disabled = member(someId("entity"), "changes");
    const { host } = mount(flowOf([disabled]), { state: (entry) => (entry.id === disabled.id ? { disabled: true, impacted: true } : undefined) });
    const cell = host.querySelector<HTMLElement>(".flow-strip-cell")!;
    expect(cell.classList.contains("is-disabled")).toBe(true);
    expect(cell.classList.contains("is-impacted")).toBe(true);
    expect(cell.querySelector(".flow-strip-impact")).not.toBeNull();
    expect(cell.querySelector(".flow-strip-human")!.textContent!.length).toBeGreaterThan(0);
  });

  it("dashes an unresolved reference and offers one click to create it", () => {
    const { host } = mount(flowOf([member("capability:ApplyMember", "actions")]));
    const cell = host.querySelector<HTMLElement>(".flow-strip-cell")!;
    expect(cell.classList.contains("is-unresolved")).toBe(true);
    expect(cell.querySelector(".flow-strip-name")!.textContent).toBe("ApplyMember");
    const created: unknown[] = [];
    host.addEventListener(stripCreateEvent, (event) => created.push((event as CustomEvent).detail));
    (cell.querySelector(".flow-strip-create") as HTMLButtonElement).click();
    expect(created).toEqual([{ id: "capability:ApplyMember", kind: "capability", name: "ApplyMember" }]);
  });

  it("emits selection rather than dispatching into the store", () => {
    const { host } = mount(flowOf([member(someId("entity"), "changes")]));
    const picked: unknown[] = [];
    host.addEventListener(stripSelectEvent, (event) => picked.push((event as CustomEvent).detail));
    (host.querySelector(".flow-strip-cell-main") as HTMLButtonElement).click();
    expect(picked).toHaveLength(1);
    expect((picked[0] as { kind: string }).kind.length).toBeGreaterThan(0);
  });

  it("collapses columns to counts before the strip is allowed to scroll", () => {
    const members = Array.from({ length: 6 }, (_, index) => member(`${someId("entity")}#${index}`, "changes"));
    const { host } = mount(flowOf(members), { budget: 4 });
    const changes = host.querySelector<HTMLElement>('[data-column="changes"]')!;
    expect(changes.classList.contains("is-collapsed")).toBe(true);
    expect(host.querySelectorAll(".flow-strip-cell")).toHaveLength(0);
    const expand = changes.querySelector<HTMLButtonElement>(".flow-strip-collapsed")!;
    expect(expand.textContent).toBe("6 declarations");
    expand.click();
    expect(host.querySelectorAll(".flow-strip-cell")).toHaveLength(6);
    expect(host.querySelector<HTMLElement>('[data-column="trigger"]')!.classList.contains("is-empty")).toBe(true);
  });

  it("stacks one column per beat at phone width without reordering", () => {
    const flow = flowOf([member("view:Apply", "trigger"), member("action:Submit", "actions")]);
    const wide = mount(flow, { width: () => 1200 });
    expect(wide.host.querySelector<HTMLElement>(".flow-strip-columns")!.dataset.layout).toBe("columns");
    const narrow = mount(flow, { width: () => 400 });
    const columns = narrow.host.querySelector<HTMLElement>(".flow-strip-columns")!;
    expect(columns.dataset.layout).toBe("stacked");
    expect(columns.classList.contains("is-stacked")).toBe(true);
    expect(columnsOf(narrow.host).map((column) => column.dataset.column)).toEqual(["trigger", "actions", "changes", "then"]);
    expect(narrow.host.querySelector(".flow-strip-column-title")!.textContent).toBe("TRIGGER");
  });

  it("swaps flows and tears down cleanly", () => {
    const { host, panel } = mount(undefined);
    expect(host.querySelector(".flow-strip-none")).not.toBeNull();
    panel.setFlow(flowOf([member(someId("entity"), "changes")]));
    expect(columnsOf(host)).toHaveLength(4);
    panel.setFlow(undefined);
    expect(host.querySelector(".flow-strip-none")).not.toBeNull();
    panel.dispose();
  });
});

/** A real application mounted with its real decomposition, for the topology. */
function mountExample(example: string, flowName: string, options: Parameters<typeof mountStrip>[2] = {}) {
  const fileName = `${example}/app.slop`;
  const source = readFileSync(`examples/${fileName}`, "utf8");
  const model = buildWorkspaceModel(source);
  const decomposition = decompose(model);
  const flow = decomposition.flows.find((entry) => entry.name === flowName)!;
  expect(flow, `${example} has no flow named ${flowName}`).toBeDefined();
  const store = createStore(initialState(fileName));
  store.dispatch({ type: "load", fileName, source });
  const host = document.createElement("div");
  document.body.append(host);
  // The store's model is filled by the compiler worker, which does not run in a
  // unit test, so the graph is handed in the way a caller with a model would.
  const panel = mountStrip(host, store, { label: testLabel, flow, decomposition, graph: model, ...options });
  return { host, panel, flow, decomposition, model };
}

/**
 * Cells a reader can actually see. A collapsed chain keeps its tail in the DOM
 * behind `hidden` so expanding is a toggle rather than a rebuild, which is
 * exactly the distinction an `is-empty` column depends on elsewhere.
 */
const cellIds = (host: HTMLElement, column: string): string[] =>
  [...host.querySelectorAll<HTMLElement>(`[data-column="${column}"] .flow-strip-cell`)]
    .filter((cell) => cell.closest(".flow-strip-chain-children[hidden]") === null)
    .map((cell) => cell.dataset.id!);

describe("strip topology", () => {
  it("collapses a chain to its first hop and expands it in place", () => {
    const { host } = mountExample("restaurant", "Restaurants");
    // THEN holds one event with a workflow, a subscription and an effect on it,
    // and two jobs under the workflow. Collapsed, only the event is drawn.
    expect(cellIds(host, "then")).toEqual(["event:RestaurantActiveChanged"]);
    const chain = host.querySelector<HTMLElement>('[data-column="then"] .flow-strip-chain')!;
    expect(chain.dataset.id).toBe("event:RestaurantActiveChanged");
    const badge = chain.querySelector<HTMLButtonElement>(".flow-strip-chain-badge")!;
    expect(badge.dataset.fanout).toBe("3");
    expect(badge.dataset.depth).toBe("2");
    expect(badge.getAttribute("aria-expanded")).toBe("false");
    expect(chain.querySelector<HTMLElement>(".flow-strip-chain-children")!.hidden).toBe(true);

    badge.click();
    const opened = host.querySelector<HTMLElement>('[data-column="then"] .flow-strip-chain')!;
    expect(opened.querySelector<HTMLElement>(".flow-strip-chain-children")!.hidden).toBe(false);
    expect(opened.querySelector<HTMLButtonElement>(".flow-strip-chain-badge")!.getAttribute("aria-expanded")).toBe("true");
    // Fan-out is siblings: the three consumers sit at the same level.
    expect(cellIds(host, "then")).toContain("subscription:RestaurantUpdates");
    expect(cellIds(host, "then")).toContain("workflow:RestaurantStatusPropagation");
    // The workflow's own jobs stay behind their own badge until asked for.
    expect(cellIds(host, "then")).not.toContain("job:AuditRestaurantStatus");
    const nested = [...host.querySelectorAll<HTMLElement>('[data-column="then"] .flow-strip-chain')]
      .find((node) => node.dataset.id === "workflow:RestaurantStatusPropagation")!;
    nested.querySelector<HTMLButtonElement>(".flow-strip-chain-badge")!.click();
    expect(cellIds(host, "then")).toContain("job:AuditRestaurantStatus");
  });

  it("gives a leaf no badge at all", () => {
    const { host } = mountExample("restaurant", "Restaurants");
    const actions = host.querySelector<HTMLElement>('[data-column="actions"]')!;
    expect(cellIds(host, "actions")).toEqual(["action:ToggleRestaurantActive"]);
    expect(actions.querySelector(".flow-strip-chain")).toBeNull();
    expect(actions.querySelector(".flow-strip-chain-badge")).toBeNull();
  });

  it("renders an exit as a chip in the column it leaves from and emits it", () => {
    const { host } = mountExample("restaurant", "Restaurants");
    const chip = [...host.querySelectorAll<HTMLButtonElement>('[data-column="changes"] .flow-strip-exit')].find(
      (button) => button.dataset.fromId === "mutation:SetRestaurantActive",
    )!;
    expect(chip, "the mutation emits into the webhook flow").toBeDefined();
    expect(chip.dataset.kind).toBe("emit");
    expect(chip.textContent).toContain("Partner Status Inbound");
    const seen: Array<{ targetFlowId: string; targetFlowName: string }> = [];
    host.addEventListener(stripExitEvent, (event) => seen.push((event as CustomEvent).detail));
    chip.click();
    expect(seen).toHaveLength(1);
    expect(seen[0]!.targetFlowName).toBe("Partner Status Inbound");
    expect(seen[0]!.targetFlowId).toBe(chip.dataset.flowId);
    // The strip never navigates: no wire is drawn and the shell is not imported.
    expect(host.querySelector("svg")).toBeNull();
  });

  it("draws the loop back to TRIGGER and labels it in plain language", () => {
    const { host } = mountExample("restaurant", "Restaurants");
    const loops = [...host.querySelectorAll<HTMLElement>(".flow-strip-loop")];
    expect(loops).toHaveLength(1);
    expect(loops[0]!.dataset.kind).toBe("render");
    expect(loops[0]!.dataset.from).toBe("subscription:RestaurantUpdates");
    expect(loops[0]!.dataset.to).toBe("serverState:Restaurants");
    expect(loops[0]!.querySelector(".flow-strip-loop-arrow")!.textContent).toContain("TRIGGER");
    expect(loops[0]!.querySelector(".flow-strip-loop-label")!.textContent).toBe(
      "restaurants refreshes after restaurant updates, the subscription it listens to",
    );
    expect(host.querySelector(".flow-strip-warning")).toBeNull();
  });

  it("warns quietly, not loudly, when a writing flow refreshes nothing", () => {
    const { host } = mountExample("outbox-worker", "Update Record");
    const warning = host.querySelector<HTMLElement>(".flow-strip-warning")!;
    expect(warning, "a flow that writes with no render loop is flagged").not.toBeNull();
    expect(warning.textContent).toContain("nothing here refreshes what the trigger reads");
    // Quiet: it is a paragraph beside the strip, not an error treatment.
    expect(warning.tagName).toBe("P");
    expect(warning.className).not.toContain("error");
    expect(host.querySelectorAll(".flow-strip-column")).toHaveLength(4);
  });

  it("keeps every blank column while chains, exits and loops are drawn", () => {
    const { host } = mountExample("restaurant", "Partner Status Inbound");
    const rendered = columnsOf(host);
    expect(rendered.map((column) => column.dataset.column)).toEqual(["trigger", "actions", "changes", "then"]);
    const blanks = rendered.filter((column) => column.classList.contains("is-empty"));
    expect(blanks.map((column) => column.dataset.column)).toEqual(["actions", "changes"]);
    for (const blank of blanks) {
      expect(blank.isConnected).toBe(true);
      expect(blank.classList.contains("is-collapsed")).toBe(false);
      expect(blank.querySelector(".flow-strip-blank")!.textContent).toBe(blankLabelFor(blank.dataset.column as FlowColumn, "webhook"));
    }
    // The chain is still there beside them.
    expect(host.querySelector('[data-column="then"] .flow-strip-chain-badge')).not.toBeNull();
  });

  it("collapses a column to its count before the strip scrolls, chains and all", () => {
    const { host } = mountExample("private-club", "Billing", { budget: 4 });
    const then = host.querySelector<HTMLElement>('[data-column="then"]')!;
    expect(then.classList.contains("is-collapsed")).toBe(true);
    expect(then.querySelector(".flow-strip-chain")).toBeNull();
    // An exit belongs to a column that is not being shown, so it is not shown.
    expect(then.querySelector(".flow-strip-exit")).toBeNull();
    then.querySelector<HTMLButtonElement>(".flow-strip-collapsed")!.click();
    expect(host.querySelector<HTMLElement>('[data-column="then"] .flow-strip-chain')).not.toBeNull();
  });

  it("projects a flat forest when no topology is supplied", () => {
    const view = stripView(flowOf([member(someId("entity"), "changes"), member(someId("query"), "trigger")]), {
      declaration: () => ({ kind: "entity", name: "Restaurant" }),
    });
    expect(view.columns.every((column) => column.nodes.every((node) => node.children.length === 0))).toBe(true);
    expect(view.loops).toEqual([]);
    expect(view.exits).toEqual([]);
    expect(view.missingRenderLoop).toBe(false);
    expect(view.columns.find((column) => column.column === "changes")!.nodes.map((node) => node.cell.id)).toEqual(
      view.columns.find((column) => column.column === "changes")!.cells.map((cell) => cell.id),
    );
  });
});

describe("studio mount points", () => {
  it("index.html carries every surface mount point, empty", () => {
    const html = readFileSync("apps/grammar-graph/index.html", "utf8");
    document.open();
    document.write(html);
    document.close();
    for (const id of ["flow-rail", "flow-strip", "app-tier", "consequence-drawer"]) {
      const element = document.getElementById(id);
      expect(element, id).not.toBeNull();
      expect(element!.childElementCount, id).toBe(0);
      expect(element!.textContent!.trim(), id).toBe("");
    }
    // The panels the studio binds to must survive the redesign shell. The
    // graph, canvas, inspector and proposal drawer were removed with it: the
    // strip replaces the canvas, `cell-detail` the inspector, and
    // `consequence` the drawer.
    for (const id of ["source-editor", "cell-detail", "react-preview", "consequence-drawer"]) {
      expect(document.getElementById(id), id).not.toBeNull();
    }
  });
});
