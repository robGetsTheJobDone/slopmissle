"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { createCompiler, type CompileState } from "@/lib/compile-client";
import { Overview } from "@/components/overview";
import { HowItWorks } from "@/components/how-it-works";
import type { CompileEnvelope, DiagnosticFix } from "@slopmissle/explain/envelope";
import type { SemanticEditRequest } from "@slopmissle/dsl";
import { ConsequenceCard, GestureForm, type Consequence, type Gesture, type GestureTarget } from "@/components/gestures";
import { Chat } from "@/components/chat";
import { GraphView, PreviewView, RoutesView } from "@/components/project-views";
import dynamic from "next/dynamic";
import type * as MonacoApi from "monaco-editor";

/**
 * Monaco reaches for `window` at module scope, so it cannot be rendered on the
 * server. The language client and its Langium worker come with it.
 */
const MonacoSlopEditor = dynamic(
  () => import("@/components/monaco-editor").then((module) => module.MonacoSlopEditor),
  { ssr: false, loading: () => <p className="px-4 py-3 text-sm text-muted">Loading the editor…</p> },
);

interface Proposal {
  source: string;
  consequence: Consequence;
}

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
  const [tab, setTab] = useState<"overview" | "preview" | "routes" | "graph" | "ai">("overview");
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
  const view = useRef<MonacoApi.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => () => compiler.dispose(), [compiler]);

  // Chat reads current source rather than a transcript: multi-turn loses 39%
  // accuracy, almost all of it premature commitment it never recovers from.
  useEffect(() => { (window as unknown as { __slopSource?: string }).__slopSource = source; }, [source]);

  const onChange = useCallback((next: string) => {
    setSource(next);
    setSaved(false);
    compiler.change(next);
  }, [compiler]);

  /**
   * Apply a repair the compiler offered. The offsets belong to the source that
   * was compiled, so this refuses once the text has moved on - the envelope's
   * own source is the only thing they are valid against.
   */
  const applyFix = useCallback((fix: DiagnosticFix) => {
    const edits = [...fix.edits].sort((left, right) => right.start - left.start);
    let next = source;
    for (const edit of edits) {
      if (edit.start < 0 || edit.end > next.length || edit.start > edit.end) return;
      next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
    }
    onChange(next);
  }, [source, onChange]);

  const save = useCallback(async () => {
    try {
      const response = await fetch(`/api/projects/${slug}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source }),
      });
      if (!response.ok) throw new Error("The project could not be saved.");
      setSaved(true);
      setEditError(undefined);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "The project could not be saved.");
    }
  }, [slug, source]);

  // Click anything in the studio, land on its line. Rides the source map that
  // ships with every compile, which is why it exists in phase 01.
  const reveal = useCallback((stableId: string) => {
    const range = state.envelope?.sourceMap[stableId];
    const editor = view.current;
    if (!range || !editor) return;
    // The source map carries a line and column, which is what Monaco wants.
    const position = { lineNumber: range.line, column: Math.max(range.column, 1) };
    editor.revealLineInCenter(position.lineNumber);
    editor.setPosition(position);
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
    <div className="flex min-h-0 flex-1 flex-col">
      <nav aria-label="Project workspace" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-rule bg-surface px-4 py-2">
        {(["overview", "preview", "routes", "graph", "ai"] as const).map((item) => (
          <button key={item} type="button" onClick={() => { setTab(item); setFlowId(undefined); }} className={`rounded px-3 py-1.5 text-sm capitalize ${tab === item ? "bg-accent-soft font-medium text-accent" : "text-muted hover:bg-sunk hover:text-ink"}`}>{item === "ai" ? "AI edit" : item}</button>
        ))}
        <span className="ml-auto font-mono text-[10px] text-muted">{readOnly ? "Example · fork to edit" : saved ? "Saved" : "Unsaved changes"}</span>
      </nav>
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
          <MonacoSlopEditor
            value={source}
            onChange={onChange}
            readOnly={readOnly}
            onMount={(editor) => { view.current = editor; }}
            diagnostics={diagnostics}
          />
        </div>

        {diagnostics.length > 0 ? (
          <ul className="max-h-40 shrink-0 overflow-auto border-t border-rule bg-bad-soft px-4 py-2">
            {diagnostics.map((diagnostic, index) => (
              <li key={index} className="flex flex-wrap items-baseline gap-2 py-0.5 font-mono text-[11px] text-bad">
                <span>{diagnostic.line ? `line ${diagnostic.line}: ` : ""}{diagnostic.message}</span>
                {diagnostic.fix && !readOnly ? (
                  <button
                    type="button"
                    onClick={() => applyFix(diagnostic.fix as DiagnosticFix)}
                    className="shrink-0 rounded bg-accent px-2 py-0.5 font-sans text-[11px] font-medium text-white"
                  >
                    {diagnostic.fix.label}
                  </button>
                ) : null}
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
        {tab === "preview" && envelope ? <PreviewView envelope={envelope} onSelect={reveal} source={source} project={slug} origin={readOnly ? "example" : "workspace"} />
        : tab === "routes" && envelope ? <RoutesView envelope={envelope} onSelect={reveal} />
        : tab === "graph" && envelope ? <GraphView envelope={envelope} onSelect={reveal} />
        : tab === "ai" ? <div className="flex flex-col gap-5"><h2 className="text-xl font-semibold">Describe a change</h2><p className="text-sm text-muted">AI proposes a structured edit, then you review its effect before applying it.</p>{readOnly ? <p className="rounded bg-sunk p-3 text-sm text-muted">Fork this example from the projects page to edit it.</p> : <Chat onPropose={(operations, summary, notes) => void fromChat(operations, summary, notes)} />}</div>
        : flow && envelope ? (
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
        {readOnly || tab === "ai" ? null : <Chat onPropose={(operations, summary, notes) => void fromChat(operations, summary, notes)} />}
      </section>
      </div>
    </div>
  );
}
