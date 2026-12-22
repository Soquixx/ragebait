// Client side of the Director. It asks /api/director for the next puzzle theme
// and always clamps the answer. If anything fails it rotates through 3
// hardcoded Director configs, so the game runs fine with no API at all.

export const FALLBACK_DIRECTORS = Object.freeze([
  Object.freeze({
    theme: 'Deadline Week',
    block_names: ['Physics', 'Maths', 'Chem'],
    liar_growth: 1,
    liar_count: 2,
    roast: 'You studied hard. The reels studied you harder.',
    ai_source: 'fallback',
  }),
  Object.freeze({
    theme: 'Group Chat GCSE',
    block_names: ['Biology', 'History', 'English'],
    liar_growth: 2,
    liar_count: 2,
    roast: '47 unread messages. You read every single one.',
    ai_source: 'fallback',
  }),
  Object.freeze({
    theme: 'One More Reel',
    block_names: ['Maths', 'Chemistry', 'Physics'],
    liar_growth: 1,
    liar_count: 3,
    roast: 'Just one reel, you said. The Director counted six.',
    ai_source: 'fallback',
  }),
]);

const TIMEOUT_MS = 2000;
const THEME_MAX = 24;
const NAME_MAX = 16;
const NAMES_MAX = 4;
const NAMES_MIN = 2;
const ROAST_MAX = 120;

function toNumber(value, fallback) {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

function clampInt(value, min, max, fallback) {
  const n = toNumber(value, fallback);
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function clampDirector(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const base = FALLBACK_DIRECTORS[0];

  const theme = cleanText(src.theme, THEME_MAX) || base.theme;

  let names = [];
  if (Array.isArray(src.block_names)) {
    names = src.block_names.map((n) => cleanText(n, NAME_MAX)).filter(Boolean);
    const seen = new Set();
    names = names.filter((n) => {
      const k = n.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    names = names.slice(0, NAMES_MAX);
  }
  if (names.length < NAMES_MIN) names = base.block_names.slice();

  return {
    theme,
    block_names: names,
    liar_growth: clampInt(src.liar_growth, 1, 3, base.liar_growth),
    liar_count: clampInt(src.liar_count, 2, 4, base.liar_count),
    roast: cleanText(src.roast, ROAST_MAX) || base.roast,
    ai_source: src.ai_source === 'groq' ? 'groq' : 'fallback',
  };
}

export function fallbackDirector(index = 0) {
  const pick = FALLBACK_DIRECTORS[((index % FALLBACK_DIRECTORS.length) + FALLBACK_DIRECTORS.length) % FALLBACK_DIRECTORS.length];
  return { ...pick, block_names: [...pick.block_names] };
}

export async function requestDirector(summary, fallbackIndex = 0) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch('/api/director', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(summary),
      signal: controller.signal,
    });
    if (!res.ok) return fallbackDirector(fallbackIndex);
    const data = await res.json();
    return clampDirector(data);
  } catch (e) {
    return fallbackDirector(fallbackIndex);
  } finally {
    clearTimeout(timer);
  }
}
