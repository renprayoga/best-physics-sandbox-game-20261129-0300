// Screenshot scenes behind ?shot=cover|collapse|vehicle|build.
// Each one plays the real rules forward from a fresh world for a fixed
// number of steps, so the frame is what a short game really looks like —
// and the same seed always gives the same frame. After painting twice
// the game sets window.__shotReady for the screenshot tool.
import { WORLD } from './config.js';

const STEP = WORLD.step;

function advance(world, seconds) {
  const n = Math.round(seconds / STEP);
  for (let i = 0; i < n; i += 1) world.step(STEP);
}

// A ball dropped with an initial velocity (set through its old position,
// which is how Verlet stores velocity).
function tossBall(world, x, y, r, vx = 0, vy = 0) {
  const ball = world.addBall(x, y, r);
  if (ball) {
    const p = ball.pts[0];
    p.ox = p.x - vx * STEP;
    p.oy = p.y - vy * STEP;
  }
  return ball;
}

/**
 * Stage the named scene in `world` and return the view to draw ('play' or
 * 'title'). Any unknown name stages the cover.
 */
export function stageShot(name, world) {
  world.reset();
  const gy = WORLD.groundY;
  const cx = WORLD.width / 2;

  if (name === 'collapse') {
    // A tall tower of crates and planks, a bomb already going off at its base.
    for (let row = 0; row < 6; row += 1) {
      const y = gy - 28 - row * 56;
      const count = 6 - row;
      const span = (count - 1) / 2;
      for (let i = 0; i < count; i += 1) {
        const x = cx + (i - span) * 58;
        world.addBox(x, y, 54, 54);
      }
    }
    world.addPlank(cx - 160, gy - 340, cx + 160, gy - 340, 8);
    world.addBall(cx - 200, gy - 150, 22);
    world.addBall(cx + 210, gy - 110, 16);
    advance(world, 0.4);
    world.explode(cx, gy - 60);
    advance(world, 1.15);
    return 'play';
  }

  if (name === 'vehicle') {
    // The car preset, driven down its ramp and caught mid-flight.
    world.runPreset('car');
    advance(world, 0.3);
    // Drive: push the wheels forward like the A/D keys do (same accel as
    // main.js). 75 drive steps put the car at the end of the run; 0.22 s
    // more catches it just as it leaves the edge, level and mid-flight.
    for (let i = 0; i < 75; i += 1) {
      for (const part of world.liveParts()) {
        if (part.kind !== 'wheel') continue;
        const p = part.pts[0];
        p.ox -= WORLD.driveAccel * STEP * STEP;
      }
      world.step(STEP);
    }
    advance(world, 0.22);
    tossBall(world, 760, 300, 18, -60, 120);
    tossBall(world, 900, 220, 14, 40, 200);
    advance(world, 0.1);
    return 'play';
  }

  if (name === 'build') {
    // A bridge half-built: pillars, two beams, ropes hanging, balls waiting,
    // and a ghost plank mid-placement so the build gesture reads in the frame.
    world.runPreset('bridge');
    world.addPlank(200, gy - 260, 420, gy - 200, 8);
    world.addBall(150, gy - 320, 18);
    advance(world, 1.2);
    return 'play';
  }

  // cover: a little of everything, mid-motion.
  world.runPreset('tower');
  world.runPreset('domino');
  tossBall(world, cx + 260, 180, 20, -80, 60);
  tossBall(world, cx - 300, 120, 16, 90, 40);
  tossBall(world, cx + 40, 90, 14, -40, 90);
  advance(world, 1.6);
  world.explode(cx - 170, gy - 40);
  advance(world, 0.55);
  return 'play';
}

// The ghost preview drawn while the build scene is staged (a plank being
// placed across the bridge gap).
export function buildGhost() {
  return { active: true, x1: 640, y1: WORLD.groundY - 130, x2: 820, y2: WORLD.groundY - 190 };
}
