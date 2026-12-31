# MÉLOURA engineering instructions

Read docs/architecture/Meloura-System-Design-v1.0.md and the accepted ADRs before changing a milestone. The owner's current milestone and approval govern scope. Phase 0 contains infrastructure and synthetic runtime fixtures.

Use the Node version in .node-version, the pinned pnpm version, and one workspace lockfile. Declare dependencies in their consuming packages. Keep each app independently buildable. Share public Zod DTOs through contracts and fetch through api-client. Keep database helpers, privileged keys, provider calls, and business mutations on the API side. Preserve the accented MÉLOURA wordmark and use owner-approved artwork.

Use strict TypeScript and Web-standard APIs in Worker code. Validate inbound data, keep logs free of secrets and personal details, and enforce permissions on the API. Later schema changes require migrations, generated types, and local integration tests. Keep credentials out of source control and frontend bundles.

Run the README checks before handoff. Report results and runtime limitations. Hosted deployments, paid resources, production transactions, and subsequent milestones require owner approval.
