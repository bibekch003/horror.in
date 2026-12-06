# Performance

Numbers below were measured in a constrained 2-vCPU container, which is slower than a typical $5 VPS.
They are reported as measured, not as targets.

## Frontend

- Shared JS: 103 kB gzip; heaviest route `/studio` 140 kB, `/projects/[id]` 124 kB.
- All data pages are server-rendered on demand (`force-dynamic`) with `loading.tsx` skeletons, so
  navigation shows structure immediately.
- The project page polls only while a job is active (3 s interval), and stops when nothing is running.
- Lists are capped server-side (projects 60, jobs 25, library 200) and paginated where the API allows.
- Icons are tree-shaken from `lucide-react`; no webfont download (system font stack).
- Debounced server-side search (`/projects?q=`), no client-side filtering of large arrays.

## Backend

- Pooled connections (`PG_POOL_MAX`, default 10) with `statement_timeout` 20 s.
- Indexes on every foreign key used for listing, plus partial indexes for the job claim query
  (`status IN ('pending','processing')`) and soft-deleted projects.
- The queue claim is one statement with `FOR UPDATE SKIP LOCKED`; no table scans under load.
- Fixed-window rate limiting is one upsert per check.
- Pagination everywhere; no unbounded `SELECT *`.

## Media (measured here)

| Operation | Measured | Notes |
| --- | --- | --- |
| Story generation (local engine, 5 min story) | ~0.2 s | Pure CPU, no network |
| Preview voice synthesis | ~6.5× faster than realtime | 10 s of audio in ~1.5 s |
| Placeholder image (1080p) | ~1.4 s | Was 18 s before optimisation |
| 1080p H.264 render | ~0.3–0.5× realtime | CPU-bound; 2 cores shared |
| 360p/10 fps draft render | ~0.6–0.9× realtime | Used for previews |

On a 4-vCPU box, x264 `veryfast` typically reaches 3–6× realtime at 1080p; the container used for these
measurements is the limiting factor, not the pipeline. Renders are queued, so slowness never blocks the
UI — progress is reported per scene.

## Guardrails

- `WORKER_CONCURRENCY` (default 2, max 8) bounds simultaneous renders.
- `MAX_RENDER_SECONDS` (default 900) kills a runaway render.
- `RENDER_FPS`, `RENDER_PRESET`, `RENDER_THREADS` tune throughput for small hosts.
- Temp directories are removed after every render, pass or fail.
- Intermediate assets are reused: a re-run never regenerates completed narration or images.
