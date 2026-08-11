# VS Code and the Slopmissle language server

The Slopmissle extension lives in `apps/vscode`. It contributes the `slopmissle`
language for `.slop` files, TextMate syntax highlighting, editor bracket and
comment behavior, and a Node language client. Activating a `.slop` editor forks
the bundled Langium server over VS Code's IPC transport.

Install the local extension from the repository root:

```sh
pnpm vscode:install
```

Reload VS Code after replacing an installed build. Opening any `.slop` file
then starts the server automatically. The workspace also recommends the local
extension, and the `Run Slopmissle VS Code Extension` launch configuration starts
an Extension Development Host for debugging changes with F5.

Development commands:

- `pnpm vscode:build` regenerates the Langium artifacts and bundles the client
  and server.
- `pnpm vscode:smoke` starts the built server over stdio and verifies initialize,
  diagnostics, completion, semantic tokens, typed hovers, signature help,
  parameter inlay hints, document symbols, definitions, references, rename,
  formatting, declaration snippets, syntax quick fixes, cross-file signatures,
  and stable-identity code actions.
- `pnpm vscode:package` creates `apps/vscode/slopmissle-language-0.1.0.vsix`.
- `pnpm vscode:install` packages and force-installs that VSIX through the VS
  Code CLI.

The compiler's existing in-process Langium services continue to use an empty
filesystem. The language-server factory instead receives the LSP connection and
Node filesystem provider. This keeps editor transport out of compiler behavior
while reusing the exact generated grammar, reference model, and value converter.

Reusable language intelligence lives in `packages/dsl/src/slopmissle-lsp.ts`.
The VS Code package remains a thin client and server host. Declaration-aware
symbol and completion kinds, recursive type rendering, effect metadata in
hovers, same-file and indexed cross-file call signatures, argument-name hints,
and stable-identity edits therefore travel with the language service instead
of being reimplemented in the extension UI.

Declaration highlighting is derived from the grammar's `Declaration` union and
parser rules during the extension build. Feature flags, configuration, storage
adapters, and future top-level declarations therefore remain synchronized with
the TextMate grammar. A contract test fails when the generated syntax drifts
from the language grammar.

Feature-flag hovers include type, default, rollout, targeting, provider-failure,
and environment-override policy. Configuration hovers include environment keys
and scopes, while secret defaults are deliberately omitted. Stable-identity
actions use generated AST reflection, so every named grammar node that supports
an identity receives the refactor automatically.

The formatter normalizes structural whitespace, operators, commas, colons, and
brace indentation using the parsed CST, and Langium suppresses formatting in
unsafe parse regions. Completion offers ready-to-edit snippets for feature flags
and typed configuration alongside ordinary grammar completion. Syntax quick
fixes can supply a missing field type or close unmatched declaration braces.
