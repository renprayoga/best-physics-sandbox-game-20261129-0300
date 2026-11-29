// TUMBLEYARD renderer — one canvas, layered drawing. The sky, hills and
// ground are painted once to an offscreen canvas and reused; only the
// parts, particles and floating text move every frame. A rod under strain
// glows red before it snaps.
import { WORLD, COLORS } from './config.js';

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let bg = null;
  let bgW = 0;
  let bgH = 0;

  function resize(w, h) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bg = null;
    bgW = w;
    bgH = h;
  }

  // The static scenery: sky gradient, sun, clouds, two hill ridges, ground.
  function paintScenery(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.round(w);
    c.height = Math.round(h);
    const g = c.getContext('2d');
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, COLORS.skyTop);
    sky.addColorStop(0.65, COLORS.skyBottom);
    sky.addColorStop(1, '#fff8e1');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    // Sun + soft clouds.
    g.fillStyle = '#fff59d';
    g.beginPath();
    g.arc(w - 150, 110, 46, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [cx, cy, s] of [[220, 120, 1], [520, 80, 0.7], [880, 160, 0.85], [150, 240, 0.6]]) {
      g.beginPath();
      g.ellipse(cx, cy, 70 * s, 22 * s, 0, 0, Math.PI * 2);
      g.ellipse(cx + 40 * s, cy + 8, 46 * s, 16 * s, 0, 0, Math.PI * 2);
      g.fill();
    }
    // Hills, far then near.
    g.fillStyle = COLORS.hillFar;
    g.beginPath();
    g.moveTo(0, WORLD.groundY);
    g.quadraticCurveTo(w * 0.25, WORLD.groundY - 150, w * 0.55, WORLD.groundY);
    g.quadraticCurveTo(w * 0.8, WORLD.groundY - 110, w, WORLD.groundY);
    g.closePath();
    g.fill();
    g.fillStyle = COLORS.hillNear;
    g.beginPath();
    g.moveTo(0, WORLD.groundY);
    g.quadraticCurveTo(w * 0.3, WORLD.groundY - 70, w * 0.6, WORLD.groundY);
    g.quadraticCurveTo(w * 0.85, WORLD.groundY - 50, w, WORLD.groundY);
    g.closePath();
    g.fill();
    // Ground with a grassy top and a few dirt specks.
    g.fillStyle = COLORS.ground;
    g.fillRect(0, WORLD.groundY, w, h - WORLD.groundY);
    g.fillStyle = COLORS.groundTop;
    g.fillRect(0, WORLD.groundY, w, 10);
    g.fillStyle = 'rgba(0,0,0,0.08)';
    for (let x = 24; x < w; x += 90) {
      g.fillRect(x, WORLD.groundY + 22, 34, 5);
      g.fillRect(x + 40, WORLD.groundY + 48, 22, 5);
    }
    return c;
  }

  function beam(g, a, b, thick, color, strain, broken) {
    if (broken) {
      // A snapped beam is debris, not a beam: two wood chips at the ends.
      g.save();
      g.fillStyle = color;
      g.strokeStyle = COLORS.woodDark;
      g.lineWidth = 2;
      for (const p of [a, b]) {
        g.beginPath();
        g.arc(p.x, p.y, 6, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.restore();
      return;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    const w = thick * 2;
    g.save();
    g.translate(a.x, a.y);
    g.rotate(Math.atan2(dy, dx));
    g.fillStyle = color;
    g.strokeStyle = COLORS.woodDark;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(0, -w / 2, len, w, w / 2);
    g.fill();
    g.stroke();
    // Wood grain.
    g.strokeStyle = 'rgba(160,106,46,0.7)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(6, -w / 4);
    g.lineTo(len - 6, -w / 4);
    g.moveTo(6, w / 4);
    g.lineTo(len - 6, w / 4);
    g.stroke();
    // Bolt heads at both ends.
    g.fillStyle = COLORS.woodDark;
    g.beginPath();
    g.arc(7, 0, 2.5, 0, Math.PI * 2);
    g.arc(len - 7, 0, 2.5, 0, Math.PI * 2);
    g.fill();
    g.restore();
    if (strain > 0.18) {
      // A stressed beam glows: the warning before it snaps.
      g.save();
      g.globalAlpha = Math.min(0.85, strain * 2);
      g.strokeStyle = '#ff5252';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
      g.restore();
    }
  }

  function crate(g, part) {
    // A crate whose joints snapped is four corner chips, not a giant quad
    // stretched between scattered points.
    if (part.cons.some((c) => c.broken)) {
      g.save();
      g.fillStyle = part.color;
      g.strokeStyle = COLORS.crateDark;
      g.lineWidth = 2;
      for (const p of part.pts) {
        g.beginPath();
        g.arc(p.x, p.y, 7, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
      g.restore();
      return;
    }
    const [a, b, c, d] = part.pts;
    g.save();
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineTo(c.x, c.y);
    g.lineTo(d.x, d.y);
    g.closePath();
    g.fillStyle = part.color;
    g.fill();
    g.strokeStyle = COLORS.crateDark;
    g.lineWidth = 2.5;
    g.stroke();
    // Cross-bracing.
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(c.x, c.y);
    g.moveTo(b.x, b.y);
    g.lineTo(d.x, d.y);
    g.stroke();
    g.restore();
  }

  function orb(g, part) {
    const p = part.pts[0];
    const grad = g.createRadialGradient(p.x - p.r * 0.35, p.y - p.r * 0.4, p.r * 0.15, p.x, p.y, p.r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.25, part.color);
    grad.addColorStop(1, '#00000033');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = 2;
    g.stroke();
  }

  function tyre(g, part) {
    const p = part.pts[0];
    g.save();
    g.fillStyle = part.color;
    g.beginPath();
    g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#263238';
    g.lineWidth = 3;
    g.stroke();
    // Spokes rotate with the wheel's spin.
    g.strokeStyle = COLORS.wheelHub;
    g.lineWidth = 3;
    for (let i = 0; i < 4; i += 1) {
      const a = (part.spin || 0) + (i * Math.PI) / 2;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x + Math.cos(a) * (p.r - 3), p.y + Math.sin(a) * (p.r - 3));
      g.stroke();
    }
    g.fillStyle = COLORS.wheelHub;
    g.beginPath();
    g.arc(p.x, p.y, 6, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function cord(g, part) {
    g.save();
    g.strokeStyle = part.color;
    g.lineWidth = 3;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(part.pts[0].x, part.pts[0].y);
    for (let i = 1; i < part.pts.length; i += 1) g.lineTo(part.pts[i].x, part.pts[i].y);
    g.stroke();
    g.restore();
  }

  function coil(g, part) {
    const a = part.pts[0];
    const b = part.pts[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    g.save();
    g.strokeStyle = part.color;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(a.x, a.y);
    const coils = 7;
    for (let i = 1; i < coils; i += 1) {
      const t = i / coils;
      const off = (i % 2 === 0 ? -1 : 1) * 9;
      g.lineTo(a.x + dx * t + nx * off, a.y + dy * t + ny * off);
    }
    g.lineTo(b.x, b.y);
    g.stroke();
    g.fillStyle = '#546e7a';
    g.beginPath();
    g.arc(a.x, a.y, 5, 0, Math.PI * 2);
    g.arc(b.x, b.y, 5, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawPart(g, part) {
    if (part.kind === 'rope') cord(g, part);
    else if (part.kind === 'spring') coil(g, part);
    else if (part.kind === 'plank') {
      const c = part.cons[0];
      beam(g, part.pts[0], part.pts[1], part.thick, part.color, c && !c.broken ? c.strain : 0, !!(c && c.broken));
      // Axle struts: extra rods (e.g. wheel links on the car) are drawn so
      // the vehicle reads as one machine, not floating parts.
      if (part.cons.length > 1) {
        g.save();
        g.strokeStyle = '#37474f';
        g.lineWidth = 3;
        for (let i = 1; i < part.cons.length; i += 1) {
          const link = part.cons[i];
          if (link.broken || link.dead) continue;
          g.beginPath();
          g.moveTo(link.a.x, link.a.y);
          g.lineTo(link.b.x, link.b.y);
          g.stroke();
        }
        g.restore();
      }
    } else if (part.kind === 'box') crate(g, part);
    else if (part.kind === 'ball') orb(g, part);
    else if (part.kind === 'wheel') tyre(g, part);
    else if (part.kind === 'pin') {
      const p = part.pts[0];
      g.save();
      g.fillStyle = part.color;
      g.beginPath();
      g.arc(p.x, p.y, 7, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.stroke();
      g.restore();
    }
  }

  function overlay(g, w, h, lines) {
    g.save();
    g.fillStyle = 'rgba(20,40,60,0.45)';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    for (const [text, size, y, weight] of lines) {
      g.font = `${weight} ${size}px system-ui, sans-serif`;
      g.fillText(text, w / 2, y);
    }
    g.restore();
  }

  function draw(world, view, ghost) {
    const w = bgW;
    const h = bgH;
    if (!bg) bg = paintScenery(w, h);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    if (world.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake);
    }
    ctx.drawImage(bg, 0, 0, w, h);
    // Soft shadows under every part.
    ctx.fillStyle = 'rgba(0,0,0,0.10)';
    for (const part of world.liveParts()) {
      for (const p of part.pts) {
        ctx.beginPath();
        ctx.ellipse(p.x, WORLD.groundY + 4, p.r + 6, 4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Ropes and springs first, then the solid parts.
    for (const part of world.liveParts()) drawPart(ctx, part);
    // Particles.
    for (const pt of world.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    // Floating texts.
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = 'bold 20px system-ui, sans-serif';
    for (const f of world.floats) {
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.lineWidth = 4;
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
    // Drag ghost preview (a plank / rope / spring being placed).
    if (ghost && ghost.active) {
      ctx.save();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(38,50,56,0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ghost.x1, ghost.y1);
      ctx.lineTo(ghost.x2, ghost.y2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(38,50,56,0.8)';
      ctx.beginPath();
      ctx.arc(ghost.x1, ghost.y1, 5, 0, Math.PI * 2);
      ctx.arc(ghost.x2, ghost.y2, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    if (view === 'title') {
      ctx.save();
      ctx.fillStyle = 'rgba(20,40,60,0.45)';
      ctx.fillRect(0, 0, w, h);
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = '900 84px system-ui, sans-serif';
      ctx.strokeStyle = 'rgba(0,0,0,0.35)';
      ctx.lineWidth = 8;
      ctx.strokeText('TUMBLEYARD', w / 2, 250);
      ctx.fillText('TUMBLEYARD', w / 2, 250);
      ctx.font = '600 26px system-ui, sans-serif';
      ctx.fillText('Build it. Break it. Watch it tumble.', w / 2, 300);
      ctx.font = '500 20px system-ui, sans-serif';
      ctx.fillStyle = '#ffe082';
      ctx.fillText('Click a tool on the left, drag on the yard — or press a preset below', w / 2, 350);
      ctx.fillStyle = '#fff';
      ctx.fillText('Click anywhere to start playing', w / 2, 410);
      ctx.restore();
    }
    if (view === 'paused') {
      overlay(ctx, w, h, [
        ['PAUSED', 56, h / 2, 900],
        ['Press Space to resume', 22, h / 2 + 40, 500],
      ]);
    }
    ctx.restore();
  }

  return { draw, resize };
}
