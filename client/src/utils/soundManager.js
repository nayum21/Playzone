/**
 * PlayZone Modular Web Audio API Sound Engine
 * - Zero external MP3s (synthesized oscillators + filtered noise bursts)
 * - Safe autoplay unlock on first user gesture (zero pre-gesture console errors)
 * - Global mute preference persisted in localStorage (`playzone_sound_enabled`)
 */

const STORAGE_KEY = 'playzone_sound_enabled';

let audioCtx = null;
let soundEnabled = readInitialEnabled();
const listeners = new Set();
let gestureHooked = false;
let hasUserGesture = false;

function readInitialEnabled() {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return true;
    return raw === 'true';
  } catch {
    return true;
  }
}

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  return audioCtx;
}

export function unlockAudio() {
  const ctx = getContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
}

function attachGestureUnlock() {
  if (gestureHooked || typeof window === 'undefined') return;
  gestureHooked = true;
  const onGesture = () => {
    hasUserGesture = true;
    unlockAudio();
  };
  ['pointerdown', 'touchstart', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, onGesture, { once: true, passive: true });
  });
}

attachGestureUnlock();

export function isSoundEnabled() {
  return soundEnabled;
}

export function setSoundEnabled(next) {
  const value = Boolean(next);
  soundEnabled = value;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(STORAGE_KEY, String(value));
    }
  } catch {
    // ignore storage errors
  }
  if (value) {
    hasUserGesture = true;
    unlockAudio();
  }
  listeners.forEach((fn) => fn(value));
  return value;
}

export function toggleSound() {
  return setSoundEnabled(!soundEnabled);
}

export function subscribeSound(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ── Low-level Web Audio synthesis helpers ────────────────────────────────────

function withAudio(fn) {
  if (!soundEnabled || !hasUserGesture) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
    if (ctx.state === 'suspended') return;
  }
  try {
    fn(ctx, ctx.currentTime);
  } catch {
    // Never break gameplay on audio failures
  }
}

function playToneNode(ctx, start, { type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.08 }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
  }
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(gain, start + Math.min(0.012, duration * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(g);
  g.connect(ctx.destination);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playNoiseBurst(ctx, start, { duration = 0.12, filterType = 'bandpass', freq = 1400, endFreq = null, q = 1.2, gain = 0.12 }) {
  const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i += 1) {
    data[i] = Math.random() * 2 - 1;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(freq, start);
  if (endFreq !== null) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + duration);
  }
  filter.Q.value = q;

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, start);
  g.gain.linearRampToValueAtTime(gain, start + Math.min(0.015, duration * 0.25));
  g.gain.exponentialRampToValueAtTime(0.0001, start + duration);

  src.connect(filter);
  filter.connect(g);
  g.connect(ctx.destination);
  src.start(start);
  src.stop(start + duration + 0.02);
}

// ── Modular Per-Game Sound Packs ─────────────────────────────────────────────

export const soundManager = {
  isSoundEnabled,
  setSoundEnabled,
  toggleSound,
  subscribeSound,
  unlockAudio,

  // 1. Global UI Pack
  ui: {
    click() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 520, endFreq: 340, duration: 0.055, gain: 0.045 });
      });
    },
    coin() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 987.77, duration: 0.14, gain: 0.07 });
        playToneNode(ctx, now + 0.06, { type: 'triangle', freq: 1318.51, duration: 0.24, gain: 0.075 });
      });
    },
    win() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'triangle', freq: 523.25, duration: 0.16, gain: 0.07 });
        playToneNode(ctx, now + 0.08, { type: 'triangle', freq: 659.25, duration: 0.18, gain: 0.07 });
        playToneNode(ctx, now + 0.16, { type: 'triangle', freq: 783.99, duration: 0.3, gain: 0.08 });
      });
    },
    lose() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sawtooth', freq: 240, endFreq: 130, duration: 0.22, gain: 0.04 });
      });
    },
  },

  // 2. Cricket Ball-by-Ball Pack
  cricket: {
    batHit() {
      withAudio((ctx, now) => {
        // Sharp willow crack + low-mid punch
        playNoiseBurst(ctx, now, { duration: 0.065, filterType: 'bandpass', freq: 2200, endFreq: 650, q: 1.8, gain: 0.2 });
        playToneNode(ctx, now, { type: 'triangle', freq: 260, endFreq: 90, duration: 0.09, gain: 0.16 });
      });
    },
    boundary() {
      withAudio((ctx, now) => {
        // Rising stadium crowd cheer + celebratory horn chord
        playNoiseBurst(ctx, now, { duration: 0.72, filterType: 'bandpass', freq: 700, endFreq: 1600, q: 0.7, gain: 0.12 });
        playToneNode(ctx, now + 0.04, { type: 'triangle', freq: 523.25, duration: 0.25, gain: 0.08 });
        playToneNode(ctx, now + 0.12, { type: 'triangle', freq: 659.25, duration: 0.25, gain: 0.08 });
        playToneNode(ctx, now + 0.2, { type: 'triangle', freq: 783.99, duration: 0.4, gain: 0.09 });
        playToneNode(ctx, now + 0.28, { type: 'sine', freq: 1046.5, duration: 0.45, gain: 0.07 });
      });
    },
    wicket() {
      withAudio((ctx, now) => {
        // Wooden stumps rattle + descending groan
        playNoiseBurst(ctx, now, { duration: 0.08, filterType: 'highpass', freq: 1800, q: 2, gain: 0.15 });
        playNoiseBurst(ctx, now + 0.06, { duration: 0.11, filterType: 'bandpass', freq: 1400, q: 2.2, gain: 0.13 });
        playToneNode(ctx, now + 0.08, { type: 'sawtooth', freq: 340, endFreq: 110, duration: 0.36, gain: 0.06 });
      });
    },
  },

  // 3. Ludo & Board Pack
  ludo: {
    diceRoll() {
      withAudio((ctx, now) => {
        // Rapid plastic rattle / tumbling clicks
        for (let i = 0; i < 6; i += 1) {
          const t = now + i * (0.036 + Math.random() * 0.02);
          playNoiseBurst(ctx, t, { duration: 0.025, filterType: 'bandpass', freq: 1800 + Math.random() * 1200, q: 3.5, gain: 0.11 });
          playToneNode(ctx, t, { type: 'square', freq: 280 + Math.random() * 240, duration: 0.022, gain: 0.02 });
        }
      });
    },
    tokenMove() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 310, endFreq: 560, duration: 0.085, gain: 0.08 });
      });
    },
    capture() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sawtooth', freq: 520, endFreq: 110, duration: 0.22, gain: 0.07 });
        playNoiseBurst(ctx, now, { duration: 0.1, filterType: 'lowpass', freq: 900, gain: 0.12 });
      });
    },
    homeWin() {
      withAudio((ctx, now) => {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) => {
          playToneNode(ctx, now + idx * 0.075, { type: 'triangle', freq: f, duration: 0.28, gain: 0.075 });
        });
      });
    },
  },

  // 4. Cards Pack (Teen Patti / Dragon Tiger / Andar Bahar / Baccarat / Blackjack / Hi-Lo)
  cards: {
    cardDeal() {
      withAudio((ctx, now) => {
        // Quick paper flick/whoosh
        playNoiseBurst(ctx, now, { duration: 0.075, filterType: 'highpass', freq: 2600, endFreq: 4800, q: 0.9, gain: 0.13 });
      });
    },
    cardFlip() {
      withAudio((ctx, now) => {
        playNoiseBurst(ctx, now, { duration: 0.045, filterType: 'bandpass', freq: 3200, q: 1.5, gain: 0.11 });
        playToneNode(ctx, now, { type: 'triangle', freq: 620, endFreq: 260, duration: 0.045, gain: 0.03 });
      });
    },
    chipBet() {
      withAudio((ctx, now) => {
        // Dual stacked-chip clink
        playToneNode(ctx, now, { type: 'sine', freq: 2800, endFreq: 2100, duration: 0.045, gain: 0.045 });
        playToneNode(ctx, now + 0.035, { type: 'sine', freq: 3400, endFreq: 2500, duration: 0.05, gain: 0.04 });
      });
    },
    winPot() {
      withAudio((ctx, now) => {
        // Cascading chip/coin shower chime
        [784, 988, 1175, 1319, 1568, 1976].forEach((f, i) => {
          playToneNode(ctx, now + i * 0.055, { type: 'sine', freq: f, duration: 0.22, gain: 0.055 });
        });
      });
    },
  },

  // 5. Mines & Gems Pack
  mines: {
    safeGem(streak = 1) {
      withAudio((ctx, now) => {
        const pitchMult = Math.min(2.2, 1 + (Math.max(1, streak) - 1) * 0.09);
        playToneNode(ctx, now, { type: 'sine', freq: 660 * pitchMult, duration: 0.22, gain: 0.085 });
        playToneNode(ctx, now + 0.03, { type: 'triangle', freq: 1320 * pitchMult, duration: 0.18, gain: 0.045 });
      });
    },
    bombExplode() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 140, endFreq: 32, duration: 0.48, gain: 0.22 });
        playNoiseBurst(ctx, now, { duration: 0.44, filterType: 'lowpass', freq: 1200, endFreq: 180, q: 0.8, gain: 0.2 });
      });
    },
    cashout() {
      withAudio((ctx, now) => {
        [587.33, 880, 1174.66, 1760].forEach((f, i) => {
          playToneNode(ctx, now + i * 0.06, { type: 'triangle', freq: f, duration: 0.28, gain: 0.07 });
        });
      });
    },
  },

  // 6. Crash / Aviator / Limbo Pack
  crash: {
    takeoff() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sawtooth', freq: 110, endFreq: 420, duration: 0.42, gain: 0.045 });
        playNoiseBurst(ctx, now, { duration: 0.32, filterType: 'bandpass', freq: 500, endFreq: 1900, q: 1, gain: 0.07 });
      });
    },
    cashout() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 1046.5, duration: 0.1, gain: 0.08 });
        playToneNode(ctx, now + 0.06, { type: 'sine', freq: 1568, duration: 0.28, gain: 0.085 });
      });
    },
    crash() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sawtooth', freq: 380, endFreq: 45, duration: 0.42, gain: 0.1 });
        playNoiseBurst(ctx, now, { duration: 0.38, filterType: 'lowpass', freq: 1800, endFreq: 140, gain: 0.18 });
      });
    },
  },

  // 7. Arcade / Casual Pack (Balloon Pop, Scratch Cards, Penalty Shootout, Snakes & Ladders, Plinko)
  arcade: {
    slash() {
      withAudio((ctx, now) => {
        playNoiseBurst(ctx, now, { duration: 0.11, filterType: 'bandpass', freq: 900, endFreq: 3800, q: 1.6, gain: 0.12 });
      });
    },
    throw() {
      withAudio((ctx, now) => {
        playNoiseBurst(ctx, now, { duration: 0.14, filterType: 'bandpass', freq: 1600, endFreq: 500, q: 1.2, gain: 0.1 });
      });
    },
    hit() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'triangle', freq: 190, endFreq: 68, duration: 0.12, gain: 0.16 });
        playNoiseBurst(ctx, now, { duration: 0.06, filterType: 'lowpass', freq: 850, gain: 0.1 });
      });
    },
    combo(streak = 1) {
      withAudio((ctx, now) => {
        const base = 440 * Math.min(2.4, 1 + (Math.max(1, streak) - 1) * 0.14);
        playToneNode(ctx, now, { type: 'square', freq: base, duration: 0.09, gain: 0.04 });
        playToneNode(ctx, now + 0.06, { type: 'triangle', freq: base * 1.25, duration: 0.14, gain: 0.055 });
      });
    },
    gameOver() {
      withAudio((ctx, now) => {
        [330, 262, 196].forEach((f, i) => {
          playToneNode(ctx, now + i * 0.11, { type: 'sawtooth', freq: f, duration: 0.14, gain: 0.05 });
        });
      });
    },
    pop() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 620, endFreq: 180, duration: 0.08, gain: 0.14 });
        playNoiseBurst(ctx, now, { duration: 0.075, filterType: 'highpass', freq: 1500, gain: 0.16 });
      });
    },
  },

  // 8. Wheel & Prediction Pack (Spin Wheel, Roulette, Colour Prediction, Keno)
  wheel: {
    tick() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'triangle', freq: 1100, endFreq: 620, duration: 0.03, gain: 0.045 });
      });
    },
    spinStart() {
      withAudio((ctx, now) => {
        for (let i = 0; i < 8; i += 1) {
          playToneNode(ctx, now + i * 0.055, { type: 'triangle', freq: 880 + i * 45, duration: 0.035, gain: 0.035 });
        }
      });
    },
    ballDrop() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 1450, endFreq: 720, duration: 0.07, gain: 0.065 });
        playToneNode(ctx, now + 0.08, { type: 'sine', freq: 1200, endFreq: 600, duration: 0.06, gain: 0.045 });
      });
    },
    numberPop(index = 0) {
      withAudio((ctx, now) => {
        const f = 520 + (index % 8) * 55;
        playToneNode(ctx, now, { type: 'sine', freq: f, endFreq: f * 1.15, duration: 0.08, gain: 0.05 });
      });
    },
    winHit() {
      withAudio((ctx, now) => {
        [587.33, 783.99, 987.77, 1174.66].forEach((f, i) => {
          playToneNode(ctx, now + i * 0.065, { type: 'triangle', freq: f, duration: 0.28, gain: 0.07 });
        });
      });
    },
  },

  // 9. Dice / Coin / Tower Pack
  dice: {
    roll() {
      withAudio((ctx, now) => {
        for (let i = 0; i < 5; i += 1) {
          playNoiseBurst(ctx, now + i * 0.042, { duration: 0.03, filterType: 'bandpass', freq: 1600 + i * 220, q: 2.8, gain: 0.1 });
        }
      });
    },
    coinFlip() {
      withAudio((ctx, now) => {
        playToneNode(ctx, now, { type: 'sine', freq: 1600, endFreq: 2400, duration: 0.12, gain: 0.055 });
        playToneNode(ctx, now + 0.13, { type: 'sine', freq: 2400, endFreq: 1800, duration: 0.18, gain: 0.05 });
      });
    },
    towerStep(floor = 1) {
      withAudio((ctx, now) => {
        const f = 360 * Math.min(2.2, 1 + floor * 0.1);
        playToneNode(ctx, now, { type: 'triangle', freq: f, endFreq: f * 1.2, duration: 0.13, gain: 0.07 });
      });
    },
  },
};

export function playLegacyTone(type = 'click', enabled = true) {
  if (!enabled) return;
  if (type === 'win') soundManager.ui.win();
  else if (type === 'coin') soundManager.ui.coin();
  else soundManager.ui.click();
}

export default soundManager;
