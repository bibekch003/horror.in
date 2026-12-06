"""Job handlers. Each handler is idempotent: re-running a job reuses assets that
already exist rather than regenerating (and re-billing) them."""
from __future__ import annotations

import pathlib
import re
import subprocess
import tempfile

from config import Config
from db import Db
from image import ImageError, PlaceholderArt, build_image, intro_card, text_overlay_image
from render import RenderError, build_manifest, ffmpeg_binary, render
from storage import Storage, object_key
from subtitles import build_cues, to_srt, to_vtt
from tts import TtsError, Voice, build_tts, synthesise_chunked
from wavutil import duration_seconds as wav_duration


class JobError(RuntimeError):
    """A failure the user can act on. The message is shown verbatim in the UI."""


def _aspect_for(project: dict) -> str:
    return "9:16" if project.get("format") == "short" else "16:9"


def _load_project(db: Db, project_id: str) -> dict:
    project = db.one("SELECT id, title, format, owner_id FROM projects WHERE id = %s", (project_id,))
    if not project:
        raise JobError("The project for this job no longer exists.")
    return project


def _scenes(db: Db, story_id: str, scene_ids: list[str] | None = None) -> list[dict]:
    rows = db.all(
        """SELECT id, position, title, narration, visual_prompt, image_key, audio_key, duration_seconds
             FROM scenes WHERE story_id = %s ORDER BY position ASC""",
        (story_id,),
    )
    if scene_ids:
        wanted = set(scene_ids)
        rows = [r for r in rows if str(r["id"]) in wanted]
    return rows


def _audio_duration(path: pathlib.Path, cfg: Config) -> float:
    if path.suffix.lower() == ".wav":
        try:
            return wav_duration(path.read_bytes())
        except Exception:
            pass
    try:
        proc = subprocess.run(
            [ffmpeg_binary(cfg), "-hide_banner", "-i", str(path)],
            capture_output=True,
            text=True,
            timeout=60,
        )
        match = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", proc.stderr or "")
        if match:
            h, m, s = match.groups()
            return int(h) * 3600 + int(m) * 60 + float(s)
    except Exception:
        pass
    return 0.0


# ----------------------------------------------------------------- narration
def handle_narration(db: Db, storage: Storage, cfg: Config, job: dict) -> dict:
    payload = job["payload"] or {}
    story_id = payload.get("storyId")
    if not story_id:
        raise JobError("This narration job is missing its story reference.")
    project = _load_project(db, payload.get("projectId"))
    voice_raw = payload.get("voice") or {}
    voice = Voice(
        provider=str(voice_raw.get("provider", "local-preview")),
        voice=str(voice_raw.get("voice", "narrator-deep")),
        language=str(voice_raw.get("language", "en")),
        accent=str(voice_raw.get("accent", "neutral")),
        gender=str(voice_raw.get("gender", "neutral")),
        speed=float(voice_raw.get("speed", 1.0) or 1.0),
        pitch=float(voice_raw.get("pitch", 1.0) or 1.0),
        style=str(voice_raw.get("style", "calm")),
        breathiness=float(voice_raw.get("breathiness", 0.25) or 0.25),
    )

    scenes = _scenes(db, story_id, payload.get("sceneIds"))
    if not scenes:
        raise JobError("There are no scenes to narrate. Generate a story first.")

    provider = build_tts(cfg)
    if provider.name != voice.provider:
        # The worker decides the engine; the payload only carries creative
        # settings. The database records what actually ran.
        pass

    made = 0
    reused = 0
    total_seconds = 0.0
    for index, scene in enumerate(scenes):
        text = (scene.get("narration") or "").strip()
        if not text:
            continue
        if scene.get("audio_key"):
            reused += 1
            continue
        try:
            audio, mime, chunks = synthesise_chunked(provider, text, voice)
        except TtsError as exc:
            raise JobError(f"Narration engine failed on scene {index + 1}: {exc}") from exc

        ext = "wav" if mime == "audio/wav" else "mp3"
        key = object_key(job["owner_id"], "audio", f"scene-{scene['position']}.{ext}")
        storage.put(key, audio, mime)
        seconds = wav_duration(audio) if ext == "wav" else 0.0
        total_seconds += seconds

        db.execute(
            """INSERT INTO audio_assets (owner_id, project_id, scene_id, kind, provider, storage_key, mime,
                                         duration_seconds, size_bytes, quality, meta)
               VALUES (%s,%s,%s,'narration',%s,%s,%s,%s,%s,%s,%s)""",
            (
                job["owner_id"], project["id"], scene["id"], provider.name, key, mime,
                round(seconds, 2) if seconds else None, len(audio), provider.quality,
                f'{{"chunks": {chunks}, "voice": "{voice.voice}"}}',
            ),
        )
        db.execute(
            "UPDATE scenes SET audio_key = %s, status = 'narrated', duration_seconds = CASE WHEN %s > 0 THEN %s ELSE duration_seconds END WHERE id = %s",
            (key, seconds, round(seconds, 2), scene["id"]),
        )
        made += 1
        db.progress(job["id"], int(5 + (index + 1) / len(scenes) * 90), f"scene {index + 1}/{len(scenes)}")

    db.notify(
        job["owner_id"],
        "Narration ready",
        f"{made} new clips, {reused} reused ({provider.quality} quality, {provider.name}).",
        f"/projects/{project['id']}",
    )
    return {
        "provider": provider.name,
        "quality": provider.quality,
        "clipsCreated": made,
        "clipsReused": reused,
        "seconds": round(total_seconds, 2),
        "note": "Preview voice — configure a TTS provider for production narration."
        if provider.quality == "preview"
        else None,
    }


# --------------------------------------------------------------------- image
def handle_image(db: Db, storage: Storage, cfg: Config, job: dict) -> dict:
    payload = job["payload"] or {}
    story_id = payload.get("storyId")
    if not story_id:
        raise JobError("This image job is missing its story reference.")
    project = _load_project(db, payload.get("projectId"))
    scenes = _scenes(db, story_id, payload.get("sceneIds"))
    if not scenes:
        raise JobError("There are no scenes to visualise.")
    aspect = _aspect_for(project)
    provider = build_image(cfg)

    made = 0
    for index, scene in enumerate(scenes):
        if scene.get("image_key"):
            continue
        prompt = scene.get("visual_prompt") or scene.get("title") or "empty room, low light"
        try:
            data, mime = provider.generate(prompt, aspect)
        except ImageError as exc:
            raise JobError(f"Image engine failed on scene {index + 1}: {exc}") from exc
        key = object_key(job["owner_id"], "images", f"scene-{scene['position']}.png")
        storage.put(key, data, mime)
        width, height = (1080, 1920) if aspect == "9:16" else (1920, 1080)
        db.execute(
            """INSERT INTO image_assets (owner_id, project_id, scene_id, provider, storage_key, mime,
                                         width, height, aspect, prompt, quality)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
            (job["owner_id"], project["id"], scene["id"], provider.name, key, mime, width, height, aspect, prompt, provider.quality),
        )
        db.execute("UPDATE scenes SET image_key = %s, status = 'visualised' WHERE id = %s", (key, scene["id"]))
        made += 1
        db.progress(job["id"], int(5 + (index + 1) / len(scenes) * 90), f"scene {index + 1}/{len(scenes)}")

    db.notify(
        job["owner_id"],
        "Scene images ready",
        f"{made} images generated ({provider.quality}, {provider.name}).",
        f"/projects/{project['id']}",
    )
    return {
        "provider": provider.name,
        "quality": provider.quality,
        "imagesCreated": made,
        "note": "Procedural placeholder artwork — configure an image model for production visuals."
        if provider.quality == "placeholder"
        else None,
    }


# -------------------------------------------------------------------- render
def handle_render(db: Db, storage: Storage, cfg: Config, job: dict) -> dict:
    payload = job["payload"] or {}
    story_id = payload.get("storyId")
    if not story_id:
        raise JobError("This render job is missing its story reference.")
    project = _load_project(db, payload.get("projectId"))
    story = db.one("SELECT id, title, body FROM stories WHERE id = %s", (story_id,))
    if not story:
        raise JobError("The story for this render no longer exists.")

    profile = "short" if payload.get("profile") == "short" else "long"
    scenes = _scenes(db, story_id)
    if not scenes:
        raise JobError("Nothing to render — this story has no scenes.")

    missing_audio = [s["position"] + 1 for s in scenes if not s.get("audio_key")]
    if missing_audio:
        raise JobError(
            "Narration is missing for scene(s) "
            + ", ".join(str(n) for n in missing_audio[:6])
            + ". Run the narration job first, then render."
        )

    export = db.one(
        """INSERT INTO video_exports (owner_id, project_id, profile, status, manifest)
           VALUES (%s,%s,%s,'rendering','{}'::jsonb) RETURNING id""",
        (job["owner_id"], project["id"], profile),
    )
    export_id = export["id"]

    workdir = pathlib.Path(tempfile.mkdtemp(prefix="render-", dir=_ensure_temp(cfg)))
    warnings: list[str] = []
    try:
        image_provider = build_image(cfg)
        placeholder = PlaceholderArt()
        manifest_scenes: list[dict] = []
        durations: list[float] = []
        aspect = "9:16" if profile == "short" else "16:9"

        for index, scene in enumerate(scenes):
            image_key = scene.get("image_key")
            if image_key:
                (workdir / f"scene-{index}.png").write_bytes(storage.get(image_key))
            else:
                # Missing art is filled with clearly-labelled placeholder frames
                # so a render is never silently wrong, and never fails on art.
                data, _ = placeholder.generate(scene.get("visual_prompt") or scene.get("title") or "", aspect)
                (workdir / f"scene-{index}.png").write_bytes(data)
                warnings.append(f"Scene {index + 1} used placeholder artwork.")

            audio_bytes = storage.get(scene["audio_key"])
            audio_path = workdir / f"scene-{index}.wav"
            audio_path.write_bytes(audio_bytes)
            duration = _audio_duration(audio_path, cfg) or float(scene.get("duration_seconds") or 8)
            durations.append(duration)

            manifest_scenes.append(
                {
                    "index": index,
                    "title": scene.get("title"),
                    "duration": round(duration, 3),
                    "image": scene.get("image_key") or "placeholder",
                    "audio": scene["audio_key"],
                }
            )
            db.progress(job["id"], int(5 + (index + 1) / len(scenes) * 25), "collecting assets")

        if payload.get("includeIntro", True):
            brand = payload.get("brandName") or None
            (workdir / "intro.png").write_bytes(intro_card(story["title"], brand, aspect))

        music_meta = None
        music_id = payload.get("musicAssetId")
        if music_id:
            track = db.one(
                "SELECT id, title, storage_key, licence_type, attribution, commercial_use, verified FROM music_assets WHERE id = %s",
                (music_id,),
            )
            if not track:
                raise JobError("The selected music track no longer exists.")
            if not track["verified"] or not track["commercial_use"]:
                raise JobError(
                    "The selected track is not verified for commercial use, so it cannot be used in a render."
                )
            if not track["storage_key"]:
                raise JobError("The selected track has no stored audio file.")
            raw = storage.get(track["storage_key"])
            src = workdir / "music-source"
            src.write_bytes(raw)
            music_path = workdir / "music.wav"
            conv = subprocess.run(
                [ffmpeg_binary(cfg), "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), str(music_path)],
                capture_output=True,
                text=True,
                timeout=120,
            )
            if conv.returncode != 0 or not music_path.exists():
                raise JobError("The music track could not be decoded by FFmpeg.")
            music_meta = {
                "id": str(track["id"]),
                "title": track["title"],
                "licence": track["licence_type"],
                "attribution": track["attribution"],
            }

        cues = build_cues([{"narration": s.get("narration", "")} for s in scenes], durations)
        subtitle_text = to_srt(cues)
        srt_path = workdir / "subtitles.srt"
        srt_path.write_text(subtitle_text, encoding="utf-8")

        manifest = build_manifest(
            title=story["title"],
            profile=profile,
            brand=payload.get("brandName"),
            scenes=manifest_scenes,
            music=music_meta,
            music_volume=float(payload.get("musicVolume", 0.18) or 0.18),
            include_intro=bool(payload.get("includeIntro", True)),
            include_subtitles=bool(payload.get("includeSubtitles", True)),
            fps=10 if payload.get("previewQuality") else cfg.render_fps,
            preview=bool(payload.get("previewQuality")),
        )
        db.progress(job["id"], 40, "rendering")

        result = render(manifest, workdir, cfg, srt_path if manifest["includeSubtitles"] else None)
        warnings.extend(result.warnings)
        db.progress(job["id"], 85, "uploading")

        video_key = object_key(job["owner_id"], "video", f"{profile}-export.mp4")
        storage.put(video_key, result.path.read_bytes(), "video/mp4")
        srt_key = object_key(job["owner_id"], "subtitles", f"{profile}-subtitles.srt")
        storage.put(srt_key, subtitle_text.encode("utf-8"), "text/plain; charset=utf-8")

        manifest["subtitlesKey"] = srt_key
        manifest["subtitlesBurned"] = result.subtitles_burned
        manifest["warnings"] = warnings

        db.execute(
            """UPDATE video_exports
                  SET status='ready', storage_key=%s, duration_seconds=%s, size_bytes=%s, manifest=%s, error=NULL
                WHERE id=%s""",
            (video_key, round(result.duration, 2), result.path.stat().st_size, _json(manifest), export_id),
        )
        db.execute("UPDATE projects SET status = 'completed' WHERE id = %s", (project["id"],))
        db.notify(
            job["owner_id"],
            "Render complete",
            f"{profile.title()} export ready · {round(result.duration)}s · {result.width}×{result.height}",
            f"/projects/{project['id']}",
        )
        return {
            "exportId": str(export_id),
            "storageKey": video_key,
            "duration": round(result.duration, 2),
            "width": result.width,
            "height": result.height,
            "subtitlesBurned": result.subtitles_burned,
            "subtitlesKey": srt_key,
            "warnings": warnings,
        }
    except (RenderError, JobError) as exc:
        db.execute(
            "UPDATE video_exports SET status='failed', error=%s WHERE id=%s", (str(exc)[:2000], export_id)
        )
        raise
    finally:
        _cleanup(workdir)


def _json(value: dict) -> str:
    import json

    return json.dumps(value)


def _ensure_temp(cfg: Config) -> str:
    path = pathlib.Path(cfg.temp_dir)
    path.mkdir(parents=True, exist_ok=True)
    return str(path)


def _cleanup(path: pathlib.Path) -> None:
    import shutil

    try:
        shutil.rmtree(path, ignore_errors=True)
    except Exception:
        pass


# ----------------------------------------------------------------- subtitles
def handle_subtitles(db: Db, storage: Storage, cfg: Config, job: dict) -> dict:
    payload = job["payload"] or {}
    story_id = payload.get("storyId")
    if not story_id:
        raise JobError("This subtitles job is missing its story reference.")
    scenes = _scenes(db, story_id)
    if not scenes:
        raise JobError("There are no scenes to subtitle.")
    durations = [float(s.get("duration_seconds") or 8) for s in scenes]
    cues = build_cues([{"narration": s.get("narration", "")} for s in scenes], durations)
    fmt = payload.get("format", "srt")
    text = to_vtt(cues) if fmt == "vtt" else to_srt(cues)
    key = object_key(job["owner_id"], "subtitles", f"story-{story_id}.{fmt}")
    storage.put(key, text.encode("utf-8"), "text/vtt" if fmt == "vtt" else "text/plain; charset=utf-8")
    return {"key": key, "cues": len(cues), "format": fmt, "note": "Timing follows scene narration length, not word-level alignment."}


# -------------------------------------------------------------- music match
def handle_music_match(db: Db, storage: Storage, cfg: Config, job: dict) -> dict:
    payload = job["payload"] or {}
    mood = str(payload.get("mood") or "")
    rows = db.all(
        """SELECT id, title, category, mood, licence_type, attribution, commercial_use, verified
             FROM music_assets
            WHERE kind = 'music' AND ($1 = '' OR $1 = ANY(mood) OR category ILIKE '%' || $1 || '%')
            ORDER BY verified DESC, title ASC LIMIT 12""",
        (mood,),
    )
    return {
        "matches": [
            {
                "id": str(r["id"]),
                "title": r["title"],
                "category": r["category"],
                "usable": bool(r["verified"] and r["commercial_use"]),
                "licence": r["licence_type"],
            }
            for r in rows
        ],
        "note": "Only verified commercial-use tracks can be used as a render music bed.",
    }


# ------------------------------------------------------------------ dispatch
MEDIA_HANDLERS = {
    "narration": handle_narration,
    "image": handle_image,
    "render": handle_render,
    "subtitles": handle_subtitles,
    "music_match": handle_music_match,
}
