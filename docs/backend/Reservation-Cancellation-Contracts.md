# Reservation cancellation contracts

Checkout cancellation routes through the owned versioned command. Order cancellation requires guest ownership or an MFA-verified staff permission. They use the same terminal reservation transition as scheduled expiry. The shared allocation guard rejects missing or inconsistent commercial allocations before a terminal transition can commit. Order cancellation rejects any persisted payment or shipment evidence, committed allocations or reconciliation flags.

Cancellation and expiry can race. The first committed eligible transition authoritatively closes the hold. A competing request may see a conflict and must recover the current state. No physical restock movement is recorded.
