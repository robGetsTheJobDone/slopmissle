"use client";

import { useState } from "react";
import type { SemanticEditRequest } from "@slopmissle/dsl";

/**
 * The four gestures.
 *
 * Add a field, add a button, gate an action, add a consequence. These cover the
 * overwhelming bulk of real edits, and no fifth ships until a real case does
 * not fit one of them. The constraint is the feature.
 *
 * Type slots are pickers and name slots are text: constraining types produced a
 * benefit that survived the scaffold coming off, while constraining syntax
 * inverted and left people worse off than never being helped.
 */
export type Gesture = "addField" | "addButton" | "gateAction" | "addConsequence";

export interface GestureTarget {
  stableId: string;
  name: string;
  kind: string;
}

const fieldTypes = ["string", "integer", "decimal", "boolean", "date", "timestamp"] as const;

export interface Consequence {
  tier: "quiet" | "confirm";
  line: string;
  newlyPublic: string[];
  widened: Array<{ subject: string; operation: string }>;
  removed: string[];
}

interface Props {
  gesture: Gesture;
  target: GestureTarget;
  /** Capabilities that already exist, for the gate picker. */
  capabilities: GestureTarget[];
  onCancel: () => void;
  onPropose: (operations: SemanticEditRequest[]) => void;
}

export function GestureForm({ gesture, target, capabilities, onCancel, onPropose }: Props) {
  const [name, setName] = useState("");
  const [type, setType] = useState<string>("string");
  const [required, setRequired] = useState(true);
  const [capability, setCapability] = useState(capabilities[0]?.name ?? "");

  const operation = (): SemanticEditRequest | undefined => {
    const base = { operationId: crypto.randomUUID(), targetStableId: target.stableId, expectedSourceVersion: 0 };
    switch (gesture) {
      case "addField":
        if (!name) return undefined;
        return { ...base, kind: "addField", payload: { name, type: required ? type : `optional<${type}>` } };
      case "gateAction":
        if (!capability) return undefined;
        return { ...base, kind: "setVisibilityPermission", payload: { property: "requires", value: capability } };
      case "addButton":
        if (!name) return undefined;
        return { ...base, kind: "insertRenderNode", payload: { source: `button "${name}"` } };
      case "addConsequence":
        if (!name) return undefined;
        return { ...base, kind: "connectDeclarations", payload: { property: "refreshOn", value: name } };
    }
  };

  const label: Record<Gesture, string> = {
    addField: `Add a field to ${target.name}`,
    addButton: `Add a button to ${target.name}`,
    gateAction: `Who can use ${target.name}`,
    addConsequence: `What follows ${target.name}`,
  };

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); const next = operation(); if (next) onPropose([next]); }}
      className="flex flex-col gap-3 rounded border border-accent bg-surface p-3"
    >
      <p className="text-sm font-medium">{label[gesture]}</p>

      <div className="flex flex-wrap gap-2">
        {gesture === "gateAction" ? (
          <select
            id="gesture-capability"
            value={capability}
            onChange={(event) => setCapability(event.target.value)}
            className="rounded border border-rule bg-transparent px-2 py-1.5 text-sm"
          >
            {capabilities.map((option) => (
              <option key={option.stableId} value={option.name}>{option.name}</option>
            ))}
          </select>
        ) : (
          <input
            id="gesture-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={gesture === "addField" ? "fieldName" : gesture === "addButton" ? "Button label" : "SubscriptionName"}
            className="min-w-0 flex-1 rounded border border-rule bg-transparent px-2 py-1.5 text-sm outline-none focus-visible:border-accent"
          />
        )}

        {gesture === "addField" ? (
          <>
            <select
              id="gesture-type"
              value={type}
              onChange={(event) => setType(event.target.value)}
              className="rounded border border-rule bg-transparent px-2 py-1.5 text-sm"
            >
              {fieldTypes.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
            <label className="flex items-center gap-1.5 text-sm text-muted">
              <input id="gesture-required" type="checkbox" checked={required} onChange={(event) => setRequired(event.target.checked)} />
              required
            </label>
          </>
        ) : null}
      </div>

      <div className="flex gap-2">
        <button type="submit" className="rounded bg-accent px-3 py-1.5 text-sm font-medium text-white">Preview</button>
        <button type="button" onClick={onCancel} className="rounded px-3 py-1.5 text-sm text-muted hover:text-ink">Cancel</button>
      </div>
    </form>
  );
}

/**
 * Consequence tiering.
 *
 * Quiet changes accept inline. A destructive, widening or newly-public change
 * gets a real forcing step that cannot be accepted from the click that opened
 * it: explanations alone do not reduce over-reliance, and 61% of AI-authored
 * pull requests get no review at all.
 */
export function ConsequenceCard({
  consequence, onAccept, onDiscard,
}: {
  consequence: Consequence;
  onAccept: () => void;
  onDiscard: () => void;
}) {
  const [reviewed, setReviewed] = useState(false);
  const [acknowledged, setAcknowledged] = useState<Set<string>>(new Set());

  const items = [
    ...consequence.newlyPublic.map((name) => `${name} becomes runnable without signing in`),
    ...consequence.removed.map((name) => `${name} is removed`),
    ...consequence.widened.slice(0, 5).map((entry) => `${entry.subject} gains ${entry.operation}`),
  ];
  const ready = items.every((item) => acknowledged.has(item));

  if (consequence.tier === "quiet") {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded border border-rule bg-surface px-3 py-2">
        <span className="flex-1 text-sm">{consequence.line}</span>
        <button type="button" onClick={onAccept} className="rounded bg-accent px-3 py-1 text-sm font-medium text-white">Apply</button>
        <button type="button" onClick={onDiscard} className="text-sm text-muted hover:text-ink">Discard</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded border border-warn bg-warn-soft px-3 py-3">
      <p className="text-sm font-medium text-warn">{consequence.line}</p>
      {!reviewed ? (
        <div className="flex gap-2">
          <button type="button" onClick={() => setReviewed(true)} className="rounded bg-warn px-3 py-1.5 text-sm font-medium text-white">
            Show what changes
          </button>
          <button type="button" onClick={onDiscard} className="text-sm text-warn hover:underline">Discard</button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-1.5">
            {items.map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-warn">
                <input
                  id={`ack-${item}`}
                  type="checkbox"
                  checked={acknowledged.has(item)}
                  onChange={(event) => {
                    const next = new Set(acknowledged);
                    if (event.target.checked) next.add(item); else next.delete(item);
                    setAcknowledged(next);
                  }}
                  className="mt-0.5"
                />
                <label htmlFor={`ack-${item}`}>{item}</label>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onAccept}
              disabled={!ready}
              className="rounded bg-warn px-3 py-1.5 text-sm font-medium text-white disabled:opacity-40"
            >
              Apply anyway
            </button>
            <button type="button" onClick={onDiscard} className="text-sm text-warn hover:underline">Discard</button>
          </div>
        </>
      )}
    </div>
  );
}
