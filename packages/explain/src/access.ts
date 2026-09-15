/**
 * Resolved access facts.
 *
 * Who may run what is a fact about the program, so it belongs here rather than
 * in a view. The GRID is a shape for looking at those facts and is derived in
 * the studio model - matrix-shaped data in a semantic IR would be the same
 * mistake as columns in a user IR, one layer up.
 *
 * Resolution walks capability -> role -> operation the way the compiler does:
 *   an operation's `requires` lists capabilities;
 *   a role reaches it when its grants cover every one of them;
 *   a policy naming that role adds whatever it authorizes;
 *   an operation requiring nothing is reachable by everyone, including anyone
 *   not signed in when the application declares no authentication at all.
 */
import type { WorkspaceModel } from "@slopmissle/dsl";
import type { UserRef } from "./explain-ir.js";

export const accessFactsVersion = 1;

/** Who is asking. `anonymous` is always present. */
export interface AccessSubject {
  /** `anonymous`, or a role's stable id. */
  id: string;
  name: string;
  kind: "anonymous" | "role";
  /** Capabilities this subject holds. Empty for anonymous. */
  capabilities: UserRef[];
}

export type ReachVia = "ungated" | "capability" | "policy" | "none";

export interface AccessFact {
  subject: string;
  /** Operation stable id. */
  operation: string;
  allowed: boolean;
  /** Why. `none` when the subject lacks a required capability. */
  via: ReachVia;
  /** The capability or policy that decided it, when one did. */
  decidedBy?: UserRef;
}

export interface AccessFacts {
  version: number;
  subjects: AccessSubject[];
  operations: UserRef[];
  facts: AccessFact[];
  /** Operations reachable with no authentication at all. The thing to notice. */
  publicOperations: string[];
  /** True when the application declares no authentication whatsoever. */
  unauthenticated: boolean;
}

const anonymous: AccessSubject = { id: "anonymous", name: "anyone", kind: "anonymous", capabilities: [] };

function refOf(declaration: { id: string; stableId: string; name: string; kind: string }): UserRef {
  return { id: declaration.id, stableId: declaration.stableId, name: declaration.name, kind: declaration.kind };
}

function capabilityNames(properties: Record<string, unknown>): string[] {
  const raw = properties["capabilities"];
  return Array.isArray(raw) ? raw.filter((value): value is string => typeof value === "string") : [];
}

export function accessFacts(model: WorkspaceModel): AccessFacts {
  const byName = new Map(model.declarations.map((declaration) => [`${declaration.kind}:${declaration.name}`, declaration]));
  const operations = model.declarations.filter((d) => d.kind === "query" || d.kind === "mutation");
  const roles = model.declarations.filter((d) => d.kind === "role");
  const unauthenticated = !model.declarations.some((d) => d.kind === "authentication");

  const subjects: AccessSubject[] = [
    anonymous,
    ...roles.map((role) => {
      // A role's grants are stored under `capabilities`, not `grants`.
      const grants = Array.isArray(role.properties["capabilities"])
        ? (role.properties["capabilities"] as unknown[]).filter((value): value is string => typeof value === "string")
        : [];
      return {
        id: role.stableId,
        name: role.name,
        kind: "role" as const,
        capabilities: grants.map((name) => byName.get(`capability:${name}`)).filter(Boolean).map((d) => refOf(d!)),
      };
    }),
  ];

  // A policy names a role and authorizes operations by name.
  const policyGrants = new Map<string, Array<{ operation: string; policy: UserRef }>>();
  for (const policy of model.declarations.filter((d) => d.kind === "policy")) {
    const roleName = policy.properties["role"];
    // A policy lists what it authorizes under `resources`.
    const authorizes = policy.properties["resources"];
    if (typeof roleName !== "string" || !Array.isArray(authorizes)) continue;
    const role = byName.get(`role:${roleName}`);
    if (!role) continue;
    const entries = policyGrants.get(role.stableId) ?? [];
    for (const name of authorizes) {
      if (typeof name !== "string") continue;
      const target = byName.get(`query:${name}`) ?? byName.get(`mutation:${name}`);
      if (target) entries.push({ operation: target.stableId, policy: refOf(policy) });
    }
    policyGrants.set(role.stableId, entries);
  }

  const facts: AccessFact[] = [];
  const publicOperations: string[] = [];

  for (const operation of operations) {
    const required = capabilityNames(operation.properties);
    if (required.length === 0) publicOperations.push(operation.stableId);

    for (const subject of subjects) {
      if (required.length === 0) {
        facts.push({ subject: subject.id, operation: operation.stableId, allowed: true, via: "ungated" });
        continue;
      }
      if (subject.kind === "anonymous") {
        facts.push({ subject: subject.id, operation: operation.stableId, allowed: false, via: "none" });
        continue;
      }
      const held = new Set(subject.capabilities.map((capability) => capability.name));
      const covers = required.every((name) => held.has(name));
      if (covers) {
        const decided = subject.capabilities.find((capability) => capability.name === required[0]);
        facts.push({
          subject: subject.id, operation: operation.stableId, allowed: true, via: "capability",
          ...(decided ? { decidedBy: decided } : {}),
        });
        continue;
      }
      const viaPolicy = policyGrants.get(subject.id)?.find((entry) => entry.operation === operation.stableId);
      facts.push(viaPolicy
        ? { subject: subject.id, operation: operation.stableId, allowed: true, via: "policy", decidedBy: viaPolicy.policy }
        : { subject: subject.id, operation: operation.stableId, allowed: false, via: "none" });
    }
  }

  return {
    version: accessFactsVersion,
    subjects,
    operations: operations.map(refOf),
    facts,
    publicOperations,
    unauthenticated,
  };
}
