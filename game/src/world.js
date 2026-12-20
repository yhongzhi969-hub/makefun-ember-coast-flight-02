// Ember Coast — Beacon Run: the course and the scenery generator.
//
// Everything here is deterministic: the same seed always grows the same
// patchwork fields, cottages and clouds, so the coast looks identical on
// every run and no assets need to be loaded. The hash is the classic
// fract(sin(dot) * big) trick — cheap, stable, and good enough for fields.

import { MISSION } from './config.js';

const FIELD_COLOURS = ['#1f6f6b', '#2b8a7a', '#d9b36c', '#175e63', '#8a5a44'];
const FEATURE_KINDS = ['trees', 'barn', 'windmill'];

/** Deterministic pseudo-random number in [0, 1) from two integer seeds. */
function hash01(a, b) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return v - Math.floor(v);
}

/**
 * Lay out the ten beacon rings down the coast and the runway beyond them.
 * Rings swing left and right of the centreline and rise and fall, so the
 * pilot is always correcting against the gusts; the last ring sits lower
 * to set up the descent onto final approach.
 */
export function buildCourse() {
  const rings = [];
  for (let i = 0; i < MISSION.rings; i++) {
    const last = i === MISSION.rings - 1;
    rings.push({
      dist: 850 + i * 1020,
      x: Math.sin(i * 1.7) * 330,
      alt: 330 + Math.sin(i * 1.1) * 170 - (last ? 120 : 0),
      taken: false,
      missed: false,
    });
  }
  return {
    rings,
    runwayDist: 850 + MISSION.rings * 1020 + 1400,
  };
}

/** Colour of one patchwork field cell, from its grid coordinates. */
export function fieldColor(row, col) {
  const pick = Math.floor(hash01(row, col) * FIELD_COLOURS.length);
  return FIELD_COLOURS[Math.min(pick, FIELD_COLOURS.length - 1)];
}

/**
 * Height of a mountain ridge at a given offset along it. Layered sines
 * give a silhouette with broad shoulders and smaller crags; the seed
 * shifts the phase so the far and near ridges never match.
 */
export function ridgeHeight(offset, seed) {
  const a = Math.sin(offset * 0.011 + seed * 17.3);
  const b = Math.sin(offset * 0.027 + seed * 41.7);
  const c = Math.sin(offset * 0.061 + seed * 9.1);
  return 78 + a * 46 + b * 26 + c * 11;
}

/**
 * Ground dressing ahead of the plane: tree clumps, barns and windmills
 * scattered either side of the flight line. Features are anchored to
 * fixed distance slots, so they stay put as the plane flies past instead
 * of swimming around. `count` slots are returned starting near `dist`.
 */
export function groundFeatures(dist, count) {
  const slotSize = 260;
  const firstSlot = Math.floor(dist / slotSize);
  const features = [];
  for (let i = 0; i < count; i++) {
    const slot = firstSlot + i;
    const spread = hash01(slot, 7);
    const side = hash01(slot, 13) < 0.5 ? -1 : 1;
    // Keep the centreline clear so nothing sits on the runway strip.
    const x = side * (150 + spread * 1150);
    features.push({
      dist: slot * slotSize + hash01(slot, 3) * 170,
      x,
      kind: FEATURE_KINDS[Math.floor(hash01(slot, 29) * FEATURE_KINDS.length) % FEATURE_KINDS.length],
      size: 20 + hash01(slot, 43) * 26,
    });
  }
  return features;
}

/**
 * A handful of dusk clouds drifting over the course ahead of `dist`.
 * Each carries a puff radius so the renderer can draw it as a cluster
 * of soft ellipses rather than one flat blob.
 */
export function clouds(dist) {
  const slotSize = 780;
  const firstSlot = Math.floor(dist / slotSize);
  const list = [];
  for (let i = 0; i < 9; i++) {
    const slot = firstSlot + i;
    list.push({
      dist: slot * slotSize + hash01(slot, 53) * 520,
      x: (hash01(slot, 59) - 0.5) * 2800,
      alt: 640 + hash01(slot, 61) * 430,
      puff: 46 + hash01(slot, 67) * 72,
    });
  }
  return list;
}
