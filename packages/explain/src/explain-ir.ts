/**
 * Explain IR: compiler truth translated into concepts a person can inspect.
 *
 *   Source DSL -> Compiler IR -> EXPLAIN IR -> view model -> renderer
 *
 * Its job is to hide compiler plumbing and preserve meaning. It makes no
 * presentation decisions at all, and the test it must keep passing is:
 *
 *   If changing UI copy, layout or visualization requires regenerating this,
 *   it is too close to the renderer.
 *
 * So, deliberately:
 *   - NO PROSE. A finding is `{kind, severity, subjects}`; English lives in a
 *     projection. Baking sentences in here would make wording a compiler
 *     contract and block verbosity modes, mobile copy, accessibility text,
 *     localization, CLI output and agent consumption.
 *   - NO COLUMNS. Trigger/Actions/Changes/Then is one visualization of a graph
 *     that is not a four-step pipeline. Steps carry semantic ROLES and the
 *     edges are kept, so a view may render columns, a tree, a table or a
 *     drilldown from the same data.
 *   - NO COUNTS AS TEXT, NO "2 more". Children are references; collapsing is
 *     the view's decision.
 *   - ONE RESOLUTION RULE, in the index. `d.id === x || d.stableId === x`
 *     scattered across a file is how bizarre bugs start.
 */
import type { Flow, FlowDecomposition } from "./flow-model.js";
import type { FlowIr } from "./flow-ir.js";
import type { WorkspaceDeclaration, WorkspaceModel } from "@slopmissle/dsl";
import type { AccessFacts } from "./access.js";

export const explainIrVersion = 1;

/** Identity and display identity together. Used wherever something is named. */
export interface UserRef {
  id: string;
  stableId: string;
  name: string;
  kind: string;
}

/**
 * What a step DOES IN THIS FLOW. Contextual, not intrinsic: the same view is
 * `trigger` in the flow it starts and `effect` in a flow that reaches it
 * downstream. What a thing IS in the language is `ref.kind`.
 *
 * There is no `render` role. Rendering is something that happens along an
 * edge (`state --refreshes--> view`), not a category of declaration.
 */
export type StepRole =
  | "trigger"
  | "action"
  | "read"
  | "change"
  | "resource"
  | "event"
  | "effect"
  | "presentation";

/**
 * How one step reaches another. Each kind has an invariant on the shape of its
 * endpoints; without them the graph decays into everything pointing at
 * everything with vaguely English names.
 *
 * Every edge points the way CAUSALITY flows, so the graph reads left to right:
 *
 *   Action       --calls-----> Mutation
 *   Mutation     --writes----> Entity
 *   Mutation     --emits-----> Event
 *   Event        --triggers--> Subscription
 *   Subscription --refreshes-> ServerState
 *   ServerState  --reads-----> Query
 *   View         --reads-----> ServerState
 *   View         --renders---> Component
 *
 * A declaration's syntax often runs the other way - a subscription declares
 * `on SomeEvent` - but this layer is about meaning, not AST orientation, so
 * those references are flipped on the way in. No verb is ever used in two
 * directions.
 */
export type RelationshipKind =
  | "calls" | "reads" | "writes" | "emits" | "triggers" | "refreshes" | "renders" | "navigates" | "retries";

/**
 * Who may invoke an operation. A boolean is too weak: "reachable by the public"
 * and "signed in but needing no particular capability" are different risks.
 */
/**
 * `public` is a deliberate choice; `ungated` is the absence of one. Collapsing
 * both into "open" made an accidental hole read as an intention.
 */
export type AccessMode = "public" | "authenticated" | "restricted" | "ungated" | "unknown";

/**
 * Provenance. Whenever this layer DERIVES a fact rather than reading it off the
 * declaration, it records why, so a surprising answer can be inspected without
 * going back into compiler internals.
 */
export interface AccessSource {
  kind: "declared" | "invoked-operation";
  ref?: UserRef;
}

export interface AccessRequirement {
  mode: AccessMode;
  capabilities: UserRef[];
  roles?: UserRef[];
  source: AccessSource;
}

export interface ExplainStep {
  ref: UserRef;
  role: StepRole;
  /** Flows this step also belongs to. Full list; the view may truncate. */
  sharedWith: UserRef[];
  /** Present only on operations. */
  access?: AccessRequirement;
}

/** Where a derived edge came from, so a surprising one can be inspected. */
export interface RelationshipSource {
  /** The raw reference property that produced it, e.g. `stores`, `on`, `emit`. */
  reference: string;
  /** True when the reference ran opposite to causality and was flipped. */
  flipped?: boolean;
}

export interface ExplainRelationship {
  /** Stable within a flow: `<from>|<kind>|<to>`. Two nodes may have several edges. */
  id: string;
  from: string;
  to: string;
  kind: RelationshipKind;
  source?: RelationshipSource;
}

export type FindingKind =
  | "missing-refresh"
  | "retry-cycle"
  | "ungated-operation";

export interface ExplainFinding {
  severity: "info" | "warning" | "error";
  kind: FindingKind;
  /** Stable ids the finding is about, subject first. */
  subjects: string[];
}

export type StartKind = "screen" | "route" | "schedule" | "webhook" | "queue" | "other";

/**
 * Counts come from EDGES, not from roles: an edge is a behaviour that happens,
 * a role is a classification. "reads: 5" was ambiguous between read-role steps,
 * reads edges, and distinct resources read.
 */
export interface ExplainFlowSummary {
  steps: number;
  sharedSteps: number;
  relationships: Record<RelationshipKind, number>;
  findings: { errors: number; warnings: number };
}

export interface ExplainFlow {
  id: string;
  name: string;
  start: { kind: StartKind; ref: UserRef };
  steps: ExplainStep[];
  relationships: ExplainRelationship[];
  findings: ExplainFinding[];
  summary: ExplainFlowSummary;
}

export interface ExplainContext {
  declaration(id: string): WorkspaceDeclaration | undefined;
  ref(id: string): UserRef | undefined;
  flowRef(flowId: string): UserRef | undefined;
}

/** Build the index once. Every lookup in this module goes through it. */
export function explainContext(model: WorkspaceModel, decomposition: FlowDecomposition): ExplainContext {
  const byAnyId = new Map<string, WorkspaceDeclaration>();
  for (const declaration of model.declarations) {
    byAnyId.set(declaration.id, declaration);
    byAnyId.set(declaration.stableId, declaration);
  }
  const flows = new Map(decomposition.flows.map((flow) => [flow.id, flow]));

  const declaration = (id: string): WorkspaceDeclaration | undefined => byAnyId.get(id);
  const ref = (id: string): UserRef | undefined => {
    const found = byAnyId.get(id);
    if (!found) return undefined;
    return { id: found.id, stableId: found.stableId, name: found.name, kind: found.kind };
  };
  const flowRef = (flowId: string): UserRef | undefined => {
    const flow = flows.get(flowId);
    if (!flow) return undefined;
    return { id: flow.id, stableId: flow.id, name: flow.name, kind: "flow" };
  };
  return { declaration, ref, flowRef };
}


const relationshipByPair: Array<[string, string, RelationshipKind]> = [
  ["action", "mutation", "calls"],
  ["workflow", "job", "calls"],
  ["mutation", "entity", "writes"],
  ["mutation", "event", "emits"],
  ["mutation", "query", "reads"],
  ["view", "serverState", "reads"],
  ["view", "query", "reads"],
  ["view", "component", "renders"],
  ["component", "component", "renders"],
  ["serverState", "query", "reads"],
  ["query", "entity", "reads"],
  ["subscription", "serverState", "refreshes"],
  ["action", "view", "navigates"],
  ["job", "job", "retries"],
];

/**
 * References whose SYNTAX runs opposite to causality. A subscription declares
 * `on SomeEvent`, so the reference is subscription -> event while the
 * notification travels event -> subscription. Flipping here keeps one canonical
 * direction per verb.
 */
const flippedPairs: Array<[string, string, RelationshipKind]> = [
  ["subscription", "event", "triggers"],
  ["effect", "event", "triggers"],
  ["workflow", "event", "triggers"],
  ["serverState", "subscription", "refreshes"],
];

function edgeId(from: string, kind: RelationshipKind, to: string): string {
  return `${from}|${kind}|${to}`;
}

function edgeFor(from: UserRef, to: UserRef, reference?: string): ExplainRelationship | undefined {
  const forward = relationshipByPair.find(([a, b]) => a === from.kind && b === to.kind)?.[2];
  if (forward) {
    const edge: ExplainRelationship = {
      id: edgeId(from.stableId, forward, to.stableId),
      from: from.stableId, to: to.stableId, kind: forward,
    };
    if (reference) edge.source = { reference };
    return edge;
  }
  const flipped = flippedPairs.find(([a, b]) => a === from.kind && b === to.kind)?.[2];
  if (flipped) {
    const edge: ExplainRelationship = {
      id: edgeId(to.stableId, flipped, from.stableId),
      from: to.stableId, to: from.stableId, kind: flipped,
    };
    if (reference) edge.source = { reference, flipped: true };
    return edge;
  }
  return undefined;
}

/**
 * Role is derived from POSITION, not from a kind lookup. The flow's own root is
 * always the trigger; everything else is classified by what it does, and a kind
 * with no better answer is a downstream consequence.
 */
export function roleOf(ref: UserRef, isRoot: boolean, writes: boolean): StepRole {
  if (isRoot) return "trigger";
  switch (ref.kind) {
    case "action": return "action";
    // An operation PERFORMS a change; the thing it changes is a resource.
    // Calling both "change" made `Swipe change` read as if Swipe did something.
    case "mutation": return "change";
    case "entity": case "type": case "trait": return "resource";
    case "event": return "event";
    case "query": case "serverState": return "read";
    // `presentation` means a UI artifact, not "a frontend thing". Local and
    // derived state are only incidentally about UI here - elsewhere they hold
    // a draft invoice or a retry count - so they are classified by USE, which
    // keeps role contextual and leaves `ref.kind` to say what they are.
    case "component": case "slot": case "fragment":
      return "presentation";
    case "localState": case "derivedState": case "sessionState":
      return writes ? "change" : "read";
    default: return "effect";
  }
}


export function explainFlow(
  flow: Flow,
  ir: FlowIr,
  decomposition: FlowDecomposition,
  model: WorkspaceModel,
  context = explainContext(model, decomposition),
  /**
   * Resolved access for the whole application. A step's requirement is a VIEW
   * of it rather than a second resolution; two resolvers over the same rules
   * is how a studio ends up disagreeing with its compiler.
   */
  resolved?: AccessFacts,
): ExplainFlow {
  const steps: ExplainStep[] = [];
  const relationships: ExplainRelationship[] = [];

  // What gets written. A mutation writes entities; a component writes local
  // state through a `state` reference. Derived state is computed and never
  // written, so it stays a read.
  const writtenIds = new Set(
    model.references
      .filter((reference) => {
        const from = context.declaration(reference.from);
        if (from?.kind === "mutation") return true;
        return reference.kind === "state";
      })
      .map((reference) => context.declaration(reference.to)?.id)
      .filter((id): id is string => id !== undefined),
  );

  const seen = new Set<string>();
  for (const column of Object.values(ir.columns)) {
    const walk = (node: (typeof column.nodes)[number]): void => {
      const ref = context.ref(node.member.id);
      // An invariant governs what is allowed; nothing happens at it during a
      // run. Listing it as a step implies otherwise.
      if (ref && ref.kind !== "invariant" && !seen.has(ref.id)) {
        seen.add(ref.id);
        const step: ExplainStep = {
          ref,
          role: roleOf(ref, ref.id === flow.rootId, writtenIds.has(ref.id)),
          sharedWith: node.member.sharedWith.map((id) => context.flowRef(id)).filter(isRef),
        };
        const access = accessOf(ref, context, resolved);
        if (access) step.access = access;
        steps.push(step);
      }
      node.children.forEach(walk);
    };
    column.nodes.forEach(walk);
  }

  // Edges come from every reference BETWEEN steps in this flow, not only from
  // parent/child pairs in the fold tree. Deriving them from the tree alone lost
  // action->mutation and mutation->event, which are the two most meaningful
  // edges a person reads.
  const inFlow = new Map(steps.map((step) => [step.ref.id, step.ref]));
  for (const reference of model.references) {
    const from = inFlow.get(reference.from);
    const to = inFlow.get(reference.to);
    if (!from || !to || from.id === to.id) continue;
    const edge = edgeFor(from, to, reference.kind);
    if (edge) addEdge(relationships, edge);
  }

  // Render loops are the healthy case, reported as information rather than a warning.
  for (const loop of ir.loops.filter((entry) => entry.kind === "render")) {
    const from = refStable(loop.fromId, context);
    const to = refStable(loop.toId, context);
    addEdge(relationships, { id: edgeId(from, "refreshes", to), from, to, kind: "refreshes" });
  }

  // Findings are computed over the TYPED edges, not over raw references.
  // Classifying any reference back into the trigger as a feedback cycle
  // reported `AddFamilyMember writes straight back into FindHouseholdByEmail`,
  // when the edge is `reads` - a mutation reading a query before it writes is
  // completely ordinary. A diagnostic that cannot be stated over the causal
  // graph does not belong here.
  const findings: ExplainFinding[] = [];
  const writes = relationships.filter((edge) => edge.kind === "writes");
  const refreshes = relationships.filter((edge) => edge.kind === "refreshes");
  // Only meaningful when the flow has a screen. A worker that writes and
  // refreshes nothing is doing exactly its job.
  const onScreen = flow.rootKind === "screen" || flow.rootKind === "route";
  if (onScreen && writes.length > 0 && refreshes.length === 0) {
    findings.push({
      severity: "warning",
      kind: "missing-refresh",
      subjects: [writes[0]!.from, ...writes.slice(1).map((edge) => edge.from)],
    });
  }
  for (const retry of relationships.filter((edge) => edge.kind === "retries")) {
    findings.push({ severity: "warning", kind: "retry-cycle", subjects: [retry.from, retry.to] });
  }
  const ungated = new Set<string>();
  for (const step of steps) {
    if (step.access?.mode !== "ungated") continue;
    // An action and the operation it resolves through are ONE gate. Reporting
    // both lists the same problem twice.
    const subject = step.access.source.ref?.stableId ?? step.ref.stableId;
    if (ungated.has(subject)) continue;
    ungated.add(subject);
    findings.push({ severity: "error", kind: "ungated-operation", subjects: [subject] });
  }


  return {
    id: flow.id,
    name: flow.name,
    start: { kind: startKind(flow.rootKind), ref: context.ref(flow.rootId) ?? unknownRef(flow.rootId) },
    steps,
    relationships,
    findings,
    summary: {
      steps: steps.length,
      sharedSteps: steps.filter((step) => step.sharedWith.length > 0).length,
      relationships: countEdges(relationships),
      findings: {
        errors: findings.filter((finding) => finding.severity === "error").length,
        warnings: findings.filter((finding) => finding.severity === "warning").length,
      },
    },
  };
}

function accessOf(ref: UserRef, context: ExplainContext, resolved?: AccessFacts): AccessRequirement | undefined {
  if (ref.kind !== "action" && ref.kind !== "mutation" && ref.kind !== "query") return undefined;
  const declaration = context.declaration(ref.id);
  if (!declaration) return undefined;

  let gated = declaration;
  let source: AccessSource = { kind: "declared" };

  // An action declares no gate of its own; the operation it invokes does.
  // Reading the action alone reports "open", which is both wrong and the most
  // dangerous thing this layer could assert - so an unresolved action is
  // `unknown`, never `open`.
  if (declaration.kind === "action") {
    const named = declaration.properties["mutation"];
    const target = typeof named === "string" ? context.ref(`mutation:${named}`) : undefined;
    const targetDeclaration = target && context.declaration(target.id);
    if (!targetDeclaration || !target) {
      return { mode: "unknown", capabilities: [], source: { kind: "invoked-operation" } };
    }
    gated = targetDeclaration;
    source = { kind: "invoked-operation", ref: target };
  }

  const raw = gated.properties["capabilities"];
  const names = Array.isArray(raw) ? raw.filter((value): value is string => typeof value === "string") : [];
  const capabilities = names.map((name) => context.ref(`capability:${name}`)).filter(isRef);
  if (capabilities.length > 0) return { mode: "restricted", capabilities, source };

  // No capability required. In an app that authenticates, that still means
  // "any signed-in member". In an app with no authentication at all, nothing
  // is standing between this operation and the public - which is absence of a
  // decision, not a decision, so it is `ungated`.
  return { mode: (resolved ? !resolved.unauthenticated : authenticates(context)) ? "authenticated" : "ungated", capabilities: [], source };
}

function startKind(rootKind: string): StartKind {
  return rootKind === "screen" || rootKind === "route" || rootKind === "schedule"
    || rootKind === "webhook" || rootKind === "queue" ? rootKind : "other";
}

/** Edges arrive from two passes; the same edge must never be listed twice. */
function addEdge(into: ExplainRelationship[], edge: ExplainRelationship): void {
  if (into.some((existing) => existing.id === edge.id)) return;
  into.push(edge);
}

const allRelationshipKinds: readonly RelationshipKind[] = [
  "calls", "reads", "writes", "emits", "triggers", "refreshes", "renders", "navigates", "retries",
];

function countEdges(edges: ExplainRelationship[]): Record<RelationshipKind, number> {
  const counts = Object.fromEntries(allRelationshipKinds.map((kind) => [kind, 0])) as Record<RelationshipKind, number>;
  for (const edge of edges) counts[edge.kind] += 1;
  return counts;
}

/** Does this application authenticate anyone at all? */
function authenticates(context: ExplainContext): boolean {
  return context.declaration("authentication:AppAuth") !== undefined;
}

const isRef = (value: UserRef | undefined): value is UserRef => value !== undefined;
const refStable = (id: string, context: ExplainContext): string => context.ref(id)?.stableId ?? id;
const unknownRef = (id: string): UserRef => ({ id, stableId: id, name: id, kind: "" });
