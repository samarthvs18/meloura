# Approved role and permission matrix

All staff entries require active database membership and verified AAL2. These are boolean capabilities for future authorized Hono operations, not direct table ACLs.

| Capability                                              | Owner | Manager                        | Fulfilment                     |
| ------------------------------------------------------- | ----- | ------------------------------ | ------------------------------ |
| Catalogue and inventory reads                           | Yes   | Yes                            | Yes                            |
| Catalogue edit, publish, pricing, media and collections | Yes   | Yes                            | No                             |
| Inventory adjustment, promotions and CMS                | Yes   | Yes                            | No                             |
| Order review, fulfilment and shipment operations        | Yes   | Yes                            | Limited operational projection |
| Cancellation or refund initiation                       | Yes   | Explicit refund_allowed grant  | No                             |
| Finance reads                                           | Yes   | Explicit finance_allowed grant | No                             |
| Staff, settings and audit                               | Yes   | No                             | No                             |

Only owner, manager and fulfilment exist in the approved schema. Limited manager audit access remains deferred until there is an approved scoped grant. Refund completion, provider verification and stock transactions require trusted backend operations, independent of staff capability.
