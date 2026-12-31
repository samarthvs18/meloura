# Admin reservation management

The Inventory page exposes a disclosure for processor activity and reconciliation. It loads on request, shows bounded recent runs and open issues, and polls while visible. It marks a missing or stale recent completion and shows backlog independently of candidate failure counts. The existing reservation views retain search and filter controls, history, physical allocations and privileged inventory tooling.

The guest order and admin order pages poll authoritative status. Checkout refreshes after the processor wins an expiry race. The countdown remains informational.
