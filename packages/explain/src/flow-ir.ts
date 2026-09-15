/**
 * Flow IR: the strip's topology, computed once so the renderer stays dumb.
 *
 * `flow-model.ts` decides MEMBERSHIP - which declarations belong to a flow and
 * in which column. It produces a flat list per column, which cannot express
 * what the corpus actually contains:
 *
 *   - chains      mutation -> event -> workflow -> job  (depth, not a list)
 *   - fan-out     one event -> 3 subscriptions + an outbox  (a tree)
 *   - exits       an action that navigates to another flow  (a cross edge)
 *   - loops       serverState refreshOn the event its own action emitted
 *                 (returns to TRIGGER; it does not go forward to THEN)
 *
 * This layer turns membership into that shape. Columns keep fixed positions -
 * positional constancy is the part the research supports - while a CELL may
 * hold a graph. Edges that leave the flow are addressed to a NAMED FLOW, never
 * routed as a wire: with declarations shared across flows at 1.68x, addressing
 * beats routing.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields or new enum
 * members only.
 */
import { flowColumns, type Flow, type FlowColumn, type FlowDecomposition, type FlowMember } from "./flow-model.js";
import { labelFor, type Label } from "./labels.js";

export const flowIrContractVersion = 1;

/** A member plus the sub-graph hanging off it inside its own column. */
export interface CellNode {
  member: FlowMember;
  /** Downstream hops inside the same column, document-ordered. */
  children: CellNode[];
  /** Longest chain below this node. 0 when it is a leaf. */
  depth: number;
  /** Direct children count, for the collapsed badge. */
  fanout: number;
}

/** Why an edge leaves this flow. */
export type ExitKind = "navigate" | "emit" | "invoke" | "refresh";

/** An edge to another flow, drawn as a chip in the column it leaves from. */
export interface FlowExit {
  fromColumn: FlowColumn;
  /** Declaration id the edge leaves from. */
  fromId: string;
  kind: ExitKind;
  targetFlowId: string;
  targetFlowName: string;
}

/**
 * Classification of a cycle that returns to this flow's own trigger.
 *
 * `render` is the healthy loop every interactive screen should have: the
 * action's event refreshes the data the screen reads. Its ABSENCE on a flow
 * that writes is usually a bug - the screen will not update after the press.
 * `feedback` writes back to something the trigger reads without an event
 * boundary. `cascade` re-enters through a retrying workflow or job.
 */
export type LoopKind = "render" | "feedback" | "cascade";

export interface FlowLoop {
  kind: LoopKind;
  /** The declaration that closes the loop (subscription, effect, workflow). */
  fromId: string;
  /** The trigger-column declaration it returns to. */
  toId: string;
  /** Plain-language label, e.g. "the list refreshes after a mission is queued". */
  label: string;
}

export interface ColumnIr {
  column: FlowColumn;
  /** Roots of this column's forest. Empty renders as an honest blank. */
  nodes: CellNode[];
  /** Total members including chain descendants. */
  size: number;
  /** Column-specific blank wording, e.g. "nothing to do on this screen". */
  blankLabel: string;
}

export interface FlowIr {
  contractVersion: number;
  flowId: string;
  columns: Record<FlowColumn, ColumnIr>;
  exits: FlowExit[];
  loops: FlowLoop[];
  /** True when the flow writes but has no `render` loop. A likely bug. */
  missingRenderLoop: boolean;
}

/**
 * OPTIONAL (added): the slice of the workspace model this layer reads.
 *
 * `Flow` carries membership but no edges, and edges are the whole point of this
 * layer, so the typed references have to come in from somewhere. A structural
 * shape rather than `WorkspaceModel` itself keeps the module testable with a
 * hand-written graph and keeps the DSL package out of the strip's import graph.
 * Omitting it degrades honestly: every member becomes its own root, and there
 * are no exits and no loops, which is exactly the flat list `flow-model` gives.
 */
export interface FlowIrGraph {
  declarations: ReadonlyArray<{ id: string; kind: string }>;
  references: ReadonlyArray<{ from: string; to: string; kind: string }>;
}

/**
 * Kinds that point AT their producer, so the reference has to be reversed
 * before it is a chain. `subscription -> event` is written by the consumer;
 * drawn, the event comes first and the subscription hangs off it. Mirrors
 * `flow-model`'s reverse-walk set, which is what put these members in the
 * column in the first place.
 */
const consumerKinds: ReadonlySet<string> = new Set([
  "subscription",
  "workflow",
  "effect",
  "job",
  "outbox",
  "invariant",
  "localState",
  "derivedState",
]);

/**
 * The reference PROPERTIES that name what a consumer hangs off, as opposed to
 * what it drives. Both are written from the consumer, so the source kind alone
 * cannot orient the edge: a workflow names the `event` it starts from AND the
 * `jobs` it runs, and reversing both would hang the workflow off its own job.
 */
const upstreamProperties: ReadonlySet<string> = new Set([
  "event",
  "events",
  "entity",
  "owner",
  "source",
  "consumers",
  "on",
  "for",
]);

/**
 * The only targets an exit may name: the declarations another flow is BUILT on.
 *
 * An exit chip claims control leaves for somewhere else, so the target has to be
 * a handoff - an event another flow reacts to, a screen it starts at, the work
 * it runs. Shared DATA is not a handoff and neither is shared furniture: an
 * entity, a query or a navigation component quoted by eleven flows would put a
 * chip on all eleven and say nothing, which is the 1.68x explosion the
 * addressing rule exists to avoid. The cell's shared-with badge already carries
 * that fact.
 */
const handoffKinds: ReadonlySet<string> = new Set([
  "view",
  "event",
  "subscription",
  "workflow",
  "job",
  "outbox",
  "effect",
]);

/** Reference properties by which a screen's server state re-reads itself. */
const refreshKinds: ReadonlySet<string> = new Set(["subscriptions", "subscription", "refreshOn", "refresh", "on"]);

/** Then-column kinds that can re-enter a flow on their own, without a press. */
const reentrantKinds: ReadonlySet<string> = new Set(["workflow", "job", "effect", "outbox"]);

/** Root kinds collapse to three blank vocabularies: a screen, a worker, or neither. */
type RootFamily = "screen" | "worker" | "unknown";

function rootFamily(rootKind: string): RootFamily {
  if (rootKind === "screen" || rootKind === "route") return "screen";
  if (rootKind === "schedule" || rootKind === "queue" || rootKind === "webhook") return "worker";
  return "unknown";
}

/**
 * A blank beat is a claim about the application, so it is worded as one. The
 * ACTIONS blank on a read-only screen says there is nothing to do on it; the
 * same blank on a worker says nobody presses anything there at all. Generic
 * wording would let an expert fill in what the pattern predicts instead of
 * reading what is there, which is the failure this whole column guards against.
 */
const blankLabels: Readonly<Record<FlowColumn, Readonly<Record<RootFamily, string>>>> = {
  trigger: {
    screen: "no screen opens this flow",
    worker: "nothing schedules or calls this worker",
    unknown: "nothing starts this flow",
  },
  actions: {
    screen: "nothing to do on this screen",
    worker: "this worker runs on its own; nobody presses anything",
    unknown: "nothing here is dispatched by hand",
  },
  changes: {
    screen: "this screen only reads; it writes nothing",
    worker: "this worker only reads; it writes nothing",
    unknown: "nothing is written",
  },
  then: {
    screen: "nothing happens after the press",
    worker: "the run ends here; nothing follows",
    unknown: "nothing follows",
  },
};

/** Column-specific blank wording. Never generic: a blank is a fact about the app. */
export function blankLabelFor(column: FlowColumn, rootKind: string): string {
  return blankLabels[column][rootFamily(rootKind)];
}

/**
 * The label layer is a parallel contract and may throw. Vocabulary is worth
 * having and worth doing without, so a failure degrades to the keyword rather
 * than taking the topology down with it.
 */
function humanOf(kind: string, resolve: (kind: string) => Label = labelFor): string {
  try {
    const label = resolve(kind);
    if (label && typeof label.human === "string" && label.human.length > 0) return label.human;
  } catch {
    // Fall through to the keyword echo.
  }
  return kind;
}

/** Declaration ids are `<kind>:<Name>`. */
function nameOf(id: string): string {
  const marker = id.indexOf(":");
  return marker <= 0 ? id : id.slice(marker + 1);
}

function kindOfId(id: string): string {
  const marker = id.indexOf(":");
  return marker <= 0 ? id : id.slice(0, marker);
}

/** `MyMembershipApplications` -> `my membership applications`. */
function words(id: string): string {
  const name = nameOf(id)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .trim();
  return name.length === 0 ? id : name.toLowerCase();
}

interface Resolver {
  kind(id: string): string;
  order(id: string): number;
}

function resolverFor(graph: FlowIrGraph | undefined): Resolver {
  const kinds = new Map<string, string>();
  const order = new Map<string, number>();
  graph?.declarations.forEach((declaration, index) => {
    kinds.set(declaration.id, declaration.kind);
    order.set(declaration.id, index);
  });
  return {
    kind: (id) => kinds.get(id) ?? kindOfId(id),
    order: (id) => order.get(id) ?? Number.MAX_SAFE_INTEGER,
  };
}

/** Members of one column in document order, tolerating a partial `byColumn`. */
function membersOf(flow: Flow, column: FlowColumn): FlowMember[] {
  const bucketed = flow.byColumn?.[column];
  return bucketed ? [...bucketed] : flow.members.filter((member) => member.column === column);
}

/**
 * One column's forest. Edges are the typed references between two members of
 * the same column, oriented producer-first, and each node keeps the FIRST
 * parent that does not close a cycle: `derivedState` points at both the state
 * it derives from and the component that consumes it, and only one of those can
 * be the chain.
 */
function forestOf(members: FlowMember[], graph: FlowIrGraph | undefined, resolve: Resolver): CellNode[] {
  const index = new Map(members.map((member) => [member.id, member]));
  const parentOf = new Map<string, string>();
  const childrenOf = new Map<string, string[]>();

  const closesCycle = (parent: string, child: string): boolean => {
    let walker: string | undefined = parent;
    const seen = new Set<string>();
    while (walker !== undefined) {
      if (walker === child) return true;
      if (seen.has(walker)) return true;
      seen.add(walker);
      walker = parentOf.get(walker);
    }
    return false;
  };

  for (const reference of graph?.references ?? []) {
    if (reference.from === reference.to) continue;
    if (!index.has(reference.from) || !index.has(reference.to)) continue;
    const reversed = consumerKinds.has(resolve.kind(reference.from)) && upstreamProperties.has(reference.kind);
    const parent = reversed ? reference.to : reference.from;
    const child = reversed ? reference.from : reference.to;
    if (parentOf.has(child)) continue;
    if (closesCycle(parent, child)) continue;
    parentOf.set(child, parent);
    const siblings = childrenOf.get(parent);
    if (siblings) siblings.push(child);
    else childrenOf.set(parent, [child]);
  }

  const documentOrder = (left: string, right: string): number => resolve.order(left) - resolve.order(right);
  const build = (id: string): CellNode => {
    const children = [...(childrenOf.get(id) ?? [])].sort(documentOrder).map(build);
    let depth = 0;
    for (const child of children) depth = Math.max(depth, child.depth + 1);
    return { member: index.get(id)!, children, depth, fanout: children.length };
  };

  return members.filter((member) => !parentOf.has(member.id)).map((member) => build(member.id));
}

function exitKindOf(referenceKind: string, targetKind: string): ExitKind {
  if (targetKind === "view" || referenceKind === "navigate" || referenceKind === "view") return "navigate";
  if (targetKind === "event" || referenceKind === "event" || referenceKind === "events") return "emit";
  if (refreshKinds.has(referenceKind) || targetKind === "serverState" || targetKind === "query") return "refresh";
  return "invoke";
}

/**
 * Edges that leave the flow, addressed to the flow they arrive in.
 *
 * An edge leaves when its target belongs to a flow the SOURCE does not. Both
 * endpoints sitting in the same other flow is shared membership, not a
 * departure, and drawing it would put a chip on every flow that happens to
 * quote the same subscription. One chip per source, kind and destination: with
 * duplication at 1.68x, a chip per target declaration explodes.
 */
function exitsOf(flow: Flow, decomposition: FlowDecomposition, graph: FlowIrGraph | undefined, resolve: Resolver): FlowExit[] {
  const index = new Map(flow.members.map((member) => [member.id, member]));
  const names = new Map(decomposition.flows.map((entry) => [entry.id, entry.name]));
  const exits: FlowExit[] = [];
  const seen = new Set<string>();
  for (const reference of graph?.references ?? []) {
    const from = index.get(reference.from);
    const to = index.get(reference.to);
    if (!from || !to || from.id === to.id) continue;
    const targetKind = resolve.kind(to.id);
    if (!handoffKinds.has(targetKind)) continue;
    const held = new Set(from.sharedWith);
    for (const targetFlowId of to.sharedWith) {
      if (targetFlowId === flow.id || held.has(targetFlowId)) continue;
      const kind = exitKindOf(reference.kind, targetKind);
      const key = `${from.column}|${from.id}|${kind}|${targetFlowId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      exits.push({
        fromColumn: from.column,
        fromId: from.id,
        kind,
        targetFlowId,
        targetFlowName: names.get(targetFlowId) ?? targetFlowId,
      });
    }
  }
  return exits;
}

function loopLabel(kind: LoopKind, fromId: string, toId: string, resolve: Resolver): string {
  const fromWords = words(fromId);
  const toWords = words(toId);
  const fromHuman = humanOf(resolve.kind(fromId));
  if (kind === "render") return `${toWords} refreshes after ${fromWords}, the ${fromHuman} it listens to`;
  if (kind === "cascade") return `${fromWords}, a ${fromHuman}, re-enters this flow at ${toWords}`;
  return `${fromWords}, a ${fromHuman}, reaches straight back into ${toWords} with no event in between`;
}

/**
 * Cycles that return to the flow's own TRIGGER column.
 *
 * Direction has to be read, not assumed. `serverState -> subscriptions ->
 * subscription` is written from the trigger outwards but the data travels back:
 * that is the render loop. `component -> emittedEvents -> event` is written the
 * same way round and is ordinary forward flow, so only a server state re-read
 * counts. Everything pointing BACK at the trigger is a loop: through a workflow
 * or job it is a cascade, and anything else reached the screen's data directly.
 */
function loopsOf(flow: Flow, graph: FlowIrGraph | undefined, resolve: Resolver): FlowLoop[] {
  const index = new Map(flow.members.map((member) => [member.id, member]));
  const loops: FlowLoop[] = [];
  const seen = new Set<string>();
  const push = (kind: LoopKind, fromId: string, toId: string): void => {
    const key = `${fromId}|${toId}`;
    if (seen.has(key)) return;
    seen.add(key);
    loops.push({ kind, fromId, toId, label: loopLabel(kind, fromId, toId, resolve) });
  };
  for (const reference of graph?.references ?? []) {
    const from = index.get(reference.from);
    const to = index.get(reference.to);
    if (!from || !to || from.id === to.id) continue;
    const backwards = to.column === "trigger" && from.column !== "trigger";
    const forwards = from.column === "trigger" && to.column !== "trigger";
    if (backwards) {
      push(reentrantKinds.has(resolve.kind(from.id)) ? "cascade" : "feedback", from.id, to.id);
    } else if (forwards && resolve.kind(from.id) === "serverState" && refreshKinds.has(reference.kind)) {
      push("render", to.id, from.id);
    }
  }
  return loops;
}

/** Build the topology for one flow. Pure. */
export function flowIr(flow: Flow, decomposition: FlowDecomposition, graph?: FlowIrGraph): FlowIr {
  const resolve = resolverFor(graph);
  const columns = {} as Record<FlowColumn, ColumnIr>;
  for (const column of flowColumns) {
    const members = membersOf(flow, column);
    columns[column] = {
      column,
      nodes: forestOf(members, graph, resolve),
      size: members.length,
      blankLabel: blankLabelFor(column, flow.rootKind),
    };
  }
  const loops = loopsOf(flow, graph, resolve);
  return {
    contractVersion: flowIrContractVersion,
    flowId: flow.id,
    columns,
    exits: exitsOf(flow, decomposition, graph, resolve),
    loops,
    // A flow that writes and never refreshes what the screen reads will look
    // frozen after the button is pressed. Quiet, not fatal: worker flows write
    // with no screen to update, and they have no CHANGES-to-trigger loop either.
    missingRenderLoop: columns.changes.size > 0 && !loops.some((loop) => loop.kind === "render"),
  };
}
