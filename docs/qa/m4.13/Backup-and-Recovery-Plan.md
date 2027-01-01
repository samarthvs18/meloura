# Ireland recovery gate

BLOCKED pending owner review and restore evidence. Project and organization metadata did not establish the actual subscription, retained recovery points or PITR. In the Meloura organization inspect Billing and project Database → Backups. Record plan, latest successful timestamp, retention, restore permissions, cost and downtime before approval. Assume no usable managed restore until verified. [Supabase backups](https://supabase.com/docs/guides/platform/backups) do not recover Storage object bytes.

## Before the change window

1. Obtain permission for sensitive export and isolated restore. Name the custodian, encrypted destination outside Git, retention period and deletion date. Require zero writes between snapshot and acceptance, including staff, Auth and Storage changes. Agree on downtime and a stop time exceeding the measured restore time. Disable any automatic external delivery in the restore environment.
2. Reconfirm project reference, seven migration versions, schema and actual grants, record counts and stable ID digests for all tables including staff, product and variant relationships. Record bucket privacy, object manifest, roles, policies and Auth settings including site URL, redirects, providers, MFA requirements, SMTP and registration state. Use secret manager references for credentials. Do not put exports in CI.
3. Only after approval, use the authenticated CLI in a trusted shell. Set BACKUP to a new directory on an encrypted volume. Abort on any error.

```sh
set -eu
umask 077
mkdir "${BACKUP:?select a fresh encrypted path}"
REF=emnutbzxelwmbqpbyfep
pnpm exec supabase db dump --remote="$REF" --role-only -f "$BACKUP/roles.sql"
pnpm exec supabase db dump --remote="$REF" -f "$BACKUP/schema.sql"
pnpm exec supabase db dump --remote="$REF" --data-only --use-copy -f "$BACKUP/data.sql"
pnpm exec supabase db dump --remote="$REF" --schema supabase_migrations -f "$BACKUP/history-schema.sql"
pnpm exec supabase db dump --remote="$REF" --schema supabase_migrations --data-only -f "$BACKUP/history.sql"
(cd "$BACKUP" && shasum -a 256 *.sql > SHA256SUMS && shasum -a 256 -c SHA256SUMS)
```

4. Inspect coverage privately. CLI defaults can omit managed objects. Verify auth users, identities, factors, public staff memberships, storage buckets and object metadata against source counts. If incomplete, obtain a provider-supported export or verified managed recovery path before proceeding. Account for nonportable MFA factors and signing keys. Plan owner re-enrolment and session revocation with explicit permission. Never copy live sessions to QA. Download each object separately through authorized Storage tooling, preserving paths, type, size and checksums. Recheck even though the read-only inventory found zero objects.
5. Restore into a compatible isolated Supabase clone with outbound traffic disabled. Review roles against existing managed roles, import only missing approved roles and application schema, restore records in dependency order and history once. Avoid duplicate managed schemas. Restore objects via Storage API and reconcile owner metadata. Verify checksums, row identities, relationships, sequences, staff roles, RLS denials, bucket privacy, history and ability to regain owner MFA. Time recovery. Rehearse all pending migrations there. The synthetic local restore only demonstrates the local mechanism.

## Failure handling

Stop traffic and processors, retain logs and inspect committed versions. On timeout or mismatch, stop before retrying. Roll back open transactions and reconcile any schema/history discrepancy. Prefer a reviewed forward migration for committed DDL, grants or data changes. Do not rewind history, reset Ireland or drop business data. If integrity is lost, obtain explicit recovery authorization, restore to an isolated target first, reconcile post-snapshot changes and approve cutover separately. Session revocation, disclosed data, deleted bytes, new writes and sent messages cannot be undone by code rollback. Keep the prior Worker versions dark until compatible. Record validation, recovery duration, owner sign-off and secure deletion.
