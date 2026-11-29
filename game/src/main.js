// TUMBLEYARD boot + game loop. Input is read every frame, the world
// advances in fixed 1/120 s substeps, and the renderer paints what is
// there. The game moves between three views: title, play and paused.
//
// ?seed=N fixes the random stream. ?shot=cover|collapse|vehicle|build
// stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
//
// Challenge (button or T): a tower is built and the clock runs 30 s —
// knock down as much chaos as you can before it hits zero.
import { WORLD, TOOL_DEFS, PRESET_DEFS } from './config.js';
import { createRandom } from './random.js';
import { createWorld } from './world.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot, buildGhost } from './shots.js';
import { createPoint, createConstraint } from './physics.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);
const rng = createRandom(seed);

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const world = createWorld(rng);
const renderer = createRenderer(canvas);
const audio = createAudio();
renderer.resize(WORLD.width, WORLD.height);

const BEST_KEY = 'tumbleyard-best-chaos';
const CHALLENGE_SECONDS = 30;

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score lasts this visit only.
  }
}

// ---- shot mode: stage, paint twice, signal readiness ----
if (shot) {
  const view = stageShot(shot, world);
  const ghost = shot === 'build' ? buildGhost() : null;
  // The HUD is only updated by the game loop, which does not run in shot
  // mode — fill the stats from the staged world so the screenshots show
  // real numbers, and highlight the Grab tool like the live game does.
  fillShotHud();
  document.querySelector('[data-tool="grab"]').classList.add('active');
  let painted = 0;
  function paint() {
    renderer.draw(world, view, ghost);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
} else {
  runGame();
}

function fillShotHud() {
  const set = (id, value) => {
    document.getElementById(id).textContent = String(value);
  };
  set('stat-parts', world.liveParts().length);
  set('stat-chaos', world.chaos);
  set('stat-broken', world.broken);
  set('stat-best', Math.max(readBest(), world.chaos));
}

function runGame() {
  const input = createInput(canvas);
  const mousePoint = world.physics.addPoint(createPoint(-100, -100, 0, 0));
  let grabConstraint = null;
  let grabbed = null;

  let view = 'title';
  let tool = 'grab';
  let paused = false;
  let slowMo = false;
  let moon = false;
  let best = readBest();
  let dragStart = null;
  let ghost = null;
  let accumulator = 0;
  let last = performance.now();
  let lastThud = 0;

  // Challenge state: a timed demolition run.
  const challenge = { active: false, left: 0, startChaos: 0 };

  const $ = (id) => document.getElementById(id);
  const statParts = $('stat-parts');
  const statChaos = $('stat-chaos');
  const statBest = $('stat-best');
  const statBroken = $('stat-broken');
  const statTime = $('stat-time');

  function announce(message) {
    statusEl.textContent = message;
  }

  function selectTool(id) {
    tool = id;
    for (const el of document.querySelectorAll('[data-tool]')) {
      el.classList.toggle('active', el.dataset.tool === id);
    }
    const def = TOOL_DEFS.find((t) => t.id === id);
    $('hint').textContent = def ? `${def.label} — ${def.hint}` : '';
    audio.click();
  }

  for (const el of document.querySelectorAll('[data-tool]')) {
    el.addEventListener('click', () => {
      audio.unlock();
      selectTool(el.dataset.tool);
    });
  }
  for (const el of document.querySelectorAll('[data-preset]')) {
    el.addEventListener('click', () => {
      audio.unlock();
      if (view === 'title') view = 'play';
      world.runPreset(el.dataset.preset);
      audio.pop();
      announce(`Preset ${el.dataset.preset} built.`);
    });
  }

  function startChallenge() {
    if (view === 'title') view = 'play';
    paused = false;
    $('btn-pause').textContent = 'Pause';
    world.reset();
    world.runPreset('tower');
    challenge.active = true;
    challenge.left = CHALLENGE_SECONDS;
    challenge.startChaos = world.chaos;
    announce(`Challenge: knock the tower down in ${CHALLENGE_SECONDS} seconds!`);
    audio.pop();
  }

  function endChallenge() {
    challenge.active = false;
    statTime.textContent = '–';
    const earned = world.chaos - challenge.startChaos;
    const msg = `Challenge over — ${earned} chaos in ${CHALLENGE_SECONDS} seconds!`;
    world.addFloat(WORLD.width / 2, 300, msg, '#ffe082');
    announce(msg);
  }

  $('btn-challenge').addEventListener('click', () => {
    audio.unlock();
    startChallenge();
  });
  $('btn-pause').addEventListener('click', () => {
    paused = !paused;
    $('btn-pause').textContent = paused ? 'Resume' : 'Pause';
    announce(paused ? 'Paused.' : 'Playing.');
  });
  $('btn-slow').addEventListener('click', () => {
    slowMo = !slowMo;
    $('btn-slow').classList.toggle('active', slowMo);
  });
  $('btn-moon').addEventListener('click', () => {
    moon = !moon;
    world.gravity = moon ? WORLD.moonGravity : WORLD.gravity;
    $('btn-moon').classList.toggle('active', moon);
    announce(moon ? 'Moon gravity on.' : 'Earth gravity on.');
  });
  $('btn-clear').addEventListener('click', () => {
    world.reset();
    challenge.active = false;
    statTime.textContent = '–';
    announce('Yard cleared.');
  });
  $('btn-sound').addEventListener('click', () => {
    const on = audio.toggle();
    $('btn-sound').textContent = on ? 'Sound: on' : 'Sound: off';
  });
  $('btn-help').addEventListener('click', () => {
    $('help').classList.toggle('open');
  });
  $('help-close').addEventListener('click', () => {
    $('help').classList.remove('open');
  });

  function endGrab() {
    if (grabConstraint) {
      world.physics.removeConstraint(grabConstraint);
      grabConstraint = null;
    }
    grabbed = null;
  }

  function pointerPos() {
    // input.state is already in canvas CSS pixels; map to the 1280x800 world.
    const rect = canvas.getBoundingClientRect();
    return {
      x: (input.state.x / rect.width) * WORLD.width,
      y: (input.state.y / rect.height) * WORLD.height,
    };
  }

  // Click tools: one handler per tool id, called with world coordinates.
  const clickTools = {
    ball(x, y) {
      world.addBall(x, y, 14 + rng() * 12);
      audio.pop();
    },
    wheel(x, y) {
      world.addWheel(x, y, 22 + rng() * 8);
      audio.pop();
    },
    box(x, y) {
      world.addBox(x, y, 50 + rng() * 14, 50 + rng() * 14);
      audio.pop();
    },
    bomb(x, y) {
      world.explode(x, y);
      audio.boom();
    },
    erase(x, y) {
      world.eraseAt(x, y);
    },
    pin(x, y) {
      const p = world.nearestPoint(x, y, 60);
      if (p && !p.pinned) {
        world.pinPoint(p);
        audio.click();
      }
    },
  };

  function onPointerDown() {
    audio.unlock();
    if (view === 'title') {
      view = 'play';
      announce('Playing. Build something, then break it.');
      return;
    }
    const { x, y } = pointerPos();
    if (tool === 'grab') {
      const p = world.nearestPoint(x, y);
      if (p) {
        grabbed = p;
        mousePoint.x = x;
        mousePoint.y = y;
        mousePoint.ox = x;
        mousePoint.oy = y;
        grabConstraint = world.physics.addConstraint(
          createConstraint(mousePoint, p, 'rod', { rest: Math.hypot(p.x - x, p.y - y), stiff: 0.6, breakAt: Infinity }),
        );
      }
      return;
    }
    const handler = clickTools[tool];
    if (handler) {
      handler(x, y);
      return;
    }
    // Drag tools: plank, rope, spring.
    dragStart = { x, y };
    ghost = { active: true, x1: x, y1: y, x2: x, y2: y };
  }

  function onPointerMove() {
    const { x, y } = pointerPos();
    if (grabbed && grabConstraint) {
      mousePoint.x = x;
      mousePoint.y = y;
      mousePoint.ox = x;
      mousePoint.oy = y;
    }
    if (dragStart && ghost) {
      ghost.x2 = x;
      ghost.y2 = y;
    }
    if (tool === 'erase' && input.state.down) world.eraseAt(x, y);
  }

  function onPointerUp() {
    if (dragStart) {
      const { x, y } = pointerPos();
      const len = Math.hypot(x - dragStart.x, y - dragStart.y);
      if (len >= 12) {
        if (tool === 'plank') world.addPlank(dragStart.x, dragStart.y, x, y, 7);
        if (tool === 'rope') world.addRope(dragStart.x, dragStart.y, x, y);
        if (tool === 'spring') world.addSpring(dragStart.x, dragStart.y, x, y);
        audio.pop();
      }
      dragStart = null;
      ghost = null;
    }
    endGrab();
  }

  // The input module reports raw canvas pixels; main maps them to world
  // space. We poll the canvas directly here so drag gestures stay in
  // world coordinates.
  let wasDown = false;
  function pollPointer() {
    const s = input.state;
    if (s.down && !wasDown) onPointerDown();
    if (s.down) onPointerMove();
    if (!s.down && wasDown) onPointerUp();
    wasDown = s.down;
  }

  function pollKeys() {
    const pressed = input.consumePressed();
    for (const key of pressed) {
      if (key === ' ') {
        paused = !paused;
        $('btn-pause').textContent = paused ? 'Resume' : 'Pause';
      }
      if (key === 's') {
        slowMo = !slowMo;
        $('btn-slow').classList.toggle('active', slowMo);
      }
      if (key === 'g') {
        moon = !moon;
        world.gravity = moon ? WORLD.moonGravity : WORLD.gravity;
        $('btn-moon').classList.toggle('active', moon);
      }
      if (key === 'c') {
        world.reset();
        challenge.active = false;
        statTime.textContent = '–';
      }
      if (key === 't') startChallenge();
      if (key === 'h') $('help').classList.toggle('open');
      const def = TOOL_DEFS.find((t) => t.key === key);
      if (def) selectTool(def.id);
    }
  }

  function drive() {
    // A / D push every wheel forward/back, so the preset car actually drives.
    const keys = input.state.keys;
    const dir = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
    if (dir === 0) return;
    for (const part of world.liveParts()) {
      if (part.kind !== 'wheel') continue;
      const p = part.pts[0];
      p.ox -= dir * WORLD.driveAccel * WORLD.step * WORLD.step;
    }
  }

  function updateHud() {
    statParts.textContent = String(world.liveParts().length);
    statChaos.textContent = String(world.chaos);
    statBroken.textContent = String(world.broken);
    if (world.chaos > best) {
      best = world.chaos;
      saveBest(best);
    }
    statBest.textContent = String(best);
    if (challenge.active) statTime.textContent = String(Math.ceil(challenge.left));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.25, (now - last) / 1000);
    last = now;
    pollPointer();
    pollKeys();
    if (!paused && view === 'play') {
      drive();
      accumulator += elapsed * (slowMo ? 0.35 : 1);
      while (accumulator >= WORLD.step) {
        world.step(WORLD.step);
        accumulator -= WORLD.step;
      }
      // Hard landings thud — at most one every 150 ms, louder for harder hits.
      if (world.impact > 5 && now - lastThud > 150) {
        audio.thud(world.impact / 25);
        lastThud = now;
      }
      if (challenge.active) {
        challenge.left -= elapsed * (slowMo ? 0.35 : 1);
        if (challenge.left <= 0) endChallenge();
      }
    }
    updateHud();
    renderer.draw(world, view === 'title' ? 'title' : paused ? 'paused' : 'play', ghost);
  }

  selectTool('grab');
  announce('Tumbleyard ready. Click anywhere to start.');
  requestAnimationFrame(frame);
}
