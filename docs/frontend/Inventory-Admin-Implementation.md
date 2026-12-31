# Inventory in Admin

Live Inventory uses protected catalogue and pool endpoints. Staff can search products and page between recorded and unconfigured inventory records. A selected product shows its unit, verified current count, low-stock warning, pack consumption, recent movements and a link back to product publication. Staff can open a verified balance or add and reduce stock with reasons. Thresholds can be set or removed after opening. Fulfilment staff have the read view. Existing demo mode uses the isolated simulator.

The count shown beside each pack is the integer floor of its balance divided by pieces per pack. Counts share one physical pool and cannot be summed. The UI reports conflicts and reloads current values. A save with unknown outcome keeps its original operation ID available for retry.
