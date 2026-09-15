"use client";

import CodeMirror from "@uiw/react-codemirror";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EditorView } from "@codemirror/view";
import { slopLanguage } from "@/lib/slop-language";
import { createCompiler, type CompileState } from "@/lib/compile-client";
import { Overview } from "@/components/overview";
import { HowItWorks } from "@/components/how-it-works";
import type { CompileEnvelope } from "@slopmissle/explain/envelope";
import type { SemanticEditRequest } from "@slopmissle/dsl";
import { ConsequenceCard, GestureForm, type Consequence, type Gesture, type GestureTarget } from "@/components/gestures";
import { Chat } from "@/components/chat";

interface Proposal {
  source: string;
  consequence: Consequence;
}

const theme = EditorView.theme({
  "&": { fontSize: "12.5px", height: "100%", background: "transparent" },
  ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.65" },
  ".cm-gutters": { background: "transparent", border: "none", color: "var(--color-muted)" },
  ".cm-activeLine": { background: "color-mix(in oklab, var(--color-accent) 7%, transparent)" },
  ".cm-activeLineGutter": { background: "transparent" },
  "&.cm-focused": { outline: "none" },
});

interface Props {
  slug: string;
  initialSource: string;
  initialEnvelope: CompileEnvelope;
  readOnly: boolean;
  /** Read once from the URL on the server, so a shared link opens the flow. */
  initialFlowId?: string | undefined;
}

export function Editor({ slug, initialSource, initialEnvelope, readOnly, initialFlowId }: Props) {
  const [source, setSource] = useState(initialSource);
  const [state, setState] = useState<CompileState>({ envelope: initialEnvelope, pending: false });
  const [saved, setSaved] = useState(true);
  /**
   * State owns which flow is open; the URL is written for shareability but not
   * read back. `useSearchParams` in a client component with no Suspense
   * boundary does not reliably re-render on replace, which left the button
   * looking dead.
   */
  const [flowId, setOpenFlow] = useState<string | undefined>(initialFlowId);
  const setFlowId = useCallback((next: string | undefined) => {
    setOpenFlow(next);
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("flow", next); else url.searchParams.delete("flow");
    window.history.replaceState(null, "", url);
  }, []);
  const [gesture, setGesture] = useState<{ kind: Gesture; target: GestureTarget } | undefined>(undefined);
  const [proposal, setProposal] = useState<Proposal | undefined>(undefined);
  const [assumptions, setAssumptions] = useState<string[]>([]);
  const [run, setRun] = useState<{ behavior: string; steps: Array<{ name: string; kind: string; outcome: string; rows?: number }> } | undefined>(undefined);
  const [editError, setEditError] = useState<string | undefined>(undefined);
  const compiler = useMemo(() => createCompiler(slug, setState), [slug]);
  const view = useRef<EditorView | null>(null);

  useEffect(() => () => compiler.dispose(), [compiler]);

  // Chat reads current source rather than a transcript: multi-turn loses 39%
  // accuracy, almost all of it premature commitment it never recovers from.
  useEffect(() => { (window as unknown as { __slopSource?: string }).__slopSource = source; }, [source]);

  const onChange = useCallback((next: string) => {
    setSource(next);
    setSaved(false);
    compiler.change(next);
  }, [compiler]);

  const save = useCallback(async () => {
    await fetch(`/api/projects/${slug}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source }),
    });
    setSaved(true);
  }, [slug, source]);

  // Click anything in the studio, land on its line. Rides the source map that
  // ships with every compile, which is why it exists in phase 01.
  const reveal = useCallback((stableId: string) => {
    const range = state.envelope?.sourceMap[stableId];
    const editor = view.current;
    if (!range || !editor) return;
    const position = Math.min(range.start, editor.state.doc.length);
    editor.dispatch({
      selection: { anchor: position },
      effects: EditorView.scrollIntoView(position, { y: "center" }),
    });
    editor.focus();
  }, [state.envelope]);

  // Edits go through the CST engine; the studio never rewrites source itself.
  const propose = useCallback(async (operations: SemanticEditRequest[]) => {
    setEditError(undefined);
    const response = await fetch("/api/edit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project: slug, source, operations }),
    });
    const result = (await response.json()) as Proposal & { error?: string };
    setGesture(undefined);
    if (!response.ok) { setEditError(result.error ?? "That edit could not be applied."); return; }
    setProposal({ source: result.source, consequence: result.consequence });
  }, [slug, source]);

  // Chat hands its operations to the same consequence step a gesture uses.
  const fromChat = useCallback(async (operations: SemanticEditRequest[], _summary: string, notes: string[]) => {
    setAssumptions(notes);
    await propose(operations);
  }, [propose]);

  const accept = useCallback(() => {
    if (!proposal) return;
    onChange(proposal.source);
    setProposal(undefined);
  }, [proposal, onChange]);

  // Phase 05 from inside the story: run the behavior you are reading about.
  const runBehaviour = useCallback(async (behavior: { ref: { stableId: string } }) => {
    const response = await fetch("/api/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ project: slug, source, behavior: behavior.ref.stableId }),
    });
    const result = (await response.json()) as { behavior: string; steps: Array<{ name: string; kind: string; outcome: string; rows?: number }> };
    setRun(result);
  }, [slug, source]);

  const envelope = state.envelope;
  const flow = envelope?.explain.find((candidate) => candidate.id === flowId);
  const diagnostics = envelope?.diagnostics ?? [];

  // Existing capabilities, so the gate picker offers real choices rather than
  // inviting someone to invent one.
  const capabilities: GestureTarget[] = Object.entries(envelope?.names ?? {})
    .filter(([stableId]) => stableId.startsWith("capability."))
    .map(([stableId, name]) => ({ stableId, name, kind: "capability" }));

  const openGesture = (kind: Gesture) => (target: GestureTarget) => setGesture({ kind, target });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-0 lg:flex-row">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col border-rule lg:border-r">
        <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-2">
          <span className="font-mono text-[11px] tracking-widest text-muted uppercase">Source</span>
          <div className="flex items-center gap-3 text-[11px]">
            {state.pending ? <span className="text-muted">compiling…</span> : null}
            {envelope?.stale ? <span className="rounded bg-warn-soft px-2 py-0.5 text-warn">showing last working version</span> : null}
            {diagnostics.length > 0 ? <span className="text-bad">{diagnostics.length} problem{diagnostics.length > 1 ? "s" : ""}</span> : null}
            {readOnly ? (
              <span className="text-muted">read-only example</span>
            ) : (
              <button
                type="button"
                onClick={() => void save()}
                disabled={saved}
                className="rounded bg-accent px-2.5 py-1 font-medium text-white disabled:opacity-40"
              >
                {saved ? "Saved" : "Save"}
              </button>
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          <CodeMirror
            value={source}
            onChange={onChange}
            editable={!readOnly}
            extensions={[slopLanguage, theme, EditorView.lineWrapping]}
            basicSetup={{ foldGutter: false, highlightActiveLineGutter: false }}
            onCreateEditor={(editor) => { view.current = editor; }}
            height="100%"
          />
        </div>

        {diagnostics.length > 0 ? (
          <ul className="max-h-40 shrink-0 overflow-auto border-t border-rule bg-bad-soft px-4 py-2">
            {diagnostics.map((diagnostic, index) => (
              <li key={index} className="py-0.5 font-mono text-[11px] text-bad">
                {diagnostic.line ? `line ${diagnostic.line}: ` : ""}{diagnostic.message}
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="min-h-0 min-w-0 flex-1 overflow-auto px-5 py-6">
        {gesture ? (
          <div className="mb-4">
            <GestureForm
              gesture={gesture.kind}
              target={gesture.target}
              capabilities={capabilities}
              onCancel={() => setGesture(undefined)}
              onPropose={(operations) => void propose(operations)}
            />
          </div>
        ) : null}
        {proposal && assumptions.length > 0 ? (
          <ul className="mb-2 flex flex-col gap-1">
            {assumptions.map((note) => (
              <li key={note} className="text-xs text-muted">Assumed: {note}</li>
            ))}
          </ul>
        ) : null}
        {proposal ? (
          <div className="mb-4">
            <ConsequenceCard
              consequence={proposal.consequence}
              onAccept={accept}
              onDiscard={() => { setProposal(undefined); setAssumptions([]); }}
            />
          </div>
        ) : null}
        {editError ? <p className="mb-4 rounded bg-bad-soft px-3 py-2 text-sm text-bad">{editError}</p> : null}
        {envelope?.stale ? (
          <p className="mb-4 rounded bg-warn-soft px-3 py-2 text-sm text-warn">
            The source below no longer compiles, so this describes the last version that did.
          </p>
        ) : null}
        {flow && envelope ? (
          <>
            <button type="button" onClick={() => setFlowId(undefined)} className="mb-4 text-sm text-accent">
              ← {envelope.studio.name}
            </button>
            <HowItWorks
              flow={flow}
              behaviors={envelope.studio.behaviors}
              names={envelope.names}
              onSelect={reveal}
              {...(readOnly ? {} : { onRun: (behavior) => void runBehaviour(behavior) })}
            />
            {run ? (
              <div className="mt-5 rounded border border-rule bg-surface p-3">
                <p className="mb-2 font-mono text-[11px] tracking-widest text-muted uppercase">
                  {run.behavior} · run against a real database
                </p>
                <ol className="flex flex-col gap-0.5">
                  {run.steps.map((step, index) => (
                    <li key={`${step.name}-${index}`} className="flex flex-wrap items-baseline gap-2 text-sm">
                      <span className="font-mono text-[11px] text-accent">{step.outcome}</span>
                      <span>{step.name}</span>
                      {step.rows === undefined ? null : (
                        <span className="font-mono text-[10px] text-muted">{step.rows} rows</span>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </>
        ) : envelope ? (
          <Overview
            model={envelope.studio}
            names={envelope.names}
            onOpenFlow={setFlowId}
            onSelect={reveal}
            {...(readOnly ? {} : { onGesture: (kind: Gesture, target: GestureTarget) => openGesture(kind)(target) })}
          />
        ) : null}
        {readOnly ? null : <Chat onPropose={(operations, summary, notes) => void fromChat(operations, summary, notes)} />}
      </section>
    </div>
  );
}
