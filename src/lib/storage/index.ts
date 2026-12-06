import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "@/lib/env";

export interface StoredObject {
  key: string;
  size: number;
  contentType: string;
}

export interface StorageProvider {
  readonly id: string;
  put(key: string, data: Buffer, contentType: string): Promise<StoredObject>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
  size(key: string): Promise<number | null>;
  /** URL the browser can use. All drivers route through the app so ownership is checked. */
  publicUrl(key: string): string;
}

/** Rejects traversal and absolute keys before any driver touches the disk. */
export function assertSafeKey(key: string): string {
  if (!key || key.length > 400) throw new Error("Invalid storage key.");
  if (key.startsWith("/") || key.includes("..") || key.includes("\\") || key.includes("\0")) {
    throw new Error("Invalid storage key.");
  }
  if (!/^[A-Za-z0-9/_.-]+$/.test(key)) throw new Error("Invalid storage key characters.");
  return key;
}

export function objectKey(ownerId: string, kind: string, filename: string): string {
  const safe = filename
    .replace(/[^A-Za-z0-9._-]/g, "_")
    // Collapse runs of dots: ".." must never survive into a key.
    .replace(/\.{2,}/g, ".")
    .replace(/^\.+/, "_")
    .slice(-80);
  return `u/${ownerId}/${kind}/${Date.now()}-${safe}`;
}

class LocalStorage implements StorageProvider {
  readonly id = "local";
  private root: string;
  constructor(root: string) {
    this.root = path.resolve(root);
  }
  private full(key: string): string {
    const full = path.resolve(this.root, assertSafeKey(key));
    if (!full.startsWith(this.root + path.sep) && full !== this.root) throw new Error("Path escapes storage root.");
    return full;
  }
  async put(key: string, data: Buffer, contentType: string): Promise<StoredObject> {
    const full = this.full(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return { key, size: data.byteLength, contentType };
  }
  async get(key: string): Promise<Buffer> {
    return readFile(this.full(key));
  }
  async remove(key: string): Promise<void> {
    await rm(this.full(key), { force: true });
  }
  async size(key: string): Promise<number | null> {
    try {
      return (await stat(this.full(key))).size;
    } catch {
      return null;
    }
  }
  publicUrl(key: string): string {
    return `${env().STORAGE_PUBLIC_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
}

class S3Storage implements StorageProvider {
  readonly id = "s3";
  constructor(
    private readonly cfg: {
      endpoint?: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
    },
  ) {}

  private async client() {
    // Imported lazily so the SDK is never loaded unless this driver is active.
    const { S3Client } = await import("@aws-sdk/client-s3");
    return new S3Client({
      region: this.cfg.region,
      endpoint: this.cfg.endpoint,
      forcePathStyle: Boolean(this.cfg.endpoint),
      credentials: { accessKeyId: this.cfg.accessKeyId, secretAccessKey: this.cfg.secretAccessKey },
    });
  }

  async put(key: string, data: Buffer, contentType: string): Promise<StoredObject> {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await this.client();
    await client.send(
      new PutObjectCommand({ Bucket: this.cfg.bucket, Key: assertSafeKey(key), Body: data, ContentType: contentType }),
    );
    return { key, size: data.byteLength, contentType };
  }
  async get(key: string): Promise<Buffer> {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await this.client();
    const res = await client.send(new GetObjectCommand({ Bucket: this.cfg.bucket, Key: assertSafeKey(key) }));
    const bytes = await res.Body?.transformToByteArray();
    if (!bytes) throw new Error("Object body was empty.");
    return Buffer.from(bytes);
  }
  async remove(key: string): Promise<void> {
    const { DeleteObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await this.client();
    await client.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: assertSafeKey(key) }));
  }
  async size(key: string): Promise<number | null> {
    const { HeadObjectCommand } = await import("@aws-sdk/client-s3");
    const client = await this.client();
    try {
      const head = await client.send(new HeadObjectCommand({ Bucket: this.cfg.bucket, Key: assertSafeKey(key) }));
      return head.ContentLength ?? null;
    } catch {
      return null;
    }
  }
  publicUrl(key: string): string {
    return `${env().STORAGE_PUBLIC_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
}

class SupabaseStorage implements StorageProvider {
  readonly id = "supabase";
  constructor(
    private readonly cfg: { url: string; serviceKey: string; bucket: string },
  ) {}
  private endpoint(key: string) {
    return `${this.cfg.url.replace(/\/$/, "")}/storage/v1/object/${this.cfg.bucket}/${assertSafeKey(key)}`;
  }
  async put(key: string, data: Buffer, contentType: string): Promise<StoredObject> {
    const res = await fetch(this.endpoint(key), {
      method: "POST",
      headers: {
        authorization: `Bearer ${this.cfg.serviceKey}`,
        "content-type": contentType,
        "x-upsert": "true",
      },
      body: new Uint8Array(data),
    });
    if (!res.ok) throw new Error(`Supabase storage upload failed: HTTP ${res.status}`);
    return { key, size: data.byteLength, contentType };
  }
  async get(key: string): Promise<Buffer> {
    const res = await fetch(this.endpoint(key), {
      headers: { authorization: `Bearer ${this.cfg.serviceKey}` },
    });
    if (!res.ok) throw new Error(`Supabase storage download failed: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  async remove(key: string): Promise<void> {
    await fetch(this.endpoint(key), {
      method: "DELETE",
      headers: { authorization: `Bearer ${this.cfg.serviceKey}` },
    });
  }
  async size(key: string): Promise<number | null> {
    try {
      return (await this.get(key)).byteLength;
    } catch {
      return null;
    }
  }
  publicUrl(key: string): string {
    return `${env().STORAGE_PUBLIC_BASE}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }
}

let cached: StorageProvider | null = null;

export function storage(): StorageProvider {
  if (cached) return cached;
  const e = env();
  if (e.STORAGE_DRIVER === "s3") {
    if (!e.S3_BUCKET || !e.S3_ACCESS_KEY_ID || !e.S3_SECRET_ACCESS_KEY) {
      throw new Error("STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY.");
    }
    cached = new S3Storage({
      endpoint: e.S3_ENDPOINT,
      region: e.S3_REGION,
      bucket: e.S3_BUCKET,
      accessKeyId: e.S3_ACCESS_KEY_ID,
      secretAccessKey: e.S3_SECRET_ACCESS_KEY,
    });
  } else if (e.STORAGE_DRIVER === "supabase") {
    if (!e.SUPABASE_URL || !e.SUPABASE_SERVICE_KEY || !e.SUPABASE_BUCKET) {
      throw new Error("STORAGE_DRIVER=supabase requires SUPABASE_URL, SUPABASE_SERVICE_KEY and SUPABASE_BUCKET.");
    }
    cached = new SupabaseStorage({
      url: e.SUPABASE_URL,
      serviceKey: e.SUPABASE_SERVICE_KEY,
      bucket: e.SUPABASE_BUCKET,
    });
  } else {
    cached = new LocalStorage(e.STORAGE_LOCAL_DIR);
  }
  return cached;
}

/** Ownership is encoded in the key: u/<ownerId>/... */
export function ownerFromKey(key: string): string | null {
  const match = /^u\/([0-9a-f-]{36})\//i.exec(key);
  return match?.[1] ?? null;
}
