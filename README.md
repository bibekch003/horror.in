# HORRIFY AI

Provider-independent AI storytelling and cinematic production platform. One idea in — an original
story, a scene plan, narration, licensed sound, a rendered video and vertical shorts out.

Built to be swapped, not locked in: every AI, storage and auth integration sits behind an interface
with at least two implementations, and the whole product keeps working when an optional provider is
missing. What produced each asset is recorded in the database and shown in the UI.

---

## What works today (honest list)

| Area | Status |
| --- | --- |
| Use without an account (anonymous private workspace per browser) | Working, tested |
| Account creation, login, sessions, CSRF, rate limits | Working, available when `REQUIRE_AUTH=1` |
| PostgreSQL schema + Row Level Security + migrations | Working, tested against real PostgreSQL |
| Project + story generation (12 genres, 1–90 min, perspective/mood/pacing/dialogue/ending controls) | Working |
| Story editing, per-section regeneration, version history + restore | Working, tested |
| Continuity checks and quality scoring | Working (transparent heuristics, labelled as such) |
| Scene planning with visual prompts and timings | Working |
| Narration (chunked TTS, voice presets, WAV/MP3) | Working — **preview-quality built-in voice**; production voices need a TTS provider |
| Images | Working — **procedural placeholder artwork**; real image models optional |
| Video rendering (FFmpeg, 16:9 1080p and 9:16 vertical, subtitles, music bed, title card) | Working, tested |
| Shorts extraction, thumbnails | Working (heuristic scoring, labelled) |
| Music/sound library with licence tracking | Working; catalogue starts empty by design |
| Admin console, feature flags, audit log | Working |
| Billing / payments | **Not enabled** — credit ledger only, no payment processing |
| Team accounts, project sharing | **Not built** |

Anything labelled *preview* or *placeholder* says so in the API response and in the UI. Nothing here
pretends a fallback was the requested provider.

## Quick start (zero budget)

```bash
# 1. Node 20+, Python 3.12+, PostgreSQL 14+, FFmpeg on PATH
cp .env.example .env.local          # set DATABASE_URL
npm install
npm run db:migrate                  # applies db/migrations/*.sql
npm run dev                         # web app on :3000

# 2. In a second terminal — the media worker
python3 -m pip install -r worker/requirements.txt
python3 worker/main.py

# 3. First administrator (there is no remote path to admin)
npx tsx scripts/create-admin.ts you@example.com "a-long-password"
```

No API keys are required to run the full pipeline end to end. Without them you get the built-in story
engine, the preview voice and placeholder artwork — all clearly labelled.

### Sign-in is optional

By default there is no login wall: the first visit creates an **anonymous workspace** — a real user row
flagged `is_guest`, private to that browser — and drops you straight into the dashboard. Every ownership
check, RLS policy and asset key works exactly as it does for a registered account, so two visitors never
see each other's projects.

- Want a different workspace? **Start a fresh workspace** in the sidebar.
- Want accounts back? Set `REQUIRE_AUTH=1`. `/login` and `/register` are untouched and become the entry
  point again.
- Guest rows are cheap; `pruneEmptyGuests()` in `src/lib/auth/guest.ts` removes guests with no projects.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` / `build` / `start` | Web app |
| `npm run db:migrate` | Apply migrations (plain Node, no build step) |
| `npm run db:status` | Applied migrations + row counts (read-only) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, zero warnings allowed |
| `npm test` | Unit tests (Vitest) |
| `npm run test:integration` | Integration tests against a real embedded PostgreSQL |
| `python -m unittest discover -s worker/tests -t .` | Media pipeline tests incl. a real FFmpeg render |
| `python scripts/with-embedded-db.py -- python scripts/smoke.py` | End-to-end API + worker + render |
| `npm run worker` | Media worker |

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — modules, data flow, decisions
- [Security](docs/SECURITY.md) — controls, what is tested, what is not
- [Providers](docs/PROVIDERS.md) — every adapter and how to swap it
- [Deployment](docs/DEPLOYMENT.md) — Profile A (zero budget) and Profile B (production)
- [Design system](docs/DESIGN-SYSTEM.md) — tokens and components
- [Licensing](docs/LICENSING.md) — music/reference rules
- [Plans](docs/PLANS.md) — credit model
- [Performance](docs/PERFORMANCE.md) — measured numbers and limits
- [Development status](DEVELOPMENT_STATUS.md) — milestone log, bugs, gaps

## Layout

```
src/app                 routes (pages + API handlers)
src/lib                 env, db, auth, security, providers, story engine, jobs, storage
src/components          design system + feature UI
db/migrations           portable SQL, applied in filename order
worker/                 Python media worker (TTS, images, FFmpeg, subtitles)
scripts                 migrate / db-status / create-admin / smoke / embedded DB harness
tests                   vitest unit + integration
e2e                     Playwright specs (browser download required to run)
```

## Licence

Proprietary. See [LICENSE](LICENSE).
