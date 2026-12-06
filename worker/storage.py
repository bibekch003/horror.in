"""Storage adapters mirroring src/lib/storage/index.ts.

The worker writes with the same key layout as the web app (`u/<owner>/<kind>/...`)
so the app can serve every asset through its own ownership-checked route.
"""
from __future__ import annotations

import os
import pathlib
import re
from typing import Protocol

from config import Config

SAFE = re.compile(r"^[A-Za-z0-9/_.-]+$")


def assert_safe_key(key: str) -> str:
    if not key or len(key) > 400 or key.startswith("/") or ".." in key or "\\" in key or "\x00" in key:
        raise ValueError("invalid storage key")
    if not SAFE.match(key):
        raise ValueError("invalid storage key characters")
    return key


class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> str: ...
    def get(self, key: str) -> bytes: ...
    def size(self, key: str) -> int | None: ...


class LocalStorage:
    def __init__(self, root: str):
        self.root = pathlib.Path(root).resolve()

    def _path(self, key: str) -> pathlib.Path:
        full = (self.root / assert_safe_key(key)).resolve()
        if not str(full).startswith(str(self.root)):
            raise ValueError("path escapes storage root")
        return full

    def put(self, key: str, data: bytes, content_type: str) -> str:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".part")
        tmp.write_bytes(data)
        os.replace(tmp, path)
        return key

    def get(self, key: str) -> bytes:
        return self._path(key).read_bytes()

    def size(self, key: str) -> int | None:
        try:
            return self._path(key).stat().st_size
        except OSError:
            return None


class S3Storage:
    def __init__(self, cfg: Config):
        import boto3  # imported lazily: only needed for this driver

        self.bucket = cfg.s3_bucket or ""
        self.client = boto3.client(
            "s3",
            endpoint_url=cfg.s3_endpoint,
            region_name=cfg.s3_region,
            aws_access_key_id=cfg.s3_access_key,
            aws_secret_access_key=cfg.s3_secret_key,
        )

    def put(self, key: str, data: bytes, content_type: str) -> str:
        self.client.put_object(Bucket=self.bucket, Key=assert_safe_key(key), Body=data, ContentType=content_type)
        return key

    def get(self, key: str) -> bytes:
        obj = self.client.get_object(Bucket=self.bucket, Key=assert_safe_key(key))
        return obj["Body"].read()

    def size(self, key: str) -> int | None:
        try:
            return int(self.client.head_object(Bucket=self.bucket, Key=assert_safe_key(key))["ContentLength"])
        except Exception:
            return None


class SupabaseStorage:
    def __init__(self, cfg: Config):
        self.url = (cfg.supabase_url or "").rstrip("/")
        self.key = cfg.supabase_key or ""
        self.bucket = cfg.supabase_bucket or ""

    def _url(self, key: str) -> str:
        return f"{self.url}/storage/v1/object/{self.bucket}/{assert_safe_key(key)}"

    def put(self, key: str, data: bytes, content_type: str) -> str:
        import httpx

        res = httpx.post(
            self._url(key),
            content=data,
            headers={"authorization": f"Bearer {self.key}", "content-type": content_type, "x-upsert": "true"},
            timeout=60,
        )
        res.raise_for_status()
        return key

    def get(self, key: str) -> bytes:
        import httpx

        res = httpx.get(self._url(key), headers={"authorization": f"Bearer {self.key}"}, timeout=60)
        res.raise_for_status()
        return res.content

    def size(self, key: str) -> int | None:
        try:
            return len(self.get(key))
        except Exception:
            return None


def build_storage(cfg: Config) -> Storage:
    if cfg.storage_driver == "s3":
        if not (cfg.s3_bucket and cfg.s3_access_key and cfg.s3_secret_key):
            raise RuntimeError("STORAGE_DRIVER=s3 requires S3_BUCKET, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY")
        return S3Storage(cfg)
    if cfg.storage_driver == "supabase":
        if not (cfg.supabase_url and cfg.supabase_key and cfg.supabase_bucket):
            raise RuntimeError("STORAGE_DRIVER=supabase requires SUPABASE_URL, SUPABASE_SERVICE_KEY and SUPABASE_BUCKET")
        return SupabaseStorage(cfg)
    return LocalStorage(cfg.storage_dir)


def object_key(owner_id: str, kind: str, filename: str) -> str:
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", filename)
    safe = re.sub(r"\.{2,}", ".", safe).lstrip(".")[-80:]
    import time

    return f"u/{owner_id}/{kind}/{int(time.time() * 1000)}-{safe}"
