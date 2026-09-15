"use client";

import type { StudioAccessGrid } from "@slopmissle/explain/studio";

/**
 * Who can do what.
 *
 * The public row comes before the grid, not after it: an operation reachable
 * without signing in is the single thing a person most needs to notice, and it
 * is the class of error that produced a CVE across 170 generated applications.
 */
export function AccessGrid({
  grid, onSelect,
}: {
  grid: StudioAccessGrid;
  onSelect?: ((stableId: string) => void) | undefined;
}) {
  const allowed = (subject: string, operation: string): { ok: boolean; via: string } => {
    const cell = grid.cells.find((entry) => entry.subject === subject && entry.operation === operation);
    return { ok: cell?.allowed ?? false, via: cell?.via ?? "none" };
  };

  return (
    <div className="flex flex-col gap-3">
      {grid.publicOperations.length > 0 ? (
        <div className="rounded bg-bad-soft px-3 py-2 text-sm text-bad">
          <p className="font-medium">
            {grid.publicOperations.length} operation{grid.publicOperations.length > 1 ? "s" : ""} can be run without signing in.
          </p>
          <p className="mt-1">{grid.publicOperations.map((operation) => operation.name).join(", ")}</p>
          {grid.unauthenticated ? (
            <p className="mt-1 text-xs">This application declares no authentication at all.</p>
          ) : null}
        </div>
      ) : (
        <p className="rounded bg-sunk px-3 py-2 text-sm text-muted">
          Every operation is behind an access rule.
        </p>
      )}

      <div className="overflow-x-auto rounded border border-rule bg-surface">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 bg-surface px-3 py-2 text-left font-mono text-[10px] tracking-widest text-muted uppercase">
                Operation
              </th>
              {grid.subjects.map((subject) => (
                <th
                  key={subject.id}
                  className={`px-3 py-2 text-left font-mono text-[10px] tracking-widest uppercase ${
                    subject.kind === "anonymous" ? "text-bad" : "text-muted"
                  }`}
                >
                  {subject.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.operations.map((operation) => {
              const isPublic = grid.publicOperations.some((entry) => entry.stableId === operation.stableId);
              return (
                <tr key={operation.stableId} className={isPublic ? "bg-bad-soft/50" : undefined}>
                  <td className="sticky left-0 border-t border-rule-soft bg-surface px-3 py-1.5">
                    <button
                      type="button"
                      onClick={() => onSelect?.(operation.stableId)}
                      className="font-medium hover:text-accent"
                    >
                      {operation.name}
                    </button>
                  </td>
                  {grid.subjects.map((subject) => {
                    const { ok, via } = allowed(subject.id, operation.stableId);
                    return (
                      <td
                        key={subject.id}
                        title={via}
                        className={`border-t border-rule-soft px-3 py-1.5 ${
                          ok
                            ? subject.kind === "anonymous" ? "text-bad" : "text-ink"
                            : "text-muted"
                        }`}
                      >
                        {ok ? "yes" : "—"}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
