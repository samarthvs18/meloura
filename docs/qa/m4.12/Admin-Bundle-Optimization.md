# Admin startup

PASS locally. Vite originally emitted one 684.05 kB JavaScript entry (195.49 kB gzip). It included React, Supabase, the shell and eagerly imported domain screens. No independent chart or icon package or duplicate React runtime warranted removal. Lazy domain imports alone left a 602.12 kB entry. The final build groups the React runtime and lets Rolldown share Supabase. Suspense sits inside the protected shell.

| Minified JavaScript                                  |              kB |        gzip kB |
| ---------------------------------------------------- | --------------: | -------------: |
| Supabase and shared dependencies                     |          337.21 |          90.15 |
| React and scheduler                                  |          217.54 |          68.01 |
| Entry                                                |           46.79 |          15.47 |
| Loader                                               |            0.29 |           0.23 |
| Orders, media, inventory, merchandising and products | 5.71–25.81 each | 2.18–8.99 each |

Five fresh Chromium pages per build opened /products signed out against a local static server with SPA fallback. Time from navigation to the Staff sign in heading measured 165, 149, 123, 308 and 135 ms before and 100, 98, 125, 143 and 135 ms after. Median 149 to 125 ms. Decoded startup script bytes fell from 684,057 to 601,855. This small local sample does not predict hosted latency. Additional requests are a trade-off. No warning threshold changed. The deep-link tests cover login, MFA, refresh and sign-out.
