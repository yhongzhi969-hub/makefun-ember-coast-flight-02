// World model: deterministic coastal terrain, the beacon course and
// the cliff-top strip. Everything is a pure function of distance
// flown, so a sortie replays identically every time.
import { MISSION } from './config.js';

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Ten lighthouse beacons hug the coast, alternating over water and
// cliff, flown low where the gusts bite hardest, then the strip.
export function buildCourse() {
  const rings = [];
  for (let i = 0; i < MISSION.rings; i++) {
    rings.push({
      dist: 850 + i * 1020,
      x: Math.sin(i * 1.7) * 330,
      alt: 330 + Math.sin(i * 1.1) * 170 + (i === MISSION.rings - 1 ? -120 : 0),
      taken: false,
    });
  }
  return { rings, runwayDist: 850 + MISSION.rings * 1020 + 1400 };
}

// Coastal parcels: teal water-meadows, sand spits, dark headlands.
export function fieldColor(row, col) {
  const h = hash(row * 31 + col * 17);
  if (h < 0.34) return '#1f6f6b';
  if (h < 0.58) return '#2b8a7a';
  if (h < 0.78) return '#d9b36c';
  if (h < 0.92) return '#175e63';
  return '#8a5a44';
}

// Mountain silhouette height at a bearing offset, two ridges deep.
export function ridgeHeight(offset, seed) {
  return 60 + 90 * Math.abs(Math.sin(offset * 0.011 + seed))
       + 55 * Math.abs(Math.sin(offset * 0.027 + seed * 2.3))
       + 30 * hash(Math.floor(offset / 90) + seed * 100);
}

// Cottages, windmills and tree stands scattered beside the flight path.
export function groundFeatures(dist, count) {
  const out = [];
  const start = Math.floor(dist / 220);
  for (let i = 0; i < count; i++) {
    const row = start + i;
    const h = hash(row * 7.3);
    if (h < 0.45) continue;
    out.push({
      dist: row * 220 + h * 140,
      x: (hash(row * 3.1) - 0.5) * 1500 + (hash(row) > 0.5 ? 420 : -420),
      kind: h > 0.9 ? 'windmill' : h > 0.72 ? 'barn' : 'trees',
      size: 0.7 + hash(row * 5.7) * 0.9,
    });
  }
  return out;
}

// Clouds drift at fixed altitudes; the plane can climb through the layer.
export function clouds(dist) {
  const out = [];
  const start = Math.floor(dist / 700);
  for (let i = 0; i < 7; i++) {
    const row = start + i;
    out.push({
      dist: row * 700 + hash(row * 1.7) * 420,
      x: (hash(row * 2.9) - 0.5) * 1700,
      alt: 760 + hash(row * 4.3) * 420,
      puff: 60 + hash(row * 6.1) * 90,
    });
  }
  return out;
}
