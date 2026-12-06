"""Image providers.

`placeholder` is deterministic procedural artwork, clearly labelled as such in
the database and the UI. It exists so scene planning and video assembly can be
built and tested without an image model — it is never presented as AI art.
"""
from __future__ import annotations

import base64
import hashlib
import io
import math
import random
from typing import Protocol

import httpx
from PIL import Image, ImageDraw, ImageFilter

from config import Config


class ImageError(RuntimeError):
    pass


SIZES = {"16:9": (1920, 1080), "9:16": (1080, 1920), "1:1": (1024, 1024)}


class ImageProvider(Protocol):
    name: str
    quality: str

    def generate(self, prompt: str, aspect: str) -> tuple[bytes, str]: ...


def _palette(prompt: str) -> tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]:
    seed = int(hashlib.sha256(prompt.encode()).hexdigest()[:8], 16)
    rng = random.Random(seed)
    base = (rng.randint(8, 22), rng.randint(9, 20), rng.randint(11, 24))
    accent = (rng.randint(40, 90), rng.randint(14, 40), rng.randint(16, 42))
    glow = (rng.randint(120, 190), rng.randint(90, 140), rng.randint(70, 110))
    return base, accent, glow


class PlaceholderArt:
    """Deterministic atmospheric artwork.

    Same visual recipe as the first implementation, with the expensive parts
    (vignette blur, PNG compression) tuned so a 1080p frame renders in ~1.5s
    instead of ~18s on a small machine.
    """

    name = "placeholder"
    quality = "placeholder"

    def generate(self, prompt: str, aspect: str) -> tuple[bytes, str]:
        width, height = SIZES.get(aspect, SIZES["16:9"])
        seed = int(hashlib.sha256(prompt.encode()).hexdigest()[:8], 16)
        rng = random.Random(seed)
        base, accent, glow = _palette(prompt)

        img = Image.new("RGB", (width, height), base)
        draw = ImageDraw.Draw(img, "RGBA")

        # Vertical light falloff.
        for y in range(height):
            t = y / height
            shade = int(18 * (1 - t))
            draw.line([(0, y), (width, y)], fill=(base[0] + shade, base[1] + shade, base[2] + shade + 2))

        # One off-centre light source, like a practical lamp or doorway.
        cx = int(width * rng.uniform(0.2, 0.8))
        cy = int(height * rng.uniform(0.15, 0.5))
        radius = int(min(width, height) * rng.uniform(0.25, 0.45))
        for step in range(radius, 0, -max(1, radius // 60)):
            alpha = int(28 * (1 - step / radius))
            draw.ellipse([cx - step, cy - step * 0.75, cx + step, cy + step * 0.75], fill=(*glow, alpha))

        # Architectural silhouettes: doorways, windows, a corridor.
        for _ in range(rng.randint(3, 6)):
            w = rng.randint(int(width * 0.05), int(width * 0.22))
            h = rng.randint(int(height * 0.25), int(height * 0.75))
            x = rng.randint(0, max(1, width - w))
            y = rng.randint(int(height * 0.25), max(int(height * 0.3), height - h))
            draw.rectangle([x, y, x + w, y + h], fill=(*accent, rng.randint(90, 170)))

        # Floor line and a single thin bright edge for depth.
        horizon = int(height * rng.uniform(0.62, 0.78))
        draw.rectangle([0, horizon, width, height], fill=(max(0, base[0] - 4), max(0, base[1] - 3), max(0, base[2] - 2), 120))
        draw.line([(0, horizon), (width, horizon)], fill=(*glow, 40), width=max(1, height // 400))

        # Grain from a seeded RNG so the same prompt always yields the same frame.
        gsmall = (max(1, width // 2), max(1, height // 2))
        noise = Image.frombytes("L", gsmall, rng.randbytes(gsmall[0] * gsmall[1])).resize((width, height))
        img = Image.composite(img, Image.new("RGB", (width, height), (0, 0, 0)), noise.point(lambda v: 215 + v // 12))

        # Vignette, built small then upscaled — blurring 2MP is the slow part.
        vsmall = (max(8, width // 8), max(8, height // 8))
        vignette = Image.new("L", vsmall, 0)
        ImageDraw.Draw(vignette).ellipse(
            [-vsmall[0] * 0.25, -vsmall[1] * 0.3, vsmall[0] * 1.25, vsmall[1] * 1.3], fill=255
        )
        vignette = vignette.resize((width, height), Image.BILINEAR).filter(ImageFilter.GaussianBlur(max(2, width // 100)))
        img = Image.composite(img, Image.new("RGB", (width, height), (0, 0, 0)), vignette)

        buf = io.BytesIO()
        img.save(buf, format="PNG", compress_level=3)
        return buf.getvalue(), "image/png"


class OpenAICompatibleImage:
    name = "openai-compatible"
    quality = "production"

    def __init__(self, cfg: Config):
        self.cfg = cfg

    def generate(self, prompt: str, aspect: str) -> tuple[bytes, str]:
        if not self.cfg.image_base_url:
            raise ImageError("IMAGE_BASE_URL is not configured.")
        size = "1024x1792" if aspect == "9:16" else "1792x1024" if aspect == "16:9" else "1024x1024"
        headers = {"content-type": "application/json"}
        if self.cfg.image_api_key:
            headers["authorization"] = f"Bearer {self.cfg.image_api_key}"
        res = httpx.post(
            f"{self.cfg.image_base_url.rstrip('/')}/images/generations",
            headers=headers,
            json={
                "model": self.cfg.image_model or "gpt-image-1",
                "prompt": prompt,
                "size": size,
                "n": 1,
                "response_format": "b64_json",
            },
            timeout=180,
        )
        if res.status_code >= 400:
            raise ImageError(f"image endpoint HTTP {res.status_code}: {res.text[:200]}")
        payload = res.json()
        try:
            b64 = payload["data"][0]["b64_json"]
        except (KeyError, IndexError, TypeError) as exc:
            raise ImageError("Image endpoint returned no image data.") from exc
        return base64.b64decode(b64), "image/png"


class StabilityImage:
    name = "stability"
    quality = "production"

    def __init__(self, cfg: Config):
        self.cfg = cfg

    def generate(self, prompt: str, aspect: str) -> tuple[bytes, str]:
        if not self.cfg.image_api_key:
            raise ImageError("IMAGE_API_KEY is required for Stability.")
        ratio = "9:16" if aspect == "9:16" else "16:9" if aspect == "16:9" else "1:1"
        res = httpx.post(
            "https://api.stability.ai/v2beta/stable-image/generate/core",
            headers={"authorization": f"Bearer {self.cfg.image_api_key}", "accept": "image/*"},
            files={"none": ""},
            data={"prompt": prompt, "aspect_ratio": ratio, "output_format": "png"},
            timeout=180,
        )
        if res.status_code >= 400:
            raise ImageError(f"stability HTTP {res.status_code}: {res.text[:200]}")
        return res.content, "image/png"


def build_image(cfg: Config) -> ImageProvider:
    provider = (cfg.image_provider or "placeholder").lower()
    if provider == "openai-compatible":
        return OpenAICompatibleImage(cfg)
    if provider == "stability":
        return StabilityImage(cfg)
    return PlaceholderArt()


def intro_card(title: str, brand: str | None, aspect: str) -> bytes:
    """Title card rendered with Pillow so no font download is needed."""
    width, height = SIZES.get(aspect, SIZES["16:9"])
    img = Image.new("RGB", (width, height), (8, 9, 11))
    draw = ImageDraw.Draw(img)
    for i in range(60):
        alpha = 255 - int(255 * (i / 60))
        draw.rectangle(
            [0, int(height * 0.32) + i * 2, width, int(height * 0.32) + i * 2 + 2],
            fill=(30 + alpha // 12, 12 + alpha // 24, 12 + alpha // 24),
        )
    # Pillow's default bitmap font keeps this dependency-free and portable.
    text = title[:60]
    draw.text((width // 2 - len(text) * 3, height // 2), text, fill=(232, 230, 226))
    if brand:
        draw.text((width // 2 - len(brand) * 3, int(height * 0.58)), brand[:40], fill=(150, 90, 84))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def text_overlay_image(headline: str, subline: str | None, background: bytes | None, aspect: str = "16:9") -> bytes:
    width, height = SIZES.get(aspect, SIZES["16:9"])
    if background:
        img = Image.open(io.BytesIO(background)).convert("RGB").resize((width, height))
    else:
        img = Image.new("RGB", (width, height), (10, 11, 13))
    overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    odraw = ImageDraw.Draw(overlay)
    band_h = int(height * 0.34)
    odraw.rectangle([0, height - band_h, width, height], fill=(0, 0, 0, 165))
    img = Image.alpha_composite(img.convert("RGBA"), overlay).convert("RGB")
    draw = ImageDraw.Draw(img)
    draw.text((int(width * 0.06), height - band_h + int(band_h * 0.28)), headline[:48], fill=(240, 238, 234))
    if subline:
        draw.text((int(width * 0.06), height - band_h + int(band_h * 0.62)), subline[:60], fill=(196, 160, 156))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def scaled_size(aspect: str) -> tuple[int, int]:
    return SIZES.get(aspect, SIZES["16:9"])


def estimate_reading_order(prompt: str) -> int:
    """Stable hash used only for deterministic variation between scenes."""
    return int(math.fsum(ord(c) for c in prompt)) % 1000
