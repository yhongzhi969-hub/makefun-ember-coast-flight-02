// Ember Coast — Beacon Run: shared tuning and colour constants.
// Everything the simulation and the renderer agree on lives here so the
// numbers can be retuned in one place without hunting through the code.

export const VIEW = {
  width: 1280,
  height: 800,
};

export const PLANE = {
  stallSpeed: 62, // below this the wing stops holding the plane up
  cruiseSpeed: 148,
  maxSpeed: 232,
  climbRate: 26,
  bankRate: 1.9, // how eagerly the wings roll toward the input
  maxBank: 1.05, // radians of roll at full deflection
  turnRate: 26, // degrees of heading change per second at full bank
};

export const MISSION = {
  rings: 10,
  fuelSeconds: 170,
  ringRadius: 42, // dead-centre radius; the forgiving gate is wider
  runwayLength: 2600,
  gustStrength: 26,
};

// A dusk coast: violet sky melting into ember orange at the horizon,
// teal fields below, and a cream-and-red monoplane against it all.
export const PALETTE = {
  skyTop: '#241b4d',
  skyMid: '#7a3b69',
  skyLow: '#ff8c5a',
  sun: '#ffd9a0',
  farMountain: '#3d2c5e',
  nearMountain: '#2a1f47',
  fieldA: '#1f6f6b',
  fieldB: '#2b8a7a',
  fieldC: '#d9b36c',
  fieldD: '#175e63',
  river: '#1b4f7a',
  runway: '#2e2a3a',
  ring: '#5ef2d6',
  ringNext: '#ffe45e',
  fuselage: '#f2e3c6',
  wing: '#c8433c',
  trim: '#241b4d',
  glass: '#ffd9a0',
  hud: '#ffe9c4',
  hudDim: 'rgba(255,233,196,0.55)',
  warn: '#ff6b5e',
};

export const CONTROLS_TEXT = [
  'Arrow keys / WASD to climb, dive and bank — or steer with the mouse',
  'Shift / Ctrl for throttle, hold Space for a boost of power',
  'Thread all 10 beacons against the sea gusts, then land — R restarts',
];
