import { describe, expect, it } from "vitest";
import { compile } from "@slopmissle/dsl";
import { emitTypeScript } from "@slopmissle/typescript";

const advanced = `app Advanced

capability SupportCustomer
role SupportOperator { grants SupportCustomer }
extern handler FindOrder(): string
extern handler RefundOrder(): string
extern handler EscalateTicket(): string
extern handler ReserveInventory(): string
extern handler ReleaseInventory(): string
extern handler CancelOrder(): string
extern handler ChargePayment(): string
extern handler RefundPayment(): string
extern handler CreateShipment(): string
extern handler CancelShipment(): string
event TicketResolved { ticketId: string required }
event TicketEscalated { ticketId: string required }
event PaymentReceived { orderId: string required }
event ShipmentCreated { orderId: string required }
event PaymentCaptured { orderId: string required }
effect ResolveObserved { on TicketResolved handler "observe" }
effect EscalationObserved { on TicketEscalated handler "observe" }
effect CaptureObserved { on PaymentCaptured handler "observe" }

identity CustomerIdentity { claim id: string claim roles: string many }
entity Customer { email: string required phone: string }
entity Product { stock: integer required }
entity Order { customerId: string required notes: string status: string state: string quantity: integer updatedAt: timestamp }
entity Ticket { category: string required }
entity Inventory { available: integer required productId: string required }
entity Refund { createdBy: string required amount: decimal required }
entity Document { text: string required }

permission EditDocument on Document { allow everyone }
persistence MainPersistence { stores Customer, Order, Ticket, Inventory, Refund, Document consistency transactional }

agent SupportAgent {
  model "openai:gpt-5"
  instructions SupportInstructions
  reads Customer, Order, Ticket
  tools FindOrder, RefundOrder, EscalateTicket
  memory conversation scoped principal
  budget 2 usd per conversation
  requires SupportCustomer
  emits TicketResolved, TicketEscalated, PaymentReceived, ShipmentCreated, PaymentCaptured
  guard HumanApproval when refund.amount > 100
}
agent BillingAgent {
  model "openai:gpt-5"
  instructions BillingInstructions
  reads Customer, Order, Ticket
  tools FindOrder
  memory conversation scoped principal
  budget 1 usd per conversation
  requires SupportCustomer
  emits TicketResolved
}
handoff BillingSupport {
  from SupportAgent
  to BillingAgent
  when ticket.category == "billing"
  transfer conversation, customer, ticket
}

process OrderFulfillment(orderId: string) {
  state awaitingPayment
  state paid
  state preparing
  state shipped
  state delivered
  state cancelled
  start awaitingPayment
  transition awaitingPayment -> paid on PaymentReceived when event.orderId == orderId
  transition paid -> preparing run ReserveInventory
  transition preparing -> shipped on ShipmentCreated
  timeout awaitingPayment after 24 hours { run CancelOrder goto cancelled }
  compensate ReserveInventory with ReleaseInventory
}

consistency InventoryConsistency {
  resource Inventory
  invariant inventory.available >= 0
  concurrency optimistic
  conflict retry 3
  isolation serializable
  partition by productId
}
saga Checkout {
  step ChargePayment compensate RefundPayment
  step ReserveInventory compensate ReleaseInventory
  step CreateShipment compensate CancelShipment
}

migration AddOrderCurrency from v12 to v13 {
  add Order.currency: string required
  backfill Order.currency = "BRL"
  validate Order.currency != null
  deploy expandContract
}
deprecation LegacyStatus {
  target Order.status
  replacement Order.state
  removeAfter "2027-01-01"
}

sync OrdersSync {
  entity Order
  direction bidirectional
  local sqlite
  remote MainPersistence
  conflict lastWriterWins by updatedAt
  tombstones retain 30 days
  scope order.customerId == principal.id
}
sync OrdersMergeSync {
  entity Order
  direction bidirectional
  local sqlite
  remote MainPersistence
  conflict merge {
    field notes append
    field status serverWins
    field quantity reject
  }
  tombstones retain 30 days
  scope order.customerId == principal.id
}

collaboration DocumentEditing {
  resource Document
  presence enabled
  cursors enabled
  history retained 90 days
  merge crdt text
  permissions EditDocument
}

spec NoUnauthorizedRefunds {
  forall refund: Refund {
    assert refund.createdBy has RefundOrder
  }
}
test CheckoutHappyPath {
  given customer = CustomerFactory()
  given product = ProductFactory(stock: 10)
  when result = Checkout(customer.id, product.id, 2)
  expect result.status == "paid"
  expect product.stock == 8
  expect event PaymentCaptured emitted once
}
property InventoryNeverNegative {
  generate orders 10000
  concurrent 50
  assert always Inventory.available >= 0
}

observe Checkout {
  trace transaction
  metric checkout.duration histogram
  metric checkout.failures counter by reason
  metric failureRate gauge
  log inputs redact paymentToken
  alert when failureRate > 5 percent for 10 minutes
}
budget Dashboard {
  latency p95 < 300 milliseconds
  databaseQueries <= 5
  payload < 200 kb
  cost < 0.001 usd per invocation
}
budget SupportAgent {
  tokens < 20000
  cost < 0.50 usd
  toolCalls <= 12
}

classification CustomerEmail {
  field Customer.email
  category personal
  residency brazil
  retention 5 years
  encryption required
  exportable true
  erasable true
}
consent MarketingConsent {
  principal CustomerIdentity
  purpose marketing
  fields Customer.email, Customer.phone
  revocable
}`;

describe("first-class advanced application semantics", () => {
  it("preserves agents, durable processes, distributed semantics, evolution, sync, collaboration, verification, observability, budgets, and governance in IR", () => {
    const ir = compile(advanced);
    expect(ir.nodes.find((node) => node.kind === "agent" && node.name === "SupportAgent")).toMatchObject({
      model: "openai:gpt-5", reads: ["entity.customer", "entity.order", "entity.ticket"],
      memory: { kind: "conversation", scope: "principal" }, budget: { amount: 2, currency: "usd", per: "conversation" },
      tools: ["FindOrder", "RefundOrder", "EscalateTicket"],
      toolIds: ["extern-handler.find-order", "extern-handler.refund-order", "extern-handler.escalate-ticket"],
    });
    expect(ir.nodes.find((node) => node.kind === "handoff")).toMatchObject({ fromAgentId: "agent.support-agent", toAgentId: "agent.billing-agent", transfer: ["conversation", "customer", "ticket"] });
    expect(ir.nodes.find((node) => node.kind === "process")).toMatchObject({ start: "awaitingPayment", transitions: expect.arrayContaining([expect.objectContaining({ from: "paid", to: "preparing", operation: "ReserveInventory" })]), timeouts: [expect.objectContaining({ goto: "cancelled" })] });
    expect(ir.nodes.find((node) => node.kind === "consistency")).toMatchObject({ concurrency: "optimistic", conflictRetries: 3, isolation: "serializable", partitionBy: "productId" });
    expect(ir.nodes.find((node) => node.kind === "saga")).toMatchObject({ steps: [expect.objectContaining({ operation: "ChargePayment", compensateWith: "RefundPayment" }), expect.anything(), expect.anything()] });
    expect(ir.nodes.find((node) => node.kind === "migration")).toMatchObject({ fromVersion: 12, toVersion: 13, strategy: "expandContract", additions: [expect.objectContaining({ field: "currency", required: true })] });
    expect(ir.nodes.find((node) => node.kind === "sync" && node.name === "OrdersMergeSync")).toMatchObject({ conflict: { kind: "merge", fields: [{ field: "notes", strategy: "append" }, { field: "status", strategy: "serverWins" }, { field: "quantity", strategy: "reject" }] } });
    expect(ir.nodes.find((node) => node.kind === "collaboration")).toMatchObject({ presence: true, cursors: true, merge: { kind: "crdt", target: "text" } });
    expect(ir.nodes.find((node) => node.kind === "semanticTest")).toMatchObject({ statements: expect.arrayContaining([expect.objectContaining({ kind: "expectEvent", eventId: "event.payment-captured", count: "once" })]) });
    expect(ir.nodes.find((node) => node.kind === "observe")).toMatchObject({ metrics: [expect.objectContaining({ name: "checkout.duration" }), expect.objectContaining({ name: "checkout.failures", dimensions: ["reason"] }), expect.objectContaining({ name: "failureRate" })] });
    expect(ir.nodes.filter((node) => node.kind === "performanceBudget")).toHaveLength(2);
    expect(ir.nodes.find((node) => node.kind === "classification")).toMatchObject({ category: "personal", residency: "brazil", retention: { value: 5, unit: "years" }, encryptionRequired: true, exportable: true, erasable: true });
    expect(ir.nodes.find((node) => node.kind === "consent")).toMatchObject({ principalId: "identity.customer-identity", purpose: "marketing", revocable: true });
    const generated = emitTypeScript(ir);
    expect(generated).toContain("export type ApplicationAgentName = \"SupportAgent\" | \"BillingAgent\"");
    expect(generated).toContain("export const applicationProcesses");
    expect(generated).toContain("export const applicationEvolution");
    expect(generated).toContain("export const applicationDataGovernance");
  });

  it("rejects invalid durable state and migration semantics", () => {
    expect(() => compile(advanced.replace("start awaitingPayment", "start missing"))).toThrow("UNKNOWN_PROCESS_START");
    expect(() => compile(advanced.replace("from v12 to v13", "from v12 to v14"))).toThrow("NON_SEQUENTIAL_MIGRATION");
    expect(() => compile(advanced.replace("partition by productId", "partition by missing"))).toThrow("UNKNOWN_ADVANCED_FIELD");
  });

  it("validates agent, sync, collaboration, budget, and governance contracts", () => {
    expect(() => compile(advanced.replace("tools FindOrder, RefundOrder, EscalateTicket", "tools FindOrder, FindOrder"))).toThrow("DUPLICATE_AGENT_TOOL");
    expect(() => compile(advanced.replace("to BillingAgent", "to SupportAgent"))).toThrow("SELF_AGENT_HANDOFF");
    expect(() => compile(advanced.replace("conflict lastWriterWins by updatedAt", "conflict lastWriterWins by missing"))).toThrow("UNKNOWN_ADVANCED_FIELD");
    expect(() => compile(advanced.replace("merge crdt text", "merge crdt missing"))).toThrow("UNKNOWN_ADVANCED_FIELD");
    expect(() => compile(advanced.replace("latency p95 < 300 milliseconds", "latency p95 < 300 milliseconds\n  latency p95 < 400 milliseconds"))).toThrow("DUPLICATE_BUDGET_CONSTRAINT");
    expect(() => compile(advanced.replace("field Customer.email\n  category", "field Customer.missing\n  category"))).toThrow("UNKNOWN_ADVANCED_FIELD");
    expect(() => compile(advanced.replace("fields Customer.email, Customer.phone", "fields Customer.email, Customer.email"))).toThrow("DUPLICATE_CONSENT_FIELD");
  });
});
