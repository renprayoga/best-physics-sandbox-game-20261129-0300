// TUMBLEYARD physics — a small Verlet engine written for this game.
// A point remembers where it was, so velocity is implicit; distance
// constraints tie points into bodies; a rod snaps when it is strained
// past its limit. Collisions: the floor and walls, circle-vs-circle
// through a spatial hash grid, and point-vs-capsule against every thick
// (solid) constraint, so balls rest on planks and crates stack on beams.
//
// Each step also reports its hardest hit: the biggest positional
// correction any collision had to make, in pixels. The world reads it
// as `impact` and the game turns hard landings into a thud sound.
import { WORLD } from './config.js';

// A point: position, previous position, collision radius, inverse mass.
// inv 0 means pinned — it never moves.
export function createPoint(x, y, radius, invMass) {
  return { x, y, ox: x, oy: y, r: radius, inv: invMass, dead: false, pinned: invMass === 0 };
}

// A distance constraint between two points. `rod` is stiff and can snap,
// `rope` only pulls (never pushes), `spring` is soft and never snaps.
// `thick` makes the constraint solid: a capsule other points collide with.
export function createConstraint(a, b, type, opts = {}) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const rest = opts.rest ?? Math.hypot(dx, dy);
  return {
    a, b, type, rest,
    stiff: opts.stiff ?? (type === 'spring' ? 0.25 : 1),
    breakAt: opts.breakAt ?? (type === 'rod' ? 0.45 : Infinity),
    thick: opts.thick ?? 0,
    broken: false,
    dead: false,
    strain: 0,
  };
}

export function createPhysics() {
  const points = [];
  const constraints = [];
  const grid = new Map();
  const CELL = 48;
  let impact = 0; // hardest collision correction of the current step, px

  function livePoints() {
    return points.filter((p) => !p.dead);
  }

  function addPoint(p) {
    points.push(p);
    return p;
  }

  function addConstraint(c) {
    constraints.push(c);
    return c;
  }

  function removeConstraint(c) {
    c.dead = true;
  }

  function removePoint(p) {
    p.dead = true;
  }

  // Move every free point by its implicit velocity plus gravity.
  function stepPoints(dt, gravity) {
    const g = gravity * dt * dt;
    for (const p of points) {
      if (p.dead || p.inv === 0) continue;
      const vx = (p.x - p.ox) * WORLD.airDrag;
      const vy = (p.y - p.oy) * WORLD.airDrag;
      p.ox = p.x;
      p.oy = p.y;
      p.x += vx;
      p.y += vy + g;
    }
  }

  // Pull every constraint toward its rest length, several passes so a
  // stack of bodies settles instead of sagging.
  function relax() {
    for (let iter = 0; iter < WORLD.constraintIterations; iter += 1) {
      for (const c of constraints) {
        if (c.dead || c.broken) continue;
        const { a, b } = c;
        if (a.dead || b.dead) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d === 0) continue;
        if (c.type === 'rope' && d <= c.rest) continue; // ropes only pull
        const diff = (d - c.rest) / d;
        const wsum = a.inv + b.inv;
        if (wsum === 0) continue;
        const k = c.stiff * (c.type === 'spring' ? 0.5 : 1);
        const fa = (a.inv / wsum) * diff * k;
        const fb = (b.inv / wsum) * diff * k;
        a.x += dx * fa;
        a.y += dy * fa;
        b.x -= dx * fb;
        b.y -= dy * fb;
      }
    }
  }

  // Measure strain after relaxing; rods past their limit snap. Returns
  // the ones that broke, so the world can spark and float them.
  function breakStrained() {
    const broke = [];
    for (const c of constraints) {
      if (c.dead || c.broken || c.type !== 'rod') continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const d = Math.hypot(dx, dy);
      const strain = c.rest > 0 ? Math.abs(d - c.rest) / c.rest : 0;
      c.strain = strain;
      if (strain > c.breakAt) {
        c.broken = true;
        broke.push(c);
      }
    }
    return broke;
  }

  // Keep points inside the yard: floor, walls, ceiling.
  function hitBounds() {
    for (const p of points) {
      if (p.dead || p.inv === 0) continue;
      if (p.y + p.r > WORLD.groundY) {
        impact = Math.max(impact, p.y + p.r - WORLD.groundY);
        p.y = WORLD.groundY - p.r;
        // Floor friction: drag the old x toward the new x.
        p.ox += (p.x - p.ox) * (1 - WORLD.groundFriction);
      }
      if (p.x - p.r < 0) {
        p.x = p.r;
        p.ox += (p.x - p.ox) * (1 - WORLD.wallFriction);
      } else if (p.x + p.r > WORLD.width) {
        p.x = WORLD.width - p.r;
        p.ox += (p.x - p.ox) * (1 - WORLD.wallFriction);
      }
      if (p.y - p.r < 0) {
        p.y = p.r;
        p.oy = p.y;
      }
    }
  }

  // Push two overlapping circles apart, split by inverse mass.
  function separateCircles(p, q) {
    const minD = p.r + q.r;
    if (minD <= 0) return;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD || d2 === 0) return;
    const d = Math.sqrt(d2);
    const overlap = minD - d;
    impact = Math.max(impact, overlap);
    const push = overlap / d;
    const wsum = p.inv + q.inv;
    if (wsum === 0) return;
    p.x -= dx * push * (p.inv / wsum);
    p.y -= dy * push * (p.inv / wsum);
    q.x += dx * push * (q.inv / wsum);
    q.y += dy * push * (q.inv / wsum);
  }

  // Circle-vs-circle through a hash grid: only neighbours in the 3x3
  // cells around a point can touch it, so a yard full of parts stays
  // near-linear instead of quadratic.
  function hitCircles() {
    grid.clear();
    const live = livePoints();
    for (const p of live) {
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
      let cell = grid.get(key);
      if (!cell) {
        cell = [];
        grid.set(key, cell);
      }
      cell.push(p);
    }
    for (const p of live) {
      const cx = Math.floor(p.x / CELL);
      const cy = Math.floor(p.y / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
          const cell = grid.get(`${gx},${gy}`);
          if (!cell) continue;
          for (const q of cell) {
            if (q === p || q.dead) continue;
            separateCircles(p, q);
          }
        }
      }
    }
  }

  // Push one point out of one solid beam's capsule, and kill the
  // velocity into the beam so resting contact stays stable.
  function pushOutOfBeam(p, c) {
    const ax = c.a.x;
    const ay = c.a.y;
    const abx = c.b.x - ax;
    const aby = c.b.y - ay;
    const len2 = abx * abx + aby * aby;
    if (len2 === 0) return;
    let t = ((p.x - ax) * abx + (p.y - ay) * aby) / len2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + abx * t;
    const cy = ay + aby * t;
    let dx = p.x - cx;
    let dy = p.y - cy;
    const minD = p.r + c.thick;
    const d2 = dx * dx + dy * dy;
    if (d2 >= minD * minD) return;
    const d = Math.sqrt(d2) || 0.001;
    dx /= d;
    dy /= d;
    const push = minD - d;
    impact = Math.max(impact, push);
    p.x += dx * push;
    p.y += dy * push;
    // Resting contact must be stable: take the velocity into the beam
    // out, or the push and the rod solver feed each other and the point
    // launches (a wheel on a ramp hit 1500+ px/s before this fix).
    const vn = (p.x - p.ox) * dx + (p.y - p.oy) * dy;
    if (vn < 0) {
      p.ox += dx * vn;
      p.oy += dy * vn;
    }
  }

  // Point vs capsule (a thick rod): push the point out of the beam so
  // crates and balls can rest on planks. Runs once per substep, after
  // the circles.
  function hitBeams() {
    const solids = constraints.filter((c) => !c.dead && !c.broken && c.thick > 0);
    if (solids.length === 0) return;
    for (const p of points) {
      if (p.dead || p.inv === 0 || p.r <= 0) continue;
      for (const c of solids) pushOutOfBeam(p, c);
    }
  }

  function step(dt, gravity) {
    impact = 0;
    stepPoints(dt, gravity);
    relax();
    hitCircles();
    hitBeams();
    hitBounds();
    return breakStrained();
  }

  // Total kinetic energy, scaled to a score-friendly range.
  function kineticEnergy() {
    let total = 0;
    for (const p of points) {
      if (p.dead || p.inv === 0) continue;
      const vx = (p.x - p.ox) / WORLD.step;
      const vy = (p.y - p.oy) / WORLD.step;
      total += (vx * vx + vy * vy) * (1 / Math.max(p.inv, 0.001)) * 0.0000005;
    }
    return total;
  }

  return {
    points,
    constraints,
    addPoint,
    addConstraint,
    removeConstraint,
    removePoint,
    step,
    kineticEnergy,
    livePoints,
    get impact() {
      return impact;
    },
  };
}
