/** The advanced canonical-language surface, shared by tests that need every node family. */
export const advancedApplicationSource = `app Advanced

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
