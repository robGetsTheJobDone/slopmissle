# Custom code extension contracts

This document proposes first-class escape hatches for application behavior and
interface surfaces implemented outside the Slopmissle language. It also defines how
authentication and authorization apply at every custom-code boundary.

The syntax in this document is a proposal and is not implemented yet.

## Goals

Custom code should allow an application to use specialized algorithms, vendor
SDKs, platform APIs, and bespoke interfaces without creating an invisible hole
in the semantic graph.

For every extension, the compiler should still know:

- Where the code may execute.
- Its typed inputs, outputs, and errors.
- Which identity may invoke it.
- Which capabilities it requires.
- Which application resources it may read or modify.
- Which integrations it may call and events it may emit.
- Which target module and export provide the implementation.
- How to validate, observe, test, and dispose it.

## Architecture

```text
Application source
  └── declares contract, authorization, and effects
          ↓
Canonical Application IR
  └── retains the extension as a typed semantic node
          ↓
Target profile
  └── binds the extension to a module and export
          ↓
Generated adapter
  ├── authenticates the caller
  ├── authorizes required capabilities
  ├── validates input and output
  ├── exposes a restricted execution context
  ├── normalizes errors
  └── emits diagnostics and audit records
          ↓
User-supplied implementation
```

Source paths, package names, JSX, framework components, credentials, and
provider SDKs do not belong in canonical Application IR. They belong in build
target bindings and user modules.

## Extension categories

The initial model should distinguish five contracts:

1. `custom function` for pure computation.
2. `custom operation` for backend behavior with declared effects.
3. `custom component` for externally rendered UI.
4. `custom view` for a complete externally implemented surface.
5. `primitive` for reusable design-system or renderer components.

Keeping these categories separate gives each one an appropriately narrow
execution and security contract.

## Pure custom functions

A custom function performs deterministic computation without application I/O.

```slopmissle
custom function CalculateDeliveryPrice(
  restaurant: RestaurantSummary,
  destination: Address
): Money {
  execution backend
  pure
}
```

Target binding:

```slopmissle
target Production {
  bind CalculateDeliveryPrice
    to "./backend/delivery.ts"
    export "calculateDeliveryPrice"
}
```

Generated implementation contract:

```ts
export interface CalculateDeliveryPriceImplementation {
  execute(input: CalculateDeliveryPriceInput): Promise<Money> | Money;
}
```

Pure functions receive no runtime context, principal, database, network,
configuration, clock, or random-number source. If one of those dependencies is
required, the declaration is a custom operation rather than a pure function.

Pure functions may be emitted into multiple targets when their input and output
types are portable. A function marked `execution backend` cannot be referenced
from a frontend expression unless the compiler creates an explicit remote
operation.

## Custom backend operations

A custom operation performs internal application behavior that cannot be
expressed using the built-in mutation statement algebra.

```slopmissle
custom operation ImportRestaurants(
  asset: reference<RestaurantImport>
): ImportResult {
  execution backend
  requires ManageRestaurants
  reads RestaurantImport
  writes Restaurant
  calls GeocodingGateway.geocode
  emits RestaurantImported
  transaction PrimaryStore
}
```

The declaration is a complete effect budget. Generated code supplies only the
declared ports:

```ts
export interface ImportRestaurantsContext {
  principal: AuthenticatedPrincipal;
  query: QueryPort<"RestaurantImport">;
  create: CreatePort<"Restaurant">;
  update: UpdatePort<"Restaurant">;
  integrations: {
    GeocodingGateway: Pick<GeocodingGatewayPort, "geocode">;
  };
  events: EmitPort<"RestaurantImported">;
}

export interface ImportRestaurantsImplementation {
  execute(
    context: ImportRestaurantsContext,
    input: ImportRestaurantsInput,
  ): Promise<ImportResult>;
}
```

The implementation must not receive the unrestricted `ApplicationRuntime`.
Restricting the context prevents undeclared persistence, integration, event, or
configuration access and preserves graph-level analysis.

### Transaction behavior

When an operation declares a transaction, authentication and authorization run
before entering it. The generated adapter then opens the selected transaction
and constructs all persistence ports from that transaction scope.

An implementation cannot commit, roll back, or open an unrelated transaction
directly. Returning commits the transaction; throwing causes rollback according
to the runtime contract.

Events declared by the operation use the transactional event behavior of the
selected target. A target that cannot meet the required atomicity must fail
capability negotiation during compilation.

## Authentication and authorization

Authentication establishes who is calling. Authorization determines whether
that principal may perform the declared operation. Custom code must never be
invoked before both steps complete.

```text
Transport authentication
    ↓ principal
Principal codec validation
    ↓
Generated capability checks
    ↓
Optional resource policy checks
    ↓
Restricted custom-code context
    ↓
User implementation
```

### Protected custom operations

Custom operations use the same `requires` semantics as queries and mutations:

```slopmissle
custom operation RebuildRestaurantSearch(
  restaurantId: string
): RebuildResult {
  execution backend
  requires ManageRestaurants, RebuildSearch
  reads Restaurant
  writes RestaurantSearchIndex
}
```

Semantic analysis must prove one policy-and-role path for every required
capability. Generated wrappers call authorization for every requirement before
loading resources or invoking custom code.

If authorization fails:

- The implementation is never imported lazily or executed.
- No transaction is opened.
- No persistence, integration, or event port is called.
- The failure is normalized through the same transport error contract as a
  protected query or mutation.
- A safe authorization decision diagnostic may be emitted.

### Public operations

An operation without `requires` is public only when explicitly marked:

```slopmissle
custom operation VerifyPublicInvitation(token: string): InvitationSummary {
  execution backend
  access public
  reads Invitation
}
```

The compiler should reject a custom operation that has neither `requires` nor
an explicit `access public` declaration. This prevents accidental exposure when
a capability line is omitted.

Public operations receive an anonymous request context rather than an
authenticated principal. They may still use rate limits, replay protection,
and audit policies.

### Principal exposure

Custom code receives a normalized principal, never raw cookies, bearer tokens,
session identifiers, authorization headers, or identity-provider credentials.

The declaration controls which claims are visible:

```slopmissle
custom operation GenerateAccountReport(): Report {
  execution backend
  requires ViewAccount
  principal User claims id, tenantId, locale
}
```

Only the declared and policy-required claims appear in the generated context.
The default is the stable principal ID and role/capability information required
for enforcement. Sensitive claims require explicit declaration.

### Resource-scoped authorization

When resource policies are implemented, a custom operation can declare how its
resource is resolved:

```slopmissle
custom operation RecalculateRestaurantScore(
  restaurantId: string
): RestaurantScore {
  execution backend
  requires ManageRestaurant
  resource Restaurant by restaurantId
  reads Restaurant
  writes Restaurant
}
```

The generated wrapper loads the minimum authorization projection, evaluates the
resource policy, and only then creates the custom context. The implementation
must not be responsible for remembering to perform this check itself.

### Service identities

Jobs, workflows, schedules, and machine-to-machine calls should use explicit
service identities:

```slopmissle
serviceIdentity RestaurantImportWorker {
  roles RestaurantImporter
}

job RunRestaurantImport {
  principal RestaurantImportWorker
  handler ImportRestaurants
  retries 5
  backoff exponential
}
```

Service identities follow the same role, capability, and policy graph as human
identities. They do not impersonate the event's initiating user unless a
declaration explicitly requests constrained delegation.

### Delegated user context

Some background work needs attribution to the initiating user without granting
the worker all of that user's session authority. A delegation should contain a
bounded identity, capability set, resource scope, purpose, and expiry:

```slopmissle
workflow RestaurantImport {
  on RestaurantImportRequested
  delegate principal capabilities ManageRestaurants
  scope event.restaurantId
  expiresIn 1 hour
  steps RunRestaurantImport
  failure halt
}
```

Delegation artifacts are runtime-issued capabilities, not copied access tokens.

## Custom frontend components

A custom component is a renderer-provided implementation with typed props,
slots, variants, and semantic events.

```slopmissle
custom component InteractiveMap(
  restaurants: list<RestaurantSummary>,
  selectedId: optional<string>
) {
  execution frontend
  accepts slot marker
  variant compact
  emits RestaurantSelected
  accessibility labelled
}
```

Target-specific bindings:

```slopmissle
target Web {
  bind InteractiveMap
    to "./web/InteractiveMap.tsx"
    export "InteractiveMap"
}

target Mobile {
  bind InteractiveMap
    to "./mobile/InteractiveMap.tsx"
    export "InteractiveMap"
}
```

The UI IR retains the component identity, typed binding expressions, slots, and
variants. The renderer host resolves the component through a generated
registry. React, Preact, and Expo may provide different implementations of the
same semantic contract.

### Frontend authorization

Custom UI must not receive an unrestricted client or raw credentials. Instead,
it receives generated callbacks for declared actions and navigation commands.

```slopmissle
custom component RestaurantAdminMap(
  restaurants: list<RestaurantSummary>
) {
  execution frontend
  requires ManageRestaurants
  actions ToggleRestaurantActive
  emits RestaurantSelected
}
```

The renderer may hide or disable the component when the current session lacks
the required capability. That guard is a usability feature only. Every query,
action, mutation, and custom backend operation remains protected at its runtime
entrypoint.

Generated frontend binding:

```ts
export interface RestaurantAdminMapBinding {
  props: RestaurantAdminMapProps;
  session: Pick<UserSessionState, "principal" | "capabilities">;
  actions: {
    ToggleRestaurantActive(
      input: ToggleRestaurantActiveInput,
    ): Promise<void>;
  };
  emit(event: RestaurantSelectedEvent): void;
}
```

The action callback always uses the normal generated client and transport auth
configuration. A custom component cannot call a mutation adapter directly.

### Session claim access

Frontend extensions must declare the session claims they consume:

```slopmissle
custom component UserGreeting() {
  execution frontend
  session UserSession claims principal.displayName, locale
}
```

The generated binding exposes only those claims. Authentication tokens and
provider session objects are never component props.

## Custom views

A custom view represents an entire externally implemented surface:

```slopmissle
custom view AnalyticsDashboard {
  execution frontend
  requires ViewAnalytics
  data Analytics
  routeParameters {
    tenantId: string
  }
  actions ExportAnalytics
}
```

Custom views participate in normal layout and navigation declarations. Before
mounting a protected view, the navigation host checks the current session and
can render a declared forbidden or authentication-required surface.

```slopmissle
custom view AnalyticsDashboard {
  requires ViewAnalytics
  unauthorized SignInView
  forbidden AccessDeniedView
  # ...
}
```

As with custom components, the route guard is not the final security boundary.
The view's query and action entrypoints enforce authorization independently.

Custom components inside ordinary Slopmissle views should be preferred over entire
custom views because they preserve more compiler knowledge about data loading,
navigation, loading states, accessibility, and layout.

## Design-system primitives

A primitive is supplied by a design-system plugin or renderer host:

```slopmissle
primitive DataTable {
  role table
  props {
    rows: list<Row>
    selected: list<string>
  }
  capabilities sorting, selection, pagination
  emits RowSelected
}
```

```slopmissle
designSystem Acme {
  bind DataTable to AcmeDataTable
  bind Button to AcmeButton
  bind TextInput to AcmeTextInput
}
```

Design-system primitives receive semantic state such as disabled, invalid,
selected, busy, and focused. They do not receive authorization credentials.
Protected commands exposed by a primitive use the same generated callbacks as
custom components.

## Target bindings

A binding selects the implementation without changing application semantics:

```slopmissle
target ProductionWeb {
  bind CalculateDeliveryPrice
    to "@bistro/pricing"
    export "calculateDeliveryPrice"

  bind InteractiveMap
    to "./web/InteractiveMap.tsx"
    export "InteractiveMap"
}
```

Binding validation should check:

- Every required extension has exactly one implementation for the target.
- The module is compatible with the target execution environment.
- The export exists and matches the generated TypeScript contract.
- Frontend-only dependencies do not enter backend bundles and vice versa.
- Server-only secrets cannot be imported by frontend modules.
- Required renderer or runtime capabilities are available.
- Duplicate and unused bindings produce diagnostics.

Canonical serialized Application IR stores the extension identity and contract,
not the binding's filesystem path. A separate target manifest contains resolved
module bindings.

## Error handling

Custom implementations may only expose declared errors:

```slopmissle
custom operation ImportRestaurants(...): ImportResult {
  throws InvalidImportFile, ImportLimitExceeded
  # ...
}
```

Generated adapters map declared errors into stable runtime and transport error
contracts. Unexpected errors become internal failures and must not expose stack
traces, credentials, storage keys, or provider messages to clients.

Authorization failures use the shared authentication-required and forbidden
error contracts rather than extension-specific errors.

## Diagnostics and audit

Every extension invocation should emit provider-neutral diagnostics containing:

- Extension identity and execution target.
- Correlation and span identity.
- Authenticated identity category, but not secret claims.
- Authorization decision and required capability names.
- Duration and normalized outcome.
- Declared persistence, integration, and event dependencies.

Sensitive inputs and outputs are excluded by default. An audit declaration may
select specific safe fields for durable records.

```slopmissle
audit RestaurantImportAudit {
  records ImportRestaurants
  actor principal.id
  subject input.asset.id
  outcome result.status
}
```

## Conformance requirements

The compiler should generate a conformance harness for every extension binding.

Backend checks include:

- Valid input reaches the configured export.
- Invalid input is rejected before invocation.
- Unauthenticated and unauthorized calls never invoke custom code.
- An allowed principal receives only declared claims.
- Only declared runtime ports exist on the context.
- Transactions commit and roll back correctly.
- Declared errors are normalized and unexpected errors remain private.
- Output validation runs before transport serialization.
- Diagnostics and audit events contain no secrets.

Frontend checks include:

- Props, slots, variants, and emitted events match the contract.
- Missing capabilities hide or disable protected UI as declared.
- Protected callbacks still fail when server authorization rejects them.
- Raw credentials are never provided to a component or view.
- Mount, update, slot replacement, and disposal are deterministic.
- Web and native implementations pass the same semantic component suite.

## Proposed IR additions

The canonical graph likely needs these node kinds:

- `customFunction`
- `customOperation`
- `customComponent`
- `customView`
- `designPrimitive`
- `serviceIdentity`

Suggested edges include:

- `requires` from protected extensions to capabilities.
- `reads` and `writes` from custom operations to resources.
- `calls` from custom operations to integration operations.
- `emits` from extensions to events.
- `usesTransaction` from custom operations to persistence.
- `usesSession` from frontend extensions to session state.
- `exposesAction` from frontend extensions to actions.
- `implementsPrimitive` from design-system components to primitives.

Target bindings remain outside canonical Application IR, following the existing
separation between application semantics and build target profiles.

## Suggested implementation order

1. Implement pure custom functions with backend TypeScript bindings.
2. Add protected custom operations with restricted runtime contexts.
3. Generate an authorization conformance test proving denied code never runs.
4. Add custom renderer components with typed props, slots, and events.
5. Add session capability guards and claim projection for frontend extensions.
6. Add custom views and route guard behavior.
7. Add service identities and background-operation authorization.
8. Add design-system primitives and plugin registries.
9. Add resource-scoped policies and bounded delegation.
10. Add non-TypeScript and sandboxed extension targets where needed.

The first vertical acceptance test should define a protected custom restaurant
import operation, bind it to a user TypeScript module, verify that an
unauthorized caller cannot execute it, execute it as an authorized administrator
inside a transaction, emit a typed event, and render the result through a custom
frontend component without exposing authentication credentials.

