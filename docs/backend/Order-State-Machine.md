# Order state machine

| Source             | Action                                     | Destination                                  |
| ------------------ | ------------------------------------------ | -------------------------------------------- |
| Reserved checkout  | Create local order                         | Recorded draft, unpaid, fulfilment not ready |
| Local unpaid draft | Cancel before the eligible hold expires    | Cancelled                                    |
| Local unpaid draft | Close the eligible hold after its deadline | Expired                                      |

There is no ordinary path to paid, processing, shipped, or delivered. A hold attached to payment, shipment, or uncertain inventory remains for reconciliation. Scheduled processing is M4.8.
