// All sound is synthesized with the Web Audio API — no audio files, no network.
// A kick is a short filtered thump, the whistle is two detuned square tones, the
// crowd is looped filtered noise that swells on a goal, and the goal horn is a
// low brass-like chord. Created lazily on the first user gesture; M mutes.
export function createAudio() {
  let context = null;
  let muted = false;
  let crowdGain = null;
  let crowdSource = null;

  function ensure() {
    if (context) return context;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    context = new Ctor();
    // The crowd bed: brown-ish noise through a low-pass, always running quietly.
    const length = context.sampleRate * 2;
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    crowdSource = context.createBufferSource();
    crowdSource.buffer = buffer;
    crowdSource.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    crowdGain = context.createGain();
    crowdGain.gain.value = 0.018;
    crowdSource.connect(filter).connect(crowdGain).connect(context.destination);
    crowdSource.start();
    return context;
  }

  function tone(freq, dur, type, vol, when = 0) {
    const ctx = ensure();
    if (!ctx || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  return {
    unlock() {
      const ctx = ensure();
      if (ctx && ctx.state === 'suspended') void ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (crowdGain) crowdGain.gain.value = muted ? 0 : 0.018;
      return muted;
    },
    get muted() {
      return muted;
    },
    kick(hard) {
      const ctx = ensure();
      if (!ctx || muted) return;
      const t0 = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hard ? 150 : 110, t0);
      osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.09);
      gain.gain.setValueAtTime(hard ? 0.5 : 0.28, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.14);
    },
    whistle(blasts) {
      for (let i = 0; i < blasts; i += 1) {
        tone(2350, 0.28, 'square', 0.05, i * 0.38);
        tone(2480, 0.28, 'square', 0.04, i * 0.38);
      }
    },
    cheer() {
      const ctx = ensure();
      if (!ctx || muted || !crowdGain) return;
      const t0 = ctx.currentTime;
      crowdGain.gain.cancelScheduledValues(t0);
      crowdGain.gain.setValueAtTime(0.22, t0);
      crowdGain.gain.exponentialRampToValueAtTime(0.018, t0 + 3.2);
      tone(392, 0.5, 'sawtooth', 0.06);
      tone(523, 0.5, 'sawtooth', 0.05);
      tone(659, 0.6, 'sawtooth', 0.05, 0.12);
    },
    post() {
      tone(190, 0.16, 'triangle', 0.22);
      tone(95, 0.2, 'sine', 0.2, 0.02);
    },
    click() {
      tone(880, 0.05, 'sine', 0.08);
    },
  };
}
