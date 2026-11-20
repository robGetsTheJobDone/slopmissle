"use client";

import { behaviorOutcomes, findingSentence } from "@slopmissle/explain/copy";
import type { StudioAppModel, StudioBehavior, StudioSurface } from "@slopmissle/explain/studio";
import { AccessGrid } from "@/components/access";
import { AutomationDetail, BehaviorDetail, ResourceDetail } from "@/components/detail";

type Select = ((stableId: string) => void) | undefined;
type OnGesture = ((kind: "addField" | "addButton" | "gateAction" | "addConsequence", target: { stableId: string; name: string; kind: string }) => void) | undefined;

function Section({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 font-mono text-[11px] tracking-widest text-muted uppercase">
        {title}
        {count === undefined ? null : <span className="text-ink">{count}</span>}
      </h2>
      {children}
    </section>
  );
}

function Behavior({ behavior, onSelect }: { behavior: StudioBehavior; onSelect?: Select }) {
  const { does, then } = behaviorOutcomes(behavior);
  const ungated = behavior.access?.mode === "ungated";
  return (
    <li className="flex flex-col gap-1 border-t border-rule py-2 first:border-t-0">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <button type="button" onClick={() => onSelect?.(behavior.ref.stableId)} className="font-medium hover:text-accent">{behavior.ref.name}</button>
        {ungated ? <span className="text-xs text-bad">anyone can run this</span> : null}
      </div>
      {does.length > 0 ? <p className="text-sm text-muted">{does.join(" · ")}</p> : null}
      {then.length > 0 ? <p className="text-sm text-muted">Then {then.join(" · ").toLowerCase()}</p> : null}
    </li>
  );
}

function Surface({ surface, behaviors, onSelect, onOpenFlow, onAddButton }: { surface: StudioSurface; behaviors: StudioBehavior[]; onSelect?: Select; onOpenFlow?: ((flowId: string) => void) | undefined; onAddButton?: (() => void) | undefined }) {
  const mine = behaviors.filter((behavior) =>
    surface.behaviors.some((ref) => ref.stableId === behavior.ref.stableId));
  return (
    <div className="flex flex-col gap-2 rounded border border-rule bg-surface p-4">
      <div className="flex items-baseline justify-between gap-2">
        <button type="button" onClick={() => onSelect?.(surface.ref.stableId)} className="font-medium hover:text-accent">{surface.ref.name}</button>
        {onOpenFlow ? <button type="button" onClick={() => onOpenFlow(surface.flowId)} className="font-mono text-[10px] text-muted hover:text-accent">how it works →</button> : null}
      </div>
      {surface.reads.length > 0 ? (
        <p className="text-sm text-muted">Shows {surface.reads.map((ref) => ref.name).join(", ")}</p>
      ) : null}
      {mine.length > 0 ? (
        <ul className="mt-1">
          {mine.map((behavior) => <Behavior key={behavior.ref.stableId} behavior={behavior} onSelect={onSelect} />)}
        </ul>
      ) : (
        <p className="text-sm text-muted">Nothing to do here — this screen only reads.</p>
      )}
      {onAddButton ? <button type="button" onClick={onAddButton} className="self-start rounded bg-accent-soft px-2 py-1 text-xs text-accent">Add a button</button> : null}
    </div>
  );
}

export function Overview({ model, names, onSelect, onOpenFlow, onGesture }: { model: StudioAppModel; names: Record<string, string>; onSelect?: Select; onOpenFlow?: ((flowId: string) => void) | undefined; onGesture?: OnGesture }) {
  const { counts } = model;
  const stats: Array<[number, string]> = [
    [counts.surfaces, counts.surfaces === 1 ? "screen" : "screens"],
    [counts.behaviors, counts.behaviors === 1 ? "action" : "actions"],
    [counts.resources, counts.resources === 1 ? "data type" : "data types"],
    [counts.automations, counts.automations === 1 ? "automatic update" : "automatic updates"],
  ];

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{model.name}</h1>
        <p className="flex flex-wrap gap-x-4 text-sm text-muted">
          {stats.map(([n, label]) => <span key={label}>{n} {label}</span>)}
          {counts.issues > 0 ? <span className="text-bad">{counts.issues} access problems</span> : null}
        </p>
      </header>

      <Section title="What users can do" count={model.surfaces.length}>
        <div className="grid gap-3 md:grid-cols-2">
          {model.surfaces.map((surface) => (
            <Surface key={surface.flowId} surface={surface} behaviors={model.behaviors} onSelect={onSelect} onOpenFlow={onOpenFlow} {...(onGesture && surface.ref.kind === "view" ? { onAddButton: () => onGesture("addButton", surface.ref) } : {})} />
          ))}
        </div>
        {model.surfaces.length === 0 ? (
          <p className="text-sm text-muted">This application has no screens. It runs on its own.</p>
        ) : null}
      </Section>

      <Section title="Data" count={model.resources.length}>
        <ul className="flex flex-col gap-1">
          {model.resources.map((resource) => (
            <ResourceDetail
              key={resource.ref.stableId}
              resource={resource}
              onSelect={onSelect}
              {...(onGesture ? { onAddField: () => onGesture("addField", resource.ref) } : {})}
            />
          ))}
        </ul>
      </Section>

      <Section title="What can be done" count={model.behaviors.length}>
        <ul className="flex flex-col gap-1">
          {model.behaviors.map((behavior) => (
            <BehaviorDetail
              key={behavior.ref.stableId}
              behavior={behavior}
              onSelect={onSelect}
              {...(onGesture ? { onGate: () => onGesture("gateAction", behavior.ref) } : {})}
            />
          ))}
        </ul>
      </Section>

      <Section title="Automatic behavior" count={model.automations.length}>
        <ul className="flex flex-col gap-1">
          {model.automations.map((automation) => (
            <AutomationDetail key={automation.on.stableId} automation={automation} onSelect={onSelect} />
          ))}
        </ul>
      </Section>

      {model.access ? (
        <Section title="Access" count={model.access.operations.length}>
          <AccessGrid grid={model.access} onSelect={onSelect} />
        </Section>
      ) : null}

      {model.issues.length > 0 ? (
        <Section title="Problems" count={model.issues.length}>
          <ul className="flex flex-col gap-2">
            {model.issues.map((issue, i) => (
              <li
                key={`${issue.finding.kind}-${i}`}
                className={`rounded px-3 py-2 text-sm ${
                  issue.finding.severity === "error" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"
                }`}
              >
                {findingSentence(issue.finding, (id) => names[id] ?? id)}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}
