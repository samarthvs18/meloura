# Cart data model

`carts` adds currency, monotonic version and a legacy import flag. New guest carts have one active identity per session scope and a fixed expiration. `cart_items` keeps one row per variant with a pack count and the acknowledged price in INR paise. The previous price column remains for schema compatibility. `cart_command_receipts` records exact command payloads by cart and operation ID. A command and its receipt commit together. Version zero represents an absent cart. Expired carts are inaccessible; automatic deletion requires retention approval.
