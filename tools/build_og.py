#!/usr/bin/env python3
"""Generate og.png — 1200x630 Open Graph / Twitter Card preview image.

Run on the host (needs Pillow + Lato/DejaVu fonts):
  python3 tools/build_og.py
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "og.png"

W, H = 1200, 630
BG = (13, 17, 23)        # #0d1117
TEXT = (230, 237, 243)   # #e6edf3
MUTED = (139, 148, 158)  # #8b949e
ACCENT = (88, 166, 255)  # #58a6ff

FONT_TITLE = "/usr/share/fonts/truetype/lato/Lato-Bold.ttf"
FONT_BODY = "/usr/share/fonts/truetype/lato/Lato-Regular.ttf"
FONT_MONO = "/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf"


def draw_audio_bars(draw, y_center, max_amp, area_x, area_w):
    """Mirrored vertical bars (audio-editor style) with a 'two-syllable'
    envelope so it looks like a recorded word, not noise."""
    random.seed(11)
    bar_w = 6
    gap = 4
    step = bar_w + gap
    num = area_w // step

    for i in range(num):
        t = i / max(num - 1, 1)
        # Two overlapping bursts give the visual cadence of a short phrase.
        env = (
            math.exp(-((t - 0.30) ** 2) * 22)
            + 0.85 * math.exp(-((t - 0.72) ** 2) * 30)
        )
        detail = 0.45 + 0.55 * abs(math.sin(i * 0.85 + 0.7))
        rand = 0.6 + 0.55 * random.random()
        h = max_amp * env * detail * rand
        h = max(2, h)  # tiny baseline so quiet sections still register
        x = area_x + i * step
        # Opacity rises with amplitude — peaks pop, quiet bars recede.
        alpha = int(140 + 115 * min(h / max_amp, 1.0))
        draw.rectangle(
            [x, y_center - h, x + bar_w, y_center + h],
            fill=(*ACCENT, alpha),
        )


def main() -> None:
    img = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(img, "RGBA")

    # Audio-editor-style waveform centerpiece.
    draw_audio_bars(draw, y_center=445, max_amp=105, area_x=80, area_w=W - 160)

    title_font = ImageFont.truetype(FONT_TITLE, 108)
    sub_font = ImageFont.truetype(FONT_BODY, 38)
    url_font = ImageFont.truetype(FONT_MONO, 26)

    draw.text((80, 90), "Listen to Yourself", font=title_font, fill=TEXT)
    draw.text(
        (82, 230),
        "Free English speaking practice — in your browser.",
        font=sub_font,
        fill=MUTED,
    )
    draw.text((82, 558), "looper.wordbook.cool", font=url_font, fill=ACCENT)

    img.save(OUT, "PNG", optimize=True)
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
