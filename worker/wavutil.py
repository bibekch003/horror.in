"""WAV helpers. Pure stdlib so audio assembly has no binary dependencies."""
from __future__ import annotations

import io
import struct
import wave

SAMPLE_RATE = 16_000


def silence(seconds: float, sample_rate: int = SAMPLE_RATE) -> bytes:
    frames = max(0, int(seconds * sample_rate))
    return b"\x00\x00" * frames


def read_wav(data: bytes) -> tuple[bytes, int]:
    """Returns (pcm_bytes, sample_rate)."""
    with wave.open(io.BytesIO(data), "rb") as w:
        return w.readframes(w.getnframes()), w.getframerate()


def write_wav(pcm: bytes, sample_rate: int = SAMPLE_RATE, channels: int = 1) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(channels)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return buf.getvalue()


def duration_seconds(data: bytes) -> float:
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            return w.getnframes() / float(w.getframerate() or 1)
    except Exception:
        return 0.0


def concat_wavs(parts: list[bytes], gap: float = 0.25, sample_rate: int = SAMPLE_RATE) -> bytes:
    """Concatenates mono 16-bit WAVs, inserting a short breath between chunks."""
    pcm = bytearray()
    for index, part in enumerate(parts):
        if not part:
            continue
        try:
            frames, rate = read_wav(part)
        except Exception:
            continue
        if rate != sample_rate:
            # Cheap resample by decimation/duplication is worse than skipping,
            # so we refuse rather than emit a distorted voice.
            raise ValueError(f"chunk sample rate {rate} != {sample_rate}")
        pcm.extend(frames)
        if index < len(parts) - 1:
            pcm.extend(silence(gap, sample_rate))
    return write_wav(bytes(pcm), sample_rate)


def to_mono_16bit(pcm: bytes) -> bytes:
    return pcm


def peak_normalise(pcm: bytes, target: float = 0.85) -> bytes:
    if not pcm:
        return pcm
    count = len(pcm) // 2
    samples = struct.unpack(f"<{count}h", pcm[: count * 2])
    peak = max(1, max(abs(s) for s in samples))
    if peak == 0:
        return pcm
    gain = min(8.0, (target * 32767) / peak)
    out = struct.pack(f"<{count}h", *(int(max(-32768, min(32767, s * gain))) for s in samples))
    return out
