# Data freshness strategy

M3 begins with uncached API-backed reads for deterministic acceptance. Test a proposed 60-second maximum propagation window if public caching is added, across published detail, sitemap, lists and related views. Trigger invalidation after successful persistence. Do not invalidate in a repository before commit or assume any snapshot is authoritative during checkout.

| Successful change                                 | Affected public surfaces                                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| New draft                                         | None until publication                                                                      |
| Publish, withdraw, archive, rename or slug change | Product, listings, search, related products, featured references, sitemap and old URL rules |
| Variant added, retired or repriced                | Product, pack filters, price aggregates, featured cards and cart reconciliation             |
| Image or membership change                        | Product gallery, cards, collection contents and homepage references                         |
| Stock update                                      | Availability views; always revalidate for purchase                                          |
| Published homepage change                         | Homepage content and linked featured projections                                            |

Administrative data, private carts, orders and customer data must stay outside shared public caches. Only invalidate after a successful database transaction, and include both previous and current slug or collection membership. Hook delivery, durable retries, stale-on-error policy and regional checks belong to integration work, not this milestone.
