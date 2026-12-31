"""Synthetic PostgreSQL spike. Starts a disposable socket-only cluster."""
import concurrent.futures
import os
from pathlib import Path
import subprocess
import tempfile
import time


BIN = Path(subprocess.check_output(["pg_config", "--bindir"], text=True).strip())


def run(*args, **kwargs):
    return subprocess.run([str(BIN / args[0]), *args[1:]], check=True, **kwargs)


with tempfile.TemporaryDirectory(prefix="m41-", dir="/tmp") as directory:
    data = str(Path(directory) / "data")
    env = {key: value for key, value in os.environ.items() if not key.startswith("PG")}
    env.update(PGHOST=directory, PGPORT="5432", PGDATABASE="postgres")
    run("initdb", "-D", data, "-A", "trust", "--no-locale", stdout=subprocess.DEVNULL)
    run("pg_ctl", "-D", data, "-l", str(Path(directory) / "log"),
        "-o", f"-c listen_addresses='' -k {directory} -c unix_socket_permissions=0700",
        "-w", "start", stdout=subprocess.DEVNULL)

    def query(sql, application="m41-check"):
        return run(
            "psql", "-XqAt", "-v", "ON_ERROR_STOP=1",
            input=sql,
            env={**env, "PGAPPNAME": application, "PGOPTIONS": "-c statement_timeout=8000"},
            capture_output=True, text=True,
        ).stdout.strip()

    def check(actual, expected):
        if actual != expected:
            raise AssertionError(f"Expected {expected!r}, got {actual!r}")

    try:
        print(query("show server_version"))
        query("""
        create table balances (
          id integer primary key, on_hand integer not null,
          held integer not null default 0 check (held between 0 and on_hand)
        );
        create table requests (id text primary key, demand jsonb not null, active boolean not null);
        create table movements (
          event text primary key, pool integer not null references balances, delta integer not null
        );
        insert into balances values (1,10,0),(2,2,0),(3,0,0);

        create function hold(key text, demand jsonb) returns text language plpgsql as $$
        declare item record; prior requests%rowtype;
        begin
          insert into requests values (key,demand,true) on conflict do nothing;
          if not found then
            select * into strict prior from requests where id=key for update;
            return case when prior.demand=demand then 'replay' else 'conflict' end;
          end if;
          for item in select k::integer as pool, v::integer as qty
            from jsonb_each_text(demand) as entries(k,v) order by 1
          loop
            update balances set held=held+item.qty where id=item.pool
            and item.qty>0 and on_hand-held>=item.qty;
            if not found then raise exception 'insufficient' using errcode='P0002'; end if;
          end loop;
          return 'held';
        exception when no_data_found then
          return 'insufficient';
        end;
        $$;

        create function release_hold(key text) returns boolean language plpgsql as $$
        declare saved jsonb; item record;
        begin
          update requests set active=false where id=key and active returning demand into saved;
          if not found then return false; end if;
          for item in select k::integer as pool, v::integer as qty
            from jsonb_each_text(saved) as entries(k,v) order by 1
          loop
            update balances set held=held-item.qty where id=item.pool;
          end loop;
          return true;
        end;
        $$;
        """)
        with concurrent.futures.ThreadPoolExecutor(2) as workers:
            first = workers.submit(query, """begin; select hold('A','{"1":6}');
                select pg_sleep(2); commit;""", "m41-A")
            deadline = time.monotonic() + 3
            while query("""select exists(select from pg_stat_activity
                where application_name='m41-A' and wait_event='PgSleep')""") != "t":
                if time.monotonic() > deadline:
                    raise TimeoutError("First transaction never reached the overlap point")
                time.sleep(0.03)
            other = workers.submit(query, """select hold('B','{"1":8}');""", "m41-B")
            deadline = time.monotonic() + 1.5
            while query("""select exists(select from pg_stat_activity
                where application_name='m41-B' and cardinality(pg_blocking_pids(pid))>0)""") != "t":
                if time.monotonic() > deadline:
                    raise TimeoutError("Second transaction never waited on the first")
                time.sleep(0.03)
            check(first.result().strip(), "held")
            check(other.result(), "insufficient")
        check(query("select on_hand-held from balances where id=1"), "4")
        check(query("select string_agg(id,',') from requests"), "A")
        check(query("""select hold('prepacked','{"2":1}');"""), "held")
        check(query("select held from balances order by id"), "6\n1\n0")
        check(query("select release_hold('prepacked');"), "t")
        check(query("""select hold('A','{"1":6}'),hold('A','{"1":8}');"""), "replay|conflict")
        check(query("select release_hold('A');"), "t")
        check(query("select release_hold('A');"), "f")
        check(query("select held from balances where id=1"), "0")
        check(query("""select hold('multi-fail','{"2":3,"1":3}');"""), "insufficient")
        check(query("select sum(held),count(*) from balances"), "0|3")
        check(query("select count(*) from requests where id='multi-fail'"), "0")
        check(query("""select hold('arbitrary','{"2":1,"1":7}');"""), "held")
        check(query("select held from balances order by id"), "7\n1\n0")
        check(query("select release_hold('arbitrary');"), "t")
        query("""begin;
          update balances set on_hand=on_hand-6 where id=1;
          insert into movements values ('convert-out',1,-6);
          update balances set on_hand=on_hand+1 where id=3;
          insert into movements values ('convert-in',3,1);
          commit;""")
        check(query("select (select sum(on_hand*case when id=3 then 6 else 1 end) from balances),"
                    "(select count(*) from movements)"), "12|2")
        try:
            query("""begin; update balances set on_hand=on_hand+1 where id=1;
              insert into movements values ('convert-in',1,1); commit;""")
        except subprocess.CalledProcessError as error:
            assert "duplicate key" in error.stderr
        else:
            raise AssertionError("Duplicate ledger event was accepted")
        check(query("select on_hand from balances where id=1"), "4")
        try:
            query("update balances set on_hand=-1 where id=1")
        except subprocess.CalledProcessError as error:
            assert "check constraint" in error.stderr
        else:
            raise AssertionError("Negative balance was accepted")
        print("PASS: contention, multi-pool rollback, independent pack, replay, release, conversion and ledger rollback")
    finally:
        run("pg_ctl", "-D", data, "-m", "fast", "-w", "stop", stdout=subprocess.DEVNULL)
