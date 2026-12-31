# Background processing authorization

No application HTTP route triggers the processor. Native scheduled execution is gated by an explicit local mode, development/test bindings and a loopback database URL. Wrangler exposes its scheduling simulator only on the local test Worker. Processor writes use service-only PostgreSQL functions with an empty search path. Authenticated browser roles have no direct access to the job tables or RPCs.

The read-only monitor requires the existing inventory permission and verified MFA. It returns identifiers, reason classes, counts and timestamps without customer information or credentials.
