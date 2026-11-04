// Synthesised sound effects (WebAudio), no audio files needed.

let ctx = null;
function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ freq = 440, type = 'sine', dur = 0.15, vol = 0.15, at = 0, slideTo = null }) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise({ dur = 0.3, vol = 0.2, at = 0, filter = 3000 }) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + at;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.3 ? 1 : 0.3);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = filter;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t0);
}

export const sound = {
  unlock() { ac(); },
  click() { tone({ freq: 1200, type: 'square', dur: 0.03, vol: 0.04 }); },
  clunk() { tone({ freq: 140, type: 'square', dur: 0.08, vol: 0.12 }); noise({ dur: 0.06, vol: 0.1, filter: 900 }); },
  goal() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.22, vol: 0.12, at: i * 0.09 }));
  },
  hint() { tone({ freq: 880, type: 'sine', dur: 0.12, vol: 0.08 }); tone({ freq: 1320, type: 'sine', dur: 0.15, vol: 0.06, at: 0.08 }); },
  error() { tone({ freq: 220, type: 'sawtooth', dur: 0.18, vol: 0.08 }); },
  shock() {
    noise({ dur: 0.5, vol: 0.35, filter: 4000 });
    tone({ freq: 60, type: 'sawtooth', dur: 0.5, vol: 0.2 });
    tone({ freq: 2400, type: 'square', dur: 0.25, vol: 0.05, slideTo: 300 });
  },
  powerDown() {
    // Mains hum that sags and dies, then a relay clack.
    tone({ freq: 100, type: 'sawtooth', dur: 3.2, vol: 0.18, slideTo: 18 });
    tone({ freq: 50, type: 'sine', dur: 3.2, vol: 0.25, slideTo: 12 });
    noise({ dur: 0.25, vol: 0.4, at: 3.0, filter: 600 });
    tone({ freq: 90, type: 'square', dur: 0.1, vol: 0.2, at: 3.05 });
  },
};
