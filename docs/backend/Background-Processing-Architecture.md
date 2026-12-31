# Background processing architecture

Use native Worker scheduled events for the transport. The local clock invokes Wrangler's scheduled test endpoint. The production configuration has no Cron Trigger. A hosted one-minute starting interval requires separate approval and hosted testing. Supabase Cron would add a second scheduled control plane, so it is deferred. Opportunistic checkout expiry remains available through the established owned checkout reconciliation path.

The Worker sends one bounded RPC per tick. Cloudflare documents a 10 ms Free plan Cron CPU budget. Database latency and CPU are separate measurements. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
