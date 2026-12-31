# Payment race integration boundary

A linked order with any payment initiation, payment or shipment row is held for reconciliation. M5 must acquire the existing commerce lock before creating payment evidence or acting on verified capture. Future capture must check amount, provider linkage, order state and active allocation in sequence. Late capture needs approved reallocation, refund and communication policies before automation.

The local test inserts a synthetic uncertain attempt with no provider identifier. It verifies protection and uses an isolated fixture to exercise the unpaid path separately.
