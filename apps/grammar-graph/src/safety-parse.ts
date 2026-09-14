/**
 * Source-parsing entry point for the safety classifier.
 *
 * Kept apart from `safety.ts` on purpose. `buildWorkspaceModel` drags the whole
 * Langium parser in with it, and the studio page has no business shipping a
 * parser: the compiler worker already produces both workspace models a
 * proposal needs, so the page calls `classifyConsequence` directly and this
 * module stays out of the page bundle.
 *
 * Use it from tests, tooling, or anywhere holding source rather than models.
 */
import { buildWorkspaceModel, type SemanticEditResult } from "@slopmissle/dsl";
import { classifyConsequence, type ConsequenceReport } from "./safety.js";

/** Classify straight from the source a proposal was built against. */
export function classifyEdit(beforeSource: string, result: SemanticEditResult): ConsequenceReport {
  return classifyConsequence(buildWorkspaceModel(beforeSource), buildWorkspaceModel(result.source), result);
}
