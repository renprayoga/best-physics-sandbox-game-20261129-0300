// TUMBLEYARD tuning — every number the engine, the world and the
// renderer agree on lives here, so one edit retunes the whole game.
export const WORLD = {
  // The clock: two 1/120 s substeps per 60 fps frame, constraints
  // relaxed ten times per substep so tall stacks stay upright.
  step: 1 / 120,
  substeps: 2,
  constraintIterations: 10,
  width: 1280,
  height: 800,
  groundY: 720,
  gravity: 1500, // px/s^2 pulling everything down
  moonGravity: 420,
  airDrag: 0.998, // velocity kept each substep (1 = no drag)
  groundFriction: 0.82,
  wallFriction: 0.6,
  maxParts: 220,
  maxPoints: 700,
  bombRadius: 260,
  bombPower: 950,
  grabRadius: 48,
  // A/D push on wheel points. The rods split it with the chassis, so the
  // car feels about half of it: 4800 climbs the 33-degree ramp (gravity
  // along the slope is ~820) without shooting off the top.
  driveAccel: 4800,
};

export const COLORS = {
  skyTop: '#7ec8f7',
  skyBottom: '#e8f6ff',
  hillFar: '#a8d8a0',
  hillNear: '#7fbf74',
  ground: '#8a6b46',
  groundTop: '#5da24a',
  wood: '#c98f4e',
  woodDark: '#a06a2e',
  woodLight: '#e0aa68',
  crate: '#d9a441',
  crateDark: '#9c6b1e',
  ball: ['#ef5350', '#42a5f5', '#ffee58', '#66bb6a', '#ab47bc', '#ff7043'],
  wheel: '#37474f',
  wheelHub: '#eceff1',
  rope: '#8d6e63',
  spring: '#78909c',
  pin: '#ff5252',
  particle: ['#ffd54f', '#ff8a65', '#b0bec5', '#fff176'],
};

// The toolbar, in display order. `key` is the keyboard shortcut.
export const TOOL_DEFS = [
  { key: '1', id: 'grab', label: 'Grab', hint: 'Drag parts around' },
  { key: '2', id: 'plank', label: 'Plank', hint: 'Drag to place a wooden beam' },
  { key: '3', id: 'box', label: 'Box', hint: 'Click to drop a crate' },
  { key: '4', id: 'ball', label: 'Ball', hint: 'Click to drop a bouncy ball' },
  { key: '5', id: 'wheel', label: 'Wheel', hint: 'Click to drop a wheel' },
  { key: '6', id: 'rope', label: 'Rope', hint: 'Drag to hang a rope' },
  { key: '7', id: 'spring', label: 'Spring', hint: 'Drag to place a spring' },
  { key: '8', id: 'pin', label: 'Pin', hint: 'Click a part to anchor it' },
  { key: '9', id: 'bomb', label: 'Bomb', hint: 'Click to detonate' },
  { key: '0', id: 'erase', label: 'Erase', hint: 'Click a part to remove it' },
];

// One-click scenes, in display order.
export const PRESET_DEFS = [
  { label: 'Tower', id: 'tower' },
  { label: 'Bridge', id: 'bridge' },
  { label: 'Domino Run', id: 'domino' },
  { label: 'Car + Ramp', id: 'car' },
  { label: 'Catapult', id: 'catapult' },
];
