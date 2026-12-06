# Development status

Last updated: 2026-12-06 · version 0.8.0

## Milestones

| # | Milestone | State |
| --- | --- | --- |
| 1 | Architecture, foundation, premium dashboard | Done |
| 2 | Auth, PostgreSQL, project management | Done |
| 3 | Original story generation engine | Done |
| 4 | Story editing, continuity, evaluation, versioning | Done |
| 5 | Voice studio + local TTS | Done (preview-quality built-in voice; cloud TTS adapters written, unverified against live services) |
| 6 | Music and sound library | Done (catalogue intentionally empty; import + licence tracking + verification gate) |
| 7 | Image generation and scene planning | Done (placeholder provider built-in; cloud adapters written, unverified) |
| 8 | FFmpeg video production | Done (16:9 + 9:16, subtitles, music bed, title card, preview tier) |
| 9 | Shorts, thumbnails, creator tools | Done (heuristic extraction, labelled) |
| 10 | Security hardening and performance | Done — see docs/SECURITY.md; no external audit |
| 11 | Automated testing and CI/CD | Done — unit, integration, media pipeline, E2E API; Playwright specs written but not executed here |
| 12 | Production deployment and monitoring | Partially — Dockerfiles, compose, health endpoint, runbook. No live deployment performed. |
| 13 | SaaS billing architecture | Schema + ledger + plan gates done; **payments deliberately disabled** |

## Verified by execution in this environment

```
npm run typecheck                 → clean
npm run lint                      → clean (0 warnings)
npm test                          → 31 unit tests pass
npm run test:integration          → 10 tests pass against real PostgreSQL (incl. RLS isolation)
python -m unittest discover ...   → 12 media tests pass (incl. real 1080p FFmpeg render)
python scripts/with-embedded-db.py -- python scripts/smoke.py
                                  → 38 API/worker checks pass; render phase produces a ready MP4
```

## Known bugs and gaps

| # | Item | Severity | Notes |
| --- | --- | --- | --- |
| 1 | Built-in voice is robotic | Medium | Labelled `preview`; production needs a TTS provider |
| 2 | Placeholder artwork is not AI art | Medium | Labelled `placeholder`; production needs an image provider |
| 3 | Cloud TTS/image/LLM adapters not exercised against live services | Medium | Request shapes unit-tested with stubs only |
| 4 | No email verification / password reset | Medium | Needs a mail provider |
| 5 | Playwright specs not run | Low | Browser download blocked in this environment |
| 6 | Render throughput on 2 shared vCPU is ~0.4× realtime | Low | Hosting guidance in docs/PERFORMANCE.md |
| 7 | Subtitles are sentence-level, not word-level forced alignment | Low | Stated in the API response and UI |
| 8 | No team/workspace sharing | Low | Schema-ready (owner_id everywhere), not built |
| 9 | `postcss` advisory via Next 15's bundled version | Low | Build-time only; fixed by Next 16 upgrade |
| 10 | No rate-limit coordination across regions beyond the shared table | Low | Single table is fine at this scale |

## Next steps (in order)

1. Exercise the cloud provider adapters against a real key and record the results.
2. Add email verification + password reset.
3. Run Playwright in CI with a downloaded browser and cover register → render.
4. Team accounts: `workspaces` + membership table, RLS policies extended to membership.
5. Billing: Stripe subscription + webhook with signature verification behind the `billing` flag.
