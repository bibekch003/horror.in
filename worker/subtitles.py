"""Subtitle generation.

Timing is derived from the rendered narration duration of each scene, then
distributed across that scene's text in proportion to character count. This is
sentence-level synchronisation, not word-level forced alignment — and the UI
says so.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+")


@dataclass
class Cue:
    start: float
    end: float
    text: str


def _wrap(text: str, width: int = 42) -> str:
    words = text.split()
    lines: list[str] = []
    current = ""
    for word in words:
        if len(current) + len(word) + 1 > width:
            if current:
                lines.append(current)
            current = word
        else:
            current = f"{current} {word}".strip()
    if current:
        lines.append(current)
    return "\n".join(lines[:2])


def build_cues(scenes: list[dict], durations: list[float]) -> list[Cue]:
    cues: list[Cue] = []
    clock = 0.0
    for scene, duration in zip(scenes, durations):
        text = " ".join(str(scene.get("narration", "")).split())
        if not text:
            clock += duration
            continue
        sentences = [s for s in SENTENCE_SPLIT.split(text) if s.strip()]
        if not sentences:
            clock += duration
            continue
        total_chars = sum(len(s) for s in sentences) or 1
        cursor = clock
        for sentence in sentences:
            share = max(1.2, duration * (len(sentence) / total_chars))
            cues.append(Cue(start=cursor, end=min(clock + duration, cursor + share), text=_wrap(sentence)))
            cursor += share
        clock += duration
    return cues


def _ts(seconds: float, vtt: bool) -> str:
    ms = int(round(seconds * 1000))
    h, ms = divmod(ms, 3_600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    sep = "." if vtt else ","
    return f"{h:02d}:{m:02d}:{s:02d}{sep}{ms:03d}"


def to_srt(cues: list[Cue]) -> str:
    blocks = [f"{i}\n{_ts(c.start, False)} --> {_ts(c.end, False)}\n{c.text}\n" for i, c in enumerate(cues, start=1)]
    return "\n".join(blocks)


def to_vtt(cues: list[Cue]) -> str:
    blocks = ["WEBVTT\n"] + [f"{_ts(c.start, True)} --> {_ts(c.end, True)}\n{c.text}\n" for c in cues]
    return "\n".join(blocks)
