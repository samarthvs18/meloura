# Cart inventory validation

A pack quantity converts to loose pieces using its current variant. Packs for the same chocolate compete for the same physical piece pool. The SQL projection reuses the catalogue shared-stock calculation and includes outstanding M4.4 holds. Quantity increases validate aggregate capacity; customers may remove or reduce problematic lines. Cart reads, writes and checkout validation leave reservation, inventory movement, and order tables untouched. Capacity remains subject to change between validation and checkout.
