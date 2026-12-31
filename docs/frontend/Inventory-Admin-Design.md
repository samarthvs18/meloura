# Inventory administration proposal

- Overview shows pool unit, physical on hand, reserved, committed custody, available and status. Filters include linked SKU/product, low stock, known zero, unknown, suspended and reconciliation. Stock counts remain in protected views.
- Pool detail lists the linked variant mappings and versions, balance history, active allocations and paginated movements. Label whether a stock unit is a piece or a finished box. Mixed sourcing and batches appear only when supported and configured.
- Configure a pool, set a threshold or activate a mapping through validated forms. Opening counts require a recorded reason. Preview a mapping change and its impact without editing past allocations.
- Add, reduce, correct, quarantine or convert through separate actions. Show the expected before/after values, units, a reason and explicit confirmation. A stale edit reloads current values and prompts staff to reapply their intent. A pending reservation exception never silently overwrites available stock.
- Fulfilment readers see only required operational sections. Authorized owners review protected reconciliation exceptions and allocation state. Use existing admin synchronization states and keep unsaved forms intact. Render loading, empty, delayed, permission and error states with keyboard navigation and accessible status announcements.
