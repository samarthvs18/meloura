# Transaction locking and isolation

The processor attempts the existing transaction advisory lock before selecting candidates. Contention records a busy batch and defers work to a later invocation. Existing inventory and order functions acquire the same lock. The processor selects candidates in expiry and UUID order. The reservation engine locks pools deterministically. A per-candidate savepoint rolls back a failed release without rolling back preceding candidates.

This intentionally serializes local commerce writes. A hosted load test must measure contention before changing the lock discipline.
