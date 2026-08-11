# Slopmissle Studio

Slopmissle Studio is a compiler-backed visual IDE for `.slop` applications. The
authored source remains authoritative while Monaco, the application graph,
component canvas, inspector, semantic copilot, and React preview stay
synchronized through stable identities.

Run it from the repository root:

```sh
pnpm grammar-graph:dev
```

Open `http://127.0.0.1:4174`. The restaurant application loads by default. A
different `.slop` file can be opened or dropped anywhere on the studio.

## Editor surfaces

- Monaco provides diagnostics, completion, hover, definition navigation,
  references, formatting, and quick diagnostic navigation.
- A Web Worker runs the real Slopmissle compiler and UI lowering without blocking the
  interface.
- The D3 graph includes application declarations and stable render-node
  identities.
- The visual canvas exposes the component tree, drag-to-reorder behavior, and
  schema-driven declaration and render properties.
- The sandboxed iframe mounts UI IR with `@slopmissle/react-dom`. It supports
  generated fixtures, identity/role context, loading, empty, error, and
  unauthorized states, mobile/tablet/desktop widths, and light/dark themes.
- Authored design tokens are resolved by mode, passed through the renderer style
  template, and exposed as `--slopmissle-*` variables. Authored style variants are
  represented by `data-slopmissle-variant` selectors.

## Semantic editing

Visual and copilot changes produce typed operations against stable IDs and the
expected source version. Proposals are applied to an isolated snapshot, compiled,
lowered to UI IR, and shown as source, graph, and before/after React preview diffs.
The accepted source cannot change until validation passes and the user accepts
the proposal. Partial acceptance is revalidated before application.

The operation engine supports declaration creation/deletion/rename, minimal
property patches, fields and component props, bindings, actions, permissions,
layout wrapping, slots, reorder, variants, design styles, repeat state
boundaries, component extraction, atomic batches, stale-operation rejection, and
undo/redo history.

## Verification

```sh
pnpm --filter @slopmissle/grammar-graph typecheck
pnpm grammar-graph:build
pnpm vitest run tests/visual-editor.test.ts tests/grammar-graph.test.ts
```

The static build is emitted to `apps/grammar-graph/dist` and requires no server
runtime.
