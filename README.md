# SpeechLoop

A zero-interaction web app that listens to you, waits until you've **truly**
finished speaking, then plays back what you just said. Built for verbal
practice — pronunciation, public speaking, language drills.

## What makes the end-of-speech detection different

Most apps treat any silence longer than ~500 ms as "you're done," which feels
abrupt and cuts off mid-thought pauses. SpeechLoop fuses several signals
before committing to "end":

1. **Silero VAD** classifies every 30 ms frame as speech or non-speech.
2. **Loudness gate** distinguishes the user's voice (close to mic) from
   background TV/music (across the room). User must clear an adaptive
   threshold of `noise_floor + 12 dB`. End-of-speech is driven by
   "ms since last user-loud frame", *not* by what the VAD thinks — so the
   TV staying on doesn't keep the recording open forever.
3. **Personal pause profile** learns *your* mid-sentence pause distribution
   online and sets the silence threshold to your p95 × 1.3 (clamped to
   1.0–4.0 s). A fast talker gets a short threshold; a deliberate talker
   gets a longer one. Default is 1800 ms while still calibrating.
4. **Breath detector** watches the silence window for an inhale (broadband
   energy 300–2500 Hz, a notch above the adaptive noise floor). If you're
   audibly reloading for the next sentence, the end is deferred.
5. **Hard 4 s cap** so the app can never hang.

End is committed only when `silence > personalThreshold AND no breath`.

## Run it

```bash
# Plain HTTP — works on localhost (mic API requires a secure context):
python3 -m http.server 8000
# → http://localhost:8000

# HTTPS — needed if you want to test from a phone on the LAN:
openssl req -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem \
  -days 365 -nodes -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
python3 serve_https.py 8443
# → https://localhost:8443  (browser will warn about the self-signed cert)
```

Click anywhere on the page once to grant mic permission. After that, no
interaction is needed — speak whenever you want, the app handles the rest.

## UI cues

- **Gray orb** — initializing
- **Green orb** — listening for you
- **Red orb (pulsing)** — recording your speech
- **Amber orb (thinking)** — pending end-of-speech decision
- **Blue orb** — replaying

The panel underneath shows live calibration progress, the current personal
threshold, breath signal status, the last decision reason, and the live
energy/centroid frame for tuning.

## Tuning

All knobs live in `CONFIG` at the top of `app.js`:

- `loudnessMarginDb` (12) — raise if TV alone triggers recording, lower if
  the gate is too strict for your normal speech volume.
- `preRollMs` (600) — pre-speech audio included so the first phoneme isn't
  clipped.
- `trailingPadMs` (250) — audio kept after the last loud frame; raise if
  trailing word endings get clipped.
- `defaultThresholdMs` (1800) — silence threshold used until the personal
  pause profile is calibrated.

## Files

- `index.html` — UI
- `style.css` — styling
- `app.js` — full pipeline (capture, VAD, loudness gate, breath, pause
  profile, state machine, replay)
- `serve_https.py` — tiny SSL static-file server for LAN testing
