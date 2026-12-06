import { query, queryOne, withTx } from "@/lib/db/pool";
import { conflict } from "@/lib/api";

export type JobKind =
  | "story"
  | "story_eval"
  | "narration"
  | "image"
  | "music_match"
  | "render"
  | "subtitles"
  | "shorts"
  | "thumbnail"
  | "reference_discovery";

export type JobStatus = "pending" | "processing" | "completed" | "failed" | "cancelled";

export interface Job {
  id: string;
  owner_id: string;
  project_id: string | null;
  kind: JobKind;
  status: JobStatus;
  progress: number;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  attempts: number;
  max_attempts: number;
  idempotency_key: string | null;
  scheduled_at: string;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

/** Media jobs are handled by the Python worker; text jobs by the Node worker. */
export const MEDIA_JOB_KINDS: JobKind[] = ["narration", "image", "render", "subtitles", "music_match"];
export const TEXT_JOB_KINDS: JobKind[] = ["story", "story_eval", "shorts", "thumbnail", "reference_discovery"];

export async function enqueueJob(input: {
  ownerId: string;
  projectId?: string | null;
  kind: JobKind;
  payload?: Record<string, unknown>;
  idempotencyKey?: string | null;
  priority?: number;
  maxAttempts?: number;
}): Promise<{ job: Job; deduplicated: boolean }> {
  const existing = input.idempotencyKey
    ? await queryOne<Job>(
        `SELECT * FROM generation_jobs WHERE owner_id = $1 AND idempotency_key = $2`,
        [input.ownerId, input.idempotencyKey],
      )
    : null;
  if (existing) return { job: existing, deduplicated: true };

  try {
    const row = await queryOne<Job>(
      `INSERT INTO generation_jobs (owner_id, project_id, kind, payload, idempotency_key, priority, max_attempts)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING *`,
      [
        input.ownerId,
        input.projectId ?? null,
        input.kind,
        JSON.stringify(input.payload ?? {}),
        input.idempotencyKey ?? null,
        input.priority ?? 5,
        input.maxAttempts ?? 3,
      ],
    );
    if (!row) throw new Error("Job insert returned no row.");
    return { job: row, deduplicated: false };
  } catch (err) {
    // Unique violation on the idempotency index = concurrent duplicate click.
    if ((err as { code?: string }).code === "23505" && input.idempotencyKey) {
      const row = await queryOne<Job>(
        `SELECT * FROM generation_jobs WHERE owner_id = $1 AND idempotency_key = $2`,
        [input.ownerId, input.idempotencyKey],
      );
      if (row) return { job: row, deduplicated: true };
    }
    throw err;
  }
}

export async function getJob(ownerId: string, jobId: string): Promise<Job | null> {
  return queryOne<Job>(`SELECT * FROM generation_jobs WHERE id = $1 AND owner_id = $2`, [jobId, ownerId]);
}

export async function listProjectJobs(ownerId: string, projectId: string, limit = 20): Promise<Job[]> {
  return query<Job>(
    `SELECT * FROM generation_jobs WHERE owner_id = $1 AND project_id = $2 ORDER BY created_at DESC LIMIT $3`,
    [ownerId, projectId, limit],
  );
}

export async function cancelJob(ownerId: string, jobId: string): Promise<Job | null> {
  return queryOne<Job>(
    `UPDATE generation_jobs
        SET status = 'cancelled', finished_at = now()
      WHERE id = $1 AND owner_id = $2 AND status IN ('pending','processing')
      RETURNING *`,
    [jobId, ownerId],
  );
}

/** Retry is only offered for jobs that actually failed, and only by the owner. */
export async function retryJob(ownerId: string, jobId: string): Promise<Job | null> {
  return queryOne<Job>(
    `UPDATE generation_jobs
        SET status = 'pending', progress = 0, error = NULL, attempts = 0,
            scheduled_at = now(), worker_id = NULL, started_at = NULL, finished_at = NULL
      WHERE id = $1 AND owner_id = $2 AND status IN ('failed','cancelled')
      RETURNING *`,
    [jobId, ownerId],
  );
}

export async function jobCounts(ownerId: string): Promise<Record<string, number>> {
  const rows = await query<{ status: JobStatus; count: string }>(
    `SELECT status, count(*)::text AS count FROM generation_jobs WHERE owner_id = $1 GROUP BY status`,
    [ownerId],
  );
  return Object.fromEntries(rows.map((r) => [r.status, Number(r.count)]));
}

export async function assertProjectOwned(ownerId: string, projectId: string): Promise<void> {
  const row = await queryOne<{ id: string }>(
    `SELECT id FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`,
    [projectId, ownerId],
  );
  if (!row) throw conflict("Project not found or you do not have access to it.");
}

export { withTx };
