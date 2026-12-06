import { assertCsrf, enforceRateLimit, ok, requireUser, route, HttpError } from "@/lib/api";
import { env } from "@/lib/env";
import { objectKey, storage } from "@/lib/storage";
import { queryOne } from "@/lib/db/pool";
import { audit } from "@/lib/security/audit";

const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
];

/**
 * Upload validation is done on bytes, not on the client-supplied MIME type:
 * an executable renamed to .png is rejected here.
 */
export const POST = route(async (req: Request) => {
  const { user, session } = await requireUser();
  await assertCsrf(req, session);
  await enforceRateLimit("upload", 30, 3600, user.id);

  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) throw new HttpError(400, "bad_request", "Expected a multipart upload.");

  const form = await req.formData();
  const file = form.get("file");
  const projectId = String(form.get("projectId") ?? "");
  const sceneId = form.get("sceneId") ? String(form.get("sceneId")) : null;
  if (!(file instanceof File)) throw new HttpError(400, "bad_request", "No file was provided.");

  const maxBytes = env().MAX_UPLOAD_MB * 1024 * 1024;
  if (file.size > maxBytes) throw new HttpError(413, "payload_too_large", `Files must be under ${env().MAX_UPLOAD_MB} MB.`);
  if (file.size < 64) throw new HttpError(400, "bad_request", "That file is empty.");

  const bytes = Buffer.from(await file.arrayBuffer());
  const signature = SIGNATURES.find((s) => s.test(bytes));
  if (!signature) throw new HttpError(415, "unsupported_media_type", "Only PNG, JPEG and WebP images are accepted.");

  const project = projectId
    ? await queryOne<{ id: string }>(`SELECT id FROM projects WHERE id = $1 AND owner_id = $2 AND deleted_at IS NULL`, [projectId, user.id])
    : null;
  if (projectId && !project) throw new HttpError(404, "not_found", "Project not found.");

  const key = objectKey(user.id, "uploads", `upload.${signature.ext}`);
  const stored = await storage().put(key, bytes, signature.mime);
  const row = await queryOne<{ id: string }>(
    `INSERT INTO image_assets (owner_id, project_id, scene_id, provider, storage_key, mime, size_bytes, quality, meta)
     VALUES ($1,$2,$3,'upload',$4,$5,$6,'production',$7) RETURNING id`,
    [user.id, project?.id ?? null, sceneId, key, signature.mime, stored.size, JSON.stringify({ originalName: file.name.slice(0, 120) })],
  );

  await audit({ action: "asset.upload", actorId: user.id, targetType: "image_asset", targetId: row?.id, meta: { mime: signature.mime, size: stored.size } });
  return ok({ id: row?.id, key, url: storage().publicUrl(key), mime: signature.mime, size: stored.size });
});
