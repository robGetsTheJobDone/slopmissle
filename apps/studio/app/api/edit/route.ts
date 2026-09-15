/**
 * Apply a typed edit and report what it would change.
 *
 * Edits go through the CST engine in packages/dsl, which produces minimal text
 * edits with an inverse. The studio never rewrites source itself.
 *
 * Nothing is saved here. The response carries the new source and the
 * consequence of applying it; the client decides whether to accept.
 */
import { NextResponse } from "next/server";
import { applySemanticEdits, buildWorkspaceModel, type SemanticEditRequest } from "@slopmissle/dsl";
import { accessFacts, decompose, explainApp } from "@slopmissle/explain";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What changes, in a form a person can check before accepting. */
interface Consequence {
  /** `confirm` for anything destructive, widening or newly public. */
  tier: "quiet" | "confirm";
  /** One line, plain. */
  line: string;
  /** Operations that became reachable without signing in. */
  newlyPublic: string[];
  /** Subject and operation pairs that gained reach. */
  widened: Array<{ subject: string; operation: string }>;
  /** Declarations that disappear. */
  removed: string[];
}

function consequenceOf(before: string, after: string): Consequence {
  const beforeModel = buildWorkspaceModel(before);
  const afterModel = buildWorkspaceModel(after);
  const beforeAccess = accessFacts(beforeModel);
  const afterAccess = accessFacts(afterModel);

  const beforePublic = new Set(beforeAccess.publicOperations);
  const newlyPublic = afterAccess.operations
    .filter((operation) => afterAccess.publicOperations.includes(operation.stableId) && !beforePublic.has(operation.stableId))
    .map((operation) => operation.name);

  const reachBefore = new Set(
    beforeAccess.facts.filter((fact) => fact.allowed).map((fact) => `${fact.subject}|${fact.operation}`),
  );
  const nameOf = (stableId: string): string =>
    afterModel.declarations.find((declaration) => declaration.stableId === stableId)?.name
    ?? afterAccess.subjects.find((subject) => subject.id === stableId)?.name
    ?? stableId;
  const widened = afterAccess.facts
    .filter((fact) => fact.allowed && !reachBefore.has(`${fact.subject}|${fact.operation}`))
    .map((fact) => ({ subject: nameOf(fact.subject), operation: nameOf(fact.operation) }));

  const beforeIds = new Set(beforeModel.declarations.map((declaration) => declaration.stableId));
  const afterIds = new Set(afterModel.declarations.map((declaration) => declaration.stableId));
  const removed = [...beforeIds]
    .filter((id) => !afterIds.has(id))
    .map((id) => beforeModel.declarations.find((d) => d.stableId === id)?.name ?? id);

  const destructive = removed.length > 0;
  const tier: Consequence["tier"] = destructive || newlyPublic.length > 0 || widened.length > 0 ? "confirm" : "quiet";

  const line = newlyPublic.length > 0
    ? `${newlyPublic.join(" and ")} can now be run without signing in.`
    : destructive
      ? `${removed.join(" and ")} ${removed.length > 1 ? "are" : "is"} removed.`
      : widened.length > 0
        ? `${widened[0]!.subject} can now run ${widened[0]!.operation}${widened.length > 1 ? ` and ${widened.length - 1} more` : ""}.`
        : "Nothing else changes.";

  return { tier, line, newlyPublic, widened, removed };
}

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json()) as { source?: string; operations?: SemanticEditRequest[]; project?: string };
  if (typeof body.source !== "string" || !Array.isArray(body.operations)) {
    return NextResponse.json({ error: "source and operations are required" }, { status: 400 });
  }

  try {
    const result = applySemanticEdits(body.source, body.operations);
    const model = buildWorkspaceModel(result.source);
    if (model.diagnostics.length > 0) {
      return NextResponse.json(
        { error: "The edit produced source that does not compile.", diagnostics: model.diagnostics },
        { status: 422 },
      );
    }
    const decomposition = decompose(model);
    return NextResponse.json({
      source: result.source,
      changedStableIds: result.changedStableIds,
      inverse: result.inverse,
      consequence: consequenceOf(body.source, result.source),
      studioName: explainApp(body.project ?? "untitled", model, decomposition).name,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : String(error) },
      { status: 400 },
    );
  }
}
