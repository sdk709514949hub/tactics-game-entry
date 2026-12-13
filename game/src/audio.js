// Synthesised sound: no audio files, just oscillators shaped into
// sword clangs, bow twangs, spell chimes and phase horns.

let ctx = null;
let enabled = true;

export function setSound(on) { enabled = on; }
export function soundOn() { return enabled; }

function ac() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  if (!enabled) return;
  try {
    const a = ac();
    const t = a.currentTime + delay;
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(a.destination);
    osc.start(t); osc.stop(t + dur + 0.02);
  } catch { /* sound is decoration; never break the game for it */ }
}

function noise(dur, gain = 0.1, delay = 0) {
  if (!enabled) return;
  try {
    const a = ac();
    const t = a.currentTime + delay;
    const buffer = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = a.createBufferSource();
    src.buffer = buffer;
    const g = a.createGain();
    g.gain.value = gain;
    const filter = a.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 1800;
    src.connect(filter).connect(g).connect(a.destination);
    src.start(t);
  } catch { /* as above */ }
}

export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.06),
  move: () => { noise(0.12, 0.05); tone(220, 0.1, 'sine', 0.04, 180); },
  sword: () => { noise(0.16, 0.14); tone(2400, 0.18, 'square', 0.03, 900); },
  bow: () => tone(900, 0.16, 'sawtooth', 0.05, 240),
  spell: () => { tone(520, 0.3, 'sine', 0.1, 1180); tone(780, 0.3, 'sine', 0.06, 1560, 0.06); },
  heal: () => { tone(523, 0.25, 'sine', 0.09); tone(659, 0.25, 'sine', 0.09, null, 0.1); tone(784, 0.35, 'sine', 0.09, null, 0.2); },
  miss: () => tone(1400, 0.14, 'sine', 0.05, 500),
  death: () => tone(320, 0.5, 'triangle', 0.12, 70),
  horn: (enemy) => {
    const base = enemy ? 196 : 262;
    tone(base, 0.32, 'sawtooth', 0.07);
    tone(base * 1.5, 0.4, 'sawtooth', 0.07, null, 0.14);
  },
  victory: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.4, 'triangle', 0.11, null, i * 0.16)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.11, null, i * 0.2)),
};
