"""FFmpeg video assembly.

Long-form: 1920x1080 16:9 H.264 MP4.
Short:     1080x1920 9:16 H.264 MP4.

The render is driven entirely by a manifest (see build_manifest), which is
stored with the export so a render can be reproduced or audited later.
"""
from __future__ import annotations

import json
import pathlib
import shutil
import subprocess
from dataclasses import dataclass

from config import Config

RESOLUTIONS = {"long": (1920, 1080), "short": (1080, 1920)}
PREVIEW_RESOLUTIONS = {"long": (640, 360), "short": (360, 640)}
FPS = 30  # default; overridable with RENDER_FPS for low-power hosts


class RenderError(RuntimeError):
    pass


def ffmpeg_binary(cfg: Config) -> str:
    if cfg.ffmpeg_bin:
        return cfg.ffmpeg_bin
    env_bin = shutil.which("ffmpeg")
    if env_bin:
        return env_bin
    try:
        import imageio_ffmpeg  # optional convenience for local development

        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:  # pragma: no cover - environment dependent
        raise RenderError(
            "FFmpeg was not found. Install ffmpeg or set FFMPEG_BIN to its absolute path."
        ) from exc


def _has_filter(binary: str, name: str) -> bool:
    try:
        out = subprocess.run([binary, "-hide_banner", "-filters"], capture_output=True, text=True, timeout=20)
        return f" {name} " in out.stdout
    except Exception:
        return False


@dataclass
class RenderResult:
    path: pathlib.Path
    duration: float
    width: int
    height: int
    subtitles_burned: bool
    warnings: list[str]


def build_manifest(
    *,
    title: str,
    profile: str,
    brand: str | None,
    scenes: list[dict],
    music: dict | None,
    music_volume: float,
    include_intro: bool,
    include_subtitles: bool,
    fps: int = FPS,
    preview: bool = False,
) -> dict:
    return {
        "version": 1,
        "title": title,
        "profile": profile,
        "resolution": (PREVIEW_RESOLUTIONS if preview else RESOLUTIONS).get(profile, RESOLUTIONS["long"]),
        "preview": preview,
        "fps": fps,
        "brand": brand,
        "music": music,
        "musicVolume": music_volume,
        "includeIntro": include_intro,
        "includeSubtitles": include_subtitles,
        "scenes": scenes,
    }


def render(manifest: dict, workdir: pathlib.Path, cfg: Config, subtitle_path: pathlib.Path | None) -> RenderResult:
    binary = ffmpeg_binary(cfg)
    width, height = tuple(manifest.get("resolution") or RESOLUTIONS.get(manifest.get("profile", "long"), RESOLUTIONS["long"]))
    fps = int(manifest.get("fps") or FPS)
    warnings: list[str] = []

    intro_path = workdir / "intro.png"
    scene_paths: list[pathlib.Path] = []
    audio_paths: list[pathlib.Path] = []
    durations: list[float] = []

    if manifest.get("includeIntro") and intro_path.exists():
        scene_paths.append(intro_path)
        durations.append(3.0)

    for index, scene in enumerate(manifest["scenes"]):
        image = workdir / f"scene-{index}.png"
        audio = workdir / f"scene-{index}.wav"
        if not image.exists():
            raise RenderError(f"Scene {index + 1} has no image file in the render workspace.")
        if not audio.exists():
            raise RenderError(f"Scene {index + 1} has no narration audio — run narration before rendering.")
        scene_paths.append(image)
        audio_paths.append(audio)
        durations.append(float(scene["duration"]))

    if not scene_paths:
        raise RenderError("Nothing to render: the manifest has no scenes.")

    args: list[str] = [binary, "-y", "-hide_banner", "-loglevel", "error"]
    for path, duration in zip(scene_paths, durations):
        args += ["-loop", "1", "-t", f"{duration:.3f}", "-i", str(path)]
    for path in audio_paths:
        args += ["-i", str(path)]
    music_path = workdir / "music.wav"
    if manifest.get("music") and music_path.exists():
        args += ["-i", str(music_path)]

    total = sum(durations)
    filters: list[str] = []
    for index, _ in enumerate(scene_paths):
        filters.append(
            f"[{index}:v]scale={width}:{height}:force_original_aspect_ratio=increase,"
            f"crop={width}:{height},setsar=1,fps={fps},"
            f"zoompan=z='min(1+0.00035*on,1.05)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={width}x{height}:fps={fps},"
            f"format=yuv420p[v{index}]"
        )
    concat_in = "".join(f"[v{i}]" for i in range(len(scene_paths)))
    filters.append(f"{concat_in}concat=n={len(scene_paths)}:v=1:a=0[vcat]")

    audio_offset = len(scene_paths)
    audio_in = "".join(f"[{audio_offset + i}:a]" for i in range(len(audio_paths)))
    if len(audio_paths) > 1:
        filters.append(f"{audio_in}concat=n={len(audio_paths)}:v=0:a=1[narr]")
    else:
        filters.append(f"{audio_in}anull[narr]")

    burned = False
    video_label = "vcat"
    if manifest.get("includeSubtitles") and subtitle_path and subtitle_path.exists() and _has_filter(binary, "subtitles"):
        escaped = str(subtitle_path).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")
        filters.append(
            f"[vcat]subtitles=filename='{escaped}':force_style="
            f"'FontName=DejaVu Sans,FontSize={18 if manifest.get('profile') == 'long' else 20},"
            f"PrimaryColour=&H00E9E7E4,OutlineColour=&H00000000,BorderStyle=1,Outline=1,Shadow=0,MarginV=48'[vout]"
        )
        video_label = "vout"
        burned = True
    elif manifest.get("includeSubtitles"):
        warnings.append("This FFmpeg build has no libass/subtitles filter — subtitles were exported as a sidecar .srt instead.")

    if manifest.get("music") and music_path.exists():
        music_index = audio_offset + len(audio_paths)
        volume = max(0.0, min(1.0, float(manifest.get("musicVolume", 0.18))))
        filters.append(
            f"[{music_index}:a]volume={volume},afade=t=in:st=0:d=2,"
            f"afade=t=out:st={max(0.0, total - 3):.2f}:d=3[mus]"
        )
        filters.append("[narr][mus]amix=inputs=2:duration=first:dropout_transition=0[aout]")
        audio_label = "aout"
    else:
        audio_label = "narr"

    if cfg.render_threads:
        args += ["-threads", str(cfg.render_threads)]

    output = workdir / "output.mp4"
    args += [
        "-filter_complex",
        ";".join(filters),
        "-map",
        f"[{video_label}]",
        "-map",
        f"[{audio_label}]",
        "-c:v",
        "libx264",
        "-preset",
        cfg.render_preset,
        "-crf",
        "21",
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "aac",
        "-b:a",
        "160k",
        "-movflags",
        "+faststart",
        "-t",
        f"{total:.3f}",
        str(output),
    ]

    try:
        proc = subprocess.run(args, capture_output=True, text=True, timeout=cfg.max_render_seconds)
    except subprocess.TimeoutExpired as exc:
        raise RenderError(f"Render exceeded {cfg.max_render_seconds}s and was stopped.") from exc
    if proc.returncode != 0 or not output.exists():
        tail = (proc.stderr or "").strip().splitlines()[-6:]
        raise RenderError("FFmpeg failed: " + " | ".join(tail))

    (workdir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return RenderResult(path=output, duration=total, width=width, height=height, subtitles_burned=burned, warnings=warnings)


def probe(binary: str) -> dict:
    return {
        "binary": binary,
        "subtitles": _has_filter(binary, "subtitles"),
        "drawtext": _has_filter(binary, "drawtext"),
        "zoompan": _has_filter(binary, "zoompan"),
    }
