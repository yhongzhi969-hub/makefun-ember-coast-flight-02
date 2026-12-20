// Ember Coast — Beacon Run: tuning constants and the mission card.
// Ten lighthouse beacons to thread before the light fails, crosswind
// gusts off the sea, then a landing on the cliff-top strip.
export const VIEW = { width: 1280, height: 800 };

export const PLANE = {
  stallSpeed: 62,        // knots: below this the nose drops and lift fades
  cruiseSpeed: 148,
  maxSpeed: 232,
  climbRate: 26,         // feet per second at full pitch and cruise
  bankRate: 1.9,         // radians of roll per second of input
  maxBank: 1.05,
  turnRate: 26,          // degrees of heading per second at full bank
};

export const MISSION = {
  rings: 10,
  fuelSeconds: 170,
  ringRadius: 42,        // beacon gates: tighter, flown lower over the coast
  runwayLength: 2600,
  gustStrength: 26,      // sea crosswind pushing the plane sideways
};

// Dusk over the coast: violet sky, ember horizon, teal water-meadows.
export const PALETTE = {
  skyTop: '#241b4d', skyMid: '#7a3b69', skyLow: '#ff8c5a',
  sun: '#ffd9a0', farMountain: '#3d2c5e', nearMountain: '#2a1f47',
  fieldA: '#1f6f6b', fieldB: '#2b8a7a', fieldC: '#d9b36c', fieldD: '#175e63',
  river: '#1b4f7a', runway: '#2e2a3a', ring: '#5ef2d6', ringNext: '#ffe45e',
  fuselage: '#f2e3c6', wing: '#c8433c', trim: '#241b4d', glass: '#ffd9a0',
  hud: '#ffe9c4', hudDim: 'rgba(255,233,196,0.55)', warn: '#ff6b5e',
};

export const CONTROLS_TEXT = [
  'Arrows / WASD — pitch and bank      Mouse — steer toward pointer',
  'Shift / Ctrl — throttle up / down    Space — boost (burns fuel)',
  'Thread all 10 lighthouse beacons against the sea gusts, then land.  R — restart',
];
