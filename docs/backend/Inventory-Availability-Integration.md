# Storefront availability integration

M3.7 lifecycle checks continue to gate readiness, publication, active variants, price, sales suspension and delivery configuration. When a pool exists, an eligible pack is available if its piece count fits that product's remaining loose count. A configured zero is out of stock. Unconfigured products without legacy balances stay unavailable. Compatibility reads for pre-existing variant rows do not create or migrate any physical stock.

The existing bounded availability projection drives search, shop, bag and product reads. Pool changes commit the M3.8 availability revision and existing clients re-query. Only safe labels reach customers. Cart selections recheck current eligibility through the existing live workflow. This slice has no reservation, allocation across a cart, deduction or order creation.
