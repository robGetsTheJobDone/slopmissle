"use client";

import { useState } from "react";
import type { StudioAutomation, StudioBehavior, StudioResource } from "@slopmissle/explain/studio";
import { behaviorOutcomes } from "@slopmissle/explain/copy";

type Select = ((stableId: string) => void) | undefined;

function Row({ label, refs, onSelect }: { label: string; refs: { name: string; stableId: string }[]; onSelect?: Select }) {
  if (refs.length === 0) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 py-1">
      <span className="w-24 shrink-0 font-mono text-[10px] tracking-widest text-muted uppercase">{label}</span>
      {refs.map((ref) => (
        <button
          key={ref.stableId}
          type="button"
          onClick={() => onSelect?.(ref.stableId)}
          className="rounded bg-sunk px-2 py-0.5 text-xs hover:text-accent"
        >
          {ref.name}
        </button>
      ))}
    </div>
  );
}

/** What the application stores, and everything that touches it. */
export function ResourceDetail({ resource, onSelect, onAddField }: { resource: StudioResource; onSelect?: Select; onAddField?: (() => void) | undefined }) {
  const [open, setOpen] = useState(false);
  const touches = resource.readBy.length + resource.changedBy.length;
  return (
    <li className="rounded border border-rule bg-surface">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-baseline justify-between gap-3 px-3 py-2 text-left"
      >
        <span className="font-medium">{resource.ref.name}</span>
        <span className="font-mono text-[10px] text-muted">
          {touches === 0 ? "nothing touches this" : `${resource.readBy.length} read · ${resource.changedBy.length} change`}
        </span>
      </button>
      {open ? (
        <div className="border-t border-rule px-3 py-2">
          <Row label="Read by" refs={resource.readBy} onSelect={onSelect} />
          <Row label="Changed by" refs={resource.changedBy} onSelect={onSelect} />
          <Row label="Used in" refs={resource.usedBy} onSelect={onSelect} />
          {onAddField ? (
            <button type="button" onClick={onAddField} className="mt-1 rounded bg-accent-soft px-2 py-1 text-xs text-accent">
              Add a field
            </button>
          ) : null}
          {touches === 0 ? (
            <p className="py-1 text-xs text-muted">
              Nothing reads or writes this, so it is stored and never used.
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** What happens without anyone asking, and the chain it runs. */
export function AutomationDetail({ automation, onSelect }: { automation: StudioAutomation; onSelect?: Select }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="rounded border border-rule bg-surface">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full flex-wrap items-baseline gap-x-2 px-3 py-2 text-left"
      >
        <span className="text-muted">When</span>
        <span className="font-medium">{automation.on.name}</span>
        <span className="text-muted">
          happens, {automation.refreshes.length > 0
            ? `it refreshes ${automation.refreshes.map((ref) => ref.name).join(" and ")}`
            : `it runs ${automation.runs.map((ref) => ref.name).join(" and ")}`}
        </span>
      </button>
      {open ? (
        <div className="border-t border-rule px-3 py-2">
          <Row label="Runs" refs={automation.runs} onSelect={onSelect} />
          <Row label="Refreshes" refs={automation.refreshes} onSelect={onSelect} />
          {automation.refreshes.length === 0 ? (
            <p className="py-1 text-xs text-warn">
              Nothing is refreshed afterwards, so no screen updates from this.
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/** A behavior, with the causal chain behind it. */
export function BehaviorDetail({ behavior, onSelect, onGate }: { behavior: StudioBehavior; onSelect?: Select; onGate?: (() => void) | undefined }) {
  const [open, setOpen] = useState(false);
  const { does, then } = behaviorOutcomes(behavior);
  const ungated = behavior.access?.mode === "ungated";
  return (
    <li className="rounded border border-rule bg-surface">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full flex-col gap-1 px-3 py-2 text-left">
        <span className="flex flex-wrap items-baseline gap-x-3">
          <span className="font-medium">{behavior.ref.name}</span>
          {ungated ? <span className="text-xs text-bad">anyone can run this</span> : null}
        </span>
        {does.length > 0 ? <span className="text-sm text-muted">{does.join(" · ")}</span> : null}
        {then.length > 0 ? <span className="text-sm text-muted">Then {then.join(" · ").toLowerCase()}</span> : null}
      </button>
      {open ? (
        <ol className="border-t border-rule px-3 py-2">
          {onGate ? (
            <li className="pb-1">
              <button type="button" onClick={onGate} className="rounded bg-accent-soft px-2 py-1 text-xs text-accent">
                Change who can use this
              </button>
            </li>
          ) : null}
          {behavior.trace.map((step) => (
            <li key={step.ref.stableId} className="flex flex-wrap items-baseline gap-2 py-0.5 text-xs">
              {step.via ? <span className="font-mono text-[10px] text-accent">{step.via}</span> : <span className="font-mono text-[10px] text-muted">starts</span>}
              <button type="button" onClick={() => onSelect?.(step.ref.stableId)} className="hover:text-accent">
                {step.ref.name}
              </button>
              <span className="font-mono text-[10px] text-muted">{step.ref.kind}</span>
            </li>
          ))}
        </ol>
      ) : null}
    </li>
  );
}
