# Recover from delayed catalogue updates

- A save confirmation means the API accepted a committed change. The storefront checks for changes while its tab is visible and rechecks when it regains focus or connectivity.
- When an editor offers **Review latest saved data**, finish or copy your unsaved changes before accepting the refresh prompt. A conflicting save requires reading the latest record and reapplying the intended change.
- If a save response was interrupted, reopen or review the saved record and check its current state or audit history before retrying. Avoid repeating a creation from an uncertain response without checking the stored ID or SKU.
- When the bag reports different prices or unavailable packs, review and accept the current bag contents. If verification fails, retry from the bag after connectivity returns. Stored selections stay in the browser during the temporary failure.
- For persistent delay, check the API health, the environment's local or approved hosted revision route, and the affected record's last saved version. A local stack must have the M3.8 migration. A separately approved hosted rollout must apply the migration before enabling `CATALOGUE_SYNC=enabled`. Catalogue reads remain uncached when the optional revision service is unavailable.

Ordinary catalogue changes require neither a build nor a cache-clearing operation.
