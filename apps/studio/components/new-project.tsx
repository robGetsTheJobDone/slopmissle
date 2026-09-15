"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function NewProject({ examples }: { examples: string[] }) {
  const router = useRouter();
  const [slug, setSlug] = useState("");
  const [from, setFrom] = useState<string>("starter");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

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
    setBusy(false);
    if (!response.ok) {
      const failure = (await response.json()) as { error?: string };
      setError(failure.error ?? "Could not create that project.");
      return;
    }
    router.push(`/p/${slug}`);
  }

  return (
    <form
      onSubmit={(event) => { event.preventDefault(); void create(); }}
      className="flex flex-col gap-3 rounded border border-rule bg-surface p-4"
    >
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
