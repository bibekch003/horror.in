"""Media pipeline tests — run with:  python -m unittest discover -s worker/tests -t .

These exercise the real FFmpeg renderer, not mocks, so a broken filter graph or
a missing binary fails here rather than in production.
"""
from __future__ import annotations

import json
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "worker"))

from config import Config  # noqa: E402
from image import PlaceholderArt, intro_card, text_overlay_image  # noqa: E402
from render import build_manifest, ffmpeg_binary, probe, render  # noqa: E402
from subtitles import build_cues, to_srt, to_vtt  # noqa: E402
from tts import LocalPreviewTts, chunk_text, synthesise_chunked  # noqa: E402
from tts_formant import synthesize  # noqa: E402
from wavutil import concat_wavs, duration_seconds  # noqa: E402


def test_config() -> Config:
    base = Config.load()
    values = dict(base.__dict__)
    values["temp_dir"] = tempfile.mkdtemp(prefix="horrify-test-")
    values["max_render_seconds"] = 180
    return Config(**values)


VOICE = Voice = None  # placeholder to satisfy linters; real object below


class _Voice:
    pass


from tts import Voice as _VoiceType  # noqa: E402

VOICE = _VoiceType(
    provider="local-preview",
    voice="narrator-deep",
    language="en",
    accent="neutral",
    gender="male",
    speed=0.95,
    pitch=0.9,
    style="calm",
    breathiness=0.2,
)


class TestVoice(unittest.TestCase):
    def test_synthesises_audible_speech_audio(self):
        data = synthesize("The room was exactly as I left it, and that was the problem.")
        self.assertGreater(len(data), 40_000)
        self.assertTrue(data.startswith(b"RIFF"))
        seconds = duration_seconds(data)
        self.assertGreater(seconds, 1.0)
        self.assertLess(seconds, 12.0)

    def test_chunking_respects_limits_and_sentences(self):
        text = " ".join(["This is a sentence about a corridor."] * 40)
        chunks = chunk_text(text, limit=200)
        self.assertGreater(len(chunks), 1)
        for chunk in chunks:
            self.assertLessEqual(len(chunk), 200)
            self.assertTrue(chunk.strip())

    def test_chunked_generation_produces_one_continuous_clip(self):
        audio, mime, chunks = synthesise_chunked(LocalPreviewTts(), "First sentence here. Second sentence follows. Third closes the scene.", VOICE)
        self.assertEqual(mime, "audio/wav")
        self.assertGreaterEqual(chunks, 1)
        self.assertGreater(duration_seconds(audio), 2.0)

    def test_concat_inserts_gaps(self):
        a = synthesize("One.")
        b = synthesize("Two.")
        joined = concat_wavs([a, b])
        self.assertGreater(duration_seconds(joined), duration_seconds(a) + duration_seconds(b) * 0.9)


class TestImages(unittest.TestCase):
    def test_placeholder_art_is_deterministic_and_sized(self):
        provider = PlaceholderArt()
        first, mime = provider.generate("a corridor with one light", "16:9")
        second, _ = provider.generate("a corridor with one light", "16:9")
        self.assertEqual(mime, "image/png")
        self.assertEqual(first, second)
        other, _ = provider.generate("a corridor with two lights", "16:9")
        self.assertNotEqual(first, other)
        self.assertGreater(len(first), 20_000)

    def test_vertical_and_cards(self):
        provider = PlaceholderArt()
        data, _ = provider.generate("vertical scene", "9:16")
        self.assertGreater(len(data), 10_000)
        card = intro_card("The Second Hour", "HORRIFY", "16:9")
        self.assertTrue(card.startswith(b"\x89PNG"))
        overlay = text_overlay_image("The room was already lit", "Episode 4", data, "16:9")
        self.assertTrue(overlay.startswith(b"\x89PNG"))


class TestSubtitles(unittest.TestCase):
    def test_cues_cover_scene_durations(self):
        cues = build_cues([{"narration": "One. Two. Three."}, {"narration": "Four. Five."}], [6.0, 4.0])
        self.assertEqual(len(cues), 5)
        self.assertAlmostEqual(cues[0].start, 0.0, places=2)
        self.assertLessEqual(cues[-1].end, 10.01)
        self.assertTrue(all(c.end > c.start for c in cues))

    def test_srt_and_vtt_shapes(self):
        cues = build_cues([{"narration": "A door closes. Nobody is there."}], [5.0])
        srt = to_srt(cues)
        vtt = to_vtt(cues)
        self.assertIn("-->", srt)
        self.assertRegex(srt, r"^1\n00:00:00,000 --> ")
        self.assertTrue(vtt.startswith("WEBVTT"))
        self.assertIn(".", vtt.split("\n")[2])


class TestRender(unittest.TestCase):
    def test_renders_playable_long_form_mp4(self):
        cfg = test_config()
        workdir = pathlib.Path(tempfile.mkdtemp(prefix="render-test-"))
        provider = PlaceholderArt()
        scenes_meta = [
            {"title": "Cold open", "narration": "The lights were already on when she arrived."},
            {"title": "Disturbance", "narration": "The chair had been turned to face the wall."},
        ]
        durations = []
        for index, scene in enumerate(scenes_meta):
            audio = synthesize(scene["narration"])
            (workdir / f"scene-{index}.wav").write_bytes(audio)
            image, _ = provider.generate(scene["narration"], "16:9")
            (workdir / f"scene-{index}.png").write_bytes(image)
            durations.append(duration_seconds(audio))

        (workdir / "intro.png").write_bytes(intro_card("The Second Hour", "HORRIFY", "16:9"))
        srt = workdir / "subtitles.srt"
        srt.write_text(to_srt(build_cues(scenes_meta, durations)), encoding="utf-8")

        manifest = build_manifest(
            title="The Second Hour",
            profile="long",
            brand="HORRIFY",
            scenes=[
                {"index": i, "title": s["title"], "duration": d, "image": "x", "audio": "y"}
                for i, (s, d) in enumerate(zip(scenes_meta, durations))
            ],
            music=None,
            music_volume=0.18,
            include_intro=True,
            include_subtitles=True,
        )
        result = render(manifest, workdir, cfg, srt)
        self.assertTrue(result.path.exists())
        self.assertGreater(result.path.stat().st_size, 20_000)
        self.assertEqual((result.width, result.height), (1920, 1080))
        self.assertGreater(result.duration, 3.0)

        out = subprocess.run(
            [ffmpeg_binary(cfg), "-hide_banner", "-i", str(result.path)], capture_output=True, text=True
        ).stderr
        self.assertIn("Video: h264", out)
        self.assertIn("Audio: aac", out)
        self.assertIn("1920x1080", out)

    def test_renders_vertical_short(self):
        cfg = test_config()
        workdir = pathlib.Path(tempfile.mkdtemp(prefix="render-short-"))
        audio = synthesize("They were told not to go back.")
        (workdir / "scene-0.wav").write_bytes(audio)
        image, _ = PlaceholderArt().generate("vertical", "9:16")
        (workdir / "scene-0.png").write_bytes(image)
        manifest = build_manifest(
            title="Short",
            profile="short",
            brand=None,
            scenes=[{"index": 0, "title": "Hook", "duration": duration_seconds(audio), "image": "x", "audio": "y"}],
            music=None,
            music_volume=0.2,
            include_intro=False,
            include_subtitles=False,
        )
        result = render(manifest, workdir, cfg, None)
        self.assertEqual((result.width, result.height), (1080, 1920))
        self.assertFalse(result.subtitles_burned)

    def test_missing_audio_is_a_clear_error(self):
        cfg = test_config()
        workdir = pathlib.Path(tempfile.mkdtemp(prefix="render-missing-"))
        (workdir / "scene-0.png").write_bytes(intro_card("x", None, "16:9"))
        manifest = build_manifest(
            title="x",
            profile="long",
            brand=None,
            scenes=[{"index": 0, "title": "a", "duration": 3, "image": "x", "audio": "y"}],
            music=None,
            music_volume=0.1,
            include_intro=False,
            include_subtitles=False,
        )
        with self.assertRaisesRegex(Exception, "no narration audio"):
            render(manifest, workdir, cfg, None)

    def test_reports_ffmpeg_capabilities(self):
        info = probe(ffmpeg_binary(test_config()))
        self.assertTrue(info["binary"])
        self.assertIn("subtitles", info)
        json.dumps(info)


if __name__ == "__main__":
    unittest.main(verbosity=2)
