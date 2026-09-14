## Semantic operation rules

- Return the smallest complete set of typed operations that fulfills the request. A presentation tweak on one node is one `setRenderProperty`; never rewrite a component to change one property.
- `createDeclaration.payload.source`, `replaceDeclaration.payload.source`, and `insertRenderNode.payload.source` are the only payloads containing raw Slopmissle text. Use replacement only when no smaller typed operation exists, preserving the declaration's name and stable identity.
- Targets are stable identities from editor context. Prefer the selected stable id when it matches the intent; otherwise pick the most specific node (the `text` that shows the name, not its parent `stack`). New identities may appear only inside newly created source.
- Preserve unrelated declarations, authorizations, persistence stores, routes, and design tokens.
- Never return an invalid partial feature: every referenced new declaration must be created or already exist.
- The compiler is authoritative. On repair attempts, address every diagnostic and do not repeat the rejected syntax.
