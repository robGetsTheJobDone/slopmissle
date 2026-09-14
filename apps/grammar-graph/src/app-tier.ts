/**
 * The app tier: seven families on ONE flat scannable surface, grouped visually.
 *
 * Families are grouping, never navigation depth. A three-level hierarchy was the
 * slowest structure tested at 512 targets, while a flat, categorically grouped
 * list beat both a random flat list and every deeper alternative. So every
 * family's contents are on screen at once and the headings are visual anchors,
 * not doors: a heading is a heading element, never a disclosure button, and
 * nothing a family contains is ever hidden behind it.
 *
 * `flowCount` rides on every entry because the interesting fact about app-tier
 * furniture is how widely it reaches — roles and capabilities typically appear
 * in every flow.
 */
import type { AppTierEntry, Family, FlowDecomposition } from "./flow-model.js";
import { families } from "./flow-model.js";
import type { Label, SearchHit } from "./labels.js";
import { labelFor, searchKinds } from "./labels.js";
import {
  emitNavigation,
  ensureAppTierStyles,
  familyPresentation,
  type NavigationListener,
  type StudioSurface,
} from "./rail.js";

// ---------------------------------------------------------------------------
// Label + description seams
// ---------------------------------------------------------------------------

/**
 * The label contract, injectable. The app tier, the rail and the palette all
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
 * app tier needs no second pass over the model to render an entry.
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
// Surface
// ---------------------------------------------------------------------------

export interface AppTierState {
  decomposition: FlowDecomposition;
  /** Declaration currently selected on this surface, if any. */
  selection?: string | undefined;
  /** Family to scroll into view, set by rail or search navigation. */
  focusFamily?: Family | undefined;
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

export function appTierSurface(family: Family): StudioSurface {
  return { kind: "app", family };
}

export function mountAppTier(host: HTMLElement, state: AppTierState, options: AppTierOptions = {}): AppTierHandle {
  if (options.styles !== false) ensureAppTierStyles(host.ownerDocument);
  const labels = options.labels ?? contractLabels;
  const describe = options.describe ?? describeEntry;
  let current = state;

  const root = document.createElement("div");
  root.className = "app-tier";
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", "App tier");
  host.replaceChildren(root);

  const onClick = (event: Event): void => {
    const entry = (event.target as HTMLElement | null)?.closest<HTMLElement>(".app-entry");
    const stableId = entry?.dataset["stableId"];
    const family = entry?.dataset["family"] as Family | undefined;
    if (!stableId || !family) return;
    emitNavigation(root, { type: "navigate", via: "app-tier", surface: appTierSurface(family), select: stableId }, options.onNavigate);
  };
  root.addEventListener("click", onClick);

  function renderEntry(entry: AppTierEntry): HTMLElement {
    const item = document.createElement("li");
    item.className = "app-entry-item";
    const control = document.createElement("button");
    control.type = "button";
    control.className = "app-entry";
    control.dataset["stableId"] = entry.stableId;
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
    if (current.selection === entry.stableId) {
      control.setAttribute("aria-current", "true");
      control.classList.add("is-selected");
    }
    item.append(control);
    return item;
  }

  function render(): void {
    root.replaceChildren();
    for (const family of families) {
      const presentation = familyPresentation(family);
      const entries = current.decomposition.appTier[family] ?? [];

      const section = document.createElement("section");
      section.className = "app-family";
      section.dataset["family"] = family;
      const headingId = `app-family-${family}`;
      section.setAttribute("aria-labelledby", headingId);

      // A heading, deliberately not a button: families group, they do not gate.
      const heading = document.createElement("h2");
      heading.className = "app-family-heading";
      heading.id = headingId;
      const title = document.createElement("span");
      title.className = "app-family-title";
      title.textContent = presentation.title;
      const count = document.createElement("span");
      count.className = "app-family-count";
      count.dataset["count"] = String(entries.length);
      count.textContent = String(entries.length);
      const definition = document.createElement("span");
      definition.className = "app-family-definition";
      definition.textContent = presentation.definition;
      heading.append(title, count, definition);

      const list = document.createElement("ul");
      list.className = "app-family-entries";
      for (const entry of entries) list.append(renderEntry(entry));
      if (entries.length === 0) {
        const empty = document.createElement("li");
        empty.className = "app-family-empty";
        empty.textContent = "Nothing here yet.";
        list.append(empty);
      }

      section.append(heading, list);
      if (current.focusFamily === family) section.classList.add("is-focused");
      root.append(section);
    }

    if (current.decomposition.unplaced.length > 0) {
      const warning = document.createElement("p");
      warning.className = "app-tier-unplaced";
      warning.dataset["count"] = String(current.decomposition.unplaced.length);
      warning.textContent = `${current.decomposition.unplaced.length} declarations are in neither a flow nor the app tier.`;
      root.append(warning);
    }
  }

  render();

  return {
    element: root,
    update(next) {
      current = next;
      render();
    },
    dispose() {
      root.removeEventListener("click", onClick);
      root.remove();
    },
  };
}
