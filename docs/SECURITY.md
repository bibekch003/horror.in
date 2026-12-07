# Security

Security here is a set of controls that are implemented **and tested**, plus an explicit list of what
is not covered. Nothing in this document claims the system is "secure"; it states what was built.

## Anonymous workspaces

When `REQUIRE_AUTH` is unset (the default), the first visit creates a guest account and a normal session.
The guest is a real row in `users` with `is_guest = true`, so every control below still applies: ownership
checks, RLS policies, asset key ownership and rate limits. Two visitors never share a workspace.

Trade-offs, stated plainly: a guest cannot recover their workspace from another device (the cookie is the
only key), guests are created per browser and rate-limited per IP (25/hour), and a public deployment will
accumulate guest rows. Set `REQUIRE_AUTH=1` to put the sign-in wall back — the auth code paths are
unchanged and still tested.

## Authentication and sessions

- Passwords hashed with scrypt (N=2^15, r=8, p=1, 64-byte key, 16-byte random salt), stored as
  `scrypt$N$r$p$salt$hash`. Verified with `timingSafeEqual`.
- A missing account is verified against a dummy hash, so login timing does not reveal whether an email
  exists.
- Session tokens are 32 random bytes, stored **hashed** (SHA-256) in `sessions`; the raw token only
  exists in an `HttpOnly`, `SameSite=Lax`, `Secure`-in-production cookie.
- Logout revokes the row server-side. Expiry is enforced in SQL, not in the client.
- `SESSION_COOKIE_SECURE=false` is the only way to turn off `Secure`; it exists for plain-HTTP staging.

## Authorisation

- Every API handler resolves the session server-side (`requireUser` / `requireAdmin`) and filters by
  `owner_id`. Client-side state is never trusted.
- Cross-tenant access returns 404, not 403, so IDs cannot be probed.
- Row Level Security on 19 tables, policies keyed on `app.user_id` set with `SET LOCAL` per
  transaction. Verified by an integration test that switches roles and asserts one tenant cannot read
  or write another's rows.
- Admin access is a `users.role` column; there is no API path to grant it. `scripts/create-admin.ts` is
  a CLI that needs database credentials.

## Request integrity

- CSRF: double-submit token bound to the session (`x-csrf-token` must equal the session's token) plus an
  `Origin` check against `APP_URL`. Verified by a test that omits the header and expects 403.
- Input validation with Zod at the boundary; unknown fields are stripped, enums and ranges enforced.
- Body size limit (256 KB) for JSON; 413 for oversize payloads.

## Rate limiting

PostgreSQL-backed fixed-window counters, one atomic upsert per check. Applied to register (5/hour),
login (10/15 min per IP, 8/15 min per email), project creation, story generation, regeneration, job
enqueue and uploads. Exceeding a limit returns 429 with a reset timestamp. Verified by a test that
trips the login limiter.

## Uploads

- Multipart only, 25 MB default cap, minimum size check.
- **Content is validated by magic bytes** (PNG/JPEG/WebP signatures), not the client's MIME type or file
  extension. A text file renamed `.png` is rejected with 415 — covered by the end-to-end test.
- Filenames are sanitised: path separators, `..` runs and control characters cannot reach the key.
- Files land outside the web root in object storage and are only served through an ownership-checked
  route.

## Secrets

- Read server-side only (`src/lib/env.ts`), validated once at startup.
- Never imported into a client component; the provider catalogue exposed to the UI contains labels and
  configured/unset flags, never key material.
- `.env*` is git-ignored; `.env.example` contains placeholders only.

## Injection and output

- All SQL uses parameterised queries (`pg` / `psycopg`). No string interpolation of user input.
- No `dangerouslySetInnerHTML` anywhere; React escapes by default.
- Storage paths are validated (`assertSafeKey`) against traversal, absolute paths and NUL bytes.
- Error responses are generic in production; details are logged server-side with the request path.

## Headers

Set in `next.config.ts` for every route: `Content-Security-Policy` (self-only, no inline scripts from
third parties, `frame-ancestors 'none'`), `X-Content-Type-Options`, `X-Frame-Options: DENY`,
`Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `no-store` on `/api/*`.
`X-Powered-By` is disabled.

## Auditing and error handling

`audit_logs` records auth events, project/story/job/asset actions, admin changes and rejected security
events (CSRF, rate limit) with actor, IP, user agent and a JSON detail blob. Audit writes never break a
request but never fail silently either.

## Supply chain

- `npm audit` is part of CI; the current state is documented in DEVELOPMENT_STATUS.md.
- Next.js was upgraded to a patched 15.x release after the initial install flagged CVE-2025-66478.
- Python dependencies are pinned in `worker/requirements.txt`.

## Not covered (known gaps)

- No email verification or password reset flow — password reset needs a mail provider.
- No 2FA/TOTP.
- No WAF or IP reputation; rate limits are per-process-independent but coarse.
- Secrets are environment variables; no KMS integration.
- No penetration test has been run. Treat this as "controls implemented and unit/integration tested",
  not "audited".

## Pre-deployment checklist

- [ ] `APP_URL` set to the HTTPS origin; `SESSION_COOKIE_SECURE` unset
- [ ] Database reachable only over TLS / private network, not publicly exposed
- [ ] App connects as a non-owner role (`horrify_app`) so RLS is enforced
- [ ] `npm run db:migrate` run by the deploy step, not the app
- [ ] `npm audit --omit=dev` reviewed
- [ ] Backups configured and a restore has been rehearsed (docs/DEPLOYMENT.md)
- [ ] Admin account created via CLI, not seeded in code
- [ ] Storage bucket is private; only `/api/assets` serves files
