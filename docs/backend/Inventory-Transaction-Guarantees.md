# Transaction guarantees

Stock operations acquire the established staff transaction lock and then lock the product and balance. A database version precondition rejects stale writes. The existing M4.2 command updates the pool and appends the receipt and journal in the same transaction. M4.3 adds structured metadata, audit, count evidence and the existing revision update before returning. Errors undo all parts.

An operation ID and canonical request bind the receipt. Identical retries replay the saved result. A changed payload conflicts. The UI retains the original request after a response failure. Read-only integrity and summary endpoints do not write stock. Pool-wide lock scaling, reservation integration and concurrent release/capture are M4.4 work. The current loose pool has no reserved or committed stock counters.
