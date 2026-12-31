# Inventory reconciliation

On-hand pieces follow the existing physical movement ledger. Held pieces correspond to active reservation allocations by product pool. Current sellable availability is bounded by physical stock less holds and the applicable catalogue and suspension rules. A release changes held pieces and keeps on-hand unchanged. A committed transition follows its separate physical movement rules.

For overdue holds, the processor compares commercial line requirements to physical allocation rows, checks aggregate active holds against pool balances, and invokes the existing physical ledger integrity check. It records stable issue IDs and keeps unsafe allocations active. Existing staff reconciliation tools remain read-only by default. Arbitrary recovery edits are unavailable.
