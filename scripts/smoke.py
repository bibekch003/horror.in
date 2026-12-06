#!/usr/bin/env python3
"""End-to-end API smoke test against a real server, real PostgreSQL and the real worker.

    python3 scripts/with-embedded-db.py -- python3 scripts/smoke.py            # everything
    SMOKE_PHASE=api python3 scripts/smoke.py                                   # skip the render
    python3 scripts/smoke-render.py                                            # render phase only

It asserts what a user actually does: register, create a project, generate a
story, edit and save it, queue narration and images, run the worker, and verify
that another account cannot reach any of it.
"""
from __future__ import annotations

import http.cookiejar
import json
import os
import pathlib
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = os.environ.get("SMOKE_BASE_URL", "http://127.0.0.1:3100")
STATE_FILE = pathlib.Path(os.environ.get("SMOKE_STATE", "/tmp/horrify-smoke-state.json"))
PHASE = (os.environ.get("SMOKE_PHASE") or "all").lower()

PASS: list[str] = []
FAIL: list[str] = []


def check(name: str, condition: bool, detail: str = "") -> None:
    if condition:
        PASS.append(name)
        print(f"  PASS  {name}", flush=True)
    else:
        FAIL.append(f"{name} {detail}".strip())
        print(f"  FAIL  {name} {detail}", flush=True)


def load_state() -> dict:
    return json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else {}


def save_state(**kwargs) -> None:
    state = load_state()
    state.update(kwargs)
    STATE_FILE.write_text(json.dumps(state))


class Client:
    def __init__(self) -> None:
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def csrf(self) -> str:
        for cookie in self.jar:
            if cookie.name == "horrify_csrf":
                return cookie.value
        return ""

    def request(self, method: str, path: str, body: dict | None = None, headers: dict | None = None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f"{BASE}{path}", data=data, method=method)
        if data:
            req.add_header("content-type", "application/json")
        req.add_header("origin", BASE)
        for key, value in (headers or {}).items():
            req.add_header(key, value)
        try:
            with self.opener.open(req, timeout=120) as res:
                raw = res.read()
                ctype = res.headers.get("content-type", "")
                if "application/json" not in ctype:
                    # Binary payloads (MP4/WAV/PNG) must not be JSON-decoded.
                    return res.status, {"bytes": len(raw), "contentType": ctype}
                return res.status, json.loads(raw)
        except urllib.error.HTTPError as err:
            raw = err.read()
            try:
                return err.code, json.loads(raw)
            except json.JSONDecodeError:
                return err.code, {"raw": raw[:300].decode(errors="replace")}

    def post(self, path: str, body: dict | None = None, csrf: bool = True):
        return self.request("POST", path, body, {"x-csrf-token": self.csrf()} if csrf else {})

    def patch(self, path: str, body: dict):
        return self.request("PATCH", path, body, {"x-csrf-token": self.csrf()})

    def get(self, path: str):
        return self.request("GET", path)


def wait_for_server(timeout: float = 90.0) -> bool:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(f"{BASE}/api/health", timeout=3) as res:
                if res.status == 200:
                    return True
        except Exception:
            time.sleep(1.0)
    return False


def start_server() -> subprocess.Popen:
    env = os.environ.copy()
    env["NODE_ENV"] = "production"
    env["APP_URL"] = BASE
    env.setdefault("SESSION_COOKIE_SECURE", "false")
    env.setdefault("STORAGE_LOCAL_DIR", str(ROOT / "var" / "storage"))
    env.setdefault("WORKER_TEMP_DIR", str(ROOT / "var" / "work"))
    return subprocess.Popen(
        ["npx", "next", "start", "-p", "3100"],
        cwd=str(ROOT),
        env=env,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        start_new_session=True,
    )


def stop_server(server: subprocess.Popen) -> None:
    # `npx` spawns a detached next-server; kill the whole group or it keeps the
    # port and a CPU core busy.
    try:
        os.killpg(os.getpgid(server.pid), signal.SIGTERM)
    except ProcessLookupError:
        return
    try:
        server.wait(timeout=20)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(os.getpgid(server.pid), signal.SIGKILL)
        except ProcessLookupError:
            pass


def run_worker(limit: int = 8) -> None:
    started = time.time()
    proc = subprocess.run(
        [sys.executable, str(ROOT / "worker" / "main.py"), "--once", "--max-jobs", str(limit)],
        cwd=str(ROOT),
        env=os.environ.copy(),
        capture_output=True,
        text=True,
        timeout=280,
    )
    print(f"  (worker ran {round(time.time() - started)}s, exit {proc.returncode})", flush=True)
    if proc.returncode != 0 or os.environ.get("SMOKE_DEBUG"):
        print("--- worker stdout ---")
        print(proc.stdout[-3000:])
        print("--- worker stderr ---")
        print(proc.stderr[-3000:])


def migrate() -> None:
    print("› running migrations", flush=True)
    env = os.environ.copy()
    subprocess.run(["node", "scripts/migrate.mjs"], cwd=str(ROOT), env=env, check=True, capture_output=True)


def run_api_checks() -> None:
    print("\n[health]", flush=True)
    status, body = Client().get("/api/health")
    check("health returns 200", status == 200, str(status))
    check("health reports database ok", body.get("checks", {}).get("database", {}).get("ok") is True)

    print("\n[auth]", flush=True)
    alice = Client()
    email = f"smoke-{int(time.time())}@example.com"
    password = "a-very-long-password-1"
    status, body = alice.post("/api/auth/register", {"email": email, "password": password, "displayName": "Smoke Alice"}, csrf=False)
    check("register returns 201", status == 201, str(body)[:200])
    check("session cookie set", bool(alice.csrf()))

    status, body = alice.get("/api/auth/session")
    check("session returns the user", status == 200 and (body.get("data") or {}).get("user", {}).get("email") == email)

    status, _ = alice.post("/api/projects", {"title": "No CSRF"}, csrf=False)
    check("mutation without CSRF token is rejected", status == 403, str(status))

    anon = Client()
    status, _ = anon.get("/api/projects")
    check("unauthenticated read is rejected", status == 401, str(status))

    status, _ = anon.post("/api/auth/login", {"email": email, "password": "wrong-password-value"}, csrf=False)
    check("wrong password is rejected", status == 401, str(status))

    print("\n[project + story]", flush=True)
    status, body = alice.post("/api/projects", {"title": "Smoke: The Second Hour", "genre": "psychological_horror"})
    check("project created", status == 201, str(body)[:200])
    project_id = (body.get("data") or {}).get("id")
    check("project id returned", bool(project_id))

    config = {
        "genre": "psychological_horror",
        "durationMinutes": 1,
        "perspective": "third_limited",
        "setting": "a rented flat above a shuttered shop",
        "characters": "Mira, Arun",
        "mood": "quiet dread",
        "suspenseLevel": 4,
        "pacing": "slow_burn",
        "dialogueIntensity": 3,
        "ending": "ambiguous",
        "language": "English",
        "audience": "mature",
        "narratorPersonality": "measured, low and unhurried",
    }
    status, body = alice.post(f"/api/projects/{project_id}/story", {"config": config, "preferProvider": False})
    check("story generated", status == 200, str(body)[:300])
    data = body.get("data") or {}
    story_id = data.get("storyId")
    check("story has scenes", (data.get("sceneCount") or 0) >= 5, str(data.get("sceneCount")))
    check("engine is reported honestly", data.get("engine") == "local-deterministic", str(data.get("engine")))
    check("evaluation present", isinstance((data.get("evaluation") or {}).get("overall"), int))

    status, body = alice.get(f"/api/stories/{story_id}")
    original_body = ((body.get("data") or {}).get("story") or {}).get("body", "")
    check("story body is stored", len(original_body) > 500, str(len(original_body)))

    edited = original_body + "\n\nA final line, added by the smoke test."
    status, body = alice.patch(f"/api/stories/{story_id}", {"body": edited, "changeSummary": "smoke edit"})
    check("story edit saves a new version", status == 200 and (body.get("data") or {}).get("version") == 2, str(body)[:200])

    status, body = alice.post(f"/api/stories/{story_id}/regenerate", {"sectionIndex": 1})
    check("section regeneration works", status == 200 and "body" in (body.get("data") or {}), str(status))

    status, body = alice.post(f"/api/stories/{story_id}/evaluate")
    check("evaluation endpoint works", status == 200 and "overall" in ((body.get("data") or {}).get("evaluation") or {}))

    print("\n[isolation]", flush=True)
    bob = Client()
    bob.post(
        "/api/auth/register",
        {"email": f"smoke-bob-{int(time.time())}@example.com", "password": "another-long-password-2", "displayName": "Smoke Bob"},
        csrf=False,
    )
    status, _ = bob.get(f"/api/projects/{project_id}")
    check("another user cannot read the project", status == 404, str(status))
    status, _ = bob.get(f"/api/stories/{story_id}")
    check("another user cannot read the story", status == 404, str(status))
    status, _ = bob.post(f"/api/projects/{project_id}/jobs", {"kind": "narration", "options": {}})
    check("another user cannot queue work on the project", status == 404, str(status))

    print("\n[queue + worker]", flush=True)
    status, body = alice.post(f"/api/projects/{project_id}/jobs", {"kind": "image", "options": {}})
    check("image job queued", status == 200, str(body)[:200])
    status, body2 = alice.post(f"/api/projects/{project_id}/jobs", {"kind": "image", "options": {}})
    check("duplicate click is deduplicated", (body2.get("data") or {}).get("deduplicated") is True)

    status, body = alice.post(f"/api/projects/{project_id}/jobs", {"kind": "narration", "options": {"presetId": "narrator-deep"}})
    check("narration job queued", status == 200, str(body)[:200])

    run_worker(limit=4)

    status, body = alice.get(f"/api/projects/{project_id}")
    scenes = (body.get("data") or {}).get("scenes", [])
    check("scenes have images after worker", bool(scenes) and all(s.get("image_key") for s in scenes), f"{sum(1 for s in scenes if s.get('image_key'))}/{len(scenes)}")
    check("scenes have audio after worker", bool(scenes) and all(s.get("audio_key") for s in scenes), f"{sum(1 for s in scenes if s.get('audio_key'))}/{len(scenes)}")

    status, body = alice.get(f"/api/jobs?projectId={project_id}")
    jobs = (body.get("data") or {}).get("jobs", [])
    check("worker completed the queued jobs", len([j for j in jobs if j["status"] == "completed"]) >= 2, str([j["status"] for j in jobs]))
    check("no job failed", not any(j["status"] == "failed" for j in jobs), str([j.get("error") for j in jobs if j["status"] == "failed"]))

    save_state(email=email, password=password, projectId=project_id, storyId=story_id)

    print("\n[uploads]", flush=True)
    fake = pathlib.Path("/tmp/fake.png")
    fake.write_bytes(b"not really a png, just text pretending" * 4)
    boundary = "----smoke"
    payload = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"fake.png\"\r\n"
        f"Content-Type: image/png\r\n\r\n"
    ).encode() + fake.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(f"{BASE}/api/uploads", data=payload, method="POST")
    req.add_header("content-type", f"multipart/form-data; boundary={boundary}")
    req.add_header("origin", BASE)
    req.add_header("x-csrf-token", alice.csrf())
    try:
        with alice.opener.open(req, timeout=60) as res:
            upload_status = res.status
    except urllib.error.HTTPError as err:
        upload_status = err.code
    check("fake image upload is rejected", upload_status == 415, str(upload_status))

    print("\n[rate limiting]", flush=True)
    limited = False
    limiter = Client()
    codes: list[int] = []
    for _ in range(20):
        status, _ = limiter.post("/api/auth/login", {"email": email, "password": "another-wrong-one"}, csrf=False)
        codes.append(status)
        if status == 429:
            limited = True
            break
    check("login rate limit engages", limited, str(codes))

    print("\n[pages]", flush=True)
    for path in ["/", "/login", "/dashboard", "/studio", "/projects", "/library", "/references", "/settings"]:
        status, _ = alice.get(path)
        check(f"page {path} renders", status == 200, str(status))


def purge_rate_limits() -> None:
    """The API phase deliberately trips the login limiter; clear the buckets so
    the render phase can sign in. This is a test-only operation."""
    try:
        import psycopg

        with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
            conn.execute("DELETE FROM rate_limits")
    except Exception as exc:  # pragma: no cover - test helper
        print(f"  (could not purge rate limits: {exc})")


def run_render_checks() -> None:
    state = load_state()
    if not state.get("projectId"):
        check("smoke state available for render", False)
        return
    purge_rate_limits()
    alice = Client()
    status, _ = alice.post("/api/auth/login", {"email": state["email"], "password": state["password"]}, csrf=False)
    check("login with saved credentials", status == 200, str(status))

    print("\n[render]", flush=True)
    status, body = alice.post(
        f"/api/projects/{state['projectId']}/jobs",
        {"kind": "render", "options": {"profile": "long", "includeSubtitles": True, "includeIntro": True, "previewQuality": True}},
    )
    check("render job queued", status == 200, str(body)[:200])
    run_worker(limit=2)

    status, body = alice.get(f"/api/projects/{state['projectId']}")
    exports = (body.get("data") or {}).get("exports", [])
    ready = [e for e in exports if e["status"] == "ready"]
    check("render produced a ready export", len(ready) >= 1, str([(e["status"], e.get("error")) for e in exports]))
    if ready:
        key = ready[0]["storage_key"]
        check("export has a storage key", bool(key))
        check("export duration is sensible", float(ready[0].get("duration_seconds") or 0) > 3)
        check("export file is non-trivial", int(ready[0].get("size_bytes") or 0) > 20_000)
        status, _ = alice.get(f"/api/assets/{key}")
        check("owner can stream the export", status == 200, str(status))

        outsider = Client()
        outsider.post(
            "/api/auth/register",
            {"email": f"outsider-{int(time.time())}@example.com", "password": "outsider-long-password-3", "displayName": "Outsider"},
            csrf=False,
        )
        status, _ = outsider.get(f"/api/assets/{key}")
        check("another user cannot stream the export", status in (401, 403), str(status))
        save_state(exportKey=key)


def main() -> int:
    migrate()
    print("› starting next server", flush=True)
    server = start_server()
    try:
        if not wait_for_server():
            out = server.stdout.read() if server.stdout else ""
            print("server did not become healthy")
            print(out[-3000:])
            return 1
        if PHASE != "render":
            run_api_checks()
        if PHASE in ("all", "render"):
            run_render_checks()
        else:
            print("\n[render] skipped (SMOKE_PHASE=api)", flush=True)
    finally:
        stop_server(server)

    print(f"\n{len(PASS)} passed, {len(FAIL)} failed", flush=True)
    for f in FAIL:
        print(f"  - {f}")
    return 1 if FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
