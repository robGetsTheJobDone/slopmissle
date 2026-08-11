export const orderFulfillmentSource = `app Fulfillment

capability OperateFulfillment
role FulfillmentOperator { grants OperateFulfillment }
entity Order { status: string }
event PaymentReceived { orderId: string required }
event ShipmentCreated { orderId: string required }
extern handler ReserveInventory(): string
extern handler ReleaseInventory(): string
extern handler CancelOrder(): string

agent FulfillmentEvents {
  model "openai:gpt-5"
  instructions FulfillmentInstructions
  reads Order
  tools ReserveInventory, ReleaseInventory, CancelOrder
  memory conversation scoped principal
  budget 1 usd per conversation
  requires OperateFulfillment
  emits PaymentReceived, ShipmentCreated
}

process OrderFulfillment(orderId: string) {
  state awaitingPayment
  state paid
  state preparing
  state shipped
  state delivered
  state cancelled

  start awaitingPayment

  transition awaitingPayment -> paid
    on PaymentReceived
    when event.orderId == orderId

  transition paid -> preparing
    run ReserveInventory

  transition preparing -> shipped
    on ShipmentCreated

  timeout awaitingPayment after 24 hours {
    run CancelOrder
    goto cancelled
  }

  compensate ReserveInventory with ReleaseInventory
}`;
