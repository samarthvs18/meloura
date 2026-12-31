# Inventory authorization verification

The local API uses the existing fresh MFA and role checks. Fulfilment staff have read access. Only owners and managers can open, add, reduce or change thresholds. The mutation function validates active membership again while holding the same staff lock as existing catalogue commands. Browser roles have no table access or command execution. The service role uses the restricted command instead of regular ledger writes.

The local suite checks anonymous and AAL1 rejection of protected reads, an authenticated read-only role, manager commands, private table denial, and direct command denial. Broader existing staff and RLS tests exercise revocation and other account roles. See the [test matrix](../qa/M4.2-Inventory-Test-Matrix.md).
