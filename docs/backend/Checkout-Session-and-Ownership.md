# Checkout session and ownership

The existing secure guest cookie is scoped to the server cart. Every checkout request resolves that cart from its guest scope. Checkout IDs and versions prevent stale updates. They grant no access by themselves. Valid guest cookies recover the same checkout across reloads. Checkout-specific addresses remain separate from customer profiles and address books. Customer accounts and guest-to-customer migration require separate approval.
