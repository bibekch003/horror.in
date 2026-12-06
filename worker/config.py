"""Worker configuration. Every value has a safe default so the worker can start
in development without a single secret configured."""
from __future__ import annotations

import os
from dataclasses import dataclass


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def _float(name: str, default: float) -> float:
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Config:
    database_url: str
    worker_id: str
    concurrency: int
    poll_seconds: float
    storage_driver: str
    storage_dir: str
    s3_endpoint: str | None
    s3_region: str
    s3_bucket: str | None
    s3_access_key: str | None
    s3_secret_key: str | None
    supabase_url: str | None
    supabase_key: str | None
    supabase_bucket: str | None
    tts_provider: str
    tts_base_url: str | None
    tts_api_key: str | None
    tts_model: str | None
    tts_voice: str | None
    image_provider: str
    image_base_url: str | None
    image_api_key: str | None
    image_model: str | None
    ffmpeg_bin: str | None
    temp_dir: str
    max_render_seconds: int
    render_fps: int
    render_preset: str
    render_threads: int

    @staticmethod
    def load() -> "Config":
        import socket

        return Config(
            database_url=os.environ.get("DATABASE_URL", ""),
            worker_id=os.environ.get("WORKER_ID") or f"media-{socket.gethostname()}-{os.getpid()}",
            concurrency=max(1, min(8, _int("WORKER_CONCURRENCY", 2))),
            poll_seconds=max(0.2, _float("WORKER_POLL_SECONDS", 1.0)),
            storage_driver=os.environ.get("STORAGE_DRIVER", "local"),
            storage_dir=os.environ.get("STORAGE_LOCAL_DIR", "./var/storage"),
            s3_endpoint=os.environ.get("S3_ENDPOINT"),
            s3_region=os.environ.get("S3_REGION", "auto"),
            s3_bucket=os.environ.get("S3_BUCKET"),
            s3_access_key=os.environ.get("S3_ACCESS_KEY_ID"),
            s3_secret_key=os.environ.get("S3_SECRET_ACCESS_KEY"),
            supabase_url=os.environ.get("SUPABASE_URL"),
            supabase_key=os.environ.get("SUPABASE_SERVICE_KEY"),
            supabase_bucket=os.environ.get("SUPABASE_BUCKET"),
            tts_provider=os.environ.get("TTS_PROVIDER", "local-preview"),
            tts_base_url=os.environ.get("TTS_BASE_URL"),
            tts_api_key=os.environ.get("TTS_API_KEY"),
            tts_model=os.environ.get("TTS_MODEL"),
            tts_voice=os.environ.get("TTS_VOICE"),
            image_provider=os.environ.get("IMAGE_PROVIDER", "placeholder"),
            image_base_url=os.environ.get("IMAGE_BASE_URL"),
            image_api_key=os.environ.get("IMAGE_API_KEY"),
            image_model=os.environ.get("IMAGE_MODEL"),
            ffmpeg_bin=os.environ.get("FFMPEG_BIN"),
            temp_dir=os.environ.get("WORKER_TEMP_DIR", "./var/work"),
            max_render_seconds=max(30, _int("MAX_RENDER_SECONDS", 900)),
            render_fps=max(10, min(60, _int("RENDER_FPS", 30))),
            render_preset=os.environ.get("RENDER_PRESET", "veryfast"),
            render_threads=max(1, min(16, _int("RENDER_THREADS", 0))),
        )
