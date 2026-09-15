/**
 * The catalogue: everything the app is made of, on ONE flat scannable surface.
 *
 * (The file is still called `app-tier` because the shell, the flow surface and
 * the stylesheet link key off that name. The concept is the CATALOGUE: the one
 * destination that is not a flow.)
 *
 * Six categories group the surface; they are never navigation depth. A
 * three-level hierarchy was the slowest structure tested at 512 targets, while
 * a flat, categorically grouped list beat both a random flat list and every
 * deeper alternative. So every category's contents are on screen at once and
 * the headings are visual anchors, not doors: a heading is a heading element,
 * never a disclosure button, and nothing a category contains is ever hidden
 * behind it.
 *
 * Narrowing is a separate gesture from entering. The filter chip row lets a
 * person cut the surface down to one category without going anywhere, and
 * clearing it is one click. That is the affordance a disclosure triangle was
 * pretending to be.
 *
 * `flowCount` rides on every entry because the interesting fact about
 * catalogue furniture is how widely it reaches — roles and capabilities
 * typically appear in every flow. Entries whose kind is `shareable` (reach
 * `both`: components, entities, invariants, roles, capabilities) say so
 * explicitly, because a component drawn in six flows is still ONE component.
 */
import type { AppTierEntry, FlowDecomposition } from "./flow-model.js";
import { families } from "./flow-model.js";
import type { Label, SearchHit } from "./labels.js";
import { labelFor, searchKinds } from "./labels.js";
import { categories, categoryOf, placementOf, presentationOf, type Category } from "./ontology.js";
import {
  emitNavigation,
  ensureAppTierStyles,
  type NavigationListener,
  type StudioSurface,
} from "./rail.js";

// ---------------------------------------------------------------------------
// Label + description seams
// ---------------------------------------------------------------------------

/**
 * The label contract, injectable. The catalogue, the rail and the palette all
 * read labels through this one seam so tests (and the studio, before the label
 * layer lands) can supply their own table.
 */
export interface LabelSource {
  labelFor(kind: string): Label;
  searchKinds(term: string): SearchHit[];
}

export const contractLabels: LabelSource = { labelFor, searchKinds };

export interface EntryDescription {
  /** Declaration kind keyword, e.g. `capability`. */
  kind: string;
  /** Authored name, e.g. `CanApply`. */
  name: string;
}

export type DescribeEntry = (entry: { id: string; stableId: string }) => EntryDescription;

/**
 * Default description. A `WorkspaceDeclaration.id` is `<kind>:<name>`, so the
 * catalogue needs no second pass over the model to render an entry.
 */
export function describeEntry(entry: { id: string; stableId: string }): EntryDescription {
  const separator = entry.id.indexOf(":");
  if (separator < 0) return { kind: entry.id, name: entry.stableId };
  return { kind: entry.id.slice(0, separator), name: entry.id.slice(separator + 1) };
}

/** Human phrase over canonical keyword, both always rendered. There is no toggle. */
export function renderLabel(label: Label): HTMLElement {
  const wrapper = document.createElement("span");
  wrapper.className = "dual-label";
  wrapper.title = label.gloss;
  const human = document.createElement("span");
  human.className = "dual-label-human";
  human.textContent = label.human;
  const keyword = document.createElement("span");
  keyword.className = "dual-label-keyword";
  keyword.textContent = label.keyword;
  keyword.dataset["keyword"] = label.keyword;
  wrapper.append(human, keyword);
  return wrapper;
}

/** Fall back to a kind echoing itself when the label layer has nothing for it. */
export function safeLabel(labels: LabelSource, kind: string): Label {
  try {
    return labels.labelFor(kind);
  } catch {
    return { keyword: kind, human: kind, gloss: kind, aliases: [kind] };
  }
}

// ---------------------------------------------------------------------------
// Grouping
// ---------------------------------------------------------------------------

/**
 * Regroup the flow model's app tier by CATEGORY.
 *
 * `FlowDecomposition.appTier` is keyed by the old presentational families - a
 * frozen contract this module does not own - so the catalogue reads the kind off
 * each entry and asks the ontology instead. That is also what gives `component`
 * one home: it arrives under `screens` and is drawn once, under `interface`.
 */
export function groupByCategory(
  decomposition: FlowDecomposition,
  describe: DescribeEntry = describeEntry,
): Record<Category, AppTierEntry[]> {
  const grouped = Object.fromEntries(categories.map((category) => [category, [] as AppTierEntry[]])) as Record<Category, AppTierEntry[]>;
  const seen = new Set<string>();
  for (const family of families) {
    for (const entry of decomposition.appTier[family] ?? []) {
      if (seen.has(entry.stableId)) continue;
      seen.add(entry.stableId);
      grouped[categoryOf(describe(entry).kind)].push(entry);
    }
  }
  return grouped;
}

// ---------------------------------------------------------------------------
// Surface
// ---------------------------------------------------------------------------

export interface AppTierState {
  decomposition: FlowDecomposition;
  /** Declaration currently selected on this surface, if any. */
  selection?: string | undefined;
  /**
   * Category to scroll into view and pre-filter, set by rail or search
   * navigation. Named `focusFamily` because `StudioSurface` carries it under
   * that name; it holds a `Category`.
   */
  focusFamily?: Category | undefined;
}

export interface AppTierOptions {
  onNavigate?: NavigationListener | undefined;
  labels?: LabelSource | undefined;
  describe?: DescribeEntry | undefined;
  styles?: boolean | undefined;
}

export interface AppTierHandle {
  element: HTMLElement;
  update(next: AppTierState): void;
  dispose(): void;
}

/** The catalogue, scrolled to one category. Still the one catalogue destination. */
export function appTierSurface(category: Category): StudioSurface {
  return { kind: "app", family: category };
}

export function mountAppTier(host: HTMLElement, state: AppTierState, options: AppTierOptions = {}): AppTierHandle {
  if (options.styles !== false) ensureAppTierStyles(host.ownerDocument);
  const labels = options.labels ?? contractLabels;
  const describe = options.describe ?? describeEntry;
  let current = state;
  /** Narrowing only. `undefined` is the default and shows all six. */
  let filter: Category | undefined = state.focusFamily;

  const root = document.createElement("div");
  root.className = "app-tier catalogue";
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "Catalogue");

  // The chip row is a toolbar of filters, deliberately outside every heading:
  // narrowing the surface and entering a section are different gestures and
  // must not share a control.
  const chipRow = document.createElement("div");
  chipRow.className = "catalogue-filters";
  chipRow.setAttribute("role", "toolbar");
  chipRow.setAttribute("aria-label", "Filter the catalogue by category");

  const sections = document.createElement("div");
  sections.className = "catalogue-sections";

  root.append(chipRow, sections);
  host.replaceChildren(root);

  const onClick = (event: Event): void => {
    const entry = (event.target as HTMLElement | null)?.closest<HTMLElement>(".app-entry");
    const stableId = entry?.dataset["stableId"];
    const category = entry?.dataset["category"] as Category | undefined;
    if (!stableId || !category) return;
    emitNavigation(root, { type: "navigate", via: "app-tier", surface: appTierSurface(category), select: stableId }, options.onNavigate);
  };
  sections.addEventListener("click", onClick);

  const onFilterClick = (event: Event): void => {
    const chip = (event.target as HTMLElement | null)?.closest<HTMLElement>(".catalogue-filter");
    if (!chip) return;
    const value = chip.dataset["category"] as Category | undefined;
    // Re-pressing the live chip clears it: narrowing is always one click from
    // being undone.
    filter = value === undefined || value === filter ? undefined : value;
    render();
  };
  chipRow.addEventListener("click", onFilterClick);

  function renderEntry(entry: AppTierEntry, category: Category): HTMLElement {
    const item = document.createElement("li");
    item.className = "app-entry-item";
    const control = document.createElement("button");
    control.type = "button";
    control.className = "app-entry";
    control.dataset["stableId"] = entry.stableId;
    control.dataset["category"] = category;
    // The old family is kept as data only, so nothing downstream that keyed off
    // it breaks while it is being retired. It is not read by this module.
    control.dataset["family"] = entry.family;
    const description = describe(entry);
    control.dataset["kind"] = description.kind;

    const name = document.createElement("span");
    name.className = "app-entry-name";
    name.textContent = description.name;

    const flows = document.createElement("span");
    flows.className = "app-entry-flow-count";
    flows.dataset["flowCount"] = String(entry.flowCount);
    flows.textContent = entry.flowCount === 1 ? "1 flow" : `${entry.flowCount} flows`;
    flows.title = `Used in ${entry.flowCount} ${entry.flowCount === 1 ? "flow" : "flows"}`;

    control.append(name, renderLabel(safeLabel(labels, description.kind)), flows);

    // One home, many appearances: say so where it is drawn rather than drawing
    // it again somewhere else.
    if (placementOf({ kind: description.kind }).shareable) {
      const shared = document.createElement("span");
      shared.className = "app-entry-shared";
      shared.dataset["sharedWith"] = String(entry.flowCount);
      shared.textContent = entry.flowCount === 1 ? "shared with 1 flow" : `shared with ${entry.flowCount} flows`;
      shared.title = "One declaration, drawn wherever it is used.";
      control.append(shared);
    }

    if (current.selection === entry.stableId) {
      control.setAttribute("aria-current", "true");
      control.classList.add("is-selected");
    }
    item.append(control);
    return item;
  }

  function renderChips(counts: Record<Category, number>): void {
    chipRow.replaceChildren();
    const all = document.createElement("button");
    all.type = "button";
    all.className = "catalogue-filter catalogue-filter-all";
    all.textContent = "All";
    all.setAttribute("aria-pressed", String(filter === undefined));
    all.classList.toggle("is-active", filter === undefined);
    chipRow.append(all);
    for (const category of categories) {
      const presentation = presentationOf(category);
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "catalogue-filter";
      chip.dataset["category"] = category;
      chip.title = presentation.blurb;
      const title = document.createElement("span");
      title.className = "catalogue-filter-title";
      title.textContent = presentation.title;
      const count = document.createElement("span");
      count.className = "catalogue-filter-count";
      count.dataset["count"] = String(counts[category]);
      count.textContent = String(counts[category]);
      chip.append(title, count);
      const active = filter === category;
      chip.setAttribute("aria-pressed", String(active));
      chip.classList.toggle("is-active", active);
      chipRow.append(chip);
    }
  }

  function render(): void {
    sections.replaceChildren();
    const grouped = groupByCategory(current.decomposition, describe);
    const counts = Object.fromEntries(categories.map((category) => [category, grouped[category].length])) as Record<Category, number>;
    renderChips(counts);
    root.dataset["filter"] = filter ?? "all";

    for (const category of categories) {
      const presentation = presentationOf(category);
      const entries = grouped[category];

      const section = document.createElement("section");
      section.className = "app-family catalogue-category";
      section.dataset["category"] = category;
      // Kept so selectors written against the old attribute still resolve.
      section.dataset["family"] = category;
      const headingId = `catalogue-category-${category}`;
      section.setAttribute("aria-labelledby", headingId);

      // A heading, deliberately not a button: categories group, they do not gate.
      const heading = document.createElement("h2");
      heading.className = "app-family-heading catalogue-heading";
      heading.id = headingId;
      const title = document.createElement("span");
      title.className = "app-family-title catalogue-title";
      title.textContent = presentation.title;
      const count = document.createElement("span");
      count.className = "app-family-count catalogue-count";
      count.dataset["count"] = String(entries.length);
      count.textContent = String(entries.length);
      const blurb = document.createElement("span");
      blurb.className = "app-family-definition catalogue-blurb";
      blurb.textContent = presentation.blurb;
      heading.append(title, count, blurb);

      const list = document.createElement("ul");
      list.className = "app-family-entries catalogue-entries";
      for (const entry of entries) list.append(renderEntry(entry, category));
      if (entries.length === 0) {
        const empty = document.createElement("li");
        empty.className = "app-family-empty catalogue-empty";
        empty.textContent = "Nothing here yet.";
        list.append(empty);
      }

      section.append(heading, list);
      // Filtering narrows the surface; it never collapses a section behind its
      // own heading. With no filter every section is on screen.
      if (filter !== undefined && filter !== category) section.classList.add("is-filtered-out");
      if (current.focusFamily === category) section.classList.add("is-focused");
      sections.append(section);
    }

    if (current.decomposition.unplaced.length > 0) {
      const warning = document.createElement("p");
      warning.className = "app-tier-unplaced";
      warning.dataset["count"] = String(current.decomposition.unplaced.length);
      warning.textContent = `${current.decomposition.unplaced.length} declarations are in neither a flow nor the catalogue.`;
      sections.append(warning);
    }
  }

  render();

  return {
    element: root,
    update(next) {
      const arrived = next.focusFamily !== undefined && next.focusFamily !== current.focusFamily;
      current = next;
      // Navigating to a category pre-filters to it; otherwise the person's own
      // filter is theirs to keep across recompiles.
      if (arrived) filter = next.focusFamily;
      render();
    },
    dispose() {
      sections.removeEventListener("click", onClick);
      chipRow.removeEventListener("click", onFilterClick);
      root.remove();
    },
  };
}
