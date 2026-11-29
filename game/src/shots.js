// TUMBLEYARD shot staging — the four deterministic scenes behind
// screenshots/ (see shots.json for the query behind each file).
//
// stageShot builds a scene from the world's presets, runs the
// simulation forward a fixed number of steps so the moment is caught
// mid-action, and returns the view the renderer should paint. Every
// number below is fixed and the world's random stream is seeded, so
// the same query always stages the same picture. buildGhost returns
// the dashed drag preview the build shot shows over the bridge.

import { WORLD } from './config.js';

const STEP = WORLD.step;

// Run the world forward `seconds` of game time, in fixed steps.
function settle(world, seconds) {
  const count = Math.round(seconds / STEP);
  for (let i = 0; i < count; i += 1) world.step(STEP);
}

// A big faint caption floating over the scene, drawn by the renderer
// in its caption style (see render.js drawFloats).
function caption(world, text, x, y) {
  world.addFloat(x, y, text, '#ffffff', 3600, true);
}

function stageCover(world) {
  world.runPreset('tower');
  world.runPreset('domino');
  world.runPreset('car');
  world.addBall(420, 300, 20);
  world.addBall(880, 260, 17);
  world.addBall(1020, 340, 22);
  world.addBox(150, 688, 64, 64);
  world.addPlank(880, 620, 1040, 500, 8);
  settle(world, 1.0);
  world.explode(628, 600);
  settle(world, 1.6);
  caption(world, 'Build it tall... then BOMB it!', 640, 300);
  caption(world, 'Tip: triangles beat tall columns!', 640, 380);
  return 'play';
}

function stageCollapse(world) {
  world.runPreset('tower');
  settle(world, 0.6);
  world.explode(628, 620);
  settle(world, 0.8);
  return 'play';
}

function stageVehicle(world) {
  world.runPreset('car');
  settle(world, 0.4);
  // Drive forward for half a second — the same push main.js applies
  // while A/D is held — then catch the car just as it leaves the ramp.
  const drive = WORLD.driveAccel * STEP * STEP;
  for (let i = 0; i < 45; i += 1) {
    for (const part of world.liveParts()) {
      if (part.kind !== 'wheel') continue;
      const p = part.pts[0];
      p.ox -= drive;
    }
    world.step(STEP);
  }
  settle(world, 0.2);
  caption(world, 'Drive with A/D — jump the ramp!', 640, 300);
  return 'play';
}

function stageBuild(world) {
  world.runPreset('bridge');
  settle(world, 0.4);
  caption(world, 'A bridge held by ropes!', 640, 360);
  return 'play';
}

const STAGES = {
  cover: stageCover,
  collapse: stageCollapse,
  vehicle: stageVehicle,
  build: stageBuild,
};

export function stageShot(name, world) {
  const stage = STAGES[name] ?? stageCover;
  return stage(world);
}

// The drag preview for the build shot: a dashed line from the middle
// of the deck up to the right, as if a rope were being placed.
export function buildGhost() {
  return { active: true, x1: 640, y1: 590, x2: 880, y2: 525 };
}
