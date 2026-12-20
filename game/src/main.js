// Ember Coast — Beacon Run: game loop, input and mission flow.
// Keyboard and mouse both fly the plane; ?shot=1|2|3 stages the exact
// scenes the screenshots were taken from (title, mid-course, approach).
import { buildCourse } from './world.js';
import { newFlight, stepFlight, ringCheck } from './flight.js';
import { drawScene } from './render.js';
import { startAudio, engineSound, ringChime, missBuzz, thud, fanfare } from './audio.js';
import { MISSION } from './config.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');
let W = 1280, H = 800;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize); resize();

let course = buildCourse();
let flight = newFlight();
const keys = new Set();
const mouse = { x: 0.5, y: 0.5, active: false };

function reset(state) {
  course = buildCourse();
  flight = newFlight();
  flight.state = state;
}

function takeOff() {
  startAudio();
  if (flight.state !== 'flying') reset('flying');
  status.textContent = 'Airborne. Thread the golden beacon gate.';
}

window.addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
    e.preventDefault();
  }
  if (e.code === 'Enter' && flight.state === 'title') takeOff();
  if (e.code === 'KeyR') takeOff();
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointermove', (e) => {
  mouse.x = e.clientX / W; mouse.y = e.clientY / H; mouse.active = true;
});
canvas.addEventListener('pointerdown', () => {
  if (flight.state !== 'flying') takeOff();
});

function readInput() {
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  return {
    pitch: (up ? 0.85 : 0) + (down ? -0.85 : 0),
    bank: (right ? 1 : 0) + (left ? -1 : 0),
    mousePitch: mouse.active ? (0.5 - mouse.y) * 1.1 : 0,
    mouseBank: mouse.active ? (mouse.x - 0.5) * 1.6 : 0,
    throttleUp: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    throttleDown: keys.has('ControlLeft') || keys.has('ControlRight'),
    boost: keys.has('Space'),
  };
}

// Screenshot staging: deterministic scenes, no input needed.
const shot = new URLSearchParams(location.search).get('shot');
if (shot === '1') {
  flight.state = 'title'; flight.time = 0.4;
} else if (shot === '2') {
  reset('flying');
  Object.assign(flight, {
    dist: 2350, x: 90, alt: 560, speed: 156, throttle: 0.72,
    bank: 0.34, pitch: 0.12, heading: 96, fuel: 118,
    score: 320, ringsTaken: 2, time: 24, gust: 14,
  });
  course.rings[0].taken = course.rings[1].taken = true;
} else if (shot === '3') {
  reset('flying');
  Object.assign(flight, {
    dist: course.runwayDist - 1750, x: -30, alt: 300, speed: 104,
    throttle: 0.38, bank: -0.1, pitch: -0.14, heading: 89,
    fuel: 41, score: 1640, ringsTaken: MISSION.rings, time: 96,
  });
  course.rings.forEach((r) => { r.taken = true; });
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (flight.state === 'flying' && !shot) {
    const before = flight.state;
    flight.onRunway = flight.dist > course.runwayDist - 200
      && flight.dist < course.runwayDist + MISSION.runwayLength
      && Math.abs(flight.x) < 110;
    stepFlight(flight, readInput(), dt);
    const ring = ringCheck(flight, course);
    if (ring === true) {
      ringChime(flight.message.includes('CENTRE'));
      status.textContent = flight.message;
    }
    if (ring === false) { missBuzz(); status.textContent = 'Beacon missed.'; }
    if (flight.state !== before) {
      if (flight.state === 'landed') {
        fanfare(); status.textContent = 'Touchdown. Sortie complete.';
      } else thud();
    }
  } else if (!shot) {
    flight.time += dt;
  }
  engineSound(flight.throttle, flight.speed, flight.state === 'flying');
  drawScene(ctx, flight, course, W, H);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
