# Deployment

Two profiles. Both use the same source, migrations and worker image.

---

## Profile A — zero budget (local development)

Requirements: Node 20+, Python 3.12+, PostgreSQL 14+ (local install or a free managed tier),
FFmpeg on `PATH`, Git.

```bash
cp .env.example .env.local     # DATABASE_URL=postgresql://postgres:postgres@localhost:5432/horrify
npm install
npm run db:migrate
npm run dev                    # http://localhost:3000

python3 -m pip install -r worker/requirements.txt
python3 worker/main.py         # second terminal
```

Free tiers and their real limits (verify current terms before relying on them):

| Service | Free allowance | What breaks first |
| --- | --- | --- |
| Neon / Supabase Postgres | ~0.5 GB storage, sleeps when idle | Cold start on first query; connection limits |
| Cloudflare R2 | 10 GB storage, no egress fee | 10 GB fills fast with video |
| Vercel Hobby | Serverless functions, 10 s default timeout | Long story generation; **no long renders** |
| Render / Fly free | Spins down, 512 MB RAM | FFmpeg renders need CPU and memory |
| GitHub Actions | 2,000 min/month private repos | Renders in CI burn minutes quickly |

Consequences, stated plainly:

- **Video rendering does not belong on a free serverless host.** Run the worker on a machine with a
  real CPU (your laptop, a small VPS, or a container host) and point it at the same database and bucket.
- Vercel Hobby's 10 s function limit is below a typical LLM story generation. Either keep the built-in
  engine (fast) or host the web app where you control the timeout.
- Local file storage is fine locally; for anything remote, use S3-compatible storage so the web app and
  worker see the same objects.

## First deploy: the four things that break

A fresh deployment fails in one of four ways. Each is now self-diagnosing — open `/api/health` and it names the cause.

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Something went wrong" on sign-in | Schema missing (migrations never ran) | Automatic since 0.8.1 (`MIGRATE_ON_BOOT` defaults on). Otherwise `npm run db:migrate`. |
| Every page slow, then 500 | Database paused (free tier) or unreachable | Wake it, or use an always-on plan; `DATABASE_URL` must include `?sslmode=require` for most hosts |
| Uploads vanish after redeploy | Local storage on a serverless host | `STORAGE_DRIVER=s3` (R2/B2/S3) or `supabase` |
| Jobs stay "pending" forever | No media worker running | Deploy `worker/Dockerfile` as a background worker — it cannot run on serverless |

Run the checklist anywhere the app runs:

```bash
npm run doctor        # env, database, migrations, queue, storage, ffmpeg
```

`GET /api/health` returns `200` with `ready: true` when the database and schema are usable, and `503` with a `fix` hint per failing check otherwise.

## Profile B — production

```bash
# 1. Database (managed Postgres: Supabase, Neon, RDS, Cloud SQL)
export DATABASE_URL='postgresql://...?sslmode=require'
npm run db:migrate

# 2. Object storage (private bucket)
export STORAGE_DRIVER=s3 S3_ENDPOINT=... S3_BUCKET=... S3_ACCESS_KEY_ID=... S3_SECRET_ACCESS_KEY=...

# 3. Web (Docker image or Vercel)
docker build -t horrify-web .
docker run -p 3000:3000 --env-file .env.production horrify-web

# 4. Worker (separate host, real CPU)
docker build -f worker/Dockerfile -t horrify-worker .
docker run --env-file .env.production horrify-worker

# 5. Administrator
npx tsx scripts/create-admin.ts you@example.com "a-long-password"
```

### Recommended hosting

| Piece | Option | Notes |
| --- | --- | --- |
| Web | Vercel, Render, Fly.io, or a VPS behind Caddy/Nginx | Needs Node runtime, not static hosting |
| Database | Neon, Supabase, RDS | Enable PITR backups |
| Storage | Cloudflare R2 or S3 | Private bucket; app streams through `/api/assets` |
| Worker | Fly.io / Render background worker / VPS with Docker | 2+ vCPU, 2 GB RAM for 1080p renders |
| Monitoring | Sentry (errors) + UptimeRobot (health) | `/api/health` returns 200/503 |

### GitHub Pages will not host this app

Pages serves static files only. HORRIFY AI needs a Node server and PostgreSQL. The repository includes
CI that builds and verifies; deploying the running site means Vercel/Render/Fly (or your own box).

### Health, backups, restore

- `GET /api/health` → `{status, checks:{database, queue, storage}}`, 503 when anything is down. Use it as
  the platform healthcheck (the Dockerfile does).
- Backups: `pg_dump --format=custom` nightly to object storage; keep 14 daily + 4 weekly. For managed
  Postgres enable point-in-time recovery instead.
- Restore rehearsal:
  ```bash
  createdb horrify_restore
  pg_restore --dbname=horrify_restore --no-owner backup.dump
  DATABASE_URL=postgresql://.../horrify_restore npm run db:status
  ```
- Data export: the schema is portable SQL; `pg_dump` output loads into any PostgreSQL 14+. Assets are
  plain objects in a bucket; keys are recorded in `audio_assets`, `image_assets`, `video_exports`.

### Environment checklist before first deploy

`DATABASE_URL`, `APP_URL`, storage credentials, `NODE_ENV=production`, at least one provider if you want
production-quality output, `WORKER_CONCURRENCY` sized to the worker's CPU, and an admin account created
by CLI. Do not deploy with development credentials; do not expose the database publicly.
