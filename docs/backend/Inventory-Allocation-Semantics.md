# Inventory allocation semantics

A pool with 24 physical pieces and a 12-piece hold has 12 pieces available before catalogue gates. A second hold for one 6-piece and one 8-piece pack consumes 14 pieces and fails. Reservation creation adds held pieces while leaving physical stock unchanged. Release and expiry remove held pieces only. Commitment removes both held and physical pieces in the same statement and appends one physical movement per affected pool. Committed historical allocations remain visible for future fulfilment. Dispatch must never deduct those pieces again.

Purchase and bag eligibility use available pieces. Unknown, paused, unpublished, or reconciliation-flagged stock remains unavailable. Low-stock thresholds and physical stock counts remain separate. Manual reductions and count corrections cannot undercut holds. No stock is reserved by browsing, price checks or simulated checkout.
