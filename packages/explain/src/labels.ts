/**
 * Label layer: human phrase plus canonical keyword, shown together, always.
 *
 * There is NO toggle. Word has printed keyboard shortcuts beside menu items for
 * thirty years and a study of 251 experienced users found they still do not
 * adopt them; an off-by-default toggle is strictly weaker than a permanent
 * label that already fails to teach.
 *
 * Search aliases are the mechanism with the best evidence: two people pick the
 * same term for the same thing less than 20% of the time, so one extra
 * designer-chosen word is not aliasing. Accept every synonym, answer with the
 * canonical keyword.
 *
 * Human phrases must be ACCURATE. A wrong-but-friendly name has to be unlearned
 * later and costs more than a hard correct one. Where no accurate short phrase
 * exists, return the keyword itself rather than inventing one.
 *
 * CONTRACT - types frozen for parallel work. Add OPTIONAL fields only.
 */

export const labelContractVersion = 1;

export interface Label {
  /** Canonical grammar keyword, e.g. "capability". Always rendered. */
  keyword: string;
  /**
   * Accurate human phrase, e.g. "who can". Equals `keyword` when no accurate
   * short phrase exists - never invent a lossy one.
   */
  human: string;
  /** One-sentence gloss for hover and first encounter. */
  gloss: string;
  /** Every term search should accept for this kind, lowercase, including the keyword. */
  aliases: string[];
  /**
   * OPTIONAL (added): the Langium AST `$type` this keyword parses into, e.g.
   * `ViewDeclaration`. Coverage is asserted against the reflected `Declaration`
   * union, so a new grammar kind cannot silently lack a label. Two labels may
   * share one `$type` when the grammar accepts two spellings (`layout` and
   * `shellLayout`).
   */
  astType?: string;
}

/**
 * Written labels, one per grammar keyword that starts a declaration.
 *
 * `human` is derived from what the grammar rule actually contains, never from
 * what the word sounds like. Entries whose `human` equals `keyword` are the
 * deliberate refusals; each carries a comment saying what was rejected and why.
 */
const entries: readonly Label[] = [
  // ---------------------------------------------------------------- data ---
  {
    keyword: "type",
    human: "named type",
    gloss: "Gives a name to a type expression so other declarations can refer to it instead of repeating it.",
    aliases: ["type", "named type", "alias", "type alias", "shape", "definition", "typedef"],
    astType: "TypeDeclaration",
  },
  {
    keyword: "trait",
    human: "shared fields",
    gloss: "A set of fields that entities can include with `with`, so common fields are written once.",
    aliases: ["trait", "shared fields", "mixin", "common fields", "reusable fields", "interface", "base"],
    astType: "TraitDeclaration",
  },
  {
    keyword: "entity",
    human: "stored record",
    gloss: "A record type with fields, stored by whichever persistence declaration lists it.",
    aliases: ["entity", "stored record", "record", "table", "model", "object", "data", "thing", "row"],
    astType: "EntityDeclaration",
  },
  {
    keyword: "relation",
    human: "link between records",
    gloss: "A named link from one entity to another with a cardinality, and optionally a join entity.",
    aliases: ["relation", "link between records", "link", "association", "foreign key", "reference", "join", "connection"],
    astType: "RelationDeclaration",
  },
  {
    keyword: "invariant",
    human: "rule that must hold",
    gloss: "A condition on an entity or one of its fields that must always be true, with the message shown when it is not.",
    aliases: ["invariant", "rule that must hold", "constraint", "validation", "rule", "check", "must", "guarantee"],
    astType: "InvariantDeclaration",
  },
  {
    keyword: "persistence",
    human: "where records are stored",
    gloss: "Names a transactional store and lists the entities it holds.",
    aliases: ["persistence", "where records are stored", "database", "db", "store", "storage", "datastore", "sql"],
    astType: "PersistenceDeclaration",
  },
  {
    keyword: "searchIndex",
    human: "text search index",
    gloss: "Indexes fields of an entity for text search, refreshed when the listed events fire.",
    aliases: ["searchindex", "search index", "text search index", "search", "full text", "fulltext", "index", "lucene"],
    astType: "SearchIndexDeclaration",
  },
  {
    keyword: "vectorIndex",
    human: "similarity search index",
    gloss: "Embeds fields of an entity into vectors of a fixed size so records can be found by similarity.",
    aliases: ["vectorindex", "vector index", "similarity search index", "embeddings", "semantic search", "vector", "similarity", "knn", "rag"],
    astType: "VectorIndexDeclaration",
  },
  {
    keyword: "asset",
    human: "uploaded file kind",
    gloss: "Declares a class of uploaded file: its content kind, accepted media types, size cap, access and retention.",
    aliases: ["asset", "uploaded file kind", "upload", "file", "attachment", "media", "image", "document"],
    astType: "AssetDeclaration",
  },
  {
    keyword: "blobStore",
    human: "file storage",
    gloss: "Holds the declared assets, with its encryption, versioning and transfer mode.",
    aliases: ["blobstore", "blob store", "file storage", "bucket", "object storage", "files", "uploads", "s3"],
    astType: "BlobStoreDeclaration",
  },
  {
    // Refusal: the keyword already spells out the model exactly - keys mapped to
    // values. "settings" or "cache" would both be narrower than what it is.
    keyword: "keyValueStore",
    human: "keyValueStore",
    gloss: "A namespaced key-value store, either ephemeral or recoverable, used by rate limits, idempotency and webhook replay.",
    aliases: ["keyvaluestore", "key value store", "kv", "kv store", "key value", "redis", "cache", "scratch"],
    astType: "KeyValueStoreDeclaration",
  },

  // ------------------------------------------------------------ behavior ---
  {
    keyword: "query",
    human: "read",
    gloss: "Reads from an entity - traversing, filtering, ordering and selecting - and returns the result.",
    aliases: ["query", "read", "fetch", "get", "select", "list", "search", "lookup", "find", "load"],
    astType: "QueryDeclaration",
  },
  {
    keyword: "queryCache",
    human: "cached query result",
    gloss: "Keeps a query's result for a time-to-live under a key, and drops it when the listed events fire.",
    aliases: ["querycache", "query cache", "cached query result", "cache", "ttl", "memoize", "invalidation", "stale"],
    astType: "QueryCacheDeclaration",
  },
  {
    // Refusal: "what gets saved" is wrong. A mutation body may create, update,
    // delete, assert, invoke an integration, emit an event or just return - it
    // can save nothing at all and still be a mutation.
    keyword: "mutation",
    human: "mutation",
    gloss: "An operation that may change stored records, call an integration, emit events, or any combination, under the capabilities it requires.",
    aliases: ["mutation", "write", "change", "update", "save", "create", "delete", "command", "action", "edit", "modify"],
    astType: "MutationDeclaration",
  },
  {
    keyword: "transaction",
    human: "all-or-nothing group",
    gloss: "Groups mutations on one persistence store so they commit together or not at all.",
    aliases: ["transaction", "all or nothing group", "atomic", "commit", "rollback", "batch", "unit of work"],
    astType: "TransactionDeclaration",
  },
  {
    // Refusal: "when this happens" is wrong twice over. A subscription is a
    // standing interest in an event, not a handler that runs code (that is
    // `effect`), and "when/then" reads to most people as sequencing.
    keyword: "subscription",
    human: "subscription",
    gloss: "A standing interest in an event that server state can refresh on; it names the event but runs no code itself.",
    aliases: ["subscription", "subscribe", "listen", "watch", "on event", "feed", "live", "realtime", "push"],
    astType: "SubscriptionDeclaration",
  },
  {
    keyword: "action",
    human: "dispatchable mutation",
    gloss: "Names a mutation so buttons, forms and agent tools can dispatch it.",
    aliases: ["action", "dispatchable mutation", "dispatch", "button", "submit", "command", "trigger", "handler", "tool"],
    astType: "ActionDeclaration",
  },
  {
    keyword: "event",
    human: "something that happened",
    gloss: "A named record of something that happened, with the fields carried alongside it.",
    aliases: ["event", "something that happened", "message", "notification", "signal", "fact", "emit", "topic"],
    astType: "EventDeclaration",
  },
  {
    keyword: "effect",
    human: "event handler",
    gloss: "Runs a handler whenever the named event occurs.",
    aliases: ["effect", "event handler", "handler", "reaction", "listener", "side effect", "on event", "hook"],
    astType: "EffectDeclaration",
  },
  {
    keyword: "workflow",
    human: "ordered steps",
    gloss: "Runs jobs in order, optionally starting from an event, and halts or continues on failure.",
    aliases: ["workflow", "ordered steps", "pipeline", "steps", "orchestration", "sequence", "process", "flow"],
    astType: "WorkflowDeclaration",
  },
  {
    keyword: "schedule",
    human: "timed trigger",
    gloss: "Fires a workflow on a cron expression or interval, with timezone, overlap and missed-run handling.",
    aliases: ["schedule", "timed trigger", "cron", "timer", "recurring", "interval", "periodic", "every"],
    astType: "ScheduleDeclaration",
  },
  {
    keyword: "job",
    human: "retryable unit of work",
    gloss: "One piece of work run by a handler, with its retry count and backoff, used as a workflow step.",
    aliases: ["job", "retryable unit of work", "task", "step", "worker", "background", "queue", "retry"],
    astType: "JobDeclaration",
  },
  {
    keyword: "function",
    human: "pure calculation",
    gloss: "Takes parameters and returns the value of a single expression, with no access to storage.",
    aliases: ["function", "pure calculation", "calculation", "helper", "formula", "compute", "fn", "method"],
    astType: "FunctionDeclaration",
  },
  {
    keyword: "predicate",
    human: "true/false test",
    gloss: "Takes parameters and returns the true-or-false value of a single expression, for use in conditions.",
    aliases: ["predicate", "true false test", "boolean", "condition", "test", "check", "guard", "if", "matches"],
    astType: "PredicateDeclaration",
  },
  {
    // Refusal: every short phrase ("external calculation", "native function")
    // drops either the purity/determinism contract the declaration states or
    // the fact that the body lives outside the DSL. The gloss carries both.
    keyword: "extern function",
    human: "extern function",
    gloss: "A function implemented outside the DSL, declared with its signature plus whether it is pure or readonly and deterministic or not.",
    aliases: ["extern function", "externfunction", "external function", "native function", "foreign function", "host function", "extern", "ffi", "imported function"],
    astType: "ExternFunctionDeclaration",
  },
  {
    // Refusal: same as `extern function` - "external handler" says no more than
    // the keyword, and anything friendlier implies an event binding it lacks.
    keyword: "extern handler",
    human: "extern handler",
    gloss: "A handler implemented outside the DSL, declared with its signature, and referenced by jobs and effects.",
    aliases: ["extern handler", "externhandler", "handler", "external handler", "native handler", "host handler", "callback", "extern"],
    astType: "ExternHandlerDeclaration",
  },
  {
    keyword: "process",
    human: "state machine",
    gloss: "Declares states, a start state, and the transitions, timeouts and compensations that move between them.",
    aliases: ["process", "state machine", "states", "transitions", "statechart", "lifecycle", "flow", "saga"],
    astType: "ProcessDeclaration",
  },
  {
    // Refusal: "steps with undo" is wrong - a compensator is a forward
    // operation that offsets an earlier step, not a rollback of it.
    keyword: "saga",
    human: "saga",
    gloss: "A list of steps, each paired with the operation that compensates for it if a later step fails.",
    aliases: ["saga", "compensation", "compensating steps", "rollback", "distributed transaction", "steps", "undo", "recovery"],
    astType: "SagaDeclaration",
  },
  {
    keyword: "consistency",
    human: "concurrency rules",
    gloss: "Sets the concurrency mode, isolation level, retry count and partition key for work on one entity.",
    aliases: ["consistency", "concurrency rules", "concurrency", "isolation", "locking", "conflict", "optimistic", "partition"],
    astType: "ConsistencyDeclaration",
  },
  {
    keyword: "outbox",
    human: "reliable event sending",
    gloss: "Records outgoing events in a persistence store and retries delivery with the given backoff.",
    aliases: ["outbox", "reliable event sending", "delivery", "retry", "at least once", "queue", "publish", "dispatch"],
    astType: "OutboxDeclaration",
  },

  // ------------------------------------------------------------- runtime ---
  {
    keyword: "integration",
    human: "external service",
    gloss: "Names an outside service and the operations it offers, which mutations and jobs can invoke.",
    aliases: ["integration", "external service", "service", "api", "third party", "vendor", "connector", "client", "external"],
    astType: "IntegrationDeclaration",
  },
  {
    keyword: "localization",
    human: "languages",
    gloss: "The languages the app is offered in, and which one the screens are written in.",
    aliases: ["localization", "languages", "locales", "i18n", "internationalization", "language", "default language"],
    astType: "LocalizationDeclaration",
  },
  {
    keyword: "translation",
    human: "translation",
    gloss: "The text of the app in one more language, keyed by what the screens say in the default one.",
    aliases: ["translation", "translations", "translated text", "strings", "messages", "l10n", "wording"],
    astType: "TranslationDeclaration",
  },
  {
    keyword: "mcpServer",
    human: "AI tool server",
    gloss: "Tells AI clients what the app is for. The queries and actions they may call are the ones marked with mcp.",
    aliases: ["mcpserver", "mcp", "mcp server", "ai tools", "tool server", "model context protocol", "agent access", "assistant", "tools"],
    astType: "McpServerDeclaration",
  },
  {
    keyword: "webhook",
    human: "events over http",
    gloss: "Sends or receives events over signed HTTP, with secrets, retries or replay window.",
    aliases: ["webhook", "events over http", "callback", "http", "hook", "endpoint", "inbound", "outbound"],
    astType: "WebhookDeclaration",
  },
  {
    keyword: "audit",
    human: "record of who changed what",
    gloss: "Records the listed mutations with actor, subject, captured input or result, redactions and retention.",
    aliases: ["audit", "record of who changed what", "audit log", "history", "trail", "compliance", "log", "who did what"],
    astType: "AuditDeclaration",
  },
  {
    keyword: "searchAdapter",
    human: "search backend",
    gloss: "Connects a search index to a running search server, with its URL, index prefix and authentication.",
    aliases: ["searchadapter", "search adapter", "search backend", "opensearch", "elasticsearch", "search connection", "adapter", "backend"],
    astType: "SearchAdapterDeclaration",
  },
  {
    keyword: "embeddingProvider",
    human: "embedding model",
    gloss: "Names the model that turns a vector index's input fields into vectors, and how to reach it.",
    aliases: ["embeddingprovider", "embedding provider", "embedding model", "embeddings", "openai", "model", "vectorizer", "encoder"],
    astType: "EmbeddingProviderDeclaration",
  },
  {
    keyword: "vectorAdapter",
    human: "vector backend",
    gloss: "Connects a vector index to a running vector database, with its URL, namespace and authentication.",
    aliases: ["vectoradapter", "vector adapter", "vector backend", "qdrant", "pgvector", "vector database", "adapter", "backend"],
    astType: "VectorAdapterDeclaration",
  },
  {
    keyword: "blobAdapter",
    human: "file storage backend",
    gloss: "Connects a blob store to an S3-compatible bucket, with its region, credentials and path style.",
    aliases: ["blobadapter", "blob adapter", "file storage backend", "s3", "bucket", "object storage adapter", "adapter", "backend"],
    astType: "BlobAdapterDeclaration",
  },
  {
    keyword: "cacheAdapter",
    human: "cache backend",
    gloss: "Connects a query cache to a running Redis instance, with its URL and namespace.",
    aliases: ["cacheadapter", "cache adapter", "cache backend", "redis", "cache connection", "adapter", "backend"],
    astType: "CacheAdapterDeclaration",
  },
  {
    keyword: "keyValueAdapter",
    human: "key-value backend",
    gloss: "Connects a key-value store to a running Redis instance, with its URL and key prefix.",
    aliases: ["keyvalueadapter", "key value adapter", "key value backend", "kv adapter", "redis", "adapter", "backend"],
    astType: "KeyValueAdapterDeclaration",
  },
  {
    keyword: "schedulerAdapter",
    human: "scheduler backend",
    gloss: "Connects schedules to a Postgres or SQLite backing store, with its poll interval, lease and batch size.",
    aliases: ["scheduleradapter", "scheduler adapter", "scheduler backend", "cron backend", "queue backend", "adapter", "backend", "postgres"],
    astType: "SchedulerAdapterDeclaration",
  },
  {
    keyword: "rateLimit",
    human: "call limit",
    gloss: "Caps how many calls a target accepts per window, per principal or globally, and what happens when the store is unavailable.",
    aliases: ["ratelimit", "rate limit", "call limit", "throttle", "quota", "limit", "permits", "burst", "backpressure"],
    astType: "RateLimitDeclaration",
  },
  {
    // Refusal: "safe to repeat" and "retry rule" both drop the key fact that
    // callers must supply an idempotency key that is stored and retained.
    keyword: "idempotencyPolicy",
    human: "idempotencyPolicy",
    gloss: "Says whether calls to a target must carry an idempotency key, where keys are stored, and how long they are kept so repeats return the first result.",
    aliases: ["idempotencypolicy", "idempotency policy", "idempotency", "deduplication", "dedupe", "retry safety", "exactly once", "repeat", "duplicate"],
    astType: "IdempotencyPolicyDeclaration",
  },
  {
    keyword: "deployment",
    human: "per-environment wiring",
    gloss: "Binds adapters and integrations to configuration keys for one named environment.",
    aliases: ["deployment", "per environment wiring", "environment", "env", "wiring", "bindings", "release", "staging", "production"],
    astType: "DeploymentDeclaration",
  },
  {
    keyword: "configuration",
    human: "setting",
    gloss: "A typed setting read from the environment, optionally secret and scoped, with an optional default.",
    aliases: ["configuration", "setting", "config", "env var", "environment variable", "secret", "parameter", "option", "key"],
    astType: "ConfigurationDeclaration",
  },
  {
    keyword: "feature",
    human: "feature flag",
    gloss: "A typed flag with a default, per-environment overrides, rollout percentage, targeting key and fallback behaviour.",
    aliases: ["feature", "feature flag", "flag", "toggle", "rollout", "experiment", "switch", "gate", "ab test"],
    astType: "FeatureFlagDeclaration",
  },
  {
    keyword: "agent",
    // Refusal: "model with tools" drops the memory, budget, capability and
    // emitted events the declaration also fixes; "assistant" and "bot" are
    // products, not this declaration.
    human: "agent",
    gloss: "An LLM given a model, instructions, readable entities, tools, memory scope, spend budget, a required capability and the events it emits.",
    aliases: ["agent", "llm", "ai", "assistant", "bot", "model", "copilot", "autonomous", "tools"],
    astType: "AgentDeclaration",
  },
  {
    keyword: "handoff",
    human: "agent to agent transfer",
    gloss: "Passes work from one agent to another when a condition holds, carrying the listed fields.",
    aliases: ["handoff", "agent to agent transfer", "transfer", "escalation", "delegate", "pass", "switch agent", "reassign"],
    astType: "HandoffDeclaration",
  },

  // ----------------------------------------------------------- interface ---
  {
    keyword: "component",
    human: "reusable piece of ui",
    gloss: "A named piece of interface with props, slots, variants and a render tree, used inside views and other components.",
    aliases: ["component", "reusable piece of ui", "widget", "element", "ui", "control", "partial", "block", "card"],
    astType: "ComponentDeclaration",
  },
  {
    keyword: "view",
    human: "screen",
    gloss: "One screen: a title, the data it reads, and the components or render tree it shows.",
    aliases: ["view", "screen", "page", "route", "ui", "display", "panel", "scene"],
    astType: "ViewDeclaration",
  },
  {
    keyword: "layout",
    human: "where screens are placed",
    gloss: "Declares named regions and places views into them.",
    aliases: ["layout", "where screens are placed", "regions", "template", "frame", "arrangement", "grid", "slots"],
    astType: "LayoutDeclaration",
  },
  {
    // Same rule as `layout`; the grammar accepts either spelling, and the shell
    // spelling is the one used for the frame that wraps the whole app.
    // Refusal: "app frame" reads as a fixed chrome, but the rule is identical
    // to `layout` - regions plus placements - so the keyword stands.
    keyword: "shellLayout",
    human: "shellLayout",
    gloss: "The same regions-and-placements rule as `layout`, written with the spelling used for the frame around the whole app.",
    aliases: ["shelllayout", "shell layout", "shell", "app frame", "chrome", "app layout", "layout", "regions", "wrapper"],
    astType: "LayoutDeclaration",
  },
  {
    keyword: "navigation",
    human: "route table",
    gloss: "Names the layout, the start route, and every route with its path, view, label, required capability and tab placement.",
    aliases: ["navigation", "route table", "routes", "routing", "menu", "nav", "sitemap", "urls", "tabs"],
    astType: "NavigationDeclaration",
  },
  {
    keyword: "designToken",
    human: "named design value",
    gloss: "A named colour, spacing, radius, typography, duration or number value, given once per mode.",
    aliases: ["designtoken", "design token", "named design value", "token", "variable", "theme", "color", "spacing", "style"],
    astType: "DesignTokenDeclaration",
  },
  {
    keyword: "designAsset",
    human: "brand image or font",
    gloss: "A logo, icon, illustration, font or texture, with its source and alt text.",
    aliases: ["designasset", "design asset", "brand image or font", "logo", "icon", "illustration", "font", "brand", "artwork"],
    astType: "DesignAssetDeclaration",
  },
  {
    // Refusal: "the app's look" is lossy - the declaration is a specific bundle
    // of template, assets, tokens and modes, not an appearance.
    keyword: "designSystem",
    human: "designSystem",
    gloss: "Binds a template to the design assets, design tokens and modes the app renders with, and names the default mode.",
    aliases: ["designsystem", "design system", "theme", "branding", "look and feel", "style guide", "tokens", "template", "skin"],
    astType: "DesignSystemDeclaration",
  },
  {
    keyword: "designStyle",
    human: "named look",
    gloss: "The look of one authored style name: colours, spacing, type and shape drawn from design tokens, with pressed, hover, focused, disabled and breakpoint variations.",
    aliases: ["designstyle", "design style", "named look", "look", "appearance", "css", "class", "styling", "variant style"],
    astType: "DesignStyleDeclaration",
  },
  {
    keyword: "localState",
    human: "component state",
    gloss: "Fields owned by one component and held only while it is on screen.",
    aliases: ["localstate", "local state", "component state", "state", "ui state", "form state", "scratch", "temporary"],
    astType: "LocalStateDeclaration",
  },
  {
    keyword: "derivedState",
    human: "computed state",
    gloss: "A value computed from local state and exposed to the listed components.",
    aliases: ["derivedstate", "derived state", "computed state", "computed", "calculated", "memo", "selector", "formula"],
    astType: "DerivedStateDeclaration",
  },
  {
    keyword: "sessionState",
    human: "who is signed in",
    gloss: "The signed-in principal and the roles held for this session.",
    aliases: ["sessionstate", "session state", "who is signed in", "session", "current user", "logged in", "principal", "roles", "me"],
    astType: "SessionStateDeclaration",
  },
  {
    keyword: "serverState",
    human: "query result kept fresh",
    gloss: "Holds a query's result on the client and refreshes it when the listed subscriptions fire.",
    aliases: ["serverstate", "server state", "query result kept fresh", "remote data", "fetched data", "cache", "refresh", "live data", "store"],
    astType: "ServerStateDeclaration",
  },

  // ------------------------------------------------------------ security ---
  {
    // Refusal: "who a user is" is wrong - an identity declares the claims a
    // principal carries, and a principal need not be a person.
    keyword: "identity",
    human: "identity",
    gloss: "The claims a principal carries, each with a type and whether it may repeat.",
    aliases: ["identity", "principal", "user", "account", "subject", "claims", "profile", "actor", "who"],
    astType: "IdentityDeclaration",
  },
  {
    keyword: "role",
    human: "bundle of capabilities",
    gloss: "A named role and the capabilities it grants.",
    aliases: ["role", "bundle of capabilities", "group", "job title", "membership", "admin", "permissions", "access level"],
    astType: "RoleDeclaration",
  },
  {
    // Note on the contract's own example, "who can": a capability names a right
    // and nothing else. Who holds it is decided by `role` and `policy`, so
    // "who can" would have to be unlearned the first time a reader looks for a
    // person inside one. "named right" is what the declaration is.
    keyword: "capability",
    human: "named right",
    gloss: "A named right that queries, mutations, agents and routes can require, and that roles grant.",
    aliases: ["capability", "named right", "permission", "can", "allowed", "access", "right", "scope", "grant", "privilege"],
    astType: "CapabilityDeclaration",
  },
  {
    keyword: "policy",
    human: "role assignment",
    gloss: "Gives a principal a role over the listed operations and resources.",
    aliases: ["policy", "role assignment", "assignment", "grant", "who gets what", "access policy", "rule", "binding"],
    astType: "PolicyDeclaration",
  },
  {
    keyword: "authentication",
    human: "how people sign in",
    gloss: "The principal being authenticated, the sign-in providers, the sign-in screen copy and the session settings.",
    aliases: ["authentication", "how people sign in", "auth", "login", "sign in", "signin", "password", "oidc", "sso", "session"],
    astType: "AuthenticationDeclaration",
  },
  {
    // Refusal: "ownership link" fits the common case only; the declaration also
    // covers resource-to-resource parents and transferable links. Keeping the
    // keyword also avoids colliding with `relation`, which is a different thing.
    keyword: "relationship",
    human: "relationship",
    gloss: "A field linking a resource to a principal or another resource, used by permission rules to decide access.",
    aliases: ["relationship", "ownership", "owner", "membership", "rebac", "authorization link", "parent", "tuple", "belongs to"],
    astType: "AuthorizationRelationshipDeclaration",
  },
  {
    keyword: "permission",
    human: "access rules for a record type",
    gloss: "Allow and deny rules on one entity, plus the fields those rules may read and write.",
    aliases: ["permission", "access rules for a record type", "access", "acl", "allow", "deny", "rules", "who can", "authorization"],
    astType: "PermissionDeclaration",
  },
  {
    keyword: "authorization",
    human: "permission check for an operation",
    gloss: "Attaches a permission to one operation, says which resource or collection is being checked, and assigns or transfers relationships.",
    aliases: ["authorization", "permission check for an operation", "authorize", "enforcement", "guard", "access check", "authz", "gate"],
    astType: "AuthorizationOperationDeclaration",
  },
  {
    keyword: "classification",
    human: "field sensitivity rules",
    gloss: "Marks one entity field with its category, residency, retention, encryption requirement and whether it may be exported or erased.",
    aliases: ["classification", "field sensitivity rules", "sensitivity", "pii", "gdpr", "retention", "privacy", "residency", "data category"],
    astType: "ClassificationDeclaration",
  },
  {
    keyword: "consent",
    human: "what a user agreed to",
    gloss: "Records that a principal agreed to a purpose covering the listed fields, and whether that agreement is revocable.",
    aliases: ["consent", "what a user agreed to", "opt in", "agreement", "permission granted", "gdpr", "privacy", "purpose", "revoke"],
    astType: "ConsentDeclaration",
  },

  // ------------------------------------------------- change and evidence ---
  {
    keyword: "migration",
    human: "schema change",
    gloss: "Moves stored data from one version to the next by adding fields, backfilling values and validating, under a deploy strategy.",
    aliases: ["migration", "schema change", "upgrade", "schema", "alter", "evolve", "version", "backfill"],
    astType: "MigrationDeclaration",
  },
  {
    keyword: "deprecation",
    human: "field being retired",
    gloss: "Points a field at its replacement and records the date after which it is removed.",
    aliases: ["deprecation", "field being retired", "deprecated", "obsolete", "sunset", "retire", "replacement", "removal"],
    astType: "DeprecationDeclaration",
  },
  {
    // Refusal: "offline copies" fits one direction only - the same declaration
    // covers push, pull and bidirectional replication with conflict handling.
    keyword: "sync",
    human: "sync",
    gloss: "Replicates an entity between a local and a remote store in one or both directions, with conflict handling, tombstone retention and a scope.",
    aliases: ["sync", "replication", "offline", "mirror", "copy", "two way", "conflict", "tombstone", "local first"],
    astType: "SyncDeclaration",
  },
  {
    keyword: "collaboration",
    human: "live shared editing",
    gloss: "Turns presence, cursors and history on for one resource, with a merge strategy and the permission that guards it.",
    aliases: ["collaboration", "live shared editing", "multiplayer", "presence", "cursors", "realtime", "co-editing", "shared", "crdt"],
    astType: "CollaborationDeclaration",
  },
  {
    keyword: "spec",
    human: "rule checked over every record",
    gloss: "Asserts that a condition holds for every record of an entity.",
    aliases: ["spec", "rule checked over every record", "forall", "assertion", "formal", "proof", "specification", "always", "model check"],
    astType: "SpecDeclaration",
  },
  {
    // Refusal: "example test" and "scenario" both read as documentation; the
    // keyword is already the plain word and the gloss carries the shape.
    keyword: "test",
    human: "test",
    gloss: "A given-when-expect scenario over fixtures, asserting conditions and which events were emitted.",
    aliases: ["test", "scenario", "example", "case", "given when then", "assertion", "check", "spec", "unit test"],
    astType: "SemanticTestDeclaration",
  },
  {
    keyword: "property",
    human: "randomized test",
    gloss: "Generates a number of inputs, runs them with the given concurrency, and asserts a condition over each.",
    aliases: ["property", "randomized test", "property test", "fuzz", "generated", "quickcheck", "random", "stress", "invariant test"],
    astType: "PropertyDeclaration",
  },
  {
    keyword: "observe",
    human: "tracing, metrics and alerts",
    gloss: "Names the trace, the metrics and their dimensions, which logged inputs are redacted, and the alert condition.",
    aliases: ["observe", "tracing metrics and alerts", "observability", "telemetry", "metrics", "tracing", "logging", "monitoring", "alerts"],
    astType: "ObserveDeclaration",
  },
  {
    keyword: "budget",
    human: "performance or cost limit",
    gloss: "Constrains metrics such as latency, payload size or spend, optionally at a percentile and per invocation or conversation.",
    aliases: ["budget", "performance or cost limit", "performance budget", "latency", "slo", "threshold", "limit", "cost", "spend"],
    astType: "PerformanceBudgetDeclaration",
  },
];

function normalize(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, "");
}

/** Score bands. Exact keyword beats exact alias beats prefix beats substring beats fuzzy. */
const EXACT_KEYWORD = 100;
const EXACT_ALIAS = 75;
const PREFIX = 50;
const SUBSTRING = 25;
const FUZZY = 10;

/** Shortest term that may match by subsequence; below this, fuzzy is all noise. */
const MINIMUM_FUZZY_TERM = 3;

function copy(label: Label): Label {
  return { ...label, aliases: [...label.aliases] };
}

/**
 * Kind strings the studio may carry that are not the keyword itself. The
 * workspace model takes a declaration's kind from its first keyword leaf and
 * flags `extern` separately, so an extern handler arrives as `handler`.
 */
const secondaryKinds: ReadonlyArray<readonly [string, string]> = [["handler", "extern handler"]];

/** Lookup by kind string. Keys are normalized, so "shellLayout" and "shell layout" both land. */
const byKind = new Map<string, Label>();
for (const label of entries) byKind.set(normalize(label.keyword), label);
for (const [key, keyword] of secondaryKinds) {
  const target = byKind.get(normalize(keyword));
  if (target && !byKind.has(normalize(key))) byKind.set(normalize(key), target);
}

/** Label for a declaration kind. Total over all kinds; unknown kinds echo themselves. */
export function labelFor(kind: string): Label {
  const found = byKind.get(normalize(kind));
  if (found) return copy(found);
  return {
    keyword: kind,
    human: kind,
    gloss: `No label is written for "${kind}" yet; the keyword is shown as-is.`,
    aliases: [kind.toLowerCase()],
  };
}

/** Every label, for building the search index and the app-tier surface. */
export function allLabels(): Label[] {
  return entries.map(copy);
}

export interface SearchHit {
  kind: string;
  label: Label;
  /** Which alias matched, so the UI can show why this hit appeared. */
  matched: string;
  /** Higher is better. Exact keyword beats exact alias beats prefix beats fuzzy. */
  score: number;
}

function isSubsequence(term: string, candidate: string): boolean {
  let index = 0;
  for (const character of candidate) {
    if (character === term[index]) index += 1;
    if (index === term.length) return true;
  }
  return index === term.length;
}

function scoreAlias(term: string, alias: string, isKeyword: boolean): number {
  const candidate = normalize(alias);
  if (candidate === term) return isKeyword ? EXACT_KEYWORD : EXACT_ALIAS;
  if (candidate.startsWith(term)) return PREFIX;
  if (candidate.includes(term)) return SUBSTRING;
  if (term.length >= MINIMUM_FUZZY_TERM && isSubsequence(term, candidate)) return FUZZY;
  return 0;
}

/**
 * Resolve a user's term to declaration kinds. Case- and space-insensitive.
 *
 * Aliases are deliberately generous, so the same word reaches several kinds -
 * "permission" is the keyword of one kind and an alias of two others. Ties are
 * broken by keyword, ascending, so the order is stable for a given term.
 */
export function searchKinds(term: string): SearchHit[] {
  const needle = normalize(term);
  if (needle.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const label of entries) {
    let best = 0;
    let matched = "";
    const keyword = normalize(label.keyword);
    for (const alias of label.aliases) {
      const score = scoreAlias(needle, alias, normalize(alias) === keyword);
      if (score > best) {
        best = score;
        matched = alias;
      }
    }
    if (best > 0) hits.push({ kind: label.keyword, label: copy(label), matched, score: best });
  }
  return hits.sort((left, right) => (right.score - left.score) || (left.kind < right.kind ? -1 : left.kind > right.kind ? 1 : 0));
}
