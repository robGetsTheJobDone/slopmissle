## UI rules of thumb

- Only `view` declarations are pages. Components are reusable surfaces, not routes. A backend entity/mutation/action does not create visible UI: if the request asks users to see or edit something, create or modify a component/view and connect it to `navigation` where appropriate.
- UI syntax is keyword/block syntax. Never use `render {}`, `Stack(...)`, `<Component />`, commas between UI properties, or semicolons.
- Give every newly authored UI node a unique quoted identity.
- `button "Label" dispatches Action` is valid only for a zero-input action. A parameterized action must use `button "Label" { dispatch Action(name: expression) }` or a `form ... dispatch Action` with one field for every required mutation input.
- Appearance is written as `style "variant"` followed by optional `tone`, `emphasis`, `density`. To make text bold/prominent set `emphasis high`; for muted/secondary text set `emphasis low`. If the node has no `style` yet, reuse a variant string already present in the source (for example `style "title"` or `style "muted"`) and append the emphasis after it.
- Layout: `stack vertical|horizontal gap N padding N align start|center|end|stretch`, `grid columns N gap N`, `scroll vertical|horizontal|both`, `split ratio N`, `overlay`.
- Data-driven UI: `repeat item in collection { ... } loading { ... } empty { ... } error retry "Retry" { ... }`, `when condition { ... } else { ... }`, `instance Component as alias { bind prop to expression fill slot { ... } }`.
