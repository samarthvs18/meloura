# Reservation authorization

Creation and transitions are service-only restricted functions with explicit search paths and default execution revoked. Direct browser table access is denied by grants and RLS, including for MFA-authenticated staff. Staff read through the protected Hono API. A reservation UUID alone grants neither customer nor transition access. The trusted transition also checks checkout scope. Protected responses omit scope, request fingerprints and credentials. No public hold or manual Admin mutation controls were created.
