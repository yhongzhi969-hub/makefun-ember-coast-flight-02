// Ember Coast — Beacon Run: arcade flight model and beacon scoring.
//
// This is deliberately a forgiving arcade model, not a simulator: the
// wings ease toward the pilot's input, the engine pulls the speed toward
// a throttle-determined target, climbing bleeds speed and diving buys it
// back, and below stall speed the lift fades and the nose-heavy plane
// sinks. The one real adversary is the sea gust, a slow sine crosswind
// that shoves the plane sideways hardest down low.

import { PLANE, MISSION } from './config.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const approach = (v, target, rate, dt) => v + (target - v) * Math.min(1, rate * dt);

/** A fresh flight, parked on the title screen until take-off. */
export function newFlight() {
  return {
    dist: 0,
    x: 0,
    alt: 460,
    speed: 138,
    throttle: 0.62,
    pitch: 0,
    bank: 0,
    heading: 90, // due east, down the coast
    fuel: MISSION.fuelSeconds,
    damage: 0,
    score: 0,
    ringsTaken: 0,
    time: 0,
    gust: 0,
    state: 'title', // title | flying | landed | ditched | crashed
    message: '',
    messageUntil: 0,
    shake: 0,
    vspeed: 0,
    boosting: false,
    onRunway: false,
  };
}

function setMessage(f, text, seconds = 2.6) {
  f.message = text;
  f.messageUntil = f.time + seconds;
}

/**
 * Advance the flight by dt seconds.
 * input: { pitchInput, bankInput, throttleInput, boost }
 *   pitchInput / bankInput / throttleInput are each in [-1, 1];
 *   positive pitchInput climbs, positive bankInput banks right.
 * The caller sets f.onRunway before stepping so ground contact can
 * tell a runway touchdown from a field landing.
 */
export function stepFlight(f, input, dt) {
  if (f.state !== 'flying' || dt <= 0) return;
  f.time += dt;
  f.shake = Math.max(0, f.shake - dt * 2.4);

  // --- throttle, boost and fuel -------------------------------------------
  f.throttle = clamp(f.throttle + (input.throttleInput || 0) * dt * 0.55, 0, 1);
  f.boosting = Boolean(input.boost) && f.fuel > 0;
  const burn = 0.55 + f.throttle * 0.75 + (f.boosting ? 0.85 : 0);
  f.fuel = Math.max(0, f.fuel - burn * dt);
  const power = f.fuel > 0 ? f.throttle + (f.boosting ? 0.38 : 0) : 0;

  // --- attitude: ease the wings toward what the pilot asked for ----------
  const lift = clamp(f.speed / PLANE.stallSpeed, 0.25, 1); // control authority
  const targetPitch = clamp(input.pitchInput || 0, -1, 1) * 0.46 * lift;
  const targetBank = clamp(input.bankInput || 0, -1, 1) * PLANE.maxBank;
  f.pitch = approach(f.pitch, targetPitch, 3.1, dt);
  f.bank = approach(f.bank, targetBank, PLANE.bankRate * 1.7, dt);
  f.heading = (f.heading + Math.sin(f.bank) * PLANE.turnRate * dt + 360) % 360;

  // --- speed: engine pulls toward a target, gravity helps or hinders -----
  const targetSpeed = 46 + power * 168; // 0.62 throttle ≈ cruise
  f.speed += (targetSpeed - f.speed) * Math.min(1, 0.42 * dt);
  f.speed -= Math.sin(f.pitch) * 46 * dt; // climbing bleeds, diving gains
  f.speed = clamp(f.speed, 28, PLANE.maxSpeed + 14);

  // --- the sea gust: a slow crosswind, strongest near the ground ---------
  f.gust =
    Math.sin(f.time * 0.45 + f.dist * 0.0006) *
    MISSION.gustStrength *
    Math.max(0.25, 1 - f.alt / 900);

  // --- position -------------------------------------------------------------
  f.dist += f.speed * dt * (1 - Math.abs(f.pitch) * 0.16);
  f.x += (Math.sin(f.bank) * f.speed * 0.78 + f.gust) * dt;
  f.x = clamp(f.x, -1150, 1150);

  const liftFade = clamp(f.speed / PLANE.stallSpeed, 0, 1);
  const sink = (1 - liftFade) * 58; // stalled wings let the plane drop
  f.vspeed = Math.sin(f.pitch) * (PLANE.climbRate + f.speed * 0.34) * liftFade - sink;
  f.alt += f.vspeed * dt;
  if (f.alt > 1500) {
    f.alt = 1500;
    f.vspeed = Math.min(f.vspeed, 0);
  }

  // --- ground contact --------------------------------------------------------
  if (f.alt <= 4) {
    f.alt = 4;
    touchDown(f);
  }
}

/** Decide what a ground arrival means: landing, ditching, or worse. */
function touchDown(f) {
  const impact = Math.max(0, -f.vspeed);
  const wingsLevel = Math.abs(f.bank) < 0.42;
  f.shake = clamp(impact / 26, 0.25, 1);

  if (f.onRunway && impact < 23 && f.speed < 188 && wingsLevel) {
    f.state = 'landed';
    if (impact > 15) f.damage = clamp(f.damage + 14, 0, 100);
    const bonus = 500 + Math.round(f.fuel) * 2 + f.ringsTaken * 25;
    f.score += bonus;
    setMessage(f, 'TOUCHDOWN — the coast is lit', 5);
  } else if (impact < 16 && f.speed < 142 && wingsLevel) {
    f.state = 'ditched';
    f.damage = clamp(f.damage + 32, 0, 100);
    setMessage(f, 'DITCHED — down in one piece, mostly', 5);
  } else {
    f.damage = clamp(f.damage + 46 + impact * 1.6, 0, 100);
    f.state = f.damage >= 100 || impact > 34 ? 'crashed' : 'ditched';
    setMessage(
      f,
      f.state === 'crashed' ? 'CRASHED — the beacons go dark' : 'HARD ARRIVAL — bent but breathing',
      5,
    );
  }
  f.speed = 0;
  f.vspeed = 0;
  f.boosting = false;
}

/**
 * Check the next beacon as the plane crosses its plane.
 * Returns true if threaded, false if missed, null if not reached yet
 * (or no beacons remain). A dead-centre pass pays more than a scrape
 * through the edge of the gate; either way the beacon tops up the tank.
 */
export function ringCheck(f, course) {
  const ring = course.rings.find((r) => !r.taken && !r.missed);
  if (!ring || f.dist < ring.dist) return null;

  const offset = Math.hypot(f.x - ring.x, f.alt - ring.alt);
  if (offset < MISSION.ringRadius) {
    ring.taken = true;
    f.ringsTaken += 1;
    f.score += 200;
    f.fuel = Math.min(MISSION.fuelSeconds + 12, f.fuel + 4);
    setMessage(f, 'BEACON LIT — DEAD CENTRE  +200');
    return true;
  }
  if (offset < MISSION.ringRadius * 2.1) {
    ring.taken = true;
    f.ringsTaken += 1;
    f.score += 120;
    f.fuel = Math.min(MISSION.fuelSeconds + 12, f.fuel + 4);
    setMessage(f, 'BEACON LIT  +120');
    return true;
  }
  ring.missed = true;
  f.shake = Math.max(f.shake, 0.35);
  setMessage(f, 'BEACON MISSED — the light stays dark');
  return false;
}
