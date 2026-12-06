#!/usr/bin/env python3
"""Runs a command against a throwaway embedded PostgreSQL instance.

Used by `npm run test:integration` and CI so integration tests exercise a real
PostgreSQL server (RLS, SKIP LOCKED, constraints) without any infrastructure.

    python3 scripts/with-embedded-db.py -- npx vitest run tests/integration
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import pathlib

def main() -> int:
    argv = sys.argv[1:]
    if argv and argv[0] == "--":
        argv = argv[1:]
    if not argv:
        print("usage: with-embedded-db.py -- <command...>", file=sys.stderr)
        return 2

    import pgserver

    # Fresh cluster per run by default: tests must not see another run's rows.
    if os.environ.get("PGDATA_DIR"):
        pgdata = os.environ["PGDATA_DIR"]
    else:
        pgdata = tempfile.mkdtemp(prefix="horrify-pg-")
    pathlib.Path(pgdata).mkdir(parents=True, exist_ok=True)
    server = pgserver.get_server(pgdata, cleanup_mode="stop")
    uri = server.get_uri()
    if "postgresql://" not in uri:
        uri = f"postgresql://{uri}"
    env = os.environ.copy()
    env["DATABASE_URL"] = uri
    env.setdefault("APP_URL", "http://localhost:3000")
    env.setdefault("NODE_ENV", "test")
    print(f"[embedded-db] ready: {uri.split('@')[-1]}", file=sys.stderr)
    try:
        return subprocess.call(argv, env=env)
    finally:
        # Server keeps running for the life of this process only.
        pass

if __name__ == "__main__":
    sys.exit(main())
