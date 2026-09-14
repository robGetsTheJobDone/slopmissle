/**
 * Safety layer: classify what a proposed semantic edit actually does to the
 * application, in the user's words, before anything is written back.
 *
 * Evidence this implements:
 * - Explanations and confidence displays reliably FAIL to reduce over-reliance
 *   on AI output and sometimes increase it. So the quiet tier is one honest
 *   line, not a justification, and never a raw diff.
 * - 61.4% of AI-authored pull requests receive no review activity at all
 *   (34.5% for human-authored). A passive diff gets rubber-stamped, so the
 *   dangerous changes get a different shape entirely, not a louder diff.
 * - Cognitive forcing functions DO reduce over-reliance, but the designs that
 *   worked best were rated least favourable by the people they helped. Forcing
 *   is therefore a scarce resource: it is spent only on the three classes of
 *   change that can ruin somebody's week — destructive migration, widened
 *   permission, new public surface.
 *
 * The permission delta is the highest-value output here: it resolves
 * capabilities through roles and policies to operations, so the interface can
 * say who gained reach to what rather than showing a changed line of text.
 *
 * CONTRACT — types frozen for parallel work. Add OPTIONAL fields or new enum
 * members only; never change or remove what is here.
 */
import type { SemanticEditResult, WorkspaceDeclaration, WorkspaceModel } from "@slopmissle/dsl";
import { labelFor, type Label } from "./labels.js";

export const safetyContractVersion = 1;

/**
 * `quiet` renders one line with an inline accept. `confirm` renders a separate
 * step that cannot be accepted from the click that opened it.
 */
export type ConsequenceTier = "quiet" | "confirm";

/** Who a permission belongs to. `anonymous` is the unauthenticated caller. */
export type SubjectKind = "role" | "anonymous";

/** Why a subject can now reach an operation it could not reach before. */
export type PermissionVia =
  /** A policy's `authorizes` list grew to include the operation. */
  | "policy"
  /** The subject's role gained a capability the operation requires. */
  | "roleGrant"
  /** The operation's own `requires` list shrank or disappeared. */
  | "requirementRemoved"
  /** The operation is new and carries no `requires` at all. */
  | "ungated"
  /** The role itself is new, so all of its reach is new. */
  | "newSubject"
  /** Loss only: the operation's `requires` list grew. */
  | "requirementAdded"
  /** Loss only: a policy's `authorizes` list dropped the operation. */
  | "policyRevoked"
  /** Loss only: the role or the operation no longer exists. */
  | "subjectRemoved";

export interface PermissionGrant {
  /** Role name, or `"anonymous"`. */
  subject: string;
  subjectKind: SubjectKind;
  /** Declaration id of the reachable operation, e.g. `query:ListOrders`. */
  operationId: string;
  operationName: string;
  /** `query` or `mutation` — the grammar's own authorizable operations. */
  operationKind: string;
  via: PermissionVia;
  /** Identity declarations bound to this role by a policy. Empty for anonymous. */
  principals: string[];
}

export type DestructiveKind =
  | "entityRemoved"
  | "fieldRemoved"
  | "typeNarrowed"
  | "requiredAdded"
  | "declarationRemoved";

export interface DestructiveChange {
  kind: DestructiveKind;
  /** Declaration the loss happens in, e.g. `Restaurant`. */
  subject: string;
  /** Field name, or the declaration kind when a whole declaration goes. */
  detail: string;
}

export type PublicSurfaceKind = "unauthenticatedOperation" | "unauthenticatedRoute" | "webhookReceiver";

export interface PublicSurfaceChange {
  kind: PublicSurfaceKind;
  /** Operation, route or webhook name. */
  name: string;
  /** Route path, webhook direction, or the requirement that was dropped. */
  detail: string;
}

export interface ConsequenceReport {
  contractVersion: number;
  tier: ConsequenceTier;
  /**
   * One line of plain language in the user's words. Never a diff, never a list.
   * e.g. "anonymous users can now run ListOrders".
   */
  line: string;
  /** Reach gained. Non-empty forces `confirm`. */
  permissionsGained: PermissionGrant[];
  /** Reach lost. Narrowing is quiet, but it is still reported. */
  permissionsLost: PermissionGrant[];
  /** Non-empty forces `confirm`. */
  destructive: DestructiveChange[];
  /** Non-empty forces `confirm`. */
  publicSurface: PublicSurfaceChange[];
  /** Stable ids the edit touched, straight from the edit result. */
  changedStableIds: string[];
}

// ---------------------------------------------------------------------------
// Vocabulary
// ---------------------------------------------------------------------------

/**
 * `labelFor` is owned by the label layer and may not be implemented yet in a
 * parallel checkout. The safety layer must never throw on the way to telling
 * someone their data is about to disappear, so an unavailable label degrades to
 * the canonical keyword — which is exactly what the label contract promises
 * when no accurate short phrase exists.
 */
export function vocabulary(kind: string): Label {
  try {
    return labelFor(kind);
  } catch {
    return { keyword: kind, human: kind, gloss: kind, aliases: [kind] };
  }
}

/** `ListClubEvents` → `list club events`. Plain language, no invented words. */
function spellOut(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();
}

function joinPhrase(items: string[], limit = 3): string {
  const shown = items.slice(0, limit);
  const rest = items.length - shown.length;
  const head = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
  return rest > 0 ? `${head} and ${rest} more` : head;
}

function subjectPhrase(grant: PermissionGrant): string {
  if (grant.subjectKind === "anonymous") return "anonymous users";
  return `anyone with the ${grant.subject} role`;
}

// ---------------------------------------------------------------------------
// Model reading
// ---------------------------------------------------------------------------

/** The grammar's `AuthorizableDeclaration` set: what a policy can authorize. */
const operationKinds = new Set(["query", "mutation"]);

/** Losing one of these loses stored data, not just code. */
const dataKinds = new Set(["entity", "type", "trait", "relation", "event"]);

/** Declarations whose bodies are `name: type` field lists. */
const fieldOwnerKinds = new Set(["entity", "trait", "type", "event"]);

export const anonymousSubject = "anonymous";

export interface FieldShape {
  name: string;
  /** Type text with `required` and `identity` stripped, e.g. `optional<timestamp>`. */
  type: string;
  required: boolean;
  optional: boolean;
}

export interface RouteShape {
  name: string;
  path: string;
  view: string;
  requires: string | undefined;
}

export interface PolicyShape {
  name: string;
  role: string;
  principal: string;
  resources: string[];
}

export interface ModelView {
  declarations: Map<string, WorkspaceDeclaration>;
  /** Operations by name. */
  operations: Map<string, WorkspaceDeclaration>;
  /** Capabilities an operation requires; empty means ungated. */
  requirements: Map<string, string[]>;
  /** Role name → capability names it grants. */
  grants: Map<string, Set<string>>;
  policies: PolicyShape[];
  /** Role name → identity declarations bound to it by a policy. */
  principalsByRole: Map<string, string[]>;
  routes: Map<string, RouteShape>;
  /** Webhook name → direction. */
  webhooks: Map<string, string>;
  /** Field-owning declaration name → its fields. */
  fields: Map<string, Map<string, FieldShape>>;
}

function stringList(value: WorkspaceDeclaration["properties"][string] | undefined): string[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") return [value];
  return [];
}

function text(value: WorkspaceDeclaration["properties"][string] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

/**
 * Parse the `name: type [required] [identity "..."]` lines out of a declaration's
 * own source. Only the located declaration text is scanned, never the file.
 */
export function parseFields(source: string): Map<string, FieldShape> {
  const fields = new Map<string, FieldShape>();
  const open = source.indexOf("{");
  const close = source.lastIndexOf("}");
  if (open < 0 || close <= open) return fields;
  for (const rawLine of source.slice(open + 1, close).split("\n")) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = /^([A-Za-z][A-Za-z0-9_]*)\s*:\s*(.+)$/.exec(line);
    if (!match) continue;
    let rest = match[2]!.trim().replace(/\s*identity\s+"(?:\\.|[^"\\])*"\s*$/, "").trim();
    const required = /(^|\s)required$/.test(rest);
    if (required) rest = rest.replace(/\s*required$/, "").trim();
    fields.set(match[1]!, { name: match[1]!, type: rest, required, optional: /^optional\s*</.test(rest) });
  }
  return fields;
}

/**
 * Routes live inside a `navigation` declaration and are not themselves
 * declarations, so they are read from that declaration's own source text.
 */
export function parseRoutes(source: string): RouteShape[] {
  const routes: RouteShape[] = [];
  for (const rawLine of source.split("\n")) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const match = /^route\s+([A-Za-z][A-Za-z0-9_]*)\s+at\s+"((?:\\.|[^"\\])*)"\s+view\s+([A-Za-z][A-Za-z0-9_]*)(.*)$/.exec(line);
    if (!match) continue;
    const requires = /\brequires\s+([A-Za-z][A-Za-z0-9_]*)/.exec(match[4] ?? "");
    routes.push({
      name: match[1]!,
      path: match[2]!,
      view: match[3]!,
      requires: requires ? requires[1] : undefined,
    });
  }
  return routes;
}

function viewOf(model: WorkspaceModel): ModelView {
  const view: ModelView = {
    declarations: new Map(),
    operations: new Map(),
    requirements: new Map(),
    grants: new Map(),
    policies: [],
    principalsByRole: new Map(),
    routes: new Map(),
    webhooks: new Map(),
    fields: new Map(),
  };
  for (const declaration of model.declarations) {
    view.declarations.set(declaration.id, declaration);
    if (operationKinds.has(declaration.kind)) {
      view.operations.set(declaration.name, declaration);
      view.requirements.set(declaration.name, stringList(declaration.properties.capabilities));
    }
    if (declaration.kind === "policy") {
      view.policies.push({
        name: declaration.name,
        role: text(declaration.properties.role) ?? "",
        principal: text(declaration.properties.principal) ?? "",
        resources: stringList(declaration.properties.resources),
      });
    }
    if (declaration.kind === "navigation") {
      for (const route of parseRoutes(declaration.source)) view.routes.set(route.name, route);
    }
    if (declaration.kind === "webhook") {
      view.webhooks.set(declaration.name, text(declaration.properties.direction) ?? "sends");
    }
    if (fieldOwnerKinds.has(declaration.kind)) {
      view.fields.set(declaration.name, parseFields(declaration.source));
    }
  }
  for (const role of model.roles) view.grants.set(role.name, new Set(role.grants));
  for (const policy of view.policies) {
    if (!policy.role || !policy.principal) continue;
    const bound = view.principalsByRole.get(policy.role) ?? [];
    if (!bound.includes(policy.principal)) bound.push(policy.principal);
    view.principalsByRole.set(policy.role, bound);
  }
  return view;
}

// ---------------------------------------------------------------------------
// Permission resolution
// ---------------------------------------------------------------------------

/**
 * Which operations a subject can reach, resolving capabilities through roles
 * and policies. An operation with no `requires` is reachable by everyone,
 * including the unauthenticated caller.
 */
export function reachOf(view: ModelView, subject: string): Set<string> {
  const reachable = new Set<string>();
  const granted = view.grants.get(subject);
  for (const [name] of view.operations) {
    const required = view.requirements.get(name) ?? [];
    if (required.length === 0) reachable.add(name);
    else if (granted && required.every((capability) => granted.has(capability))) reachable.add(name);
  }
  if (subject === anonymousSubject) return reachable;
  for (const policy of view.policies) {
    if (policy.role !== subject) continue;
    for (const resource of policy.resources) if (view.operations.has(resource)) reachable.add(resource);
  }
  return reachable;
}

function whyGained(before: ModelView, after: ModelView, subject: string, operation: string): PermissionVia {
  const authorized = (view: ModelView): boolean =>
    view.policies.some((policy) => policy.role === subject && policy.resources.includes(operation));
  if (subject !== anonymousSubject && authorized(after) && !authorized(before)) return "policy";
  const requiredBefore = before.requirements.get(operation) ?? [];
  const requiredAfter = after.requirements.get(operation) ?? [];
  if (!before.operations.has(operation)) return requiredAfter.length === 0 ? "ungated" : "newSubject";
  if (requiredBefore.length > 0 && requiredAfter.length < requiredBefore.length) return "requirementRemoved";
  if (!before.grants.has(subject) && after.grants.has(subject)) return "newSubject";
  return "roleGrant";
}

function whyLost(before: ModelView, after: ModelView, subject: string, operation: string): PermissionVia {
  if (!after.operations.has(operation) || (subject !== anonymousSubject && !after.grants.has(subject))) return "subjectRemoved";
  const authorized = (view: ModelView): boolean =>
    view.policies.some((policy) => policy.role === subject && policy.resources.includes(operation));
  const requiredBefore = before.requirements.get(operation) ?? [];
  const requiredAfter = after.requirements.get(operation) ?? [];
  if (requiredAfter.length > requiredBefore.length) return "requirementAdded";
  if (subject !== anonymousSubject && authorized(before) && !authorized(after)) return "policyRevoked";
  return "roleGrant";
}

function grantOf(view: ModelView, subject: string, operation: string, via: PermissionVia): PermissionGrant | undefined {
  const declaration = view.operations.get(operation);
  if (!declaration) return undefined;
  return {
    subject,
    subjectKind: subject === anonymousSubject ? "anonymous" : "role",
    operationId: declaration.id,
    operationName: declaration.name,
    operationKind: declaration.kind,
    via,
    principals: subject === anonymousSubject ? [] : [...(view.principalsByRole.get(subject) ?? [])],
  };
}

/** Every subject worth reporting on: the unauthenticated caller plus each role. */
function subjectsOf(before: ModelView, after: ModelView): string[] {
  const names = new Set<string>([anonymousSubject, ...before.grants.keys(), ...after.grants.keys()]);
  for (const policy of [...before.policies, ...after.policies]) if (policy.role) names.add(policy.role);
  return [...names];
}

export function permissionDelta(
  before: WorkspaceModel,
  after: WorkspaceModel,
): { gained: PermissionGrant[]; lost: PermissionGrant[] } {
  const beforeView = viewOf(before);
  const afterView = viewOf(after);
  const gained: PermissionGrant[] = [];
  const lost: PermissionGrant[] = [];
  for (const subject of subjectsOf(beforeView, afterView)) {
    const wasPresent = subject === anonymousSubject || beforeView.grants.has(subject);
    const isPresent = subject === anonymousSubject || afterView.grants.has(subject);
    const had = wasPresent ? reachOf(beforeView, subject) : new Set<string>();
    const has = isPresent ? reachOf(afterView, subject) : new Set<string>();
    for (const operation of has) {
      if (had.has(operation)) continue;
      const grant = grantOf(afterView, subject, operation, whyGained(beforeView, afterView, subject, operation));
      if (grant) gained.push(grant);
    }
    for (const operation of had) {
      if (has.has(operation)) continue;
      const grant = grantOf(beforeView, subject, operation, whyLost(beforeView, afterView, subject, operation));
      if (grant) lost.push(grant);
    }
  }
  return { gained, lost };
}

// ---------------------------------------------------------------------------
// Destructive migration
// ---------------------------------------------------------------------------

/** `optional<timestamp>` → `timestamp`. */
function unwrapOptional(type: string): string {
  const match = /^optional\s*<\s*(.+?)\s*>$/.exec(type);
  return match ? match[1]! : type;
}

function destructiveChanges(before: ModelView, after: ModelView): DestructiveChange[] {
  const changes: DestructiveChange[] = [];
  const afterByName = new Map<string, WorkspaceDeclaration>();
  for (const declaration of after.declarations.values()) afterByName.set(declaration.id, declaration);

  for (const declaration of before.declarations.values()) {
    if (afterByName.has(declaration.id)) continue;
    changes.push({
      kind: dataKinds.has(declaration.kind) ? "entityRemoved" : "declarationRemoved",
      subject: declaration.name,
      detail: vocabulary(declaration.kind).keyword,
    });
  }

  for (const [owner, beforeFields] of before.fields) {
    const afterFields = after.fields.get(owner);
    if (!afterFields) continue;
    for (const [name, field] of beforeFields) {
      const next = afterFields.get(name);
      if (!next) {
        changes.push({ kind: "fieldRemoved", subject: owner, detail: name });
        continue;
      }
      if (!field.required && next.required) {
        changes.push({ kind: "requiredAdded", subject: owner, detail: name });
      }
      if (field.optional && !next.optional) {
        changes.push({ kind: "requiredAdded", subject: owner, detail: name });
      } else if (unwrapOptional(field.type) !== unwrapOptional(next.type)) {
        changes.push({ kind: "typeNarrowed", subject: owner, detail: `${name} from ${field.type} to ${next.type}` });
      }
    }
  }
  return changes;
}

// ---------------------------------------------------------------------------
// New public surface
// ---------------------------------------------------------------------------

function publicSurfaceChanges(before: ModelView, after: ModelView): PublicSurfaceChange[] {
  const changes: PublicSurfaceChange[] = [];
  for (const [name] of after.operations) {
    if ((after.requirements.get(name) ?? []).length > 0) continue;
    const existed = before.operations.has(name);
    const wasGated = (before.requirements.get(name) ?? []).length > 0;
    if (existed && !wasGated) continue;
    changes.push({
      kind: "unauthenticatedOperation",
      name,
      detail: wasGated ? `no longer requires ${(before.requirements.get(name) ?? []).join(", ")}` : "requires nothing",
    });
  }
  for (const [name, route] of after.routes) {
    if (route.requires) continue;
    const previous = before.routes.get(name);
    if (previous && !previous.requires) continue;
    changes.push({ kind: "unauthenticatedRoute", name, detail: route.path });
  }
  for (const [name, direction] of after.webhooks) {
    if (direction !== "receives" || before.webhooks.get(name) === "receives") continue;
    changes.push({ kind: "webhookReceiver", name, detail: "receives" });
  }
  return changes;
}

// ---------------------------------------------------------------------------
// The one line
// ---------------------------------------------------------------------------

function additionLine(before: ModelView, after: ModelView): string {
  for (const [owner, afterFields] of after.fields) {
    const beforeFields = before.fields.get(owner);
    if (!beforeFields) continue;
    const added = [...afterFields.keys()].filter((name) => !beforeFields.has(name));
    if (added.length > 0) {
      return `${joinPhrase(added)} ${added.length === 1 ? "is" : "are"} added to ${owner} and empty on every existing row`;
    }
  }
  const created = [...after.declarations.values()].filter((declaration) => !before.declarations.has(declaration.id));
  if (created.length === 1) {
    const only = created[0]!;
    return `${vocabulary(only.kind).human} ${only.name} is added`;
  }
  if (created.length > 1) return `${created.length} declarations are added`;
  const removed = [...before.declarations.values()].filter((declaration) => !after.declarations.has(declaration.id));
  if (removed.length === 1) return `${vocabulary(removed[0]!.kind).human} ${removed[0]!.name} is removed`;
  return "nothing about permissions, stored data or public access changes";
}

function destructiveLine(change: DestructiveChange): string {
  switch (change.kind) {
    case "fieldRemoved":
      return `${change.detail} is removed from every existing ${change.subject} row`;
    case "entityRemoved":
      return `${change.subject} and every row stored in it are removed`;
    case "requiredAdded":
      return `${change.detail} becomes required on every existing ${change.subject} row`;
    case "typeNarrowed":
      return `${change.subject}'s ${change.detail} on every existing row`;
    case "declarationRemoved":
      return `${change.detail} ${change.subject} is removed and anything referring to it breaks`;
  }
}

function publicSurfaceLine(change: PublicSurfaceChange): string {
  switch (change.kind) {
    case "unauthenticatedRoute":
      return `${change.detail} can now be opened without signing in`;
    case "unauthenticatedOperation":
      return `anyone can now run ${spellOut(change.name)} without signing in`;
    case "webhookReceiver":
      return `${change.name} now accepts calls from outside the application`;
  }
}

/**
 * One line of plain language. Permission widening speaks first because it is
 * the change people are least able to see for themselves.
 */
export function consequenceLine(report: Omit<ConsequenceReport, "line" | "tier" | "contractVersion">, before: ModelView, after: ModelView): string {
  const gained = report.permissionsGained;
  if (gained.length > 0) {
    const anonymous = gained.filter((grant) => grant.subjectKind === "anonymous");
    const chosen = anonymous.length > 0 ? anonymous : gained.filter((grant) => grant.subject === gained[0]!.subject);
    const operations = chosen.map((grant) => spellOut(grant.operationName));
    return `${subjectPhrase(chosen[0]!)} can now ${joinPhrase(operations)}`;
  }
  if (report.destructive.length > 0) return destructiveLine(report.destructive[0]!);
  if (report.publicSurface.length > 0) return publicSurfaceLine(report.publicSurface[0]!);
  const lost = report.permissionsLost;
  if (lost.length > 0) {
    const anonymous = lost.filter((grant) => grant.subjectKind === "anonymous");
    const chosen = anonymous.length > 0 ? anonymous : lost.filter((grant) => grant.subject === lost[0]!.subject);
    const operations = chosen.map((grant) => spellOut(grant.operationName));
    return `${subjectPhrase(chosen[0]!)} can no longer ${joinPhrase(operations)}`;
  }
  return additionLine(before, after);
}

// ---------------------------------------------------------------------------
// Classification
// ---------------------------------------------------------------------------

/**
 * Classify a proposed edit. `confirm` iff the change removes data, widens a
 * permission, or opens new public surface. Everything else is quiet — forcing
 * is spent only where a mistake ruins someone's week.
 */
export function classifyConsequence(
  before: WorkspaceModel,
  after: WorkspaceModel,
  result: Pick<SemanticEditResult, "changedStableIds">,
): ConsequenceReport {
  const beforeView = viewOf(before);
  const afterView = viewOf(after);
  const { gained, lost } = permissionDelta(before, after);
  const destructive = destructiveChanges(beforeView, afterView);
  const publicSurface = publicSurfaceChanges(beforeView, afterView);
  const body = {
    permissionsGained: gained,
    permissionsLost: lost,
    destructive,
    publicSurface,
    changedStableIds: [...result.changedStableIds],
  };
  const tier: ConsequenceTier =
    destructive.length > 0 || gained.length > 0 || publicSurface.length > 0 ? "confirm" : "quiet";
  return {
    contractVersion: safetyContractVersion,
    tier,
    line: consequenceLine(body, beforeView, afterView),
    ...body,
  };
}

