// Ember Coast — Beacon Run: entry point.
//
// Owns the canvas, the keyboard/mouse input, the frame loop and the
// wiring between the flight model, the renderer and the sound synth.
// A ?shot=1|2|3 query parameter poses the game for screenshots:
// 1 = title, 2 = mid-course banking toward a beacon, 3 = final
// approach with every beacon lit. Posed frames hold still.

import { VIEW, MISSION } from './config.js';
import { buildCourse } from './world.js';
import { newFlight, stepFlight, ringCheck } from './flight.js';
import { drawScene } from './render.js';
import { startAudio, engineSound, ringChime, missBuzz, thud, fanfare } from './audio.js';

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');

let course = buildCourse();
let flight = newFlight();
let viewW = VIEW.width;
let viewH = VIEW.height;

// --- canvas sizing, crisp on retina displays ------------------------------
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  viewW = window.innerWidth;
  viewH = window.innerHeight;
  canvas.width = Math.round(viewW * dpr);
  canvas.height = Math.round(viewH * dpr);
  canvas.style.width = `${viewW}px`;
  canvas.style.height = `${viewH}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

// --- input ------------------------------------------------------------------
const keys = new Set();
const mouse = { active: false, x: 0, y: 0 }; // normalised -1..1 from centre

const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight',
]);

window.addEventListener('keydown', (event) => {
  if (GAME_KEYS.has(event.code)) event.preventDefault();
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'Enter' && flight.state !== 'flying') takeOff();
  if (event.code === 'KeyR') takeOff();
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('pointermove', (event) => {
  mouse.active = true;
  mouse.x = (event.clientX / viewW) * 2 - 1;
  mouse.y = (event.clientY / viewH) * 2 - 1;
});
canvas.addEventListener('pointerdown', () => {
  if (flight.state !== 'flying') takeOff();
});

/**
 * Translate held keys (or the mouse, when no steering key is down)
 * into the flight model's input shape.
 */
function readInput() {
  let pitchInput = 0;
  let bankInput = 0;
  if (keys.has('ArrowUp') || keys.has('KeyW')) pitchInput += 1;
  if (keys.has('ArrowDown') || keys.has('KeyS')) pitchInput -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) bankInput += 1;
  if (keys.has('ArrowLeft') || keys.has('KeyA')) bankInput -= 1;

  if (pitchInput === 0 && bankInput === 0 && mouse.active) {
    // Mouse above centre climbs, below centre descends; a small dead
    // zone around the middle keeps the plane settled hands-off.
    const dead = (v) => (Math.abs(v) < 0.07 ? 0 : v);
    bankInput = dead(mouse.x) * 1.15;
    pitchInput = dead(-mouse.y) * 1.15;
  }

  let throttleInput = 0;
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleInput += 1;
  if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleInput -= 1;

  return {
    pitchInput: Math.max(-1, Math.min(1, pitchInput)),
    bankInput: Math.max(-1, Math.min(1, bankInput)),
    throttleInput,
    boost: keys.has('Space'),
  };
}

// --- game flow ----------------------------------------------------------------
function setStatus(text) {
  if (statusEl && statusEl.textContent !== text) statusEl.textContent = text;
}

function takeOff() {
  course = buildCourse();
  flight = newFlight();
  flight.state = 'flying';
  flight.message = 'Thread the golden beacons';
  flight.messageUntil = 3.2;
  startAudio();
  setStatus('Airborne. Thread all 10 beacons against the sea gusts, then land on the runway.');
}

function updateOnRunway() {
  flight.onRunway =
    flight.dist >= course.runwayDist &&
    flight.dist <= course.runwayDist + MISSION.runwayLength &&
    Math.abs(flight.x) <= 70;
}

function announceState() {
  if (flight.state === 'landed') {
    setStatus(`Landed. Score ${flight.score}, ${flight.ringsTaken} of ${MISSION.rings} beacons lit. Press R to fly again.`);
  } else if (flight.state === 'ditched') {
    setStatus(`Ditched. Score ${flight.score}, ${flight.ringsTaken} of ${MISSION.rings} beacons lit. Press R to fly again.`);
  } else if (flight.state === 'crashed') {
    setStatus(`Crashed. Score ${flight.score}, ${flight.ringsTaken} of ${MISSION.rings} beacons lit. Press R to fly again.`);
  }
}

// --- screenshot poses -----------------------------------------------------------
const shot = new URLSearchParams(window.location.search).get('shot');
const posed = shot === '1' || shot === '2' || shot === '3';

if (shot === '1') {
  // Title screen over the dusk coast, plane already in frame.
  flight.state = 'title';
  flight.time = 6;
  flight.bank = 0.08;
  flight.pitch = 0.04;
} else if (shot === '2') {
  Object.assign(flight, {
    state: 'flying',
    dist: 2350,
    x: 90,
    alt: 560,
    speed: 156,
    throttle: 0.72,
    bank: 0.34,
    pitch: 0.12,
    heading: 96,
    fuel: 118,
    score: 320,
    ringsTaken: 2,
    time: 24,
    gust: 14,
  });
  course.rings[0].taken = true;
  course.rings[1].taken = true;
} else if (shot === '3') {
  Object.assign(flight, {
    state: 'flying',
    dist: course.runwayDist - 1750,
    x: -30,
    alt: 300,
    speed: 104,
    throttle: 0.38,
    bank: -0.1,
    pitch: -0.14,
    heading: 89,
    fuel: 41,
    score: 1640,
    ringsTaken: 10,
    time: 96,
    gust: -6,
  });
  course.rings.forEach((ring) => { ring.taken = true; });
}

// --- frame loop -------------------------------------------------------------------
let lastTimestamp = null;
let statusTimer = 0;

function frame(timestamp) {
  requestAnimationFrame(frame);
  if (lastTimestamp === null) lastTimestamp = timestamp;
  const dt = Math.min((timestamp - lastTimestamp) / 1000, 1 / 30);
  lastTimestamp = timestamp;

  if (flight.state === 'title' && !posed) {
    // Idle drift behind the title so the coast feels alive.
    flight.time += dt;
    flight.bank = Math.sin(flight.time * 0.4) * 0.07;
    flight.pitch = Math.sin(flight.time * 0.55) * 0.03;
    flight.gust = Math.sin(flight.time * 0.45) * 8;
  } else if (flight.state === 'flying' && !posed) {
    const wasFlying = flight.state === 'flying';
    updateOnRunway();
    stepFlight(flight, readInput(), dt);
    updateOnRunway();

    const ringResult = ringCheck(flight, course);
    if (ringResult === true) {
      ringChime(flight.message.includes('DEAD CENTRE'));
      setStatus(`${flight.message}. ${flight.ringsTaken} of ${MISSION.rings} beacons lit.`);
    } else if (ringResult === false) {
      missBuzz();
      setStatus('Beacon missed. The light stays dark.');
    }

    if (wasFlying && flight.state !== 'flying') {
      thud();
      if (flight.state === 'landed') fanfare();
      announceState();
    }

    statusTimer -= dt;
    if (statusTimer <= 0 && flight.state === 'flying') {
      statusTimer = 4;
      const next = course.rings.find((r) => !r.taken && !r.missed);
      setStatus(
        next
          ? `Altitude ${Math.round(flight.alt)} metres, speed ${Math.round(flight.speed)}. Next beacon ${Math.max(0, Math.round(next.dist - flight.dist))} metres ahead.`
          : `Altitude ${Math.round(flight.alt)} metres, speed ${Math.round(flight.speed)}. Runway ${Math.max(0, Math.round(course.runwayDist - flight.dist))} metres ahead.`,
      );
    }
  }

  engineSound(flight.throttle, flight.speed, flight.state === 'flying');
  drawScene(ctx, flight, course, viewW, viewH);
}

requestAnimationFrame(frame);
