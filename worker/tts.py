"""Text-to-speech providers.

Every provider returns (bytes, mime, quality). `quality` is written to the
database and shown in the UI, so a preview voice is never mistaken for
production narration.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Protocol

import httpx

from config import Config
from tts_formant import VoiceParams, synthesize
from wavutil import concat_wavs

MAX_CHUNK_CHARS = 320


class TtsError(RuntimeError):
    pass


@dataclass
class Voice:
    provider: str
    voice: str
    language: str
    accent: str
    gender: str
    speed: float
    pitch: float
    style: str
    breathiness: float


class TtsProvider(Protocol):
    name: str
    quality: str

    def synthesize(self, text: str, voice: Voice) -> tuple[bytes, str]: ...


class LocalPreviewTts:
    name = "local-preview"
    quality = "preview"

    def synthesize(self, text: str, voice: Voice) -> tuple[bytes, str]:
        params = VoiceParams(
            f0=98.0 if voice.gender == "male" else 186.0 if voice.gender == "female" else 140.0,
            speed=voice.speed,
            pitch=voice.pitch,
            breathiness=voice.breathiness,
        )
        return synthesize(text, params), "audio/wav"


class OpenAICompatibleTts:
    """Works with OpenAI, Kokoro-FastAPI, LM Studio speech servers and similar."""

    quality = "production"

    def __init__(self, cfg: Config, name: str = "openai-compatible", default_model: str = "tts-1"):
        self.name = name
        self.cfg = cfg
        self.default_model = default_model

    def synthesize(self, text: str, voice: Voice) -> tuple[bytes, str]:
        if not self.cfg.tts_base_url:
            raise TtsError("TTS_BASE_URL is not configured for this provider.")
        url = f"{self.cfg.tts_base_url.rstrip('/')}/audio/speech"
        headers = {"content-type": "application/json"}
        if self.cfg.tts_api_key:
            headers["authorization"] = f"Bearer {self.cfg.tts_api_key}"
        res = httpx.post(
            url,
            headers=headers,
            json={
                "model": self.cfg.tts_model or self.default_model,
                "voice": voice.voice or self.cfg.tts_voice or "alloy",
                "input": text,
                "response_format": "mp3",
                "speed": max(0.5, min(2.0, voice.speed)),
            },
            timeout=120,
        )
        if res.status_code >= 400:
            raise TtsError(f"{self.name} HTTP {res.status_code}: {res.text[:200]}")
        return res.content, "audio/mpeg"


class PiperTts:
    name = "piper"
    quality = "production"

    def __init__(self, cfg: Config):
        self.cfg = cfg

    def synthesize(self, text: str, voice: Voice) -> tuple[bytes, str]:
        if not self.cfg.tts_base_url:
            raise TtsError("TTS_BASE_URL is not configured for Piper.")
        res = httpx.post(
            f"{self.cfg.tts_base_url.rstrip('/')}/synthesize",
            json={"text": text, "voice": voice.voice, "speaker_id": 0, "length_scale": 1.0 / max(0.5, voice.speed)},
            timeout=120,
        )
        if res.status_code >= 400:
            raise TtsError(f"piper HTTP {res.status_code}: {res.text[:200]}")
        return res.content, "audio/wav"


class ElevenLabsTts:
    name = "elevenlabs"
    quality = "production"

    def __init__(self, cfg: Config):
        self.cfg = cfg

    def synthesize(self, text: str, voice: Voice) -> tuple[bytes, str]:
        if not self.cfg.tts_api_key:
            raise TtsError("TTS_API_KEY is required for ElevenLabs.")
        voice_id = voice.voice or self.cfg.tts_voice or "21m00Tcm4TlvDq8ikWAM"
        res = httpx.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
            headers={"xi-api-key": self.cfg.tts_api_key, "content-type": "application/json"},
            json={
                "text": text,
                "model_id": self.cfg.tts_model or "eleven_multilingual_v2",
                "voice_settings": {"stability": 0.55, "similarity_boost": 0.75},
            },
            timeout=180,
        )
        if res.status_code >= 400:
            raise TtsError(f"elevenlabs HTTP {res.status_code}: {res.text[:200]}")
        return res.content, "audio/mpeg"


def build_tts(cfg: Config) -> TtsProvider:
    provider = (cfg.tts_provider or "local-preview").lower()
    if provider == "kokoro":
        return OpenAICompatibleTts(cfg, name="kokoro", default_model="kokoro")
    if provider == "openai-compatible":
        return OpenAICompatibleTts(cfg)
    if provider == "piper":
        return PiperTts(cfg)
    if provider == "elevenlabs":
        return ElevenLabsTts(cfg)
    return LocalPreviewTts()


SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


def chunk_text(text: str, limit: int = MAX_CHUNK_CHARS) -> list[str]:
    """Splits on sentence boundaries, then on words, so no chunk is truncated
    mid-word and every chunk stays inside provider limits."""
    text = " ".join(text.split())
    if not text:
        return []
    chunks: list[str] = []
    current = ""
    for sentence in SENTENCE_SPLIT.split(text):
        if len(sentence) > limit:
            for word in sentence.split(" "):
                if len(current) + len(word) + 1 > limit:
                    if current:
                        chunks.append(current)
                    current = word
                else:
                    current = f"{current} {word}".strip()
            continue
        if len(current) + len(sentence) + 1 > limit:
            if current:
                chunks.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        chunks.append(current)
    return chunks


def synthesise_chunked(provider: TtsProvider, text: str, voice: Voice) -> tuple[bytes, str, int]:
    """Returns (audio_bytes, mime, chunk_count). Same voice settings for every
    chunk, which is what keeps the narrator consistent across a story."""
    chunks = chunk_text(text)
    if not chunks:
        raise TtsError("Nothing to synthesise: the scene narration is empty.")
    if len(chunks) == 1:
        data, mime = provider.synthesize(chunks[0], voice)
        return data, mime, 1

    parts: list[tuple[bytes, str]] = []
    for chunk in chunks:
        parts.append(provider.synthesize(chunk, voice))
    mimes = {m for _, m in parts}
    if len(mimes) > 1:
        raise TtsError("Provider returned mixed audio formats across chunks.")
    mime = mimes.pop()
    if mime == "audio/wav":
        return concat_wavs([p for p, _ in parts], gap=0.28), mime, len(chunks)
    # MP3 frames concatenate cleanly for playback.
    return b"".join(p for p, _ in parts), mime, len(chunks)
