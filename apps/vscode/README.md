# Slopmissle Language

VS Code language support for `.slop` files. Opening a Slopmissle file starts the
bundled Langium language server and enables diagnostics, completion, document
symbols, references, definitions, rename, folding, semantic highlighting,
typed hovers, formatting, declaration snippets, syntax quick fixes, cross-file
call signatures, parameter-name inlay hints, and a refactor for adding
deterministic stable identities. Declaration highlighting
and identity eligibility are derived from the language model so newly added
Slopmissle primitives remain synchronized with the editor.

From the repository root:

```sh
pnpm vscode:install
```

Reload VS Code after installation, then open any `.slop` file.
