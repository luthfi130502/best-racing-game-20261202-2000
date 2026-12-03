// Sound, synthesised live with WebAudio — no audio files, no network.
// An engine hum whose pitch follows speed, a skid hiss, and a little
// three-note fanfare at the finish. Everything starts on the first user
// gesture (browsers block audio before that).

let ac = null;
let engineOsc = null;
let engineGain = null;
let skidSrc = null;
let skidGain = null;
let started = false;

function ensure() {
  if (ac) return ac;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  ac = new Ctx();
  engineOsc = ac.createOscillator();
  engineOsc.type = 'sawtooth';
  engineOsc.frequency.value = 60;
  const engineFilter = ac.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 700;
  engineGain = ac.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(ac.destination);
  engineOsc.start();

  // Skid: looped filtered noise.
  const len = ac.sampleRate * 0.5;
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  skidSrc = ac.createBufferSource();
  skidSrc.buffer = buf;
  skidSrc.loop = true;
  const skidFilter = ac.createBiquadFilter();
  skidFilter.type = 'bandpass';
  skidFilter.frequency.value = 900;
  skidGain = ac.createGain();
  skidGain.gain.value = 0;
  skidSrc.connect(skidFilter).connect(skidGain).connect(ac.destination);
  skidSrc.start();
  return ac;
}

export function unlockAudio() {
  const ctx = ensure();
  if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  started = true;
}

/** Call every frame while racing: speed 0..540, skid 0..1. */
export function updateEngine(speed, skid) {
  if (!started || !ac) return;
  const t = ac.currentTime;
  engineGain.gain.setTargetAtTime(0.028 + Math.min(0.05, Math.abs(speed) / 540 * 0.05), t, 0.08);
  engineOsc.frequency.setTargetAtTime(55 + Math.abs(speed) * 0.42, t, 0.06);
  skidGain.gain.setTargetAtTime(skid > 0.3 ? 0.05 : 0, t, 0.05);
}

export function beep(freq, when, dur = 0.16) {
  const ctx = ensure();
  if (!ctx) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.09, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function countdownBeeps(step) {
  if (step <= 3) beep(440, 0, 0.14);
  else beep(880, 0, 0.5);
}

export function fanfare() {
  beep(523, 0, 0.22);
  beep(659, 0.22, 0.22);
  beep(784, 0.44, 0.5);
}
