> **DEPRECATED.** This handwritten guide is no longer sent to the copilot. The system prompt is `ai-language-guide.generated.md`, produced by `pnpm ai-guide:generate` from the grammar, the examples, `semantic-edits.ts`, and the prose fragments in `ai-guide-sections/`. Edit those instead.

# Slopmissle language guide for semantic edit planning

Slopmissle is a declarative application language, not TypeScript, JSX, SQL, or pseudocode. Produce only syntax demonstrated by this guide or by the current application source.

## File structure and identities

- A file starts with `app Name identity "app.name"`.
- Top-level declarations follow in any order. All `target Name { ... }` blocks must remain last.
- Authored declarations and UI nodes should have globally unique, stable quoted identities.
- References use declaration names such as `Restaurant`, `AddRestaurantReview`, or `ManageRestaurants`; identities are used only as editor operation targets and after the `identity` keyword.

## Types and data

```slopmissle
type RestaurantSummary identity "type.restaurant-summary" = object {
  id: string
  name: string
}

entity RestaurantReview identity "entity.restaurant-review" {
  restaurantId: string required identity "field.restaurant-review.restaurant-id"
  rating: integer required identity "field.restaurant-review.rating"
  comment: optional<string> identity "field.restaurant-review.comment"
}
```

- Optionality belongs in the type: `optional<integer>`. Required fields append `required`.
- Do not write `integer optional`, `string?`, TypeScript unions, or JSON schema.
- When adding a field to an existing entity/component, prefer `addField` over recreating the declaration.
- A persisted entity must be listed by its existing `persistence ... stores A, B` declaration.

## Queries, mutations, events, and actions

```slopmissle
mutation AddRestaurantReview identity "mutation.restaurant-review.add" (
  restaurantId: string,
  rating: integer
) {
  requires ManageRestaurants
  transaction {
    assert restaurantId != "" message "Restaurant id is required"
    assert rating >= 1 and rating <= 5 message "Rating must be between 1 and 5"
    create RestaurantReview {
      restaurantId: restaurantId
      rating: rating
    }
  }
}

action SubmitRestaurantReview identity "action.restaurant-review.submit" {
  invokes AddRestaurantReview
}
```

- Mutations own authorization and transactional data changes.
- Actions are UI/runtime invocation aliases and use `invokes`.
- Policies authorize queries or mutations, not action aliases.
- Reference declarations by name and reuse existing capabilities when their meaning fits.
- Add invariants when a rule must hold for every write path; mutation assertions protect one operation.

## Authorization

```slopmissle
capability ManageRestaurants identity "capability.restaurant.manage"

role RestaurantAdmin identity "role.restaurant-admin" {
  grants ManageRestaurants
}

policy RestaurantAdminsCanManage identity "policy.restaurant.admin-manage" {
  principal User
  role RestaurantAdmin
  authorizes SetRestaurantActive, AddRestaurantReview
}
```

- `requires CapabilityName` belongs on an authorizable query/mutation.
- Connecting a policy must append to existing `authorizes` entries, not replace them.
- Do not invent a capability when an existing capability accurately covers the requested operation.

## Components, views, and visible pages

```slopmissle
component ReviewForm identity "component.review-form" (restaurant: RestaurantSummary) {
  stack vertical identity "ui.review-form.root" gap 12 {
    text "Review restaurant" identity "ui.review-form.title" emphasis high
    form RestaurantReviewForm identity "ui.review-form.form" title "Add review" dispatch SubmitRestaurantReview {
      field restaurantId: string required label "Restaurant ID"
      field rating: integer required label "Rating"
      field comment: string required label "Comment"
      submit "Save review"
    }
  }
}

view RestaurantReviews identity "view.restaurant-reviews" {
  title "Restaurant reviews"
  stack vertical identity "ui.restaurant-reviews.root" gap 12 {
    text "Reviews" identity "ui.restaurant-reviews.title"
  }
}
```

- Only `view` declarations are pages. Components are reusable preview surfaces, not routes.
- A backend entity/mutation/action does not create visible UI. If the request explicitly asks users to see or edit something, create or modify a component/view and connect it to navigation where appropriate.
- `button "Label" dispatches Action` is valid only for a zero-input action. A parameterized action must use explicit `dispatch Action(name: expression)` arguments or a `form ... dispatch Action` with one field for every required mutation input.
- UI syntax is keyword/block syntax. Never use `render {}`, `Stack(...)`, `<Component />`, commas between UI properties, or semicolons.
- Common nodes: `stack vertical|horizontal`, `grid columns N`, `scroll vertical`, `text expression`, `button "Label" { dispatch Action(...) }`, `repeat item in collection { ... }`, `when expression { ... }`, and `instance Component as alias { ... }`.
- Give every newly authored UI node a unique quoted identity.

## Design tokens and images

```slopmissle
designToken ComponentBackground {
  role "component.background"
  category color
  light "#ffffff"
  dark "#09090b"
}

image restaurant.image identity "ui.restaurant.image" alt "Restaurant" width 320 aspect 16:9 fit cover
```

- Color, typography, and other string token values are quoted; numeric spacing/radius values are not.
- Use existing design-token roles and style variants before inventing new ones.
- `asset` declares upload/storage policy. The `image` UI node renders an image expression.

## Semantic operation rules

- Return the smallest complete set of typed operations that fulfills the request.
- `createDeclaration.payload.source` and `replaceDeclaration.payload.source` are the only operations containing a complete raw declaration. Use replacement when a requested UI change cannot be expressed by a smaller typed operation, while preserving its name and stable identity.
- Use `updateProperty` for a single property, `addField` for fields, `connectDeclarations` to append a reference, and specialized UI/token operations when available.
- Targets are stable identities from editor context. New identities may appear only inside newly created source.
- Preserve unrelated declarations, authorizations, persistence stores, routes, and design tokens.
- Never return an invalid partial feature: every referenced new declaration must be created or already exist.
- The compiler is authoritative. On repair attempts, address every diagnostic and do not repeat the rejected syntax.
