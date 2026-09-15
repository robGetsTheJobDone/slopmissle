/**
 * The rail: the studio's entire navigation model.
 *
 * Navigation answers REACH and nothing else, so there are exactly TWO kinds of
 * destination: a flow, or the catalogue. Categories are not doors. The earlier
 * cut put seven families in this rail beside the app home, which made nine
 * entries answering two different questions at once, and made `plumbing` - a
 * category of thing - look like a place you go.
 *
 * Both tiers live here — flows above, the catalogue below, separated by a rule.
 * There is exactly one navigation gesture: zoom out to the catalogue, zoom into
 * a flow. No tab bar, no second route to a surface. Three-level hierarchies were
 * the slowest structure tested at 512 targets, so depth is spent nowhere.
 *
 * Selecting a flow never resets the selection inside it: the rail remembers the
 * last selection it saw for each flow and replays it on the navigation event,
 * so leaving a flow and coming back lands where you were.
 *
 * This module owns the navigation event contract shared by the rail, the
 * catalogue and the search palette. It never touches the store; integration
 * listens for `studio:navigate` (bubbling) or passes `onNavigate`.
 */
import type { FlowDecomposition } from "./flow-model.js";
import { families } from "./flow-model.js";
import type { Category } from "./ontology.js";

// ---------------------------------------------------------------------------
// Navigation contract
// ---------------------------------------------------------------------------

/**
 * The two surfaces the one gesture moves between.
 *
 * `kind: "app"` IS the catalogue; the name is kept so the shell, the flow
 * surface and every existing listener keep compiling. The optional member no
 * longer names a destination - it names a CATEGORY the catalogue should scroll
 * to and pre-filter. Reaching it is still one destination.
 */
export type StudioSurface =
  | { kind: "app"; family?: Category | undefined }
  | { kind: "flow"; flowId: string };

/** Which piece emitted the navigation. Present so integration can telemeter it. */
export type NavigationSource = "rail" | "app-tier" | "search";

export type StudioNavigation =
  | {
      type: "navigate";
      via: NavigationSource;
      surface: StudioSurface;
      /** Declaration stableId to select once the surface is up; `undefined` leaves selection alone. */
      select: string | undefined;
      /** Which search alias produced this navigation, when it came from the palette. */
      matched?: string | undefined;
    }
  | { type: "declareFlow"; via: NavigationSource };

/** DOM event name. Bubbles, so one listener on the studio root is enough. */
export const navigationEventName = "studio:navigate";

export type NavigationListener = (navigation: StudioNavigation) => void;

/** Fire both channels: the direct callback first, then the bubbling DOM event. */
export function emitNavigation(element: HTMLElement, navigation: StudioNavigation, listener?: NavigationListener | undefined): void {
  listener?.(navigation);
  element.dispatchEvent(new CustomEvent<StudioNavigation>(navigationEventName, { detail: navigation, bubbles: true }));
}

export function sameSurface(a: StudioSurface, b: StudioSurface): boolean {
  if (a.kind === "flow" || b.kind === "flow") return a.kind === "flow" && b.kind === "flow" && a.flowId === b.flowId;
  return (a.family ?? undefined) === (b.family ?? undefined);
}

// ---------------------------------------------------------------------------
// Stylesheet
// ---------------------------------------------------------------------------

/**
 * The rail, app tier and palette ship their own stylesheet rather than editing
 * the studio's. `index.html` and the build copy list are owned elsewhere, so
 * the link is added on first mount and never duplicated.
 */
export const appTierStyleHref = "./app-tier.css";

export function ensureAppTierStyles(doc: Document = document): void {
  if (doc.querySelector(`link[data-studio-style="app-tier"]`)) return;
  const link = doc.createElement("link");
  link.rel = "stylesheet";
  link.href = appTierStyleHref;
  link.dataset["studioStyle"] = "app-tier";
  doc.head.append(link);
}

// ---------------------------------------------------------------------------
// Rail
// ---------------------------------------------------------------------------

export interface RailState {
  decomposition: FlowDecomposition;
  /** The surface currently open. */
  surface: StudioSurface;
  /** The declaration selected inside that surface, if any. */
  selection?: string | undefined;
}

export interface RailOptions {
  onNavigate?: NavigationListener | undefined;
  /** Test seam: skip the stylesheet link. */
  styles?: boolean | undefined;
}

export interface RailHandle {
  element: HTMLElement;
  update(next: RailState): void;
  /** Selection the rail would restore for a flow. Exposed for integration and tests. */
  rememberedSelection(flowId: string): string | undefined;
  dispose(): void;
}

function button(className: string, label: string): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.className = className;
  element.textContent = label;
  return element;
}

function countBadge(className: string, count: number, description: string): HTMLElement {
  const badge = document.createElement("span");
  badge.className = className;
  badge.textContent = String(count);
  badge.title = description;
  badge.dataset["count"] = String(count);
  return badge;
}

export function mountRail(host: HTMLElement, state: RailState, options: RailOptions = {}): RailHandle {
  if (options.styles !== false) ensureAppTierStyles(host.ownerDocument);

  const remembered = new Map<string, string | undefined>();
  let current = state;

  const nav = document.createElement("nav");
  nav.className = "studio-rail";
  nav.setAttribute("aria-label", "Flows and catalogue");

  const flowsTier = document.createElement("div");
  flowsTier.className = "rail-tier rail-tier-flows";
  const flowsHead = document.createElement("div");
  flowsHead.className = "rail-tier-head";
  const flowsHeading = document.createElement("h2");
  flowsHeading.className = "rail-tier-heading";
  flowsHeading.textContent = "Flows";
  const declare = button("rail-declare-flow", "+");
  declare.title = "Declare a new flow";
  declare.setAttribute("aria-label", "Declare a new flow");
  flowsHead.append(flowsHeading, declare);
  const flowList = document.createElement("ul");
  flowList.className = "rail-flows";
  flowsTier.append(flowsHead, flowList);

  const separator = document.createElement("hr");
  separator.className = "rail-separator";
  separator.setAttribute("role", "separator");

  // The second and last destination. Categories live INSIDE the catalogue as
  // headings and filter chips; putting them here would be seven doors to one
  // room.
  const catalogueTier = document.createElement("div");
  catalogueTier.className = "rail-tier rail-tier-app rail-tier-catalogue";
  // `rail-app-home` is kept as a second class purely as a selector alias: the
  // zoom-out gesture is unchanged, only its label and what sits under it.
  const catalogue = button("rail-catalogue rail-app-home", "");
  catalogue.title = "Everything the app is made of, grouped by category";
  const catalogueName = document.createElement("span");
  catalogueName.className = "rail-catalogue-name";
  catalogueName.textContent = "Catalogue";
  catalogue.append(catalogueName);
  const catalogueCount = countBadge("rail-catalogue-count", 0, "");
  catalogue.append(catalogueCount);
  catalogueTier.append(catalogue);

  nav.append(flowsTier, separator, catalogueTier);
  host.replaceChildren(nav);

  function remember(next: RailState): void {
    if (next.surface.kind === "flow") remembered.set(next.surface.flowId, next.selection);
  }

  function navigate(surface: StudioSurface): void {
    const select = surface.kind === "flow" ? remembered.get(surface.flowId) : undefined;
    emitNavigation(nav, { type: "navigate", via: "rail", surface, select }, options.onNavigate);
  }

  const onDeclare = (): void => emitNavigation(nav, { type: "declareFlow", via: "rail" }, options.onNavigate);
  const onCatalogue = (): void => navigate({ kind: "app" });
  declare.addEventListener("click", onDeclare);
  catalogue.addEventListener("click", onCatalogue);

  const onFlowClick = (event: Event): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(".rail-flow");
    const flowId = target?.dataset["flowId"];
    if (flowId) navigate({ kind: "flow", flowId });
  };
  flowList.addEventListener("click", onFlowClick);

  function render(): void {
    const { decomposition, surface } = current;

    flowList.replaceChildren();
    for (const flow of decomposition.flows) {
      const item = document.createElement("li");
      const entry = button("rail-flow", "");
      entry.dataset["flowId"] = flow.id;
      entry.dataset["rootKind"] = flow.rootKind;
      const name = document.createElement("span");
      name.className = "rail-flow-name";
      name.textContent = flow.name;
      entry.append(name);
      if (flow.suggested) {
        const suggested = document.createElement("span");
        suggested.className = "rail-flow-suggested";
        suggested.textContent = "suggested";
        entry.append(suggested);
      }
      entry.append(countBadge("rail-flow-count", flow.members.length, `${flow.members.length} declarations`));
      const active = sameSurface(surface, { kind: "flow", flowId: flow.id });
      if (active) entry.setAttribute("aria-current", "true");
      entry.classList.toggle("is-active", active);
      item.append(entry);
      flowList.append(item);
    }
    if (decomposition.flows.length === 0) {
      const empty = document.createElement("li");
      empty.className = "rail-flows-empty";
      empty.textContent = "No flows declared yet.";
      flowList.append(empty);
    }

    // One destination, active whether or not a category is being scrolled to.
    const atCatalogue = surface.kind === "app";
    catalogue.classList.toggle("is-active", atCatalogue);
    if (atCatalogue) catalogue.setAttribute("aria-current", "true");
    else catalogue.removeAttribute("aria-current");

    let total = 0;
    for (const family of families) total += (decomposition.appTier[family] ?? []).length;
    catalogueCount.textContent = String(total);
    catalogueCount.dataset["count"] = String(total);
    catalogueCount.title = `${total} declarations in the catalogue`;
  }

  remember(current);
  render();

  return {
    element: nav,
    update(next) {
      current = next;
      remember(next);
      render();
    },
    rememberedSelection: (flowId) => remembered.get(flowId),
    dispose() {
      declare.removeEventListener("click", onDeclare);
      catalogue.removeEventListener("click", onCatalogue);
      flowList.removeEventListener("click", onFlowClick);
      nav.remove();
    },
  };
}
