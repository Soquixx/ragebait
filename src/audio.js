// Tiny WebAudio synth. No audio files: every sound is made from oscillators and noise.

let ctx = null;

export function unlockAudio() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) {
    // Audio is optional. The game still runs without it.
  }
}

function ready() {
  return ctx && ctx.state !== 'closed';
}

function tone(freq, dur, { type = 'sine', vol = 0.15, slideTo = null, delay = 0 } = {}) {
  if (!ready()) return;
  try {
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  } catch (e) {
    // Ignore audio errors.
  }
}

function noiseBurst(dur, vol, delay = 0, cutoff = 900) {
  if (!ready()) return;
  try {
    const t0 = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(t0);
  } catch (e) {
    // Ignore audio errors.
  }
}

export function sfxPickup() {
  tone(660, 0.09, { type: 'triangle', vol: 0.18 });
  tone(990, 0.09, { type: 'triangle', vol: 0.18, delay: 0.07 });
  tone(1320, 0.18, { type: 'triangle', vol: 0.2, delay: 0.14 });
}

export function sfxHit() {
  noiseBurst(0.22, 0.35, 0, 900);
  tone(220, 0.28, { type: 'sawtooth', vol: 0.22, slideTo: 55 });
}

export function sfxWin() {
  const notes = [523, 659, 784, 1046, 1318];
  notes.forEach((f, i) => {
    tone(f, i === notes.length - 1 ? 0.45 : 0.16, { type: 'triangle', vol: 0.2, delay: i * 0.11 });
  });
  tone(262, 0.6, { type: 'sine', vol: 0.12, delay: 0.44 });
}

export function sfxLose() {
  const notes = [392, 330, 262, 196];
  notes.forEach((f, i) => {
    const last = i === notes.length - 1;
    tone(f, last ? 0.5 : 0.2, { type: 'square', vol: 0.1, delay: i * 0.16, slideTo: last ? 90 : null });
  });
}

export function sfxTick() {
  tone(880, 0.05, { type: 'square', vol: 0.07 });
}

export function sfxChest() {
  tone(440, 0.08, { type: 'triangle', vol: 0.16 });
  tone(660, 0.12, { type: 'triangle', vol: 0.16, delay: 0.06 });
}

export function sfxPowerup() {
  [523, 659, 784, 1046].forEach((f, i) => {
    tone(f, 0.12, { type: 'triangle', vol: 0.2, delay: i * 0.07 });
  });
}

export function sfxScore() {
  tone(988, 0.07, { type: 'square', vol: 0.08 });
  tone(1319, 0.18, { type: 'square', vol: 0.08, delay: 0.07 });
}

export function sfxTrap() {
  noiseBurst(0.3, 0.35, 0, 500);
  tone(160, 0.3, { type: 'sawtooth', vol: 0.2, slideTo: 70 });
  tone(120, 0.3, { type: 'square', vol: 0.12, slideTo: 55, delay: 0.08 });
}

export function sfxBoss() {
  tone(110, 0.9, { type: 'sawtooth', vol: 0.25, slideTo: 45 });
  tone(70, 0.9, { type: 'square', vol: 0.15, slideTo: 40, delay: 0.05 });
  noiseBurst(0.6, 0.3, 0, 300);
}

export function sfxCharge() {
  tone(180, 0.5, { type: 'sawtooth', vol: 0.16, slideTo: 620 });
}

export function sfxDash() {
  noiseBurst(0.2, 0.25, 0, 1600);
  tone(420, 0.18, { type: 'square', vol: 0.1, slideTo: 140 });
}

export function sfxBossHit() {
  noiseBurst(0.3, 0.4, 0, 1200);
  tone(140, 0.4, { type: 'square', vol: 0.2, slideTo: 50 });
}

export function sfxBossDown() {
  noiseBurst(0.6, 0.4, 0, 700);
  [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => {
    tone(f, 0.16, { type: 'triangle', vol: 0.2, delay: 0.15 + i * 0.09 });
  });
}

export function sfxShot() {
  tone(520, 0.12, { type: 'square', vol: 0.06, slideTo: 240 });
}

export function sfxBlock() {
  tone(1320, 0.08, { type: 'sine', vol: 0.14 });
  tone(880, 0.14, { type: 'sine', vol: 0.12, delay: 0.05 });
}

export function sfxCombo() {
  tone(660, 0.09, { type: 'square', vol: 0.08 });
  tone(880, 0.12, { type: 'triangle', vol: 0.16, delay: 0.06 });
  tone(1320, 0.16, { type: 'triangle', vol: 0.16, delay: 0.12 });
}

export function sfxWave() {
  tone(300, 0.3, { type: 'sawtooth', vol: 0.14, slideTo: 620 });
  tone(150, 0.32, { type: 'square', vol: 0.1, delay: 0.12, slideTo: 520 });
}

// Bad tap: a short low buzz.
export function sfxDeny() {
  tone(190, 0.1, { type: 'square', vol: 0.09, slideTo: 120 });
  tone(130, 0.14, { type: 'square', vol: 0.07, delay: 0.06, slideTo: 90 });
}

// A liar expands: rubbery slide up, then a cheeky two-note pop.
export function sfxGrow() {
  tone(180, 0.3, { type: 'sawtooth', vol: 0.12, slideTo: 520 });
  noiseBurst(0.16, 0.12, 0, 1400);
  tone(620, 0.12, { type: 'triangle', vol: 0.16, delay: 0.26, slideTo: 900 });
  tone(880, 0.16, { type: 'triangle', vol: 0.14, delay: 0.36, slideTo: 1240 });
}
