// Ember Coast — Beacon Run: fully synthesized WebAudio sound.
//
// No audio files: the engine is a sawtooth through a lowpass filter
// whose pitch follows the throttle, and every jingle is a few scheduled
// oscillator notes. The context is created lazily on the first user
// gesture (take-off) to satisfy browser autoplay rules, and every
// entry point is a safe no-op until then.

let ctx = null;
let master = null;
let engineOsc = null;
let engineSub = null;
let engineFilter = null;
let engineGain = null;

/** Create (or resume) the audio graph. Call from a user gesture. */
export function startAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    master.connect(ctx.destination);

    // The engine: a buzzy sawtooth plus a sine an octave below for body,
    // both squeezed through a lowpass so it growls instead of screeching.
    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineFilter.Q.value = 2.2;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 72;
    engineOsc.connect(engineFilter);
    engineOsc.start();

    engineSub = ctx.createOscillator();
    engineSub.type = 'sine';
    engineSub.frequency.value = 36;
    engineSub.connect(engineFilter);
    engineSub.start();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

/**
 * Per-frame engine note. Pitch tracks throttle and airspeed; the gain
 * fades out when not flying so the title and end screens stay quiet.
 */
export function engineSound(throttle, speed, flying) {
  if (!ctx || !engineOsc) return;
  const t = ctx.currentTime;
  const rpm = 58 + throttle * 118 + speed * 0.16;
  engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
  engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
  engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
  engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
}

/** One scheduled note with a soft attack and a natural decay. */
function note(freq, startAt, duration, type = 'sine', volume = 0.22) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  osc.connect(gain);
  gain.connect(master);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.05);
}

/** Bright two-note chime for a lit beacon; a third sparkle if centred. */
export function ringChime(centred) {
  if (!ctx) return;
  const t = ctx.currentTime;
  note(880, t, 0.34, 'sine', 0.24);
  note(1318.5, t + 0.09, 0.42, 'sine', 0.22);
  if (centred) {
    note(1760, t + 0.18, 0.55, 'triangle', 0.2);
    note(2637, t + 0.26, 0.5, 'sine', 0.1);
  }
}

/** Low, flat buzz for a missed beacon. */
export function missBuzz() {
  if (!ctx) return;
  const t = ctx.currentTime;
  note(138, t, 0.32, 'square', 0.07);
  note(116.5, t + 0.05, 0.36, 'square', 0.06);
}

/** A soft thump for touchdown, ditching, or worse. */
export function thud() {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(96, t);
  osc.frequency.exponentialRampToValueAtTime(38, t + 0.28);
  gain.gain.setValueAtTime(0.5, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
  osc.connect(gain);
  gain.connect(master);
  osc.start(t);
  osc.stop(t + 0.4);
}

/** Little major-key fanfare for a successful landing. */
export function fanfare() {
  if (!ctx) return;
  const t = ctx.currentTime + 0.05;
  const line = [523.25, 659.25, 783.99, 1046.5];
  line.forEach((freq, i) => {
    note(freq, t + i * 0.14, 0.5, 'triangle', 0.24);
    note(freq / 2, t + i * 0.14, 0.5, 'sine', 0.1);
  });
  note(1318.5, t + line.length * 0.14, 0.9, 'triangle', 0.22);
}
