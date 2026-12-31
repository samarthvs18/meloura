# M2.8 local performance baseline

PostgreSQL 17 on local Docker 29.10.2, macOS, Node 24.24.0 and local Hono Worker. On the disposable stack, `supabase/tests/catalogue-performance.sql` temporarily published the four seeded products and added synthetic catalogue rows to 25 and 100 products. Each new product had five independently priced packs and synthetic image metadata. No physical images were uploaded for the scale run. Fixture writes rolled back.

Each query shape ran 50 times at each size, 600 samples total, inside one warm SQL transaction. Values below are median and P95 in milliseconds, measured inside PostgreSQL. This is a representative SQL baseline. SDK, authentication, RLS/transport, browser and cold-start costs are outside these timings.

| Products | Browse with pack price | Detail        | Collection page | Substring search |
| -------: | ---------------------- | ------------- | --------------- | ---------------- |
|        4 | 0.090 / 0.165          | 0.023 / 0.046 | 0.015 / 0.083   | 0.012 / 0.021    |
|       25 | 0.077 / 0.183          | 0.036 / 0.052 | 0.036 / 0.043   | 0.041 / 0.045    |
|      100 | 0.148 / 0.171          | 0.088 / 0.109 | 0.119 / 0.134   | 0.147 / 0.159    |

At 100 rows, the slug lookup used `products_slug_key` with two shared buffer hits and 0.009 ms execution. The membership page used `collections_slug_key`, `collection_products_pkey` and the published-product index, with a top-N sort of 27 kB and 0.306 ms execution. Existing constraints and indexes support variant identity, staff membership, stock by variant, provider identifiers and reservation lookups. Separate execution plans for those operational queries were not collected. The public catalogue uses bounded relational PostgREST selects for detail and browse. The SQL measurements do not prove large-catalogue or hosted behavior. No index change was justified by this run.

The health endpoint returned HTTP 200 for 50 sequential local Worker requests. Median was 5.27 ms and P95 was 10.08 ms, with zero HTTP errors. This measures local liveness only. Auth, private media, hosted latency, runtime memory, throughput and sustained Worker CPU were not benchmarked.
