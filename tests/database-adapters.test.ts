import { DatabaseSync } from "node:sqlite";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { evaluateSlopmissleFunction } from "@slopmissle/runtime";
import { lowerToRelational, parseDatabasePlanManifest, serializeDatabasePlanManifest } from "@slopmissle/relational";
import { createSqliteDatabaseAdapter, createSqliteDatabasePlan, emitSqlite, emitSqliteDatabaseBootstrap } from "@slopmissle/sqlite";
import { createPostgresDatabaseAdapter, createPostgresDatabasePlan, emitPostgres, emitPostgresDatabaseBootstrap, type PostgresQueryClient } from "@slopmissle/postgres";
import { postgresOutboxSchema } from "@slopmissle/outbox-postgres";
import { createSqliteOutboxAdapter, sqliteOutboxSchema } from "@slopmissle/outbox-sqlite";

const databaseSource = `app DatabaseExecution
entity Purchase { code: string required }
type PurchaseReference = reference<Purchase>
entity PurchaseItem {
  price: decimal required
  quantity: integer required
}
entity PurchaseLink {
  purchase: reference<Purchase> required
  note: string required
}
event PriceChanged { itemId: string required price: decimal required }
extern handler ProjectPrice(itemId: string, price: decimal): boolean
job ProjectPriceChange { handler ProjectPrice retries 1 backoff fixed }
workflow ProjectPriceChanges { on PriceChanged steps ProjectPriceChange failure halt }
relation PurchaseHasItems {
  from Purchase
  to PurchaseItem
  as items
  inverse purchase
  cardinality oneToMany
}
persistence Store {
  stores Purchase, PurchaseItem, PurchaseLink
  consistency transactional
}
outbox DurableEvents { using Store retries 4 backoff exponential }
function CalculateTotal(items: list<reference<PurchaseItem>>): decimal {
  return sum(items.price * items.quantity)
}
function Double(value: decimal): decimal { return value * 2 }
extern function Normalize(value: string): string purity pure determinism deterministic
extern function BuildSummary(value: string): object { normalized: string } purity pure determinism deterministic
query PurchaseTotals(\`threshold\`: decimal): many<object { code: string total: decimal normalized: string }> {
  from Purchase as purchase
  where CalculateTotal(purchase.items) >= \`threshold\`
  order by purchase.code ascending
  select {
    code: purchase.code
    total: CalculateTotal(purchase.items)
    normalized: Normalize(purchase.code)
  }
}
query PurchasePage(limit: integer, offset: integer): page<object { code: string }> {
  from Purchase as purchase
  order by purchase.code ascending
  limit limit
  offset offset
  select { code: purchase.code }
}
query PurchaseByCode(code: string): one<object { code: string }> {
  from Purchase as purchase
  where purchase.code == code
  select { code: purchase.code }
}
query PurchaseByReference(selected: reference<Purchase>): one<object { code: string }> {
  from PurchaseLink as link
  where link.purchase == selected
  select { code: link.note }
}
query PurchaseByNamedReference(selected: PurchaseReference): one<object { code: string }> {
  from PurchaseLink as link
  where link.purchase == selected
  select { code: link.note }
}
mutation Reprice(id: string, price: decimal): decimal {
  transaction {
    update PurchaseItem by id { price: price }
    assert price > 0 message "Price must be positive"
    return Double(price)
  }
}
mutation AddItem(price: decimal, quantity: integer): string {
  transaction {
    let item = create PurchaseItem { price: price quantity: quantity }
    return item.id
  }
}
mutation NormalizeItem(value: string): string {
  transaction {
    let summary = BuildSummary(value)
    return summary.normalized
  }
}
mutation RemoveItem(id: string) {
  transaction { delete PurchaseItem by id }
}
mutation LinkByReference(selected: reference<Purchase>, note: string): string {
  transaction {
    let link = create PurchaseLink { purchase: selected note: note }
    return link.id
  }
}
mutation LinkByNamedReference(selected: PurchaseReference, note: string): string {
  transaction {
    let link = create PurchaseLink { purchase: selected note: note }
    return link.id
  }
}
mutation NotifyPrice(itemId: string, price: decimal): decimal {
  transaction {
    emit PriceChanged { itemId: itemId price: price }
    return price
  }
}
mutation RejectPrice(itemId: string, price: decimal) {
  transaction {
    emit PriceChanged { itemId: itemId price: price }
    assert false message "Rejected price"
  }
}
mutation RenamePurchase {
  update Purchase by id
  input id: string required
  input code: string required
  set code from code
}`;

describe("database query plans and adapters", () => {
  it("executes typed queries, externs, cardinality, pagination, CRUD, and transactional mutations in SQLite", async () => {
    const application = compile(databaseSource);
    const relational = lowerToRelational(application);
    const database = new DatabaseSync(":memory:");
    database.function("slopmissle_normalize", { deterministic: true }, (value) => String(value).toLowerCase());
    database.function("slopmissle_build_summary", { deterministic: true }, (value) => JSON.stringify({ normalized: String(value).toLowerCase() }));
    database.exec(emitSqlite(relational));
    database.exec(sqliteOutboxSchema);
    const externs = new Map([
      ["extern-function.normalize", { sqlName: "slopmissle_normalize", purity: "pure" as const, determinism: "deterministic" as const }],
      ["extern-function.build-summary", { sqlName: "slopmissle_build_summary", purity: "pure" as const, determinism: "deterministic" as const }],
    ]);
    const plan = createSqliteDatabasePlan(application, relational, "persistence.store", externs);
    expect(() => createSqliteDatabasePlan(application, relational, "persistence.store", new Map([[
      "extern-function.normalize",
      { sqlName: "slopmissle_normalize", purity: "readonly" as const, determinism: "deterministic" as const },
    ]]))).toThrow("effects for Normalize do not match");
    expect(parseDatabasePlanManifest(JSON.parse(serializeDatabasePlanManifest(plan)))).toEqual(plan);
    expect(plan.queries.find((query) => query.name === "PurchaseTotals")).toMatchObject({
      sourceQueryId: "query.purchase-totals",
      parameters: [{ name: "threshold", index: 1 }],
      dependencies: expect.arrayContaining(["entity.purchase", "function.calculate-total"]),
    });
    expect(plan.queries.filter((query) => query.name === "PurchaseByReference" || query.name === "PurchaseByNamedReference")
      .map((query) => query.parameters[0]?.codec)).toEqual([
      { kind: "scalar", type: "string" },
      { kind: "scalar", type: "string" },
    ]);
    expect(plan.mutations.filter((mutation) => mutation.name === "LinkByReference" || mutation.name === "LinkByNamedReference")
      .map((mutation) => mutation.inputs[0]?.codec)).toEqual([
      { kind: "scalar", type: "string" },
      { kind: "scalar", type: "string" },
    ]);
    expect(plan.mutations.find((mutation) => mutation.name === "Reprice")?.steps.map((step) => step.kind)).toEqual([
      "sql",
      "assert",
      "return",
    ]);
    expect(plan.mutations.find((mutation) => mutation.name === "NotifyPrice")?.steps.map((step) => step.kind)).toEqual(["outbox", "return"]);
    expect(plan.mutations.find((mutation) => mutation.name === "AddItem")?.steps[0]).toMatchObject({
      kind: "sql",
      assign: "item",
      resultShape: "row",
      resultCodec: { kind: "object" },
    });
    expect(plan.mutations.find((mutation) => mutation.name === "NormalizeItem")?.steps[0]).toMatchObject({
      kind: "sql",
      assign: "summary",
      resultShape: "value",
      resultCodec: { kind: "object" },
    });

    const queryEvents: Array<{ statement: string; durationMs: number; rowCount?: number; error?: string }> = [];
    const adapter = createSqliteDatabaseAdapter({ client: database, plan, onQuery: (event) => queryEvents.push(event) });
    await expect(adapter.verifySchema()).resolves.toBeUndefined();
    await expect(adapter.health()).resolves.toEqual({ status: "healthy" });
    expect(emitSqliteDatabaseBootstrap(plan)).toContain("await persistence.verifySchema()");
    expect(emitSqliteDatabaseBootstrap(plan)).toContain("createSqliteOutboxAdapter");
    const purchaseA = await adapter.create<{ id: string; code: string }>("Purchase", { code: "ALPHA" });
    await adapter.create("Purchase", { code: "BETA" });
    const firstItem = await adapter.create<{ id: string }>("PurchaseItem", { price: 10, quantity: 2 });
    const secondItem = await adapter.create<{ id: string }>("PurchaseItem", { price: 2.5, quantity: 2 });
    database.prepare("update purchase_item set purchase_id = ?1 where id in (?2, ?3)").run(purchaseA.id, firstItem.id, secondItem.id);

    const expectedTotal = evaluateSlopmissleFunction(application, "CalculateTotal", {
      items: [{ price: 10, quantity: 2 }, { price: 2.5, quantity: 2 }],
    });
    await expect(adapter.query({ query: "PurchaseTotals", descriptor: null, parameters: { threshold: 1 } })).resolves.toEqual([
      { code: "ALPHA", total: expectedTotal, normalized: "alpha" },
    ]);
    expect(queryEvents.at(-1)).toMatchObject({ statement: "slopmissle_sqlite_query_purchase_totals", rowCount: 1 });
    expect(queryEvents.at(-1)).not.toHaveProperty("parameters");
    await expect(adapter.query({ query: "PurchasePage", descriptor: null, parameters: { limit: 1, offset: 0 } })).resolves.toEqual({
      items: [{ code: "ALPHA" }],
      pageInfo: { limit: 1, offset: 0, hasMore: true },
    });
    await expect(adapter.query({ query: "PurchaseByCode", descriptor: null, parameters: { code: "missing" } })).rejects.toThrow("expected exactly one row");

    await expect(adapter.executeMutation("Reprice", { id: firstItem.id, price: 4 })).resolves.toBe(8);
    expect(database.prepare("select price from purchase_item where id = ?1").get(firstItem.id)?.price).toBe(4);
    await expect(adapter.executeMutation("Reprice", { id: firstItem.id, price: -1 })).rejects.toThrow("Price must be positive");
    expect(database.prepare("select price from purchase_item where id = ?1").get(firstItem.id)?.price).toBe(4);
    const createdItemId = await adapter.executeMutation<string>("AddItem", { price: 3, quantity: 4 });
    expect(database.prepare("select price, quantity from purchase_item where id = ?1").get(createdItemId)).toMatchObject({ price: 3, quantity: 4 });
    await expect(adapter.executeMutation("NormalizeItem", { value: "MIXED" })).resolves.toBe("mixed");
    await adapter.executeMutation("RemoveItem", { id: createdItemId });
    expect(database.prepare("select id from purchase_item where id = ?1").get(createdItemId)).toBeUndefined();
    await adapter.executeMutation("LinkByReference", { selected: purchaseA.id, note: "DIRECT-REF" });
    await expect(adapter.query({ query: "PurchaseByReference", descriptor: null, parameters: { selected: purchaseA.id } })).resolves.toEqual({ code: "DIRECT-REF" });
    database.prepare("delete from purchase_link").run();
    await adapter.executeMutation("LinkByNamedReference", { selected: purchaseA.id, note: "NAMED-REF" });
    await expect(adapter.query({ query: "PurchaseByNamedReference", descriptor: null, parameters: { selected: purchaseA.id } })).resolves.toEqual({ code: "NAMED-REF" });
    await expect(adapter.query({ query: "PurchaseByReference", descriptor: null, parameters: { selected: { id: purchaseA.id } } })).rejects.toThrow("must be a string");
    await expect(adapter.executeMutation("LinkByReference", { selected: { id: purchaseA.id }, note: "INVALID" })).rejects.toThrow("must be a string");
    await expect(adapter.executeMutation("LinkByReference", { note: "MISSING" })).rejects.toThrow("Missing mutation input value selected");
    await expect(adapter.executeMutation("LinkByReference", { selected: purchaseA.id, note: "UNKNOWN", extra: true })).rejects.toThrow("received unknown input extra");
    await expect(adapter.executeMutation("NotifyPrice", { itemId: firstItem.id, price: 9 })).resolves.toBe(9);
    const pendingEvent = database.prepare("select id, event_name, payload, status from slopmissle_outbox_events").get()!;
    expect(pendingEvent).toMatchObject({ event_name: "PriceChanged", status: "pending" });
    expect(database.prepare("select max_attempts from slopmissle_outbox_events where id = ?1").get(String(pendingEvent.id))).toMatchObject({ max_attempts: 5 });
    expect(JSON.parse(String(pendingEvent.payload))).toEqual({ itemId: firstItem.id, price: 9 });
    await expect(adapter.executeMutation("RejectPrice", { itemId: firstItem.id, price: 10 })).rejects.toThrow("Rejected price");
    expect(database.prepare("select count(*) as count from slopmissle_outbox_events").get()?.count).toBe(1);
    const delivered: string[] = [];
    const outbox = await createSqliteOutboxAdapter({ client: database, initializeSchema: false, pollIntervalMs: 60_000 });
    outbox.register(["PriceChanged"], async (event) => { delivered.push(`${event.event}:${String((event.payload as { price: number }).price)}`); });
    await outbox.start();
    await outbox.drain();
    expect(delivered).toEqual(["PriceChanged:9"]);
    expect(database.prepare("select status, attempts from slopmissle_outbox_events where id = ?1").get(String(pendingEvent.id))).toMatchObject({ status: "succeeded", attempts: 1 });
    await outbox.close();

    await expect(adapter.update("Purchase", purchaseA.id, { code: "ALPHA-2" })).resolves.toMatchObject({ code: "ALPHA-2" });
    await adapter.executeMutation("RenamePurchase", { id: purchaseA.id, code: "ALPHA-3" });
    expect(database.prepare("select code from purchase where id = ?1").get(purchaseA.id)?.code).toBe("ALPHA-3");
    await adapter.delete("PurchaseItem", secondItem.id);
    expect(database.prepare("select count(*) as count from purchase_item").get()?.count).toBe(1);
    database.prepare("update slopmissle_app_schema_metadata set fingerprint = '0000000000000000' where id = 'application'").run();
    await expect(adapter.health()).resolves.toMatchObject({ status: "unhealthy", error: expect.stringContaining("fingerprint mismatch") });
    database.close();
  });

  it("lowers resource, principal, and related-resource authorization into SQLite", async () => {
    const application = compile(`app Publishing
entity Post { headline: string required ownerId: string required published: boolean required }
entity Comment { postId: string required body: string required }
identity User { claim roles: string many }
capability ModeratePosts
role Moderator { grants ModeratePosts }
relationship PostOwner { resource Post subject principal User field ownerId cardinality one mutability transferable }
relationship CommentPost { resource Comment subject resource Post field postId cardinality one mutability immutable }
permission ViewPost on Post { allow when resource.published == true allow relationship PostOwner allow role Moderator }
permission ViewComment on Comment { allow related CommentPost permission ViewPost }
query Comments: many<object { postId: string body: string }> { from Comment as comment select { postId: comment.postId body: comment.body } }
authorization VisibleComments { operation Comments permission ViewComment collection Comment }
persistence Store { stores Post, Comment consistency transactional }
`);
    const relational = lowerToRelational(application);
    const database = new DatabaseSync(":memory:");
    database.exec(emitSqlite(relational));
    const plan = createSqliteDatabasePlan(application, relational, "persistence.store");
    const query = plan.queries.find((candidate) => candidate.name === "Comments")!;
    expect(query.authorization?.relationships).toContainEqual(expect.objectContaining({ targetTable: "post", fieldName: "postId" }));
    const adapter = createSqliteDatabaseAdapter({ client: database, plan });
    await adapter.create("Post", { id: "public", headline: "Public", ownerId: "other", published: true });
    await adapter.create("Post", { id: "owned", headline: "Owned", ownerId: "reader", published: false });
    await adapter.create("Post", { id: "hidden", headline: "Hidden", ownerId: "other", published: false });
    await adapter.create("Comment", { postId: "public", body: "visible-public" });
    await adapter.create("Comment", { postId: "owned", body: "visible-owned" });
    await adapter.create("Comment", { postId: "hidden", body: "hidden" });
    await expect(adapter.query({
      query: "Comments",
      descriptor: null,
      parameters: {},
      authorization: { principal: { id: "reader", roles: [] }, permission: "ViewComment", predicate: { id: query.authorization!.id } },
    })).resolves.toEqual(expect.arrayContaining([
      { postId: "public", body: "visible-public" },
      { postId: "owned", body: "visible-owned" },
    ]));
    const visible = await adapter.query<Array<{ body: string }>>({
      query: "Comments", descriptor: null, parameters: {},
      authorization: { principal: { id: "reader", roles: [] }, permission: "ViewComment", predicate: { id: query.authorization!.id } },
    });
    expect(visible.map((row) => row.body)).not.toContain("hidden");
    const moderatorVisible = await adapter.query<Array<{ body: string }>>({
      query: "Comments", descriptor: null, parameters: {},
      authorization: { principal: { id: "moderator", roles: ["Moderator"] }, permission: "ViewComment", predicate: { id: query.authorization!.id } },
    });
    expect(moderatorVisible.map((row) => row.body)).toContain("hidden");
    await expect(adapter.query({ query: "Comments", descriptor: null, parameters: {} })).rejects.toThrow("requires database authorization");
    for (const predicate of [{}, null, "predicate"] as unknown[]) {
      await expect(adapter.query({
        query: "Comments", descriptor: null, parameters: {},
        authorization: { principal: { id: "reader", roles: [] }, permission: "ViewComment", predicate },
      })).rejects.toThrow("authorization predicate does not match its plan");
    }
    database.close();
  });

  it("models direct and named reference parameters as scalar IDs through the PostgreSQL adapter boundary", async () => {
    const application = compile(databaseSource);
    const relational = lowerToRelational(application);
    const externs = new Map([
      ["extern-function.normalize", { sqlName: "slopmissle_normalize", purity: "pure" as const, determinism: "deterministic" as const }],
      ["extern-function.build-summary", { sqlName: "slopmissle_build_summary", purity: "pure" as const, determinism: "deterministic" as const }],
    ]);
    const plan = createPostgresDatabasePlan(application, relational, "persistence.store", externs);
    const calls: Array<{ sql: string; values: readonly unknown[] }> = [];
    const query: PostgresQueryClient["query"] = async <Row extends Record<string, unknown> = Record<string, unknown>>(sql: string, values: readonly unknown[] = []) => {
      calls.push({ sql, values });
      let rows: Record<string, unknown>[];
      if (sql.toLowerCase().includes('insert into "purchase_link"')) {
        rows = [{ id: values[0], purchase: values[1], note: values[2] }];
      } else if (sql.toLowerCase().includes('from "purchase_link"')) rows = [{ code: "MODELED" }];
      else if (/ as "value"/i.test(sql)) rows = [{ value: values[0] }];
      else rows = [];
      // Database drivers expose a caller-selected row type; this fixture preserves
      // the same boundary while keeping its concrete row construction visible above.
      return { rows: rows as Row[], rowCount: rows.length };
    };
    const adapter = createPostgresDatabaseAdapter({
      plan,
      client: { query, connect: async () => ({ query, release() {} }) },
    });
    await expect(adapter.query({ query: "PurchaseByReference", descriptor: null, parameters: { selected: "purchase-1" } })).resolves.toEqual({ code: "MODELED" });
    await expect(adapter.query({ query: "PurchaseByNamedReference", descriptor: null, parameters: { selected: "purchase-1" } })).resolves.toEqual({ code: "MODELED" });
    await expect(adapter.executeMutation("LinkByReference", { selected: "purchase-1", note: "direct" })).resolves.toEqual(expect.any(String));
    await expect(adapter.executeMutation("LinkByNamedReference", { selected: "purchase-1", note: "named" })).resolves.toEqual(expect.any(String));
    expect(calls.filter((call) => /purchase_link/is.test(call.sql)).map((call) => call.values)).toEqual(expect.arrayContaining([
      ["purchase-1"],
      expect.arrayContaining(["purchase-1", "direct"]),
      expect.arrayContaining(["purchase-1", "named"]),
    ]));
  });

  const postgresIt = process.env.SLOPMISSLE_POSTGRES_TEST_URL || process.env.DATABASE_URL ? it : it.skip;
  postgresIt("executes the same generated behavior against PostgreSQL", async () => {
    const pool = new Pool({ connectionString: process.env.SLOPMISSLE_POSTGRES_TEST_URL ?? process.env.DATABASE_URL });
    const application = compile(databaseSource);
    const relational = lowerToRelational(application);
    const externs = new Map([
      ["extern-function.normalize", { sqlName: "slopmissle_normalize", purity: "pure" as const, determinism: "deterministic" as const }],
      ["extern-function.build-summary", { sqlName: "slopmissle_build_summary", purity: "pure" as const, determinism: "deterministic" as const }],
    ]);
    const plan = createPostgresDatabasePlan(application, relational, "persistence.store", externs);
    expect(emitPostgresDatabaseBootstrap(plan)).toContain("preparedQuery");
    try {
      await pool.query("drop table if exists purchase_link, purchase_item, purchase cascade");
      await pool.query("drop function if exists slopmissle_normalize(text)");
      await pool.query("drop function if exists slopmissle_build_summary(text)");
      await pool.query(emitPostgres(relational));
      await pool.query(postgresOutboxSchema);
      await pool.query("create function slopmissle_normalize(value text) returns text language sql immutable as $$ select lower(value) $$");
      await pool.query("create function slopmissle_build_summary(value text) returns jsonb language sql immutable as $$ select jsonb_build_object('normalized', lower(value)) $$");
      const preparedNames: string[] = [];
      const wrap = (client: typeof pool | PoolClient) => ({
        query: (text: string, values?: readonly unknown[]) => client.query(text, values ? [...values] : undefined),
        preparedQuery: (name: string, text: string, values: readonly unknown[]) => {
          preparedNames.push(name);
          return client.query({ name, text, values: [...values] });
        },
        ...(client !== pool ? { release: () => (client as PoolClient).release() } : {}),
      });
      const adapter = createPostgresDatabaseAdapter({ client: { ...wrap(pool), connect: async () => wrap(await pool.connect()) }, plan });
      await expect(adapter.verifySchema()).resolves.toBeUndefined();
      const purchase = await adapter.create<{ id: string }>("Purchase", { code: "ALPHA" });
      const item = await adapter.create<{ id: string }>("PurchaseItem", { price: 10, quantity: 2 });
      await pool.query("update purchase_item set purchase_id = $1 where id = $2", [purchase.id, item.id]);
      const expectedTotal = evaluateSlopmissleFunction(application, "CalculateTotal", { items: [{ price: 10, quantity: 2 }] });
      await expect(adapter.query({ query: "PurchaseTotals", descriptor: null, parameters: { threshold: 1 } })).resolves.toEqual([
        { code: "ALPHA", total: expectedTotal, normalized: "alpha" },
      ]);
      expect(preparedNames.some((name) => name.startsWith("slopmissle_postgres_query_purchase_totals_"))).toBe(true);
      await expect(adapter.executeMutation("Reprice", { id: item.id, price: 3 })).resolves.toBe(6);
      await expect(adapter.executeMutation("NormalizeItem", { value: "MIXED" })).resolves.toBe("mixed");
      await expect(adapter.executeMutation("Reprice", { id: item.id, price: -1 })).rejects.toThrow("Price must be positive");
      expect(Number((await pool.query("select price from purchase_item where id = $1", [item.id])).rows[0]?.price)).toBe(3);
      await expect(adapter.executeMutation("NotifyPrice", { itemId: item.id, price: 7 })).resolves.toBe(7);
      await expect(pool.query("select event_name, payload from slopmissle_outbox_events")).resolves.toMatchObject({ rows: [
        { event_name: "PriceChanged", payload: { itemId: item.id, price: 7 } },
      ] });
    } finally {
      await pool.query("drop table if exists slopmissle_outbox_attempts, slopmissle_outbox_events, purchase_link, purchase_item, purchase cascade");
      await pool.query("drop function if exists slopmissle_normalize(text)");
      await pool.query("drop function if exists slopmissle_build_summary(text)");
      await pool.end();
    }
  }, 30_000);
});
