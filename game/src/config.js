// Harbor Lights Cup: every number the game shares — the pitch, the teams, the match
// length, the speeds and the tuning knobs. One place to change a rule, no magic
// numbers scattered through the other modules.
export const STEP = 1 / 60;
export const VIEW = { width: 1280, height: 800 };
export const PITCH = { x: 56, y: 96, w: 1168, h: 632 };
export const GOAL = { mouth: 196, depth: 36, barHeight: 30 };
export const MATCH_SECONDS = 120;
export const BEST_KEY = 'harbor-lights-cup-best';

export const TEAMS = [
  {
    name: 'Ember Coast Rovers',
    short: 'ROV',
    shirt: '#e4572e',
    shirtDark: '#b23a1d',
    shorts: '#f4f1e8',
    skin: ['#f2c89b', '#c98d5f', '#8a5a3b'],
    attacksRight: true,
  },
  {
    name: 'North Pier Athletic',
    short: 'NPA',
    shirt: '#2e6fb7',
    shirtDark: '#1d4a7d',
    shorts: '#101820',
    skin: ['#e8b98a', '#a06b42', '#6e4526'],
    attacksRight: false,
  },
];

// Formation slots as fractions of the pitch, home team attacking right; the away
// team mirrors them. Order: goalkeeper, two defenders, midfielder, two forwards.
export const FORMATION = [
  { x: 0.05, y: 0.5, role: 'GK' },
  { x: 0.24, y: 0.26, role: 'DF' },
  { x: 0.24, y: 0.74, role: 'DF' },
  { x: 0.46, y: 0.5, role: 'MF' },
  { x: 0.68, y: 0.3, role: 'FW' },
  { x: 0.68, y: 0.7, role: 'FW' },
];

export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintSpeed: 305,
  dribbleSpeed: 185,
  accel: 2600,
  staminaMax: 100,
  sprintDrain: 26,
  staminaRegen: 13,
  tiredAt: 25,
};

export const BALL = {
  radius: 7,
  friction: 0.62,
  wallBounce: 0.55,
  passMin: 380,
  passMax: 560,
  shootSpeed: 640,
  shootRiseMin: 130,
  shootRiseMax: 210,
  gravity: 520,
  captureSpeed: 300,
  captureRadius: 20,
};

export const AI = {
  pressRadius: 26,
  shootRange: 330,
  shootAngle: 0.62,
  passUnderPressure: 58,
  receiveSettle: 0.55,
  stealTime: 0.35,
  stealChance: 0.5,
  stealCooldown: 0.9,
  supportShift: 0.16,
};
