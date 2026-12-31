# Environment setup before M2

Use Node 24.24.0 and pnpm 10.34.10 from the workspace pins. Install with `pnpm install --frozen-lockfile`. Start Docker, then run:

```sh
pnpm db:start
pnpm env:local
pnpm dev
```

`env:local` reads local CLI status in memory, checks API and PostgreSQL hosts, and writes ignored app files with mode 0600. It updates the documented keys and preserves other assignments. Restart existing dev processes after editing environment files. Avoid dumping raw CLI status into shared logs. Local endpoints are API http://127.0.0.1:54321, PostgreSQL 127.0.0.1:54322, Studio http://127.0.0.1:54323, storefront http://localhost:3000, admin http://localhost:5173 and Worker http://127.0.0.1:8787. Use `pnpm db:stop` when done. The existing `pnpm db:reset` explicitly targets `--local` and destroys local data. Run it only with approval for a disposable local database. CI resets its own disposable stack.

## Variable inventory

The generated filenames are apps/storefront/.env.local, apps/admin/.env.local and apps/api/.dev.vars. Templates are checked in separately. All configured credentials below are local and redacted.

| Variable                                | Owner / use                                       | Visibility and timing        | Local status and source                                                    |
| --------------------------------------- | ------------------------------------------------- | ---------------------------- | -------------------------------------------------------------------------- |
| NEXT_PUBLIC_API_BASE_URL                | Storefront, API origin                            | Public, build                | Configured, localhost Worker                                               |
| STOREFRONT_ORIGIN                       | Storefront, canonical origin and existing app URL | Non-secret, server/build     | Configured, localhost                                                      |
| NEXT_PUBLIC_SUPABASE_URL                | Storefront, future Auth endpoint                  | Public, build                | Configured from local CLI, client not required yet                         |
| NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY    | Storefront, future Auth key                       | Public, build                | Configured from local CLI, client not required yet                         |
| VITE_API_BASE_URL                       | Admin, API origin                                 | Public, build                | Configured, localhost Worker                                               |
| VITE_APP_URL                            | Admin, future app URL usage                       | Public, build                | Configured, localhost                                                      |
| VITE_SUPABASE_URL                       | Admin, future Auth endpoint                       | Public, build                | Configured from local CLI, client not required yet                         |
| VITE_SUPABASE_PUBLISHABLE_KEY           | Admin, future Auth key                            | Public, build                | Configured from local CLI, client not required yet                         |
| ALLOWED_ORIGINS                         | Worker, exact browser origins                     | Non-secret binding, runtime  | Configured in Wrangler and local override                                  |
| APP_ENV                                 | Worker, environment boundary                      | Non-secret binding, runtime  | Configured as development; defaults to development for existing mock tests |
| SUPABASE_URL                            | Worker, future privileged client target           | Non-secret binding, runtime  | Configured from local CLI                                                  |
| SUPABASE_PUBLISHABLE_KEY                | Worker, future public/RLS client                  | Public-type binding, runtime | Configured from local CLI                                                  |
| SUPABASE_SECRET_KEY                     | Worker, future privileged backend operations      | Secret, runtime              | Configured from local CLI; API only                                        |
| PAYMENT_MODE, SHIPPING_MODE, EMAIL_MODE | Worker, provider safety boundary                  | Non-secret binding, runtime  | Configured as mock; only mock accepted                                     |
| NODE_ENV / Vite mode                    | Framework defaults, build and dev behavior        | Non-secret, tool-managed     | Configured by tooling                                                      |

No new aliases for existing API origins. The pinned CLI exposes modern PUBLISHABLE_KEY and SECRET_KEY alongside historic ANON_KEY and SERVICE_ROLE_KEY. Only the modern pair is configured. Current mock tests and app startup can run without Supabase keys. No Supabase SDK or application-level client is initialized. Build validators check known frontend URLs and public-only key types; Worker validation reports variable names without values and rejects hosted DB endpoints in development/test. Database credentials become required when the relevant M2 client is introduced.

## Staging and production preparation

Use separate Supabase projects and distinct Worker configuration, secrets, frontend build origins and CORS allowlists for staging and production. The existing hosted project named Meloura awaits owner confirmation of region and environment assignment. No hosted request, CLI link, migration push or project modification was performed. For a separately authorized setup, obtain project URL/ref and the publishable key from the hosted dashboard, keep the backend secret in Worker secret storage, and reserve the database password and CLI access token for authorized migration/CI jobs. Hosted credentials are **not required yet**. Keep staging protected and noindex. Cloudflare account ID and least-privilege deployment credentials are **not required yet**. No remote Wrangler environment has been activated.

Future Razorpay key ID, key secret and webhook signing secret are **not required yet**. Shiprocket Quick and Domestic account-specific API authentication, delivery configuration and any documented webhook authentication are **not required yet**. Resend API key and verified sender are **not required yet**. Keep all providers simulated until their respective milestones and approval.

## Troubleshooting and Git handling

Check Docker reachability and port conflicts before starting the stack. The existing PostgreSQL service on port 5432 is separate from Supabase on 54322. If local CLI output lacks modern keys, check the pinned CLI and the local stack version before refreshing environment files. For a blocked or stale browser origin inspect ALLOWED_ORIGINS and restart the local Worker. A production build made with local public settings is for local preview only. Build separately for each authorized hosted target. Use Git check-ignore before adding files. Do not commit dumps, actual env files or CLI temporary state.
