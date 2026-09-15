// Copy only. The package root re-exports the compiler-facing modules, so
// importing from there would drag Langium into the bundle.
import { accessPhrase, findingSentence, flowSubtitle, sharedPhrase } from "@slopmissle/explain/copy";
import type {
  ExplainFinding, ExplainFlow, ExplainRelationship, ExplainStep, StepRole,
} from "@slopmissle/explain/ir";

/** One tone per role. Colour carries meaning here, so it is not decoration. */
const roleTone: Record<StepRole, string> = {
  trigger: "bg-accent-soft text-accent",
  action: "bg-accent-soft text-accent",
  read: "bg-sunk text-muted",
  change: "bg-warn-soft text-warn",
  resource: "bg-sunk text-muted",
  event: "bg-sunk text-muted",
  effect: "bg-sunk text-muted",
  presentation: "bg-sunk text-muted",
};

function Tag({ children, tone }: { children: string; tone?: string }) {
  return (
    <span className={`rounded px-1.5 py-0.5 font-mono text-[10px] tracking-wide uppercase ${tone ?? "bg-sunk text-muted"}`}>
      {children}
    </span>
  );
}

function Step({ step, onSelect }: { step: ExplainStep; onSelect?: ((stableId: string) => void) | undefined }) {
  const access = accessPhrase(step);
  const shared = sharedPhrase(step.sharedWith);
  const ungated = step.access?.mode === "ungated";
  return (
    <li className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-rule py-2 first:border-t-0">
      <button type="button" onClick={() => onSelect?.(step.ref.stableId)} className="min-w-0 font-medium hover:text-accent">{step.ref.name}</button>
      <Tag tone={roleTone[step.role]}>{step.role}</Tag>
      <span className="font-mono text-[11px] text-muted">{step.ref.kind}</span>
      {access ? (
        <span className={`text-xs ${ungated ? "text-bad" : "text-muted"}`}>{access}</span>
      ) : null}
      {shared ? <span className="text-xs text-muted">{shared}</span> : null}
    </li>
  );
}

function Edge({ edge, names }: { edge: ExplainRelationship; names: Record<string, string> }) {
  return (
    <li className="flex flex-wrap items-baseline gap-2 py-1 font-mono text-xs">
      <span>{names[edge.from] ?? edge.from}</span>
      <span className="text-accent">{edge.kind}</span>
      <span className="text-muted">→</span>
      <span>{names[edge.to] ?? edge.to}</span>
      {edge.source?.flipped ? <span className="text-[10px] text-muted">(flipped)</span> : null}
    </li>
  );
}

function Finding({ finding, names }: { finding: ExplainFinding; names: Record<string, string> }) {
  const bad = finding.severity === "error";
  return (
    <li className={`flex gap-2 rounded px-3 py-2 text-sm ${bad ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>
      <span aria-hidden>{bad ? "✗" : "!"}</span>
      <span>{findingSentence(finding, (id) => names[id] ?? id)}</span>
    </li>
  );
}

export function FlowView({ flow, names, onSelect }: { flow: ExplainFlow; names: Record<string, string>; onSelect?: ((stableId: string) => void) | undefined }) {
  const counts = Object.entries(flow.summary.relationships).filter(([, n]) => n > 0);
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">{flow.name}</h1>
        <p className="text-sm text-muted">{flowSubtitle(flow)}</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px] text-muted">
          {counts.map(([kind, n]) => (
            <span key={kind}>
              {n} {kind}
            </span>
          ))}
        </div>
      </header>

      {flow.findings.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {flow.findings.map((finding, index) => (
            <Finding key={`${finding.kind}-${index}`} finding={finding} names={names} />
          ))}
        </ul>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="font-mono text-[11px] tracking-widest text-muted uppercase">
          Steps · {flow.summary.steps}
        </h2>
        <ul className="rounded border border-rule bg-surface px-4 py-2">
          {flow.steps.map((step) => (
            <Step key={step.ref.stableId} step={step} onSelect={onSelect} />
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="font-mono text-[11px] tracking-widest text-muted uppercase">
          Causality · {flow.relationships.length}
        </h2>
        <ul className="rounded border border-rule bg-surface px-4 py-2">
          {flow.relationships.map((edge) => (
            <Edge key={edge.id} edge={edge} names={names} />
          ))}
        </ul>
        <p className="text-xs text-muted">Every edge points the way causality flows.</p>
      </section>
    </article>
  );
}
