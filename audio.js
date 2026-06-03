'use strict';

// ── Web Audio + Web Speech radio system ──────────────────────────────────────
let _audioCtx = null;
let _audioEnabled = false;
let _voicesLoaded = false;

function getAudioCtx() {
  if (!_audioCtx) _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return _audioCtx;
}

function initAudio() {
  try {
    getAudioCtx();
    _audioEnabled = true;
    // Pre-load voices
    if (window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => { _voicesLoaded = true; };
    }
  } catch(e) { _audioEnabled = false; }
}

// ── Distortion curve for radio crackle ───────────────────────────────────────
function makeDistortionCurve(amount = 80) {
  const n = 512, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((Math.PI + amount) * x) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

// ── Play a short beep (sector reveal, DRS, pit) ───────────────────────────────
function playBeep(freq = 880, duration = 0.12, volume = 0.25) {
  if (!_audioEnabled) return;
  try {
    const ctx = getAudioCtx();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch(e) {}
}

function playDRSBeep()    { playBeep(1200, 0.08, 0.2); setTimeout(() => playBeep(1400, 0.08, 0.2), 100); }
function playSectorBeep() { playBeep(660, 0.15, 0.3); }
function playPitBeep()    { playBeep(440, 0.2, 0.3); setTimeout(() => playBeep(440, 0.2, 0.3), 250); setTimeout(() => playBeep(440, 0.2, 0.3), 500); }
function playPurpleBeep() {
  [0, 80, 160, 240].forEach((delay, i) =>
    setTimeout(() => playBeep(660 + i*110, 0.18, 0.35), delay));
}

// ── F1 Engine Sound — multi-layer synthesis ──────────────────────��────────────
// Layers:
//   osc1  sawtooth  fundamental (the main growl/roar)
//   osc2  sawtooth  fundamental + tiny detune  (thickness / chorus effect)
//   osc3  triangle  2nd harmonic               (mid-range punch)
//   osc4  sine      ~5× harmonic               (high-RPM scream)
//   osc5  sine      turbo/MGU-K electric whine (modern F1 hybrid whistle)
// Signal chain:
//   osc1+2 → light distortion (amount=14) → body lowpass → master → output
//   osc3   → body lowpass → master
//   osc4+5 → master (bypass filter — they're already clean sines)

let _engineNodes = null;

function startEngineSound() {
  if (!_audioEnabled) return;
  try {
    const ctx = getAudioCtx();

    // Master gain (overall volume)
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Body filter — lowpass to round off harshness
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.value = 3200;
    bodyFilter.Q.value = 0.9;
    bodyFilter.connect(master);

    // Light grit only (was 200 — that caused the cricket sound)
    const dist = ctx.createWaveShaper();
    dist.curve = makeDistortionCurve(14);
    dist.connect(bodyFilter);

    // Layer 1: fundamental roar
    const osc1 = ctx.createOscillator();
    const g1   = ctx.createGain();
    osc1.type = 'sawtooth'; osc1.frequency.value = 95;
    g1.gain.value = 0.55;
    osc1.connect(g1); g1.connect(dist);

    // Layer 2: detuned copy — adds warmth / stereo thickness
    const osc2 = ctx.createOscillator();
    const g2   = ctx.createGain();
    osc2.type = 'sawtooth'; osc2.frequency.value = 97;   // +2 Hz detune
    g2.gain.value = 0.30;
    osc2.connect(g2); g2.connect(dist);

    // Layer 3: 2nd harmonic triangle — adds punch without harshness
    const osc3 = ctx.createOscillator();
    const g3   = ctx.createGain();
    osc3.type = 'triangle'; osc3.frequency.value = 190;
    g3.gain.value = 0.22;
    osc3.connect(g3); g3.connect(bodyFilter);

    // Layer 4: high-frequency scream (only audible at high RPM)
    const osc4 = ctx.createOscillator();
    const g4   = ctx.createGain();
    osc4.type = 'sine'; osc4.frequency.value = 700;
    g4.gain.value = 0;                  // silent at idle
    osc4.connect(g4); g4.connect(master);

    // Layer 5: turbo / electric MGU-K whine
    const osc5 = ctx.createOscillator();
    const g5   = ctx.createGain();
    osc5.type = 'sine'; osc5.frequency.value = 1800;
    g5.gain.value = 0;
    osc5.connect(g5); g5.connect(master);

    osc1.start(); osc2.start(); osc3.start(); osc4.start(); osc5.start();

    _engineNodes = { ctx, osc1, osc2, osc3, osc4, osc5, g1, g2, g3, g4, g5, master };
  } catch(e) { console.warn('[audio] engine start failed:', e); }
}

function updateEngineSound(throttle, speed, maxSpeed) {
  if (!_engineNodes) return;
  try {
    const { ctx, osc1, osc2, osc3, osc4, osc5, g4, g5, master } = _engineNodes;
    const t = ctx.currentTime;

    const spdPct = Math.max(0, Math.min(1, speed / maxSpeed));
    const thr    = Math.max(0, Math.min(1, throttle));

    // Normalised RPM: 0.15 at idle → 1.0 at full chat
    const rpm = 0.15 + spdPct * 0.72 + thr * 0.13;

    // Fundamental: 90 Hz (idle burble) → 580 Hz (screaming at redline)
    const base = 90 + rpm * 490;

    osc1.frequency.setTargetAtTime(base,         t, 0.04);
    osc2.frequency.setTargetAtTime(base * 1.022, t, 0.04);   // slight chorus detune
    osc3.frequency.setTargetAtTime(base * 2.0,   t, 0.04);
    osc4.frequency.setTargetAtTime(base * 5.2,   t, 0.05);   // upper harmonic scream
    osc5.frequency.setTargetAtTime(1100 + rpm * 3900, t, 0.10); // whine 1100–5000 Hz

    // High-frequency scream only kicks in above ~60% RPM
    const scream = Math.max(0, (rpm - 0.55) * 0.08);
    g4.gain.setTargetAtTime(scream, t, 0.07);

    // Electric whine proportional to speed
    g5.gain.setTargetAtTime(spdPct * 0.016, t, 0.14);

    // Master: quiet burble at idle, rises smoothly under load
    const vol = thr > 0.02
      ? 0.04 + spdPct * 0.06 + thr * 0.04
      : 0.018 + spdPct * 0.022;
    master.gain.setTargetAtTime(vol, t, 0.04);
  } catch(e) {}
}

function stopEngineSound() {
  if (!_engineNodes) return;
  try {
    _engineNodes.master.gain.setTargetAtTime(0, _engineNodes.ctx.currentTime, 0.18);
    setTimeout(() => {
      try { ['osc1','osc2','osc3','osc4','osc5'].forEach(k => _engineNodes[k].stop()); }
      catch(e) {}
      _engineNodes = null;
    }, 450);
  } catch(e) { _engineNodes = null; }
}

// ── Team radio speech ─────────────────────────────────────────────────────────
const _speechQueue = [];
let _isSpeaking = false;

function speakRadio(text, role = 'engineer') {
  if (!window.speechSynthesis) return;
  _speechQueue.push({ text, role });
  if (!_isSpeaking) _processQueue();
}

function _processQueue() {
  if (_speechQueue.length === 0) { _isSpeaking = false; return; }
  _isSpeaking = true;
  const { text, role } = _speechQueue.shift();

  window.speechSynthesis.cancel();
  const utt = new SpeechSynthesisUtterance(text);

  if (role === 'engineer') {
    // High-energy female race engineer voice (think Hannah Schmitz!)
    utt.rate   = 1.28;   // fast, punchy delivery
    utt.pitch  = 1.35;   // clearly female, upbeat
    utt.volume = 0.98;
  } else {
    utt.rate  = 1.10;
    utt.pitch = 1.15;
    utt.volume = 0.95;
  }

  // Pick best voice — engineer prefers female voices, driver falls back
  const voices = window.speechSynthesis.getVoices();
  // Female voices: macOS (Samantha, Ava, Allison, Karen, Moira, Fiona, Nicky),
  //                Chrome (Google UK English Female, Google US English Female),
  //                Windows (Hazel, Zira, Heather, Linda)
  const engPref = [
    'Samantha', 'Ava', 'Allison', 'Nicky',           // macOS US female
    'Google UK English Female',                         // Chrome UK female
    'Google US English Female',                         // Chrome US female
    'Karen', 'Moira', 'Fiona',                         // macOS AU/IE/SC female
    'Hazel', 'Zira', 'Heather', 'Linda',               // Windows female
  ];
  const drvPref = ['Samantha', 'Google US English', 'en-US', 'Karen'];
  const prefs   = role === 'engineer' ? engPref : drvPref;
  for (const p of prefs) {
    const v = voices.find(v => v.name.includes(p));
    if (v) { utt.voice = v; break; }
  }

  utt.onend   = () => setTimeout(_processQueue, 400);
  utt.onerror = () => setTimeout(_processQueue, 400);
  window.speechSynthesis.speak(utt);
}

function stopSpeech() {
  _speechQueue.length = 0;
  _isSpeaking = false;
  if (window.speechSynthesis) window.speechSynthesis.cancel();
}

// ── Radio crackle overlay (visual + audio) ────────────────────────────────────
function playRadioMessage(msg, role = 'engineer', onDone) {
  // Visual crackle indicator
  const indicator = document.getElementById('radioLive');
  if (indicator) {
    indicator.textContent = '● ON AIR';
    indicator.style.color = 'var(--green)';
  }
  if (_audioEnabled) playSectorBeep();
  speakRadio(msg, role);

  // Estimate duration (avg 130 words/min)
  const words = msg.split(' ').length;
  const ms = Math.max(2000, (words / 2.2) * 1000);
  setTimeout(() => {
    if (indicator) { indicator.textContent = ''; }
    if (onDone) onDone();
  }, ms);
}
