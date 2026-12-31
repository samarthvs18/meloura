# Order data model

The order captures checkout identity, simulation flag, contact name, original address, quote snapshot, INR subtotal and an opaque unique reference prefixed ML-LOCAL. Existing order items capture SKU, product name, variant name, quantity, pieces, unit price and line subtotal. No tax or payable total is fabricated. A partial unique index permits one association between a shared hold and an order. Status history records explicit transitions. There is one order per checkout.
