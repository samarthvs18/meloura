# Reservation integration

Creation associates the existing hold and keeps its expiry. Physical stock and held quantity remain unchanged during conversion. Cancellation temporarily clears the association under the shared transaction lock, invokes the existing M4.4 release or expire function, then restores the historical order association before commit. The same transaction updates the order and writes lifecycle history. Cancel rejects committed, flagged or payment-associated holds.
