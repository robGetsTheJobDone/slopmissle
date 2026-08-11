# Authorization

Slopmissle uses a hybrid authorization model rather than role checks alone:

- RBAC supplies scoped bundles of capability through roles.
- ReBAC derives authority from relationships such as owner and author.
- ABAC evaluates principal, resource, and request-context attributes.
- Resource state restricts otherwise valid grants.

The canonical model separates relationships, permissions, operation bindings,
and visibility predicates. This separation is a security boundary: permission
evaluation for one loaded row is not a safe substitute for filtering a list.

## Current implementation

The compiler currently implements:

- typed principal and resource relationships;
- immutable, transferable, and mutable relationship metadata;
- server assignment of principal relationships during creation;
- permissions with allow rules, restrictions, explicit denies, and inclusion;
- inherited permissions through resource relationships;
- role, relationship, authenticated, public, and attribute rules;
- explicit operation-to-permission/resource bindings;
- existing-resource, parent-resource, and collection selectors;
- automatic visibility-predicate compilation for collection queries;
- a provider-neutral default decision engine;
- generated resource loading and authorization before mutations;
- generated ownership injection during creates;
- generated query authorization passed into the persistence request;
- compile-time rejection of unsafe client assignment to server-owned fields;
- default deny and structured authorization decisions.

The older identity → role → capability → policy graph remains supported. It is
useful for coarse operation admission and migration. Resource permissions are
the preferred model for data-dependent authorization.

## Relationships

A relationship is a typed fact. It never grants an action merely by existing.
Each declaration identifies:

- the resource entity;
- a principal identity or another resource as its subject;
- the storage field;
- one, optional-one, or many cardinality;
- immutable, transferable, or mutable lifecycle;
- optional create-time source.

Example:

```slopmissle
relationship PostOwner {
  resource Post
  subject principal User
  field ownerId
  cardinality one
  mutability transferable
  onCreate principal
}

relationship CommentAuthor {
  resource Comment
  subject principal User
  field authorId
  cardinality one
  mutability immutable
  onCreate principal
}
```

`onCreate principal` means the compiler injects the authenticated principal.
The client cannot choose that field. An immutable or transferable authority
relationship cannot be changed through an ordinary update; transfer requires
an explicit relationship operation once transfer workflows are enabled.

Keep these meanings separate:

- `createdBy` is immutable provenance;
- `author` is attribution and may carry limited authority;
- `owner` is current, potentially transferable authority;
- `tenant` is a security boundary, not merely ownership.

## Permissions

A permission is a named decision about one resource type. Allow rules are
alternatives, restrictions must all pass, and any matching deny wins. Missing
permissions, missing grants, failed evaluation, and cycles deny by default.

```slopmissle
permission ViewPost on Post {
  allow when resource.published == true
  allow relationship PostOwner
  allow role Moderator
}

permission EditPost on Post {
  allow relationship PostOwner
  allow role Moderator
  restrict when resource.locked == false
  deny when resource.deleted == true
}
```

Supported grant inputs are:

- `allow everyone`;
- `allow authenticated`;
- `allow role RoleName`;
- `allow relationship RelationshipName` for principal relationships;
- `allow when` with a portable expression;
- `allow permission OtherPermission` on the same resource type.
- `allow related Relationship permission ParentPermission` for inherited authority.

Every allow form can also be an explicit deny. Conditions may read
`principal`, `resource`, and `context`. Calls and aggregates are rejected
because they cannot be lowered consistently into every storage target.

Decision order is:

1. Resolve the permission; unknown means deny.
2. Detect inclusion cycles; cycles mean deny.
3. Evaluate explicit denies.
4. Evaluate every restriction.
5. Find at least one matching allow.
6. Otherwise deny.

The runtime returns a structured reason: granted, no grant, restricted,
explicit deny, or unknown permission. `assert` converts a denial into a stable
`AuthorizationDeniedError`.

Related permission rules solve composite cases without trusting a client-owned
parent identifier as proof of authority:

```slopmissle
relationship CommentPost {
  resource Comment
  subject resource Post
  field postId
  cardinality one
  mutability immutable
}

permission RemoveComment on Comment {
  allow relationship CommentAuthor
  allow related CommentPost permission ManagePost
}
```

The compiler loads the comment, derives its stored `postId`, loads the post,
and evaluates `ManagePost` against that post. The same rule lowers to a
recursive visibility predicate so collection adapters can generate a join.

### Field masks

Permissions can constrain static read and write projections:

```slopmissle
permission EditProfile on Profile {
  allow relationship ProfileOwner
  read fields [displayName, avatarUrl]
  write fields [displayName, avatarUrl]
}
```

The compiler rejects a bound query that selects an excluded field and a bound
mutation that writes an excluded field. An omitted mask means all fields for
that mode; an empty mask means none. Related-resource projections require their
own field policy rather than inheriting the root resource's mask.

### Scoped roles

Global role strings are not sufficient for multi-workspace applications. A
principal may carry scoped memberships, each containing a role and resource
ID. A resource relationship selects the scope:

```slopmissle
permission EditTask on Task {
  allow scoped role Editor by TaskProject
  write fields [summary, status]
}
```

An Editor membership for Project A grants no authority over tasks in Project
B. Scoped-role predicates lower into collection visibility just like owner and
attribute predicates.

## Operations

An authorization operation binds an executable query or mutation to exactly
one permission and explains how its authoritative resource is resolved.

### Existing resource

```slopmissle
authorization EditablePost {
  operation EditPostTitle
  permission EditPost
  resource Post by id
}
```

Generated mutation code loads `Post` by the `id` input and evaluates
`EditPost` before updating it. Resource loading and mutation run inside the
generated transaction for transactional mutations.

### Parent-authorized creation

```slopmissle
authorization AddCommentAccess {
  operation AddComment
  permission CommentOnPost
  parent Post by postId
  assign CommentAuthor from principal
}
```

The parent is authorized because the new comment does not exist yet. The
compiler then adds the authenticated principal as comment author. Supplying an
author from the client is a compile-time error.

### Collection query

```slopmissle
authorization VisiblePosts {
  operation ListPosts
  permission ViewPost
  collection Post
}
```

This does not perform one global Boolean check. It compiles `ViewPost` into a
visibility predicate and passes that predicate, the principal, and permission
name into the persistence query request.

Operation bindings are also treated as authenticated entrypoints by runtime
codecs, generated transport manifests, clients, and action forwarding.

### Ownership transfer

A transferable relationship remains protected from ordinary updates. A
mutation must declare the transfer explicitly:

```slopmissle
authorization ChangePostOwnerAccess {
  operation ChangePostOwner
  permission TransferPost
  resource Post by id
  transfer PostOwner to newOwnerId
}
```

The compiler verifies that the relationship is transferable, the input exists,
the mutation actually assigns it, and the authorizing permission permits that
field. Authorization is evaluated against the old authoritative owner before
the update runs.

## Visibility predicates

A visibility predicate is the storage-neutral, row-level form of a permission.
It is generated from the permission bound to a collection query and stored in
canonical Application IR.

The predicate is applied before ordering, pagination, projection, counting, or
aggregation. A persistence adapter receives the authorization envelope as part
of its typed query request; it must lower the predicate into its native query
language rather than fetch all rows and filter afterward.

The same rule must eventually be lowered for:

- SQL queries and joins;
- search candidate selection, snippets, and facets;
- realtime subscription admission and revocation;
- exports, counts, and aggregates;
- cache visibility partitioning.

An adapter that cannot preserve a predicate's semantics must reject the query.
Silent post-fetch fallback is not safe.

## Canonical authorization manifest

Application IR contains a versioned, default-deny authorization manifest:

- relationships with stable IDs and self-contained field metadata;
- permissions and normalized rules;
- operation bindings and resource selectors;
- server-side relationship assignments;
- compiled visibility predicates.

The manifest is emitted into generated TypeScript as
`applicationAuthorization`. Runtime composition constructs the default engine
from this manifest. Applications may supply an external resource-authorization
service, but the default declared policy is executable without one.

The application still supplies `loadAuthorizationResource` because locating a
record belongs to the selected persistence implementation. That loader must
return the authoritative stored resource, never client input.

## Compile-time guarantees

Semantic analysis currently rejects:

- unknown relationship resources, subjects, and fields;
- relationship fields whose cardinality/type is incompatible;
- principal create assignment on a resource relationship;
- permissions without an allow rule;
- relationship rules targeting another resource type;
- included permissions targeting another resource type;
- unknown roles and permission inclusion cycles;
- invalid scoped-role and related-permission relationship paths;
- unknown, duplicate, unreadable, or unwritable permission fields;
- non-portable expression roots, calls, and aggregates;
- operation/permission/resource mismatches;
- collection authorization bound to a mutation;
- query authorization bound to a different source entity;
- unknown resource key inputs;
- invalid server assignments or assignments without a matching create;
- multiple ambiguous authorization bindings on one operation;
- missing or duplicate visibility predicates;
- client writes to server-assigned fields;
- generic updates to immutable or transferable relationships;
- transfers that do not target a transferable relationship or are not applied
  by their mutation.

## Runtime trust boundary

The enforcement sequence is:

1. Transport authenticates the request and constructs a principal.
2. Runtime codecs validate the principal and operation input.
3. The generated operation resolves authoritative stored resources.
4. The default engine or an explicitly supplied replacement decides.
5. Collection queries carry the compiled predicate into persistence.
6. Only an allowed operation reaches mutation or returns visible data.

Frontend control visibility is an ergonomic projection of these decisions. It
is never the enforcement boundary.

## Remaining extensions

The current core deliberately leaves these as explicit next stages rather than
pretending they are solved:

- invitation/acceptance workflows and transfer recipient eligibility;
- runtime value redaction and purpose-specific field masks;
- continuous subscription reauthorization;
- search-adapter and SQL-adapter predicate conformance suites;
- service identities, delegation, impersonation, and step-up authentication;
- cache invalidation by policy version.

Policy-decision and mutation-outcome audit sinks are now implemented through
the `audit` runtime primitive. An authored audit policy wraps authorization and
transactional mutation execution, producing distinct denied, failed, and
successful append-only records without exposing raw failure messages. See
[`runtime-primitives.md`](runtime-primitives.md#audit-trails).

These additions must extend the canonical manifest and pass semantic,
decision-engine, generated-operation, persistence, transport, and direct-call
conformance tests. They must not become target-specific authorization code.
