// TUMBLEYARD world — parts, tools, presets, particles and the chaos score.
// The world owns the physics engine and turns gestures into parts: a plank
// is two points plus one thick rod, a crate is four points plus six rods,
// a wheel is a single big point, a rope is a chain of rope constraints.
import { WORLD, COLORS } from './config.js';
import { createPoint, createConstraint, createPhysics } from './physics.js';
import { pick, range } from './random.js';

let partId = 0;

export function createWorld(rng) {
  const physics = createPhysics();
  const parts = []; // {id, kind, pts, cons, color, w, h, r, thick, spin, pinned}
  const particles = []; // {x, y, vx, vy, r, color, life, maxLife}
  const floats = []; // {x, y, text, life, color}
  let chaos = 0;
  let broken = 0;
  let gravity = WORLD.gravity;
  let shake = 0;
  let impact = 0; // hardest hit of the last step, for the thud sound

  function track(part) {
    part.id = partId += 1;
    parts.push(part);
    return part;
  }

  function liveParts() {
    return parts.filter((p) => !p.dead);
  }

  function roomLeft() {
    return liveParts().length < WORLD.maxParts;
  }

  function addBall(x, y, r = 18) {
    if (!roomLeft()) return null;
    const p = physics.addPoint(createPoint(x, y, r, 1));
    return track({ kind: 'ball', pts: [p], cons: [], color: pick(rng, COLORS.ball), r });
  }

  function addWheel(x, y, r = 26) {
    if (!roomLeft()) return null;
    const p = physics.addPoint(createPoint(x, y, r, 1));
    return track({ kind: 'wheel', pts: [p], cons: [], color: COLORS.wheel, r, spin: 0 });
  }

  function addBox(x, y, w = 56, h = 56) {
    if (!roomLeft()) return null;
    const hw = w / 2;
    const hh = h / 2;
    const pts = [
      physics.addPoint(createPoint(x - hw, y - hh, 4, 1)),
      physics.addPoint(createPoint(x + hw, y - hh, 4, 1)),
      physics.addPoint(createPoint(x + hw, y + hh, 4, 1)),
      physics.addPoint(createPoint(x - hw, y + hh, 4, 1)),
    ];
    const cons = [];
    const edge = (a, b) => cons.push(
      physics.addConstraint(createConstraint(pts[a], pts[b], 'rod', { thick: 3, breakAt: 0.5 })),
    );
    edge(0, 1);
    edge(1, 2);
    edge(2, 3);
    edge(3, 0);
    edge(0, 2);
    edge(1, 3);
    return track({ kind: 'box', pts, cons, color: COLORS.crate, w, h });
  }

  function addPlank(x1, y1, x2, y2, thick = 7) {
    if (!roomLeft()) return null;
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 12) return null;
    const a = physics.addPoint(createPoint(x1, y1, 3, 1));
    const b = physics.addPoint(createPoint(x2, y2, 3, 1));
    const c = physics.addConstraint(createConstraint(a, b, 'rod', { thick, breakAt: 0.4 }));
    return track({ kind: 'plank', pts: [a, b], cons: [c], color: COLORS.wood, thick });
  }

  function addRope(x1, y1, x2, y2) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 24) return null;
    const n = Math.max(3, Math.min(14, Math.round(len / 26)));
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const t = i / n;
      pts.push(physics.addPoint(createPoint(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 2, 1)));
    }
    const cons = [];
    for (let i = 0; i < n; i += 1) {
      cons.push(physics.addConstraint(createConstraint(pts[i], pts[i + 1], 'rope')));
    }
    return track({ kind: 'rope', pts, cons, color: COLORS.rope });
  }

  function addSpring(x1, y1, x2, y2) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 20) return null;
    const a = physics.addPoint(createPoint(x1, y1, 3, 1));
    const b = physics.addPoint(createPoint(x2, y2, 3, 1));
    const c = physics.addConstraint(
      createConstraint(a, b, 'spring', { rest: len * 0.7, stiff: 0.35, breakAt: Infinity }),
    );
    return track({ kind: 'spring', pts: [a, b], cons: [c], color: COLORS.spring });
  }

  // Freeze one point in place and mark it as a pin part (drawn as a bolt).
  function pinPoint(p) {
    p.inv = 0;
    p.pinned = true;
    return track({ kind: 'pin', pts: [p], cons: [], color: COLORS.pin });
  }

  function eraseAt(x, y) {
    let best = null;
    let bestD = 30;
    for (const part of liveParts()) {
      for (const p of part.pts) {
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < bestD) {
          bestD = d;
          best = part;
        }
      }
    }
    if (!best) return false;
    erasePart(best);
    return true;
  }

  function erasePart(part) {
    part.dead = true;
    for (const p of part.pts) physics.removePoint(p);
    for (const c of part.cons) physics.removeConstraint(c);
    burst(part.pts[0].x, part.pts[0].y, 8, '#b0bec5');
  }

  function erasePartSilent(part) {
    part.dead = true;
    for (const p of part.pts) physics.removePoint(p);
    for (const c of part.cons) physics.removeConstraint(c);
  }

  function nearestPoint(x, y, maxD = WORLD.grabRadius) {
    let best = null;
    let bestD = maxD;
    for (const p of physics.points) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  function burst(x, y, n, color) {
    for (let i = 0; i < n; i += 1) {
      const a = rng() * Math.PI * 2;
      const sp = range(rng, 40, 260);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
        r: range(rng, 2, 5), color: color ?? pick(rng, COLORS.particle),
        life: 1, maxLife: range(rng, 0.4, 0.9),
      });
    }
  }

  function addFloat(x, y, text, color = '#fff') {
    floats.push({ x, y, text, life: 1, color });
  }

  function explode(x, y) {
    shake = 14;
    burst(x, y, 42, '#ff7043');
    burst(x, y, 20, '#ffd54f');
    addFloat(x, y - 30, 'BOOM!', '#ff7043');
    for (const p of physics.points) {
      if (p.dead || p.inv === 0) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const d = Math.hypot(dx, dy);
      if (d > WORLD.bombRadius || d === 0) continue;
      const f = (1 - d / WORLD.bombRadius) * WORLD.bombPower * WORLD.step;
      p.ox -= (dx / d) * f;
      p.oy -= (dy / d) * f;
    }
    // The blast snaps nearby rods outright.
    for (const c of physics.constraints) {
      if (c.dead || c.broken || c.type !== 'rod') continue;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      if (Math.hypot(mx - x, my - y) < WORLD.bombRadius * 0.55 && rng() < 0.7) {
        c.broken = true;
        broken += 1;
        chaos += 25;
        burst(mx, my, 6, '#fff176');
      }
    }
    chaos += 100;
    return true;
  }

  function step(dt) {
    impact = 0;
    const broke = [];
    for (let s = 0; s < WORLD.substeps; s += 1) {
      broke.push(...physics.step(WORLD.step, gravity));
      impact = Math.max(impact, physics.impact);
    }
    for (const c of broke) {
      broken += 1;
      chaos += 25;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      burst(mx, my, 7, '#fff176');
      addFloat(mx, my - 12, 'SNAP!', '#ffd54f');
    }
    chaos += physics.kineticEnergy() * dt * 0.6;
    shake = Math.max(0, shake - dt * 40);
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const pt = particles[i];
      pt.life -= dt / pt.maxLife;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 900 * dt; // debris arcs down
      pt.vx *= 0.995;
      if (pt.life <= 0) particles.splice(i, 1);
    }
    for (let i = floats.length - 1; i >= 0; i -= 1) {
      floats[i].life -= dt * 0.45; // readable for ~2 s
      floats[i].y -= 26 * dt;
      if (floats[i].life <= 0) floats.splice(i, 1);
    }
    // Wheel spin follows horizontal speed, for the renderer.
    for (const part of liveParts()) {
      if (part.kind !== 'wheel') continue;
      const p = part.pts[0];
      part.spin += ((p.x - p.ox) / WORLD.step) * dt / Math.max(part.r, 1);
    }
  }

  function clear() {
    for (const part of parts) erasePartSilent(part);
    particles.length = 0;
    floats.length = 0;
    chaos = 0;
    broken = 0;
  }

  function reset() {
    clear();
    gravity = WORLD.gravity;
  }

  // ---- presets: one-click scenes that show the physics off ----

  // A row of crates centred on cx, spaced 58 px apart.
  function crateRow(cx, y, count) {
    const span = (count - 1) / 2;
    for (let i = 0; i < count; i += 1) addBox(cx + (i - span) * 58, y, 54, 54);
  }

  // Bolt a crate to the ground by its two bottom corners.
  function boltDown(part) {
    if (!part) return;
    pinPoint(part.pts[2]);
    pinPoint(part.pts[3]);
  }

  // Pin both ends of a beam in place.
  function pinEnds(part) {
    if (!part) return;
    pinPoint(part.pts[0]);
    pinPoint(part.pts[1]);
  }

  // A vertical rope hanging from a pinned top end.
  function hangRope(x, gy) {
    const rope = addRope(x, gy - 130, x, gy - 260);
    if (rope) pinPoint(rope.pts[rope.pts.length - 1]);
    return rope;
  }

  function presetTower() {
    const cx = WORLD.width / 2;
    const base = WORLD.groundY;
    for (let row = 0; row < 5; row += 1) {
      crateRow(cx, base - 28 - row * 56, 5 - row);
    }
    addBall(cx - 170, base - 120, 22);
    addBall(cx + 180, base - 90, 16);
    addFloat(cx, base - 360, 'Build it tall… then BOMB it!', '#fff');
  }

  function presetBridge() {
    const gy = WORLD.groundY;
    // Pillars bolted to the ground at both bottom corners, so the beams
    // cannot knock them over.
    boltDown(addBox(300, gy - 60, 90, 120));
    boltDown(addBox(980, gy - 60, 90, 120));
    // Beams pinned to the pillar tops so the bridge actually stands; the
    // ropes are pinned at their top ends and hang down to the beams.
    pinEnds(addPlank(330, gy - 130, 640, gy - 130, 8));
    pinEnds(addPlank(640, gy - 130, 950, gy - 130, 8));
    hangRope(480, gy);
    hangRope(800, gy);
    addBall(480, gy - 300, 16);
    addBall(640, gy - 200, 20);
    addBox(640, gy - 170, 50, 50);
    addFloat(640, gy - 320, 'A bridge held by ropes!', '#fff');
  }

  function presetDomino() {
    const gy = WORLD.groundY;
    for (let i = 0; i < 12; i += 1) {
      const x = 180 + i * 62;
      addBox(x, gy - 42, 16, 84);
    }
    addBall(120, gy - 60, 22);
    // The launch plank is pinned at its high end so it stays a slope.
    const ramp = addPlank(900, gy - 150, 1080, gy - 40, 8);
    if (ramp) pinPoint(ramp.pts[0]);
    addBall(1000, gy - 190, 18);
    addFloat(500, gy - 200, 'Tip the first one…', '#fff');
  }

  function presetCar() {
    const gy = WORLD.groundY;
    // Ramp + flat run share ONE corner point: a wheel rolling up the ramp
    // would otherwise hit the run's endpoint capsule as a wall and get
    // flung off the top. All three joints are pinned so the ramp is a
    // rigid slope (its low end only looked supported by the box — it hung
    // 20 px above the box corner, so the car rotated the whole ramp once).
    const corner = physics.addPoint(createPoint(420, gy - 260, 3, 0));
    const rampLow = physics.addPoint(createPoint(80, gy - 40, 3, 0));
    const runEnd = physics.addPoint(createPoint(560, gy - 260, 3, 0));
    const rampC = physics.addConstraint(createConstraint(rampLow, corner, 'rod', { thick: 9, breakAt: 0.4 }));
    const runC = physics.addConstraint(createConstraint(corner, runEnd, 'rod', { thick: 9, breakAt: 0.4 }));
    track({ kind: 'plank', pts: [rampLow, corner], cons: [rampC], color: COLORS.wood, thick: 9 });
    track({ kind: 'plank', pts: [corner, runEnd], cons: [runC], color: COLORS.wood, thick: 9 });
    addBox(120, gy - 30, 80, 60);
    // The car starts ON the ramp, not floating above it: wheel centres sit
    // on the ramp's upper normal so each wheel just touches the beam.
    // (A car dropped across the ramp line explodes on first contact — the
    // capsule push and the wheel rods fight each other.)
    const slopeX = 420 - 80;
    const slopeY = (gy - 260) - (gy - 40);
    const slopeLen = Math.hypot(slopeX, slopeY);
    const ux = slopeX / slopeLen;
    const uy = slopeY / slopeLen;
    const nx = uy; // upper normal (up-left), perpendicular to the ramp
    const ny = -ux;
    const wheelOnRamp = (t) => {
      const px = 80 + t * slopeX;
      const py = (gy - 40) + t * slopeY;
      return { x: px + nx * 36, y: py + ny * 36 };
    };
    const rear = wheelOnRamp(0.3);
    const front = wheelOnRamp(0.52);
    // The chassis sits 40 px above the wheels along the normal: 30 px was
    // closer than the collision radius (wheel 26 + plank 8 = 34), so the
    // wheels overlapped the chassis beam's capsule and the capsule push
    // fought the wheel rods every substep, launching the car at 2000+ px/s.
    const chassis = addPlank(rear.x + nx * 40, rear.y + ny * 40, front.x + nx * 40, front.y + ny * 40, 8);
    const w1 = addWheel(rear.x, rear.y, 26);
    const w2 = addWheel(front.x, front.y, 26);
    if (chassis && w1 && w2) {
      // Triangulated frame: each wheel links to BOTH chassis ends, so the
      // car holds its shape instead of folding like a floppy quadrilateral.
      const link = (a, b) => {
        const c = physics.addConstraint(
          createConstraint(a, b, 'rod', { rest: Math.hypot(b.x - a.x, b.y - a.y), breakAt: Infinity }),
        );
        chassis.cons.push(c);
      };
      link(chassis.pts[0], w1.pts[0]);
      link(chassis.pts[1], w1.pts[0]);
      link(chassis.pts[0], w2.pts[0]);
      link(chassis.pts[1], w2.pts[0]);
    }
    addBall(700, gy - 120, 18);
    addBox(820, gy - 28, 56, 56);
    addFloat(300, gy - 380, 'Drive with A / D — jump the ramp!', '#fff');
  }

  function presetCatapult() {
    const gy = WORLD.groundY;
    addBox(500, gy - 40, 110, 80); // fulcrum
    // The arm is two planks sharing one pinned pivot point above the
    // fulcrum, so it swings like a seesaw when a weight drops on the
    // short end.
    const pivot = physics.addPoint(createPoint(500, gy - 130, 3, 0));
    const armL = addPlank(330, gy - 190, 500, gy - 130, 9);
    const armR = addPlank(500, gy - 130, 700, gy - 90, 9);
    // Hinge one arm end onto the pivot with a zero-length rod.
    const hinge = (arm, end) => {
      if (arm) physics.addConstraint(createConstraint(arm.pts[end], pivot, 'rod', { rest: 0, breakAt: Infinity }));
    };
    hinge(armL, 1);
    hinge(armR, 0);
    addBall(660, gy - 130, 20); // payload
    addBall(360, gy - 260, 26); // counterweight drops in
    addPlank(760, gy - 30, 900, gy - 30, 8);
    addBox(950, gy - 28, 56, 56);
    addFloat(520, gy - 260, 'Drop a weight on the arm!', '#fff');
  }

  const presets = {
    tower: presetTower,
    bridge: presetBridge,
    domino: presetDomino,
    car: presetCar,
    catapult: presetCatapult,
  };

  function runPreset(id) {
    if (presets[id]) presets[id]();
  }

  return {
    physics,
    parts,
    particles,
    floats,
    presets,
    runPreset,
    addBall,
    addWheel,
    addBox,
    addPlank,
    addRope,
    addSpring,
    pinPoint,
    eraseAt,
    erasePart,
    nearestPoint,
    burst,
    addFloat,
    explode,
    step,
    clear,
    reset,
    liveParts,
    get chaos() {
      return Math.floor(chaos);
    },
    get broken() {
      return broken;
    },
    get gravity() {
      return gravity;
    },
    set gravity(v) {
      gravity = v;
    },
    get shake() {
      return shake;
    },
    get impact() {
      return impact;
    },
  };
}
