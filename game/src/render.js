// TUMBLEYARD renderer — one canvas, painted in layers.
//
// The sky, sun, clouds, hills and ground never change, so they are
// painted once onto an offscreen canvas and blitted every frame. On
// top of that go the links, the parts, the pins, the debris, the
// floating texts, the drag ghost and, for the title and pause views,
// a screen of text. Colours come from config.js; nothing here owns
// game state, it only reads what the world hands it.

import { WORLD, COLORS } from './config.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

// Fixed clouds, so the backdrop is identical on every run.
const CLOUDS = [
  { x: 190, y: 118, w: 150, h: 30 },
  { x: 520, y: 72, w: 190, h: 34 },
  { x: 890, y: 158, w: 130, h: 26 },
  { x: 210, y: 240, w: 110, h: 24 },
];

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let width = WORLD.width;
  let height = WORLD.height;
  let backdrop = null;

  function resize(w, h) {
    width = w;
    height = h;
    canvas.width = w;
    canvas.height = h;
    backdrop = null;
  }

  // ---- the static backdrop, cached offscreen ----

  function paintBackdrop() {
    backdrop = document.createElement('canvas');
    backdrop.width = width;
    backdrop.height = height;
    const b = backdrop.getContext('2d');
    const sky = b.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, COLORS.skyTop);
    sky.addColorStop(1, COLORS.skyBottom);
    b.fillStyle = sky;
    b.fillRect(0, 0, width, height);

    // Sun, top right, with a soft halo.
    b.fillStyle = 'rgba(255, 235, 59, 0.35)';
    b.beginPath();
    b.arc(1130, 92, 78, 0, Math.PI * 2);
    b.fill();
    b.fillStyle = '#ffeb3b';
    b.beginPath();
    b.arc(1130, 92, 55, 0, Math.PI * 2);
    b.fill();

    // Clouds: flat white ellipses, slightly transparent.
    b.fillStyle = 'rgba(255, 255, 255, 0.9)';
    for (const c of CLOUDS) {
      b.beginPath();
      b.ellipse(c.x, c.y, c.w / 2, c.h / 2, 0, 0, Math.PI * 2);
      b.fill();
      b.beginPath();
      b.ellipse(c.x + 34, c.y - 12, c.w / 3, c.h / 2, 0, 0, Math.PI * 2);
      b.fill();
    }

    // Two rolling hills behind the yard.
    b.fillStyle = COLORS.hillFar;
    b.beginPath();
    b.moveTo(0, WORLD.groundY);
    b.quadraticCurveTo(320, 560, 640, WORLD.groundY);
    b.quadraticCurveTo(960, 600, width, WORLD.groundY);
    b.lineTo(width, WORLD.groundY);
    b.closePath();
    b.fill();
    b.fillStyle = COLORS.hillNear;
    b.beginPath();
    b.moveTo(0, WORLD.groundY);
    b.quadraticCurveTo(260, 640, 560, WORLD.groundY);
    b.quadraticCurveTo(900, 660, width, WORLD.groundY);
    b.lineTo(width, WORLD.groundY);
    b.closePath();
    b.fill();

    // Ground: brown earth with a green grass strip on top.
    b.fillStyle = COLORS.ground;
    b.fillRect(0, WORLD.groundY, width, height - WORLD.groundY);
    b.fillStyle = COLORS.groundTop;
    b.fillRect(0, WORLD.groundY, width, 16);
    b.fillStyle = 'rgba(0, 0, 0, 0.12)';
    for (let x = 40; x < width; x += 90) {
      b.fillRect(x, WORLD.groundY + 40, 26, 5);
      b.fillRect(x + 44, WORLD.groundY + 58, 20, 5);
    }
  }

  // ---- links: ropes, springs and loose rods ----

  function drawLink(c) {
    const { a, b } = c;
    if (c.type === 'rope') {
      ctx.strokeStyle = COLORS.rope;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      return;
    }
    if (c.type === 'spring') {
      drawSpringCoil(a, b);
      return;
    }
    // A bare rod link (car chassis joints, rope lashings): a thin
    // wooden bar, not a full part.
    ctx.strokeStyle = COLORS.woodDark;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  function drawSpringCoil(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len < 4) return;
    const nx = -dy / len;
    const ny = dx / len;
    const coils = 7;
    ctx.strokeStyle = COLORS.spring;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    for (let i = 1; i < coils; i += 1) {
      const t = i / coils;
      const off = i % 2 === 0 ? 9 : -9;
      ctx.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // ---- parts ----

  // A beam is drawn link by link: a snapped link leaves a gap, so a
  // broken plank reads as broken instead of stretching like rubber.
  function drawPlank(part) {
    const thick = part.thick ?? 10;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    let drawn = 0;
    for (const c of part.links) {
      if (!c.alive || c.type !== 'rod') continue;
      drawn += 1;
      drawBeam(c.a, c.b, thick, COLORS.woodDark, COLORS.wood, COLORS.woodLight);
      // A beam close to snapping glows red along its length.
      const danger = c.strain / Math.max(0.05, c.breakAt);
      if (danger >= 0.55) {
        ctx.strokeStyle = `rgba(239, 83, 80, ${Math.min(0.9, danger - 0.4)})`;
        ctx.lineWidth = thick;
        ctx.beginPath();
        ctx.moveTo(c.a.x, c.a.y);
        ctx.lineTo(c.b.x, c.b.y);
        ctx.stroke();
      }
    }
    if (drawn === 0) drawDebrisDots(part.pts, COLORS.wood);
  }

  // One wooden beam between two points: dark outline, wood body, a
  // lighter top edge for a hint of depth.
  function drawBeam(a, b, thick, dark, body, light) {
    ctx.strokeStyle = dark;
    ctx.lineWidth = thick + 3;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = body;
    ctx.lineWidth = thick;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = light;
    ctx.lineWidth = Math.max(2, thick / 3);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - thick / 4);
    ctx.lineTo(b.x, b.y - thick / 4);
    ctx.stroke();
  }

  // The scattered points of a part whose links are all gone: small
  // dots, so a shattered beam still leaves visible debris.
  function drawDebrisDots(pts, color) {
    ctx.fillStyle = color;
    for (const p of pts) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawBox(part) {
    const [tl, tr, br, bl] = part.pts;
    const edges = part.links.filter((c) => c.alive && c.thick > 0);
    if (edges.length >= 3) {
      // Whole crate (or one edge short of it): filled face with
      // crossed planks. The corners are still held by the rest.
      ctx.fillStyle = part.color ?? COLORS.crate;
      ctx.strokeStyle = COLORS.crateDark;
      ctx.lineWidth = 3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(tr.x, tr.y);
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = COLORS.crateDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tl.x, tl.y);
      ctx.lineTo(br.x, br.y);
      ctx.moveTo(tr.x, tr.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.stroke();
      return;
    }
    // Damaged crate: draw whatever beams are left, diagonals as thin
    // lines, and dots where the corners scattered to.
    for (const c of part.links) {
      if (!c.alive) continue;
      if (c.thick > 0) {
        drawBeam(c.a, c.b, 7, COLORS.crateDark, part.color ?? COLORS.crate, COLORS.woodLight);
      } else {
        ctx.strokeStyle = COLORS.crateDark;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(c.a.x, c.a.y);
        ctx.lineTo(c.b.x, c.b.y);
        ctx.stroke();
      }
    }
    if (edges.length === 0) drawDebrisDots(part.pts, part.color ?? COLORS.crate);
  }

  function drawBall(part) {
    const p = part.pts[0];
    const r = part.radius ?? 18;
    ctx.fillStyle = part.color ?? COLORS.ball[0];
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(38, 50, 56, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.beginPath();
    ctx.arc(p.x - r * 0.32, p.y - r * 0.36, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawWheel(part) {
    const p = part.pts[0];
    const r = part.radius ?? 24;
    ctx.fillStyle = COLORS.wheel;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Hub and four spokes.
    ctx.strokeStyle = COLORS.wheelHub;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 4; i += 1) {
      const a = (i * Math.PI) / 2 + 0.6;
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(a) * (r - 3), p.y + Math.sin(a) * (r - 3));
    }
    ctx.stroke();
    ctx.fillStyle = COLORS.wheelHub;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawRope(part) {
    ctx.strokeStyle = COLORS.rope;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(part.pts[0].x, part.pts[0].y);
    for (let i = 1; i < part.pts.length; i += 1) {
      ctx.lineTo(part.pts[i].x, part.pts[i].y);
    }
    ctx.stroke();
  }

  function drawPart(part) {
    if (part.kind === 'plank') drawPlank(part);
    else if (part.kind === 'box') drawBox(part);
    else if (part.kind === 'ball') drawBall(part);
    else if (part.kind === 'wheel') drawWheel(part);
    else if (part.kind === 'rope') drawRope(part);
    else if (part.kind === 'spring') {
      if (part.pts.length >= 2) drawSpringCoil(part.pts[0], part.pts[1]);
    }
  }

  // ---- overlays: pins, debris, texts, ghost, view screens ----

  function drawPins(world) {
    for (const p of world.physics.points) {
      if (p.dead || !p.pinned) continue;
      ctx.fillStyle = COLORS.pin;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawParticles(world) {
    for (const pt of world.particles) {
      const alpha = Math.max(0, 1 - pt.age / pt.life);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats(world) {
    for (const f of world.floats) {
      if (f.big) {
        ctx.font = `700 30px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
        ctx.fillText(f.text, f.x, f.y - f.age * 6);
        continue;
      }
      const alpha = Math.max(0, 1 - f.age / f.life);
      ctx.globalAlpha = alpha;
      ctx.font = `800 26px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(38, 50, 56, 0.65)';
      ctx.strokeText(f.text, f.x, f.y - f.age * 34);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - f.age * 34);
      ctx.globalAlpha = 1;
    }
  }

  function drawGhost(ghost) {
    if (!ghost || !ghost.active) return;
    ctx.save();
    ctx.setLineDash([10, 8]);
    ctx.strokeStyle = '#263238';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ghost.x1, ghost.y1);
    ctx.lineTo(ghost.x2, ghost.y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#263238';
    ctx.beginPath();
    ctx.arc(ghost.x2, ghost.y2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawTitleScreen() {
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(38, 50, 56, 0.9)';
    ctx.font = `800 64px ${FONT}`;
    ctx.fillText('TUMBLEYARD', width / 2, 300);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText('Build it tall... then BOMB it!', width / 2, 356);
    ctx.font = `600 20px ${FONT}`;
    ctx.fillText('Click anywhere to start', width / 2, 398);
  }

  function drawPausedScreen() {
    ctx.fillStyle = 'rgba(38, 50, 56, 0.35)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `800 52px ${FONT}`;
    ctx.fillText('PAUSED', width / 2, height / 2);
  }

  // ---- the frame ----

  function draw(world, view, ghost) {
    if (!backdrop) paintBackdrop();
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(backdrop, 0, 0);
    if (world.shake > 0.3) {
      const mag = Math.min(10, world.shake);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }
    // Loose links first so parts paint over them.
    for (const c of world.physics.constraints) {
      if (!c.alive || c.owner) continue;
      drawLink(c);
    }
    for (const part of world.liveParts()) drawPart(part);
    drawPins(world);
    drawParticles(world);
    drawFloats(world);
    drawGhost(ghost);
    if (view === 'title') drawTitleScreen();
    if (view === 'paused') drawPausedScreen();
    ctx.restore();
  }

  return { resize, draw };
}
