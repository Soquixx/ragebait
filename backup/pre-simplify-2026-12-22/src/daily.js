// Helpers for the Daily Challenge and for per-mode best scores.

const SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Local calendar date as YYYY-MM-DD. Used for the daily seed and the share text.
export function dateStamp(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Same date gives the same seed for every player, so every daily run has the same layout.
export function dailySeed(stamp) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < stamp.length; i++) {
    h ^= stamp.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += SEED_CHARS[h % SEED_CHARS.length];
    h = Math.imul(h ^ (h >>> 13), 16777619) >>> 0;
  }
  return out;
}

// Normal runs and daily runs keep separate best scores. Daily best is per day.
export function bestKey(mode, stamp) {
  return mode === 'daily' ? `ragebait-best-daily-${stamp}` : 'ragebait-best-score';
}

export function readBest(key) {
  try {
    return parseInt(window.localStorage.getItem(key) || '0', 10) || 0;
  } catch (e) {
    return 0;
  }
}

export function writeBest(key, value) {
  try {
    window.localStorage.setItem(key, String(value));
  } catch (e) {
    // Storage can be blocked. The game still runs.
  }
}
