import { NextResponse } from "next/server";
import { requireUser, route, forbidden, notFound } from "@/lib/api";
import { ownerFromKey, storage } from "@/lib/storage";

interface Ctx {
  params: Promise<{ key: string[] }>;
}

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  mp4: "video/mp4",
  srt: "text/plain; charset=utf-8",
  vtt: "text/vtt; charset=utf-8",
  json: "application/json",
};

/**
 * Single choke point for private assets. Ownership is encoded in the key and
 * re-checked here on every request — a leaked URL is useless to another user.
 */
export const GET = route<Ctx>(async (_req, ctx) => {
  const { user } = await requireUser();
  const { key: parts } = await ctx.params;
  const key = parts.map(decodeURIComponent).join("/");
  const owner = ownerFromKey(key);
  if (!owner) throw notFound("Asset not found.");
  if (owner !== user.id && user.role !== "admin") throw forbidden("You do not have access to this asset.");

  let data: Buffer;
  try {
    data = await storage().get(key);
  } catch {
    throw notFound("Asset not found in storage.");
  }
  const ext = key.split(".").pop()?.toLowerCase() ?? "";
  const contentType = MIME_BY_EXT[ext] ?? "application/octet-stream";
  const range = _req.headers.get("range");
  if (range && contentType === "video/mp4") {
    // Minimal byte-range support so the browser can scrub rendered video.
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : data.byteLength - 1;
      const chunk = data.subarray(start, end + 1);
      return new NextResponse(new Uint8Array(chunk), {
        status: 206,
        headers: {
          "content-type": contentType,
          "content-length": String(chunk.byteLength),
          "content-range": `bytes ${start}-${end}/${data.byteLength}`,
          "accept-ranges": "bytes",
          "cache-control": "private, max-age=60",
        },
      });
    }
  }
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "content-type": contentType,
      "content-length": String(data.byteLength),
      "cache-control": "private, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
});

export const dynamic = "force-dynamic";
