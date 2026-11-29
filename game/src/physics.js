// TUMBLEYARD physics core — a tiny Verlet engine written from scratch.
//
// A point remembers where it is and where it was a step ago; the gap
// between the two is its velocity, so nothing stores speed separately.
// Distance links pull pairs of points back to their rest length, and
// collisions keep points out of the floor, the walls, each other and
// the solid beams. Everything the game simulates passes through the
// engine object returned by createEngine; the world module owns the
// parts, the score and the presets, and this file owns the numbers.

const CELL = 64; // spatial hash cell, in pixels
const MIN_CIRCLE_RADIUS = 6; // smaller points never circle-collide

// One simulated mass. ox/oy is the previous position, so velocity is
// simply (x - ox, y - oy) per step. radius drives circle collisions;
// pinned points never move and count as infinitely heavy.
export function createPoint(x, y, ox, oy, radius = 2) {
  return {
    x,
    y,
    ox,
    oy,
    radius,
    pinned: false,
    dead: false,
  };
}

// One distance link between two points. `type` picks the behaviour:
// rod pulls and pushes, rope only pulls when taut, spring eases toward
// its rest length instead of snapping there. `thick` above zero makes
// the link a solid capsule other points can rest on. `breakAt` is the
// fractional stretch that snaps the link; Infinity never snaps.
export function createConstraint(a, b, type, opts = {}) {
  const rest = opts.rest ?? Math.hypot(b.x - a.x, b.y - a.y);
  return {
    a,
    b,
    type,
    rest,
    stiff: opts.stiff ?? 1,
    breakAt: opts.breakAt ?? Infinity,
    thick: opts.thick ?? 0,
    alive: true,
    strain: 0,
    owner: opts.owner ?? null,
  };
}

export function createEngine() {
  const points = [];
  const constraints = [];

  function addPoint(p) {
    points.push(p);
    return p;
  }

  function addConstraint(c) {
    constraints.push(c);
    return c;
  }

  function removeConstraint(c) {
    c.alive = false;
    const at = constraints.indexOf(c);
    if (at !== -1) constraints.splice(at, 1);
  }

  function removePoint(p) {
    p.dead = true;
    const at = points.indexOf(p);
    if (at !== -1) points.splice(at, 1);
    for (let i = constraints.length - 1; i >= 0; i -= 1) {
      const c = constraints[i];
      if (c.a === p || c.b === p) constraints.splice(i, 1);
    }
  }

  // Move every free point one step: keep most of its velocity, add
  // gravity, and remember where it came from for the next step.
  function integrate(dt, gravity, drag) {
    const pull = gravity * dt * dt;
    for (const p of points) {
      if (p.pinned || p.dead) continue;
      const vx = (p.x - p.ox) * drag;
      const vy = (p.y - p.oy) * drag;
      p.ox = p.x;
      p.oy = p.y;
      p.x += vx;
      p.y += vy + pull;
    }
  }

  // Measure how stretched each live link is; snap the ones past their
  // limit and hand them back so the world can score the break.
  function snapOverstressed() {
    const snapped = [];
    for (const c of constraints) {
      if (!c.alive) continue;
      const dx = c.b.x - c.a.x;
      const dy = c.b.y - c.a.y;
      const dist = Math.hypot(dx, dy);
      const stretch = (dist - c.rest) / c.rest;
      c.strain = stretch;
      // Tension only: a link snaps when pulled too far. Compression
      // is left to the relaxation passes to push back out.
      if (stretch > c.breakAt) {
        c.alive = false;
        snapped.push(c);
      }
    }
    for (const c of snapped) {
      const at = constraints.indexOf(c);
      if (at !== -1) constraints.splice(at, 1);
    }
    return snapped;
  }

  // One relaxation pass over every live link. Ropes stay slack until
  // pulled taut; rods and springs ease toward rest length, split
  // between the two ends by how heavy each end is (pinned = immovable).
  function relaxOnce() {
    for (const c of constraints) {
      if (!c.alive) continue;
      const { a, b } = c;
      if (a.dead || b.dead) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist === 0) continue;
      const delta = dist - c.rest;
      if (c.type === 'rope' && delta <= 0) continue;
      const wa = a.pinned ? 0 : 1;
      const wb = b.pinned ? 0 : 1;
      const total = wa + wb;
      if (total === 0) continue;
      const scale = (delta / dist) * c.stiff;
      a.x += dx * scale * (wa / total);
      a.y += dy * scale * (wa / total);
      b.x -= dx * scale * (wb / total);
      b.y -= dy * scale * (wb / total);
    }
  }

  // Push a point out of the floor or a wall, kill the velocity that
  // drove it in, and drag its sideways slide with friction so things
  // come to rest instead of jittering forever. The config friction
  // is per frame, so each 1/120 s substep only takes a slice of it —
  // a rolling ball still rolls a fair way before it stops.
  function collideBounds(p, groundY, width, friction) {
    const r = p.radius;
    const grip = 1 - (1 - friction) * 0.15;
    if (p.y + r > groundY) {
      p.y = groundY - r;
      const vy = p.y - p.oy;
      if (vy > 0) p.oy = p.y;
      const vx = p.x - p.ox;
      p.ox = p.x - vx * grip;
    }
    if (p.x - r < 0) {
      p.x = r;
      if (p.x - p.ox < 0) p.ox = p.x;
    } else if (p.x + r > width) {
      p.x = width - r;
      if (p.x - p.ox > 0) p.ox = p.x;
    }
  }

  // Circle-vs-circle through a hash grid: each point only checks the
  // points in its own and neighbouring cells, so a crowded yard stays
  // near-linear instead of quadratic. Pairs are handled once, using
  // each point's index in the engine list to tell them apart.
  function collideCircles(dt) {
    let hardest = 0;
    const grid = new Map();
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.dead || p.radius < MIN_CIRCLE_RADIUS) continue;
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`;
      let cell = grid.get(key);
      if (!cell) {
        cell = [];
        grid.set(key, cell);
      }
      cell.push(i);
    }
    for (let i = 0; i < points.length; i += 1) {
      const p = points[i];
      if (p.dead || p.radius < MIN_CIRCLE_RADIUS) continue;
      const cx = Math.floor(p.x / CELL);
      const cy = Math.floor(p.y / CELL);
      for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
        for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
          const cell = grid.get(`${gx},${gy}`);
          if (!cell) continue;
          for (const j of cell) {
            if (j <= i) continue;
            const q = points[j];
            if (q.dead) continue;
            const dx = q.x - p.x;
            const dy = q.y - p.y;
            const reach = p.radius + q.radius;
            const distSq = dx * dx + dy * dy;
            if (distSq >= reach * reach) continue;
            let dist = Math.sqrt(distSq);
            let nx;
            let ny;
            if (dist < 0.0001) {
              // Exactly on top of each other: split along the line
              // the pair arrived on, or leave them this step.
              const rx = p.ox - q.ox;
              const ry = p.oy - q.oy;
              const rl = Math.hypot(rx, ry);
              if (rl < 0.001) continue;
              nx = rx / rl;
              ny = ry / rl;
              dist = 0.0001;
            } else {
              nx = dx / dist;
              ny = dy / dist;
            }
            const overlap = reach - dist;
            const wp = p.pinned ? 0 : 1;
            const wq = q.pinned ? 0 : 1;
            const total = wp + wq;
            if (total === 0) continue;
            // How fast the pair was closing, in px/s, for the thud.
            const rvx = (q.x - q.ox) - (p.x - p.ox);
            const rvy = (q.y - q.oy) - (p.y - p.oy);
            const closing = -(rvx * nx + rvy * ny) / dt;
            if (closing > hardest) hardest = closing;
            p.x -= nx * overlap * (wp / total);
            p.y -= ny * overlap * (wp / total);
            q.x += nx * overlap * (wq / total);
            q.y += ny * overlap * (wq / total);
          }
        }
      }
    }
    return hardest;
  }

  // Point-vs-capsule: a point that sinks into a thick rod is pushed
  // back out along the surface normal, and the part of its velocity
  // pointing into the beam is removed — that is what lets a wheel sit
  // still on a ramp instead of sliding off or launching itself. The
  // push is shared with the beam's ends, so a ball that hits a crate
  // shoves the crate instead of just bouncing off it.
  function collideBeams(dt) {
    let hardest = 0;
    for (const c of constraints) {
      if (!c.alive || c.thick <= 0) continue;
      const half = c.thick / 2;
      const ax = c.a.x;
      const ay = c.a.y;
      const segX = c.b.x - ax;
      const segY = c.b.y - ay;
      const segLenSq = segX * segX + segY * segY;
      if (segLenSq === 0) continue;
      for (const p of points) {
        if (p.dead || p === c.a || p === c.b) continue;
        let t = ((p.x - ax) * segX + (p.y - ay) * segY) / segLenSq;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ax + segX * t;
        const qy = ay + segY * t;
        let nx = p.x - qx;
        let ny = p.y - qy;
        const reach = p.radius + half;
        const distSq = nx * nx + ny * ny;
        if (distSq >= reach * reach) continue;
        let dist = Math.sqrt(distSq);
        if (dist < 0.0001) {
          // Dead on the beam line: push back along the way the point
          // arrived, so a crate corner landing on an edge is pushed
          // up, not sideways. Perfectly still: leave it this step.
          const rx = p.ox - qx;
          const ry = p.oy - qy;
          const rl = Math.hypot(rx, ry);
          if (rl < 0.001) continue;
          nx = rx / rl;
          ny = ry / rl;
          dist = 0.0001;
        } else {
          nx /= dist;
          ny /= dist;
        }
        const push = reach - dist;
        const vx = p.x - p.ox;
        const vy = p.y - p.oy;
        const into = vx * nx + vy * ny;
        if (-into / dt > hardest) hardest = -into / dt;
        // Split the push: the point, and each beam end by its lever
        // arm along the segment. Pinned ends take nothing.
        const wp = p.pinned ? 0 : 1;
        const wa = c.a.pinned ? 0 : 1 - t;
        const wb = c.b.pinned ? 0 : t;
        const total = wp + wa + wb;
        if (total === 0) continue;
        p.x += nx * push * (wp / total);
        p.y += ny * push * (wp / total);
        c.a.x -= nx * push * (wa / total);
        c.a.y -= ny * push * (wa / total);
        c.b.x -= nx * push * (wb / total);
        c.b.y -= ny * push * (wb / total);
        if (into < 0 && !p.pinned) {
          // Strip the into-surface velocity, keep the slide (damped).
          const tx = vx - into * nx;
          const ty = vy - into * ny;
          p.ox = p.x - tx * 0.985;
          p.oy = p.y - ty * 0.985;
        }
        // A real hit hands part of its speed to the beam: that is
        // what lets a falling domino shove the next one over. Resting
        // contact (a fraction of a pixel per step) hands over nothing.
        const removed = -into;
        const armSum = wa + wb;
        if (removed > 0.5 && armSum > 0) {
          const share = 0.8 * removed;
          c.a.ox += nx * share * (wa / armSum);
          c.a.oy += ny * share * (wa / armSum);
          c.b.ox += nx * share * (wb / armSum);
          c.b.oy += ny * share * (wb / armSum);
        }
      }
    }
    return hardest;
  }

  // One fixed step of the whole simulation. Returns the hardest hit
  // this step (px/s, for the thud sound) and the links that snapped.
  function step(dt, gravity, bounds, iterations) {
    const drag = bounds.airDrag ?? 0.998;
    integrate(dt, gravity, drag);
    const snapped = snapOverstressed();
    for (let i = 0; i < iterations; i += 1) relaxOnce();
    for (const p of points) {
      if (p.dead) continue;
      collideBounds(p, bounds.groundY, bounds.width, bounds.groundFriction);
    }
    const circleHit = collideCircles(dt);
    const beamHit = collideBeams(dt);
    for (let i = 0; i < 2; i += 1) relaxOnce();
    return { impact: Math.max(circleHit, beamHit), snapped };
  }

  return {
    points,
    constraints,
    addPoint,
    addConstraint,
    removeConstraint,
    removePoint,
    step,
  };
}
