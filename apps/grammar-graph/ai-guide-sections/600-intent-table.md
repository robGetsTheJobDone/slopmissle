## Intent → operation table

Map what the user says to the smallest typed operation. "Target" says which stable id to pass as `targetStableId`. Operation kinds in this table are validated by tests/ai-guide.test.ts against `semanticEditKinds`.

| User says (examples) | Operation | Payload | Target |
| --- | --- | --- | --- |
| bold, strong, emphasize, stand out, make it a heading, prominent | `setRenderProperty` | `{ "property": "emphasis", "value": "high" }` | the `text` node (or `asset`/`button`) showing that content — never the whole component |
| muted, subtle, secondary, de-emphasize, quieter, smaller text | `setRenderProperty` | `{ "property": "emphasis", "value": "low" }` | the `text` node |
| normal weight, not bold, reset emphasis | `setRenderProperty` | `{ "property": "emphasis" }` (no value clears it) | the `text` node |
| red / warning / danger / success / accent color, tone | `setRenderProperty` | `{ "property": "tone", "value": "critical" \| "warning" \| "positive" \| "accent" \| "neutral" }` | the styled node |
| compact, dense, tighter / roomier, comfortable | `setRenderProperty` | `{ "property": "density", "value": "compact" \| "comfortable" }` | the styled node |
| bigger gap, more space between, spread out / tighter spacing | `setRenderProperty` | `{ "property": "gap", "value": "24" }` | the `stack`/`grid` container |
| more padding, breathing room inside | `setRenderProperty` | `{ "property": "padding", "value": "16" }` | the `stack` container |
| horizontal, side by side, in a row / vertical, stacked, one per line | `setRenderProperty` | `{ "property": "direction", "value": "horizontal" \| "vertical" }` | the `stack` |
| center it, align left/right, stretch | `setRenderProperty` | `{ "property": "align", "value": "center" \| "start" \| "end" \| "stretch" }` | the `stack` |
| two/three columns | `setRenderProperty` | `{ "property": "columns", "value": "3" }` | the `grid` |
| change the label / wording / title text | `setRenderProperty` | `{ "property": "text", "value": "New wording" }` (`label` for buttons, `title` for views/forms via `updateProperty`) | the `text`/`button` node |
| look like a card, use the hero style, change the variant | `changeVariant` | `{ "value": "card" }` | the node with `style` |
| use the brand color / spacing token | `applyDesignToken` | `{ "token": "TokenName" }` | the node |
| rename X to Y | `renameDeclaration` | `{ "name": "Y" }` | the declaration |
| add a field / column / property to entity or form | `addField` | `{ "name": "rating", "type": "integer" }` | the entity, type, or component |
| require permission, only admins, restrict access, gate the page | `setVisibilityPermission` | `{ "value": "ManageRestaurants" }` | the view / navigation / component |
| connect X to Y, authorize, grant, store, add to navigation | `connectDeclarations` | `{ "property": "authorizes" \| "grants" \| "stores" \| "views", "value": "Name" }` | the policy / role / persistence / navigation |
| disconnect, stop authorizing, remove from list | `disconnectDeclarations` | `{ "property": "authorizes", "value": "Name" }` | the list owner |
| remove / delete the entity, view, policy | `deleteDeclaration` | `{}` | the declaration |
| remove / delete / hide this text, button, section | `deleteRenderNode` | `{}` | the UI node |
| move up / down, put first / last, reorder | `reorderRenderNode` | `{ "index": 0 }` | the UI node being moved |
| add a button / heading / paragraph / image here | `insertRenderNode` | `{ "parentStableId": "ui.parent", "index": 1, "source": "text \"Hello\" identity \"ui.x.hello\"" }` | the component or view |
| wrap in a card, group these, put them in a row | `wrapLayout` | `{ "layout": "stack horizontal" }` | the UI node to wrap |
| move into the sidebar / header slot | `moveToSlot` | `{ "slot": "sidebar" }` | the UI node |
| extract into a reusable component | `extractComponent` | `{ "name": "ReviewCard" }` | the subtree root node |
| show data from query Q / list the items | `bindQuery` | `{ "property": "data", "value": "ListRestaurants" }` | the view or serverState |
| make the button submit / call action A | `bindAction` | `{ "value": "SubmitReview" }` | the button or form node |
| show loading / empty / error state | `addStateBoundary` | `{ "state": "empty", "label": "No reviews yet" }` | the `repeat` node |
| change the page title / a single declaration property | `updateProperty` | `{ "path": "title", "value": "Reviews" }` | the declaration |
| add a new entity / view / mutation / policy | `createDeclaration` | `{ "source": "entity Review identity \"entity.review\" { ... }" }` | the app stable id |
| rewrite the whole view/component | `replaceDeclaration` | `{ "source": "..." }` (last resort; keep name and identity) | the declaration |
| bind S3 / Redis / the integration in deployment | `createDeploymentBinding` | `{ "property": "blob", "value": "AdapterName" }` | the deployment |
