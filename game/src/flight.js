// Flight model: throttle, pitch, bank, stall, fuel, damage — and the
// Ember Coast sea gusts: a slow sinusoidal crosswind that strengthens
// near the water, so low beacon runs need constant correction.
// Deliberately forgiving arcade physics with real consequences:
// slow + nose-up stalls, hard ground contact damages, fuel ends it.
import { PLANE, MISSION } from './config.js';

export function newFlight() {
  return {
    dist: 0, x: 0, alt: 460, speed: 138, throttle: 0.62,
    pitch: 0, bank: 0, heading: 90, fuel: MISSION.fuelSeconds,
    damage: 0, score: 0, ringsTaken: 0, time: 0, gust: 0,
    state: 'title', message: '', messageUntil: 0, shake: 0,
  };
}

export function stepFlight(f, input, dt) {
  f.time += dt;

  // Throttle and boost; boost drinks fuel fast.
  if (input.throttleUp) f.throttle = Math.min(1, f.throttle + dt * 0.55);
  if (input.throttleDown) f.throttle = Math.max(0, f.throttle - dt * 0.55);
  const boost = input.boost && f.fuel > 0 ? 34 : 0;
  f.fuel = Math.max(0, f.fuel - dt * (0.55 + f.throttle * 0.75 + (boost ? 1.6 : 0)));

  // Pitch and bank ease toward the pilot's input; mouse adds a pull.
  const pitchTarget = input.pitch + input.mousePitch * 0.7;
  const bankTarget = (input.bank + input.mouseBank * 0.8) * PLANE.maxBank;
  f.pitch += (pitchTarget - f.pitch) * Math.min(1, dt * 3.2);
  f.bank += (bankTarget - f.bank) * Math.min(1, dt * 2.6);
  f.heading = (f.heading + Math.sin(f.bank) * PLANE.turnRate * dt + 360) % 360;

  // Speed: engine pushes toward throttle speed, climbing bleeds it.
  const engineSpeed = 40 + f.throttle * (PLANE.maxSpeed - 40) + boost;
  f.speed += (engineSpeed - f.speed) * dt * 0.35 - f.pitch * dt * 22;
  f.speed = Math.max(28, Math.min(PLANE.maxSpeed + 30, f.speed));

  // Lift: full above stall speed, fading below it — nose drops alone.
  const lift = Math.min(1, Math.max(0, (f.speed - 34) / (PLANE.stallSpeed - 34)));
  const vertical = f.pitch * PLANE.climbRate * lift - (1 - lift) * 30;
  f.alt += vertical * dt * 3.2;

  // Sea gust: crosswind strongest low over the water.
  const gust = Math.sin(f.time * 0.45 + f.dist * 0.0006) * MISSION.gustStrength
             * Math.max(0.25, 1 - f.alt / 900);
  f.gust = gust;
  f.x += (Math.sin(f.bank) * f.speed * 1.15 + gust) * dt;
  f.dist += f.speed * dt * 2.6;

  f.shake = Math.max(0, f.shake - dt * 2.4);
  if (f.speed < PLANE.stallSpeed && f.alt > 40) f.shake = Math.max(f.shake, 0.35);

  // Ground contact: gentle on the strip is a landing, else damage.
  if (f.alt <= 0) {
    f.alt = 0;
    const gentle = vertical > -14 && Math.abs(f.bank) < 0.35;
    if (gentle && f.onRunway) { f.state = 'landed'; }
    else if (gentle && f.speed < 95) { f.state = 'ditched'; }
    else {
      f.damage += 34; f.shake = 1; f.alt = 26; f.speed *= 0.72;
      f.message = 'HARD CONTACT — airframe damaged'; f.messageUntil = f.time + 2.4;
      if (f.damage >= 100) f.state = 'crashed';
    }
  }
  if (f.fuel <= 0 && f.alt <= 2) f.state = f.onRunway ? 'landed' : 'ditched';
  return f;
}

// Passing a beacon gate: lit beacons pay score and a sip of fuel.
export function ringCheck(f, course) {
  const ring = course.rings[f.ringsTaken];
  if (!ring) return null;
  if (f.dist >= ring.dist) {
    const dx = f.x - ring.x, da = f.alt - ring.alt;
    const through = Math.hypot(dx, da) < MISSION.ringRadius * 2.1;
    ring.taken = through;
    f.ringsTaken++;
    if (through) {
      const centred = Math.hypot(dx, da) < MISSION.ringRadius;
      f.score += centred ? 200 : 120;
      f.fuel = Math.min(MISSION.fuelSeconds, f.fuel + 4);
      f.message = centred ? 'BEACON LIT — DEAD CENTRE  +200' : 'BEACON LIT  +120';
    } else {
      f.message = 'BEACON MISSED — the light stays dark';
    }
    f.messageUntil = f.time + 2.2;
    return through;
  }
  return null;
}
