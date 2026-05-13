// SpeechLoop — auto-replay with multi-signal end-of-speech detection.
//
// State machine: INIT → IDLE → SPEAKING → PENDING → (REPLAYING) → IDLE
//   - SPEAKING: VAD says we're hearing speech; recording into ring buffer.
//   - PENDING : VAD said speech ended; we're deciding whether it's TRULY the
//               end or just a mid-sentence pause. Three signals decide:
//                 (1) elapsed silence vs. personal pause threshold
//                 (2) presence of an inhale (breath = "loading next sentence")
//                 (3) hard 4 s cap so the app can never hang.

const CONFIG = {
  defaultThresholdMs: 1800,
  hardCapMs: 4000,
  minThresholdMs: 1000,
  calibrationPauseSamples: 6,
  bufferSeconds: 30,
  breathFrameMs: 30,
  breathMinFrames: 4,            // ~120 ms of broadband mid-band noise
  breathFloorMarginDb: 8,        // breath energy must be this far above noise
  breathCeilingMarginDb: 28,     // ...but not as loud as actual speech
  breathCentroidMinHz: 300,
  breathCentroidMaxHz: 2500,
  silenceFloorWindowMs: 5000,
  silenceFloorCapDb: -50,        // floor estimate is clamped above this
  pendingPollMs: 200,
  // Loudness gate — separates the user's voice (close to mic) from
  // background TV/music. User must clear (floor + this) to count as speaking.
  loudnessMarginDb: 12,
  loudnessForcePendingMs: 250,   // SPEAKING → PENDING after this much quiet
  loudnessPollMs: 80,
  loudnessGateLookbackMs: 300,   // VAD-start is only honored if loud recently
  // Pre-roll: rewind this much from the moment VAD fires onSpeechStart, so
  // we don't clip the first phoneme. VAD typically needs ~100 ms to confirm
  // speech, plus there's frame-buffer latency, so 600 ms is a safe cushion.
  preRollMs: 600,
  // Tail pad: end the replay slice this many ms after the last loud frame,
  // so trailing fricatives ("...isssss") aren't clipped — but we still cut
  // off the long silence we waited through to confirm end-of-speech.
  trailingPadMs: 250,
};

let state = 'INIT';
let audioCtx, analyser, micStream, micVad;
let captureProcessor, captureMute;
let ringBuffer, ringWriteIdx = 0;
let speechStartIdx = null;
let pendingTimer = null;
let lastSamples = null;
let breathTimer = null;
let loudnessTimer = null;
let liveTimer = null;

const $ = (id) => document.getElementById(id);
const orb = $('orb');
const statusEl = $('status');

class PauseProfile {
  constructor() {
    this.midPauses = [];
    this.maxSamples = 50;
  }
  observe(ms) {
    if (ms < 2000) {
      this.midPauses.push(ms);
      if (this.midPauses.length > this.maxSamples) this.midPauses.shift();
    }
  }
  isCalibrated() {
    return this.midPauses.length >= CONFIG.calibrationPauseSamples;
  }
  progress() {
    return Math.min(1, this.midPauses.length / CONFIG.calibrationPauseSamples);
  }
  thresholdMs() {
    if (!this.isCalibrated()) return CONFIG.defaultThresholdMs;
    const sorted = [...this.midPauses].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    return Math.max(
      CONFIG.minThresholdMs,
      Math.min(CONFIG.hardCapMs, Math.round(p95 * 1.3))
    );
  }
}

class BreathDetector {
  constructor(sampleRate, fftSize) {
    this.binHz = sampleRate / fftSize;
    this.frames = [];
    this.maxFrames = Math.ceil(8000 / CONFIG.breathFrameMs);
    this.silenceFloorDb = -60;
    this.recentEnergyDb = [];
    this.recentEnergyMax = Math.ceil(
      CONFIG.silenceFloorWindowMs / CONFIG.breathFrameMs
    );
    this.lastLoudFrameTime = 0;
    this.lastEnergyDb = -100;
  }
  push(timeDomain, freqDb) {
    let sumSq = 0;
    for (let i = 0; i < timeDomain.length; i++) {
      sumSq += timeDomain[i] * timeDomain[i];
    }
    const rms = Math.sqrt(sumSq / timeDomain.length);
    const energyDb = 20 * Math.log10(rms + 1e-10);

    let weighted = 0, total = 0;
    for (let i = 1; i < freqDb.length; i++) {
      const lin = Math.pow(10, freqDb[i] / 20);
      weighted += i * this.binHz * lin;
      total += lin;
    }
    const centroidHz = total > 0 ? weighted / total : 0;

    // Adaptive silence floor: rolling p10 of recent energies, clamped
    // so it doesn't sink below the cap in a very quiet room.
    this.recentEnergyDb.push(energyDb);
    if (this.recentEnergyDb.length > this.recentEnergyMax) {
      this.recentEnergyDb.shift();
    }
    if (this.recentEnergyDb.length > 20) {
      const sorted = [...this.recentEnergyDb].sort((a, b) => a - b);
      const p10 = sorted[Math.floor(sorted.length * 0.1)];
      this.silenceFloorDb = Math.max(p10, CONFIG.silenceFloorCapDb);
    }

    const minBreathDb = this.silenceFloorDb + CONFIG.breathFloorMarginDb;
    const maxBreathDb = this.silenceFloorDb + CONFIG.breathCeilingMarginDb;
    const isBreathy =
      energyDb > minBreathDb &&
      energyDb < maxBreathDb &&
      centroidHz > CONFIG.breathCentroidMinHz &&
      centroidHz < CONFIG.breathCentroidMaxHz;

    // Loudness gate: user voice (close mic) vs. background TV/music.
    const userThresholdDb = this.silenceFloorDb + CONFIG.loudnessMarginDb;
    const now = performance.now();
    if (energyDb > userThresholdDb) {
      this.lastLoudFrameTime = now;
    }
    this.lastEnergyDb = energyDb;

    this.frames.push({
      time: now,
      energyDb,
      centroidHz,
      isBreathy,
    });
    if (this.frames.length > this.maxFrames) this.frames.shift();
  }
  msSinceLoud() {
    return performance.now() - this.lastLoudFrameTime;
  }
  isLoudNow(toleranceMs = 150) {
    return this.msSinceLoud() < toleranceMs;
  }
  userThresholdDb() {
    return this.silenceFloorDb + CONFIG.loudnessMarginDb;
  }
  breathInLast(ms) {
    const cutoff = performance.now() - ms;
    let consecutive = 0, max = 0;
    for (const f of this.frames) {
      if (f.time < cutoff) continue;
      if (f.isBreathy) {
        consecutive++;
        if (consecutive > max) max = consecutive;
      } else {
        consecutive = 0;
      }
    }
    return max >= CONFIG.breathMinFrames;
  }
  latest() {
    return this.frames[this.frames.length - 1];
  }
}

const pauseProfile = new PauseProfile();
let breathDetector;

function initRingBuffer(sampleRate) {
  ringBuffer = new Float32Array(sampleRate * CONFIG.bufferSeconds);
  ringWriteIdx = 0;
}

function writeRing(samples) {
  for (let i = 0; i < samples.length; i++) {
    ringBuffer[ringWriteIdx] = samples[i];
    ringWriteIdx = (ringWriteIdx + 1) % ringBuffer.length;
  }
}

function sliceRing(startIdx, endIdx) {
  const len = endIdx >= startIdx
    ? endIdx - startIdx
    : ringBuffer.length - startIdx + endIdx;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = ringBuffer[(startIdx + i) % ringBuffer.length];
  }
  return out;
}

function setOrb(s) {
  orb.className = 'orb ' + s;
}

function refreshUI() {
  const t = pauseProfile.thresholdMs();
  $('thresholdValue').textContent = pauseProfile.isCalibrated()
    ? `${t} ms (personalized, n=${pauseProfile.midPauses.length})`
    : `${t} ms (default — calibrating)`;
  const p = pauseProfile.progress();
  $('calBar').style.width = `${p * 100}%`;
  $('calText').textContent = `${Math.round(p * 100)}%`;
}

function updateLive() {
  const f = breathDetector && breathDetector.latest();
  if (f) {
    const thr = breathDetector.userThresholdDb();
    const loud = breathDetector.isLoudNow(120) ? 'LOUD' : 'quiet';
    $('liveValue').textContent =
      `${f.energyDb.toFixed(1)} dB / ${f.centroidHz.toFixed(0)} Hz` +
      ` (floor ${breathDetector.silenceFloorDb.toFixed(1)}, ` +
      `user≥${thr.toFixed(1)}, ${loud})`;
  }
}

async function start() {
  statusEl.textContent = 'Requesting mic access…';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    statusEl.textContent =
      'Mic API unavailable. This page must be loaded over HTTPS or via ' +
      'localhost (current origin: ' + location.origin + ').';
    return;
  }
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: false, // keep breath audible
        autoGainControl: false,
      },
    });
  } catch (err) {
    statusEl.textContent = 'Mic permission denied: ' + err.message;
    return;
  }

  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  const source = audioCtx.createMediaStreamSource(micStream);

  analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.2;
  source.connect(analyser);

  breathDetector = new BreathDetector(audioCtx.sampleRate, analyser.fftSize);

  initRingBuffer(audioCtx.sampleRate);

  // ScriptProcessor is deprecated but works file-server-free and is enough
  // for a one-channel passthrough capture. We mute its output via a 0-gain.
  captureProcessor = audioCtx.createScriptProcessor(2048, 1, 1);
  captureProcessor.onaudioprocess = (e) => {
    writeRing(e.inputBuffer.getChannelData(0));
  };
  captureMute = audioCtx.createGain();
  captureMute.gain.value = 0;
  source.connect(captureProcessor);
  captureProcessor.connect(captureMute);
  captureMute.connect(audioCtx.destination);

  // VAD
  if (!window.vad) {
    statusEl.textContent =
      'VAD library failed to load. Are you serving over http(s)?';
    return;
  }
  try {
    micVad = await window.vad.MicVAD.new({
      stream: micStream,
      workletURL:
        'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.17/dist/vad.worklet.bundle.min.js',
      modelURL:
        'https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.17/dist/silero_vad.onnx',
      onnxWASMBasePath:
        'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.14.0/dist/',
      positiveSpeechThreshold: 0.6,
      negativeSpeechThreshold: 0.45,
      redemptionFrames: 4,   // ~128 ms — short, our own logic adds the rest
      preSpeechPadFrames: 6, // ~192 ms pre-roll
      minSpeechFrames: 3,
      onSpeechStart: handleSpeechStart,
      onSpeechEnd: handleSpeechEnd,
    });
  } catch (err) {
    statusEl.textContent = 'VAD init failed: ' + err.message;
    console.error(err);
    return;
  }

  // Breath detector polling
  const td = new Float32Array(analyser.fftSize);
  const fd = new Float32Array(analyser.frequencyBinCount);
  breathTimer = setInterval(() => {
    analyser.getFloatTimeDomainData(td);
    analyser.getFloatFrequencyData(fd);
    breathDetector.push(td, fd);
  }, CONFIG.breathFrameMs);

  liveTimer = setInterval(updateLive, 150);
  loudnessTimer = setInterval(checkLoudness, CONFIG.loudnessPollMs);
  setInterval(refreshUI, 400);

  micVad.start();
  state = 'IDLE';
  setOrb('idle');
  statusEl.textContent = 'Listening — speak whenever you want.';
  refreshUI();
}

function handleSpeechStart() {
  if (state === 'REPLAYING') return;
  // Loudness gate — VAD also fires on TV/music speech, but those frames
  // won't be near the loudness floor, so we ignore them.
  if (!breathDetector.isLoudNow(CONFIG.loudnessGateLookbackMs)) return;

  if (state === 'PENDING') {
    // Continuation: pause was a mid-sentence pause, not a true end.
    const pauseMs = breathDetector.msSinceLoud();
    pauseProfile.observe(pauseMs);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      pendingTimer = null;
    }
    state = 'SPEAKING';
    setOrb('speaking');
    statusEl.textContent = `… still going (continued after ${Math.round(pauseMs)} ms)`;
    return;
  }

  // New utterance — rewind by pre-roll so the first phoneme isn't clipped.
  const preRollSamples = Math.floor(
    (audioCtx.sampleRate * CONFIG.preRollMs) / 1000
  );
  speechStartIdx =
    (ringWriteIdx - preRollSamples + ringBuffer.length) % ringBuffer.length;
  state = 'SPEAKING';
  setOrb('speaking');
  statusEl.textContent = 'Recording…';
}

function handleSpeechEnd() {
  if (state !== 'SPEAKING') return;
  // Treated as a hint — the loudness-driven detector is the primary trigger.
  // We only act on this VAD signal if the loudness detector hasn't already
  // moved us into PENDING.
  enterPending('vad-end');
}

function enterPending(reason) {
  if (state !== 'SPEAKING') return;
  state = 'PENDING';
  setOrb('pending');
  statusEl.textContent = `Are you done? (${reason}, listening for breath…)`;
  scheduleEndCheck();
}

function checkLoudness() {
  if (!breathDetector) return;
  // Force PENDING when the user's voice has dropped below the loudness
  // gate for a sustained window — even if VAD is still flagging speech
  // (e.g., the TV is on).
  if (
    state === 'SPEAKING' &&
    breathDetector.msSinceLoud() > CONFIG.loudnessForcePendingMs
  ) {
    enterPending('quiet');
  }
}

function scheduleEndCheck() {
  if (pendingTimer) clearTimeout(pendingTimer);
  pendingTimer = setTimeout(checkEnd, CONFIG.pendingPollMs);
}

function checkEnd() {
  if (state !== 'PENDING') return;

  // "Elapsed silence" is time since the user's voice last cleared the
  // loudness gate — this is robust to background TV/music that would
  // otherwise keep VAD elevated.
  const elapsed = breathDetector.msSinceLoud();
  const threshold = pauseProfile.thresholdMs();
  const breathDetected = breathDetector.breathInLast(elapsed);
  $('breathValue').textContent = breathDetected
    ? `inhale detected in last ${Math.round(elapsed)} ms — extending`
    : `none in last ${Math.round(elapsed)} ms`;

  // Hard cap wins regardless.
  if (elapsed >= CONFIG.hardCapMs) {
    commitEnd(elapsed, true, 'hard cap');
    return;
  }
  // Need at least the personal threshold.
  if (elapsed < threshold) {
    scheduleEndCheck();
    return;
  }
  // Threshold reached — but defer if a breath suggests continuation.
  if (breathDetected) {
    scheduleEndCheck();
    return;
  }
  commitEnd(elapsed, false, 'silence + no breath');
}

function commitEnd(elapsedMs, hardCap, reason) {
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }
  $('lastDecision').textContent =
    `${Math.round(elapsedMs)} ms silence — ${reason}`;

  // Trim the trailing silence we waited through. End the slice
  // (msSinceLoud − trailingPadMs) ago, never further forward than now.
  const trailPadSamples = Math.floor(
    (audioCtx.sampleRate * CONFIG.trailingPadMs) / 1000
  );
  const sinceLoudSamples = Math.floor(
    (audioCtx.sampleRate * breathDetector.msSinceLoud()) / 1000
  );
  const trimSamples = Math.max(0, sinceLoudSamples - trailPadSamples);
  const endIdx =
    (ringWriteIdx - trimSamples + ringBuffer.length) % ringBuffer.length;

  const samples = sliceRing(speechStartIdx, endIdx);
  speechStartIdx = null;
  replay(samples);
}

function replay(samples) {
  lastSamples = samples;
  const replayBtn = $('replayLast');
  if (replayBtn) {
    replayBtn.hidden = false;
    replayBtn.disabled = true;
  }
  state = 'REPLAYING';
  setOrb('replaying');
  statusEl.textContent = `Replaying ${(samples.length / audioCtx.sampleRate).toFixed(1)} s…`;
  // Pause VAD so playback through speakers doesn't re-trigger us.
  micVad.pause();
  playSamples(samples).then(() => {
    micVad.start();
    state = 'IDLE';
    setOrb('idle');
    statusEl.textContent = 'Listening — speak whenever you want.';
    if (replayBtn) replayBtn.disabled = false;
  });
}

function playSamples(samples) {
  return new Promise((resolve) => {
    const ab = audioCtx.createBuffer(1, samples.length, audioCtx.sampleRate);
    ab.copyToChannel(samples, 0);
    const src = audioCtx.createBufferSource();
    src.buffer = ab;
    src.connect(audioCtx.destination);
    src.onended = resolve;
    src.start();
  });
}

document.body.addEventListener(
  'click',
  () => {
    if (state === 'INIT') {
      start().catch((err) => {
        statusEl.textContent = 'Error: ' + err.message;
        console.error(err);
      });
    }
  },
  { once: true }
);

$('replayLast').addEventListener('click', (e) => {
  e.stopPropagation();
  if (state !== 'IDLE' || !lastSamples) return;
  replay(lastSamples);
});

$('speakPrompt').addEventListener('click', async (e) => {
  e.stopPropagation();
  if (state === 'SPEAKING' || state === 'PENDING' || state === 'REPLAYING') return;
  if (!window.SpeechLoopPrompt) return;

  const vadWasRunning = state === 'IDLE' && micVad;
  if (vadWasRunning) micVad.pause();
  const btn = $('speakPrompt');
  btn.disabled = true;
  try {
    await window.SpeechLoopPrompt.speak();
  } finally {
    if (vadWasRunning) micVad.start();
    btn.disabled = false;
  }
});
