import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { guestModeEnabled, provisionGuestSession } from "@/lib/auth/guest";

export const dynamic = "force-dynamic";

/**
 * Entry point for anonymous use: creates the workspace (if needed) and forwards
 * to the requested page. Route Handlers may set cookies; Server Components may not.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const nextParam = url.searchParams.get("next") ?? "/dashboard";
  // Only ever redirect to a local path.
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";

  const existing = await getSession();
  if (existing) return NextResponse.redirect(new URL(next, url.origin));

  if (!guestModeEnabled()) {
    return NextResponse.redirect(new URL(`/login?next=${encodeURIComponent(next)}`, url.origin));
  }

  const userId = await provisionGuestSession();
  if (!userId) {
    return new NextResponse(
      "Too many workspaces were created from this network in the last hour. Please try again later.",
      { status: 429, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }
  return NextResponse.redirect(new URL(next, url.origin));
}
