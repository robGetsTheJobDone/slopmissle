import { describe, expect, it, vi } from "vitest";
import { compileProject } from "@slopmissle/dsl";
import {
  assembleRuntime,
  AuthenticationRuntimeError,
  compareRuntimeContracts,
  createInMemoryRuntimeConcurrencyCoordinator,
  createInMemoryRuntimeIdempotencyCoordinator,
  createAuthenticationRuntime,
  createRuntimeCancellationSource,
  createRuntimeCollectionIdentities,
  createRuntimeCollectionMutationQueue,
  createRuntimeQueryCache,
  createRuntimeQueryCacheDataValue,
  createRuntimeReactiveViewModel,
  createRuntimeMutableReactiveValue,
  createRuntimeCursorCollection,
  createRuntimeEventPump,
  createRuntimeInvocationPolicyExecutor,
  createRuntimeLifecycleController,
  createRuntimeLifecycleParticipant,
  createRuntimeMutableConnectivitySource,
  createRuntimePaginatedCollection,
  enforceRuntimeContractPolicy,
  evaluateSlopmissleFunction,
  loadRuntimeCollectionCheckpoint,
  loadRuntimeCollectionMutationCheckpoint,
  persistRuntimeCollectionCheckpoint,
  reconcileRuntimeCollectionItems,
  removeRuntimeCollectionCheckpoint,
  RuntimeCollectionPersistenceError,
  RuntimeCollectionMutationAdmissionError,
  RuntimeCollectionMutationOperationalError,
  RuntimeCollectionMutationQueueError,
  RuntimeCollectionReconciliationError,
  RuntimeContractCompatibilityError,
  RuntimeInvocationError,
  RuntimeLifecycleError,
  RuntimePaginationError,
  RuntimeAssemblyError,
  RuntimeSubscriptionError,
  runtimeQueryCacheKey,
  serializeRuntimeContractReport,
  serializeRuntimeAssembly,
  type RuntimeCodecDocument,
  type RuntimeCollectionCheckpoint,
  type RuntimeJsonSchema,
} from "@slopmissle/runtime";

const objectSchema = (
  properties: Record<string, RuntimeJsonSchema>,
  required: string[] = [],
  additionalProperties = false,
): RuntimeJsonSchema => ({ type: "object", properties, required, additionalProperties });

const document = (
  input: RuntimeJsonSchema,
  result: RuntimeJsonSchema | undefined = { type: "string" },
  overrides: Partial<RuntimeCodecDocument["entrypoints"][number]> = {},
): RuntimeCodecDocument => ({
  schemaVersion: 1,
  target: "test",
  definitions: {},
  entrypoints: [{
    kind: "query",
    name: "Read",
    authenticated: false,
    input,
    ...(result === undefined ? {} : { result }),
    ...overrides,
  }],
});

const page = <T>(items: T[], offset: number, limit = 2, hasMore = false) => ({
  items,
  pageInfo: { offset, limit, hasMore },
});

describe("runtime complete-file numeric contracts", () => {
  it("aggregates missing runtime deployment bindings across every provider kind", () => {
    const project = compileProject(`app RuntimeNumeric
entity Item { name: string }
persistence Store { stores Item consistency transactional }
target Local { persistence Store dialect sqlite }
`);
    const persistenceId = project.targets[0]!.persistenceId;
    expect(() => assembleRuntime(project.application, { ...project.targets[0]!, persistenceId: "missing" })).toThrow("UNKNOWN_RUNTIME_PERSISTENCE");
    expect(() => assembleRuntime(project.application, { ...project.targets[0]!, deploymentId: "missing" })).toThrow("UNKNOWN_RUNTIME_DEPLOYMENT");
    const extraNodes = [
      { kind: "integration", id: "integration.one", name: "Integration", operations: [] },
      { kind: "blobStore", id: "blob.one", name: "Blob", capabilities: [] },
      { kind: "queryCache", id: "cache.one", name: "Cache", keyFields: [], ttlSeconds: 1, stampede: "allow" },
      { kind: "keyValueStore", id: "kv.one", name: "Kv" },
      { kind: "searchIndex", id: "search.one", name: "Search" },
      { kind: "vectorIndex", id: "vector.one", name: "Vector" },
      { kind: "workflow", id: "workflow.one", name: "Workflow", failurePolicy: "halt" },
      { kind: "schedule", id: "schedule.one", name: "Schedule", timing: "interval", expression: "1m", timezone: "UTC", missedRuns: "skip", overlap: "forbid" },
    ];
    const application = {
      ...project.application,
      nodes: [...project.application.nodes, ...extraNodes],
      edges: [...project.application.edges,
        { kind: "calls", from: "query.fake", to: "integration.one" },
        { kind: "storesAsset", from: "blob.one", to: "asset.fake" },
        { kind: "fires", from: "schedule.one", to: "workflow.one" },
      ],
    };
    try {
      assembleRuntime(application as never, { name: "NoDeployment", persistenceId, dialect: "sqlite" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RuntimeAssemblyError);
      const codes = (error as RuntimeAssemblyError).diagnostics.map(({ code }) => code);
      expect(codes).toEqual(expect.arrayContaining([
        "MISSING_RUNTIME_DEPLOYMENT", "MISSING_BLOB_RUNTIME_DEPLOYMENT", "MISSING_CACHE_RUNTIME_DEPLOYMENT",
        "MISSING_KEY_VALUE_RUNTIME_DEPLOYMENT", "MISSING_SEARCH_RUNTIME_DEPLOYMENT", "MISSING_VECTOR_RUNTIME_DEPLOYMENT",
        "MISSING_SCHEDULER_RUNTIME_DEPLOYMENT", "UNBOUND_RUNTIME_INTEGRATION", "UNBOUND_RUNTIME_BLOB_STORE",
        "UNBOUND_RUNTIME_QUERY_CACHE", "UNBOUND_RUNTIME_KEY_VALUE_STORE", "UNBOUND_RUNTIME_SEARCH_INDEX",
        "INVALID_RUNTIME_VECTOR_BINDING", "UNBOUND_RUNTIME_SCHEDULER",
      ]));
    }
    const duplicateProviderNodes = [
      { kind: "deployment", id: "deployment.duplicate", name: "Duplicate", environment: "test" },
      ...["one", "two"].flatMap((suffix) => [
        { kind: "blobAdapter", id: `blob-adapter.${suffix}`, name: `Blob${suffix}` },
        { kind: "cacheAdapter", id: `cache-adapter.${suffix}`, name: `Cache${suffix}` },
        { kind: "keyValueAdapter", id: `kv-adapter.${suffix}`, name: `Kv${suffix}` },
        { kind: "searchAdapter", id: `search-adapter.${suffix}`, name: `Search${suffix}` },
        { kind: "embeddingProvider", id: `embedding.${suffix}`, name: `Embedding${suffix}` },
        { kind: "vectorAdapter", id: `vector-adapter.${suffix}`, name: `Vector${suffix}` },
        { kind: "schedulerAdapter", id: `scheduler.${suffix}`, name: `Scheduler${suffix}` },
      ]),
    ];
    const bindingKinds = ["BlobAdapter", "CacheAdapter", "KeyValueAdapter", "SearchAdapter", "EmbeddingProvider", "VectorAdapter", "SchedulerAdapter"];
    const duplicateEdges = ["one", "two"].flatMap((suffix) => bindingKinds.map((binding) => ({
      kind: `binds${binding}`, from: "deployment.duplicate",
      to: binding === "EmbeddingProvider" ? `embedding.${suffix}` : binding === "SchedulerAdapter" ? `scheduler.${suffix}` : `${binding.replace("Adapter", "").replace("KeyValue", "kv").toLowerCase()}-adapter.${suffix}`,
    })));
    const adaptationEdges = ["one", "two"].flatMap((suffix) => [
      { kind: "adaptsBlobStore", from: `blob-adapter.${suffix}`, to: "blob.one" },
      { kind: "adaptsQueryCache", from: `cache-adapter.${suffix}`, to: "cache.one" },
      { kind: "adaptsKeyValueStore", from: `kv-adapter.${suffix}`, to: "kv.one" },
      { kind: "adaptsSearchIndex", from: `search-adapter.${suffix}`, to: "search.one" },
      { kind: "embedsVectorIndex", from: `embedding.${suffix}`, to: "vector.one" },
      { kind: "adaptsVectorIndex", from: `vector-adapter.${suffix}`, to: "vector.one" },
    ]);
    try {
      assembleRuntime({ ...application, nodes: [...application.nodes, ...duplicateProviderNodes], edges: [...application.edges, ...duplicateEdges, ...adaptationEdges] } as never,
        { name: "Duplicate", persistenceId, dialect: "sqlite", deploymentId: "deployment.duplicate" });
      expect.unreachable();
    } catch (error) {
      expect((error as RuntimeAssemblyError).diagnostics.map(({ code }) => code)).toEqual(expect.arrayContaining([
        "MULTIPLE_RUNTIME_BLOB_ADAPTERS", "MULTIPLE_RUNTIME_CACHE_ADAPTERS", "MULTIPLE_RUNTIME_KEY_VALUE_ADAPTERS",
        "MULTIPLE_RUNTIME_SEARCH_ADAPTERS", "INVALID_RUNTIME_VECTOR_BINDING", "MULTIPLE_RUNTIME_SCHEDULER_ADAPTERS",
      ]));
    }
    const valid = assembleRuntime(project.application, project.targets[0]!);
    expect(serializeRuntimeAssembly(valid)).toBe(`${JSON.stringify(valid, null, 2)}\n`);
    const duplicatedOutbox = {
      ...project.application,
      nodes: [...project.application.nodes,
        { kind: "outbox", id: "outbox.one", name: "One", persistenceId, retries: 1, backoff: "fixed" },
        { kind: "outbox", id: "outbox.two", name: "Two", persistenceId, retries: 1, backoff: "fixed" },
      ],
    } as never;
    expect(() => assembleRuntime(duplicatedOutbox, project.targets[0]!)).toThrow("AMBIGUOUS_RUNTIME_OUTBOX");
  });
  it("evaluates every Slopmissle function expression form and rejects broken calls", () => {
    const literal = (value: unknown) => ({ kind: "literal", value });
    const path = (root: string, ...segments: string[]) => ({ kind: "path", root, segments });
    const binary = (operator: string, left: unknown, right: unknown) => ({ kind: "binary", operator, left, right });
    const fn = (id: string, name: string, body: unknown, parameters = ["value"]) => ({
      kind: "function", id, name, parameters: parameters.map((parameter) => ({ name: parameter, type: { kind: "primitive", name: "unknown" } })),
      result: { kind: "primitive", name: "unknown" }, body,
    });
    const nodes = [
      fn("fn.nested", "Nested", binary("+", path("value"), literal(1))),
      fn("fn.all", "All", {
        kind: "object", fields: [
          { name: "count", value: path("items", "count") },
          { name: "mapped", value: path("items", "amount") },
          { name: "missing", value: path("nothing", "x") },
          { name: "not", value: { kind: "unary", operator: "not", operand: path("flags") } },
          { name: "negative", value: { kind: "unary", operator: "negative", operand: path("items", "amount") } },
          { name: "and", value: binary("and", literal(true), literal(false)) },
          { name: "or", value: binary("or", literal(false), literal(true)) },
          ...["+", "-", "*", "/"].map((operator) => ({ name: `math${operator}`, value: binary(operator, path("items", "amount"), literal(2)) })),
          ...["==", "!=", "<", "<=", ">", ">="].map((operator) => ({ name: `compare${operator}`, value: binary(operator, literal(2), literal(2)) })),
          { name: "containsList", value: binary("contains", path("flags"), literal(true)) },
          { name: "containsText", value: binary("contains", literal("abcd"), literal("bc")) },
          ...["count", "sum", "average", "minimum", "maximum"].map((aggregate) => ({ name: aggregate, value: { kind: "aggregate", function: aggregate, operand: path("items", "amount") } })),
          { name: "empty", value: { kind: "aggregate", function: "sum", operand: literal([]) } },
          { name: "nested", value: { kind: "call", callee: { kind: "function", id: "fn.nested", name: "Nested" }, arguments: [literal(2)] } },
          { name: "extern", value: { kind: "call", callee: { kind: "externFunction", id: "extern.double", name: "double" }, arguments: [literal(3)] } },
          { name: "conditional", value: { kind: "conditional", condition: literal(true), whenTrue: literal("yes"), whenFalse: literal("no") } },
          { name: "list", value: { kind: "list", items: [literal(1), literal(2)] } },
        ],
      }, ["items", "flags", "nothing"]),
    ];
    const app = { nodes } as never;
    expect(evaluateSlopmissleFunction(app, "All", { items: [{ amount: 2 }, null, { amount: 4 }], flags: [true, false], nothing: null }, {
      externFunctions: { double: (value) => Number(value) * 2 },
    })).toMatchObject({ count: 3, missing: undefined, extern: 6, conditional: "yes", list: [1, 2] });
    expect(() => evaluateSlopmissleFunction(app, "missing", {})).toThrow("Unknown Slopmissle function");
    expect(() => evaluateSlopmissleFunction({ nodes: [fn("bad", "Bad", { kind: "call", callee: { kind: "externFunction", id: "x", name: "x" }, arguments: [] }, [])] } as never, "Bad", {})).toThrow("Missing extern");
    expect(() => evaluateSlopmissleFunction({ nodes: [fn("bad", "Bad", { kind: "call", callee: { kind: "builtinFunction", id: "x", name: "x" }, arguments: [] }, [])] } as never, "Bad", {})).toThrow("Unsupported builtin");
    expect(() => evaluateSlopmissleFunction({ nodes: [fn("bad", "Bad", binary("+", literal([1]), literal([1, 2])), [])] } as never, "Bad", {})).toThrow("equal length");
  });

  it("enforces authentication provider, credential, token, account, and expiry boundaries", async () => {
    const password = { kind: "password", id: "password", name: "Password", identifierClaim: "email", requireVerifiedIdentifier: false, passwordReset: false, minimumLength: 4, maximumLength: 8 };
    const oidc = { kind: "oidc", id: "oidc", name: "Oidc", issuer: "https://issuer.test", clientId: "id", clientSecret: "secret", scopes: ["openid"], accountLinking: "explicit" };
    const manifest = { providers: [password, oidc], session: { idleTimeoutSeconds: 1, absoluteTimeoutSeconds: 2 } } as never;
    let now = 1_000;
    let oidcResult = { issuer: "wrong", subject: "", claims: {} };
    const sessions = new Map<string, any>();
    let identity: any;
    let external: any;
    const adapters = {
      now: () => now,
      passwords: { dummyHash: "dummy", hash: async (value: string) => `hash:${value}`, verify: async (value: string, hash: string) => hash === `hash:${value}` },
      identities: {
        findPasswordIdentity: async () => identity,
        createPasswordIdentity: async (input: any) => (identity = { ...input, userId: "user", identifierVerified: true }),
        setIdentifierVerified: async () => {}, updatePassword: async () => {},
        findExternalIdentity: async () => external,
        createExternalIdentity: async () => (external = { userId: "external", disabled: false }),
        principalForUser: async (id: string) => id === "none" ? undefined : ({ id, roles: [] }),
      },
      sessions: {
        create: async (input: any) => { const session = { id: "session", ...input }; sessions.set("token", session); return { token: "token", session }; },
        resolve: async (token: string) => sessions.get(token), touch: async () => {}, revoke: async (token: string) => { sessions.delete(token); },
      },
      tokens: { issue: async () => "issued", consume: async () => undefined },
      notifications: { sendIdentifierVerification: async () => {}, sendPasswordReset: async () => {} },
      oidc: { begin: async () => ({ authorizationUrl: "https://issuer.test", transaction: "tx" }), complete: async () => oidcResult },
    } as never;
    const runtime = createAuthenticationRuntime(manifest, adapters);
    await expect(runtime.passwordSignUp("missing", { identifier: "x", password: "four" })).rejects.toMatchObject({ code: "provider_not_found" });
    await expect(runtime.passwordSignUp("Oidc", { identifier: "x", password: "four" })).rejects.toMatchObject({ code: "provider_not_supported" });
    for (const input of [{ identifier: " ", password: "four" }, { identifier: "x", password: "x" }, { identifier: "x", password: "way-too-long" }]) {
      await expect(runtime.passwordSignUp("Password", input)).rejects.toBeInstanceOf(AuthenticationRuntimeError);
    }
    await runtime.passwordSignUp("Password", { identifier: "x", password: "four" });
    identity.disabled = true;
    await expect(runtime.passwordSignIn("Password", { identifier: "x", password: "four" })).rejects.toMatchObject({ code: "account_disabled" });
    identity.disabled = false; identity.identifierVerified = false; password.requireVerifiedIdentifier = true;
    await expect(runtime.passwordSignIn("Password", { identifier: "x", password: "four" })).rejects.toMatchObject({ code: "identifier_not_verified" });
    await expect(runtime.verifyIdentifier("Password", "bad")).rejects.toMatchObject({ code: "invalid_token" });
    await expect(runtime.requestPasswordReset("Password", "x")).rejects.toMatchObject({ code: "password_reset_disabled" });
    await expect(runtime.resetPassword("Password", { token: "bad", password: "four" })).rejects.toMatchObject({ code: "password_reset_disabled" });
    password.passwordReset = true;
    identity = undefined; await runtime.requestPasswordReset("Password", "missing");
    identity = { userId: "user", identifier: "x", identifierVerified: true, passwordHash: "hash:four", disabled: true };
    await runtime.requestPasswordReset("Password", "x");
    await expect(runtime.resetPassword("Password", { token: "bad", password: "four" })).rejects.toMatchObject({ code: "invalid_token" });
    await expect(runtime.completeOidc("Oidc", { redirectUri: "https://app.test", transaction: "tx", parameters: {} })).rejects.toMatchObject({ code: "invalid_oidc_response" });
    oidcResult = { issuer: "https://issuer.test", subject: "subject", claims: {} };
    external = { userId: "external", disabled: true };
    await expect(runtime.completeOidc("Oidc", { redirectUri: "https://app.test", transaction: "tx", parameters: {} })).rejects.toMatchObject({ code: "account_disabled" });
    external = { userId: "none", disabled: false };
    await expect(runtime.completeOidc("Oidc", { redirectUri: "https://app.test", transaction: "tx", parameters: {} })).rejects.toMatchObject({ code: "invalid_credentials" });
    password.requireVerifiedIdentifier = false;
    identity.disabled = false;
    const signed = await runtime.passwordSignIn("Password", { identifier: "x", password: "four" });
    now = 3_000;
    await expect(runtime.resolveSession(signed.credential.token)).resolves.toBeUndefined();
    await runtime.signOut("absent");
  });
  it("diffs every runtime contract compatibility shape and policy", () => {
    const scalarCases: Array<[RuntimeJsonSchema, RuntimeJsonSchema]> = [
      [{ type: "integer" }, { type: "number" }],
      [{ type: "number" }, { type: "integer" }],
      [{ type: "unknown" }, { type: "string" }],
      [{ type: "string" }, { type: "unknown" }],
      [{ type: "array", items: { type: "string" } }, { type: "array", items: { type: "integer" } }],
      [{ anyOf: [{ type: "string" }, { type: "integer" }] }, { anyOf: [{ type: "string" }, { type: "boolean" }] }],
    ];
    for (const [before, after] of scalarCases) {
      expect(compareRuntimeContracts(document(before), document(after)).changes.length).toBeGreaterThan(0);
    }

    const before = document(objectSchema({
      removedRequired: { type: "string" },
      removedOptional: { type: "string" },
      requirement: { type: "string" },
      changed: { type: "string" },
    }, ["removedRequired", "requirement"]));
    const after = document(objectSchema({
      addedRequired: { type: "string" },
      addedOptional: { type: "string" },
      requirement: { type: "string" },
      changed: { type: "integer" },
    }, ["addedRequired"] , true), undefined, {
      authenticated: true,
      principal: objectSchema({ id: { type: "string" } }, ["id"]),
    });
    const report = compareRuntimeContracts(before, after, "exact");
    expect(new Set(report.changes.map(({ kind }) => kind)).size).toBeGreaterThan(5);
    for (const kind of ["authentication_changed", "property_added", "property_removed",
      "property_requirement_changed", "type_changed", "additional_properties_changed"] as const) {
      expect(report.changes).toContainEqual(expect.objectContaining({ kind }));
    }
    expect(report.passed).toBe(false);
    expect(() => enforceRuntimeContractPolicy(report)).toThrow(RuntimeContractCompatibilityError);
    expect(serializeRuntimeContractReport(report)).toMatch(/^\{[\s\S]+\}\n$/);
    expect(compareRuntimeContracts(before, after, "allow-breaking").passed).toBe(true);

    const added = { ...before, entrypoints: [...before.entrypoints, {
      ...before.entrypoints[0]!, kind: "action" as const, name: "Add",
    }] };
    expect(compareRuntimeContracts(before, added).changes).toContainEqual(expect.objectContaining({ kind: "entrypoint_added" }));
    expect(compareRuntimeContracts(added, before).changes).toContainEqual(expect.objectContaining({ kind: "entrypoint_removed" }));
    const noResult: RuntimeCodecDocument = {
      schemaVersion: 1, target: "test", definitions: {},
      entrypoints: [{ kind: "query", name: "Read", authenticated: false, input: { type: "string" } }],
    };
    expect(compareRuntimeContracts(noResult, document({ type: "string" })).changes)
      .toContainEqual(expect.objectContaining({ kind: "result_added" }));
    expect(compareRuntimeContracts(document({ type: "string" }), noResult).changes)
      .toContainEqual(expect.objectContaining({ kind: "result_removed" }));

    const recursive: RuntimeCodecDocument = {
      ...before,
      definitions: { Node: objectSchema({ next: { $ref: "#/$defs/Node" } }) },
      entrypoints: [{ ...before.entrypoints[0]!, input: { $ref: "#/$defs/Node" } }],
    };
    expect(compareRuntimeContracts(recursive, recursive).changes).toEqual([]);

    const compatibilitySchemas: RuntimeJsonSchema[] = [
      { anyOf: [{ type: "string" }, { type: "integer" }] },
      { anyOf: [{ type: "string" }] },
      { anyOf: [{ type: "array", items: { type: "number" } }] },
      { anyOf: [{ type: "array", items: { type: "integer" } }] },
      { anyOf: [objectSchema({ value: { type: "number" } }, ["value"], true)] },
      { anyOf: [objectSchema({ value: { type: "integer" }, extra: { type: "string" } }, ["value"])] },
    ];
    for (let index = 0; index < compatibilitySchemas.length - 1; index += 1) {
      const left = document(compatibilitySchemas[index]!);
      const right = document(compatibilitySchemas[index + 1]!);
      expect(compareRuntimeContracts(left, right).changes).toContainEqual(expect.objectContaining({ kind: "union_changed" }));
      expect(compareRuntimeContracts(right, left).changes).toContainEqual(expect.objectContaining({ kind: "union_changed" }));
    }
    const referenced = (definition: RuntimeJsonSchema): RuntimeCodecDocument => ({
      schemaVersion: 1, target: "test", definitions: { Value: definition },
      entrypoints: [{ kind: "query", name: "Read", authenticated: false, input: { $ref: "#/$defs/Value" } }],
    });
    expect(compareRuntimeContracts(referenced({ type: "integer" }), referenced({ type: "number" })).changes).toHaveLength(1);
    expect(compareRuntimeContracts(referenced({ $ref: "#/$defs/Value" }), referenced({ $ref: "#/$defs/Value" })).changes).toEqual([]);
    const unionDocument = (definition: RuntimeJsonSchema, member: RuntimeJsonSchema): RuntimeCodecDocument => ({
      schemaVersion: 1, target: "test", definitions: { Value: definition },
      entrypoints: [{ kind: "query", name: "Read", authenticated: false, input: { anyOf: [{ $ref: "#/$defs/Value" }, member] } }],
    });
    const unionPairs: Array<[RuntimeCodecDocument, RuntimeCodecDocument]> = [
      [unionDocument({ type: "integer" }, { type: "boolean" }), unionDocument({ type: "number" }, { type: "boolean" })],
      [unionDocument(objectSchema({ value: { type: "string" } }, ["value"]), { type: "boolean" }), unionDocument(objectSchema({ value: { type: "string" }, extra: { type: "string" } }, [], true), { type: "boolean" })],
      [unionDocument({ type: "string", format: "date" }, { type: "boolean" }), unionDocument({ type: "string" }, { type: "boolean" })],
      [unionDocument({ type: "string", format: "date" }, { type: "boolean" }), unionDocument({ type: "string", format: "date-time" }, { type: "boolean" })],
      [unionDocument(objectSchema({}, [], true), { type: "boolean" }), unionDocument(objectSchema({ extra: { type: "string" } }), { type: "boolean" })],
      [unionDocument(objectSchema({}, [], false), { type: "boolean" }), unionDocument(objectSchema({ extra: { type: "string" } }, [], true), { type: "boolean" })],
    ];
    for (const [left, right] of unionPairs) {
      expect(compareRuntimeContracts(left, right).changes).toContainEqual(expect.objectContaining({ kind: "union_changed" }));
      expect(compareRuntimeContracts(right, left).changes).toContainEqual(expect.objectContaining({ kind: "union_changed" }));
    }
    const enumNarrow = unionDocument({ type: "string", enum: ["a"] }, { type: "boolean" });
    const enumWide = unionDocument({ type: "string", enum: ["a", "b"] }, { type: "boolean" });
    const enumOpen = unionDocument({ type: "string" }, { type: "boolean" });
    expect(compareRuntimeContracts(enumWide, enumNarrow).changes[0]).toMatchObject({ compatibility: "breaking" });
    expect(compareRuntimeContracts(enumNarrow, enumWide).changes[0]).toMatchObject({ compatibility: "additive" });
    expect(compareRuntimeContracts(enumOpen, enumNarrow).changes[0]).toMatchObject({ compatibility: "breaking" });
    expect(compareRuntimeContracts(enumNarrow, enumOpen).changes[0]).toMatchObject({ compatibility: "additive" });
    const resultDocument = (result: RuntimeJsonSchema): RuntimeCodecDocument => ({
      schemaVersion: 1, target: "test", definitions: {}, entrypoints: [{ kind: "query", name: "Read", authenticated: false, input: { type: "null" }, result }],
    });
    const resultBefore = resultDocument(objectSchema({ required: { type: "string" }, optional: { type: "string" }, changed: { type: "string" } }, ["required"]));
    const resultAfter = resultDocument(objectSchema({ required: { type: "string" }, added: { type: "string" }, changed: { type: "integer" } }, ["required", "added"], true));
    expect(compareRuntimeContracts(resultBefore, resultAfter).changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "property_added", compatibility: "additive" }),
      expect.objectContaining({ kind: "property_removed", compatibility: "additive" }),
      expect.objectContaining({ kind: "additional_properties_changed", compatibility: "breaking" }),
    ]));
    expect(compareRuntimeContracts(resultAfter, resultBefore).changes).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "property_removed", compatibility: "breaking" }),
      expect.objectContaining({ kind: "additional_properties_changed", compatibility: "additive" }),
    ]));
    const requiredInputBefore = document(objectSchema({ value: { type: "string" } }));
    const requiredInputAfter = document(objectSchema({ value: { type: "string" } }, ["value"]));
    expect(compareRuntimeContracts(requiredInputBefore, requiredInputAfter).changes[0]).toMatchObject({ kind: "property_requirement_changed", compatibility: "breaking" });
    expect(compareRuntimeContracts(requiredInputAfter, requiredInputBefore).changes[0]).toMatchObject({ kind: "property_requirement_changed", compatibility: "additive" });
    const requiredResultBefore = resultDocument(objectSchema({ value: { type: "string" } }));
    const requiredResultAfter = resultDocument(objectSchema({ value: { type: "string" } }, ["value"]));
    expect(compareRuntimeContracts(requiredResultBefore, requiredResultAfter).changes[0]).toMatchObject({ kind: "property_requirement_changed", compatibility: "additive" });
    expect(compareRuntimeContracts(requiredResultAfter, requiredResultBefore).changes[0]).toMatchObject({ kind: "property_requirement_changed", compatibility: "breaking" });
  });

  it("validates reconciliation identities, merges, retained removals, and ordering", () => {
    expect(() => reconcileRuntimeCollectionItems([{ id: "" }], [], { identity: (item) => item.id })).toThrow(RuntimeCollectionReconciliationError);
    expect(() => reconcileRuntimeCollectionItems([{ id: "a" }, { id: "a" }], [], { identity: (item) => item.id })).toThrow("Duplicate retained");
    expect(() => reconcileRuntimeCollectionItems([], [{ id: "a" }, { id: "a" }], { identity: (item) => item.id })).toThrow("Duplicate authoritative");
    expect(() => reconcileRuntimeCollectionItems([{ id: "a", value: 1 }], [{ id: "a", value: 2 }], {
      identity: (item) => item.id,
      merge: () => ({ id: "changed", value: 3 }),
    })).toThrow("changed identity");
    const result = reconcileRuntimeCollectionItems(
      [{ id: "a", value: 1 }, { id: "b", value: 1 }, { id: "removed", value: 1 }],
      [{ id: "a", value: 1 }, { id: "b", value: 2 }, { id: "added", value: 1 }],
      {
        identity: ({ id }) => id,
        equals: (left, right) => left.value === right.value,
        merge: ({ retained, authoritative }) => ({ ...authoritative, value: retained.value + authoritative.value }),
        retainRemoved: (_item, identity) => identity === "removed",
        order: "retained",
      },
    );
    expect(result.items.map(({ id }) => id)).toEqual(["a", "b", "removed", "added"]);
    expect(result.diff).toEqual({
      added: ["added"], updated: ["b"], unchanged: ["a"], removed: ["removed"], retainedRemoved: ["removed"],
    });
  });

  it("rejects every offset collection option and page boundary", async () => {
    const invalidOptions: Array<Record<string, unknown>> = [
      { id: "", pageSize: 1 }, { id: "x", pageSize: 0 }, { id: "x", pageSize: 1, initialOffset: -1 },
      { id: "x", pageSize: 1, prefetchAheadItems: -1 }, { id: "x", pageSize: 1, prefetchBehindItems: 1.5 },
      { id: "x", pageSize: 1, maxRetainedItems: 0 },
    ];
    for (const options of invalidOptions) {
      expect(() => createRuntimePaginatedCollection({ ...options, load: async () => page([], 0, 1) } as never)).toThrow(RuntimePaginationError);
    }
    const invalidPages = [
      { items: null, pageInfo: { limit: 1, offset: 0, hasMore: false } },
      { items: [], pageInfo: { limit: 0, offset: 0, hasMore: false } },
      { items: [], pageInfo: { limit: 1, offset: -1, hasMore: false } },
      { items: [], pageInfo: { limit: 1, offset: 0, hasMore: "no" } },
    ];
    for (const result of invalidPages) {
      const collection = createRuntimePaginatedCollection({ id: "bad", pageSize: 1, load: async () => result as never });
      await expect(collection.loadInitial()).rejects.toThrow(RuntimePaginationError);
    }
  });

  it("executes offset prepend/window/anchor/offline/revalidation/checkpoint paths", async () => {
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    let now = 20;
    const requests: string[] = [];
    const collection = createRuntimePaginatedCollection<{ id: string }>({
      id: "offset-all", pageSize: 2, initialOffset: 2, maxRetainedItems: 3,
      prefetchAheadItems: 1, prefetchBehindItems: 1,
      revalidation: { connectivity, staleAfterMs: 5, clock: () => now, onReconnect: "always" },
      load: async ({ operation, offset, limit }) => {
        requests.push(`${operation}:${offset}`);
        return page([{ id: `${offset}` }, { id: `${offset + 1}` }], offset, limit, offset < 4);
      },
    });
    expect(await collection.loadInitial()).toEqual(collection.read());
    connectivity.set("online");
    await Promise.resolve(); await Promise.resolve();
    await collection.loadInitial();
    const anchorIdentity = createRuntimeCollectionIdentities(collection.snapshot.page.items)[0]!.identity;
    collection.setScrollAnchor({ collectionId: "offset-all", itemIdentity: anchorIdentity, logicalIndex: 2 });
    await collection.append();
    await collection.prepend();
    expect(collection.snapshot.window).toMatchObject({ maxRetainedItems: 3 });
    expect(collection.createCheckpoint(() => 30)).toMatchObject({ savedAt: 30, strategy: "offset" });
    collection.applyOptimisticUpdate((items) => items.slice(0, 2), { pending: 1, replaying: false });
    expect(() => collection.applyOptimisticUpdate(() => [] as never, { pending: -1, replaying: false })).toThrow(RuntimeCollectionReconciliationError);
    expect(() => collection.applyOptimisticUpdate(() => "bad" as never, { pending: 0, replaying: false })).toThrow("items array");
    expect(() => collection.setScrollAnchor({ collectionId: "wrong", itemIdentity: "2", logicalIndex: 0 })).toThrow(RuntimeCollectionPersistenceError);
    expect(() => collection.setScrollAnchor({ collectionId: "offset-all", itemIdentity: "missing", logicalIndex: 0 })).toThrow("not retained");
    collection.setScrollAnchor(undefined);
    collection.dispose(); collection.dispose();
    expect(requests.length).toBeGreaterThan(1);
  });

  it("covers cancellation, lifecycle participant, concurrency, idempotency, and policy failures", async () => {
    const cancellation = createRuntimeCancellationSource();
    const listener = vi.fn();
    const unsubscribe = cancellation.signal.subscribe(listener);
    cancellation.cancel("stop"); cancellation.cancel("again"); unsubscribe();
    expect(listener).toHaveBeenCalledWith("stop");
    const lateListener = vi.fn(); cancellation.signal.subscribe(lateListener)();
    expect(lateListener).toHaveBeenCalledWith("stop");

    const participant = createRuntimeLifecycleParticipant("unit", { start: vi.fn(), drain: vi.fn(), stop: vi.fn(), health: async () => ({ status: "healthy" }) });
    await participant.start(); await participant.drain(); await participant.stop(); expect(await participant.health()).toEqual({ status: "healthy" });

    const fail = new Error("start failed");
    const controller = createRuntimeLifecycleController("test", [
      { name: "first", start: async () => {}, drain: async () => {}, health: async () => ({ status: "healthy" }), stop: async () => { throw new Error("rollback"); } },
      { name: "second", start: async () => { throw fail; }, drain: async () => {}, health: async () => ({ status: "healthy" }), stop: async () => {} },
    ]);
    await expect(controller.start()).rejects.toBeInstanceOf(RuntimeLifecycleError);
    expect(controller.phase).toBe("failed");

    const concurrency = createInMemoryRuntimeConcurrencyCoordinator(() => 0);
    let finish!: () => void;
    const active = concurrency.execute({ kind: "query", name: "scope" }, 1, "reject", {},
      () => new Promise<void>((resolve) => { finish = resolve; }));
    await Promise.resolve();
    await expect(concurrency.execute({ kind: "query", name: "scope" }, 1, "reject", {}, async () => {}))
      .rejects.toBeInstanceOf(RuntimeInvocationError);
    const waiting = concurrency.execute({ kind: "query", name: "scope" }, 1, "wait", {}, async () => "waited");
    finish(); await active; expect(await waiting).toBe("waited");

    const idempotency = createInMemoryRuntimeIdempotencyCoordinator(2);
    expect(() => createInMemoryRuntimeIdempotencyCoordinator(0)).toThrow("positive integer");
    expect(await idempotency.execute({ kind: "query", name: "scope" }, "key", async () => "first")).toBe("first");
    expect(await idempotency.execute({ kind: "query", name: "scope" }, "key", async () => "second")).toBe("first");
    expect(await idempotency.execute({ kind: "query", name: "scope" }, "other", async () => "third")).toBe("third");
    await expect(idempotency.execute({ kind: "query", name: "scope" }, "failure", async () => { throw new Error("failure"); })).rejects.toThrow("failure");

    const executor = createRuntimeInvocationPolicyExecutor({ concurrency, idempotency, clock: () => 0 });
    await expect(executor.execute({ kind: "query", name: "x" }, { deadlineMs: 0 }, {}, async () => 1))
      .rejects.toBeInstanceOf(RuntimeInvocationError);
  });

  it("covers lifecycle readiness, draining, shutdown aggregation, and diagnostics", async () => {
    expect(() => createRuntimeLifecycleController("", [])).toThrow("target is required");
    expect(() => createRuntimeLifecycleController("x", [{ name: "", start: async () => {}, drain: async () => {}, stop: async () => {}, health: async () => ({ status: "healthy" }) }])).toThrow("name is required");
    const duplicate = { name: "same", start: async () => {}, drain: async () => {}, stop: async () => {}, health: async () => ({ status: "healthy" as const }) };
    expect(() => createRuntimeLifecycleController("x", [duplicate, duplicate])).toThrow("Duplicate");
    const events: unknown[] = [];
    const diagnostics = {
      event: (event: unknown) => { events.push(event); },
      asyncSpan: async (_input: unknown, work: () => Promise<void>) => work(),
    } as never;
    const calls: string[] = [];
    const controller = createRuntimeLifecycleController("target", [
      { name: "healthy", start: async () => { calls.push("start healthy"); }, drain: async () => { calls.push("drain healthy"); }, stop: async () => { calls.push("stop healthy"); }, health: async () => ({ status: "healthy" }) },
      { name: "bad", start: async () => { calls.push("start bad"); }, drain: async () => { calls.push("drain bad"); throw "drain"; }, stop: async () => { calls.push("stop bad"); throw new Error("stop"); }, health: async () => { throw "health"; } },
    ], diagnostics);
    expect((await controller.readiness()).ready).toBe(false);
    await controller.start(); await controller.start();
    const readiness = await controller.readiness();
    expect(readiness).toMatchObject({ ready: false, checks: [{ status: "healthy" }, { status: "unhealthy", message: "health" }] });
    await expect(controller.drain()).rejects.toBeInstanceOf(RuntimeLifecycleError);
    await expect(controller.shutdown()).rejects.toMatchObject({ failures: [expect.objectContaining({ stage: "stop", participant: "bad" })] });
    expect(controller.phase).toBe("failed");
    expect(calls).toEqual(expect.arrayContaining(["drain bad", "drain healthy", "stop bad", "stop healthy"]));
    expect(events.length).toBeGreaterThan(2);
    const idle = createRuntimeLifecycleController("idle", []);
    await idle.drain(); await idle.shutdown(); await idle.shutdown();
    expect(idle.phase).toBe("stopped");
    let finishStart!: () => void;
    const starting = createRuntimeLifecycleController("starting", [{ name: "slow", start: () => new Promise<void>((resolve) => { finishStart = resolve; }), drain: async () => {}, stop: async () => {}, health: async () => ({ status: "healthy" }) }]);
    const startPromise = starting.start(); await Promise.resolve();
    await expect(starting.start()).rejects.toThrow("phase is starting");
    await expect(starting.drain()).rejects.toThrow("phase is starting");
    await expect(starting.shutdown()).rejects.toThrow("phase is starting");
    finishStart(); await startPromise; await starting.shutdown();
  });

  it("covers queued cancellation/deadline and invocation policy races", async () => {
    vi.useFakeTimers();
    try {
      const concurrency = createInMemoryRuntimeConcurrencyCoordinator(() => 10);
      await expect(concurrency.execute({ kind: "query", name: "q" }, 0, "reject", {}, async () => 1)).rejects.toThrow("positive integer");
      let release!: () => void;
      const active = concurrency.execute({ kind: "query", name: "q" }, 1, "wait", {}, () => new Promise<void>((resolve) => { release = resolve; }));
      await Promise.resolve();
      const alreadyCancelled = createRuntimeCancellationSource(); alreadyCancelled.cancel("before");
      await expect(concurrency.execute({ kind: "query", name: "q" }, 1, "wait", { cancellation: alreadyCancelled.signal }, async () => 1)).rejects.toMatchObject({ code: "cancelled", reason: "before" });
      await expect(concurrency.execute({ kind: "query", name: "q" }, 1, "wait", { deadlineAt: 10 }, async () => 1)).rejects.toMatchObject({ code: "deadline_exceeded" });
      const later = createRuntimeCancellationSource();
      const waiting = concurrency.execute({ kind: "query", name: "q" }, 1, "wait", { cancellation: later.signal, deadlineAt: 20 }, async () => 1);
      later.cancel("later");
      await expect(waiting).rejects.toMatchObject({ code: "cancelled", reason: "later" });
      const expires = concurrency.execute({ kind: "query", name: "q" }, 1, "wait", { deadlineAt: 15 }, async () => 1);
      const expiryAssertion = expect(expires).rejects.toMatchObject({ code: "deadline_exceeded" });
      await vi.advanceTimersByTimeAsync(5);
      await expiryAssertion;
      release(); await active;

      const executor = createRuntimeInvocationPolicyExecutor({ clock: () => 10 });
      expect(() => executor.execute({ kind: "action", name: "a" }, { deadlineMs: Number.NaN }, {}, async () => 1)).toThrow("non-negative finite");
      await expect(executor.execute({ kind: "action", name: "a" }, { idempotency: "required" }, {}, async () => 1)).rejects.toMatchObject({ code: "idempotency_required" });
      await expect(executor.execute({ kind: "action", name: "a" }, {}, { cancellation: alreadyCancelled.signal }, async () => 1)).rejects.toMatchObject({ code: "cancelled" });
      await expect(executor.execute({ kind: "action", name: "a" }, {}, { deadlineAt: 10 }, async () => 1)).rejects.toMatchObject({ code: "deadline_exceeded" });
      const cancellation = createRuntimeCancellationSource();
      const pending = executor.execute({ kind: "action", name: "a" }, { deadlineMs: 20, idempotency: "optional", maxConcurrency: 1 }, { idempotencyKey: "key", cancellation: cancellation.signal, deadlineAt: 40 }, async () => new Promise<number>(() => {}));
      cancellation.cancel("stop");
      await expect(pending).rejects.toMatchObject({ code: "cancelled" });
      const timesOut = executor.execute({ kind: "job", name: "j" }, { deadlineMs: 5 }, {}, async () => new Promise<number>(() => {}));
      const timeoutAssertion = expect(timesOut).rejects.toMatchObject({ code: "deadline_exceeded" });
      await vi.advanceTimersByTimeAsync(5);
      await timeoutAssertion;
      await expect(executor.execute({ kind: "query", name: "ok" }, {}, {}, async () => 3)).resolves.toBe(3);
      const passiveCancellation = createRuntimeCancellationSource();
      await expect(executor.execute({ kind: "query", name: "controlled" }, {}, { cancellation: passiveCancellation.signal }, async () => 4)).resolves.toBe(4);
      await expect(executor.execute({ kind: "query", name: "fail" }, { deadlineMs: 5 }, {}, async () => { throw new Error("work"); })).rejects.toThrow("work");
    } finally {
      vi.useRealTimers();
    }
  });

  it("removes checkpoints and covers missing/corrupt persistence records", async () => {
    const values = new Map<string, string>();
    const persistence = {
      read: async (key: string) => values.get(key),
      write: async (key: string, value: string) => { values.set(key, value); },
      remove: async (key: string) => { values.delete(key); },
    };
    const jsonCodec = { encode: JSON.stringify, decode: JSON.parse };
    expect(await loadRuntimeCollectionCheckpoint(persistence, "missing", jsonCodec)).toBeUndefined();
    values.set("bad", "not-json");
    await expect(loadRuntimeCollectionCheckpoint(persistence, "bad", jsonCodec, { key: "bad" })).rejects.toBeInstanceOf(RuntimeCollectionPersistenceError);
    await removeRuntimeCollectionCheckpoint(persistence, "bad", "bad");
    expect(values.has("bad")).toBe(false);
  });

  it("round-trips offset and cursor checkpoints and rejects every malformed continuation", async () => {
    const codec = { encode: (item: { id: string }) => item.id, decode: (value: unknown) => ({ id: String(value) }) };
    const values = new Map<string, string>();
    const port = { read: async (key: string) => values.get(key), write: async (key: string, value: string) => { values.set(key, value); }, remove: async () => {} };
    const cursorPages = [
      { items: null, pageInfo: { limit: 1, hasMore: false } },
      { items: [], pageInfo: { limit: 0, hasMore: false } },
      { items: [], pageInfo: { limit: 1, hasMore: "yes" } },
      { items: [], pageInfo: { limit: 1, hasMore: false, hasPrevious: "yes" } },
      { items: [], pageInfo: { limit: 1, hasMore: false, startCursor: "" } },
      { items: [], pageInfo: { limit: 1, hasMore: false, endCursor: "" } },
      { items: [], pageInfo: { limit: 1, hasMore: true } },
      { items: [], pageInfo: { limit: 1, hasMore: false, hasPrevious: true } },
    ];
    for (const result of cursorPages) {
      const invalid = createRuntimeCursorCollection({ id: "bad-cursor", pageSize: 1, load: async () => result as never });
      await expect(invalid.loadInitial()).rejects.toBeInstanceOf(RuntimePaginationError);
    }
    for (const options of [{ id: "", pageSize: 1 }, { id: "x", pageSize: 0 }, { id: "x", pageSize: 1, initialCursor: "" }]) {
      expect(() => createRuntimeCursorCollection({ ...options, load: async () => ({ items: [], pageInfo: { limit: 1, hasMore: false } }) } as never)).toThrow(RuntimePaginationError);
    }
    const offsetCheckpoint: RuntimeCollectionCheckpoint<{ id: string }> = {
      schemaVersion: 1, collectionId: "offset-restored", strategy: "offset", savedAt: 5, pageSize: 1,
      items: [{ id: "a" }], continuation: { offset: 0, limit: 1, hasMore: false },
      window: { maxRetainedItems: 1, startIndex: 0, evictedBefore: 0, evictedAfter: 0, lastEvictedCount: 0 },
      anchor: { collectionId: "offset-restored", itemIdentity: createRuntimeCollectionIdentities([{ id: "a" }])[0]!.identity, logicalIndex: 0 },
    };
    const restoredOffset = createRuntimePaginatedCollection({ id: "offset-restored", pageSize: 1, maxRetainedItems: 1, prefetchAheadItems: 1, prefetchBehindItems: 1, checkpoint: offsetCheckpoint, revalidation: { connectivity: createRuntimeMutableConnectivitySource("online"), staleAfterMs: 1, clock: () => 10, onHydrate: "never" }, load: async () => page([], 0, 1) });
    expect(restoredOffset.snapshot.loaded).toBe(true);
    await persistRuntimeCollectionCheckpoint(port, restoredOffset, codec, { key: "offset", clock: () => 10 });
    expect(await loadRuntimeCollectionCheckpoint(port, "offset-restored", codec, { key: "offset", clock: () => 10, maxAgeMs: 1 })).toMatchObject({ strategy: "offset" });

    const cursor = createRuntimeCursorCollection<{ id: string }>({ id: "cursor", pageSize: 1, maxRetainedItems: 1, load: async () => ({ items: [{ id: "a" }], pageInfo: { limit: 1, hasMore: false, hasPrevious: false, startCursor: "start", endCursor: "end" } }) });
    await cursor.loadInitial();
    cursor.setScrollAnchor({ collectionId: "cursor", itemIdentity: createRuntimeCollectionIdentities([{ id: "a" }])[0]!.identity, logicalIndex: 0 });
    await persistRuntimeCollectionCheckpoint(port, cursor, codec, { key: "cursor", clock: () => 10 });
    const loadedCursor = await loadRuntimeCollectionCheckpoint(port, "cursor", codec, { key: "cursor", clock: () => 10, maxAgeMs: 1 });
    expect(loadedCursor).toMatchObject({ strategy: "cursor" });
    if (loadedCursor?.strategy !== "cursor") throw new Error("cursor checkpoint missing");
    const restoredCursor = createRuntimeCursorCollection({
      id: "cursor", pageSize: 1, maxRetainedItems: 1, prefetchAheadItems: 1, prefetchBehindItems: 1,
      checkpoint: loadedCursor, revalidation: { connectivity: createRuntimeMutableConnectivitySource("online"), staleAfterMs: 1, clock: () => 10, onHydrate: "never" },
      load: async ({ limit }) => ({ items: [{ id: "a" }], pageInfo: { limit, hasMore: false } }),
    });
    expect(restoredCursor.snapshot).toMatchObject({ loaded: true, restorationAnchor: expect.any(Object), prefetchAheadItems: 1, prefetchBehindItems: 1 });
    restoredCursor.dispose();
    expect(() => cursor.applyOptimisticUpdate(() => [{ id: "a" }, { id: "b" }], { pending: 1, replaying: false })).toThrow("maxRetainedItems");
    expect(() => cursor.setScrollAnchor({ collectionId: "cursor", itemIdentity: "missing", logicalIndex: 0 })).toThrow("not retained");
    cursor.setScrollAnchor(undefined); cursor.dispose(); cursor.dispose();

    for (const [key, raw] of Object.entries({ scalar: "1", items: JSON.stringify({ strategy: "offset", items: null }), strategy: JSON.stringify({ schemaVersion: 1, collectionId: "x", savedAt: 1, pageSize: 1, items: [], continuation: {}, strategy: "mystery" }) })) {
      values.set(key, raw);
      await expect(loadRuntimeCollectionCheckpoint(port, "x", codec, { key })).rejects.toBeInstanceOf(RuntimeCollectionPersistenceError);
    }
    await expect(loadRuntimeCollectionCheckpoint(port, "", codec)).rejects.toThrow("requires an id");
    await expect(loadRuntimeCollectionCheckpoint(port, "x", codec, { maxAgeMs: 0 })).rejects.toThrow("maxAgeMs");
    await expect(persistRuntimeCollectionCheckpoint({ ...port, write: async () => { throw "disk"; } }, cursor, codec)).rejects.toThrow("Could not persist");
  });

  it("isolates collection observers and preserves load failures and unloaded checkpoint rules", async () => {
    for (const kind of ["offset", "cursor"] as const) {
      const connectivity = createRuntimeMutableConnectivitySource("offline");
      let rejectLoad = false;
      const options = {
        id: `${kind}-errors`, pageSize: 2, maxRetainedItems: 2,
        revalidation: { connectivity, staleAfterMs: 0, clock: () => 10, onReconnect: "always" as const },
        load: async ({ limit }: { limit: number }) => {
          if (rejectLoad) throw new Error("load failed");
          return kind === "offset"
            ? page([{ id: "a" }], 0, limit, false)
            : { items: [{ id: "a" }], pageInfo: { limit, hasMore: false } };
        },
      };
      const collection = kind === "offset" ? createRuntimePaginatedCollection(options as never) : createRuntimeCursorCollection(options as never);
      expect(() => collection.createCheckpoint()).toThrow("unloaded");
      const unsubscribe = collection.subscribe(() => { throw new Error("observer"); });
      await collection.loadInitial();
      connectivity.set("online");
      await collection.refresh();
      await collection.append();
      await collection.prepend();
      rejectLoad = true;
      await expect(collection.refresh()).rejects.toThrow("load failed");
      expect(collection.snapshot.phase).toBe("error");
      expect(() => collection.applyOptimisticUpdate(() => [{ id: "a" }, { id: "b" }, { id: "c" }], { pending: 1, replaying: false })).toThrow("maxRetainedItems");
      unsubscribe(); collection.dispose();
    }
    const offsetFromAppend = createRuntimePaginatedCollection({ id: "offset-first-append", pageSize: 1, load: async ({ offset, limit }) => page([{ id: "a" }], offset, limit, false) });
    await offsetFromAppend.append(); expect(offsetFromAppend.snapshot.lastOperation).toBe("initial"); offsetFromAppend.dispose();
    const cursorFromPrepend = createRuntimeCursorCollection({ id: "cursor-first-prepend", pageSize: 1, load: async ({ limit }) => ({ items: [{ id: "a" }], pageInfo: { limit, hasMore: false } }) });
    await cursorFromPrepend.prepend(); expect(cursorFromPrepend.snapshot.lastOperation).toBe("initial"); cursorFromPrepend.dispose();
  });

  it("rejects revalidation and retained-window checkpoint corruption before network I/O", () => {
    const load = vi.fn(async () => page([], 0, 1));
    const badConnectivity = { read: () => "unknown", subscribe: () => () => {} } as never;
    expect(() => createRuntimePaginatedCollection({ id: "x", pageSize: 1, revalidation: { connectivity: badConnectivity }, load })).toThrow("Unknown connectivity");
    const connectivity = createRuntimeMutableConnectivitySource("online");
    for (const staleAfterMs of [-1, 1.5]) {
      expect(() => createRuntimePaginatedCollection({ id: "x", pageSize: 1, revalidation: { connectivity, staleAfterMs }, load })).toThrow("staleAfterMs");
    }
    const identity = createRuntimeCollectionIdentities([{ id: "a" }])[0]!.identity;
    const valid = {
      schemaVersion: 1, collectionId: "x", strategy: "offset", savedAt: 1, pageSize: 1,
      items: [{ id: "a" }], continuation: { offset: 0, limit: 1, hasMore: false },
      window: { maxRetainedItems: 1, startIndex: 0, evictedBefore: 0, evictedAfter: 0, lastEvictedCount: 0 },
      anchor: { collectionId: "x", itemIdentity: identity, logicalIndex: 0 },
    };
    const invalid = [
      { ...valid, schemaVersion: 2 }, { ...valid, collectionId: "y" }, { ...valid, strategy: "cursor" },
      { ...valid, savedAt: -1 }, { ...valid, pageSize: 2 }, { ...valid, items: null },
      { ...valid, window: { ...valid.window, maxRetainedItems: 0 } },
      { ...valid, window: { ...valid.window, startIndex: 0.5 } },
      { ...valid, window: { ...valid.window, evictedBefore: -1 } },
      { ...valid, window: { ...valid.window, evictedAfter: -1 } },
      { ...valid, window: { ...valid.window, lastEvictedCount: -1 } },
      { ...valid, window: { ...valid.window, lastEvictedEdge: "middle" } },
      { ...valid, window: undefined },
      { ...valid, anchor: { ...valid.anchor, itemIdentity: "missing" } },
    ];
    for (const checkpoint of invalid) {
      expect(() => createRuntimePaginatedCollection({ id: "x", pageSize: 1, maxRetainedItems: 1, checkpoint: checkpoint as never, load })).toThrow();
    }
    expect(load).not.toHaveBeenCalled();
  });

  it("exercises event-pump empty events, observer failures, reconnect exhaustion, and stop idempotence", async () => {
    expect(() => createRuntimeEventPump({ open: async function* () {} }, [], async () => {})).toThrow(TypeError);
    const errors: unknown[] = [];
    let attempts = 0;
    const pump = createRuntimeEventPump({
      open: async function* () { attempts += 1; throw new Error("offline"); },
    }, ["Changed"], async () => {}, {
      maxReconnectAttempts: 1,
      wait: async () => {},
      onError: (error) => { errors.push(error); throw new Error("observer"); },
    });
    pump.start(); pump.start();
    await pump.completion();
    expect(pump.snapshot.phase).toBe("failed");
    expect(attempts).toBe(2);
    expect(errors).toHaveLength(2);
    expect(await pump.health()).toMatchObject({ status: "unhealthy" });
    await pump.stop(); await pump.stop();
  });

  it("bridges query-cache data reactively without notifying for the initial subscription", async () => {
    const cache = createRuntimeQueryCache({ defaultStaleTimeMs: 10 });
    const value = createRuntimeQueryCacheDataValue<number>(cache, "Read", { id: 1 });
    expect(value.read()).toBeUndefined();
    const listener = vi.fn();
    const unsubscribe = value.subscribe(listener);
    await cache.read("Read", { id: 1 }, async () => 3);
    expect(value.read()).toBe(3);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    for (const input of [Number.NaN, Infinity, undefined, () => {}, new Date()]) {
      expect(() => runtimeQueryCacheKey("Read", input)).toThrow(TypeError);
    }
    let reads = 0;
    const getter = Object.defineProperty({}, "secret", { enumerable: true, get() { reads += 1; return "leak"; } });
    expect(() => runtimeQueryCacheKey("Read", getter)).toThrow(TypeError);
    const hidden = [1]; Object.defineProperty(hidden, "00", { enumerable: true, value: 2 });
    expect(() => runtimeQueryCacheKey("Read", hidden)).toThrow(TypeError);
    const cyclic: unknown[] = []; cyclic.push(cyclic);
    const accessor: unknown[] = []; Object.defineProperty(accessor, "0", { enumerable: true, get: () => 1 }); Object.defineProperty(accessor, "length", { value: 1 });
    const symbolic = [1]; Object.defineProperty(symbolic, Symbol("extra"), { value: 2 });
    class DerivedArray extends Array<unknown> {}
    for (const hostile of [cyclic, accessor, symbolic, new DerivedArray(1), new Proxy([], { getOwnPropertyDescriptor() { throw new Error("trap"); } }), new Proxy({}, { getPrototypeOf() { throw new Error("trap"); } })]) {
      expect(() => runtimeQueryCacheKey("Read", hostile)).toThrow(TypeError);
    }
    expect(reads).toBe(0);
    expect(() => createRuntimeQueryCache({ defaultStaleTimeMs: -1 })).toThrow(RangeError);
    await cache.invalidateKey("missing", {});
    const optimistic = createRuntimeQueryCache({ now: () => 5 });
    const transaction = optimistic.beginOptimisticTransaction();
    transaction.update<number>("Missing", {}, () => 1);
    expect(optimistic.peek<number>("Missing", {}).data).toBe(1);
    transaction.rollback(); transaction.rollback();
    expect(optimistic.peek<number>("Missing", {}).data).toBeUndefined();
  });

  it("evaluates the reactive view-model expression algebra and observer isolation", () => {
    const literal = (value: unknown) => ({ kind: "literal", value });
    const path = (root: string, ...segments: string[]) => ({ kind: "path", root, segments, target: { kind: "builtin", name: root } });
    const binary = (operator: string, left: unknown, right: unknown) => ({ kind: "binary", operator, left, right });
    const expressions = [
      path("rows", "amount"), path("missing", "x"), { kind: "unary", operator: "not", operand: literal(false) }, { kind: "unary", operator: "negative", operand: literal(2) },
      binary("and", literal(true), literal(false)), binary("or", literal(false), literal(true)),
      ...["==", "!=", "<", "<=", ">", ">=", "contains", "has", "append", "+", "-", "*", "/"].map((operator) => binary(operator, operator === "has" ? literal([1, 2]) : operator === "append" ? literal([1]) : literal(2), operator === "append" ? literal([2]) : literal(2))),
      binary("has", literal({ present: true }), literal("present")), binary("has", literal(null), literal("x")), binary("append", literal("a"), literal("b")), binary("+", literal("a"), literal("b")),
      ...["+", "-", "*", "/"].map((operator) => binary(operator, literal([2, 4]), literal(2))),
      ...["count", "sum", "average", "minimum", "maximum"].map((aggregate) => ({ kind: "aggregate", function: aggregate, operand: literal([1, 2]) })),
      { kind: "aggregate", function: "sum", operand: literal([]) },
      { kind: "conditional", condition: literal(true), whenTrue: literal("yes"), whenFalse: literal("no") },
      { kind: "object", fields: [{ name: "x", value: literal(1) }] }, { kind: "list", items: [literal(1)] },
      { kind: "call", callee: { name: "double" }, arguments: [literal(2)] },
    ];
    const semantics = {
      presentation: { recipe: "text", variant: "body", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: ["content.foreground"] },
      accessibility: { role: "text", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
    };
    const root = createRuntimeMutableReactiveValue([{ id: "a", amount: 2 }, null, { id: "b", amount: 4 }]);
    const tree = expressions.map((value) => ({ kind: "text", value: { value, dependencies: [] }, ...semantics }));
    const model = createRuntimeReactiveViewModel(tree as never, { roots: { rows: root, missing: null }, functions: { double: (value) => Number(value) * 2 } });
    expect(model.snapshot.tree).toHaveLength(expressions.length);
    let initialNotification = true;
    const observer = vi.fn(() => { if (initialNotification) { initialNotification = false; return; } throw new Error("observer"); });
    const unsubscribe = model.subscribe(observer);
    root.set([{ id: "a", amount: 3 }]);
    expect(observer).toHaveBeenCalled();
    unsubscribe(); model.dispose(); model.dispose();
    root.set([]);

    expect(() => createRuntimeReactiveViewModel([{ kind: "text", value: { value: binary("+", literal([1]), literal([1, 2])), dependencies: [] }, ...semantics }] as never, { roots: {} })).toThrow("equal length");
    expect(() => createRuntimeReactiveViewModel([{ kind: "text", value: { value: { kind: "call", callee: { name: "missing" }, arguments: [] }, dependencies: [] }, ...semantics }] as never, { roots: {} })).toThrow("Unknown interface function");
  });

  it("renders navigation, lookup forms, fallback and supplied component slots", async () => {
    const resolved = (value: unknown) => ({ value: { kind: "literal", value }, dependencies: [] });
    const semantics = {
      presentation: { recipe: "control", variant: "default", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "group", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
    };
    const text = (value: string) => ({ kind: "text", value: resolved(value), ...semantics });
    const component = (componentId: string) => ({
      kind: "component", instanceId: `instance.${componentId}`, componentId, component: componentId,
      props: [{ name: "title", value: resolved("Title") }], slots: [{ name: "body", children: [text("supplied")] }],
      children: [text("child")], variants: ["compact"], ...semantics,
    });
    const tree = [
      { kind: "control", label: "Open", handler: { kind: "navigation", route: "detail", arguments: [{ name: "id", value: resolved(1) }] }, ...semantics },
      { kind: "image", source: resolved(null), alt: resolved(undefined), fit: "contain", ...semantics },
      { kind: "image", styleId: "hero", source: resolved("/hero.png"), alt: resolved("Hero"), width: 320, height: 180, aspectRatio: 16 / 9, fit: "cover", ...semantics },
      { kind: "form", formId: "form", actionId: "action", action: "Save", fields: [{ name: "owner", label: "Owner", input: "lookup", required: true, options: [], lookup: { source: resolved([{ id: "1", first: "Ada", last: "Lovelace" }, null, { id: "", first: "Ignored" }]), valueField: "id", displayFields: ["first", "last"], searchFields: ["first", "last"] } }], submitLabel: "Save", ...semantics },
      { kind: "form", formId: "detailed", title: "Details", actionId: "action", action: "Save", fields: [{ name: "amount", label: "Amount", input: "money", required: false, currency: "USD", upload: { mediaTypes: ["image/png"], maxBytes: 10 }, placeholder: "0", options: [] }], submitLabel: "Save", ...semantics },
      { kind: "conditional", condition: resolved(false), branches: [[text("true")], [text("false")]], ...semantics },
      { kind: "repeat", item: "item", source: resolved("not-a-list"), body: [text("unused")], ...semantics },
      component("missing"), component("known"),
      { kind: "slot", name: "absent", fallback: [text("fallback")], ...semantics },
    ];
    const model = createRuntimeReactiveViewModel(tree as never, {
      roots: {}, components: { known: [{ kind: "slot", name: "body", fallback: [text("fallback")], ...semantics }] as never },
    });
    expect(model.snapshot.tree).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "button", handler: { kind: "navigate", route: "detail", arguments: { id: 1 } } }),
      expect.objectContaining({ kind: "image", source: "", alt: "" }),
      expect.objectContaining({ kind: "image", source: "/hero.png", width: 320, height: 180, aspectRatio: 16 / 9 }),
      expect.objectContaining({ kind: "form", fields: [expect.objectContaining({ choices: [{ value: "1", label: "Ada · Lovelace", searchText: "ada lovelace" }] })] }),
      expect.objectContaining({ kind: "form", title: "Details", fields: [expect.objectContaining({ currency: "USD", placeholder: "0" })] }),
      expect.objectContaining({ kind: "conditional", condition: false, children: [expect.objectContaining({ kind: "text", value: "false" })] }),
      expect.objectContaining({ kind: "repeat", items: [] }),
      expect.objectContaining({ kind: "componentInstance", componentId: "missing", slots: expect.any(Array) }),
      expect.objectContaining({ kind: "componentInstance", componentId: "known", children: expect.any(Array) }),
    ]));
    await expect(model.invokeCollection("missing", "refresh")).rejects.toThrow("Unknown paginated collection");
    expect(() => model.setCollectionScrollAnchor("missing", undefined)).toThrow("Unknown incremental collection");
    model.dispose();
    const duplicate = createRuntimePaginatedCollection({ id: "duplicate", pageSize: 1, load: async () => page([], 0, 1) });
    expect(() => createRuntimeReactiveViewModel([], { roots: { one: duplicate, two: duplicate } })).toThrow("Duplicate incremental collection");
    duplicate.dispose();
  });

  it("binds every action-state member and rejects incomplete action metadata", () => {
    const semantics = {
      presentation: { recipe: "text", variant: "body", tone: "neutral", emphasis: "regular", density: "comfortable", tokenRoles: [] },
      accessibility: { role: "text", live: "off", focus: "none", hidden: false }, interaction: { focusable: false, operable: false },
    };
    const actionText = (member: string, dependencies: unknown[] = [{ kind: "actionState", actionId: "action.save", action: "Save", member }]) => ({
      kind: "text", value: { value: { kind: "call", callee: { name: `actionState.Save.${member}` }, arguments: [{ kind: "literal", value: { member } }] }, dependencies }, ...semantics,
    });
    const actionState = {
      peek: (_action: string, input: { member: string }) => ({
        status: input.member === "pending" ? "pending" : input.member === "error" ? "error" : "success",
        pendingCount: 2, error: input.member === "error" ? "failure" : undefined,
      }),
      subscribe: (_action: string, _input: unknown, listener: () => void) => { listener(); return () => {}; },
    } as never;
    const model = createRuntimeReactiveViewModel(["pending", "pendingCount", "status", "error"].map((member) => actionText(member)) as never, {
      roots: {}, actionState, errorMessage: (error) => `custom:${String(error)}`,
    });
    expect(model.snapshot.tree.map((node) => node.kind === "text" ? node.value : undefined)).toEqual([true, 2, "success", "custom:failure"]);
    model.dispose();
    expect(() => createRuntimeReactiveViewModel([actionText("pending")] as never, { roots: {} })).toThrow("requires an action state store");
    expect(() => createRuntimeReactiveViewModel([actionText("pending", [])] as never, { roots: {}, actionState })).toThrow("missing UI binding metadata");
    expect(() => createRuntimeReactiveViewModel([actionText("unknown")] as never, { roots: {}, actionState })).toThrow("Unknown action-state member");
  });

  it("runs successful event streams and validates reconnect/abort boundaries", async () => {
    expect(() => createRuntimeEventPump({ open: async function* () {} }, [""], async () => {})).toThrow("non-empty");
    for (const maxReconnectAttempts of [-1, 1.5]) {
      expect(() => createRuntimeEventPump({ open: async function* () {} }, ["x"], async () => {}, { maxReconnectAttempts })).toThrow(RangeError);
    }
    const handled: string[] = [];
    let opens = 0;
    const pump = createRuntimeEventPump({
      open: async function* ({ cursor, signal }) {
        opens += 1;
        if (opens === 1) { yield { name: "Changed", payload: {}, cursor: "one" }; return; }
        expect(cursor).toBe("one");
        yield { name: "Changed", payload: {}, cursor: "two" };
        await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
      },
    }, ["Changed", "Changed"], async (event) => { handled.push(event.cursor!); }, { wait: async () => {}, maxReconnectAttempts: 2 });
    const snapshots: string[] = [];
    const unsubscribe = pump.subscribe((snapshot) => { snapshots.push(snapshot.phase); if (snapshot.phase === "connected") throw new Error("observer"); });
    expect((await pump.health()).status).toBe("degraded");
    pump.start();
    for (let count = 0; count < 20 && handled.length < 2; count += 1) await Promise.resolve();
    expect(handled).toEqual(["one", "two"]);
    expect((await pump.health()).status).toBe("healthy");
    await pump.stop();
    expect(pump.snapshot).toMatchObject({ phase: "stopped", cursor: "two" });
    unsubscribe();

    const invalidDelay = createRuntimeEventPump({ open: async function* () { throw new Error("down"); } }, ["x"], async () => {}, { reconnectDelayMs: () => Number.NaN });
    invalidDelay.start(); await invalidDelay.completion();
    expect(invalidDelay.snapshot.error).toBeInstanceOf(RangeError);
    const waitFailure = createRuntimeEventPump({ open: async function* () { throw new Error("down"); } }, ["x"], async () => {}, { wait: async () => { throw "wait"; } });
    waitFailure.start(); await waitFailure.completion();
    expect(waitFailure.snapshot).toMatchObject({ phase: "failed", error: "wait" });
    const neverStarted = createRuntimeEventPump({ open: async function* () {} }, ["x"], async () => {});
    await neverStarted.stop();
    expect(neverStarted.snapshot.phase).toBe("stopped");

    const defaultWait = createRuntimeEventPump({ open: async function* () { throw new Error("retry"); } }, ["x"], async () => {});
    defaultWait.start();
    for (let count = 0; count < 20 && defaultWait.snapshot.phase !== "retrying"; count += 1) await Promise.resolve();
    expect(defaultWait.snapshot.phase).toBe("retrying");
    expect(await defaultWait.health()).toMatchObject({ status: "degraded", message: "Event pump is reconnecting" });
    await defaultWait.stop();
    expect(defaultWait.snapshot.phase).toBe("stopped");
  });

  it("rejects malformed mutation queue policies and checkpoint dependency graphs", async () => {
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const persistence = { read: async () => undefined, write: async () => {}, remove: async () => {} };
    const collection = createRuntimePaginatedCollection<{ id: string }>({
      id: "queue-validation", pageSize: 1, load: async () => page([{ id: "base" }], 0, 1),
    });
    await collection.loadInitial();
    const base = {
      collection, connectivity, persistence,
      codec: { encode: (value: { id: string }) => value, decode: (value: unknown) => value as { id: string } },
      policy: { apply: (items: readonly { id: string }[], command: { id: string }) => [...items, command] },
      execute: async (command: { id: string }) => command,
      autoReplay: false,
    };
    const invalidPolicies = [
      { retryPolicy: { maxAttempts: 0, delayMs: () => 0, scheduler: { schedule: () => ({ cancel() {} }) } } },
      { batch: { maxSize: 0, execute: async () => ({ acknowledgements: [] }) } },
      { batch: { maxSize: 1, execute: async () => ({ acknowledgements: [] }) }, partition: { key: () => "p", maxConcurrent: 0 } },
      { partition: { key: () => "p", maxConcurrent: 1 } },
      { admission: { maxPending: 0 } },
      { admission: { maxPending: 1, maxPendingPerPartition: 1 } },
      { admission: { maxPending: 1, fairness: "round-robin" } },
    ];
    for (const invalid of invalidPolicies) {
      expect(() => createRuntimeCollectionMutationQueue({ ...base, ...invalid } as never)).toThrow(RuntimeCollectionMutationQueueError);
    }
    const checkpointBase = { schemaVersion: 1 as const, collectionId: "queue-validation", savedAt: 1, entries: [] as Array<Record<string, unknown>> };
    const invalidCheckpoints = [
      { ...checkpointBase, schemaVersion: 2 },
      { ...checkpointBase, savedAt: -1 },
      { ...checkpointBase, entries: [{ id: "", command: { id: "a" }, enqueuedAt: 1, attempts: 0 }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: -1 }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, resolution: "bad" }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, retryAt: -1 }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, compactedCount: 0 }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, partition: "" }] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, dependsOn: ["a"] }] },
      { ...checkpointBase, entries: [
        { id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0, dependsOn: ["b"] },
        { id: "b", command: { id: "b" }, enqueuedAt: 1, attempts: 0, dependsOn: ["a"] },
      ] },
      { ...checkpointBase, entries: [{ id: "a", command: { id: "a" }, enqueuedAt: 1, attempts: 0 }, { id: "a", command: { id: "b" }, enqueuedAt: 1, attempts: 0 }] },
      { ...checkpointBase, deadLetters: [{ entry: { id: "d", command: { id: "d" }, enqueuedAt: 1, attempts: 0 }, reason: "bad", failedAt: 1 }] },
    ];
    for (const checkpoint of invalidCheckpoints) {
      expect(() => createRuntimeCollectionMutationQueue({ ...base, checkpoint } as never)).toThrow(RuntimeCollectionMutationQueueError);
    }
    collection.dispose();
  });

  it("covers mutation admission, maintenance, drain, retry, disposal, and checkpoint decoding", async () => {
    type Command = { id: string; partition: string };
    const connectivity = createRuntimeMutableConnectivitySource("offline");
    const values = new Map<string, string>();
    const persistence = {
      read: async (key: string) => values.get(key),
      write: async (key: string, value: string) => { values.set(key, value); },
      remove: async (key: string) => { values.delete(key); },
    };
    const collection = createRuntimePaginatedCollection<Command>({
      id: "queue-modes", pageSize: 1, maxRetainedItems: 10,
      load: async () => page([], 0, 1),
    });
    await collection.loadInitial();
    let next = 0;
    const queue = createRuntimeCollectionMutationQueue<Command, Command, Command>({
      collection, connectivity, persistence,
      codec: { encode: (value) => value, decode: (value) => value as Command },
      id: () => `m${++next}`, clock: () => next,
      autoReplay: false,
      admission: { maxPending: 2, maxPendingPerPartition: 1, fairness: "round-robin" },
      batch: { maxSize: 2, key: (command) => command.partition, execute: async () => ({ acknowledgements: [] }) },
      partition: { key: (command) => command.partition, maxConcurrent: 1 },
      policy: {
        apply: (items, command) => [...items, command],
        rollback: (items, command) => items.filter((item) => item.id !== command.id),
      },
      execute: async (command) => command,
    });
    const first = await queue.enqueue({ id: "a", partition: "one" });
    expect(queue.snapshot).toMatchObject({ pending: 1, admissionAvailable: 1, saturatedPartitions: 1 });
    await expect(queue.enqueue({ id: "b", partition: "one" })).rejects.toBeInstanceOf(RuntimeCollectionMutationAdmissionError);
    await queue.enqueue({ id: "c", partition: "two" });
    await expect(queue.enqueue({ id: "d", partition: "three" })).rejects.toMatchObject({ scope: "queue" });
    await expect(queue.enqueue({ id: "x", partition: "x" }, { dependsOn: ["missing"] })).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);
    queue.pauseAdmission();
    expect(queue.mode).toBe("admission-paused");
    await expect(queue.enqueue({ id: "x", partition: "x" })).rejects.toBeInstanceOf(RuntimeCollectionMutationOperationalError);
    await queue.pauseReplay();
    expect(queue.mode).toBe("maintenance");
    await queue.enterMaintenance();
    const drained = await queue.drain();
    expect(drained).toMatchObject({ complete: false, pending: 2 });
    queue.resume();
    expect(queue.mode).toBe("running");
    await expect(queue.retry("missing")).resolves.toBeUndefined();
    await expect(queue.discard(first.id)).rejects.toBeInstanceOf(RuntimeCollectionMutationQueueError);
    const checkpoint = queue.createCheckpoint();
    expect(checkpoint.entries).toHaveLength(2);
    const loaded = await loadRuntimeCollectionMutationCheckpoint(persistence, "queue-modes", {
      encode: (value: Command) => value, decode: (value) => value as Command,
    });
    expect(loaded?.entries).toHaveLength(2);
    queue.dispose(); queue.dispose();
    expect(() => queue.pauseAdmission()).toThrow(RuntimeCollectionMutationOperationalError);
    await expect(queue.pauseReplay()).rejects.toBeInstanceOf(RuntimeCollectionMutationOperationalError);
    await expect(queue.drain()).rejects.toBeInstanceOf(RuntimeCollectionMutationOperationalError);
    expect(() => queue.resume()).toThrow(RuntimeCollectionMutationOperationalError);
    await expect(queue.enqueue({ id: "z", partition: "z" })).rejects.toThrow("disposed");
    collection.dispose();
  });
});
