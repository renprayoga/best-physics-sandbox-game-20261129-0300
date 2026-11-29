// Tiny synthesized sound effects — WebAudio oscillators and filtered
// noise, no audio files at all. Stays silent until the first pointer
// gesture (browsers block audio before one), and every call is guarded
// so a missing AudioContext can never break the game.
export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.14;
      master.connect(ctx.destination);
      return true;
    } catch {
      return false;
    }
  }

  // One oscillator note, fading out over `dur` seconds.
  function blip(freq, dur, type = 'sine', vol = 1, slideTo = null) {
    if (!enabled || !ensure()) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), ctx.currentTime + dur);
      }
      gain.gain.setValueAtTime(vol, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(master);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    } catch {
      // Audio is decoration; never let it break play.
    }
  }

  // A burst of filtered noise, fading out over `dur` seconds.
  function hiss(dur, vol = 1, freq = 800) {
    if (!enabled || !ensure()) return;
    try {
      if (ctx.state === 'suspended') void ctx.resume();
      const len = Math.floor(ctx.sampleRate * dur);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.value = vol;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start();
    } catch {
      // Audio is decoration; never let it break play.
    }
  }

  return {
    unlock() {
      ensure();
    },
    toggle() {
      enabled = !enabled;
      return enabled;
    },
    get enabled() {
      return enabled;
    },
    // A dull knock for a hard landing; strength 0..1 sets pitch and volume.
    thud(strength) {
      const s = Math.max(0, Math.min(1, strength));
      blip(90 + s * 40, 0.12, 'triangle', Math.min(1, 0.3 + s * 0.5), 50);
    },
    snap() {
      hiss(0.08, 0.5, 2400);
      blip(620, 0.06, 'square', 0.25, 180);
    },
    boom() {
      hiss(0.5, 1, 500);
      blip(70, 0.45, 'sine', 1, 30);
    },
    pop() {
      blip(520, 0.09, 'sine', 0.5, 880);
    },
    click() {
      blip(880, 0.04, 'sine', 0.25);
    },
  };
}
