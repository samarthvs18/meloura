# Cart session and ownership

A same-origin read can establish an opaque guest cookie without a cart row. The first successful add or explicit import creates the cart. The proof scopes all subsequent operations. Cart IDs and versions alone grant no access. Closing and reopening a browser with cookies retained preserves the cart until expiration. A lost or expired cookie requires a new session. The local 30-day cart and cookie limits are provisional; inactivity does not extend them.

Customer authentication and merging are deferred. A future merge must prove both owners, lock both carts, reconcile current variants and prices, and preserve the guest cart if the merge fails.
