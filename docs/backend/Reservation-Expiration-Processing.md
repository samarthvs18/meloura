# Reservation expiration processing

An indexed scan selects overdue, active shared holds in expiry and ID order. A batch examines up to 25 rows. Each eligible release uses existing M4.4 transition evidence. For a checkout-only hold, the checkout transitions to expired. For an unpaid converted order, M4.7 closes the order and preserves the historical association. Both transitions preserve on-hand inventory.

Missing checkout identity, inconsistent associations or allocations, and any payment or shipment evidence require review. The current 15-minute hold is provisional. Availability changes when the release commits.
