# Cart concurrency and idempotency

The mutation uses the existing catalogue and inventory transaction lock, with expected cart ID and version checks to reject stale writes. Successful mutations update the cart version and persist a receipt in the same transaction. An exact replay returns the current view without a second write. Reusing a receipt key with a different command fails. Limits are 20 lines, 99 packs per line and 2,000 recorded successful operations per cart. Review lock contention with measured staging traffic before enabling hosted writes.
