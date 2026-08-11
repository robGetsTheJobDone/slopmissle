import { describe, expect, it } from "vitest";
import { compile, CompileError } from "../src/index.js";

const errorCodes = (source: string): string[] => {
  try { compile(source); } catch (error) {
    if (error instanceof CompileError) return error.diagnostics.map(({ code }) => code);
    throw error;
  }
  return [];
};

const domain = "\nentity Record {\n name: string required\n capacity: integer required\n verified: boolean required\n createdAt: date required\n}\nevent Changed { id: string required }\nmutation Change(id: string) {\n transaction { emit Changed { id: id } }\n}\n";

describe("DSL lowering validation branch closure", () => {
  it.each([
    [`app X${domain}webhook Out {\n sends Changed\n signing hmacSha256\n secrets "SECRET"\n endpoint "ENDPOINT"\n retries -1\n backoff fixed\n timeout 1 seconds\n deadLetter disabled\n}`, "INVALID_OUTBOUND_WEBHOOK"],
    [`app X${domain}keyValueStore State {\n namespace replay\n durability recoverable\n}\nwebhook In {\n receives Changed\n signing hmacSha256\n secrets "SECRET"\n replayWindow 0 seconds\n replayStore State.replay\n}`, "INVALID_INBOUND_WEBHOOK"],
    [`app X${domain}keyValueStore State {\n namespace replay\n durability recoverable\n}\nwebhook In {\n receives Changed\n signing hmacSha256\n secrets "SECRET"\n replayWindow 1 seconds\n replayStore State.missing\n}`, "UNKNOWN_WEBHOOK_REPLAY_NAMESPACE"],
    [`app X${domain}audit Log {\n records Change\n actor principal\n subject input.id\n retain 0 days\n capture input\n whenUnavailable deny\n}`, "INVALID_AUDIT_RETENTION"],
    [`app X${domain}audit Log {\n records Change\n actor principal\n subject input.id\n retain 1 days\n capture input, input\n whenUnavailable deny\n}`, "DUPLICATE_AUDIT_CAPTURE"],
    [`app X${domain}searchIndex Search {\n source Record\n documentId missing\n field name stored\n refreshOn Changed\n consistency eventual\n}`, "UNKNOWN_SEARCH_DOCUMENT_ID"],
    [`app X${domain}searchIndex Search {\n source Record\n documentId id\n field name stored\n field name stored\n refreshOn Changed\n consistency eventual\n}`, "INVALID_SEARCH_INDEX_FIELDS"],
    [`app X${domain}searchIndex Search {\n source Record\n documentId id\n field name stored, stored\n refreshOn Changed\n consistency eventual\n}`, "DUPLICATE_SEARCH_FIELD_CAPABILITY"],
    [`app X${domain}query Find(term: string) { from Record where name contains term select name }\nqueryCache Cache {\n query Find\n key term\n ttl 0 seconds\n stampede none\n}`, "INVALID_QUERY_CACHE_TTL"],
    [`app X${domain}query Find(term: string) { from Record where name contains term select name }\nqueryCache Cache {\n query Find\n key term\n ttl 1 seconds\n staleWhileRevalidate -1 seconds\n stampede none\n}`, "INVALID_QUERY_CACHE_STALE_WINDOW"],
    ["app X\nkeyValueStore State {\n namespace values\n namespace values\n durability recoverable\n}", "DUPLICATE_KEY_VALUE_NAMESPACE"],
    [`app X${domain}query Find { from Record select name }\nkeyValueStore State {\n namespace limits\n durability recoverable\n}\nrateLimit Limit {\n on Find\n store State.missing\n key global\n permits 1 per 1 seconds\n whenUnavailable deny\n}`, "UNKNOWN_RATE_LIMIT_NAMESPACE"],
    [`app X${domain}query Find { from Record select name }\nkeyValueStore State {\n namespace limits\n durability recoverable\n}\nrateLimit Limit {\n on Find\n store State.limits\n key global\n permits 0 per 1 seconds\n burst -1\n whenUnavailable deny\n}`, "INVALID_RATE_LIMIT"],
    [`app X${domain}query Find { from Record select name }\nkeyValueStore State {\n namespace idem\n durability recoverable\n}\nidempotencyPolicy Idem {\n on Find\n store State.missing\n requirement optional\n retention 1 hours\n}`, "UNKNOWN_IDEMPOTENCY_NAMESPACE"],
    [`app X${domain}query Find { from Record select name }\nkeyValueStore State {\n namespace idem\n durability recoverable\n}\nidempotencyPolicy Idem {\n on Find\n store State.idem\n requirement optional\n retention 0 hours\n}`, "INVALID_IDEMPOTENCY_RETENTION"],
  ])("emits the intended lowering diagnostic %#", (source, code) => {
    expect(errorCodes(source)).toContain(code);
  });

  it("requires OIDC client secrets to reference secret string configuration", () => {
    const source = "app Auth\nidentity User { claim email: string }\nconfiguration ClientId: string key \"CLIENT_ID\"\nconfiguration ClientSecret: string key \"CLIENT_SECRET\"\nauthentication Login {\n principal User\n provider oidc Provider {\n  issuer \"https://issuer.test\"\n  clientId ClientId\n  clientSecret ClientSecret\n  scopes \"openid\"\n  accountLinking explicit\n }\n session Browser {\n  transport bearer\n  sameSite lax\n  idleTimeoutSeconds 60\n  absoluteTimeoutSeconds 120\n  rotateOn login\n }\n}";
    expect(errorCodes(source)).toContain("CONFIGURATION_SECRET_REQUIRED");
  });

  const vectorDomain = `app VectorValidation
type Headline = string
entity Article {
 headline: string required
 optionalHeadline: optional<string>
 namedHeadline: Headline required
 details: string
 rank: integer required
}
event Changed { id: string required }
vectorIndex Meaning {
 source Article
 documentId id
 embed headline, optionalHeadline, namedHeadline
 dimensions 3
 metric cosine
 metadata rank
 refreshOn Changed
 consistency eventual
}`;

  it.each([
    [vectorDomain.replace("dimensions 3", "dimensions 0"), "INVALID_VECTOR_DIMENSIONS"],
    [vectorDomain.replace("documentId id", "documentId missing"), "UNKNOWN_VECTOR_DOCUMENT_ID"],
    [vectorDomain.replace("embed headline", "embed headline, headline"), "INVALID_VECTOR_INDEX_FIELDS"],
    [vectorDomain.replace("embed headline", "embed rank"), "NON_STRING_VECTOR_INPUT"],
    [`${vectorDomain}\nembeddingProvider Remote { for Meaning protocol http model "m" dimensions 2 authentication none }`, "EMBEDDING_DIMENSION_MISMATCH"],
    [`${vectorDomain}\nembeddingProvider Remote { for Meaning protocol http model "m" dimensions 3 authentication none }`, "MISSING_EMBEDDING_PROVIDER_URL"],
  ])("validates vector lowering branch %#", (source, code) => {
    expect(errorCodes(source)).toContain(code);
  });

  it("terminates cyclic named vector input unwrapping before reporting a non-string input", () => {
    const source = `app CyclicVector
type A = B
type B = A
entity Article { value: A required }
vectorIndex Meaning { source Article documentId id embed value dimensions 3 metric cosine consistency eventual }
`;
    expect(errorCodes(source)).toEqual(expect.arrayContaining(["NON_STRING_VECTOR_INPUT"]));
  });

  it.each([
    ["asset File { content binary types \"application/octet-stream\" maximumSize 0 kb access public ownership none scan disabled retention permanent }", "INVALID_ASSET_MAXIMUM_SIZE"],
    ["asset File { content binary types \"application/octet-stream\" maximumSize 1 kb access public ownership none scan disabled retention temporary 0 days }", "INVALID_ASSET_RETENTION"],
  ])("validates asset lowering branch %#", (declaration, code) => {
    expect(errorCodes(`app Assets\n${declaration}`)).toContain(code);
  });

  it("lowers projection scalar alternatives, temporary assets, and rate-limit targets", () => {
    const application = compile(`app Branches
entity Record {
 name: string required
 code: string required
 count: integer required
 price: decimal required
 active: boolean required
 opened: date required
 literalInteger: 1 required
 literalDecimal: 1.5 required
 literalBoolean: true required
 literalString: "fixed" required
}
event Changed { id: string required }
mutation Change(id: string) { transaction { emit Changed { id: id } } }
query Find { from Record select name }
job Refresh { handler "refresh" retries 0 backoff fixed }
workflow RefreshFlow { steps Refresh failure halt }
schedule RefreshSchedule { interval 1 hours timezone "UTC" missedRuns latest overlap skip fires RefreshFlow }
action Run { invokes Change }
searchIndex Search {
 source Record
 documentId id
 field id stored
 field name searchable, stored
 field code stored
 field count sortable
 field price sortable
 field active filterable
 field opened filterable
 field literalInteger stored
 field literalDecimal stored
 field literalBoolean stored
 field literalString stored
 refreshOn Changed
 consistency eventual
}
asset Temp { content image types "image/png" maximumSize 1 mb access public ownership none scan disabled retention temporary 2 hours }
blobStore Blobs { stores Temp encryption none versioning disabled transfer direct }
keyValueStore State { namespace limits durability ephemeral }
rateLimit QueryLimit { on Find store State.limits key global permits 1 per 1 hours whenUnavailable allow }
rateLimit ActionLimit { on Run store State.limits key global permits 1 per 1 minutes whenUnavailable deny }
rateLimit JobLimit { on Refresh store State.limits key global permits 1 per 1 seconds whenUnavailable deny }
`);
    const search = application.nodes.find((node) => node.kind === "searchIndex");
    expect(search).toMatchObject({ fields: [
      { name: "id", type: "keyword" }, { name: "name", type: "text" }, { name: "code", type: "keyword" },
      { name: "count", type: "integer" }, { name: "price", type: "decimal" },
      { name: "active", type: "boolean" }, { name: "opened", type: "date" },
      { name: "literalInteger", type: "integer" }, { name: "literalDecimal", type: "decimal" },
      { name: "literalBoolean", type: "boolean" }, { name: "literalString", type: "keyword" },
    ] });
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "asset", retention: { kind: "temporary", seconds: 7_200 } }),
      expect.objectContaining({ kind: "blobStore", capabilities: expect.arrayContaining(["directUpload", "directDownload", "lifecycleExpiration"]) }),
      expect.objectContaining({ kind: "rateLimit", name: "QueryLimit", windowSeconds: 3_600 }),
      expect.objectContaining({ kind: "rateLimit", name: "ActionLimit", windowSeconds: 60 }),
      expect.objectContaining({ kind: "rateLimit", name: "JobLimit", windowSeconds: 1 }),
    ]));
  });

  it("rejects invalid scheduler option values after parsing", () => {
    const source = "app Scheduled\nschedulerAdapter Worker { protocol sqlite path \"DB_PATH\" pollInterval 1 seconds lease 3 seconds batchSize 0 }";
    expect(errorCodes(source)).toContain("INVALID_SCHEDULER_ADAPTER");
  });

  it("lowers standalone query/invoke mutations and complete image/form presentation metadata", () => {
    const application = compile(`app StatementBranches
entity Record { id: string required count: integer required enabled: boolean required day: date required moment: timestamp required }
query Find(id: string): optionalOne<object { id: string }> { from Record as record where record.id == id select { id: record.id } }
integration Remote { operation send(id: string): boolean }
deployment Production { environment production bind Remote using "REMOTE_URL" }
mutation Exercise(id: string, count: integer, enabled: boolean, day: date, moment: timestamp, explicitMoment: timestamp) {
 transaction {
  query Find(id)
  invoke Remote.send { id: id }
 }
}
action Submit { invokes Exercise }
component Card(day: date) {
 image "first.png" alt "first" width 100 height 50 aspect 2:1 fit contain
 image "second.png" alt "second" aspect 1:1
 image "third.png" alt "third" width 1
 grid columns 1 { text day format date }
 split { text "split-left" text "split-right" }
 form Details dispatch Submit {
  field id required label "ID"
  field count required label "Count"
  field enabled required label "Enabled"
  field day required label "Day"
  field moment required label "Moment"
  field explicitMoment: timestamp required label "Explicit moment"
  submit "Save"
 }
}
`);
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "mutation", statements: expect.arrayContaining([
        expect.objectContaining({ kind: "query" }), expect.objectContaining({ kind: "invoke" }),
      ]) }),
      expect.objectContaining({ kind: "component", renderTree: expect.arrayContaining([
        expect.objectContaining({ kind: "image", width: 100, height: 50, aspectRatio: 2, fit: "contain" }),
        expect.objectContaining({ kind: "image", fit: "cover" }),
        expect.objectContaining({ kind: "form", fields: expect.arrayContaining([
          expect.objectContaining({ name: "id", input: "text" }),
          expect.objectContaining({ name: "count", input: "integer" }),
          expect.objectContaining({ name: "enabled", input: "boolean" }),
          expect.objectContaining({ name: "day", input: "date" }),
          expect.objectContaining({ name: "moment", input: "datetime" }),
          expect.objectContaining({ name: "explicitMoment", input: "datetime" }),
        ]) }),
      ]) }),
    ]));
  });

  it("lowers default sync conflicts and rejects resource-subject direct relationship permissions", () => {
    const source = `app DistributedAuthorization
entity Parent { id: string required }
entity Record { id: string required parentId: string required }
identity User { claim roles: string many }
relationship ParentLink { resource Record subject resource Parent field parentId cardinality one mutability immutable }
permission ReadRecord on Record { allow relationship ParentLink }
query Records { from Record select id, parentId }
authorization Visible { operation Records permission ReadRecord collection Record }
persistence Main { stores Parent, Record consistency transactional }
sync RecordsSync {
 entity Record
 direction push
 local sqlite
 remote Main
 conflict serverWins
 tombstones retain 7 days
 scope record.id != ""
}
`;
    expect(errorCodes(source)).toContain("INVALID_PERMISSION_RELATIONSHIP");
    const syncOnly = compile(source.replace("permission ReadRecord on Record { allow relationship ParentLink }", "permission ReadRecord on Record { allow everyone }"));
    expect(syncOnly.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "sync", conflict: { kind: "serverWins" } }),
    ]));
  });

  it("reports ambiguous imported callable references at the module boundary", () => {
    const source = `app CallableBoundary
import A
import B
module A { function Normalize(value: string): string { return value } }
module B { function Normalize(value: string): string { return value } }
entity Record { value: string required }
query Records { from Record as record select { value: Normalize(record.value) } }
`;
    expect(errorCodes(source)).toContain("AMBIGUOUS_MODULE_REFERENCE");
  });

  it("lowers authenticated retrieval adapters and optional operational defaults", () => {
    const application = compile(`${vectorDomain}
configuration EmbeddingUrl: url key "EMBEDDING_URL"
configuration EmbeddingKey: string secret key "EMBEDDING_KEY"
configuration VectorUrl: url key "VECTOR_URL"
configuration VectorKey: string secret key "VECTOR_KEY"
embeddingProvider Remote {
 for Meaning protocol http model "model" dimensions 3 url EmbeddingUrl authentication apiKey key EmbeddingKey
}
vectorAdapter Store {
 for Meaning protocol qdrant url VectorUrl namespace "meaning" authentication apiKey key VectorKey
}
schedulerAdapter Scheduler { protocol sqlite path "DATABASE_PATH" }
mutation Refresh(id: string) { transaction { emit Changed { id: id } } }
query Find(term: string) { from Article as article where article.headline contains term select headline }
queryCache Cached { query Find key term ttl 2 minutes stampede none }
deployment Local {
 environment local
 bindEmbedding Remote
 bindVector Store
 bindScheduler Scheduler
}
`);
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "embeddingProvider", apiKeyConfigurationKey: "EMBEDDING_KEY" }),
      expect.objectContaining({ kind: "vectorAdapter", apiKeyConfigurationKey: "VECTOR_KEY" }),
      expect.objectContaining({ kind: "schedulerAdapter", batchSize: 32 }),
      expect.objectContaining({ kind: "queryCache", ttlSeconds: 120 }),
    ]));
  });

  it("lowers handler-reference and legacy effects, empty and populated job calls, and yearly audit retention", () => {
    const application = compile(`app OperationalAlternatives
entity Record { id: string required }
event Changed { id: string required }
extern handler Typed(): boolean
effect TypedEffect { on Changed handler Typed }
effect LegacyEffect { on Changed handler "legacy" }
integration Remote { operation ping operation send(id: string): boolean }
job Worker {
 handler Typed
 call Remote.ping
 call Remote.send { id: "record" }
 retries 0
 backoff fixed
}
workflow WorkerFlow { steps Worker failure halt }
schedule WorkerSchedule { interval 1 hours timezone "UTC" missedRuns latest overlap skip fires WorkerFlow }
deployment Production { environment production bind Remote using "REMOTE_URL" }
mutation Change(id: string) { requires ChangeRecords transaction { emit Changed { id: id } } }
identity User { claim roles: string many }
capability ChangeRecords
role Admin { grants ChangeRecords }
policy AdminPolicy { principal User role Admin authorizes Change }
audit History { records Change actor principal subject input.id retain 1 years capture result whenUnavailable deny }
`);
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "effect", name: "TypedEffect" }),
      expect.objectContaining({ kind: "effect", name: "LegacyEffect" }),
      expect.objectContaining({ kind: "audit", retentionSeconds: 365 * 86_400 }),
    ]));
    expect(application.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "calls", operation: "ping" }),
      expect.objectContaining({ kind: "calls", operation: "send", arguments: expect.any(Array) }),
    ]));
  });

  it("emits compile-error locations with the default diagnostic column", () => {
    const error = new CompileError([{ code: "TEST", message: "failure", line: 2 }]);
    expect(error.message).toContain("TEST:2:1: failure");
  });

  it("omits password verification and reset operations when both features are disabled", () => {
    const application = compile(`app PasswordAlternatives
identity User { claim email: string }
authentication Login {
 principal User
 provider password Local { identifier email input email minimumLength 8 maximumLength 64 }
 session Browser { transport bearer sameSite lax idleTimeoutSeconds 60 absoluteTimeoutSeconds 120 rotateOn login }
}
`);
    expect(application.authentication?.operations.map(({ kind }) => kind)).not.toEqual(expect.arrayContaining([
      "password-verify-email", "password-request-reset", "password-reset",
    ]));
  });

  it("compiles every authorization predicate form for collection visibility", () => {
    const application = compile(`app AuthorizationBranches
entity Parent { ownerId: string required }
entity Record { ownerId: string required parentId: string required published: boolean required }
identity User { claim roles: string many }
capability Administer
role Admin { grants Administer }
relationship RecordOwner {
 resource Record
 subject principal User
 field ownerId
 cardinality one
 mutability immutable
}
relationship RecordParent {
 resource Record
 subject resource Parent
 field parentId
 cardinality one
 mutability immutable
}
permission ParentAccess on Parent { allow everyone }
permission BaseAccess on Record { allow everyone }
permission RecordAccess on Record {
 allow everyone
 allow authenticated
 allow role Admin
 allow relationship RecordOwner
 allow scoped role Admin by RecordParent
 allow when resource.published == true
 allow permission BaseAccess
 allow related RecordParent permission ParentAccess
 deny role Admin
}
query Records { from Record select ownerId, parentId, published }
authorization VisibleRecords {
 operation Records
 permission RecordAccess
 collection Record
}
`);
    expect(application.authorization.visibilityPredicates[0]?.predicate).toMatchObject({ kind: "all" });
  });

  it("fails closed while lowering cyclic included permissions", () => {
    const source = `app Cyclic
entity Record { value: string required }
permission First on Record { allow permission Second }
permission Second on Record { allow permission First }
query Records { from Record select value }
authorization Visible { operation Records permission First collection Record }
`;
    expect(errorCodes(source)).toContain("CYCLIC_PERMISSION");
  });

  it("walks every computed selection shape and infers conditional/fallback derived types", () => {
    const application = compile(`app Expressions
entity Record { value: string required amount: decimal required enabled: boolean required }
function Normalize(value: string): string { return value }
function IsEnabled(value: boolean): boolean { return value }
query Shapes: many<object { literal: string unary: boolean comparison: boolean normalized: string choice: string payload: object { value: string } values: list<string> total: decimal }> {
 from Record as record
 select {
  literal: "fixed"
  unary: not record.enabled
  comparison: record.enabled == true
  normalized: Normalize(record.value)
  choice: if record.enabled then record.value else "off"
  payload: object { value: record.value }
  values: [record.value, "fallback"]
  total: sum(record.amount)
 }
}
component Card { text "card" }
localState CardState { owner Card field value: string field enabled: boolean }
derivedState ConditionalValue { from CardState compute if state.enabled then state.value else "off" exposeTo Card }
derivedState CallFallback { from CardState compute IsEnabled(state.enabled) exposeTo Card }
`);
    expect(application.nodes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "query", name: "Shapes", selections: expect.arrayContaining([
        expect.objectContaining({ name: "payload", expression: expect.objectContaining({ kind: "object" }) }),
        expect.objectContaining({ name: "values", expression: expect.objectContaining({ kind: "list" }) }),
      ]) }),
      expect.objectContaining({ kind: "derivedState", name: "ConditionalValue", valueType: { kind: "primitive", name: "string" } }),
      expect.objectContaining({ kind: "derivedState", name: "CallFallback", valueType: { kind: "primitive", name: "boolean" } }),
    ]));
  });
});
