const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.1-8b-instant';
const TIMEOUT_MS = 2000;
const TAUNT_MAX = 90;

const FALLBACK = {
  enemy_speed: 1,
  spawn_rate: 1,
  chest_count: 2,
  taunt: 'Back for more? The Deadline is still laughing.',
};

const LIMITS = {
  enemy_speed: { min: 0.75, max: 1.5, fallback: 1 },
  spawn_rate: { min: 0.5, max: 1.75, fallback: 1 },
  chest_count: { min: 1, max: 4, fallback: 2 },
};

const SYSTEM_PROMPT = [
  'You are the Dungeon Director for RAGEBAIT, a top-down arcade game.',
  'A student collects knowledge crystals in a dungeon of distractions while a boss called The Deadline hunts them.',
  'Read the run summary and tune the NEXT run.',
  'Reply with one JSON object only, with exactly these keys:',
  'enemy_speed: number from 0.75 to 1.5 (multiplier on enemy movement speed).',
  'spawn_rate: number from 0.5 to 1.75 (higher means extra enemies arrive faster during the run).',
  'chest_count: integer from 1 to 4 (temptation chests in the next run).',
  'taunt: a short playful mocking line to the player, under 90 characters. No slurs, no hate, no threats of real harm.',
  'Make the next run harder if the player did well (high score, little damage, fast win).',
  'Make it easier if the player struggled (low score, lots of damage, quick loss).',
].join(' ');

function toNumber(value, fallback) {
  let n = NaN;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && value.trim() !== '') n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampConfig(raw) {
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
  out.taunt = taunt || FALLBACK.taunt;

  return out;
}

function cleanSummary(body) {
  const b = body && typeof body === 'object' ? body : {};
  const num = (v, max) => Math.min(max, Math.max(0, toNumber(v, 0)));
  return {
    time_survived: Math.round(num(b.time_survived, 600)),
    damage_taken: Math.round(num(b.damage_taken, 100)),
    chests_opened: Math.round(num(b.chests_opened, 20)),
    crystals_collected: Math.round(num(b.crystals_collected, 10)),
    outcome: typeof b.outcome === 'string' ? b.outcome.slice(0, 20) : 'unknown',
  };
}

async function readBody(req) {
  if (req.body !== undefined) {
    if (typeof req.body === 'string') {
      try {
        return JSON.parse(req.body);
      } catch (e) {
        return {};
      }
    }
    return req.body && typeof req.body === 'object' ? req.body : {};
  }
  return await new Promise((resolve) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 10000) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(data || '{}'));
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

async function callGroq(summary, apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(GROQ_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.8,
        max_tokens: 220,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: `Run summary: ${JSON.stringify(summary)}` },
        ],
      }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (typeof content !== 'string') return null;
    return JSON.parse(content);
  } catch (e) {
    // Network error, rate limit, timeout or bad JSON: fall back.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: 'method_not_allowed' }));
    return;
  }

  const summary = cleanSummary(await readBody(req));
  const apiKey = process.env.GROQ_API_KEY;

  let raw = null;
  if (apiKey) raw = await callGroq(summary, apiKey);

  // Always answer with a valid, clamped config.
  const config = clampConfig(raw || FALLBACK);
  res.statusCode = 200;
  res.end(JSON.stringify(config));
}
