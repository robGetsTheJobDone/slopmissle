import { AuthorizationDeniedError, type AuthorizationDecision } from "@slopmissle/runtime";
import type { ApplicationIr } from "@slopmissle/ir";

/**
 * The principal shape a generated application hands to its authorize service.
 *
 * An anonymous caller has no identity, which is distinct from an identified
 * caller holding no roles.
 */
export interface RuntimePrincipal {
  readonly id: string | null;
  readonly roles: readonly string[];
}

export interface CapabilityAuthorizer {
  /** Throws `AuthorizationDeniedError` when the principal lacks the capability. */
  authorize(principal: RuntimePrincipal, capability: string): Promise<void>;
  /** Whether the principal holds the capability, without throwing. */
  holds(principal: RuntimePrincipal, capability: string): boolean;
}

function denial(capability: string, reason: AuthorizationDecision["reason"]): AuthorizationDeniedError {
  return new AuthorizationDeniedError({
    allowed: false,
    permissionId: capability,
    permissionName: capability,
    reason,
  });
}

/**
 * Decides capabilities from the graph's own role grants.
 *
 * A generated application never decides this itself: it calls
 * `runtime.authorize(principal, capability)` and the host answers. A test that
 * stubs the answer proves nothing about who may call what, so the stack answers
 * from the same declarations the application was generated from.
 */
export function createCapabilityAuthorizer(application: ApplicationIr): CapabilityAuthorizer {
  const capabilityNames = new Map(application.nodes
    .filter((node) => node.kind === "capability")
    .map((node) => [node.id, node.name]));
  const roleNames = new Map(application.nodes
    .filter((node) => node.kind === "role")
    .map((node) => [node.id, node.name]));

  /** Capability names each role name grants. */
  const granted = new Map<string, Set<string>>();
  for (const edge of application.edges) {
    if (edge.kind !== "grants") continue;
    const role = roleNames.get(edge.from);
    const capability = capabilityNames.get(edge.to);
    if (!role || !capability) continue;
    const held = granted.get(role) ?? new Set<string>();
    held.add(capability);
    granted.set(role, held);
  }

  const holds = (principal: RuntimePrincipal, capability: string): boolean =>
    principal.roles.some((role) => granted.get(role)?.has(capability) === true);

  return {
    holds,
    async authorize(principal, capability) {
      if (principal.id === null) throw denial(capability, "no-grant");
      if (!holds(principal, capability)) throw denial(capability, "no-grant");
    },
  };
}
