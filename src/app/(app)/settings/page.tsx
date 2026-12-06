import type { Metadata } from "next";
import Link from "next/link";
import { getSession } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";
import { providerCatalogue, activeProviders } from "@/lib/providers/catalogue";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/primitives";
import { VOICE_PRESETS } from "@/lib/voice/presets";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const current = await getSession();
  if (!current) return null;
  const voices = await query<{ id: string; name: string; provider: string; provider_voice: string; is_default: boolean }>(
    `SELECT id, name, provider, provider_voice, is_default FROM voice_profiles WHERE owner_id = $1 ORDER BY created_at ASC`,
    [current.user.id],
  );
  const catalogue = providerCatalogue();
  const active = activeProviders();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <p className="label">Settings</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">Account and providers</h1>
      </header>

      <Card>
        <CardHeader>
          <h2 className="text-[14px] font-semibold">Account</h2>
          <Badge tone={current.user.role === "admin" ? "ember" : "neutral"}>{current.user.role}</Badge>
        </CardHeader>
        <CardBody>
          <dl className="grid gap-4 sm:grid-cols-2">
            <div>
              <dt className="label">Name</dt>
              <dd className="mt-1 text-[13px]">{current.user.displayName}</dd>
            </div>
            <div>
              <dt className="label">Email</dt>
              <dd className="mt-1 text-[13px]">{current.user.email}</dd>
            </div>
            <div>
              <dt className="label">Plan</dt>
              <dd className="mt-1 text-[13px] capitalize">{current.user.plan}</dd>
            </div>
            <div>
              <dt className="label">Credits</dt>
              <dd className="mt-1 text-[13px] tabular-nums">{current.user.creditBalance}</dd>
            </div>
          </dl>
          <p className="mt-4 text-2xs leading-5 text-content-faint">
            Payments are not enabled. Credits are recorded in an append-only ledger so balances stay auditable.
            {current.user.role === "admin" ? (
              <>
                {" "}
                <Link href="/admin" className="text-ember-bright hover:underline">
                  Open the admin console
                </Link>
                .
              </>
            ) : null}
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-[14px] font-semibold">Provider status</h2>
          <span className="text-2xs text-content-faint">Replaceable at any time</span>
        </CardHeader>
        <CardBody className="space-y-4">
          {(["llm", "tts", "image", "video", "storage"] as const).map((group) => (
            <div key={group}>
              <p className="label mb-1.5">{group}</p>
              <ul className="space-y-1.5">
                {(catalogue[group] ?? []).map((p) => (
                  <li key={`${group}-${p.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-[13px]">
                        {p.label}
                        {active[group] === p.id ? <span className="ml-2 text-2xs text-ember-bright">active</span> : null}
                      </p>
                      <p className="text-2xs leading-5 text-content-faint">{p.note}</p>
                    </div>
                    <Badge tone={p.configured ? "success" : "neutral"}>{p.configured ? "available" : "not configured"}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-2xs leading-5 text-content-faint">
            Configure these with environment variables — see <code className="text-content-muted">.env.example</code> and{" "}
            <code className="text-content-muted">docs/PROVIDERS.md</code>. Keys are read server-side only and never sent to the browser.
          </p>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-[14px] font-semibold">Voice profiles</h2>
          <Badge tone="neutral">{voices.length}</Badge>
        </CardHeader>
        <CardBody className="divide-y divide-line/70">
          {voices.length === 0 ? (
            <p className="py-2 text-[13px] text-content-muted">
              No saved profiles. Choose a preset in a project&apos;s Voice tab to use one immediately.
            </p>
          ) : (
            voices.map((v) => (
              <div key={v.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="text-[13px]">{v.name}</p>
                  <p className="text-2xs text-content-faint">
                    {v.provider} · {v.provider_voice}
                  </p>
                </div>
                {v.is_default ? <Badge tone="forest">default</Badge> : null}
              </div>
            ))
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-[14px] font-semibold">Narrator presets</h2>
        </CardHeader>
        <CardBody className="grid gap-2 sm:grid-cols-2">
          {VOICE_PRESETS.map((p) => (
            <div key={p.id} className="rounded-lg border border-line px-3 py-2">
              <p className="text-[13px]">{p.label}</p>
              <p className="text-2xs leading-5 text-content-faint">{p.description}</p>
            </div>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
