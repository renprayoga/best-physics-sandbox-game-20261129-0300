// TUMBLEYARD audio — every sound is synthesized with WebAudio.
//
// No audio files ship with the game: clicks, pops, booms and thuds
// are oscillators and filtered noise shaped by gain envelopes. The
// context is created lazily on the first unlock (a user gesture), so
// constructing the audio object never touches the audio hardware and
// every method is safe to call before any sound can play.

const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext ?? null;

export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume().catch(() => {});
  }

  // A short tone: oscillator `shape` sliding from `fromHz` to `toHz`
  // over `seconds`, fading out, at peak gain `loud`.
  function tone(fromHz, toHz, seconds, shape, loud) {
    const c = ensure();
    if (!c || !enabled || !master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = shape;
    osc.frequency.setValueAtTime(Math.max(20, fromHz), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, toHz), now + seconds);
    gain.gain.setValueAtTime(loud, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + seconds + 0.02);
  }

  // A burst of white noise through a low-pass filter, for explosions
  // and impacts: `seconds` long, filter sweeping down from `cutoff`.
  function noiseBurst(seconds, cutoff, loud) {
    const c = ensure();
    if (!c || !enabled || !master) return;
    const now = c.currentTime;
    const len = Math.max(1, Math.floor(c.sampleRate * seconds));
    const buffer = c.createBuffer(1, len, c.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buffer;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, now);
    filter.frequency.exponentialRampToValueAtTime(120, now + seconds);
    const gain = c.createGain();
    gain.gain.setValueAtTime(loud, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + seconds);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
  }

  function click() {
    tone(720, 520, 0.06, 'square', 0.12);
  }

  function pop() {
    tone(300, 640, 0.09, 'sine', 0.25);
  }

  function boom() {
    tone(130, 38, 0.5, 'sine', 0.5);
    noiseBurst(0.45, 900, 0.4);
  }

  // A landing thud: `hard` is the impact speed in px/s; harder hits
  // are louder, capped so the speaker never clips.
  function thud(hard) {
    const loud = Math.min(0.5, Math.max(0.05, hard * 0.012));
    tone(95, 55, 0.14, 'sine', loud);
    noiseBurst(0.08, 500, loud * 0.5);
  }

  function toggle() {
    enabled = !enabled;
    return enabled;
  }

  return { unlock, click, pop, boom, thud, toggle };
}
