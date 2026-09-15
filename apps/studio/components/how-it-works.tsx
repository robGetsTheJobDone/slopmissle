"use client";

import { findingSentence } from "@slopmissle/explain/copy";
import type { ExplainFlow, ExplainRelationship, UserRef } from "@slopmissle/explain/ir";
import type { StudioBehavior } from "@slopmissle/explain/studio";

/**
 * How a screen works, told as the causal story rather than shown as a graph.
 *
 * Three acts: what fills the screen, what each action does, and how the screen
 * finds out. The payoff is the last one closing back to the first - that loop
 * is the thing the causal edge directions were for, and a flat edge list hides
 * it completely. When it does not close, that is the bug worth shouting about.
 */
type Select = ((stableId: string) => void) | undefined;

interface Props {
  flow: ExplainFlow;
  behaviors: StudioBehavior[];
  names: Record<string, string>;
  onSelect?: Select;
  onRun?: ((behavior: StudioBehavior) => void) | undefined;
}

const verbs: Record<ExplainRelationship["kind"], string> = {
  calls: "calls", reads: "reads", writes: "writes", emits: "emits",
  triggers: "triggers", refreshes: "refreshes", renders: "renders",
  navigates: "goes to", retries: "retries",
};

function Line({
  from, kind, to, depth, onSelect, highlight,
}: {
  from: UserRef; kind: ExplainRelationship["kind"]; to: UserRef;
  depth: number; onSelect?: Select; highlight?: boolean;
}) {
  return (
    <li
      className={`flex flex-wrap items-baseline gap-2 py-1 text-sm ${highlight ? "rounded bg-accent-soft px-2" : ""}`}
      style={{ paddingLeft: `${depth * 1.25}rem` }}
    >
      <button type="button" onClick={() => onSelect?.(from.stableId)} className="font-medium hover:text-accent">
        {from.name}
      </button>
      <span className="font-mono text-[11px] text-accent">{verbs[kind]}</span>
      <button type="button" onClick={() => onSelect?.(to.stableId)} className="hover:text-accent">
        {to.name}
      </button>
    </li>
  );
}

function Act({ title, note, children }: { title: string; note?: string | undefined; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-mono text-[11px] tracking-widest text-muted uppercase">{title}</h3>
      {note ? <p className="text-xs text-muted">{note}</p> : null}
      <ul className="rounded border border-rule bg-surface px-3 py-2">{children}</ul>
    </section>
  );
}

export function HowItWorks({ flow, behaviors, names, onSelect, onRun }: Props) {
  const refOf = new Map<string, UserRef>(flow.steps.map((step) => [step.ref.stableId, step.ref]));
  const edge = (from: string, kinds: ExplainRelationship["kind"][]) =>
    flow.relationships.filter((candidate) => candidate.from === from && kinds.includes(candidate.kind));

  /** Walk one kind of edge outward from a root, depth-first, without cycling. */
  const chain = (
    root: string,
    kinds: ExplainRelationship["kind"][],
    seen = new Set<string>(),
    depth = 0,
  ): Array<{ from: UserRef; kind: ExplainRelationship["kind"]; to: UserRef; depth: number }> => {
    if (seen.has(root)) return [];
    seen.add(root);
    return edge(root, kinds).flatMap((relationship) => {
      const from = refOf.get(relationship.from);
      const to = refOf.get(relationship.to);
      if (!from || !to) return [];
      return [{ from, kind: relationship.kind, to, depth }, ...chain(relationship.to, kinds, seen, depth + 1)];
    });
  };

  const rootId = flow.start.ref.stableId;
  const reads = chain(rootId, ["reads", "renders"]);
  /** What the screen ultimately depends on: the targets of its read chain. */
  const readTargets = new Set(reads.map((line) => line.to.stableId));

  const mine = behaviors.filter((behavior) =>
    flow.steps.some((step) => step.ref.stableId === behavior.ref.stableId));

  // The loop: anything that refreshes something the screen reads.
  const closing = flow.relationships.filter(
    (relationship) => relationship.kind === "refreshes" && readTargets.has(relationship.to),
  );
  const consequences = flow.relationships.filter((relationship) =>
    relationship.kind === "triggers" || relationship.kind === "refreshes");

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h2 className="text-xl font-semibold tracking-tight">{flow.name}</h2>
        <p className="text-sm text-muted">How it works, from the screen outwards.</p>
      </header>

      <Act title="What fills the screen" note={reads.length === 0 ? undefined : `${flow.start.ref.name} and everything it depends on.`}>
        {reads.length === 0 ? (
          <li className="py-1 text-sm text-muted">This screen reads nothing. It shows only what it is given.</li>
        ) : (
          reads.map((line) => (
            <Line key={`${line.from.stableId}-${line.kind}-${line.to.stableId}`} {...line} onSelect={onSelect} />
          ))
        )}
      </Act>

      {mine.map((behavior) => {
        const steps = behavior.trace.slice(1);
        return (
          <Act key={behavior.ref.stableId} title={`When someone uses ${behavior.ref.name}`}>
            {steps.length === 0 ? (
              <li className="py-1 text-sm text-muted">Nothing follows from it.</li>
            ) : (
              steps.map((step, index) => (
                <li
                  key={step.ref.stableId}
                  className="flex flex-wrap items-baseline gap-2 py-1 text-sm"
                  style={{ paddingLeft: `${index * 0.75}rem` }}
                >
                  <span className="font-mono text-[11px] text-accent">{step.via ? verbs[step.via] : "starts"}</span>
                  <button type="button" onClick={() => onSelect?.(step.ref.stableId)} className="hover:text-accent">
                    {step.ref.name}
                  </button>
                </li>
              ))
            )}
            {onRun ? (
              <li className="pt-2">
                <button
                  type="button"
                  onClick={() => onRun(behavior)}
                  className="rounded bg-accent-soft px-2 py-1 text-xs text-accent"
                >
                  Run it against a real database
                </button>
              </li>
            ) : null}
          </Act>
        );
      })}

      <Act
        title="How the screen finds out"
        note={closing.length > 0
          ? "The last line returns to what the screen reads, so the loop closes."
          : undefined}
      >
        {consequences.length === 0 ? (
          <li className="py-1 text-sm text-warn">
            Nothing refreshes afterwards, so this screen will not update after a change.
          </li>
        ) : (
          consequences.map((relationship) => {
            const from = refOf.get(relationship.from);
            const to = refOf.get(relationship.to);
            if (!from || !to) return null;
            return (
              <Line
                key={`${relationship.from}-${relationship.kind}-${relationship.to}`}
                from={from}
                kind={relationship.kind}
                to={to}
                depth={0}
                onSelect={onSelect}
                highlight={relationship.kind === "refreshes" && readTargets.has(relationship.to)}
              />
            );
          })
        )}
      </Act>

      {flow.findings.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {flow.findings.map((finding, index) => (
            <li
              key={`${finding.kind}-${index}`}
              className={`rounded px-3 py-2 text-sm ${
                finding.severity === "error" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
              }`}
            >
              {findingSentence(finding, (id) => names[id] ?? id)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
