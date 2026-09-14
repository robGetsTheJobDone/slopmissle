/**
 * The rail: the studio's entire navigation model.
 *
 * Both tiers live here — flows above, app families below, separated by a rule.
 * There is exactly one navigation gesture: zoom out to the app, zoom into a
 * flow. No tab bar, no second route to a surface. Three-level hierarchies were
 * the slowest structure tested at 512 targets, so depth is spent nowhere.
 *
 * Selecting a flow never resets the selection inside it: the rail remembers the
 * last selection it saw for each flow and replays it on the navigation event,
 * so leaving a flow and coming back lands where you were.
 *
 * This module owns the navigation event contract shared by the rail, the app
 * tier and the search palette. It never touches the store; integration listens
 * for `studio:navigate` (bubbling) or passes `onNavigate`.
 */
import type { FlowDecomposition, Family } from "./flow-model.js";
import { families } from "./flow-model.js";

// ---------------------------------------------------------------------------
// Navigation contract
// ---------------------------------------------------------------------------

/** The two surfaces the one gesture moves between. `family` only scrolls the app tier. */
export type StudioSurface =
  | { kind: "app"; family?: Family | undefined }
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
// Family presentation
// ---------------------------------------------------------------------------

export interface FamilyPresentation {
  family: Family;
  /** Title-case name used in the rail and as the app-tier heading. */
  title: string;
  /**
   * What the family positively is. Plumbing is the known residual category and
   * the least findable material in the surface, so it gets a definition that
   * names its contents rather than an apology for being the leftovers.
   */
  definition: string;
}

const familyPresentations: Record<Family, FamilyPresentation> = {
  things: { family: "things", title: "Things", definition: "The data the app keeps, and how the pieces relate." },
  screens: { family: "screens", title: "Screens", definition: "What people see, and the shell they see it in." },
  moves: { family: "moves", title: "Moves", definition: "What can be asked for and what can be done." },
  rules: { family: "rules", title: "Rules", definition: "Who may do what, and what must stay true regardless." },
  reactions: { family: "reactions", title: "Reactions", definition: "What happens on its own after something else happens." },
  look: { family: "look", title: "Look", definition: "Type, colour, spacing and assets — the app's surface style." },
  plumbing: {
    family: "plumbing",
    title: "Plumbing",
    definition: "Where the app runs and what it runs against: storage, adapters, build targets, configuration and feature flags.",
  },
};

export function familyPresentation(family: Family): FamilyPresentation {
  return familyPresentations[family];
}

export function allFamilyPresentations(): FamilyPresentation[] {
  return families.map((family) => familyPresentations[family]);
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
  nav.setAttribute("aria-label", "Flows and app");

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

  const appTier = document.createElement("div");
  appTier.className = "rail-tier rail-tier-app";
  const appHome = button("rail-app-home", "App");
  appHome.title = "Zoom out to the app tier";
  const familyList = document.createElement("ul");
  familyList.className = "rail-families";
  appTier.append(appHome, familyList);

  nav.append(flowsTier, separator, appTier);
  host.replaceChildren(nav);

  function remember(next: RailState): void {
    if (next.surface.kind === "flow") remembered.set(next.surface.flowId, next.selection);
  }

  function navigate(surface: StudioSurface): void {
    const select = surface.kind === "flow" ? remembered.get(surface.flowId) : undefined;
    emitNavigation(nav, { type: "navigate", via: "rail", surface, select }, options.onNavigate);
  }

  const onDeclare = (): void => emitNavigation(nav, { type: "declareFlow", via: "rail" }, options.onNavigate);
  const onAppHome = (): void => navigate({ kind: "app" });
  declare.addEventListener("click", onDeclare);
  appHome.addEventListener("click", onAppHome);

  const onFlowClick = (event: Event): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(".rail-flow");
    const flowId = target?.dataset["flowId"];
    if (flowId) navigate({ kind: "flow", flowId });
  };
  const onFamilyClick = (event: Event): void => {
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(".rail-family");
    const family = target?.dataset["family"] as Family | undefined;
    if (family) navigate({ kind: "app", family });
  };
  flowList.addEventListener("click", onFlowClick);
  familyList.addEventListener("click", onFamilyClick);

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

    const atApp = surface.kind === "app";
    appHome.classList.toggle("is-active", atApp && !surface.family);
    if (atApp && !surface.family) appHome.setAttribute("aria-current", "true");
    else appHome.removeAttribute("aria-current");

    familyList.replaceChildren();
    for (const presentation of families.map(familyPresentation)) {
      const entries = decomposition.appTier[presentation.family] ?? [];
      const item = document.createElement("li");
      const entry = button("rail-family", "");
      entry.dataset["family"] = presentation.family;
      entry.title = presentation.definition;
      const name = document.createElement("span");
      name.className = "rail-family-name";
      name.textContent = presentation.title;
      entry.append(name, countBadge("rail-family-count", entries.length, `${entries.length} in ${presentation.title.toLowerCase()}`));
      const active = atApp && surface.family === presentation.family;
      if (active) entry.setAttribute("aria-current", "true");
      entry.classList.toggle("is-active", active);
      item.append(entry);
      familyList.append(item);
    }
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
      appHome.removeEventListener("click", onAppHome);
      flowList.removeEventListener("click", onFlowClick);
      familyList.removeEventListener("click", onFamilyClick);
      nav.remove();
    },
  };
}
