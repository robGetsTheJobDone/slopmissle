/**
 * Strip view model: the pure projection behind the four-column flow strip.
 *
 * The four columns are TRIGGER, ACTIONS, CHANGES, THEN and they occupy fixed
 * positions. Content varies by root kind - a worker flow's first column holds a
 * schedule or a webhook, not a screen - but position never does. Positional
 * constancy is the finding that pays back with practice; content uniformity is
 * not, so this module never reorders, pads, hides or collapses an empty column
 * away. An empty column is projected with `empty: true` and a quiet blank
 * label, and the DOM layer renders it visibly blank. Schema violations produce
 * confident misreading in experts, who fill in what the pattern predicts rather
 * than what is there, so a blank beat has to stay blank.
 *
 * Everything here is pure and DOM-free; `strip.ts` renders it.
 */
import { flowColumns, type Flow, type FlowColumn, type FlowMember, type FlowRootKind } from "./flow-model.js";
import { blankLabelFor, type CellNode, type ExitKind, type FlowIr, type FlowLoop } from "./flow-ir.js";
import { labelFor, type Label } from "./labels.js";

/**
 * One flow fits one screen. The corpus measures a median of 17 members and a
 * largest flow of 27, so 27 is the point past which the layout stops paying.
 * Beyond it columns collapse to counts BEFORE the strip is allowed to scroll.
 */
export const stripBudget = 27;

/** Below this width the four columns stack to one per beat, keeping order. */
export const stripStackBreakpoint = 480;

/** Column headings, in the one order they are ever rendered. */
export const stripHeadings: Record<FlowColumn, string> = {
  trigger: "TRIGGER",
  actions: "ACTIONS",
  changes: "CHANGES",
  then: "THEN",
};

export type StripLayout = "columns" | "stacked";

/** Per-member state the workspace model cannot carry on a declaration itself. */
export interface StripCellState {
  /** Commented-out nodes render struck through and dimmed, still present. */
  disabled?: boolean;
  /** Forces the unresolved treatment even when a declaration was found. */
  unresolved?: boolean;
  /** Another flow changed this declaration since the author last looked. */
  impacted?: boolean;
}

/** The bit of a declaration a cell shows. Resolved by the caller from the model. */
export interface StripDeclarationInfo {
  kind: string;
  name: string;
}

/**
 * A cell plus the chain hanging off it inside its own column.
 *
 * A column is not a list. `mutation -> event -> workflow -> job` is one chain
 * and one event with three subscribers is one fan-out, and flattening either
 * into four peers states something false about the application. The head is
 * rendered; the rest is behind the badge until it is asked for.
 */
export interface StripChainNode {
  cell: StripCell;
  children: StripChainNode[];
  /** Longest chain below this node. 0 when it is a leaf. */
  depth: number;
  /** Direct children, the number on the collapsed badge. */
  fanout: number;
}

/** An edge that leaves the flow, drawn as a chip addressed to the flow it reaches. */
export interface StripExitView {
  column: FlowColumn;
  fromId: string;
  kind: ExitKind;
  targetFlowId: string;
  targetFlowName: string;
}

export interface StripContext {
  /** Resolve a member's declaration. `undefined` marks an unresolved reference. */
  declaration(member: FlowMember): StripDeclarationInfo | undefined;
  /** Extra per-member state (disabled, impact, forced unresolved). */
  state?(member: FlowMember): StripCellState | undefined;
  /** Label resolver; defaults to the label layer with a keyword-echo fallback. */
  label?(kind: string): Label;
  /** Member count past which columns collapse to counts. Defaults to `stripBudget`. */
  budget?: number;
  /** Columns the author expanded while the strip is over budget. */
  expanded?: ReadonlyArray<FlowColumn>;
  /**
   * OPTIONAL (added): the flow's topology. Without it a column projects as the
   * flat list `flow-model` gives - every cell its own root, no exits, no loops -
   * which is honest but says less than the source does.
   */
  ir?: FlowIr;
  /** Chain heads the author expanded in place, by declaration id. */
  openChains?: ReadonlyArray<string>;
}

export interface StripCell {
  /** Declaration id from the workspace model. */
  id: string;
  stableId: string;
  column: FlowColumn;
  depth: number;
  kind: string;
  /** Declaration name, or the name half of the id when unresolved. */
  name: string;
  /** Human phrase plus canonical keyword. Both are always rendered. */
  label: Label;
  /** Ids of every other flow holding this declaration. */
  sharedWith: string[];
  shared: boolean;
  disabled: boolean;
  unresolved: boolean;
  impacted: boolean;
}

export interface StripColumnView {
  column: FlowColumn;
  heading: string;
  cells: StripCell[];
  count: number;
  /** No members at all. Renders visibly blank with `blankLabel`. */
  empty: boolean;
  blankLabel: string;
  /** Over budget and not expanded: render the count, not the cells. */
  collapsed: boolean;
  /** The column's forest. One root per cell when there is no topology to read. */
  nodes: StripChainNode[];
  /** Edges leaving the flow from this column, addressed to a named flow. */
  exits: StripExitView[];
}

export interface StripView {
  flowId: string;
  flowName: string;
  rootKind: FlowRootKind;
  rootId: string;
  suggested: boolean;
  /** Always four entries, always trigger/actions/changes/then. */
  columns: StripColumnView[];
  memberCount: number;
  budget: number;
  overBudget: boolean;
  /** Cycles back to this flow's own TRIGGER, already labelled in plain language. */
  loops: FlowLoop[];
  /** Every exit, in column order; `columns[].exits` is the same list split up. */
  exits: StripExitView[];
  /**
   * The flow writes and nothing refreshes what the trigger reads. A quiet
   * warning, never an error: it is a strong smell, not a proof, and a worker
   * flow that writes has no screen to refresh in the first place.
   */
  missingRenderLoop: boolean;
}

/**
 * Resolve a label without depending on the label layer being implemented yet.
 * A kind with no accurate short phrase echoes its own keyword, which is exactly
 * what the contract asks for rather than inventing a lossy phrase.
 */
export function safeLabel(kind: string, resolve: (kind: string) => Label = labelFor): Label {
  try {
    const label = resolve(kind);
    if (label && typeof label.keyword === "string" && typeof label.human === "string") return label;
  } catch {
    // The label layer is a parallel contract; fall through to the keyword echo.
  }
  return { keyword: kind, human: kind, gloss: "", aliases: [kind] };
}

/** Declaration ids are `<kind>:<name>`; split one for an unresolved reference. */
export function splitMemberId(id: string): StripDeclarationInfo {
  const marker = id.indexOf(":");
  if (marker <= 0) return { kind: id, name: id };
  return { kind: id.slice(0, marker), name: id.slice(marker + 1) };
}

/** Which layout a given container width gets. Order and labels survive both. */
export function stripLayout(width: number): StripLayout {
  return width > 0 && width <= stripStackBreakpoint ? "stacked" : "columns";
}

function cellFor(member: FlowMember, context: StripContext): StripCell {
  const found = context.declaration(member);
  const state = context.state?.(member) ?? {};
  const info = found ?? splitMemberId(member.id);
  const sharedWith = [...member.sharedWith];
  return {
    id: member.id,
    stableId: member.stableId,
    column: member.column,
    depth: member.depth,
    kind: info.kind,
    name: info.name,
    label: safeLabel(info.kind, context.label),
    sharedWith,
    shared: sharedWith.length > 0,
    disabled: state.disabled === true,
    unresolved: found === undefined || state.unresolved === true,
    impacted: state.impacted === true,
  };
}

/**
 * Members for one column, in document order. `byColumn` is authoritative when
 * present; otherwise the flat member list is filtered, so a fixture or an
 * in-progress decomposition still projects.
 */
function membersOf(flow: Flow, column: FlowColumn): FlowMember[] {
  const bucketed = flow.byColumn?.[column];
  if (bucketed) return [...bucketed];
  return flow.members.filter((member) => member.column === column);
}

/** Turn one IR node into a chain node, resolving each member into a cell. */
function chainNode(node: CellNode, context: StripContext): StripChainNode {
  return {
    cell: cellFor(node.member, context),
    children: node.children.map((child) => chainNode(child, context)),
    depth: node.depth,
    fanout: node.fanout,
  };
}

/** Every cell in a forest, depth first, so the flat `cells` list stays complete. */
function flatten(nodes: StripChainNode[], into: StripCell[] = []): StripCell[] {
  for (const node of nodes) {
    into.push(node.cell);
    flatten(node.children, into);
  }
  return into;
}

/** Project one flow into the strip. Columns are always four, always in order. */
export function stripView(flow: Flow, context: StripContext): StripView {
  const budget = context.budget ?? stripBudget;
  const expanded = new Set(context.expanded ?? []);
  const overBudget = flow.members.length > budget;
  const ir = context.ir;
  const exits = (ir?.exits ?? []).map<StripExitView>((exit) => ({
    column: exit.fromColumn,
    fromId: exit.fromId,
    kind: exit.kind,
    targetFlowId: exit.targetFlowId,
    targetFlowName: exit.targetFlowName,
  }));
  const columns = flowColumns.map<StripColumnView>((column) => {
    const columnIr = ir?.columns[column];
    const nodes = columnIr
      ? columnIr.nodes.map((node) => chainNode(node, context))
      : membersOf(flow, column).map((member) => ({ cell: cellFor(member, context), children: [], depth: 0, fanout: 0 }));
    const cells = flatten(nodes);
    const empty = cells.length === 0;
    return {
      column,
      heading: stripHeadings[column],
      cells,
      count: cells.length,
      empty,
      // Column- and root-specific wording where the topology knows the root
      // kind; the quiet generic blank only when it does not.
      blankLabel: columnIr?.blankLabel ?? blankLabelFor(column, flow.rootKind),
      // An empty beat is never collapsed: a count of zero would read as padding.
      collapsed: overBudget && !empty && !expanded.has(column),
      nodes,
      exits: exits.filter((exit) => exit.column === column),
    };
  });
  return {
    flowId: flow.id,
    flowName: flow.name,
    rootKind: flow.rootKind,
    rootId: flow.rootId,
    suggested: flow.suggested,
    columns,
    memberCount: flow.members.length,
    budget,
    overBudget,
    loops: [...(ir?.loops ?? [])],
    exits,
    missingRenderLoop: ir?.missingRenderLoop === true,
  };
}

/** One-line summary under the flow name: root kind plus size against budget. */
export function stripSummary(view: StripView): string {
  const size = `${view.memberCount} declaration${view.memberCount === 1 ? "" : "s"}`;
  return view.overBudget ? `${view.rootKind} · ${size} · over budget, columns collapsed` : `${view.rootKind} · ${size}`;
}
