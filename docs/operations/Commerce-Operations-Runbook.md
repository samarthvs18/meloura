# Commerce operations runbook

Start local Supabase, apply local migrations, regenerate local environment settings, and run the apps in explicit live mode. Use synthetic products with an approved mock delivery channel. Verify stock balances before and after checkout. An unpaid order can be cancelled through an authorized action; recover uncertain responses by checking order and reservation history. Record discrepancies for investigation before using existing inventory adjustment tools.

Follow the [processor runbook](Reservation-Processor-Runbook.md) for native local scheduling and the [reconciliation runbook](Inventory-Reconciliation-Runbook.md) for flagged holds. Stop local test scheduling after use. Keep test accounts, credentials and asset files outside documents and public logs.
