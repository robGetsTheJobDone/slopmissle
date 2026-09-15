"use client";

import { useState } from "react";
import type { SemanticEditRequest } from "@slopmissle/dsl";

/**
 * The front door, never the workshop.
 *
 * Given both a chat and a direct control, people choose the instrument about
 * 94% of the time, so this proposes the same typed operations the gestures do
 * and hands them to the same consequence step. It is a controller, not a second
 * way of editing.
 */
export function Chat({
  onPropose, disabled,
}: {
  onPropose: (operations: SemanticEditRequest[], summary: string, assumptions: string[]) => void;
  disabled?: boolean;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | undefined>();

  async function ask(source: () => string): Promise<void> {
    setBusy(true);
    setNote(undefined);
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ source: source(), prompt }),
    });
    const result = (await response.json()) as {
      error?: string; summary?: string; assumptions?: string[];
      operations?: SemanticEditRequest[]; dropped?: number;
    };
    setBusy(false);
    if (!response.ok) { setNote(result.error ?? "That did not work."); return; }
    if (!result.operations?.length) {
      setNote(result.summary || "Nothing to change. Every operation chat can propose is also a direct control.");
      return;
    }
    const assumptions = result.assumptions ?? [];
    if (result.dropped) assumptions.push(`${result.dropped} proposed change${result.dropped > 1 ? "s were" : " was"} outside the four gestures and dropped.`);
    onPropose(result.operations, result.summary ?? "", assumptions);
    setPrompt("");
  }

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void ask(() => (window as unknown as { __slopSource?: string }).__slopSource ?? ""); }}
      className="flex flex-col gap-2 border-t border-rule px-4 py-3"
    >
      <label htmlFor="chat-prompt" className="font-mono text-[10px] tracking-widest text-muted uppercase">
        Describe a change
      </label>
      <div className="flex gap-2">
        <input
          id="chat-prompt"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          disabled={disabled || busy}
          placeholder="add a pinned field to Note"
          className="min-w-0 flex-1 rounded border border-rule bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-accent"
        />
        <button
          type="submit"
          disabled={disabled || busy || prompt.length === 0}
          className="rounded bg-accent px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {busy ? "Thinking…" : "Propose"}
        </button>
      </div>
      {note ? <p className="text-xs text-muted">{note}</p> : null}
    </form>
  );
}
