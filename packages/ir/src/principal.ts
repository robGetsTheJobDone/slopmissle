import type { ApplicationIr, Node, TypeExpression } from "./index.js";

/**
 * The type of the signed-in caller as server code reads it: `id` plus every
 * claim of the identity the session represents. Undefined when the
 * application has no session.
 */
export function principalValueType(
  application: Pick<ApplicationIr, "nodes" | "edges">,
): TypeExpression | undefined {
  const session = application.nodes.find((node): node is Extract<Node, { kind: "sessionState" }> => node.kind === "sessionState");
  if (!session) return undefined;
  const identityEdge = application.edges.find(
    (edge) => edge.kind === "represents" && edge.from === session.id,
  );
  const identity = identityEdge
    ? application.nodes.find((node) => node.id === identityEdge.to)
    : undefined;
  if (!identity || identity.kind !== "identity") return undefined;
  return {
    kind: "object",
    fields: [
      { name: "id", valueType: { kind: "primitive", name: "string" } },
      ...identity.claims
        .filter((claim) => claim.name !== "id")
        .map((claim) => ({
          name: claim.name,
          valueType: claim.many
            ? ({ kind: "list", item: claim.valueType } as TypeExpression)
            : claim.valueType,
        })),
    ],
  };
}

/** Whether a server operation only ever runs for a signed-in caller. */
export function operationHasCaller(
  operationId: string,
  application: Pick<ApplicationIr, "nodes" | "edges" | "authorization">,
): boolean {
  const node = application.nodes.find((candidate) => candidate.id === operationId);
  if ((node?.kind === "query" || node?.kind === "mutation") && node.public) return false;
  if (application.edges.some((edge) => edge.kind === "requires" && edge.from === operationId)) return true;
  if (application.authorization.operations.some((operation) => operation.operationId === operationId)) return true;
  return application.nodes.some((node) =>
    node.kind === "policy" && application.edges.some((edge) => edge.kind === "authorizes" && edge.from === node.id && edge.to === operationId),
  );
}
