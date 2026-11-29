// TUMBLEYARD input — the raw facts about the pointer and the keyboard.
// This module only reports what the player did; the tools and presets
// that react to it live in main.js.
export function createInput(canvas) {
  const state = {
    x: 0,
    y: 0,
    down: false,
    downX: 0,
    downY: 0,
    moved: false,
    keys: new Set(),
    pressed: new Set(), // keys pressed since the last consume
  };

  function canvasPos(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function remember(p) {
    state.x = p.x;
    state.y = p.y;
  }

  canvas.addEventListener('pointerdown', (event) => {
    const p = canvasPos(event);
    remember(p);
    state.downX = p.x;
    state.downY = p.y;
    state.down = true;
    state.moved = false;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    const p = canvasPos(event);
    remember(p);
    if (state.down && Math.hypot(p.x - state.downX, p.y - state.downY) > 4) {
      state.moved = true;
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    remember(canvasPos(event));
    state.down = false;
  });
  canvas.addEventListener('pointercancel', () => {
    state.down = false;
  });

  window.addEventListener('keydown', (event) => {
    const tag = event.target && event.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = event.key.toLowerCase();
    state.keys.add(key);
    state.pressed.add(key);
    if (event.key === ' ') event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    state.keys.delete(event.key.toLowerCase());
  });

  // Hand over the keys pressed since the last call, then forget them.
  function consumePressed() {
    const out = state.pressed;
    state.pressed = new Set();
    return out;
  }

  return { state, consumePressed };
}
