"""Offline preview voice: a small cascade/parallel formant synthesiser.

This is NOT a neural TTS model and it is labelled `preview` everywhere it is
used. Its job is to give the pipeline real, correctly-timed speech audio so
narration timing, subtitles and video assembly can be tested and previewed
without any external service or model download.

Signal path: glottal pulse train (voiced) or shaped noise (unvoiced) -> three
resonators (F1..F3) -> int16 PCM at 22.05 kHz.
"""
from __future__ import annotations

import math
import random
import struct
from dataclasses import dataclass

from wavutil import SAMPLE_RATE, peak_normalise, write_wav

_SILENCE_12MS = [0.0] * int(SAMPLE_RATE * 0.012)

# --------------------------------------------------------------------- G2P
# (grapheme, phonemes) — ordered longest-first.
RULES: list[tuple[str, str]] = [
    ("tion", "sh uh n"), ("sion", "zh uh n"), ("ough", "oh"),
    ("tch", "ch"), ("dge", "j"), ("igh", "ay"), ("air", "er"),
    ("ear", "ee r"), ("eer", "ee r"), ("our", "ow er"),
    ("sh", "sh"), ("ch", "ch"), ("th", "th"), ("ph", "f"), ("wh", "w"),
    ("ck", "k"), ("ng", "ng"), ("qu", "kw"), ("gh", ""),
    ("oo", "oo"), ("ee", "ee"), ("ea", "ee"), ("ai", "ay"), ("ay", "ay"),
    ("ou", "ow"), ("ow", "ow"), ("oi", "oy"), ("oy", "oy"), ("au", "aw"),
    ("aw", "aw"), ("ie", "ee"), ("ei", "ay"), ("oa", "oh"), ("ue", "oo"),
    ("ui", "oo"), ("er", "er"), ("ir", "er"), ("ur", "er"), ("ar", "aa r"),
    ("or", "oh r"),
    ("a", "ae"), ("b", "b"), ("c", "k"), ("d", "d"), ("e", "eh"), ("f", "f"),
    ("g", "g"), ("h", "h"), ("i", "ih"), ("j", "j"), ("k", "k"), ("l", "l"),
    ("m", "m"), ("n", "n"), ("o", "oh"), ("p", "p"), ("q", "k"), ("r", "r"),
    ("s", "s"), ("t", "t"), ("u", "uh"), ("v", "v"), ("w", "w"), ("x", "ks"),
    ("y", "y"), ("z", "z"),
]

WORDS = {
    "the": "dh uh", "a": "uh", "an": "ae n", "of": "uh v", "to": "t oo",
    "and": "ae n d", "is": "ih z", "was": "w uh z", "it": "ih t", "in": "ih n",
    "on": "oh n", "at": "ae t", "that": "dh ae t", "this": "dh ih s",
    "with": "w ih dh", "for": "f oh r", "his": "h ih z", "her": "h er",
    "they": "dh ay", "we": "w ee", "you": "y oo", "i": "ay", "he": "h ee",
    "she": "sh ee", "not": "n oh t", "but": "b uh t", "what": "w uh t",
    "when": "w eh n", "where": "w eh r", "who": "h oo", "why": "w ay",
    "how": "h ow", "there": "dh eh r", "here": "h ee r", "one": "w uh n",
    "two": "t oo", "three": "th r ee", "said": "s eh d", "have": "h ae v",
    "from": "f r uh m", "were": "w er", "been": "b ih n", "would": "w uh d",
    "could": "k uh d", "should": "sh uh d", "their": "dh eh r", "are": "aa r",
    "no": "n oh", "do": "d oo", "so": "s oh", "if": "ih f", "my": "m ay",
    "your": "y oh r", "its": "ih t s", "into": "ih n t oo", "than": "dh ae n",
    "then": "dh eh n", "them": "dh eh m", "because": "b ih k aw z",
    "through": "th r oo", "night": "n ay t", "light": "l ay t",
    "door": "d oh r", "room": "r oo m", "house": "h ow s", "voice": "v oy s",
}

VOWELS: dict[str, tuple[float, float, float]] = {
    "ae": (730, 1090, 2440), "ah": (640, 1190, 2390), "aw": (570, 840, 2410),
    "ay": (480, 1720, 2520), "eh": (530, 1840, 2480), "ee": (270, 2290, 3010),
    "er": (490, 1350, 1690), "ih": (390, 1990, 2550), "oh": (570, 840, 2410),
    "oo": (300, 870, 2240), "ow": (520, 920, 2560), "oy": (470, 900, 2400),
    "uh": (640, 1190, 2390), "aa": (700, 1220, 2600),
}

# (voiced?, f1, f2, f3, duration_ms)
CONSONANTS: dict[str, tuple[bool, float, float, float, int]] = {
    "p": (False, 400, 1100, 2200, 70), "b": (True, 350, 900, 2100, 65),
    "t": (False, 400, 1800, 2600, 65), "d": (True, 350, 1700, 2600, 60),
    "k": (False, 400, 2000, 2800, 70), "g": (True, 350, 1900, 2700, 65),
    "f": (False, 400, 1400, 2400, 90), "v": (True, 350, 1300, 2300, 80),
    "s": (False, 400, 1700, 2600, 100), "z": (True, 350, 1600, 2500, 90),
    "sh": (False, 400, 1900, 2400, 110), "zh": (True, 350, 1800, 2300, 100),
    "th": (False, 400, 1600, 2500, 90), "dh": (True, 350, 1500, 2400, 80),
    "h": (False, 500, 1500, 2500, 70), "m": (True, 300, 1000, 2200, 80),
    "n": (True, 300, 1500, 2500, 75), "ng": (True, 300, 1700, 2600, 80),
    "l": (True, 350, 1100, 2600, 75), "r": (True, 400, 1200, 1600, 75),
    "w": (True, 300, 700, 2200, 65), "y": (True, 300, 2100, 2900, 65),
    "ch": (False, 400, 1800, 2500, 100), "j": (True, 350, 1700, 2400, 95),
    "ks": (False, 400, 1900, 2700, 110),
}


def word_to_phonemes(word: str) -> list[str]:
    lowered = word.lower()
    if lowered in WORDS:
        return WORDS[lowered].split()
    out: list[str] = []
    i = 0
    while i < len(lowered):
        matched = False
        for grapheme, phones in RULES:
            if lowered.startswith(grapheme, i):
                if phones:
                    out.extend(phones.split())
                i += len(grapheme)
                matched = True
                break
        if not matched:
            i += 1
    # A trailing 'e' after a consonant is silent in English ("stone").
    if len(out) > 1 and out[-1] == "eh" and lowered.endswith("e"):
        out.pop()
    return out or ["uh"]


@dataclass
class VoiceParams:
    f0: float = 108.0
    speed: float = 1.0
    pitch: float = 1.0
    breathiness: float = 0.25


class Resonator:
    __slots__ = ("a1", "a2", "gain", "y1", "y2")

    def __init__(self, freq: float, bandwidth: float, sample_rate: int):
        r = math.exp(-math.pi * bandwidth / sample_rate)
        theta = 2 * math.pi * freq / sample_rate
        self.a1 = 2 * r * math.cos(theta)
        self.a2 = -(r * r)
        self.gain = (1 - r) * math.sqrt(1 - r * r)
        self.y1 = 0.0
        self.y2 = 0.0

    def process(self, x: float) -> float:
        y = self.gain * x + self.a1 * self.y1 + self.a2 * self.y2
        self.y2 = self.y1
        self.y1 = y
        return y


def _synth_segment(phones: list[str], params: VoiceParams, rng: random.Random) -> list[float]:
    """Renders one word. The inner loop is written for speed: local bindings,
    inlined resonators and no per-sample trig calls."""
    sr = SAMPLE_RATE
    out: list[float] = []
    rand = rng.random
    phase = 0.0
    f0 = max(60.0, params.f0 * params.pitch)
    declination = 0.0
    breath = params.breathiness * 0.12

    for index, phone in enumerate(phones):
        if phone in VOWELS:
            f1, f2, f3 = VOWELS[phone]
            dur = int(sr * (0.135 / max(0.5, params.speed)))
            voiced, noise_mix = True, breath
        elif phone in CONSONANTS:
            voiced, f1, f2, f3, ms = CONSONANTS[phone]
            dur = int(sr * (ms / 1000.0) / max(0.5, params.speed))
            noise_mix = 0.0 if voiced else 0.95
        else:
            continue

        r1 = Resonator(f1, 90, sr)
        r2 = Resonator(f2, 110, sr)
        r3 = Resonator(f3, 160, sr)
        g1, a11, a12 = r1.gain, r1.a1, r1.a2
        g2, a21, a22 = r2.gain, r2.a1, r2.a2
        g3, a31, a32 = r3.gain, r3.a1, r3.a2
        y1a = y1b = y2a = y2b = y3a = y3b = 0.0

        declination = min(0.22, declination + 0.00004 * dur / sr)
        period = sr / (f0 * (1.0 - declination))
        use_third = voiced

        for _ in range(dur):
            phase += 1.0
            if phase >= period:
                phase -= period
                glottal = 1.0
            else:
                glottal = 0.0

            if voiced:
                src = glottal * 0.85 + 0.15
                if noise_mix:
                    src = src * (1.0 - noise_mix) + rand() * noise_mix
            else:
                src = rand() * 2.0 - 1.0

            y1 = g1 * src + a11 * y1a + a12 * y1b
            y1b, y1a = y1a, y1
            y2 = g2 * src + a21 * y2a + a22 * y2b
            y2b, y2a = y2a, y2
            if use_third:
                y3 = g3 * src + a31 * y3a + a32 * y3b
                y3b, y3a = y3a, y3
                out.append(y1 + y2 * 0.6 + y3 * 0.25)
            else:
                out.append(y1 + y2 * 0.5)

        if index < len(phones) - 1:
            out.extend(_SILENCE_12MS)
    return out


def synthesize(text: str, params: VoiceParams | None = None) -> bytes:
    """Renders text to a mono 16-bit WAV. Deterministic for a given input."""
    params = params or VoiceParams()
    rng = random.Random(1234)
    samples: list[float] = []
    words = text.replace("\n", " . ").split(" ")

    for raw in words:
        token = raw.strip()
        if not token:
            samples.extend([0.0] * int(SAMPLE_RATE * 0.06))
            continue
        trailing = ""
        while token and token[-1] in ",.;:!?—-\"'":
            trailing = token[-1] + trailing
            token = token[:-1]
        leading = ""
        while token and token[0] in "\"'—(":
            leading = leading + token[0]
            token = token[1:]
        if leading:
            samples.extend([0.0] * int(SAMPLE_RATE * 0.02))
        if token:
            phones = word_to_phonemes(token)
            samples.extend(_synth_segment(phones, params, rng))
        if trailing:
            if trailing[0] in ".!?":
                samples.extend([0.0] * int(SAMPLE_RATE * 0.36))
            elif trailing[0] in ",;:":
                samples.extend([0.0] * int(SAMPLE_RATE * 0.18))
            else:
                samples.extend([0.0] * int(SAMPLE_RATE * 0.06))
        else:
            samples.extend([0.0] * int(SAMPLE_RATE * 0.03))

    if not samples:
        samples = [0.0] * int(SAMPLE_RATE * 0.2)

    # Gentle fade in/out to avoid clicks at clip boundaries.
    fade = int(SAMPLE_RATE * 0.01)
    for i in range(min(fade, len(samples))):
        samples[i] *= i / fade
        samples[-1 - i] *= i / fade

    peak = max((abs(s) for s in samples), default=0.0) or 1.0
    scale = 26000.0 / peak
    pcm = struct.pack(f"<{len(samples)}h", *(int(max(-32768, min(32767, s * scale))) for s in samples))
    return write_wav(peak_normalise(pcm), SAMPLE_RATE)
