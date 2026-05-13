#!/usr/bin/env python3
"""Dev server: static files + on-demand Piper TTS (stateless origin).

Routes:
  GET /              → index.html with mtime cache-busters on local <script>/<link>
  GET /tts?text=...  → WAV synthesized by Piper in-memory on every origin hit.
                       Response carries public, max-age=86400 so Cloudflare and
                       the browser cache it downstream — the origin stays
                       stateless, but most repeat plays never reach the origin.
  GET /<anything>    → static file from working dir (no-cache).
"""
import http.server
import io
import os
import re
import sys
import threading
import urllib.parse
import urllib.request
import wave
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 3000
ROOT = Path(__file__).resolve().parent

# === Piper TTS ===
VOICE_NAME = "en_US-ryan-high"
VOICE_URL_BASE = (
    "https://huggingface.co/rhasspy/piper-voices/resolve/main/"
    "en/en_US/ryan/high/"
)
VOICES_DIR = ROOT / "tools" / "voices"

# length_scale > 1 slows speech without changing pitch; 1.15 is a natural,
# unhurried pace for pronunciation practice.
SPEECH_LENGTH_SCALE = 1.15

_voice = None
_voice_lock = threading.Lock()
_syn_config = None


def ensure_voice() -> Path:
    VOICES_DIR.mkdir(parents=True, exist_ok=True)
    onnx = VOICES_DIR / f"{VOICE_NAME}.onnx"
    cfg = VOICES_DIR / f"{VOICE_NAME}.onnx.json"
    for path, suffix in [(onnx, ".onnx"), (cfg, ".onnx.json")]:
        if path.exists():
            continue
        url = VOICE_URL_BASE + f"{VOICE_NAME}{suffix}"
        print(f"Downloading {path.name} ...", flush=True)
        urllib.request.urlretrieve(url, path)
    return onnx


def get_voice():
    global _voice
    if _voice is None:
        with _voice_lock:
            if _voice is None:
                from piper import PiperVoice
                onnx = ensure_voice()
                print(f"Loading voice {VOICE_NAME} ...", flush=True)
                _voice = PiperVoice.load(str(onnx))
    return _voice


def get_syn_config():
    global _syn_config
    if _syn_config is None:
        from piper.config import SynthesisConfig
        _syn_config = SynthesisConfig(length_scale=SPEECH_LENGTH_SCALE)
    return _syn_config


def synthesize(text: str) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wav_file:
        get_voice().synthesize_wav(text, wav_file, syn_config=get_syn_config())
    return buf.getvalue()


# === Static asset cache-busting (rewrites HTML to add ?v=<mtime>) ===
ASSET_RE = re.compile(
    rb'(<(?:script|link)\b[^>]*?\b(?:src|href)=")([^"?#]+)"',
    re.IGNORECASE,
)


def cache_bust(html: bytes) -> bytes:
    def repl(m):
        prefix, url = m.group(1), m.group(2)
        if url.startswith(b"http://") or url.startswith(b"https://") or url.startswith(b"//"):
            return m.group(0)
        local = (ROOT / url.decode("utf-8").lstrip("/")).resolve()
        try:
            if not str(local).startswith(str(ROOT)):
                return m.group(0)
            mtime = int(local.stat().st_mtime)
        except OSError:
            return m.group(0)
        return prefix + url + f'?v={mtime}"'.encode("utf-8")
    return ASSET_RE.sub(repl, html)


class DevHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        if not getattr(self, "_skip_no_cache", False):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
            self.send_header("Expires", "0")
        super().end_headers()

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        self._skip_no_cache = False
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/tts":
            self._handle_tts(parsed.query)
            return

        path = self.translate_path(self.path)
        if os.path.isdir(path):
            path = os.path.join(path, "index.html")
        if path.endswith(".html") and os.path.isfile(path):
            with open(path, "rb") as f:
                body = cache_bust(f.read())
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def _handle_tts(self, query: str):
        params = urllib.parse.parse_qs(query)
        text = (params.get("text", [""])[0]).strip()
        if not text:
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b"missing 'text'")
            return
        if len(text) > 1000:
            self.send_response(400)
            self.end_headers()
            self.wfile.write(b"text too long (max 1000)")
            return
        try:
            wav = synthesize(text)
        except Exception as e:
            print(f"TTS error: {e}", file=sys.stderr, flush=True)
            self.send_response(500)
            self.end_headers()
            self.wfile.write(str(e).encode("utf-8"))
            return
        # Origin is stateless; let CF and browsers cache for a day. Synthesis
        # is deterministic per text, so the URL key (?text=…) is the cache key.
        self._skip_no_cache = True
        self.send_response(200)
        self.send_header("Content-Type", "audio/x-wav")
        self.send_header("Content-Length", str(len(wav)))
        self.send_header("Cache-Control", "public, max-age=86400")
        self.end_headers()
        self.wfile.write(wav)


if __name__ == "__main__":
    print(f"Preloading Piper voice {VOICE_NAME}...", flush=True)
    get_voice()
    print(f"Serving HTTP on http://0.0.0.0:{PORT}", flush=True)
    httpd = http.server.HTTPServer(("0.0.0.0", PORT), DevHandler)
    httpd.serve_forever()
