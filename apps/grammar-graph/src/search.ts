/**
 * Search: the ⌘K palette over the grammar's kinds and the model's declarations.
 *
 * Two people pick the same term for the same thing less than 20% of the time,
 * and roughly half of users look for a given kind in a family it was not put
 * in. So for those users search IS the navigation, not a shortcut over it.
 *
 * The palette therefore accepts every synonym and answers with the CANONICAL
 * keyword shown beside the human phrase, plus the alias that actually matched,
 * so the keyword is learned by being answered with rather than by a toggle.
 *
 * Selecting a result navigates: a declaration to its owning flow, or to the
 * catalogue scrolled to the CATEGORY that holds it; a kind to the category that
 * holds it. Either way there are two destinations, never nine - the category is
 * where the catalogue lands, not a door of its own.
 */
import type { Family, FlowDecomposition } from "./flow-model.js";
import {
  contractLabels,
  describeEntry,
  renderLabel,
  safeLabel,
  type DescribeEntry,
  type LabelSource,
} from "./app-tier.js";
import { categoryOf as ontologyCategoryOf, type Category } from "./ontology.js";
import {
  emitNavigation,
  ensureAppTierStyles,
  type NavigationListener,
  type StudioSurface,
} from "./rail.js";

// ---------------------------------------------------------------------------
// Results
// ---------------------------------------------------------------------------

export interface SearchResultBase {
  /** The canonical grammar keyword. Always the answer, whatever was typed. */
  keyword: string;
  /** Accurate human phrase for the keyword; equals the keyword when none exists. */
  human: string;
  /** The alias that actually matched what was typed. */
  matched: string;
  score: number;
  surface: StudioSurface;
}

export interface KindResult extends SearchResultBase {
  type: "kind";
  gloss: string;
  select: undefined;
}

export interface DeclarationResult extends SearchResultBase {
  type: "declaration";
  name: string;
  select: string;
}

export type SearchResult = KindResult | DeclarationResult;

export interface SearchDependencies {
  labels?: LabelSource | undefined;
  describe?: DescribeEntry | undefined;
  /** Category seam. Defaults to the ontology, which is total over every kind. */
  categoryOf?: ((kind: string) => Category | undefined) | undefined;
}

function normalise(term: string): string {
  return term.trim().toLowerCase().replace(/\s+/g, " ");
}

/** Kind hits from the label layer; an unimplemented layer simply yields nothing. */
function kindHits(term: string, labels: LabelSource): ReturnType<LabelSource["searchKinds"]> {
  try {
    return labels.searchKinds(term);
  } catch {
    return [];
  }
}

/**
 * Which category the catalogue should land on for a kind. The ontology is total
 * over the grammar, so this normally always answers; a seam that cannot answer
 * degrades to the catalogue's default view rather than guessing.
 */
function resolveCategory(kind: string, classify: (kind: string) => Category | undefined): Category | undefined {
  try {
    return classify(kind);
  } catch {
    return undefined;
  }
}

function nameScore(name: string, term: string): number | undefined {
  const lower = name.toLowerCase();
  if (lower === term) return 100;
  if (lower.startsWith(term)) return 80;
  if (lower.includes(term)) return 60;
  return undefined;
}

/**
 * Pure result list. Declarations first when the term names one exactly, then
 * kinds; every row carries the keyword and the matched alias.
 */
export function searchResults(rawTerm: string, decomposition: FlowDecomposition, dependencies: SearchDependencies = {}): SearchResult[] {
  const term = normalise(rawTerm);
  if (!term) return [];
  const labels = dependencies.labels ?? contractLabels;
  const describe = dependencies.describe ?? describeEntry;
  const classify = dependencies.categoryOf ?? ontologyCategoryOf;
  const results: SearchResult[] = [];

  // Declarations: app-tier furniture, then flow members.
  const seen = new Set<string>();
  const declarations: Array<{ entry: { id: string; stableId: string }; surface: StudioSurface }> = [];
  for (const family of Object.keys(decomposition.appTier) as Family[]) {
    for (const entry of decomposition.appTier[family]) {
      const category = resolveCategory(describe(entry).kind, classify);
      declarations.push({ entry, surface: category ? { kind: "app", family: category } : { kind: "app" } });
    }
  }
  for (const flow of decomposition.flows) {
    for (const member of flow.members) declarations.push({ entry: member, surface: { kind: "flow", flowId: flow.id } });
  }
  for (const { entry, surface } of declarations) {
    if (seen.has(entry.stableId)) continue;
    const description = describe(entry);
    const label = safeLabel(labels, description.kind);
    const byName = nameScore(description.name, term);
    const alias = label.aliases.find((candidate) => candidate.toLowerCase() === term) ?? (label.keyword.toLowerCase() === term ? label.keyword : undefined);
    if (byName === undefined && !alias) continue;
    seen.add(entry.stableId);
    results.push({
      type: "declaration",
      name: description.name,
      keyword: label.keyword,
      human: label.human,
      matched: byName === undefined ? (alias ?? label.keyword) : description.name,
      score: byName ?? 50,
      surface,
      select: entry.stableId,
    });
  }

  for (const hit of kindHits(term, labels)) {
    const category = resolveCategory(hit.kind, classify);
    results.push({
      type: "kind",
      keyword: hit.label.keyword,
      human: hit.label.human,
      gloss: hit.label.gloss,
      matched: hit.matched,
      score: hit.score,
      surface: category ? { kind: "app", family: category } : { kind: "app" },
      select: undefined,
    });
  }

  return results.sort((a, b) => b.score - a.score);
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------

export interface SearchState {
  decomposition: FlowDecomposition;
}

export interface SearchOptions extends SearchDependencies {
  onNavigate?: NavigationListener | undefined;
  /** Where the ⌘K / Ctrl-K binding is installed. Defaults to the host's document. */
  keyboardTarget?: Document | HTMLElement | undefined;
  styles?: boolean | undefined;
}

export interface SearchHandle {
  element: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Current, rendered results. */
  results(): SearchResult[];
  update(next: SearchState): void;
  dispose(): void;
}

export function mountSearch(host: HTMLElement, state: SearchState, options: SearchOptions = {}): SearchHandle {
  if (options.styles !== false) ensureAppTierStyles(host.ownerDocument);
  let current = state;
  let rows: SearchResult[] = [];
  let active = 0;

  const root = document.createElement("div");
  root.className = "search-palette";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Search declarations and kinds");
  root.hidden = true;

  const input = document.createElement("input");
  input.type = "search";
  input.className = "search-input";
  input.placeholder = "Search anything — “page”, “who can”, a name…";
  input.setAttribute("aria-label", "Search");
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", "search-results");

  const list = document.createElement("ul");
  list.className = "search-results";
  list.id = "search-results";
  list.setAttribute("role", "listbox");

  root.append(input, list);
  host.append(root);

  function renderRow(result: SearchResult, index: number): HTMLElement {
    const item = document.createElement("li");
    item.className = "search-result-item";
    const control = document.createElement("button");
    control.type = "button";
    control.className = "search-result";
    control.id = `search-result-${index}`;
    control.setAttribute("role", "option");
    control.dataset["resultType"] = result.type;
    control.dataset["keyword"] = result.keyword;
    control.dataset["matched"] = result.matched;
    control.dataset["index"] = String(index);
    if (result.type === "declaration") {
      control.dataset["select"] = result.select;
      const name = document.createElement("span");
      name.className = "search-result-name";
      name.textContent = result.name;
      control.append(name);
    }
    // The answer: human phrase and canonical keyword, together, always.
    control.append(renderLabel({ keyword: result.keyword, human: result.human, gloss: result.type === "kind" ? result.gloss : result.keyword, aliases: [] }));
    const matched = document.createElement("span");
    matched.className = "search-result-matched";
    matched.textContent = `matched “${result.matched}”`;
    control.append(matched);
    const selected = index === active;
    control.setAttribute("aria-selected", String(selected));
    control.classList.toggle("is-active", selected);
    item.append(control);
    return item;
  }

  function render(): void {
    list.replaceChildren();
    const term = input.value;
    if (!normalise(term)) {
      rows = [];
      const empty = document.createElement("li");
      empty.className = "search-empty";
      empty.textContent = "Type a name, a keyword, or whatever you call it.";
      list.append(empty);
      input.removeAttribute("aria-activedescendant");
      return;
    }
    rows = searchResults(term, current.decomposition, options);
    if (rows.length === 0) {
      const none = document.createElement("li");
      none.className = "search-none";
      none.textContent = `Nothing matches “${term.trim()}”.`;
      list.append(none);
      input.removeAttribute("aria-activedescendant");
      return;
    }
    if (active >= rows.length) active = rows.length - 1;
    if (active < 0) active = 0;
    rows.forEach((result, index) => list.append(renderRow(result, index)));
    input.setAttribute("aria-activedescendant", `search-result-${active}`);
  }

  function choose(index: number): void {
    const result = rows[index];
    if (!result) return;
    emitNavigation(
      root,
      { type: "navigate", via: "search", surface: result.surface, select: result.select, matched: result.matched },
      options.onNavigate,
    );
    close();
  }

  function open(): void {
    root.hidden = false;
    input.setAttribute("aria-expanded", "true");
    active = 0;
    render();
    input.focus();
  }

  function close(): void {
    root.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.value = "";
    active = 0;
    rows = [];
    list.replaceChildren();
  }

  const onInput = (): void => {
    active = 0;
    render();
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (rows.length === 0) return;
      active = (active + (event.key === "ArrowDown" ? 1 : rows.length - 1)) % rows.length;
      render();
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(active);
    }
  };
  const onResultClick = (event: Event): void => {
    const control = (event.target as HTMLElement | null)?.closest<HTMLElement>(".search-result");
    const index = control?.dataset["index"];
    if (index !== undefined) choose(Number(index));
  };
  const onShortcut = (event: Event): void => {
    const keyboard = event as KeyboardEvent;
    if (!(keyboard.metaKey || keyboard.ctrlKey) || keyboard.key.toLowerCase() !== "k") return;
    keyboard.preventDefault();
    if (root.hidden) open();
    else close();
  };

  input.addEventListener("input", onInput);
  input.addEventListener("keydown", onKeyDown);
  list.addEventListener("click", onResultClick);
  const keyboardTarget = options.keyboardTarget ?? host.ownerDocument;
  keyboardTarget.addEventListener("keydown", onShortcut);

  return {
    element: root,
    open,
    close,
    isOpen: () => !root.hidden,
    results: () => rows,
    update(next) {
      current = next;
      if (!root.hidden) render();
    },
    dispose() {
      input.removeEventListener("input", onInput);
      input.removeEventListener("keydown", onKeyDown);
      list.removeEventListener("click", onResultClick);
      keyboardTarget.removeEventListener("keydown", onShortcut);
      root.remove();
    },
  };
}
