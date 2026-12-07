# HORRIFY AI — Engineering Audit

Date: 7 December 2026
Scope: full repository at `bibekch003/horror.in`, plus the deployed site at
`bibekch003.github.io/horror.in`.
Method: static inspection, measurement, and execution of the existing test suites.
No source files were modified to produce this report.

---

## 1. What exists

| Component | Path | Lines | Status |
| --- | --- | ---: | --- |
| Static studio (live) | `docs/` | 1,890 | Deployed on GitHub Pages |
| Next.js application | `src/` | 8,656 | Written, never deployed |
| Python media worker | `worker/` | 2,262 | Written, never run in production |
| SQL migrations | `db/migrations` | 557 | Applied only in tests |
| Scripts / tests | `scripts/`, `tests/` | 1,424 | Run locally and in CI |

Total: about 14,800 lines across **two independent production systems**.

### 1.1 The central architectural finding

There are two applications, and the one users actually use is the weaker one.

- **`docs/studio.html`** (1,000 lines, 31 kB of inline JavaScript in a single
  `<script>`) is what GitHub Pages serves. It has no server, no accounts, no
  persistence, no database and no tests.
- **`src/`** is a Next.js 15 application with 27 API routes, PostgreSQL with row
  level security, session authentication, rate limiting on 15 endpoints,
  security headers, and an FFmpeg worker. It has never been deployed, so no user
  has ever seen it.

Every serious complaint in the project history — "nothing is saved", "the story
is the same", "the video crashes", "the narration is robotic" — traces back to
this split. The static page is being asked to do a server's job.

**Recommendation:** declare `src/` + `worker/` canonical, deploy it, and keep
`docs/` as the marketing site plus a *demo* that clearly says so. Do not delete
the studio: it is the only thing currently online.

---

## 2. Issues by priority

### P0 — blocking

**P0-1 · No canonical application; duplicate production systems.**
`docs/` and `src/` implement overlapping features (story generation, scenes,
narration, video) with different code. Fixes are applied twice or to the wrong
copy. *Affected:* everything. *Fix:* pick `src/` as canonical, document it in
README, and reduce `docs/studio.html` to a demo that links to the app.

**P0-2 · The live surface has zero automated tests.**
`tests/unit`, `tests/integration`, `worker/tests` all target `src/` and `worker/`.
Nothing tests `docs/`. Consequently every regression in the live product
(frame drops, OOM crash, silent audio, `VideoFrame` error) was found by a user,
not by CI. *Fix:* a headless-browser suite over `docs/studio.html`, or retire the
page as above.

**P0-3 · 31 kB of inline JavaScript in one script tag.**
`docs/studio.html` holds all logic, markup and CSS in one file with no modules,
no bundling step and no linting. It cannot be unit tested and every edit risks
the whole page. *Fix:* split into ES modules under `docs/lib/`, load with
`<script type="module">`.

**P0-4 · Real-time capture is the wrong architecture for rendering.**
The system-voice path records the tab in real time; it depends on the tab staying
visible and on `getDisplayMedia` (Chrome/Edge only). Backgrounded tabs produced a
5:25 file with 685 frames. *Fix:* keep the WebCodecs path as primary, and treat
live capture as an explicitly labelled fallback.

**P0-5 · Narration quality.**
The built-in voice is a 16 kHz formant synthesiser. It is not intelligible enough
for narration and cannot be improved by tuning. *Fix:* the Next.js app already has
provider adapters (Kokoro, Piper, ElevenLabs, OpenAI-compatible). Deploying it is
the fix.

### P1 — serious

**P1-1 · Accessibility.**
`docs/studio.html`: **0** `aria-*` attributes, **no `<h1>`**, 18 `<label>`s with no
programmatic association, 5 `role` attributes, and one media query for the whole
interface. Keyboard order is DOM order; focus is visible but not managed on tab
changes. *Fix:* add landmarks, a heading hierarchy, `aria-labelledby` on panels,
`aria-live` for job status, and roving focus for tabs.

**P1-2 · Responsive coverage.**
One breakpoint (`max-width: 1000px`). Between 360 px and 1000 px the brief panel,
tabs and video controls are untested; long scene prompts can overflow. *Fix:* add
a 640 px and a 420 px breakpoint, test at 360/768/1024/1440.

**P1-3 · SEO incomplete.**
`docs/index.html` has description and Open Graph title/description, but no
`og:image`, no canonical URL, and there is **no `sitemap.xml` and no `robots.txt`**.
`studio.html` and `demo.html` are indexable although they are tools, not content.
*Fix:* add sitemap, robots, canonical, `og:image`; `noindex` the studio.

**P1-4 · Error handling in the live studio.**
8 `try/catch` blocks across 31 kB of JavaScript. Several asynchronous paths are
unguarded: `decodeAudioData` on import, `getDisplayMedia`, `speechSynthesis`
voice loading, `localStorage` in private mode (partly handled). Failures surface
as a stalled UI rather than a message. *Fix:* wrap every async entry point,
surface failures in the existing error box, add a global `unhandledrejection`
handler.

**P1-5 · State loss.**
Nothing persists. Reloading the studio discards the brief, the story, the scenes,
the narration and any imported audio. There is no autosave and no version
history. *Fix:* `localStorage` autosave of the brief and last story; IndexedDB for
imported audio. The Next.js app already has projects, versions and scenes.

**P1-6 · The Next.js application is unverified since the last change.**
`npm run typecheck` and `next build` could not be executed in this environment
(`node_modules` was lost to a sandbox restart; reinstalling is possible but takes
minutes). CI runs both, but CI has never run on this repository — the workflow
files were never uploaded because the token lacked the `Workflows` permission.
*Fix:* upload `.github/workflows/*` (needs the permission), then verify build and
tests in CI.

**P1-7 · Three implementations of the same ideas.**
Artwork exists in `worker/image.py` and `docs/lib/art.js`; voice in
`worker/tts.py`, `worker/tts_formant.py` and `docs/lib/audio.js`; the story engine
in `src/lib/story/` and its bundle `docs/engine.js`. Two of these drift apart
silently. *Fix:* the story engine is already shared by bundling — do the same for
art and audio, or accept the duplication and pin it with a shared fixture test.

### P2 — should fix

**P2-1** · No loading skeletons; long operations (narration synthesis, encoding)
block the main thread with only a text status.
**P2-2** · The studio has no project list, rename, duplicate or delete.
**P2-3** · Provider configuration is compile-time only in `src/`; there is no
settings UI to change provider, model or voice without redeploying.
**P2-4** · `DEVELOPMENT_STATUS.md` claims 27 completed items that have not been
re-verified since the code changed; some are now inaccurate.
**P2-5** · No error tracking or monitoring endpoint usage in the live site.
**P2-6** · Images are procedural placeholders; the UI labels them, but the export
does not stamp the label into the file.

### P3 — nice to have

**P3-1** · No caching headers on GitHub Pages assets (defaults are acceptable).
**P3-2** · `docs/lib/recorder.js` is a 31 kB minified bundle with no sourcemap.
**P3-3** · No `prefers-reduced-motion` handling in the studio (index.html has it).
**P3-4** · No internationalisation scaffolding in the live site.

---

## 3. What is genuinely working

Verified by inspection and by the test suites that exist:

- **Story engine** — deterministic, 5 genre ladders, three horror skeletons
  rotating by seed, story-wide sentence memory. Measured: 5-minute story, 0
  repeated sentences; 15-minute, 2–3.
- **Next.js security baseline** — scrypt with explicit `maxmem`, session cookies,
  CSRF double-submit, rate limiting on 15 endpoints, RLS policies with a
  restricted app role, audit log, security headers including CSP.
- **Database** — 6 migrations, portable SQL, verified by 10 integration tests
  against real PostgreSQL (including RLS isolation and a 12-way concurrent
  credit decrement).
- **Media pipeline** — 12 Python tests including a real 1080p H.264 render with
  audio and burned-in subtitles.
- **WebCodecs recorder** — verified to produce a container with both a VP9 video
  track and an Opus audio track (checked with ffmpeg).
- **No secrets in the repository** — scanned for API keys, tokens and passwords;
  the only match is a test fixture password.

## 4. What is not working, stated plainly

- Real AI imagery: not implemented in the live site. Placeholder art only.
- Real narration: a synthesiser, not a voice. The natural option is the browser's
  own TTS, captured live, Chrome/Edge only.
- Accounts, saving, projects, sharing: exist in `src/`, not deployed.
- MP4 export: the browser produces WebM; MP4 needs the server's FFmpeg.
- CI has never executed on this repository.

---

## 5. Recommended milestones

**M1 — Verify the canonical app (1 session).** Install dependencies, run
`typecheck`, `lint`, unit, integration and media tests; fix anything broken;
upload the two workflow files so CI runs from now on. *Exit:* green CI on `main`.

**M2 — Deploy the real app (1 session).** Render + managed PostgreSQL + worker
service, migrations on deploy, health check verified, first account created.
*Exit:* a URL where a user can register, create a project and generate a story.

**M3 — Real story quality (1 session).** Wire an LLM provider into the deployed
app; move the craft-aware prompt from the static studio into
`src/lib/story/llm.ts` so both paths share it. *Exit:* a story a human would call
good, generated server-side.

**M4 — Real voice (1 session).** Configure a TTS provider, verify chunked
narration, voice consistency and WAV/MP3 export. *Exit:* narration that sounds
like a person.

**M5 — Real images and video (1–2 sessions).** Image provider, scene assets, then
FFmpeg render to MP4 16:9 and 9:16 with subtitles and music. *Exit:* a downloadable
MP4 produced by the worker.

**M6 — Studio UX (1–2 sessions).** Rebuild the workspace UI in `src/` with the
scene editor, autosave and job progress. *Exit:* the workflow is usable without
the static page.

**M7 — Harden and document (1 session).** Accessibility pass, sitemap/robots,
provider settings UI, status document rewritten from evidence.

Retire `docs/studio.html` to a demo at M6, once the deployed app covers it.
