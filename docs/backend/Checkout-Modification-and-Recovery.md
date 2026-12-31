# Checkout modification and recovery

Refresh after conflicts and reconcile an edited cart before requesting a new quote. Resume the same checkout with the same cookie. For a lost command response, retry with the same operation ID and payload. A receipt makes exact replay safe. Refresh independently shows a committed hold. Once held, checkout edits require explicit cancellation before a new confirmation. This preserves the original hold until cancellation succeeds. Abandoned reservations require the later scheduled expiration workflow.
