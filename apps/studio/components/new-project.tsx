"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewProject({ examples }: { examples: string[] }) {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const [from, setFrom] = useState<string>("starter");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [draft, setDraft] = useState<string | undefined>();

  async function generate(): Promise<void> {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/generate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt }) });
      const result = (await response.json()) as { source?: string; error?: string };
      if (!response.ok || !result.source) { setError(result.error ?? "Could not generate a draft."); return; }
      setDraft(result.source);
    } catch { setError("Could not reach the AI service."); }
    finally { setBusy(false); }
  }

  async function create(): Promise<void> {
    setBusy(true);
    setError(undefined);
    const body = {
      slug,
      from: from === "starter" || from === "empty" ? from : { example: from },
    };
    const response = await fetch("/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const failure = (await response.json()) as { error?: string };
      setError(failure.error ?? "Could not create that project.");
      setBusy(false);
      return;
    }
    if (draft) {
      const save = await fetch(`/api/projects/${slug}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ source: draft }) });
      if (!save.ok) { setError("The project was created, but its AI draft could not be saved."); setBusy(false); return; }
    }
    setBusy(false);
    router.push(`/p/${slug}`);
  }

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void create(); }}
      className="flex flex-col gap-3 rounded border border-rule bg-surface p-4"
    >
      <div className="flex flex-col gap-2 border-b border-rule pb-4">
        <label htmlFor="new-project-prompt" className="text-sm font-medium">Create with AI</label>
        <div className="flex gap-2"><input id="new-project-prompt" value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="A booking app for a small restaurant" className="min-w-0 flex-1 rounded border border-rule bg-transparent px-3 py-2 text-sm" /><button type="button" onClick={() => void generate()} disabled={busy || !prompt.trim()} className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40">{busy ? "Working…" : "Generate draft"}</button></div>
        {draft ? <><p className="text-xs text-muted">Review and edit the draft, then name the project below to create it.</p><textarea aria-label="AI project draft" value={draft} onChange={(event) => setDraft(event.target.value)} rows={10} className="w-full rounded border border-rule bg-sunk p-3 font-mono text-xs" /></> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          id="new-project-slug"
          value={slug}
          onChange={(event) => setSlug(event.target.value)}
          placeholder="my-app"
          className="min-w-0 flex-1 rounded border border-rule bg-transparent px-3 py-2 text-sm outline-none focus-visible:border-accent"
        />
        <select
          id="new-project-from"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          className="rounded border border-rule bg-transparent px-3 py-2 text-sm"
        >
          <option value="starter">from the starter</option>
          <option value="empty">empty</option>
          {examples.map((example) => (
            <option key={example} value={example}>fork {example}</option>
          ))}
        </select>
        <button
          type="submit"
          disabled={busy || slug.length === 0}
          className="rounded bg-accent px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Create
        </button>
      </div>
      {error ? <p className="text-sm text-bad">{error}</p> : null}
    </form>
  );
}
