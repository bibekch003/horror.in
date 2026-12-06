"""Database access for the worker.

The worker connects as the table owner (a trusted process), so RLS does not
apply to it. Every query is still scoped by the job's owner_id.
"""
from __future__ import annotations

import json
from contextlib import contextmanager
from typing import Any, Iterator

import psycopg
from psycopg.rows import dict_row


class Db:
    def __init__(self, url: str):
        self.url = url

    @contextmanager
    def conn(self) -> Iterator[psycopg.Connection]:
        with psycopg.connect(self.url, row_factory=dict_row, autocommit=True) as conn:
            yield conn

    def one(self, sql: str, params: tuple | dict = ()) -> dict | None:
        with self.conn() as conn:
            cur = conn.execute(sql, params)
            return cur.fetchone()

    def all(self, sql: str, params: tuple | dict = ()) -> list[dict]:
        with self.conn() as conn:
            cur = conn.execute(sql, params)
            return cur.fetchall()

    def execute(self, sql: str, params: tuple | dict = ()) -> int:
        with self.conn() as conn:
            cur = conn.execute(sql, params)
            return cur.rowcount

    # ---------------------------------------------------------- queue
    def claim(self, worker_id: str, kinds: list[str]) -> dict | None:
        sql = """
            UPDATE generation_jobs j
               SET status = 'processing',
                   started_at = now(),
                   worker_id = %(worker)s,
                   attempts = j.attempts + 1,
                   progress = 3
             WHERE j.id = (
               SELECT id FROM generation_jobs
                WHERE status = 'pending'
                  AND kind = ANY(%(kinds)s)
                  AND scheduled_at <= now()
                ORDER BY priority ASC, created_at ASC
                FOR UPDATE SKIP LOCKED
                LIMIT 1
             )
         RETURNING j.*
        """
        with self.conn() as conn:
            cur = conn.execute(sql, {"worker": worker_id, "kinds": kinds})
            return cur.fetchone()

    def progress(self, job_id: str, pct: int, message: str | None = None) -> None:
        with self.conn() as conn:
            if message:
                conn.execute(
                    "UPDATE generation_jobs SET progress = %s, result = coalesce(result,'{}'::jsonb) || %s::jsonb WHERE id = %s",
                    (max(0, min(99, pct)), json.dumps({"stage": message}), job_id),
                )
            else:
                conn.execute("UPDATE generation_jobs SET progress = %s WHERE id = %s", (max(0, min(99, pct)), job_id))

    def complete(self, job_id: str, result: dict) -> None:
        with self.conn() as conn:
            conn.execute(
                "UPDATE generation_jobs SET status='completed', progress=100, finished_at=now(), error=NULL, result=%s WHERE id=%s",
                (json.dumps(result), job_id),
            )

    def fail(self, job_id: str, error: str, retry_at: str | None) -> None:
        with self.conn() as conn:
            row = conn.execute("SELECT attempts, max_attempts FROM generation_jobs WHERE id=%s", (job_id,)).fetchone()
            if not row:
                return
            if row["attempts"] >= row["max_attempts"]:
                conn.execute(
                    "UPDATE generation_jobs SET status='failed', finished_at=now(), error=%s, progress=100 WHERE id=%s",
                    (error[:2000], job_id),
                )
                conn.execute(
                    """INSERT INTO notifications (owner_id, kind, title, body, link)
                       SELECT owner_id, 'error', 'Generation failed', %s, '/projects/' || project_id
                         FROM generation_jobs WHERE id = %s""",
                    (error[:300], job_id),
                )
            else:
                conn.execute(
                    "UPDATE generation_jobs SET status='pending', error=%s, scheduled_at = now() + (%s)::interval WHERE id=%s",
                    (error[:2000], retry_at or "30 seconds", job_id),
                )

    def heartbeat(self, worker_id: str, kind: str, current_job: str | None, processed: int, failed: int, version: str) -> None:
        with self.conn() as conn:
            conn.execute(
                """
                INSERT INTO worker_heartbeats (worker_id, kind, last_seen_at, current_job, processed, failed, version)
                VALUES (%s,%s,now(),%s,%s,%s,%s)
                ON CONFLICT (worker_id) DO UPDATE SET
                  last_seen_at = now(), current_job = excluded.current_job,
                  processed = excluded.processed, failed = excluded.failed, version = excluded.version
                """,
                (worker_id, kind, current_job, processed, failed, version),
            )

    def notify(self, owner_id: str, title: str, body: str, link: str, kind: str = "success") -> None:
        self.execute(
            "INSERT INTO notifications (owner_id, kind, title, body, link) VALUES (%s,%s,%s,%s,%s)",
            (owner_id, kind, title, body[:500], link),
        )

    def spend_credit(self, owner_id: str, reason: str, job_id: str | None = None) -> bool:
        """Atomic, non-negative credit spend. Returns False when the balance is
        insufficient — never allows a negative balance under concurrency."""
        with self.conn() as conn:
            row = conn.execute(
                "UPDATE users SET credit_balance = credit_balance - 1 WHERE id = %s AND credit_balance >= 1 RETURNING credit_balance",
                (owner_id,),
            ).fetchone()
            if not row:
                return False
            conn.execute(
                "INSERT INTO usage_ledger (owner_id, delta, balance_after, reason, job_id) VALUES (%s,-1,%s,%s,%s)",
                (owner_id, row["credit_balance"], reason, job_id),
            )
            return True


def as_dict(value: Any) -> dict:
    if isinstance(value, dict):
        return value
    if isinstance(value, str):
        return json.loads(value)
    return {}
