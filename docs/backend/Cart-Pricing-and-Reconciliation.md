# Cart pricing and reconciliation

PostgreSQL resolves independent pack prices in integer INR paise. Prices supplied on add are expected-price preconditions. Import accepts only variant IDs and quantities. Cart views return current and acknowledged prices separately. Acknowledgement compares the submitted review value against the current database projection under lock. Missing or unpublished catalogue data blocks readiness. The subtotal covers eligible lines and remains informational while anything blocks checkout. The API returns no subtotal if the sum exceeds the supported integer range.
