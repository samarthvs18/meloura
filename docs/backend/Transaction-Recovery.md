# Transaction recovery

A failed release rolls back its per-candidate savepoint. The run records failures and a reason class without raw exception messages. Retry delays begin at one minute and increase with attempts. A third failed attempt flags the hold for review. The Worker retries transient RPC failure with bounded backoff. A database outage can prevent recording a run, so a missing recent completion is itself a health signal.

After restart, invoke the scheduled handler and inspect the backlog. Do not infer stock availability from a timer alone.
