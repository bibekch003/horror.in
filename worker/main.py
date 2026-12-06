"""Media worker entrypoint.

Run as its own process, separate from the web app:
    python worker/main.py            # long-running loop
    python worker/main.py --once     # drain the queue once, then exit (CI/tests)

Design notes:
* Jobs are claimed with SELECT ... FOR UPDATE SKIP LOCKED, so any number of
  workers can run without double-processing.
* Concurrency is bounded (WORKER_CONCURRENCY) so a single box cannot start an
  unlimited number of FFmpeg renders.
* SIGTERM/SIGINT finish the current job before exiting (graceful shutdown).
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import signal
import sys
import threading
import time
import traceback
from concurrent.futures import ThreadPoolExecutor

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from config import Config  # noqa: E402
from db import Db  # noqa: E402
from jobs import MEDIA_HANDLERS, JobError  # noqa: E402
from storage import build_storage  # noqa: E402

VERSION = "0.8.0"
KINDS = list(MEDIA_HANDLERS.keys())

logging.basicConfig(
    level=os.environ.get("LOG_LEVEL", "INFO").upper(),
    format='{"level":"%(levelname)s","ts":"%(asctime)s","msg":"%(message)s"}',
)
log = logging.getLogger("horrify-worker")

stop = threading.Event()


def _handle_signal(signum: int, _frame) -> None:
    log.info("signal %s received — finishing current job then exiting", signum)
    stop.set()


def process_job(db: Db, storage, cfg: Config, job: dict) -> None:
    handler = MEDIA_HANDLERS.get(job["kind"])
    if handler is None:
        db.fail(job["id"], f"No handler for job kind '{job['kind']}' on the media worker.", None)
        return
    started = time.time()
    try:
        result = handler(db, storage, cfg, job)
        db.complete(job["id"], result)
        log.info(
            json.dumps(
                {
                    "event": "job.completed",
                    "job": str(job["id"]),
                    "kind": job["kind"],
                    "seconds": round(time.time() - started, 2),
                }
            )
        )
    except JobError as exc:
        db.fail(job["id"], str(exc), "30 seconds")
        log.warning(json.dumps({"event": "job.failed", "job": str(job["id"]), "kind": job["kind"], "error": str(exc)}))
    except Exception as exc:  # unexpected: keep the worker alive, report clearly
        traceback.print_exc()
        db.fail(job["id"], f"Unexpected worker error: {exc}", "60 seconds")
        log.error(json.dumps({"event": "job.crashed", "job": str(job["id"]), "error": str(exc)}))


def main() -> int:
    parser = argparse.ArgumentParser(description="HORRIFY AI media worker")
    parser.add_argument("--once", action="store_true", help="process the queue once and exit")
    parser.add_argument("--max-jobs", type=int, default=0, help="stop after N jobs (0 = unlimited)")
    args = parser.parse_args()

    cfg = Config.load()
    if not cfg.database_url:
        log.error("DATABASE_URL is not set — the worker cannot start.")
        return 2

    db = Db(cfg.database_url)
    try:
        storage = build_storage(cfg)
    except Exception as exc:
        log.error("storage initialisation failed: %s", exc)
        return 2

    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)

    processed = 0
    failed = 0
    in_flight: set[str] = set()
    lock = threading.Lock()

    def run(job: dict) -> None:
        nonlocal processed, failed
        with lock:
            in_flight.add(str(job["id"]))
        try:
            process_job(db, storage, cfg, job)
            with lock:
                processed += 1
        finally:
            with lock:
                in_flight.discard(str(job["id"]))

    log.info(
        json.dumps(
            {
                "event": "worker.started",
                "worker": cfg.worker_id,
                "kinds": KINDS,
                "concurrency": cfg.concurrency,
                "storage": storage.__class__.__name__,
                "tts": cfg.tts_provider,
                "image": cfg.image_provider,
            }
        )
    )

    with ThreadPoolExecutor(max_workers=cfg.concurrency) as pool:
        last_beat = 0.0
        while not stop.is_set():
            now = time.time()
            if now - last_beat > 5:
                try:
                    db.heartbeat(cfg.worker_id, ",".join(KINDS), None, processed, failed, VERSION)
                except Exception as exc:
                    log.warning("heartbeat failed: %s", exc)
                last_beat = now

            if len(in_flight) >= cfg.concurrency:
                time.sleep(0.2)
                continue

            job = db.claim(cfg.worker_id, KINDS)
            if job:
                pool.submit(run, job)
                if args.max_jobs and processed >= args.max_jobs:
                    break
                continue

            if args.once:
                # Drain mode: keep going until nothing is left, then stop.
                if not in_flight:
                    break
                time.sleep(0.05)
                continue
            time.sleep(cfg.poll_seconds)

        pool.shutdown(wait=True)

    log.info(json.dumps({"event": "worker.stopped", "processed": processed, "failed": failed}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
