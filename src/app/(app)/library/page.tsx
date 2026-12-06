import type { Metadata } from "next";
import { Music4 } from "lucide-react";
import { getSession } from "@/lib/auth/session";
import { query } from "@/lib/db/pool";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/primitives";
import { formatDuration } from "@/lib/util/text";
import { MusicImportForm } from "@/components/music-import-form";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const current = await getSession();
  if (!current) return null;

  const tracks = await query<{
    id: string;
    title: string;
    kind: string;
    category: string;
    duration_seconds: string | null;
    licence_type: string;
    licence_url: string | null;
    attribution: string | null;
    commercial_use: boolean;
    verified: boolean;
  }>(
    `SELECT id, title, kind, category, duration_seconds, licence_type, licence_url, attribution, commercial_use, verified
       FROM music_assets WHERE owner_id IS NULL OR owner_id = $1
      ORDER BY verified DESC, kind ASC, title ASC LIMIT 200`,
    [current.user.id],
  );

  const music = tracks.filter((t) => t.kind === "music");
  const sfx = tracks.filter((t) => t.kind === "sfx");
  const verifiedCount = tracks.filter((t) => t.verified).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <p className="label">Library</p>
        <h1 className="mt-2 font-display text-2xl font-semibold">Music and sound</h1>
        <p className="mt-1 max-w-2xl text-[13px] leading-6 text-content-muted">
          {tracks.length === 0
            ? "The catalogue is empty. Import audio you have the right to use — licences are recorded but never assumed."
            : `${tracks.length} assets · ${verifiedCount} with a verified licence. Only verified commercial-use tracks can be used as a music bed.`}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Music beds</h2>
              <Badge tone="neutral">{music.length}</Badge>
            </CardHeader>
            <CardBody className="divide-y divide-line/70">
              {music.length === 0 ? (
                <p className="py-2 text-[13px] text-content-muted">No music imported yet.</p>
              ) : (
                music.map((t) => <TrackRow key={t.id} track={t} />)
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Sound effects</h2>
              <Badge tone="neutral">{sfx.length}</Badge>
            </CardHeader>
            <CardBody className="divide-y divide-line/70">
              {sfx.length === 0 ? (
                <p className="py-2 text-[13px] text-content-muted">No effects imported yet.</p>
              ) : (
                sfx.map((t) => <TrackRow key={t.id} track={t} />)
              )}
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <MusicImportForm />
          <Card>
            <CardHeader>
              <h2 className="text-[14px] font-semibold">Licensing rules</h2>
            </CardHeader>
            <CardBody className="space-y-2 text-xs leading-5 text-content-muted">
              <p>Every asset stores its licence type, URL, attribution text and commercial-use flag.</p>
              <p>New imports are unverified. An administrator verifies the licence before the asset can be used in a render.</p>
              <p>HORRIFY AI never infers that an asset is commercially usable from its presence online.</p>
            </CardBody>
          </Card>
        </div>
      </div>

      {tracks.length === 0 ? (
        <EmptyState
          icon={<Music4 size={20} />}
          title="No audio in the library"
          description="Import a track with its licence details to make it available as a music bed in the video studio."
        />
      ) : null}
    </div>
  );
}

function TrackRow({ track }: { track: { id: string; title: string; category: string; duration_seconds: string | null; licence_type: string; attribution: string | null; commercial_use: boolean; verified: boolean; licence_url: string | null } }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-[13px] text-content">{track.title}</p>
        <p className="text-2xs text-content-faint">
          {track.category.replace(/_/g, " ")}
          {track.duration_seconds ? ` · ${formatDuration(Number(track.duration_seconds))}` : ""}
          {track.attribution ? ` · ${track.attribution}` : ""}
        </p>
      </div>
      <div className="flex items-center gap-1.5">
        <Badge tone={track.commercial_use ? "forest" : "neutral"}>{track.commercial_use ? "commercial" : "non-commercial"}</Badge>
        <Badge tone={track.verified ? "success" : "warning"}>{track.verified ? "verified" : "unverified"}</Badge>
      </div>
    </div>
  );
}
