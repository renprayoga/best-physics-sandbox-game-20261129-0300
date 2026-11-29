// A small seeded generator (mulberry32). The same seed replays the same
// stream, which is what makes the screenshot scenes reproducible; play
// without a seed gets a fresh random one instead.
export function createRandom(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

// One item from a list, uniformly.
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length) % list.length];
}

// A float in [min, max).
export function range(rng, min, max) {
  return min + rng() * (max - min);
}
