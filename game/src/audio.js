// Engine and event sounds, synthesized — no audio files to load.
// A low sawtooth growl tracks throttle; a bell marks each beacon lit,
// a buzz a missed gate, a thud hard contact, a fanfare the landing.
let ctx = null, engine = null, engineGain = null;

export function startAudio() {
  if (ctx) { ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0.0;
    engine.connect(filter); filter.connect(engineGain);
    engineGain.connect(ctx.destination);
    engine.start();
  } catch { ctx = null; }
}

export function engineSound(throttle, speed, flying) {
  if (!ctx || !engine) return;
  engine.frequency.value = 52 + throttle * 74 + speed * 0.08;
  engineGain.gain.value = flying ? 0.028 + throttle * 0.05 : 0.0;
}

function blip(freq, dur, type, gain) {
  if (!ctx) return;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = type; osc.frequency.value = freq;
  g.gain.setValueAtTime(gain, ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
  osc.connect(g); g.connect(ctx.destination);
  osc.start(); osc.stop(ctx.currentTime + dur);
}

// Beacon bell: brighter and higher when flown dead centre.
export const ringChime = (centred) => {
  blip(centred ? 1320 : 990, 0.35, 'sine', 0.16);
  blip(centred ? 1980 : 1480, 0.3, 'sine', 0.1);
};
export const missBuzz = () => blip(196, 0.4, 'square', 0.07);
export const thud = () => blip(64, 0.5, 'sine', 0.3);
export const fanfare = () =>
  [523, 659, 784, 1047].forEach((n, i) =>
    setTimeout(() => blip(n, 0.5, 'triangle', 0.16), i * 150));
