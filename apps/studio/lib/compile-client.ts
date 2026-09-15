/**
 * Client side of the compile loop.
 *
 * Edits are debounced and every request carries a revision, so a slow response
 * for older source can never overwrite a newer result. The last good envelope
 * is kept and surfaced as stale rather than blanking the views.
 */
"use client";

import type { CompileEnvelope } from "@slopmissle/explain/envelope";

export interface CompileState {
  envelope?: CompileEnvelope | undefined;
  pending: boolean;
  error?: string | undefined;
}

export function createCompiler(project: string, onChange: (state: CompileState) => void) {
  let revision = 0;
  let latestSent = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: CompileState = { pending: false };

  const emit = (next: Partial<CompileState>): void => {
    current = { ...current, ...next };
    onChange(current);
  };

  async function send(source: string): Promise<void> {
    revision += 1;
    const sent = revision;
    latestSent = sent;
    emit({ pending: true });
    try {
      const response = await fetch("/api/compile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project, source, revision: sent }),
      });
      const envelope = (await response.json()) as CompileEnvelope;
      // Drop anything that is not the request we are waiting on.
      if (envelope.revision !== latestSent) return;
      emit({ envelope, pending: false, error: undefined });
    } catch (error) {
      if (sent !== latestSent) return;
      emit({ pending: false, error: error instanceof Error ? error.message : String(error) });
    }
  }

  return {
    /** Compile now, without waiting for the debounce. */
    compileNow: (source: string) => { if (timer) clearTimeout(timer); return send(source); },
    change(source: string, delay = 400): void {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void send(source); }, delay);
    },
    dispose(): void { if (timer) clearTimeout(timer); },
  };
}
