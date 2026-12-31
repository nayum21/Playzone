/**
 * PlayZone Hybrid Sample-Based Audio Engine (Web Audio AudioBuffer Cache)
 * - Uses real, CC0 1.0 recorded SFX samples stored locally under `/sounds/<pack>/`
 * - Preloads & caches decoded AudioBuffers per game pack for <10ms zero-lag playback
 * - Master volume (default 0.7, `playzone_sound_volume`) + mute toggle (`playzone_sound_enabled`)
 * - Subtle random pitch variation (0.95–1.05) on repeated sounds so hits feel natural
 * - Falls back strictly to Web Audio synth tones only if a sample fails to load/decode
 * - Safe autoplay unlock on first user gesture (zero pre-gesture console warnings)
 */

const STORAGE_KEY = 'playzone_sound_enabled';
const VOLUME_KEY = 'playzone_sound_volume';
const DEFAULT_VOLUME = 0.7;

const SAMPLE_MANIFEST = {
  ui: {
    click: '/sounds/ui/click.wav',
    coin: '/sounds/ui/coin.ogg',
    win: '/sounds/ui/win.ogg',
    lose: '/sounds/ui/lose.ogg',
  },
  cricket: {
    batHit: '/sounds/cricket/bat_hit.ogg',
    boundary: '/sounds/cricket/boundary.wav',
    wicket: '/sounds/cricket/wicket.ogg',
  },
  ludo: {
    diceRoll: '/sounds/ludo/dice_roll.ogg',
    diceThrow: '/sounds/ludo/dice_throw.ogg',
    tokenMove: '/sounds/ludo/token_move.ogg',
    capture: '/sounds/ludo/capture.ogg',
    homeWin: '/sounds/ludo/home_win.ogg',
  },
  cards: {
    cardDeal: '/sounds/cards/card_deal.ogg',
    cardFlip: '/sounds/cards/card_flip.ogg',
    cardShuffle: '/sounds/cards/card_shuffle.ogg',
    chipBet: '/sounds/cards/chip_bet.ogg',
    winPot: '/sounds/cards/win_pot.ogg',
  },
  mines: {
    safeGem: '/sounds/mines/safe_gem.ogg',
    bombExplode: '/sounds/mines/bomb_explode.ogg',
    cashout: '/sounds/mines/cashout.ogg',
  },
  crash: {
    takeoff: '/sounds/crash/takeoff.ogg',
    cashout: '/sounds/crash/cashout.ogg',
    crash: '/sounds/crash/crash.ogg',
  },
  arcade: {
    slash: '/sounds/arcade/slash.ogg',
    throw: '/sounds/arcade/throw.ogg',
    hit: '/sounds/arcade/hit.ogg',
    combo: '/sounds/arcade/combo.ogg',
    pop: '/sounds/arcade/pop.ogg',
    gameOver: '/sounds/arcade/game_over.ogg',
  },
  wheel: {
    tick: '/sounds/wheel/tick.ogg',
    ballDrop: '/sounds/wheel/ball_drop.ogg',
    numberPop: '/sounds/wheel/number_pop.ogg',
    winHit: '/sounds/wheel/win_hit.ogg',
  },
  dice: {
    roll: '/sounds/dice/roll.ogg',
    coinFlip: '/sounds/dice/coin_flip.ogg',
    towerStep: '/sounds/dice/tower_step.ogg',
  },
};

// Map PlayZone game IDs to their sound pack(s) to preload on screen mount
const GAME_TO_PACKS = {
  colour_prediction: ['wheel', 'cards'],
  cricket_bbb: ['cricket'],
  quick_ludo: ['ludo'],
  snakes_ladders: ['ludo', 'arcade'],
  teen_patti: ['cards'],
  dragon_tiger: ['cards'],
  andar_bahar: ['cards'],
  baccarat: ['cards'],
  blackjack: ['cards'],
  hi_lo: ['cards'],
  mines: ['mines'],
  aviator: ['crash'],
  limbo: ['crash'],
  balloon_pop: ['arcade', 'mines'],
  scratch_cards: ['arcade', 'cards'],
  penalty_shootout: ['arcade', 'cricket', 'mines'],
  plinko: ['arcade', 'wheel'],
  spin_wheel: ['wheel'],
  roulette: ['wheel', 'cards'],
  keno: ['wheel'],
  dice: ['dice'],
  seven_up_down: ['dice'],
  coin_flip: ['dice'],
  tower: ['dice', 'mines'],
};

let audioCtx = null;
let masterGain = null;
let soundEnabled = readInitialEnabled();
let masterVolume = readInitialVolume();
const listeners = new Set();
const volumeListeners = new Set();
let gestureHooked = false;
let hasUserGesture = false;

// Decoded AudioBuffer cache + raw ArrayBuffer cache (pre-gesture fetches decode on unlock)
const decodedCache = new Map();
const rawCache = new Map();
const inflightFetches = new Map();
const failedUrls = new Set();
const preloadedPacks = new Set();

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

function readInitialVolume() {
  if (typeof window === 'undefined') return DEFAULT_VOLUME;
  try {
    const raw = window.localStorage.getItem(VOLUME_KEY);
    if (raw === null) return DEFAULT_VOLUME;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return DEFAULT_VOLUME;
    return Math.max(0, Math.min(1, parsed));
  } catch {
    return DEFAULT_VOLUME;
  }
}

function getContext() {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    try {
      audioCtx = new Ctx();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = soundEnabled ? masterVolume : 0;
      masterGain.connect(audioCtx.destination);
    } catch {
      return null;
    }
  }
  return audioCtx;
}

function getDestination(ctx) {
  if (!masterGain && ctx) {
    masterGain = ctx.createGain();
    masterGain.gain.value = soundEnabled ? masterVolume : 0;
    masterGain.connect(ctx.destination);
  }
  return masterGain || ctx.destination;
}

function applyGain() {
  if (masterGain && audioCtx) {
    const target = soundEnabled ? masterVolume : 0;
    try {
      masterGain.gain.setValueAtTime(target, audioCtx.currentTime);
    } catch {
      masterGain.gain.value = target;
    }
  }
}

function decodePendingRawBuffers() {
  if (!hasUserGesture || rawCache.size === 0) return;
  const ctx = getContext();
  if (!ctx) return;
  for (const [url, arrayBuf] of rawCache.entries()) {
    rawCache.delete(url);
    ctx
      .decodeAudioData(arrayBuf.slice(0))
      .then((buffer) => {
        decodedCache.set(url, buffer);
      })
      .catch(() => {
        failedUrls.add(url);
      });
  }
}

async function fetchAndCache(url) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  if (decodedCache.has(url)) return decodedCache.get(url);
  if (failedUrls.has(url)) return null;
  if (inflightFetches.has(url)) return inflightFetches.get(url);

  const p = fetch(url, { cache: 'force-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then(async (buf) => {
      if (hasUserGesture) {
        const ctx = getContext();
        if (ctx) {
          const decoded = await ctx.decodeAudioData(buf.slice(0));
          decodedCache.set(url, decoded);
          return decoded;
        }
      }
      rawCache.set(url, buf);
      return null;
    })
    .catch(() => {
      failedUrls.add(url);
      return null;
    })
    .finally(() => {
      inflightFetches.delete(url);
    });

  inflightFetches.set(url, p);
  return p;
}

export function preloadPack(packName) {
  if (typeof window === 'undefined') return;
  const targets = packName ? ['ui', packName] : ['ui'];
  targets.forEach((name) => {
    const manifest = SAMPLE_MANIFEST[name];
    if (!manifest || preloadedPacks.has(name)) return;
    preloadedPacks.add(name);
    Object.values(manifest).forEach((url) => {
      fetchAndCache(url);
    });
  });
}

export function preloadGameAudio(gameId) {
  if (!gameId) return;
  const packs = GAME_TO_PACKS[gameId] || [];
  preloadPack('ui');
  packs.forEach((p) => preloadPack(p));
}

export function unloadPack(packName) {
  const manifest = SAMPLE_MANIFEST[packName];
  if (!manifest || packName === 'ui') return;
  preloadedPacks.delete(packName);
  Object.values(manifest).forEach((url) => {
    decodedCache.delete(url);
    rawCache.delete(url);
  });
}

export function unlockAudio() {
  hasUserGesture = true;
  const ctx = getContext();
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  applyGain();
  decodePendingRawBuffers();
}

function attachGestureUnlock() {
  if (gestureHooked || typeof window === 'undefined') return;
  gestureHooked = true;
  const onGesture = () => {
    unlockAudio();
  };
  ['pointerdown', 'touchstart', 'keydown'].forEach((evt) => {
    window.addEventListener(evt, onGesture, { once: true, passive: true });
  });
}

attachGestureUnlock();

// Strict lazy loading: no audio packs are fetched on app startup.
// Active game audio packs load exclusively when the user opens a game screen.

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
  if (value) unlockAudio();
  applyGain();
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

export function getVolume() {
  return masterVolume;
}

export function setVolume(next) {
  const clamped = Math.max(0, Math.min(1, Number(next)));
  masterVolume = Number.isFinite(clamped) ? Math.round(clamped * 100) / 100 : DEFAULT_VOLUME;
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(VOLUME_KEY, String(masterVolume));
    }
  } catch {
    // ignore
  }
  applyGain();
  volumeListeners.forEach((fn) => fn(masterVolume));
  return masterVolume;
}

export function subscribeVolume(fn) {
  volumeListeners.add(fn);
  return () => volumeListeners.delete(fn);
}

// ── Pitch variation helper (0.95 – 1.05) ─────────────────────────────────────

function jitterRate(base = 1, spread = 0.05) {
  return base * (1 + (Math.random() * 2 - 1) * spread);
}

// ── Core playback: sample-first with Web Audio synth fallback ────────────────

function withAudio(fn) {
  if (!soundEnabled || !hasUserGesture) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }
  try {
    fn(ctx, ctx.currentTime, getDestination(ctx));
  } catch {
    // Never break gameplay on audio failures
  }
}

function playSample(url, { rate = 1, gain = 1, jitter = false, fallback = null } = {}) {
  if (!soundEnabled || !hasUserGesture) return;
  const ctx = getContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {});
  }

  const buffer = decodedCache.get(url);
  if (buffer) {
    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.playbackRate.value = jitter ? jitterRate(rate, 0.05) : rate;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      g.connect(getDestination(ctx));
      src.start(0);
      return;
    } catch {
      // fall through to synth fallback
    }
  } else {
    // Queue fetch/decode in background for subsequent plays
    if (!failedUrls.has(url)) {
      fetchAndCache(url);
    }
  }

  // Strictly fallback to Web Audio synth if sample isn't decoded yet / failed
  if (fallback) {
    withAudio(fallback);
  }
}

// ── Minimal Web Audio fallback helpers (used ONLY if a sample fails) ─────────

function synthTone(ctx, start, dest, { type = 'sine', freq = 440, endFreq = null, duration = 0.12, gain = 0.08 }) {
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
  g.connect(dest);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function synthNoise(ctx, start, dest, { duration = 0.1, freq = 1400, gain = 0.1 }) {
  const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buf = ctx.createBuffer(1, size, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, start);
  g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(start);
  src.stop(start + duration + 0.02);
}

// ── Modular Per-Game Real-Sample Sound Packs ─────────────────────────────────

export const soundManager = {
  isSoundEnabled,
  setSoundEnabled,
  toggleSound,
  subscribeSound,
  getVolume,
  setVolume,
  subscribeVolume,
  unlockAudio,
  preloadPack,
  preloadGameAudio,
  unloadPack,

  // 1. Global UI Pack
  ui: {
    click() {
      playSample(SAMPLE_MANIFEST.ui.click, {
        gain: 0.65,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 520, endFreq: 340, duration: 0.05, gain: 0.05 }),
      });
    },
    coin() {
      playSample(SAMPLE_MANIFEST.ui.coin, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { freq: 988, duration: 0.14, gain: 0.07 });
          synthTone(ctx, now + 0.06, dest, { type: 'triangle', freq: 1319, duration: 0.22, gain: 0.075 });
        },
      });
    },
    win() {
      playSample(SAMPLE_MANIFEST.ui.win, {
        gain: 0.9,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { type: 'triangle', freq: 523, duration: 0.14, gain: 0.07 });
          synthTone(ctx, now + 0.08, dest, { type: 'triangle', freq: 659, duration: 0.16, gain: 0.07 });
          synthTone(ctx, now + 0.16, dest, { type: 'triangle', freq: 784, duration: 0.28, gain: 0.08 });
        },
      });
    },
    lose() {
      playSample(SAMPLE_MANIFEST.ui.lose, {
        gain: 0.7,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'sawtooth', freq: 240, endFreq: 130, duration: 0.2, gain: 0.04 }),
      });
    },
  },

  // 2. Cricket Ball-by-Ball Pack
  cricket: {
    batHit() {
      playSample(SAMPLE_MANIFEST.cricket.batHit, {
        gain: 1.0,
        jitter: true,
        fallback: (ctx, now, dest) => {
          synthNoise(ctx, now, dest, { duration: 0.07, freq: 2000, gain: 0.18 });
          synthTone(ctx, now, dest, { type: 'triangle', freq: 260, endFreq: 90, duration: 0.09, gain: 0.14 });
        },
      });
    },
    boundary() {
      playSample(SAMPLE_MANIFEST.cricket.boundary, {
        gain: 0.95,
        fallback: (ctx, now, dest) => {
          synthNoise(ctx, now, dest, { duration: 0.65, freq: 1100, gain: 0.12 });
          synthTone(ctx, now + 0.05, dest, { type: 'triangle', freq: 523, duration: 0.25, gain: 0.08 });
        },
      });
    },
    wicket() {
      playSample(SAMPLE_MANIFEST.cricket.wicket, {
        gain: 1.0,
        jitter: true,
        fallback: (ctx, now, dest) => {
          synthNoise(ctx, now, dest, { duration: 0.12, freq: 1600, gain: 0.14 });
          synthTone(ctx, now + 0.08, dest, { type: 'sawtooth', freq: 340, endFreq: 110, duration: 0.34, gain: 0.06 });
        },
      });
    },
  },

  // 3. Ludo & Board Pack
  ludo: {
    diceRoll() {
      playSample(SAMPLE_MANIFEST.ludo.diceRoll, {
        gain: 0.9,
        jitter: true,
        fallback: (ctx, now, dest) => {
          for (let i = 0; i < 5; i += 1) {
            synthNoise(ctx, now + i * 0.04, dest, { duration: 0.025, freq: 2000, gain: 0.1 });
          }
        },
      });
    },
    diceThrow() {
      playSample(SAMPLE_MANIFEST.ludo.diceThrow, {
        gain: 0.9,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.06, freq: 1700, gain: 0.1 }),
      });
    },
    tokenMove() {
      playSample(SAMPLE_MANIFEST.ludo.tokenMove, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 310, endFreq: 560, duration: 0.08, gain: 0.08 }),
      });
    },
    capture() {
      playSample(SAMPLE_MANIFEST.ludo.capture, {
        gain: 0.95,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'sawtooth', freq: 520, endFreq: 110, duration: 0.2, gain: 0.07 }),
      });
    },
    homeWin() {
      playSample(SAMPLE_MANIFEST.ludo.homeWin, {
        gain: 0.9,
        fallback: (ctx, now, dest) => {
          [523, 659, 784, 1047].forEach((f, i) =>
            synthTone(ctx, now + i * 0.07, dest, { type: 'triangle', freq: f, duration: 0.25, gain: 0.075 })
          );
        },
      });
    },
  },

  // 4. Cards Pack (Teen Patti / Dragon Tiger / Andar Bahar / Baccarat / Blackjack / Hi-Lo)
  cards: {
    cardDeal() {
      playSample(SAMPLE_MANIFEST.cards.cardDeal, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.07, freq: 2800, gain: 0.11 }),
      });
    },
    cardFlip() {
      playSample(SAMPLE_MANIFEST.cards.cardFlip, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.045, freq: 3200, gain: 0.1 }),
      });
    },
    cardShuffle() {
      playSample(SAMPLE_MANIFEST.cards.cardShuffle, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.16, freq: 2600, gain: 0.12 }),
      });
    },
    chipBet() {
      playSample(SAMPLE_MANIFEST.cards.chipBet, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { freq: 2800, endFreq: 2100, duration: 0.045, gain: 0.045 });
          synthTone(ctx, now + 0.035, dest, { freq: 3400, endFreq: 2500, duration: 0.05, gain: 0.04 });
        },
      });
    },
    winPot() {
      playSample(SAMPLE_MANIFEST.cards.winPot, {
        gain: 0.95,
        fallback: (ctx, now, dest) => {
          [784, 988, 1175, 1319, 1568].forEach((f, i) =>
            synthTone(ctx, now + i * 0.055, dest, { freq: f, duration: 0.2, gain: 0.055 })
          );
        },
      });
    },
    dtClash() {
      if (!soundEnabled || !hasUserGesture) return;
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const dest = getDestination(ctx);
      // Crisp metallic clash + low impact thud on Dragon vs Tiger deal
      synthTone(ctx, now, dest, { type: 'triangle', freq: 145, endFreq: 48, duration: 0.2, gain: 0.14 });
      synthNoise(ctx, now, dest, { duration: 0.14, freq: 2400, gain: 0.08 });
    },
    dtRoar(side = 'dragon') {
      if (!soundEnabled || !hasUserGesture) return;
      const ctx = getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const dest = getDestination(ctx);
      if (side === 'dragon') {
        synthTone(ctx, now, dest, { type: 'sawtooth', freq: 165, endFreq: 72, duration: 0.34, gain: 0.07 });
        synthNoise(ctx, now, dest, { duration: 0.28, freq: 950, gain: 0.075 });
      } else if (side === 'tiger') {
        synthTone(ctx, now, dest, { type: 'sawtooth', freq: 132, endFreq: 60, duration: 0.32, gain: 0.08 });
        synthNoise(ctx, now + 0.02, dest, { duration: 0.26, freq: 620, gain: 0.08 });
      } else {
        // Golden tie clash shimmer
        synthTone(ctx, now, dest, { type: 'triangle', freq: 523, endFreq: 784, duration: 0.22, gain: 0.075 });
        synthTone(ctx, now + 0.05, dest, { type: 'triangle', freq: 659, endFreq: 1047, duration: 0.26, gain: 0.07 });
      }
    },
  },

  // 5. Mines & Gems Pack
  mines: {
    safeGem(streak = 1) {
      const pitchMult = Math.min(1.85, 0.95 + (Math.max(1, streak) - 1) * 0.075);
      playSample(SAMPLE_MANIFEST.mines.safeGem, {
        rate: pitchMult,
        gain: 0.95,
        jitter: false,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 660 * pitchMult, duration: 0.2, gain: 0.08 }),
      });
    },
    bombExplode() {
      playSample(SAMPLE_MANIFEST.mines.bombExplode, {
        gain: 1.0,
        rate: 0.82,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { freq: 140, endFreq: 32, duration: 0.44, gain: 0.2 });
          synthNoise(ctx, now, dest, { duration: 0.38, freq: 700, gain: 0.16 });
        },
      });
    },
    cashout() {
      playSample(SAMPLE_MANIFEST.mines.cashout, {
        gain: 0.9,
        fallback: (ctx, now, dest) => {
          [587, 880, 1175, 1760].forEach((f, i) =>
            synthTone(ctx, now + i * 0.055, dest, { type: 'triangle', freq: f, duration: 0.24, gain: 0.07 })
          );
        },
      });
    },
  },

  // 6. Crash / Aviator / Limbo Pack
  crash: {
    takeoff(multiplier = 1) {
      const rate = Math.min(1.65, 0.92 + Math.max(0, multiplier - 1) * 0.08);
      playSample(SAMPLE_MANIFEST.crash.takeoff, {
        rate,
        gain: 0.85,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'sawtooth', freq: 110, endFreq: 420, duration: 0.4, gain: 0.045 }),
      });
    },
    cashout() {
      playSample(SAMPLE_MANIFEST.crash.cashout, {
        gain: 0.95,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { freq: 1047, duration: 0.1, gain: 0.08 });
          synthTone(ctx, now + 0.06, dest, { freq: 1568, duration: 0.24, gain: 0.085 });
        },
      });
    },
    crash() {
      playSample(SAMPLE_MANIFEST.crash.crash, {
        gain: 1.0,
        rate: 0.88,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { type: 'sawtooth', freq: 380, endFreq: 45, duration: 0.4, gain: 0.1 });
          synthNoise(ctx, now, dest, { duration: 0.34, freq: 900, gain: 0.15 });
        },
      });
    },
  },

  // 7. Arcade / Casual Pack
  arcade: {
    slash() {
      playSample(SAMPLE_MANIFEST.arcade.slash, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.1, freq: 2200, gain: 0.1 }),
      });
    },
    throw() {
      playSample(SAMPLE_MANIFEST.arcade.throw, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) => synthNoise(ctx, now, dest, { duration: 0.12, freq: 1300, gain: 0.1 }),
      });
    },
    hit() {
      playSample(SAMPLE_MANIFEST.arcade.hit, {
        gain: 0.95,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'triangle', freq: 190, endFreq: 68, duration: 0.12, gain: 0.14 }),
      });
    },
    combo(streak = 1) {
      const rate = Math.min(1.75, 0.95 + (Math.max(1, streak) - 1) * 0.09);
      playSample(SAMPLE_MANIFEST.arcade.combo, {
        rate,
        gain: 0.85,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'triangle', freq: 440 * rate, duration: 0.14, gain: 0.06 }),
      });
    },
    pop() {
      playSample(SAMPLE_MANIFEST.arcade.pop, {
        gain: 0.95,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 620, endFreq: 180, duration: 0.08, gain: 0.14 }),
      });
    },
    gameOver() {
      playSample(SAMPLE_MANIFEST.arcade.gameOver, {
        gain: 0.85,
        fallback: (ctx, now, dest) => {
          [330, 262, 196].forEach((f, i) =>
            synthTone(ctx, now + i * 0.1, dest, { type: 'sawtooth', freq: f, duration: 0.13, gain: 0.05 })
          );
        },
      });
    },
  },

  // 8. Wheel & Prediction Pack
  wheel: {
    tick() {
      playSample(SAMPLE_MANIFEST.wheel.tick, {
        gain: 0.65,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'triangle', freq: 1100, endFreq: 620, duration: 0.03, gain: 0.045 }),
      });
    },
    spinStart() {
      playSample(SAMPLE_MANIFEST.wheel.tick, {
        gain: 0.7,
        rate: 1.15,
        jitter: true,
        fallback: (ctx, now, dest) => {
          for (let i = 0; i < 6; i += 1) {
            synthTone(ctx, now + i * 0.05, dest, { type: 'triangle', freq: 880 + i * 45, duration: 0.03, gain: 0.035 });
          }
        },
      });
    },
    ballDrop() {
      playSample(SAMPLE_MANIFEST.wheel.ballDrop, {
        gain: 0.85,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 1450, endFreq: 720, duration: 0.07, gain: 0.065 }),
      });
    },
    numberPop(index = 0) {
      const rate = 0.92 + (Math.abs(index) % 8) * 0.045;
      playSample(SAMPLE_MANIFEST.wheel.numberPop, {
        rate,
        gain: 0.75,
        jitter: true,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { freq: 520 * rate, duration: 0.08, gain: 0.05 }),
      });
    },
    winHit() {
      playSample(SAMPLE_MANIFEST.wheel.winHit, {
        gain: 0.95,
        fallback: (ctx, now, dest) => {
          [587, 784, 988, 1175].forEach((f, i) =>
            synthTone(ctx, now + i * 0.06, dest, { type: 'triangle', freq: f, duration: 0.25, gain: 0.07 })
          );
        },
      });
    },
  },

  // 9. Dice / Coin / Tower Pack
  dice: {
    roll() {
      playSample(SAMPLE_MANIFEST.dice.roll, {
        gain: 0.95,
        jitter: true,
        fallback: (ctx, now, dest) => {
          for (let i = 0; i < 4; i += 1) {
            synthNoise(ctx, now + i * 0.04, dest, { duration: 0.03, freq: 1700, gain: 0.1 });
          }
        },
      });
    },
    coinFlip() {
      playSample(SAMPLE_MANIFEST.dice.coinFlip, {
        gain: 0.9,
        jitter: true,
        fallback: (ctx, now, dest) => {
          synthTone(ctx, now, dest, { freq: 1600, endFreq: 2400, duration: 0.12, gain: 0.055 });
        },
      });
    },
    towerStep(floor = 1) {
      const rate = Math.min(1.8, 0.94 + Math.max(0, floor - 1) * 0.09);
      playSample(SAMPLE_MANIFEST.dice.towerStep, {
        rate,
        gain: 0.85,
        fallback: (ctx, now, dest) =>
          synthTone(ctx, now, dest, { type: 'triangle', freq: 360 * rate, duration: 0.13, gain: 0.07 }),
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
