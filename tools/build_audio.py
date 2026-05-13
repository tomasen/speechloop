#!/usr/bin/env python3
"""Generate one WAV per prompt sentence using Piper (offline neural TTS).

Idempotent: skips files that already exist. Auto-downloads the voice model
on first run. WAV filenames are SHA-256(plain text)[:16] so they match what
prompts.js computes in the browser.

Run from the dev container:
  docker exec -w /app dev-speechloop python tools/build_audio.py
"""
import hashlib
import re
import sys
import urllib.request
import wave
from pathlib import Path

from piper import PiperVoice

ROOT = Path(__file__).resolve().parent.parent
PROMPTS_FILE = ROOT / "prompts.js"
AUDIO_DIR = ROOT / "audio"
VOICES_DIR = ROOT / "tools" / "voices"

VOICE_NAME = "en_US-ryan-high"
VOICE_URL_BASE = (
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
    "en/en_US/ryan/high/"
)

ENTRY_RE = re.compile(r'\{\s*text:\s*"([^"]*)"\s*,\s*cite:\s*"([^"]*)"\s*\}')


def plain(text: str) -> str:
    return re.sub(r"</?u>", "", text)


def hash_of(text: str) -> str:
    return hashlib.sha256(plain(text).encode("utf-8")).hexdigest()[:16]


def ensure_voice() -> Path:
    VOICES_DIR.mkdir(parents=True, exist_ok=True)
    onnx = VOICES_DIR / f"{VOICE_NAME}.onnx"
    cfg = VOICES_DIR / f"{VOICE_NAME}.onnx.json"
    for path, suffix in [(onnx, ".onnx"), (cfg, ".onnx.json")]:
        if path.exists():
            continue
        url = VOICE_URL_BASE + f"{VOICE_NAME}{suffix}"
        print(f"Downloading {path.name} from HF ...", flush=True)
        urllib.request.urlretrieve(url, path)
    return onnx


def main() -> int:
    AUDIO_DIR.mkdir(exist_ok=True)
    onnx_path = ensure_voice()
    print(f"Loading voice {VOICE_NAME} ...", flush=True)
    voice = PiperVoice.load(str(onnx_path))

    entries = ENTRY_RE.findall(PROMPTS_FILE.read_text(encoding="utf-8"))
    if not entries:
        print("No prompts found — check ENTRY_RE.", file=sys.stderr)
        return 1
    print(f"Found {len(entries)} prompts.", flush=True)

    generated = 0
    for text, _cite in entries:
        h = hash_of(text)
        dest = AUDIO_DIR / f"{h}.wav"
        if dest.exists():
            continue
        clean = plain(text)
        print(f"  -> {h}.wav  {clean[:60]}{'…' if len(clean) > 60 else ''}", flush=True)
        with wave.open(str(dest), "wb") as wav_file:
            voice.synthesize_wav(clean, wav_file)
        generated += 1

    total = len(list(AUDIO_DIR.glob("*.wav")))
    print(f"Generated {generated} new file(s). Total in audio/: {total}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
