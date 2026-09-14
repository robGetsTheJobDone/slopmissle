Slopmissle is a declarative application language, not TypeScript, JSX, SQL, or pseudocode. Produce only syntax shown in this guide or in the current application source. Comments start with `#`.

## File structure and identities

- A file starts with `app Name identity "app.name"`.
- Top-level declarations follow in any order. All `target Name { ... }` blocks must remain last.
- Authored declarations and UI nodes should have globally unique, stable quoted identities (`identity "kind.slug"`). Identities are editor operation targets; they are never used to reference declarations inside the language.
- References use declaration names such as `Restaurant`, `AddRestaurantReview`, or `ManageRestaurants`. Never substitute a quoted identity where a name reference is required.

## Data, behavior, and authorization rules

- Optionality belongs in the type: `optional<integer>`. Required fields append `required`. Do not write `integer optional`, `string?`, TypeScript unions, or JSON schema.
- When adding a field to an existing entity/component, prefer `addField` over recreating the declaration.
- A persisted entity must be listed by its existing `persistence ... stores A, B` declaration (use `connectDeclarations` on `stores`).
- Mutations own authorization and transactional data changes. Actions are UI/runtime invocation aliases and use `invokes`.
- Policies authorize queries or mutations, not action aliases. Connecting a policy must append to existing `authorizes` entries, not replace them.
- `requires CapabilityName` belongs on an authorizable query/mutation. Do not invent a capability when an existing capability accurately covers the requested operation.
- Add invariants when a rule must hold for every write path; mutation assertions protect one operation.
- Color, typography, and other string token values are quoted; numeric spacing/radius values are not. Use existing design-token roles and style variants before inventing new ones.
- `asset` declares upload/storage policy. The `image` UI node renders an image expression.
