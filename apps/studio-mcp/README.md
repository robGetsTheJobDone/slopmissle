# @slopmissle/studio-mcp

A read-only MCP server that binds Claude Code (or any MCP client) to a **running
Slopmissle Studio** — the browser-based `.slop` editor served by the grammar-graph
dev server on `127.0.0.1:4174`.

It lets a model answer "what is the studio doing right now, and what is broken"
without a screenshot and without the user copying console output by hand.

## What it is

The studio's browser tab posts telemetry — console logs, thrown errors, editor
state snapshots, compile diagnostics — to its own dev server, which keeps them in
an in-memory ring buffer and exposes them over `GET /api/studio/*`. This package
is the consumer of those routes. The wire format lives in
[`@slopmissle/studio-telemetry`](../../packages/studio-telemetry/src/index.ts) and is
shared with the producing side.

**Everything here is read-only.** The server issues `GET` requests and nothing
else: it never edits the repository, never drives the editor, and never posts
telemetry back. Every tool is annotated `readOnlyHint: true`.

## Tools

| Tool | What it returns |
| --- | --- |
| `studio_summary` | Health and orientation: is the dev server up, has a browser tab connected, how many buffered events / errors / warnings, and which file, target, role and preview template are open. **Call this first.** |
| `studio_state` | The full editor state: file and source version, selected target and the available ones, role, theme, viewport, selection, live diagnostics, any pending proposal (visual or AI, with validation status and assumptions), preview template info including whether the preview is only an *approximated* Expo render, and declaration counts by kind. |
| `studio_logs` | Recent telemetry events, newest last, one line each with level and source; error stacks included. Filter with `since` / `level` / `source` / `limit`; poll incrementally by passing the reported `latestSeq` back as `since`. Says plainly when older events were evicted from the ring buffer. |
| `studio_diagnostics` | Current compile and lowering diagnostics, formatted with code, message and line/column where known. |
| `studio_errors` | "What is broken right now": error-level events only, most recent first, deduplicated by message + stack with an occurrence count per distinct error. |
| `studio_source` | The open `.slop` source with line numbers and a total line count. Optional `startLine` / `endLine` (1-based, inclusive) slice a large file. |

When the dev server is down, or no browser tab has reported yet, every tool
returns a short explanation of what to do about it — never a stack trace, never
a hang.

## Running it

```bash
# from the repo root
pnpm studio:mcp
```

That serves the tools over **stdio**; it is meant to be launched by an MCP
client, not used interactively. For a quick sanity check, start the studio first:

```bash
pnpm grammar-graph:dev   # serves the studio on http://127.0.0.1:4174
```

then open the studio in a browser so a tab starts reporting telemetry.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `SLOPMISSLE_STUDIO_URL` | `http://127.0.0.1:4174` | Base URL of the studio dev server. |
| `SLOPMISSLE_STUDIO_ALLOW_REMOTE` | unset | Set to `1` to permit a non-loopback host. Without it, any host that is not `localhost` / `127.0.0.0/8` / `::1` is refused: this is a local dev tool and telemetry carries your source text. |
| `SLOPMISSLE_STUDIO_TIMEOUT_MS` | `4000` | Per-request HTTP timeout, capped at 30s. There are no retries — a hung tool call is worse than a clear error. |

## Registering it with Claude Code

The repo already ships a project-scoped [`.mcp.json`](../../.mcp.json):

```json
{
  "mcpServers": {
    "slopmissle-studio": {
      "command": "pnpm",
      "args": ["exec", "tsx", "apps/studio-mcp/src/index.ts"],
      "env": {
        "SLOPMISSLE_STUDIO_URL": "http://127.0.0.1:4174"
      }
    }
  }
}
```

Claude Code picks that up when started from the repo root, prompting once to
approve the project's MCP servers. Check it with `/mcp` inside Claude Code, or
from the shell:

```bash
claude mcp list
```

To register it manually instead (user scope, available in every project):

```bash
claude mcp add slopmissle-studio --scope user -- pnpm exec tsx /absolute/path/to/Tryer/apps/studio-mcp/src/index.ts
```

## Tests

```bash
pnpm exec vitest run tests/studio-mcp.test.ts
```

The tests stand up a stub HTTP server speaking the telemetry contract and drive
the real tool handlers against it, covering the happy paths, query-param
forwarding, error deduplication, source slicing, and each degraded path
(server down, no browser tab, non-loopback URL refused).
