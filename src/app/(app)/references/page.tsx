import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/primitives";
import { ReferenceForm } from "@/components/reference-form";

export const metadata: Metadata = { title: "References" };
export const dynamic = "force-dynamic";

export default async function ReferencesPage() {
  const current = await getSession();
  if (!current) return null;

  const [sources, knowledge] = await Promise.all([
    query<{ id: string; title: string; source_type: string; licence: string; status: string; attribution: string | null; created_at: string }>(
      `SELECT id, title, source_type, licence, status, attribution, created_at FROM reference_sources
        WHERE owner_id IS NULL OR owner_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [current.user.id],
    ),
    query<{ id: string; kind: string; title: string; content: string; tags: string[] }>(
      `SELECT id, kind, title, content, tags FROM knowledge_entries
        WHERE approved = true AND (owner_id IS NULL OR owner_id = $1) ORDER BY created_at ASC`,
      [current.user.id],
    ),
  ]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <p className="label">References</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">Research and reference library</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-content-muted">
          Craft knowledge and structure notes are used to steer the story engine. External material enters a review
          queue and is never ingested automatically.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Approved knowledge</h2>
              <Badge tone="forest">{knowledge.length} entries</Badge>
            </CardHeader>
            <CardBody className="space-y-4">
              {knowledge.length === 0 ? (
                <p className="text-[13px] text-content-muted">No approved entries.</p>
              ) : (
                knowledge.map((k) => (
                  <article key={k.id} className="space-y-1.5 border-b border-line/60 pb-3 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[13px] font-medium">{k.title}</h3>
                      <Badge tone="neutral">{k.kind.replace(/_/g, " ")}</Badge>
                    </div>
                    <p className="text-xs leading-5 text-content-muted">{k.content}</p>
                    <p className="text-2xs text-content-faint">{k.tags.join(" · ")}</p>
                  </article>
                ))
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Submitted sources</h2>
              <Badge tone="neutral">{sources.length}</Badge>
            </CardHeader>
            <CardBody className="divide-y divide-line/70">
              {sources.length === 0 ? (
                <EmptyState
                  icon={<BookOpen size={18} />}
                  title="Nothing submitted"
                  description="Upload public-domain or licensed notes. They stay out of generation until reviewed."
                  className="border-0 py-6"
                />
              ) : (
                sources.map((s) => (
                  <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-[13px]">{s.title}</p>
                      <p className="text-2xs text-content-faint">
                        {s.source_type.replace(/_/g, " ")} · {s.licence}
                        {s.attribution ? ` · ${s.attribution}` : ""}
                      </p>
                    </div>
                    <Badge tone={s.status === "approved" ? "success" : s.status === "rejected" ? "danger" : "warning"}>
                      {s.status.replace(/_/g, " ")}
                    </Badge>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>

        <ReferenceForm />
      </div>
    </div>
  );
}
