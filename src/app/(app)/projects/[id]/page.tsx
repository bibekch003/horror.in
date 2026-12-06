import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/auth/session";
import { query, queryOne } from "@/lib/db/pool";
import { ProjectWorkspace } from "@/components/project/project-workspace";
import { VOICE_PRESETS } from "@/lib/voice/presets";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const current = await getSession();
  if (!current) return { title: "Project" };
  const project = await queryOne<{ title: string }>(
    `SELECT title FROM projects WHERE id = $1 AND owner_id = $2`,
    [id, current.user.id],
  );
  return { title: project?.title ?? "Project" };
}

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const current = await getSession();
  if (!current) return null;
  const { id } = await params;
  const userId = current.user.id;

  const project = await queryOne<{
    id: string;
    title: string;
    description: string | null;
    genre: string;
    format: string;
    status: string;
    created_at: string;
    updated_at: string;
  }>(`SELECT id, title, description, genre, format, status, created_at, updated_at
        FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`, [id, userId]);
  if (!project) notFound();

  const [stories, scenes, jobs, exports, voices, versions, music] = await Promise.all([
    query(`SELECT id, title, logline, body, word_count, status, engine, engine_note, version, config, evaluation, continuity, updated_at
             FROM stories WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC`, [id, userId]),
    query(`SELECT id, story_id, position, title, narration, visual_prompt, duration_seconds, image_key, audio_key, status
             FROM scenes WHERE project_id = $1 AND owner_id = $2 ORDER BY position ASC`, [id, userId]),
    query(`SELECT id, kind, status, progress, error, result, created_at, finished_at
             FROM generation_jobs WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 20`, [id, userId]),
    query(`SELECT id, profile, status, storage_key, duration_seconds, size_bytes, created_at, error, manifest
             FROM video_exports WHERE project_id = $1 AND owner_id = $2 ORDER BY created_at DESC LIMIT 10`, [id, userId]),
    query(`SELECT id, name, provider, provider_voice, language, accent, gender, speed, pitch, style, is_default
             FROM voice_profiles WHERE owner_id = $1 ORDER BY created_at ASC`, [userId]),
    query(`SELECT v.version, v.change_summary, v.created_at FROM story_versions v
             JOIN stories s ON s.id = v.story_id
            WHERE s.project_id = $1 AND s.owner_id = $2 ORDER BY v.version DESC LIMIT 12`, [id, userId]),
    query(`SELECT id, title, kind, category, duration_seconds, licence_type, attribution, commercial_use, verified
             FROM music_assets WHERE (owner_id IS NULL OR owner_id = $1) AND kind = 'music'
            ORDER BY verified DESC, title ASC LIMIT 50`, [userId]),
  ]);

  return (
    <ProjectWorkspace
      project={project}
      stories={stories as never}
      scenes={scenes as never}
      jobs={jobs as never}
      exports={exports as never}
      voices={voices as never}
      versions={versions as never}
      music={music as never}
      presets={VOICE_PRESETS}
      credits={current.user.creditBalance}
    />
  );
}
