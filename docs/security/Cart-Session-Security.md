# Cart session security

The storefront stores the opaque proof in a `__Host-meloura-cart` cookie with HttpOnly, Secure, SameSite=Lax and Path=/. Mutation requests require an exact same-origin Origin, strict JSON and bounded payload. The Worker receives the proof in an authorization header and sends only the SHA-256 scope to service-role functions. Public Supabase roles cannot invoke the functions or read guest rows. Responses use private no-store. Cross-tab signals carry no proof or authoritative data. Keep cookies and authorization headers out of logs and traces.

The Worker gate limits this implementation to local development and tests. Payload, line, quantity and command bounds are local safeguards. Distributed rate limits and hosted routing, cookie and cache verification remain release requirements.
