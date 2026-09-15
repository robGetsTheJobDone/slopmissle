/**
 * Studio App Model: a thin derived index over Explain IR.
 *
 *   .slop -> Compiler IR -> Explain IR -> STUDIO APP MODEL -> Studio UI
 *
 * Explain IR stays the semantic truth. This exists only to answer the six
 * questions a person has when they open an application they did not write:
 *
 *   What screens exist?        surfaces
 *   What can users do?         behaviors
 *   What data exists?          resources
 *   What happens by itself?    automations
 *   Who can do what?           access, aggregated onto behaviors and issues
 *   What is wrong?             issues
 *
 * It holds no prose, for the same reason Explain IR holds none.
 */
import type {
  AccessRequirement, ExplainFinding, ExplainFlow, ExplainRelationship, UserRef,
} from "./explain-ir.js";
import type { AccessFacts } from "./access.js";

export const studioModelVersion = 1;

/** One hop of the causal chain behind a behavior. */
export interface TraceStep {
  ref: UserRef;
  /** How the previous step reached this one. Absent on the first hop. */
  via?: ExplainRelationship["kind"];
}

export interface BehaviorOutcome {
  kind: "creates" | "changes" | "refreshes" | "announces";
  target: UserRef;
}

export interface StudioBehavior {
  ref: UserRef;
  /** The surface a person starts this from. */
  startsOn?: UserRef;
  outcomes: BehaviorOutcome[];
  access?: AccessRequirement;
  /** The full causal path, for a "how it works" disclosure. */
  trace: TraceStep[];
}

export interface StudioSurface {
  ref: UserRef;
  flowId: string;
  /** What it shows. */
  reads: UserRef[];
  /** The UI it is built from. */
  presents: UserRef[];
  /** What a person can do here. */
  behaviors: UserRef[];
}

export interface StudioResource {
  ref: UserRef;
  usedBy: UserRef[];
  readBy: UserRef[];
  changedBy: UserRef[];
}

export interface StudioAutomation {
  /** The event that starts it. */
  on: UserRef;
  /** What runs in response. */
  runs: UserRef[];
  /** What ends up refreshed. */
  refreshes: UserRef[];
}

export interface StudioIssue {
  finding: ExplainFinding;
  /**
   * Where it was found. Absent for a finding that belongs to the application
   * rather than to one journey - grouping by surface must not lose those.
   */
  flowId?: string;
  flowName?: string;
}

/**
 * The grid. Derived here rather than in Explain IR: resolved access is a fact,
 * a matrix is a shape for looking at facts.
 */
export interface StudioAccessCell {
  subject: string;
  operation: string;
  allowed: boolean;
  /** Short reason, for a tooltip. Never a sentence. */
  via: string;
}

export interface StudioAccessGrid {
  subjects: Array<{ id: string; name: string; kind: "anonymous" | "role" }>;
  operations: UserRef[];
  cells: StudioAccessCell[];
  /** Reachable with no authentication at all. */
  publicOperations: UserRef[];
  /** The application declares no authentication whatsoever. */
  unauthenticated: boolean;
}

/**
 * The grid. Derived here rather than in Explain IR: resolved access is a fact,
 * a matrix is one shape for looking at facts.
 */
export interface StudioAccessCell {
  subject: string;
  operation: string;
  allowed: boolean;
  /** Short reason for a tooltip. Never a sentence. */
  via: string;
}

export interface StudioAccessGrid {
  subjects: Array<{ id: string; name: string; kind: "anonymous" | "role" }>;
  operations: UserRef[];
  cells: StudioAccessCell[];
  publicOperations: UserRef[];
  unauthenticated: boolean;
}

export interface StudioCounts {
  surfaces: number;
  behaviors: number;
  resources: number;
  automations: number;
  issues: number;
}

export interface StudioAppModel {
  version: number;
  slug: string;
  name: string;
  counts: StudioCounts;
  surfaces: StudioSurface[];
  behaviors: StudioBehavior[];
  resources: StudioResource[];
  automations: StudioAutomation[];
  issues: StudioIssue[];
  /** Absent when no access facts were supplied. */
  access?: StudioAccessGrid;
}

const byStableId = (refs: UserRef[]): UserRef[] => {
  const seen = new Map<string, UserRef>();
  for (const ref of refs) if (!seen.has(ref.stableId)) seen.set(ref.stableId, ref);
  return [...seen.values()];
};

export function studioAppModel(
  slug: string,
  name: string,
  flows: ExplainFlow[],
  facts?: AccessFacts,
  /** Findings that belong to the application rather than to one flow. */
  systemFindings: ExplainFinding[] = [],
): StudioAppModel {
  const refOf = new Map<string, UserRef>();
  for (const flow of flows) for (const step of flow.steps) refOf.set(step.ref.stableId, step.ref);

  const out = (flow: ExplainFlow, from: string, kind: ExplainRelationship["kind"]): UserRef[] =>
    flow.relationships.filter((edge) => edge.from === from && edge.kind === kind)
      .map((edge) => refOf.get(edge.to)).filter((ref): ref is UserRef => ref !== undefined);

  // ---- surfaces: a flow that a person opens ------------------------------
  const surfaces: StudioSurface[] = flows
    .filter((flow) => flow.start.kind === "screen" || flow.start.kind === "route")
    .map((flow) => ({
      ref: flow.start.ref,
      flowId: flow.id,
      reads: out(flow, flow.start.ref.stableId, "reads"),
      presents: byStableId(flow.steps.filter((step) => step.role === "presentation").map((step) => step.ref)),
      behaviors: flow.steps.filter((step) => step.role === "action").map((step) => step.ref),
    }));

  // ---- behaviors: something meaningful the application can do -------------
  const behaviors: StudioBehavior[] = [];
  for (const flow of flows) {
    for (const step of flow.steps.filter((candidate) => candidate.role === "action")) {
      if (behaviors.some((existing) => existing.ref.stableId === step.ref.stableId)) continue;

      // Walk the causal chain from the action, breadth-first, keeping how each
      // hop was reached so a person can see why the chain goes where it does.
      const trace: TraceStep[] = [{ ref: step.ref }];
      const outcomes: BehaviorOutcome[] = [];
      const visited = new Set([step.ref.stableId]);
      let frontier = [step.ref.stableId];
      while (frontier.length > 0) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const edge of flow.relationships.filter((candidate) => candidate.from === id)) {
            const target = refOf.get(edge.to);
            if (!target || visited.has(target.stableId)) continue;
            visited.add(target.stableId);
            trace.push({ ref: target, via: edge.kind });
            if (edge.kind === "writes") outcomes.push({ kind: "creates", target });
            if (edge.kind === "emits") outcomes.push({ kind: "announces", target });
            if (edge.kind === "refreshes") outcomes.push({ kind: "refreshes", target });
            next.push(target.stableId);
          }
        }
        frontier = next;
      }

      const behavior: StudioBehavior = { ref: step.ref, outcomes, trace };
      const startsOn = flow.start.ref;
      if (startsOn) behavior.startsOn = startsOn;
      if (step.access) behavior.access = step.access;
      behaviors.push(behavior);
    }
  }

  // ---- resources: what the application stores -----------------------------
  const resources: StudioResource[] = [];
  for (const flow of flows) {
    for (const step of flow.steps.filter((candidate) => candidate.role === "resource")) {
      let resource = resources.find((existing) => existing.ref.stableId === step.ref.stableId);
      if (!resource) {
        resource = { ref: step.ref, usedBy: [], readBy: [], changedBy: [] };
        resources.push(resource);
      }
      resource.usedBy.push({ id: flow.id, stableId: flow.id, name: flow.name, kind: "flow" });
      for (const edge of flow.relationships.filter((candidate) => candidate.to === step.ref.stableId)) {
        const source = refOf.get(edge.from);
        if (!source) continue;
        if (edge.kind === "reads") resource.readBy.push(source);
        if (edge.kind === "writes") resource.changedBy.push(source);
      }
    }
  }
  for (const resource of resources) {
    resource.usedBy = byStableId(resource.usedBy);
    resource.readBy = byStableId(resource.readBy);
    resource.changedBy = byStableId(resource.changedBy);
  }

  // ---- automations: what happens without anyone asking --------------------
  const automations: StudioAutomation[] = [];
  for (const flow of flows) {
    for (const step of flow.steps.filter((candidate) => candidate.role === "event")) {
      if (automations.some((existing) => existing.on.stableId === step.ref.stableId)) continue;
      const runs = out(flow, step.ref.stableId, "triggers");
      if (runs.length === 0) continue;
      const refreshes = byStableId(runs.flatMap((ref) => out(flow, ref.stableId, "refreshes")));
      automations.push({ on: step.ref, runs, refreshes });
    }
  }

  // ---- issues: aggregated once, not repeated inside every flow ------------
  const issues: StudioIssue[] = [];
  for (const flow of flows) {
    for (const finding of flow.findings) {
      const key = `${finding.kind}:${finding.subjects.join(",")}`;
      if (issues.some((existing) => `${existing.finding.kind}:${existing.finding.subjects.join(",")}` === key)) continue;
      issues.push({ finding, flowId: flow.id, flowName: flow.name });
    }
  }
  for (const finding of systemFindings) {
    const key = `${finding.kind}:${finding.subjects.join(",")}`;
    if (issues.some((existing) => `${existing.finding.kind}:${existing.finding.subjects.join(",")}` === key)) continue;
    issues.push({ finding });
  }

  const access: StudioAccessGrid | undefined = facts && {
    subjects: facts.subjects.map(({ id, name: subjectName, kind }) => ({ id, name: subjectName, kind })),
    operations: facts.operations,
    cells: facts.facts.map((fact) => ({
      subject: fact.subject,
      operation: fact.operation,
      allowed: fact.allowed,
      via: fact.decidedBy ? `${fact.via}: ${fact.decidedBy.name}` : fact.via,
    })),
    publicOperations: facts.operations.filter((operation) => facts.publicOperations.includes(operation.stableId)),
    unauthenticated: facts.unauthenticated,
  };

  return {
    version: studioModelVersion,
    slug,
    name,
    counts: {
      surfaces: surfaces.length,
      behaviors: behaviors.length,
      resources: resources.length,
      automations: automations.length,
      issues: issues.length,
    },
    surfaces,
    behaviors,
    resources,
    automations,
    issues,
    ...(access ? { access } : {}),
  };
}
