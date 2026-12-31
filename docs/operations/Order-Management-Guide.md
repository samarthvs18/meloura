# Order management guide

Use local synthetic guest checkout and confirm a stock hold before creating an order. Review it in the admin using an MFA-verified authorized account. Cancel only an eligible unpaid order. Refresh the guest or admin detail after an ambiguous failure. Preserve the original operation ID when retrying. Escalate a flagged reservation to reconciliation. Do not send real customer notifications.

Hosted rollout requires separate migration approval, isolated synthetic test data, verified cache/session behavior and a supported expiry policy. The current local gate should remain closed for hosted deployments.
