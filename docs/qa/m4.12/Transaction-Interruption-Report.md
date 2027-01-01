# Connection loss and durable commands

PASS for the tested local boundaries. Run the [recovery lane](Disaster-Recovery-Rehearsal.md). The prior [M4.11 matrix](../m4.11/Transactions.md) remains in force. One Vitest case owns these subcases.

In each disposable database a dedicated psql connection begins a transaction, performs the real function and terminates its own backend. The harness requires the administrator termination diagnostic. It fails on unrelated errors. A second connection reads committed state. For the committed case, psql executes COMMIT before termination and the caller discards all stdout. This brackets commit and simulates a lost application result. It does not prove a packet was lost between WAL durability and the server acknowledgement. No managed failover was attempted.

| Operation           | Before commit                              | After commit and original-key replay          |
| ------------------- | ------------------------------------------ | --------------------------------------------- |
| Confirm and reserve | No reservation, allocations or held pieces | One hold and 18 held pieces                   |
| Convert to order    | Reserved checkout, no orders or lines      | One order, three lines, converted checkout    |
| Adjust loose stock  | Three opening movements remain             | Four movements including exactly one addition |
| Cancel              | Draft remains, 18 held                     | One cancellation history event, zero held     |

The separate trigger fault interrupts execution inside an expiry claim. [Processor results](Processor-Recovery-Report.md) cover restart. Existing tests also fail checkout association and order-line inserts mid-command, contest the same stock with 20 clients, reprice and withdraw before confirmation, and verify competing order and expiry outcomes. Use the original operation key, expected version and scope for uncertain writes. Read back authoritative state before deciding whether to retry. Never compensate by blindly adding stock.

During harness development, missing media metadata blocked catalogue readiness and an obsolete stock version blocked adjustment. The final fixture copies both media tables and uses the actual original version. The recovery lane has a 120 s test budget to include two schema rebuilds. Assertion thresholds and retry logic were preserved.
