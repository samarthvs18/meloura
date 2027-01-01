# Pre-integration payment boundaries

No provider, event handler, payment intent creation or fulfillment integration was added. The [transaction matrix](../m4.11/Transactions.md) and shared-reservations fixture exercise only existing synthetic contracts.

| Race                             | Current evidence                                                                 | Required M5 behavior                                                                                                    |
| -------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Initiation versus expiry         | Existing payment evidence blocks automatic release and sends the hold for review | Serialize intent creation with eligibility and expiry before external dispatch                                          |
| First event without intent       | NOT TESTED                                                                       | Authenticate, durably quarantine unmatched evidence and reconcile before changing inventory                             |
| Confirmation versus cancellation | Cancellation checks payment orders and payments                                  | Serialize on the order and hold, check amount, currency, authoritative state and provider identity                      |
| Confirmation versus expiry       | Uncertain synthetic evidence retains stock                                       | Only a proven single winning transition may consume stock                                                               |
| Duplicate or reordered events    | No provider inbox yet                                                            | Enforce durable provider event uniqueness and idempotent financial effects, including replay after lost acknowledgement |
| Late success                     | Synthetic evidence does not resurrect the expired hold                           | Review allocation and refund decision, never silently reconfirm                                                         |
| Unknown outcome                  | Processor flags ambiguous evidence                                               | Keep stock protected pending reconciliation. A failed HTTP request alone cannot prove failure of a payment              |

Provider behavior is NOT APPLICABLE to M4 acceptance. Before beginning M5 agree on who resolves uncertainty, tax and final payable amounts, deadlines, late success and refunds. Verify these contracts in M5 before enabling payments. No prerequisite requires an existing Razorpay implementation.
