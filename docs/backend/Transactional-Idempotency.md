# Transactional idempotency

A run UUID is the durable batch identity. The same UUID returns its recorded outcome. Worker network retries preserve it. Reservation events use the run UUID as their operation key, scoped to each reservation. Guards on active state and the inventory lock make a different run UUID harmless after a committed release.

Existing cart, checkout, order and adjustment version checks continue to guard against stale writes. Race losers recover the recorded state.
