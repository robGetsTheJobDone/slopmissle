/**
 * Flow model: the studio's flow/app tier decomposition.
 *
 * Flows are AUTHOR-DECLARED, not derived. Analysis of all seven example
 * applications against the compiler's own reference graph found zero cycles
 * resembling a user journey (the single cycle in the corpus is a component and
 * the localState it owns), so automatic cycle decomposition is not viable.
 * The compiler SUGGESTS candidate roots; a person names and keeps them.
 *
 * Roots are ENTRY POINTS, not screens: three of the seven examples have no
 * view at all (worker apps driven by schedules, outboxes and jobs).
 *
 * Membership is many-to-many (measured 1.68x duplication), so a flow is a TAG,
 * never a partition. Deleting a flow must never delete its declarations.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields or new
 * enum members only; never change or remove what is here.
 */
import type { WorkspaceModel, WorkspaceDeclaration } from "@slopmissle/dsl";

export const flowContractVersion = 1;

/** Which strip column a declaration belongs in. Positions never reorder. */
export type FlowColumn = "trigger" | "actions" | "changes" | "then";
export const flowColumns: readonly FlowColumn[] = ["trigger", "actions", "changes", "then"];

/** What kind of entry point starts a flow. */
export type FlowRootKind = "screen" | "route" | "schedule" | "webhook" | "queue" | "unknown";

/** The seven presentational families. Grouping only - never navigation depth. */
export type Family = "things" | "screens" | "moves" | "rules" | "reactions" | "look" | "plumbing";
export const families: readonly Family[] = ["things", "screens", "moves", "rules", "reactions", "look", "plumbing"];

/** Which tier a declaration lives in. App-tier furniture is never repeated per flow. */
export type Tier = "app" | "flow";

export interface FlowMember {
  /** Declaration id from WorkspaceModel. */
  id: string;
  stableId: string;
  column: FlowColumn;
  /** Ids of every other flow containing this declaration. Drives the shared-with badge. */
  sharedWith: string[];
  /** Hop distance from the flow root. */
  depth: number;
}

export interface Flow {
  /** Stable flow id. Authored when declared, derived when suggested. */
  id: string;
  /** Human name. Author-supplied, or proposed for a suggestion. */
  name: string;
  rootKind: FlowRootKind;
  /** Declaration id of the entry point. */
  rootId: string;
  /** True when this flow was proposed by the compiler and not yet kept. */
  suggested: boolean;
  members: FlowMember[];
  /** Members bucketed by column, in document order. */
  byColumn: Record<FlowColumn, FlowMember[]>;
  /** Columns with no members render visibly blank, never padded. */
  emptyColumns: FlowColumn[];
}

export interface AppTierEntry {
  id: string;
  stableId: string;
  family: Family;
  /** How many flows reference this. Roles and capabilities typically hit every flow. */
  flowCount: number;
}

export interface FlowDecomposition {
  contractVersion: number;
  flows: Flow[];
  /** Everything in the app tier, grouped by family. */
  appTier: Record<Family, AppTierEntry[]>;
  /** Declarations in neither a flow nor the app tier. Should be empty; non-empty is a bug signal. */
  unplaced: string[];
  /** Measured duplication: sum of flow sizes over distinct flow members. 1.00 means a clean partition. */
  duplication: number;
  /** Fraction of declarations reachable from some flow root, 0..1. */
  coverage: number;
}

/** A flow the compiler proposes. The author accepts, renames or discards it. */
export interface FlowSuggestion {
  rootId: string;
  rootKind: FlowRootKind;
  /** Proposed name, derived from the root's title or name. */
  proposedName: string;
  memberCount: number;
  /**
   * Confidence that this is one coherent flow. Lower it when the proposed name
   * would need a conjunction to describe the contents, which is the standard
   * test for whether a module is functionally bound.
   */
  confidence: number;
}

/**
 * Every declaration keyword the grammar can produce, grouped by presentational
 * family. `target` is included: build targets are surfaced as declarations by
 * the workspace model. `tests/studio-flow-model.test.ts` derives the keyword set
 * from `packages/dsl/src/slopmissle.langium` and fails when a new grammar
 * declaration is not listed here, so nothing silently falls through.
 */
const familyByKind: Readonly<Record<string, Family>> = {
  // things - the data the app remembers.
  type: "things",
  trait: "things",
  entity: "things",
  relation: "things",
  asset: "things",
  migration: "things",

  // screens - what a person looks at.
  component: "screens",
  view: "screens",
  layout: "screens",
  shellLayout: "screens",
  navigation: "screens",
  localState: "screens",
  derivedState: "screens",
  sessionState: "screens",
  serverState: "screens",

  // moves - what the app does when asked.
  query: "moves",
  mutation: "moves",
  action: "moves",
  transaction: "moves",
  function: "moves",
  predicate: "moves",
  handler: "moves",
  integration: "moves",
  mcpServer: "moves",
  webhook: "moves",
  agent: "moves",
  handoff: "moves",
  process: "moves",
  saga: "moves",

  // rules - what must stay true, and who may do what.
  invariant: "rules",
  identity: "rules",
  role: "rules",
  capability: "rules",
  policy: "rules",
  authentication: "rules",
  relationship: "rules",
  permission: "rules",
  authorization: "rules",
  audit: "rules",
  classification: "rules",
  consent: "rules",
  consistency: "rules",
  spec: "rules",
  test: "rules",
  property: "rules",
  deprecation: "rules",

  // reactions - what happens on its own afterwards.
  event: "reactions",
  subscription: "reactions",
  effect: "reactions",
  workflow: "reactions",
  schedule: "reactions",
  job: "reactions",
  outbox: "reactions",
  sync: "reactions",
  collaboration: "reactions",

  // look - the visual system.
  designToken: "look",
  designAsset: "look",
  designSystem: "look",
  designStyle: "look",
  localization: "look",
  translation: "look",

  // plumbing - runtime wiring nobody reads for meaning.
  persistence: "plumbing",
  target: "plumbing",
  deployment: "plumbing",
  configuration: "plumbing",
  feature: "plumbing",
  observe: "plumbing",
  budget: "plumbing",
  rateLimit: "plumbing",
  idempotencyPolicy: "plumbing",
  queryCache: "plumbing",
  searchIndex: "plumbing",
  searchAdapter: "plumbing",
  vectorIndex: "plumbing",
  vectorAdapter: "plumbing",
  embeddingProvider: "plumbing",
  blobStore: "plumbing",
  blobAdapter: "plumbing",
  cacheAdapter: "plumbing",
  keyValueStore: "plumbing",
  keyValueAdapter: "plumbing",
  schedulerAdapter: "plumbing",
};

/** Every declaration keyword this module classifies. Additive contract surface. */
export const declarationKinds: readonly string[] = Object.keys(familyByKind).sort();

/**
 * The strip columns, in reading order. A kind absent from this table has no
 * column, which is exactly what makes it app-tier furniture.
 *
 * `capability` and `role` are deliberately absent: capability and role USAGE is
 * drawn on the action it guards, while the declarations themselves are app-wide
 * (they were reachable from 11 of 11 private-club flows, so repeating them per
 * flow carries no information).
 *
 * Everything a flow's actions and changes HANG OFF must be in this table, or the
 * walk stops at the gap and the strip draws an empty column for a flow that has
 * plenty to show. An empty column is a load-bearing claim - "this flow changes
 * nothing" - so a severed path is a lie, not a cosmetic loss. `component`,
 * `localState` and `derivedState` are here for that reason: actions hang off
 * components (`view -> component -> action -> mutation`), and a component's own
 * state is part of the screen that triggers the flow. `sessionState` is NOT:
 * nothing hangs off it, it names the signed-in principal, and it is app-wide.
 *
 * DIVERGENCE, by design: `columnOf` sees only a kind, so an OUTBOUND webhook
 * (`direction "sends"`) reports the `trigger` column even though it is not an
 * entry point. `tierOf` can see the declaration's properties and puts it in the
 * app tier; `tierOf` is the authority on placement, this table is not.
 */
const columnByKind: Readonly<Record<string, FlowColumn>> = {
  view: "trigger",
  component: "trigger",
  localState: "trigger",
  derivedState: "trigger",
  serverState: "trigger",
  query: "trigger",
  schedule: "trigger",
  webhook: "trigger",

  action: "actions",

  mutation: "changes",
  entity: "changes",
  invariant: "changes",

  event: "then",
  subscription: "then",
  workflow: "then",
  job: "then",
  effect: "then",
  outbox: "then",
};

/**
 * Kinds that may be pulled into a flow by walking a reference BACKWARDS.
 *
 * The reference graph runs `mutation -> event <- subscription`, so every
 * consumer of an event points AT the event. Following only forward edges would
 * leave the THEN column empty for every flow. The same shape holds for
 * `invariant -> entity`. Reverse walking is restricted to these consumer kinds
 * so a flow never absorbs an unrelated producer.
 */
const reverseIntoKinds: ReadonlySet<string> = new Set([
  "subscription",
  "workflow",
  "effect",
  "job",
  "outbox",
  "invariant",
  // `localState -> owner component` and `derivedState -> consumers component`
  // both point at the component that owns them, same shape as the event edges.
  "localState",
  "derivedState",
]);

/** Conjunction words: a proposed name needing one is not functionally bound. */
const conjunctions: ReadonlySet<string> = new Set(["and", "or", "plus", "with", "then"]);

/** Map a declaration kind to its presentational family. Total over all kinds. */
export function familyOf(kind: string): Family {
  return familyByKind[kind] ?? "plumbing";
}

/** Map a declaration kind to its strip column, or undefined when app-tier. */
export function columnOf(kind: string): FlowColumn | undefined {
  return columnByKind[kind];
}

/**
 * Decide whether a declaration is app-wide furniture or flow content. This is
 * the authority on placement: unlike `columnOf` it can read the declaration's
 * properties, so it demotes an outbound webhook - a reaction that happens to
 * share the `webhook` keyword with an inbound entry point - to the app tier.
 */
export function tierOf(declaration: WorkspaceDeclaration): Tier {
  if (declaration.kind === "webhook" && declaration.properties["direction"] === "sends") return "app";
  return columnOf(declaration.kind) === undefined ? "app" : "flow";
}

function words(name: string): string[] {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

function titleOf(declaration: WorkspaceDeclaration): string {
  const title = declaration.properties["title"];
  if (typeof title === "string" && title.trim().length > 0) return title.trim();
  return words(declaration.name).join(" ");
}

interface Graph {
  byId: Map<string, WorkspaceDeclaration>;
  order: Map<string, number>;
  /** flow-tier -> flow-tier forward edges. */
  out: Map<string, Set<string>>;
  /** flow-tier -> flow-tier reverse edges. */
  incoming: Map<string, Set<string>>;
  /** Undirected adjacency over every declaration, used for app-tier flowCount. */
  neighbours: Map<string, Set<string>>;
}

function add(map: Map<string, Set<string>>, key: string, value: string): void {
  const existing = map.get(key);
  if (existing) existing.add(value);
  else map.set(key, new Set([value]));
}

function buildGraph(model: WorkspaceModel): Graph {
  const byId = new Map<string, WorkspaceDeclaration>();
  const order = new Map<string, number>();
  model.declarations.forEach((declaration, index) => {
    byId.set(declaration.id, declaration);
    order.set(declaration.id, index);
  });
  const out = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  const neighbours = new Map<string, Set<string>>();
  for (const reference of model.references) {
    const from = byId.get(reference.from);
    const to = byId.get(reference.to);
    if (!from || !to || from.id === to.id) continue;
    add(neighbours, from.id, to.id);
    add(neighbours, to.id, from.id);
    if (tierOf(from) !== "flow" || tierOf(to) !== "flow") continue;
    add(out, from.id, to.id);
    add(incoming, to.id, from.id);
  }
  return { byId, order, out, incoming, neighbours };
}

/** Breadth-first walk from a root, forward plus the restricted reverse edges. */
function reach(graph: Graph, rootId: string): Map<string, number> {
  const depths = new Map<string, number>([[rootId, 0]]);
  let frontier: string[] = [rootId];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const id of frontier) {
      const depth = depths.get(id) ?? 0;
      const forward = graph.out.get(id) ?? new Set<string>();
      const backward = new Set<string>();
      for (const source of graph.incoming.get(id) ?? []) {
        const declaration = graph.byId.get(source);
        if (declaration && reverseIntoKinds.has(declaration.kind)) backward.add(source);
      }
      for (const neighbour of [...forward, ...backward]) {
        if (depths.has(neighbour)) continue;
        depths.set(neighbour, depth + 1);
        next.push(neighbour);
      }
    }
    frontier = next;
  }
  return depths;
}

interface RootCandidate {
  id: string;
  rootKind: FlowRootKind;
}

/**
 * Entry points, not screens. Three of the seven example applications have no
 * view at all, so a view-only rule would leave them blank.
 */
function rootCandidates(model: WorkspaceModel, graph: Graph): RootCandidate[] {
  const routedViews = new Set<string>();
  for (const reference of model.references) {
    const from = graph.byId.get(reference.from);
    if (from?.kind === "navigation" && reference.kind === "view") routedViews.add(reference.to);
  }
  const primary: RootCandidate[] = [];
  for (const declaration of model.declarations) {
    if (declaration.kind === "view") {
      primary.push({ id: declaration.id, rootKind: routedViews.has(declaration.id) ? "route" : "screen" });
    } else if (declaration.kind === "schedule") {
      primary.push({ id: declaration.id, rootKind: "schedule" });
    } else if (declaration.kind === "webhook" && declaration.properties["direction"] === "receives") {
      primary.push({ id: declaration.id, rootKind: "webhook" });
    }
  }
  if (primary.length > 0) return primary;
  // Worker applications: fall back to the sources of the flow-tier graph, which
  // are the queue consumers and the commands nothing else invokes.
  const fallback: RootCandidate[] = [];
  for (const declaration of model.declarations) {
    if (tierOf(declaration) !== "flow") continue;
    if ((graph.incoming.get(declaration.id)?.size ?? 0) > 0) continue;
    fallback.push({
      id: declaration.id,
      rootKind: reverseIntoKinds.has(declaration.kind) || declaration.kind === "event" ? "queue" : "unknown",
    });
  }
  return fallback;
}

function confidenceOf(graph: Graph, root: WorkspaceDeclaration, rootKind: FlowRootKind, members: Map<string, number>): number {
  let confidence = rootKind === "unknown" ? 0.6 : rootKind === "screen" || rootKind === "route" ? 0.9 : 0.85;
  const name = titleOf(root).toLowerCase();
  if (words(name).some((word) => conjunctions.has(word))) confidence -= 0.2;
  let entities = 0;
  for (const id of members.keys()) {
    if (graph.byId.get(id)?.kind === "entity") entities += 1;
  }
  // Naming a flow that touches three or more entities needs a conjunction.
  if (entities > 2) confidence -= 0.15;
  if (members.size > 25) confidence -= 0.1;
  if (members.size <= 1) confidence -= 0.25;
  return Math.min(1, Math.max(0.1, Math.round(confidence * 100) / 100));
}

/** Propose flow roots from the model. Pure; no authored state required. */
export function suggestFlows(model: WorkspaceModel): FlowSuggestion[] {
  const graph = buildGraph(model);
  return rootCandidates(model, graph).flatMap((candidate) => {
    const root = graph.byId.get(candidate.id);
    if (!root) return [];
    const members = reach(graph, candidate.id);
    return [{
      rootId: candidate.id,
      rootKind: candidate.rootKind,
      proposedName: titleOf(root),
      memberCount: members.size,
      confidence: confidenceOf(graph, root, candidate.rootKind, members),
    }];
  });
}

function emptyByColumn(): Record<FlowColumn, FlowMember[]> {
  return { trigger: [], actions: [], changes: [], then: [] };
}

function emptyAppTier(): Record<Family, AppTierEntry[]> {
  return { things: [], screens: [], moves: [], rules: [], reactions: [], look: [], plumbing: [] };
}

function rootKindOf(model: WorkspaceModel, graph: Graph, rootId: string): FlowRootKind {
  for (const candidate of rootCandidates(model, graph)) {
    if (candidate.id === rootId) return candidate.rootKind;
  }
  const declaration = graph.byId.get(rootId);
  if (!declaration) return "unknown";
  if (declaration.kind === "view") return "screen";
  if (declaration.kind === "schedule") return "schedule";
  if (declaration.kind === "webhook") return "webhook";
  if (reverseIntoKinds.has(declaration.kind) || declaration.kind === "event") return "queue";
  return "unknown";
}

/**
 * Build the decomposition. `keptFlows` are the author's declared roots; when
 * empty, every suggestion is used so the studio is never blank on first open.
 */
export function decompose(
  model: WorkspaceModel,
  keptFlows?: ReadonlyArray<{ id: string; name: string; rootId: string }>,
): FlowDecomposition {
  const graph = buildGraph(model);
  const specs: Array<{ id: string; name: string; rootId: string; rootKind: FlowRootKind; suggested: boolean }> =
    keptFlows && keptFlows.length > 0
      ? keptFlows
          .filter((kept) => graph.byId.has(kept.rootId))
          .map((kept) => ({ ...kept, rootKind: rootKindOf(model, graph, kept.rootId), suggested: false }))
      : suggestFlows(model).map((suggestion) => {
          const root = graph.byId.get(suggestion.rootId);
          return {
            id: `flow:${root ? root.stableId : suggestion.rootId}`,
            name: suggestion.proposedName,
            rootId: suggestion.rootId,
            rootKind: suggestion.rootKind,
            suggested: true,
          };
        });

  const reached = specs.map((spec) => ({ spec, depths: reach(graph, spec.rootId) }));
  const flowsByMember = new Map<string, string[]>();
  for (const entry of reached) {
    for (const id of entry.depths.keys()) {
      const list = flowsByMember.get(id);
      if (list) list.push(entry.spec.id);
      else flowsByMember.set(id, [entry.spec.id]);
    }
  }

  const documentOrder = (left: FlowMember, right: FlowMember): number =>
    (graph.order.get(left.id) ?? 0) - (graph.order.get(right.id) ?? 0);

  const flows: Flow[] = reached.map((entry) => {
    const byColumn = emptyByColumn();
    const members: FlowMember[] = [];
    for (const [id, depth] of entry.depths) {
      const declaration = graph.byId.get(id);
      const column = declaration ? columnOf(declaration.kind) : undefined;
      if (!declaration || !column) continue;
      const member: FlowMember = {
        id,
        stableId: declaration.stableId,
        column,
        sharedWith: (flowsByMember.get(id) ?? []).filter((flowId) => flowId !== entry.spec.id),
        depth,
      };
      members.push(member);
      byColumn[column].push(member);
    }
    members.sort(documentOrder);
    for (const column of flowColumns) byColumn[column].sort(documentOrder);
    return {
      id: entry.spec.id,
      name: entry.spec.name,
      rootKind: entry.spec.rootKind,
      rootId: entry.spec.rootId,
      suggested: entry.spec.suggested,
      members,
      byColumn,
      emptyColumns: flowColumns.filter((column) => byColumn[column].length === 0),
    };
  });

  const placed = new Set<string>();
  let totalMembers = 0;
  for (const flow of flows) {
    totalMembers += flow.members.length;
    for (const member of flow.members) placed.add(member.id);
  }

  const appTier = emptyAppTier();
  for (const declaration of model.declarations) {
    if (placed.has(declaration.id)) continue;
    const family = familyOf(declaration.kind);
    appTier[family].push({
      id: declaration.id,
      stableId: declaration.stableId,
      family,
      flowCount: appTierFlowCount(graph, flows, declaration.id, placed),
    });
  }

  const accounted = new Set(placed);
  for (const family of families) for (const entry of appTier[family]) accounted.add(entry.id);

  return {
    contractVersion: flowContractVersion,
    flows,
    appTier,
    unplaced: model.declarations.map((declaration) => declaration.id).filter((id) => !accounted.has(id)),
    duplication: placed.size === 0 ? 0 : Math.round((totalMembers / placed.size) * 100) / 100,
    coverage: model.declarations.length === 0 ? 0 : Math.round((placed.size / model.declarations.length) * 100) / 100,
  };
}

/**
 * How many flows an app-tier declaration serves. Direction is useless here -
 * `permission -> role` and `mutation -> capability` point opposite ways for the
 * same relationship - so this counts flows within two UNDIRECTED hops, where the
 * intermediate hop must itself be app-tier. That keeps roles and capabilities
 * attached to the flows they guard without letting design tokens reach every
 * flow through the target/persistence chain.
 */
function appTierFlowCount(graph: Graph, flows: Flow[], id: string, placed: ReadonlySet<string>): number {
  const near = new Set<string>();
  for (const neighbour of graph.neighbours.get(id) ?? []) {
    near.add(neighbour);
    if (placed.has(neighbour)) continue;
    for (const second of graph.neighbours.get(neighbour) ?? []) near.add(second);
  }
  let count = 0;
  for (const flow of flows) {
    if (flow.members.some((member) => near.has(member.id))) count += 1;
  }
  return count;
}
