// Client side of the run director. It asks /api/director for the next run's
// difficulty config and always clamps the answer. If anything fails it returns
// the hardcoded fallback, so the game runs fine with no API at all.

export const FALLBACK_CONFIG = Object.freeze({
  enemy_speed: 1,
  spawn_rate: 1,
  chest_count: 2,
  taunt: 'Back for more? The Deadline is still laughing.',
  ai_source: 'fallback',
});

const TIMEOUT_MS = 2000;
const TAUNT_MAX = 90;

// Keep these ranges in sync with api/director.js.
const LIMITS = {
  enemy_speed: { min: 0.75, max: 1.5, fallback: 1 },
  spawn_rate: { min: 0.5, max: 1.75, fallback: 1 },
  chest_count: { min: 1, max: 4, fallback: 2 },
};

function toNumber(value, fallback) {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function clampConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};

  for (const key of Object.keys(LIMITS)) {
    const lim = LIMITS[key];
    let n = toNumber(src[key], lim.fallback);
    n = Math.min(lim.max, Math.max(lim.min, n));
    out[key] = key === 'chest_count' ? Math.round(n) : Math.round(n * 100) / 100;
  }

  let taunt = '';
  if (typeof src.taunt === 'string') {
    taunt = src.taunt
      .replace(/[\u0000-\u001f\u007f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (taunt.length > TAUNT_MAX) taunt = taunt.slice(0, TAUNT_MAX).trim();
  out.taunt = taunt || FALLBACK_CONFIG.taunt;
  // Keep the source from the server so the UI can show AI versus fallback.
  out.ai_source = src.ai_source === 'groq' ? 'groq' : 'fallback';

  return out;
}

export async function requestDirector(summary) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/api/director', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(summary),
      signal: controller.signal,
    });
    if (!res.ok) return { ...FALLBACK_CONFIG };
    const data = await res.json();
    return clampConfig(data);
  } catch (e) {
    return { ...FALLBACK_CONFIG };
  } finally {
    clearTimeout(timer);
  }
}
