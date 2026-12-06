import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import { getSession, requestMeta, safeEqual, type Session, type SessionUser } from "@/lib/auth/session";
import { env, isProduction } from "@/lib/env";
import { rateLimit } from "@/lib/security/rate-limit";
import { audit } from "@/lib/security/audit";
import { friendlyDbError } from "@/lib/db/errors";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, details?: unknown) => new HttpError(400, "bad_request", msg, details);
export const unauthorized = (msg = "Sign in to continue.") => new HttpError(401, "unauthorized", msg);
export const forbidden = (msg = "You do not have access to this resource.") => new HttpError(403, "forbidden", msg);
export const notFound = (msg = "Not found.") => new HttpError(404, "not_found", msg);
export const conflict = (msg: string) => new HttpError(409, "conflict", msg);
export const tooMany = (msg: string, resetAt?: Date) =>
  new HttpError(429, "rate_limited", msg, resetAt ? { resetAt: resetAt.toISOString() } : undefined);

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ ok: true, data }, { status: 200, ...init });
}

export function created<T>(data: T) {
  return NextResponse.json({ ok: true, data }, { status: 201 });
}

/**
 * Wraps a route handler: converts thrown HttpError/ZodError into a stable JSON
 * envelope and makes sure internal details never leak in production.
 */
export function route<Ctx>(fn: (req: Request, ctx: Ctx) => Promise<Response>) {
  return async (req: Request, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (err) {
      if (err instanceof HttpError) {
        const body: Record<string, unknown> = { ok: false, error: { code: err.code, message: err.message } };
        if (err.details !== undefined) body.error = { ...(body.error as object), details: err.details };
        return NextResponse.json(body, { status: err.status });
      }
      if (err instanceof ZodError) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: "validation_error",
              message: "Some fields need attention.",
              details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
            },
          },
          { status: 422 },
        );
      }
      const dbError = friendlyDbError(err);
      if (dbError) {
        console.error(JSON.stringify({ level: "error", msg: "database error", code: (err as { code?: string }).code, error: (err as Error).message }));
        return NextResponse.json(
          { ok: false, error: { code: dbError.code, message: dbError.message } },
          { status: dbError.status },
        );
      }
      const message = (err as Error)?.message ?? "Unknown error";
      console.error(JSON.stringify({ level: "error", msg: "unhandled route error", error: message, path: new URL(req.url).pathname }));
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "internal_error",
            message: isProduction() ? "Something went wrong on our side. The error was logged." : message,
          },
        },
        { status: 500 },
      );
    }
  };
}

export async function requireUser(): Promise<{ user: SessionUser; session: Session }> {
  const current = await getSession();
  if (!current) throw unauthorized();
  return current;
}

export async function requireAdmin(): Promise<{ user: SessionUser; session: Session }> {
  const current = await requireUser();
  if (current.user.role !== "admin") throw forbidden("Administrator access required.");
  return current;
}

/** Rejects cross-site form posts. SameSite=Lax cookies plus this check. */
export async function assertSameOrigin(req: Request): Promise<void> {
  const origin = req.headers.get("origin");
  const appUrl = env().APP_URL;
  if (!origin) return; // non-browser client (curl, server-to-server) — CSRF does not apply
  let expected: string;
  try {
    expected = new URL(appUrl).origin;
  } catch {
    expected = appUrl;
  }
  if (origin !== expected) {
    await audit({ action: "security.csrf_rejected", meta: { origin, expected } });
    throw forbidden("Request origin is not allowed.");
  }
}

/** Double-submit CSRF: header token must equal the token bound to the session. */
export async function assertCsrf(req: Request, session: Session): Promise<void> {
  await assertSameOrigin(req);
  const header = req.headers.get("x-csrf-token");
  if (!header || !safeEqual(header, session.csrfToken)) {
    await audit({ action: "security.csrf_rejected", actorId: session.userId, meta: { reason: "token_mismatch" } });
    throw forbidden("Security token missing or invalid. Refresh the page and try again.");
  }
}

const MAX_JSON_BYTES = 256 * 1024;

export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) throw badRequest("Expected application/json body.");
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES) throw new HttpError(413, "payload_too_large", "Request body is too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw badRequest("Body is not valid JSON.");
  }
  return schema.parse(raw);
}

/** Applies a named rate limit and throws a 429 with retry metadata. */
export async function enforceRateLimit(name: string, limit: number, windowSeconds: number, actor?: string) {
  const meta = await requestMeta();
  const bucket = `${name}:${actor ?? meta.ip ?? "anon"}`;
  const result = await rateLimit(bucket, limit, windowSeconds);
  if (!result.ok) {
    await audit({ action: "security.rate_limited", actorId: actor, ip: meta.ip, meta: { bucket: name } });
    throw tooMany("Too many requests. Please slow down and try again shortly.", result.resetAt);
  }
  return result;
}
