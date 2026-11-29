// TUMBLEYARD world — the parts, the presets, the score.
//
// The engine (physics.js) moves points and links. This module decides
// what those points are: balls, wheels, crates, beams, ropes, springs,
// and the five one-click scenes. It also keeps the chaos score, the
// snap counter, the floating texts and the debris, and it enforces
// the part and point caps so a wild building spree cannot freeze the
// game. Nothing here touches the DOM; main.js owns the page.

import { WORLD, COLORS } from './config.js';
import { createEngine, createPoint, createConstraint } from './physics.js';
import { pick } from './random.js';

// Chaos gained per unit of kinetic energy, per second of motion.
const CHAOS_PER_ENERGY = 0.000045;
// Points faster than this (px/s) feed the chaos score.
const CHAOS_SPEED_FLOOR = 40;
// One snapped joint is worth this much chaos.
const CHAOS_PER_SNAP = 25;
// A bomb is worth this much chaos before its joints are counted.
const CHAOS_PER_BOMB = 120;
// Joints snap when stretched this far past rest (planks and crates).
const PLANK_BREAK = 0.3;
const CRATE_BREAK = 0.45;
const LINK_BREAK = 0.6;
// Eraser reach: a part is erased when a corner comes this close.
const ERASE_REACH = 34;

export function createWorld(rng) {
  const engine = createEngine();

  const world = {
    physics: engine,
    rng,
    chaos: 0,
    broken: 0,
    impact: 0,
    shake: 0,
    gravity: WORLD.gravity,
    parts: [],
    particles: [],
    floats: [],
  };

  // ---- part bookkeeping ----

  // Register a fresh part, or refuse it when the yard is full. The
  // part's points are already in the engine when this runs.
  function register(kind, pts, links, extra = {}) {
    if (world.parts.filter((p) => !p.dead).length >= WORLD.maxParts
      || engine.points.length > WORLD.maxPoints) {
      // The caller's points and links are already in the engine; pull
      // them back out so a refused part leaves nothing behind.
      for (const c of links) engine.removeConstraint(c);
      for (const p of pts) engine.removePoint(p);
      return null;
    }
    const part = { kind, pts, links, dead: false, ...extra };
    for (const c of links) c.owner = part;
    world.parts.push(part);
    return part;
  }

  function dropPart(part) {
    part.dead = true;
    for (const c of part.links) engine.removeConstraint(c);
    for (const p of part.pts) engine.removePoint(p);
    // Cross-links owned by nobody still touch the removed points;
    // the engine drops those when their points go away.
  }

  function liveParts() {
    return world.parts.filter((p) => !p.dead);
  }

  // ---- small builders ----

  function dot(x, y, radius) {
    return engine.addPoint(createPoint(x, y, x, y, radius));
  }

  function tie(a, b, type, opts = {}) {
    return engine.addConstraint(createConstraint(a, b, type, opts));
  }

  function burst(x, y, count, palette) {
    for (let i = 0; i < count; i += 1) {
      const angle = rng() * Math.PI * 2;
      const speed = 60 + rng() * 260;
      world.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        life: 0.5 + rng() * 0.7,
        age: 0,
        size: 2 + rng() * 4,
        color: pick(rng, palette),
      });
    }
  }

  function addFloat(x, y, text, color, life = 1.4, big = false) {
    world.floats.push({ x, y, text, color, age: 0, life, big });
  }

  // ---- tools: what the toolbar builds ----

  function addBall(x, y, r) {
    const p = dot(x, y, r);
    const part = register('ball', [p], [], { radius: r, color: pick(rng, COLORS.ball) });
    return part;
  }

  function addWheel(x, y, r) {
    const p = dot(x, y, r);
    return register('wheel', [p], [], { radius: r });
  }

  function addBox(x, y, w, h) {
    const hw = w / 2;
    const hh = h / 2;
    // Corner points carry no radius of their own: a crate's corners
    // are vertices, not balls. A radius here would poke into the beam
    // the crate rests on (a 3 px corner under a 10 px beam overlaps
    // the beam's capsule by 2 px at rest) and shove the beam away.
    // The crate still collides through its edge capsules, and it
    // rests exactly on the ground line instead of floating above it.
    const tl = dot(x - hw, y - hh, 0);
    const tr = dot(x + hw, y - hh, 0);
    const br = dot(x + hw, y + hh, 0);
    const bl = dot(x - hw, y + hh, 0);
    const edge = (a, b) => tie(a, b, 'rod', { thick: 3, breakAt: CRATE_BREAK });
    const links = [
      edge(tl, tr),
      edge(tr, br),
      edge(br, bl),
      edge(bl, tl),
      tie(tl, br, 'rod', { breakAt: CRATE_BREAK }),
      tie(tr, bl, 'rod', { breakAt: CRATE_BREAK }),
    ];
    return register('box', [tl, tr, br, bl], links, {
      width: w,
      height: h,
      color: pick(rng, [COLORS.crate, COLORS.wood]),
    });
  }

  // A beam between two points. Returns null for a degenerate drag.
  function addPlank(x1, y1, x2, y2, thick) {
    if (Math.hypot(x2 - x1, y2 - y1) < 8) return null;
    const a = dot(x1, y1, 4);
    const b = dot(x2, y2, 4);
    const link = tie(a, b, 'rod', { thick, breakAt: PLANK_BREAK });
    return register('plank', [a, b], [link], { thick });
  }

  // A rope is a chain of short links so it can sag and swing. The
  // ends are free points; presets pin the top one when they hang a
  // rope from the sky.
  function addRope(x1, y1, x2, y2) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < 12) return null;
    const segs = Math.max(2, Math.min(12, Math.round(len / 26)));
    const pts = [];
    const links = [];
    for (let i = 0; i <= segs; i += 1) {
      const t = i / segs;
      pts.push(dot(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, 3));
    }
    for (let i = 0; i < segs; i += 1) {
      links.push(tie(pts[i], pts[i + 1], 'rope', { breakAt: Infinity }));
    }
    return register('rope', pts, links, {});
  }

  function addSpring(x1, y1, x2, y2) {
    if (Math.hypot(x2 - x1, y2 - y1) < 12) return null;
    const a = dot(x1, y1, 4);
    const b = dot(x2, y2, 4);
    const link = tie(a, b, 'spring', { stiff: 0.14, breakAt: Infinity });
    return register('spring', [a, b], [link], {});
  }

  // A beam with a middle joint, for the catapult arm and the bridge
  // deck: the middle point is a real joint other things can hang from.
  function beam3(x1, y1, xm, ym, x2, y2, thick) {
    const a = dot(x1, y1, 4);
    const m = dot(xm, ym, 4);
    const b = dot(x2, y2, 4);
    const links = [
      tie(a, m, 'rod', { thick, breakAt: PLANK_BREAK }),
      tie(m, b, 'rod', { thick, breakAt: PLANK_BREAK }),
      tie(a, b, 'rod', { breakAt: PLANK_BREAK }),
    ];
    return register('plank', [a, m, b], links, { thick });
  }

  // A long beam through many joints: neighbour links carry the load
  // and skip-one links keep it from folding at the joints, so the
  // bridge deck is one stiff beam instead of hinged spans.
  function beamN(xs, y, thick) {
    const pts = xs.map((x) => dot(x, y, 4));
    const links = [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      links.push(tie(pts[i], pts[i + 1], 'rod', { thick, breakAt: PLANK_BREAK }));
    }
    for (let i = 0; i < pts.length - 2; i += 1) {
      links.push(tie(pts[i], pts[i + 2], 'rod', { breakAt: PLANK_BREAK }));
    }
    return register('plank', pts, links, { thick });
  }

  // Hang a rope from a pinned sky point down to a deck joint, then
  // lash its bottom end to that joint with a short stiff link.
  function hangRope(topX, topY, joint) {
    const rope = addRope(topX, topY, joint.x, joint.y);
    if (!rope) return null;
    rope.pts[0].pinned = true;
    rope.pts[0].ox = rope.pts[0].x;
    rope.pts[0].oy = rope.pts[0].y;
    const last = rope.pts[rope.pts.length - 1];
    // Lash the rope end to the joint. The rest length is a real
    // number, not zero: a zero rest length reads as infinite strain
    // the moment the two points separate at all. A lashing never
    // snaps on its own — the rope or the deck gives way first — and
    // a short rest keeps the joint from sagging away from the rope.
    tie(last, joint, 'rod', { rest: 4, stiff: 1, breakAt: Infinity });
    return rope;
  }

  // ---- tools: what the toolbar destroys and moves ----

  function explode(x, y) {
    const radius = WORLD.bombRadius;
    const power = WORLD.bombPower;
    const dt = WORLD.step;
    for (const p of engine.points) {
      if (p.dead || p.pinned) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist >= radius || dist === 0) continue;
      const push = power * (1 - dist / radius);
      const nx = dx / dist;
      const ny = dy / dist;
      p.ox -= nx * push * dt;
      p.oy -= ny * push * dt;
    }
    // A bomb snaps joints near its centre — but at most one per part,
    // so a crate deforms and tumbles instead of dissolving into four
    // invisible corner points. Loose cross-links snap freely.
    let snapped = 0;
    const perPart = new Map();
    const near = [];
    for (const c of [...engine.constraints]) {
      if (!c.alive || c.breakAt === Infinity) continue;
      // Only solid beams break from the blast. A crate's diagonal
      // braces (no thickness) stay: without them a crate shears flat
      // into a parallelogram instead of tumbling as a solid crate.
      if (c.thick === 0) continue;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      const d = Math.hypot(mx - x, my - y);
      if (d < radius * 0.35) near.push({ c, d, mx, my });
    }
    near.sort((a, b) => a.d - b.d);
    for (const hit of near) {
      if (hit.c.owner) {
        const count = perPart.get(hit.c.owner) ?? 0;
        if (count >= 1) continue;
        perPart.set(hit.c.owner, count + 1);
      }
      engine.removeConstraint(hit.c);
      snapped += 1;
      burst(hit.mx, hit.my, 3, COLORS.particle);
    }
    world.broken += snapped;
    world.chaos += CHAOS_PER_BOMB + snapped * CHAOS_PER_SNAP;
    world.shake = 16;
    addFloat(x, y - 30, 'BOOM!', '#ff5252', 3);
    burst(x, y, 26, COLORS.particle);
  }

  function eraseAt(x, y) {
    for (let i = world.parts.length - 1; i >= 0; i -= 1) {
      const part = world.parts[i];
      if (part.dead) continue;
      const near = part.pts.some((p) => Math.hypot(p.x - x, p.y - y) < ERASE_REACH);
      if (!near) continue;
      const cx = part.pts.reduce((s, p) => s + p.x, 0) / part.pts.length;
      const cy = part.pts.reduce((s, p) => s + p.y, 0) / part.pts.length;
      burst(cx, cy, 8, COLORS.particle);
      dropPart(part);
      return true;
    }
    return false;
  }

  function nearestPoint(x, y, radius = WORLD.grabRadius) {
    let best = null;
    let bestDist = radius;
    for (const p of engine.points) {
      if (p.dead) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  function pinPoint(p) {
    p.pinned = true;
    p.ox = p.x;
    p.oy = p.y;
  }

  function reset() {
    for (const part of [...world.parts]) dropPart(part);
    world.parts = [];
    world.particles = [];
    world.floats = [];
    world.chaos = 0;
    world.broken = 0;
    world.impact = 0;
    world.shake = 0;
    world.gravity = WORLD.gravity;
  }

  // ---- one step of game time ----

  function step(dt) {
    const result = engine.step(
      dt,
      world.gravity,
      {
        groundY: WORLD.groundY,
        width: WORLD.width,
        airDrag: WORLD.airDrag,
        groundFriction: WORLD.groundFriction,
        wallFriction: WORLD.wallFriction,
      },
      WORLD.constraintIterations,
    );
    world.impact = result.impact;
    for (const c of result.snapped) {
      world.broken += 1;
      world.chaos += CHAOS_PER_SNAP;
      const mx = (c.a.x + c.b.x) / 2;
      const my = (c.a.y + c.b.y) / 2;
      addFloat(mx, my, 'SNAP!', '#ffd54f');
      burst(mx, my, 6, COLORS.particle);
    }
    // Kinetic energy feeds the chaos score while things are moving.
    let energy = 0;
    for (const p of engine.points) {
      if (p.dead || p.pinned) continue;
      const vx = (p.x - p.ox) / dt;
      const vy = (p.y - p.oy) / dt;
      const speedSq = vx * vx + vy * vy;
      if (speedSq > CHAOS_SPEED_FLOOR * CHAOS_SPEED_FLOOR) energy += speedSq;
    }
    world.chaos += Math.round(energy * dt * CHAOS_PER_ENERGY);
    for (const pt of world.particles) {
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 500 * dt;
    }
    world.particles = world.particles.filter((pt) => pt.age < pt.life);
    for (const f of world.floats) f.age += dt;
    world.floats = world.floats.filter((f) => f.age < f.life);
    world.shake *= 0.88;
    if (world.shake < 0.05) world.shake = 0;
  }

  // ---- presets: one-click scenes ----

  function presetTower() {
    // A pyramid of crates: three on the ground, two above, one on top.
    const rows = [
      { y: 688, xs: [560, 628, 696] },
      { y: 624, xs: [594, 662] },
      { y: 560, xs: [628] },
    ];
    for (const row of rows) {
      for (const x of row.xs) addBox(x, row.y, 64, 64);
    }
    addPlank(556, 524, 700, 524, 8);
    addBall(600, 494, 18);
    addBall(662, 494, 15);
  }

  function presetBridge() {
    // Two tall crate piers — wide tops, so the deck ends sit well
    // inside them instead of perching on the edge. Their feet are
    // pinned: an unanchored pier walks away from the deck as it sags.
    const pierL = addBox(280, 660, 120, 120);
    const pierR = addBox(1000, 660, 120, 120);
    for (const pier of [pierL, pierR]) {
      if (!pier) continue;
      pinPoint(pier.pts[2]);
      pinPoint(pier.pts[3]);
    }
    // One stiff deck beam across the whole gap, hung from three ropes.
    const deck = beamN([320, 430, 540, 650, 760, 870, 980], 594, 10);
    hangRope(430, 462, deck.pts[1]);
    hangRope(650, 452, deck.pts[3]);
    hangRope(870, 462, deck.pts[5]);
    // No diagonal brace: the deck hangs from its ropes and rests on
    // its piers, which is all it needs — a rigid strut lashed to one
    // joint levers that joint up instead of holding it down.
    // A crate riding the deck: its bottom corners start exactly at the
    // deck capsule's surface (deck line minus the beam half-thickness),
    // never inside the beam — a corner built inside the capsule gets
    // shoved straight through it.
    addBox(640, 561, 56, 56);
    addBall(640, 520, 18);
    addBall(180, 692, 20);
    addBall(1100, 694, 16);
  }

  function presetDomino() {
    // Tall thin crates, close enough that each one lands on the next.
    for (let i = 0; i < 10; i += 1) {
      addBox(300 + i * 42, 678, 14, 84);
    }
    addBall(232, 692, 20);
  }

  function presetCar() {
    // A ramp of two pinned beams, a two-wheel chassis on the flat top,
    // and a crate and a ball waiting at the bottom of the run.
    const rampA = addPlank(80, 712, 360, 560, 12);
    const rampB = addPlank(360, 560, 560, 550, 12);
    for (const beam of [rampA, rampB]) {
      if (!beam) continue;
      for (const p of beam.pts) pinPoint(p);
    }
    const chassis = addPlank(430, 498, 510, 498, 10);
    const wheelA = addWheel(450, 531, 24);
    const wheelB = addWheel(490, 531, 24);
    if (chassis && wheelA && wheelB) {
      const [c0, c1] = chassis.pts;
      const [w0] = wheelA.pts;
      const [w1] = wheelB.pts;
      tie(c0, w0, 'rod', { breakAt: LINK_BREAK });
      tie(c1, w1, 'rod', { breakAt: LINK_BREAK });
      tie(c0, w1, 'rod', { breakAt: LINK_BREAK });
      tie(c1, w0, 'rod', { breakAt: LINK_BREAK });
    }
    addBox(900, 688, 64, 64);
    addBall(1010, 692, 18);
  }

  function presetCatapult() {
    // A crate fulcrum, a beam balanced on a pinned middle joint, a
    // ball on the light end and a crate on the heavy end.
    addBox(640, 685, 80, 70);
    const arm = beam3(500, 620, 640, 620, 780, 620, 10);
    if (arm) pinPoint(arm.pts[1]);
    addBall(514, 590, 18);
    addBox(764, 588, 44, 44);
    addBall(220, 694, 20);
    addBall(1060, 694, 16);
  }

  const presets = {
    tower: presetTower,
    bridge: presetBridge,
    domino: presetDomino,
    car: presetCar,
    catapult: presetCatapult,
  };

  function runPreset(id) {
    const build = presets[id];
    if (build) build();
  }

  world.liveParts = liveParts;
  world.addBall = addBall;
  world.addWheel = addWheel;
  world.addBox = addBox;
  world.addPlank = addPlank;
  world.addRope = addRope;
  world.addSpring = addSpring;
  world.explode = explode;
  world.eraseAt = eraseAt;
  world.nearestPoint = nearestPoint;
  world.pinPoint = pinPoint;
  world.addFloat = addFloat;
  world.reset = reset;
  world.step = step;
  world.runPreset = runPreset;

  return world;
}
