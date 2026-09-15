/**
 * Focus routing: what should happen when a declaration is clicked.
 *
 * Today a click dispatches a selection and, unless the declaration happens to
 * sit in the open flow's expanded column, nothing appears. That is the bug
 * this fixes.
 *
 * The seven families each have one natural representation. Clicking routes to
 * that representation, focused on the declaration, rather than to a single
 * generic property sheet. This is the point of having families at all.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields or new
 * FocusTarget members only.
 */
import { columnOf, type FlowColumn, type FlowDecomposition } from "./flow-model.js";
import { categoryOf } from "./ontology.js";
import { anonymousSubject, permissionDelta } from "./safety.js";
import type { WorkspaceDeclaration, WorkspaceModel, WorkspaceUiNode } from "@slopmissle/dsl";

export const focusContractVersion = 1;

/**
 * Where a click should land.
 *
 * `flow` opens the owning flow with that column expanded (Moves, Reactions,
 * Screens). `matrix` opens the permission grid focused on a subject or
 * operation (Rules). `schema` opens the entity with its fields and the flows
 * that use it (Things). `tokens` opens the swatch set (Look). `config` opens
 * the adapter/target form with its required environment keys (Plumbing).
 */
export type FocusTarget =
  | { kind: "flow"; flowId: string; column: FlowColumn; stableId: string }
  | { kind: "matrix"; stableId: string; subjectKind: "role" | "capability" | "policy" | "operation" }
  | { kind: "schema"; stableId: string }
  | { kind: "tokens"; stableId: string }
  | { kind: "config"; stableId: string }
  | { kind: "source"; stableId: string };

/**
 * The matrix subject a declaration kind stands for.
 *
 * Only kinds the grid can actually point at are listed. A `role` is a row
 * subject, a `capability` is what a cell resolves through, a `policy` is the
 * other way a cell can be decided, and `query`/`mutation` are the operations
 * themselves - the grammar's `AuthorizableDeclaration` set.
 *
 * `identity` maps to `policy` on purpose: a principal has no reach of its own,
 * its reach is whatever the policies binding it to a role allow.
 *
 * Rules-family kinds that are NOT here (`invariant`, `audit`, `spec`, `test`,
 * `consent`, `classification`, `consistency`, `property`, `deprecation`,
 * `relationship`) have no subject in the grid, so they fall through to their
 * flow, and then to source. Opening a grid that cannot highlight anything is
 * worse than opening the declaration itself.
 */
const matrixSubjectByKind: Readonly<Record<string, "role" | "capability" | "policy" | "operation">> = {
  role: "role",
  capability: "capability",
  policy: "policy",
  permission: "policy",
  authorization: "policy",
  authentication: "policy",
  identity: "policy",
  query: "operation",
  mutation: "operation",
};

/** The grammar's `AuthorizableDeclaration` set: what a policy can authorize. */
const operationKinds: ReadonlySet<string> = new Set(["query", "mutation"]);

/**
 * The zero model. `permissionDelta` resolves reach for a CHANGE; the standing
 * grid is the change from "nothing exists" to "this model", which is why the
 * matrix can reuse the safety layer's resolution verbatim instead of writing a
 * second, drifting copy of it.
 */
const emptyWorkspace: WorkspaceModel = {
  app: undefined,
  declarations: [],
  references: [],
  targets: [],
  roles: [],
  principals: [],
  diagnostics: [],
};

function stringList(value: WorkspaceDeclaration["properties"][string] | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return [value];
  return [];
}

function text(value: WorkspaceDeclaration["properties"][string] | undefined): string {
  return typeof value === "string" ? value : "";
}

/** Capabilities an operation requires. Empty means ungated: anyone at all. */
export function requiredCapabilities(declaration: WorkspaceDeclaration): string[] {
  return stringList(declaration.properties["capabilities"]);
}

/** Find a declaration by either its id or its stable id. */
export function declarationFor(model: WorkspaceModel, id: string): WorkspaceDeclaration | undefined {
  return model.declarations.find((declaration) => declaration.id === id || declaration.stableId === id);
}

/** The first flow containing this declaration, with the column it sits in. */
function flowPlacement(id: string, decomposition: FlowDecomposition): { flowId: string; column: FlowColumn } | undefined {
  for (const flow of decomposition.flows) {
    for (const member of flow.members) {
      if (member.id === id) return { flowId: flow.id, column: member.column };
    }
  }
  return undefined;
}

/**
 * Resolve a click to a target. Never returns undefined for a declaration that
 * exists: `source` is the fallback so a click always does something.
 */

/**
 * A click in the preview reports a RENDER NODE, not a declaration: either an
 * authored `identity "ui.…"` or a derived `<declStableId>#renderTree.…`.
 * Neither is a declaration id, so without this the click falls through to the
 * generic source view instead of opening the component that owns the node.
 */
function owningDeclarationOfUiNode(model: WorkspaceModel, nodeId: string): WorkspaceDeclaration | undefined {
  const hash = nodeId.indexOf("#");
  if (hash > 0) {
    const ownerStableId = nodeId.slice(0, hash);
    const owner = model.declarations.find((candidate) => candidate.stableId === ownerStableId);
    if (owner) return owner;
  }
  const contains = (nodes: readonly WorkspaceUiNode[]): boolean =>
    nodes.some((node) => node.stableId === nodeId || contains(node.children));
  return model.declarations.find((candidate) => candidate.ui.length > 0 && contains(candidate.ui));
}

export function focusFor(
  declarationId: string,
  model: WorkspaceModel,
  decomposition: FlowDecomposition,
): FocusTarget {
  const direct = declarationFor(model, declarationId);
  const declaration = direct ?? owningDeclarationOfUiNode(model, declarationId);
  // An id with no declaration behind it still has to show something.
  if (!declaration) return { kind: "source", stableId: declarationId };
  // A render node resolves to its owning component or view but keeps its OWN
  // id, so the detail focuses the node the person clicked. A declaration always
  // reports its stableId, which is not the same string as its id.
  const stableId = direct ? declaration.stableId : declarationId;

  switch (categoryOf(declaration.kind)) {
    // Things are their shape. An entity is a flow member too, but its fields
    // and relations are what a person clicked it to see.
    // `data` is broader than "an entity": it also holds constraints such as
    // invariant and classification, which have no schema of their own. Only
    // the shape-bearing kinds open the schema; the rest fall through.
    case "data":
      if (schemaKinds.has(declaration.kind)) return { kind: "schema", stableId };
      break;
    case "appearance":
      return { kind: "tokens", stableId };
    case "infrastructure":
      return { kind: "config", stableId };
    case "access": {
      const subjectKind = matrixSubjectByKind[declaration.kind];
      if (subjectKind) return { kind: "matrix", stableId, subjectKind };
      const placement = flowPlacement(declaration.id, decomposition);
      if (placement) return { kind: "flow", ...placement, stableId };
      return { kind: "source", stableId };
    }
    // Behaviour and interface are steps in a journey: open the journey.
    case "behaviour":
    case "interface": {
      const placement = flowPlacement(declaration.id, decomposition);
      if (placement) return { kind: "flow", ...placement, stableId };
      // An operation nothing routes to is still worth answering "who can run
      // this?" about, which is the grid.
      const subjectKind = matrixSubjectByKind[declaration.kind];
      if (subjectKind) return { kind: "matrix", stableId, subjectKind };
      return { kind: "source", stableId };
    }
  }

  // `data` constraints and anything unrouted: show it where it lives, else raw.
  const placement = flowPlacement(declaration.id, decomposition);
  if (placement) return { kind: "flow", ...placement, stableId };
  return { kind: "source", stableId };
}

/** Kinds that actually carry a shape worth rendering as a schema. */
const schemaKinds = new Set(["entity", "type", "trait", "relation", "asset", "migration"]);

/** The column a focus target expands, when it is a flow target. */
export function focusColumn(target: FocusTarget, declaration: WorkspaceDeclaration | undefined): FlowColumn | undefined {
  if (target.kind === "flow") return target.column;
  return declaration ? columnOf(declaration.kind) : undefined;
}

/** One cell of the permission grid. */
export interface MatrixCell {
  /** Role name, or "anonymous". */
  subject: string;
  /** Operation declaration id. */
  operation: string;
  allowed: boolean;
  /** Why: which capability, policy or ungated operation decided it. */
  via: string;
}

export interface PermissionMatrix {
  subjects: string[];
  operations: Array<{ id: string; name: string }>;
  cells: MatrixCell[];
  /** Operations reachable with no authentication at all. The thing to notice. */
  publicOperations: string[];
}

interface PolicyShape {
  name: string;
  role: string;
  resources: string[];
}

function key(subject: string, operation: string): string {
  return `${subject} ${operation}`;
}

function viaFor(
  subject: string,
  operationName: string,
  required: string[],
  granted: ReadonlySet<string> | undefined,
  policies: readonly PolicyShape[],
  allowed: boolean,
): string {
  const authorizing = policies.find((policy) => policy.role === subject && policy.resources.includes(operationName));
  if (allowed) {
    // Order matches the safety layer's own resolution: no requirement at all,
    // then capabilities held through the role, then a policy's `authorizes`.
    if (required.length === 0) return "ungated: requires no capability";
    if (granted && required.every((capability) => granted.has(capability))) {
      return `capability ${required.join(", ")} granted by role ${subject}`;
    }
    if (authorizing) return `policy ${authorizing.name} authorizes ${operationName}`;
    return `role ${subject}`;
  }
  if (subject === anonymousSubject) return `requires ${required.join(", ")}`;
  if (!granted) return `no role ${subject} is declared`;
  const missing = required.filter((capability) => !granted.has(capability));
  if (missing.length > 0) return `role ${subject} is not granted ${missing.join(", ")}`;
  return `no policy authorizes ${operationName} for ${subject}`;
}

/**
 * Compute the full principal-by-operation grid, resolving capabilities through
 * roles and policies. `safety.ts` already resolves reach for a delta; this is
 * the same resolution presented as a standing view rather than a change.
 */
export function permissionMatrix(model: WorkspaceModel): PermissionMatrix {
  const operationDeclarations = model.declarations.filter((declaration) => operationKinds.has(declaration.kind));
  const operations = operationDeclarations.map((declaration) => ({ id: declaration.id, name: declaration.name }));

  const policies: PolicyShape[] = model.declarations
    .filter((declaration) => declaration.kind === "policy")
    .map((declaration) => ({
      name: declaration.name,
      role: text(declaration.properties["role"]),
      resources: stringList(declaration.properties["resources"]),
    }));

  // The unauthenticated caller first: it is the row a person most needs to
  // read, and the class of error that produced a CVE across 170 generated
  // applications elsewhere.
  const subjects: string[] = [anonymousSubject];
  for (const role of model.roles) if (!subjects.includes(role.name)) subjects.push(role.name);
  for (const policy of policies) if (policy.role && !subjects.includes(policy.role)) subjects.push(policy.role);

  const grants = new Map<string, ReadonlySet<string>>();
  for (const role of model.roles) grants.set(role.name, new Set(role.grants));

  // Reuse, don't re-derive: reach from the zero model IS the standing reach.
  const allowed = new Set<string>();
  for (const grant of permissionDelta(emptyWorkspace, model).gained) {
    allowed.add(key(grant.subject, grant.operationId));
  }

  const cells: MatrixCell[] = [];
  const publicOperations: string[] = [];
  for (const subject of subjects) {
    const granted = grants.get(subject);
    for (const declaration of operationDeclarations) {
      const required = requiredCapabilities(declaration);
      const isAllowed = allowed.has(key(subject, declaration.id));
      cells.push({
        subject,
        operation: declaration.id,
        allowed: isAllowed,
        via: viaFor(subject, declaration.name, required, granted, policies, isAllowed),
      });
      if (subject === anonymousSubject && isAllowed && !publicOperations.includes(declaration.id)) {
        publicOperations.push(declaration.id);
      }
    }
  }

  return { subjects, operations, cells, publicOperations };
}
