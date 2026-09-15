/**
 * English projection of the Explain IR.
 *
 * Every sentence the studio shows is written here and nowhere else. The IR
 * carries `{kind, severity, subjects}`; this turns that into words. Swap this
 * module for different verbosity, mobile copy, accessibility text or another
 * language and the IR does not change.
 */
import type { ExplainFinding, ExplainFlow, ExplainStep, StepRole, UserRef } from "./explain-ir.js";

const roleWords: Record<StepRole, string> = {
  trigger: "starts it", action: "does", read: "reads", change: "changes",
  resource: "is changed", event: "announces", effect: "follows up",
  presentation: "is shown",
};

export function roleWord(role: StepRole): string {
  return roleWords[role];
}

const startWords: Record<ExplainFlow["start"]["kind"], string> = {
  screen: "Starts on a screen",
  route: "Starts on a screen",
  schedule: "Runs on a schedule",
  webhook: "Starts when something calls in",
  queue: "Runs from a queue",
  other: "Starts here",
};

export function flowSubtitle(flow: ExplainFlow): string {
  const start = startWords[flow.start.kind];
  return flow.summary.sharedSteps > 0
    ? `${start} · ${flow.summary.sharedSteps} shared with other flows`
    : start;
}

/** Sharing, truncated for a narrow surface. The IR keeps the full list. */
export function sharedPhrase(shared: UserRef[], limit = 1): string | undefined {
  if (shared.length === 0) return undefined;
  if (shared.length <= limit) return `also in ${shared.map((ref) => ref.name).join(" and ")}`;
  return `also in ${shared[0]!.name} and ${shared.length - 1} more`;
}

export function accessPhrase(step: ExplainStep): string | undefined {
  const access = step.access;
  if (!access) return undefined;
  switch (access.mode) {
    case "restricted": {
      const needs = `needs ${access.capabilities.map((ref) => ref.name).join(" and ")}`;
      // Provenance is worth showing: the gate is on the operation it invokes.
      return access.source.kind === "invoked-operation" && access.source.ref
        ? `${needs}, via ${access.source.ref.name}`
        : needs;
    }
    case "authenticated": return "any signed-in member";
    case "public": return "public on purpose";
    case "ungated": return "anyone, signed in or not";
    case "unknown": return "gate not resolved";
  }
}

/** One sentence per finding. `name` resolves a stable id for the reader. */
export function findingSentence(finding: ExplainFinding, name: (stableId: string) => string): string {
  const [first, second] = finding.subjects;
  switch (finding.kind) {
    case "missing-refresh":
      return `${name(first ?? "")} changes data, but nothing refreshes the screen afterwards.`;

    case "retry-cycle":
      return `${name(first ?? "")} can re-enter ${name(second ?? "")} when it retries.`;
    case "ungated-operation":
      return `${name(first ?? "")} can be run by anyone, signed in or not.`;
  }
}

// ---------------------------------------------------------------- studio ---

import type { BehaviorOutcome, StudioAutomation, StudioBehavior } from "./studio-model.js";

const outcomeVerbs: Record<BehaviorOutcome["kind"], string> = {
  creates: "Creates",
  changes: "Changes",
  refreshes: "Updates",
  announces: "Announces",
};

export function outcomePhrase(outcome: BehaviorOutcome): string {
  return `${outcomeVerbs[outcome.kind]} ${outcome.target.name}`;
}

/** What a behavior does, split into the change and what follows it. */
export function behaviorOutcomes(behavior: StudioBehavior): { does: string[]; then: string[] } {
  const does = behavior.outcomes.filter((outcome) => outcome.kind === "creates" || outcome.kind === "changes");
  const then = behavior.outcomes.filter((outcome) => outcome.kind === "refreshes");
  return { does: does.map(outcomePhrase), then: then.map(outcomePhrase) };
}

export function automationPhrase(automation: StudioAutomation): string {
  const refreshed = automation.refreshes.map((ref) => ref.name).join(" and ");
  return refreshed ? `refreshes ${refreshed}` : `runs ${automation.runs.map((ref) => ref.name).join(" and ")}`;
}
