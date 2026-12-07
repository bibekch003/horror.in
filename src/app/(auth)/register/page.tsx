import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { guestModeEnabled } from "@/lib/auth/guest";
import { AuthForm } from "@/components/auth/auth-form";
import { SetupBanner } from "@/components/setup-banner";

export const metadata: Metadata = { title: "Create account" };
export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (guestModeEnabled()) redirect("/dashboard");
  const session = await getSession();
  if (session) redirect("/dashboard");
  return (
    <div>
      <h1 className="font-display text-2xl font-semibold">Create your studio</h1>
      <p className="mt-1.5 text-[13px] text-content-muted">
        Free creator plan — 60 generation credits, no card required.
      </p>
      <SetupBanner />
      <div className="mt-7">
        <AuthForm mode="register" />
      </div>
    </div>
  );
}
