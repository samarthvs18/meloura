# Reservation idempotency and recovery

The create key is unique within the trusted checkout scope and is bound to canonical lines sorted by variant identity. The transition key is scoped to the reservation and binds the action and evidence. Replay returns the original saved receipt. Read the current reservation separately when later state may matter. A changed payload conflicts. One active hold per checkout prevents accidental double-holding. A timeout can be reconciled by replaying the same key and identical payload.

Future cart replacement needs an atomic validation and swap. This slice does not release a valid hold to try a replacement. Customer rate limits, cart ownership and abandoned-session policy remain separate release gates.
