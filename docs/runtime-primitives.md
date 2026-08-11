# Runtime and platform primitives

This document defines portable application concepts for files, caches, key
value state, webhooks, rate limits, search, and other platform capabilities.
Sections carry their own implementation status; concepts without an implemented
status remain design proposals.

The canonical Application IR should describe required behavior and guarantees.
Products such as Amazon S3, Redis, Memcached, Elasticsearch, or a particular
queue service belong in target profiles and runtime adapters.

## Design boundary

```text
Application intent
    ↓
Canonical Application IR
    ↓
Runtime / Deployment target IR
    ├── local adapters
    ├── managed cloud adapters
    └── self-hosted adapters
```

For example, an application asks for temporary owner-authorized upload access.
A target may implement that with a presigned object-store request, a resumable
upload session, or an application proxy. The temporary URL is an implementation
artifact, not the semantic primitive.

Each proposed concept should be added only through a complete vertical slice:

1. Authoring syntax and generated Langium AST.
2. Canonical node schema and legal graph edges.
3. Semantic analysis and diagnostics.
4. Target lowering and capability negotiation.
5. Runtime adapter contract.
6. Generated client and transport contracts.
7. Local reference adapter.
8. Conformance and end-to-end tests.

## 1. Assets and blob storage

**Status: direct-transfer vertical slice implemented.** Asset and blob-store
syntax, canonical nodes and edges, semantic diagnostics, runtime capability
checks, generated TypeScript/frontend clients, OpenAPI/HTTP transfer routes,
and secure local-filesystem and S3-compatible adapters are available. The S3
adapter issues real signed `PutObject` and `GetObject` requests and verifies a
completed upload with `HeadObject`, including size, content type, and optional
SHA-256 checksum. Multipart upload, asset mutation statements, and scan
workflow event emission remain follow-up slices.

`@slopmissle/blob-local` remains the proxy-transfer reference adapter. It creates
private metadata/blob directories, uses unguessable server-generated storage
keys, writes through atomic temporary files, and never uses a supplied filename
as a path. The restaurant example now exercises the direct-transfer adapter:
Local selects MinIO while Production selects AWS S3 through two deployment
bindings over the same canonical blob store.

An asset is an application-visible file with typed constraints and access
semantics. A blob store is the runtime boundary that persists its bytes.

```slopmissle
asset RestaurantImage {
  content image
  types "image/jpeg", "image/png", "image/webp"
  maximumSize 10 mb
  access authenticated
  ownership uploader
  scan required
  retention permanent
}

blobStore MediaStore {
  stores RestaurantImage
  encryption managed
  versioning enabled
  transfer direct
}

blobAdapter LocalMedia {
  for MediaStore
  protocol s3
  endpoint "S3_ENDPOINT"
  region "S3_REGION"
  bucket "S3_BUCKET"
  accessKey "S3_ACCESS_KEY_ID"
  secretKey "S3_SECRET_ACCESS_KEY"
  pathStyle enabled
}

blobAdapter ProductionMedia {
  for MediaStore
  protocol s3
  region "S3_REGION"
  bucket "S3_BUCKET"
  accessKey "S3_ACCESS_KEY_ID"
  secretKey "S3_SECRET_ACCESS_KEY"
  pathStyle disabled
}

deployment LocalRuntime {
  environment local
  bindBlob LocalMedia
}

deployment ProductionRuntime {
  environment production
  bindBlob ProductionMedia
}
```

Image presentation and upload intent reuse that asset policy without naming a
browser or native picker:

```slopmissle
component MemberProfile(id: string, photoUrl: string) {
  stack vertical {
    image photoUrl alt "Member profile photo"
      width 160 height 160 aspect 1:1 fit cover style "avatar"

    form MemberPhotoForm dispatch UpdateMemberPhoto {
      field id required label "Member ID"
      field photoId: upload RestaurantImage required
        label "Profile photo" placeholder "Choose a photo"
      submit "Save photo"
    }
  }
}
```

`image` carries renderer-neutral sizing and fit intent. `upload` resolves the
referenced asset's accepted media types and maximum byte size during lowering.
The renderer host selects the browser file input or native image picker,
uploads the bytes first, and dispatches the form action with the resulting
asset ID.

The adapter declaration belongs to Runtime/Deployment IR, not canonical asset
intent. `endpoint` is optional so an AWS target uses the SDK's normal service
endpoint; Local supplies MinIO's endpoint and enables path-style addressing.
Compilation rejects missing, duplicate, or ambiguous target bindings. Runtime
assembly lists only the configuration keys required by the selected target.

### Local MinIO, Redis, OpenSearch, and Qdrant

The example Compose project starts infrastructure only; it does not build or
deploy the application. It includes MinIO for assets, Redis for query-cache and
key-value entries, a single-node OpenSearch service for search projections, and
Qdrant for vector projections:

```sh
cd examples/restaurant
cp .env.local.example .env.local
docker compose --profile local --env-file .env.local up -d
```

The bootstrap container creates the bucket and enables versioning. The local
application uses `http://127.0.0.1:9000`; the MinIO console is available on
port `9001`; Redis listens on `6379`; OpenSearch listens on `9200`; Qdrant's
HTTP and gRPC ports are `6333` and `6334`. Named
volumes preserve local objects and indexes, while Redis is deliberately
disposable. Production does not use this Compose file and leaves `S3_ENDPOINT`
unset, allowing the same S3 client and adapter to use AWS S3.

### Direct transfer protocol

1. The authenticated app requests an upload grant from its own backend.
2. The backend authorizes the asset operation, records pending metadata, and
   signs an exact S3 `PutObject` request.
3. The client uploads bytes directly to MinIO or S3 with the signed headers.
4. The client calls `completeUpload`; the backend checks the remote object and
   changes it to `ready` or `quarantined`.
5. Authorized downloads receive a short-lived signed `GetObject` request.

Credentials remain server-side. A presigned request grants only its signed
operation, object key, headers, and lifetime; it is not an application session.

Suggested asset metadata includes:

- Stable asset identity and storage key.
- Original filename and normalized content type.
- Declared and observed byte size.
- Checksum and integrity status.
- Uploading, quarantined, ready, rejected, and deleted lifecycle states.
- Owner identity and optional owning entity reference.
- Creation, completion, expiration, and deletion timestamps.
- Version and derived-asset relationships.

### Operations

The semantic operations should be provider-neutral:

- Begin an upload and return a time-limited upload grant.
- Complete or abort an upload.
- Request an authorized download grant.
- Read asset metadata.
- Delete or expire an asset.
- Create a derived asset such as a thumbnail or transcoded video.

```slopmissle
mutation BeginRestaurantImageUpload(
  restaurantId: string,
  filename: string,
  contentType: string,
  size: integer
): UploadGrant {
  requires ManageRestaurants
  beginUpload RestaurantImage {
    owner: restaurantId
    filename: filename
    contentType: contentType
    size: size
    expiresIn: 10 minutes
  }
}
```

An upload grant should bind an exact asset key, operation, expiry, content type,
maximum size, and checksum requirements. Issuing a grant must perform
authorization first. Possession of a grant should never imply permission to
issue another grant or enumerate other assets.

### Lifecycle events

```slopmissle
event AssetUploadCompleted {
  assetId: string required
  checksum: string required
}

event AssetScanCompleted {
  assetId: string required
  safe: boolean required
}
```

Scanning, metadata extraction, thumbnail generation, and transcoding can then
use the existing workflow and job model.

### Target requirements

A blob target should declare capabilities such as direct upload, direct
download, multipart upload, checksums, versioning, lifecycle expiration,
encryption, and event notification. Compilation should fail when an application
requires a capability unavailable in the selected target.

## 2. Cache

**Status: first distributed query-cache slice implemented.** `queryCache` and
`cacheAdapter` declarations lower into canonical and Runtime/Deployment IR.
Target assembly selects the Redis configuration, generated server composition
performs cache reads and invalidation, and memory and Redis-compatible adapters
implement the same runtime port.

A cache stores disposable, reconstructible values. It should be modeled as an
optimization around a semantic source, not as durable application state.

```slopmissle
queryCache RestaurantSearchCache {
  query SearchRestaurants
  key search, limit, offset
  ttl 60 seconds
  staleWhileRevalidate 30 seconds
  invalidateOn RestaurantChanged
  stampede singleFlight
}

cacheAdapter LocalRestaurantCache {
  for RestaurantSearchCache
  protocol redis
  url "REDIS_URL"
  namespace "bistro-local"
}

deployment LocalRuntime {
  environment local
  bindCache LocalRestaurantCache
}
```

Every query parameter must occur in the declared key exactly once. The runtime
also scopes entries by authorization principal and permission, preventing a
cached authorized result from crossing a security boundary. Omitted defaulted
parameters receive a stable missing marker, so they cannot alias an explicitly
different value.

Redis entries use a generation per cache namespace. Invalidation atomically
increments the generation rather than scanning and deleting keys. A fill that
races with invalidation cannot publish into the new generation; unreachable
entries expire through their normal TTL. Event invalidation is targeted, while
generated write and transaction boundaries conservatively invalidate caches
again after success to avoid commit races.

The runtime supports fresh TTL, stale-while-revalidate, and single-flight fills
within one runtime instance. Redis provides shared entries and global,
race-safe invalidation. Cross-process fill leasing is intentionally reserved
for the coordination/lease slice rather than pretending a cache key is a
distributed lock.

Cache access is fail-open. Read, write, corruption, or invalidation failures are
reported through the runtime error hook but never make the source query or
successful mutation unavailable.

Implemented semantics include:

- Deterministic key construction and namespace isolation.
- TTL and optional stale-while-revalidate duration.
- Event- and mutation-driven invalidation.
- Read-through behavior with fail-open source fallback.
- Per-runtime single-flight stampede protection.

Negative caching, maximum-entry policy, cross-process fill leases, and detailed
hit/miss/eviction metrics remain later increments.

The canonical model should not depend on LRU, LFU, or a specific product unless
the application truly requires that exact eviction guarantee. Most eviction
selection belongs in deployment configuration.

## 3. Key-value state

**Status: first vertical slice implemented.** `keyValueStore`,
`keyValueAdapter`, `bindKeyValue`, and `rateLimit` declarations lower through
canonical and Runtime/Deployment IR. Memory and Redis adapters implement the
same atomic contract. The existing invocation executor can now use a durable
key-value-backed idempotency coordinator.

Key-value state is application-visible and therefore distinct from a disposable
cache. It can support sessions, counters, idempotency records, lightweight
coordination metadata, and expiring tokens.

```slopmissle
keyValueStore RuntimeState {
  namespace sessions
  namespace idempotency
  namespace rateLimits
  durability recoverable
}

keyValueAdapter LocalRuntimeState {
  for RuntimeState
  protocol redis
  url "REDIS_URL"
  prefix "bistro-local-state"
}
```

The portable operation set should remain small:

- `get`, `set`, and `delete`.
- `setIfAbsent`.
- `compareAndSet`.
- Atomic `increment` and `decrement`.
- Expiry and remaining TTL.
- Bounded atomic batches where supported.

Redis may implement caches, key-value state, and coordination. Memcached would
normally satisfy only the disposable cache contract. Keeping the semantic
concepts separate prevents an adapter's product surface from leaking into the
application model.

Keys are namespace-checked by the runtime and hashed by the Redis adapter, so
client idempotency keys and rate-limit subjects do not appear directly in Redis
key names. `setIfAbsent`, compare-and-set, and counter creation with expiry are
atomic. Incrementing an existing counter preserves its original window TTL.

The durable idempotency coordinator creates an expiring pending claim, executes
one owner, atomically replaces that exact claim with a completed JSON result,
and replays it until retention expires. Concurrent processes poll the shared
record rather than repeating the work. Failed operations remove their claim and
remain retryable. Crash recovery currently relies on pending-claim expiration;
renewal belongs to the later lease primitive.

Idempotency is authored against an executable boundary and a declared
key-value namespace. The compiler carries the requirement and retention period
into the runtime manifest, and generated entrypoints enforce the client key:

```slopmissle
idempotencyPolicy RestaurantToggleIdempotency {
  on ToggleRestaurantActive
  store RuntimeState.idempotency
  requirement required
  retention 1 days
}
```

`required` rejects an invocation without an idempotency key. `optional` still
deduplicates and replays when a key is supplied. Host policy may add deadlines
or concurrency controls, while an explicit host idempotency setting overrides
the authored setting for that entrypoint.

## 4. Leases and coordination

Locks and leases require stronger semantics than a cache entry.

```slopmissle
lease RestaurantImportLease {
  key restaurantId
  duration 30 seconds
  renewable
  fencingToken required
}
```

A lease contract should define acquisition, renewal, release, expiry, ownership,
and fencing behavior. Compilation should reject a target that cannot meet a
required fencing or consistency guarantee.

Likely uses include singleton jobs, per-resource imports, workflow coordination,
and duplicate-consumer prevention. Idempotency remains a separate invocation
policy even when a lease or key-value adapter stores its records.

## 5. Webhooks

**Status: implemented.** Webhooks add standard delivery and reception semantics
without tying application intent to an HTTP framework or queue vendor.

```slopmissle
webhook RestaurantChangedWebhook {
  sends RestaurantChanged
  signing hmacSha256
  secrets "RESTAURANT_WEBHOOK_SECRET", "RESTAURANT_WEBHOOK_PREVIOUS_SECRET"
  endpoint "RESTAURANT_WEBHOOK_ENDPOINT"
  retries 8
  backoff exponential
  timeout 10 seconds
  deadLetter enabled
}

webhook PaymentProviderEvents {
  receives PaymentCaptured, PaymentFailed
  signing hmacSha256
  secrets "PAYMENT_WEBHOOK_SECRET", "PAYMENT_WEBHOOK_PREVIOUS_SECRET"
  replayWindow 5 minutes
  replayStore RuntimeState.webhookReplay
}
```

The runtime signs the exact serialized body using a versioned HMAC-SHA256
envelope containing timestamp, delivery identity, and event identity. Inbound
verification operates on the raw body, uses constant-time comparison across all
configured secrets, validates timestamp and envelope headers, and atomically
claims the hashed delivery identity in the declared key-value namespace. This
supports secret rotation without exposing delivery identifiers in Redis keys.
The runtime receiver then forwards the verified typed event and payload through
the application's event boundary; invalid or replayed requests never reach it.

Outbound dispatch classifies `408`, `429`, `5xx`, and transport failures as
retryable, applies fixed or exponential backoff, rotates across resolved
endpoints, enforces the authored request timeout, and returns inspectable
attempt history. A host dead-letter callback receives terminal failures when
enabled. The provided fetch transport performs real POST requests; other hosts
can implement the small transport contract.

The application manifest exports webhook definitions and the runtime assembly
includes every endpoint and secret configuration key. Webhook secrets and
endpoints are values supplied by deployment configuration, never embedded in
generated code. Durable delivery history and a first-party queue-backed
dead-letter adapter remain separate persistence increments.

## 6. Rate limits and quotas

**Status: fixed-window rate limits implemented; quotas remain proposed.** Rate
limits bind a typed query, action, or job to a declared key-value namespace.
Generated entrypoints enforce the selected limit before invocation and HTTP
maps rejection to `429` with retry metadata.

Rate limits protect executable boundaries. Quotas represent product or tenant
entitlements and should not be conflated with infrastructure throttling.

```slopmissle
rateLimit PublicSearchLimit {
  on SearchRestaurants
  store RuntimeState.rateLimits
  key principal
  permits 60 per 1 minutes
  burst 20
  whenUnavailable deny
}

quota RestaurantExportQuota {
  capability ExportRestaurants
  key tenant.id
  permits 10 per day
}
```

The runtime contract should define atomic consumption, retry metadata, clock
behavior, and failure policy when the limiter store is unavailable.

The implemented limiter uses a fixed window with an atomic counter. `burst` is
additional capacity within that window. `whenUnavailable allow` explicitly
fails open; `deny` propagates the store failure. Principal keys require an
authenticated entrypoint, while jobs must use a global key. Sliding windows,
token buckets, tenant/input-derived keys, and durable product quotas remain
future increments.

## 7. Secrets and typed configuration

**Status: first vertical slice implemented.** Typed configuration declarations
are normalized into deployment requirements without putting secret values in
canonical IR or generated artifacts. Existing quoted environment keys remain
supported as legacy string requirements; new adapters can reference declarations
directly.

```slopmissle
configuration NotificationEndpoint: url secret key "NOTIFICATION_ENDPOINT"
configuration UploadGrantLifetime: duration scope staging, production = 10 minutes

deployment Production {
  bind NotificationGateway using NotificationEndpoint
}
```

The implemented types are `string`, `boolean`, `integer`, `url`, and `duration`.
Defaults make non-secret values optional; secret defaults are rejected.
Environment resolution validates and converts values at startup, while
redaction replaces declared secrets before configuration is inspected or logged.
Environment scopes are enforced against the selected deployment. Rotation
behavior and restart-versus-live-reload semantics remain follow-up policy.

## 8. Search indexes

**Status: projection, provider-neutral Retrieval IR, and OpenSearch execution
planning implemented.**
Search should be a projection maintained from canonical entities and events,
not a second informal domain model.

```slopmissle
searchIndex RestaurantSearch {
  source Restaurant
  documentId id
  field name searchable, stored
  field city filterable, stored
  field capacity filterable, sortable, stored
  refreshOn RestaurantChanged
  consistency eventual
}

searchAdapter LocalRestaurantSearch {
  for RestaurantSearch
  protocol opensearch
  url "OPENSEARCH_URL"
  indexPrefix "bistro-local"
  authentication none
}

searchAdapter ProductionRestaurantSearch {
  for RestaurantSearch
  protocol opensearch
  url "OPENSEARCH_URL"
  indexPrefix "bistro-production"
  authentication basic
  username "OPENSEARCH_USERNAME"
  password "OPENSEARCH_PASSWORD"
}

deployment LocalRuntime {
  environment local
  bindSearch LocalRestaurantSearch
}
```

The compiler derives concrete text, keyword, integer, decimal, Boolean, and
date mapping types from entity fields. It rejects non-text searchable fields,
non-scalar filter/sort fields, refresh events without the document identity,
and missing or ambiguous deployment bindings. Runtime assembly exposes only
the selected adapter and its required configuration keys.

The portable runtime supports projection, event-driven upsert/delete, text
search, equality/set filters, sorting, pagination, and full reindexing. A query
does not cross the adapter boundary as an informal request object. It is first
normalized into versioned `RetrievalIr`: a predicate algebra (`matchAll`,
`text`, `equals`, `in`, `range`, `and`, `or`, `not`, and the reserved `vector`
node), projection, ordering, pagination, parameter values, and explicit
capability requirements.

Pure Slopmissle functions used by a query predicate can be inlined from Provider IR
and lowered into that algebra. Request parameters are represented symbolically
until invocation and then bound before provider planning. Each adapter publishes
a capability profile. Compatibility is checked before execution; unsupported
operators are rejected rather than evaluated after retrieval because doing so
would change membership, totals, ordering, or page boundaries.

Reindex
builds a separate generation and activates it only after every document was
written; failure aborts the new generation without disturbing live queries.
The in-memory adapter is the deterministic reference implementation.
`@slopmissle/search-opensearch` implements the same contract through real REST
requests. It compiles Retrieval IR into a typed, inspectable OpenSearch query
execution plan and compiles index definitions into mapping plans; the adapter
then only executes those plans. Physical generation indexes and an atomic alias
swap protect reindexing. The restaurant Compose profile supplies local
OpenSearch; a production deployment points the same adapter at a remote
basic-auth endpoint.

Generated application search operations/composition wiring, automatic
query-to-index association, synchronization checkpoints, resumable bulk
indexing, provider-specific analyzers, drift
diagnostics, AWS SigV4 authentication, and generation cleanup remain follow-up
increments.

### Vector search

**Status: first complete vector projection and multi-provider planning slice
implemented.** Vector search is a separate canonical projection primitive, not
a mode on `searchIndex`:

```slopmissle
vectorIndex RestaurantMeaning {
  source Restaurant
  documentId id
  embed name, description
  dimensions 1536
  metric cosine
  metadata active, category
  refreshOn RestaurantChanged
  consistency eventual
}

embeddingProvider LocalEmbeddings {
  for RestaurantMeaning
  protocol local
  model "development-v1"
  dimensions 1536
  authentication none
}

vectorAdapter LocalVectors {
  for RestaurantMeaning
  protocol qdrant
  url "QDRANT_URL"
  namespace "bistro-local"
  authentication none
}

deployment LocalRuntime {
  environment local
  bindEmbedding LocalEmbeddings
  bindVector LocalVectors
}
```

Canonical `vectorIndex` intent owns input fields, dimensions, distance metric,
filterable metadata, refresh events, and consistency. Runtime/deployment IR
owns the embedding endpoint/model credentials and storage endpoint. The
compiler rejects non-text embedding inputs, unknown metadata, dimension drift,
incomplete credentials, and missing or ambiguous deployment bindings.

The runtime defines a batched embedding-provider contract, validates every returned vector,
maintains generation-safe projections, and supports vector queries combined
with exact/set metadata predicates. A deterministic local embedder and exact
in-memory vector store provide reference semantics. HTTP/OpenAI-compatible
embedding requests and executable Qdrant, pgvector, and OpenSearch k-NN
adapters are implemented. Each provider compiles the same Retrieval IR into an
inspectable target plan before I/O: Qdrant collections/filter JSON, pgvector
DDL and parameterized SQL, or OpenSearch `knn_vector` mappings and k-NN DSL.

The local Compose profile includes Qdrant. Remote deployments use the same
adapter contracts with remote URLs and API keys. Hybrid text/vector score
fusion, durable embedding batch checkpoints, provider rate-limit scheduling,
zero-downtime cleanup of retired generations, automatic model-migration jobs,
and database-backed persistence of pgvector's active-generation pointer remain
follow-up production-hardening increments.

## 9. Audit trails

**Status: implemented.** Audit is durable security and business evidence, not
ordinary diagnostic logging.

```slopmissle
audit RestaurantAdministration {
  records SetRestaurantActive
  actor principal
  subject input.id
  retain 7 years
  capture input
  whenUnavailable deny
}
```

An audit policy may record one or more authorized transactional mutations. The
compiler rejects policies whose principal, subject input, redaction input, or
transaction boundary cannot be proven, and rejects multiple policies on the
same mutation. Actions inherit the mutation boundary, so an action does not
produce a duplicate record.

Generated mutation code places authorization and mutation work inside one
audit boundary. Records distinguish denied authorization, authorized mutation
failure, and success. They include immutable record and policy identities,
actor, action, typed subject, timestamps, retention deadline, correlation
identity, and selected input/result facts. Captured inputs are redacted before
the append-only sink sees them; raw error messages are never recorded.

The sink contract deliberately exposes only `append` and must declare that it
is transactionally enlisted with persistence. The audit append occurs within
the generated persistence transaction callback, allowing `whenUnavailable
deny` to abort the write. A database adapter should implement this with the
same transaction or an atomic outbox. `whenUnavailable allow` is an explicit
availability-over-evidence choice and never happens accidentally.

Retention enforcement, controlled audit-query/export APIs, cryptographic
tamper evidence, and a concrete database outbox adapter remain follow-up
increments; retention intent and `retainUntil` are already present in every
record.

## 10. Scheduled triggers

**Status: implemented.** Jobs can execute through workflows triggered by events or schedules. Scheduled
targets bind an in-process or durable PostgreSQL provider; the durable provider
uses leases, stable occurrence identity, and restart recovery.

```slopmissle
schedule NightlyRestaurantAudit {
  cron "0 2 * * *"
  timezone "America/New_York"
  missedRuns latest
  overlap skip
  fires RestaurantAudit
}
```

Cron expressions use IANA time zones (`UTC` by default). Missed occurrences can
be skipped, coalesced to the latest occurrence, or replayed in order; overlap
can skip backlog accumulated during execution or queue it. Durable delivery is
at least once. Jitter and manual invocation remain future extensions; stable
occurrence identity and idempotency policy integration are implemented.

## 10.1 Durable event delivery

**Status: PostgreSQL transactional-outbox vertical slice implemented.** An
`outbox` declaration enlists event insertion in the mutation's persistence
transaction. The PostgreSQL dispatcher provides restart recovery,
multi-instance leases, heartbeats, bounded retry, dead letters, redrive, and
stable event identity. Durable routes cover workflows, subscriptions, outbound
webhooks, and search-index refresh consumers. See
[`postgres-outbox.md`](postgres-outbox.md).

## 11. Notifications

Email, SMS, push, and in-app notifications can remain integrations at the
delivery boundary while sharing a semantic notification model.

```slopmissle
notification RestaurantStatusNotice {
  channels email, push
  recipient User
  template RestaurantStatusChanged
  preferenceAware
}
```

The model should cover templates, localization, user preferences, suppression,
provider failover, delivery status, and sensitive-data restrictions.

## 12. Realtime channels

The current subscription model describes event-driven state refresh. Realtime
channels can extend it with rooms, presence, cursor recovery, and delivery
requirements without selecting WebSocket, server-sent events, or a hosted
realtime product.

```slopmissle
channel RestaurantOperations {
  topic restaurantId
  events RestaurantChanged
  access ManageRestaurants
  delivery resumable
}
```

## 13. Feature flags and rollout

**Status: first vertical slice implemented.** Flags are typed, support
environment overrides, and use deterministic global, principal, or tenant
targeting. A request resolves one immutable snapshot so a provider update cannot
change behavior halfway through an operation.

```slopmissle
feature NewRestaurantEditor {
  type boolean
  default disabled
  environment staging = enabled
  rollout 10 percent
  key tenant
  whenUnavailable useDefault
}
```

The runtime includes memory and Redis-compatible providers. Redis values are
shared immediately across instances; generated code exposes typed flag
interfaces and a snapshot resolver. `useDefault` is an explicit availability
choice, while `fail` rejects evaluation without exposing provider details.
Ownership, expiry expectations, scheduled cleanup, and external vendor adapters
remain follow-up increments.

## 14. Data governance

Governance connects domain fields to storage, transport, audit, and deployment
behavior.

```slopmissle
classification PersonalData

entity UserProfile {
  email: string required classified PersonalData
}

retention UserDataRetention {
  appliesTo UserProfile
  deleteAfter 2 years inactive
  exportable
  residency regional
}
```

This can drive redaction, encryption requirements, data export, deletion
workflows, retention jobs, logging restrictions, and deployment-region
validation.

## 15. Observability and operational policy

The runtime already emits provider-neutral diagnostics. Deployment intent can
add service-level objectives and alerts without embedding a monitoring vendor.

```slopmissle
objective SearchAvailability {
  operation SearchRestaurants
  availability 99.9 percent
  latency p95 under 300ms
}

alert SearchErrorBudget {
  objective SearchAvailability
  burnRate 4 over 1 hour
}
```

Targets can lower these semantics into dashboards, alerts, traces, metrics, and
log pipelines appropriate to the selected platform.

## Suggested implementation order

The following order maximizes architectural learning and immediate application
value:

1. **Implemented:** asset upload, authorized download, metadata, and deletion
   using local and direct-transfer adapters.
2. **Implemented:** query cache with TTL, invalidation, stale revalidation, and
   single-flight fills using memory and Redis-compatible adapters.
3. **Implemented:** durable idempotency and fixed-window rate limiting over the
   key-value contract.
4. **Implemented:** signed outbound and verified inbound webhooks with secret
   rotation, replay protection, retries, endpoint rotation, and dead-letter hooks.
5. **Implemented:** append-only audit records derived from authorization and
   transactional mutation boundaries.
6. **Implemented:** scheduled workflow triggers with in-process and durable
   PostgreSQL providers.
7. **Implemented:** search index projections, provider-neutral Retrieval IR,
   generational reindexing, and local/remote OpenSearch execution plans and
   adapters.
8. **Implemented:** vector index projections, embedding providers, metadata
   filtering, generation-safe re-embedding, and Qdrant, pgvector, and
   OpenSearch k-NN execution plans and adapters.
8. Typed configuration, feature flags, and data governance.
9. Realtime channels and notification orchestration.
10. Deployment lowering for all implemented runtime requirements.

The first acceptance test should describe an owner-authorized image upload from
an application view through generated transport contracts, complete the upload,
scan it through a workflow, render the resulting asset, and compile the same
application against local and production deployment targets.

## Durable process execution

Compiled `process` nodes can be executed directly with
`createRuntimeProcessEngine`. The runtime is provider-neutral: a
`RuntimeProcessStore` persists instances with optimistic compare-and-set writes,
while a `RuntimeProcessOperationDispatcher` invokes the typed operation IDs
already resolved by the compiler.

Process instances persist their state, input, version, timeout, pending
activity, completed-operation stack, compensation progress, and ordered history.
Operation invocations carry a stable activity ID as their idempotency key. If a
host stops after dispatch begins, a replacement host calls `recover()` and
retries the same activity with the same key. Dispatch adapters therefore have a
stable boundary for idempotent effects. Execution is at least once; an external
effect is exactly once only when its handler atomically deduplicates that key.

Timeout deadlines are stored on the instance rather than held only in memory.
A process worker calls `runDueTimeouts()` to claim due work through the same CAS
boundary. `fail()` walks completed operations in reverse order and dispatches
declared compensators; compensation activities are themselves persisted and
recoverable.

`createRuntimeProcessWorker()` continuously runs timeout and recovery batches
and owns its polling lifecycle until `drain()` or `stop()` is called.
`createMemoryRuntimeProcessStore()` is the reference adapter used for local
execution and conformance tests. Production stores implement the provider-
neutral `RuntimeProcessStore`; stores that support competing workers may also
implement `RuntimeLeasedProcessStore` for atomic claims, heartbeats, and release.

`@slopmissle/process-postgres` and `@slopmissle/process-sqlite` are leased adapters.
PostgreSQL uses `FOR UPDATE SKIP LOCKED`; SQLite uses short `BEGIN IMMEDIATE`
claim transactions. Their tables and lock mechanisms remain provider-side;
none are represented in the grammar, canonical process IR, or planner. See
[PostgreSQL durable processes](postgres-processes.md) and
[SQLite durable workers](sqlite-workers.md).

Process, outbox, and durable scheduler polling share the provider-neutral
[`RuntimeWorkRunner`](runtime-work-runner.md). Storage adapters implement atomic
claim and conditional completion only; lifecycle, capacity, heartbeat, and
lost-lease behavior are common across providers.
