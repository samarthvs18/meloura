# Reservation lock strategy

Use the established catalogue and inventory transaction lock, then deterministic product, variant and pool ID ordering. The lock serializes checkout, lifecycle and staff inventory writes in this local implementation. Holds are evaluated after catalogue reads and authoritative pool locks. Transition locks the reservation and its pools before comparing database time. Constraints reject negative or excessive held quantities. Catalogue-wide serialization is conservative and needs hosted contention measurements before a broader release.
