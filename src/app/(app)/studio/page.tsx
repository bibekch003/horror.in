import type { Metadata } from "next";
import { getSession } from "@/lib/auth/session";
import { StudioForm } from "@/components/studio-form";
import { activeProviders } from "@/lib/providers/catalogue";

export const metadata: Metadata = { title: "Story studio" };
export const dynamic = "force-dynamic";

export default async function StudioPage() {
  const current = await getSession();
  if (!current) return null;
  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-7">
        <p className="label">Story studio</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">Build a production from one idea</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-content-muted">
          The engine writes an original story, splits it into scenes, and gives each scene a visual prompt and a
          narration length. You can edit every section afterwards.
        </p>
      </header>
      <StudioForm credits={current.user.creditBalance} providers={activeProviders()} />
    </div>
  );
}
