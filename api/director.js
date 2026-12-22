const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
// The old default (llama-3.1-8b-instant) was removed by Groq and now returns 404.
// GROQ_MODEL can still override this, but a removed model falls back to DEFAULT_MODEL once.
const DEFAULT_MODEL = 'openai/gpt-oss-20b';
const GROQ_MODEL = process.env.GROQ_MODEL || DEFAULT_MODEL;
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
  'A student grabs study items in a dungeon of distractions. One touch from a distraction ends the run.',
  'Fake bait looks almost like a study item. Grabbing it breaks the combo and spawns a swarm.',
  'crystals_collected is the number of study items grabbed. bait_taken is the number of fake baits grabbed. chests_opened is always 0.',
  'Read the run summary and tune the NEXT run.',
  'Reply with one JSON object only, with exactly these keys:',
  'enemy_speed: number from 0.75 to 1.5 (multiplier on distraction movement speed).',
  'spawn_rate: number from 0.5 to 1.75 (higher means distractions arrive faster during the run).',
  'chest_count: integer from 1 to 4. The simplified game no longer uses it, but always send the key.',
  'taunt: a short playful mocking line about study items, fake bait or distractions, under 90 characters. Do not mention a boss or a deadline. No slurs, no hate, no threats of real harm.',
  'Difficulty rules:',
  'The run always ends in knockout. If crystals_collected is 6 or more, the player did well: make the next run harder.',
  'Harder means enemy_speed 1.2 to 1.5, spawn_rate 1.25 to 1.75.',
  'If crystals_collected is 3 or less: make the next run easier.',
  'Easier means enemy_speed 0.75 to 0.95, spawn_rate 0.5 to 0.8.',
  'A high bait_taken value means the player was reckless. Mention it in the taunt.',
  'Never ignore the outcome: a loss must never make the next run harder.',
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
    bait_taken: Math.round(num(b.bait_taken, 100)),
    score: Math.round(num(b.score, 1000000)),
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

// Reads the first JSON object from text. Models sometimes wrap JSON in code fences.
function parseJsonObject(text) {
  if (typeof text !== 'string') return null;
  const s = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  try {
    const obj = JSON.parse(s);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch (e) {
    // Try the first {...} block below.
  }
  const m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const obj = JSON.parse(m[0]);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch (e) {
      // Not valid JSON.
    }
  }
  return null;
}

// Logs a short, safe error. Never log the API key, headers or full response text.
function describeGroqError(status, code, message) {
  return {
    status: status || 0,
    code: String(code || '').slice(0, 40),
    message: String(message || '').replace(/\s+/g, ' ').slice(0, 140),
  };
}

async function callGroq(summary, apiKey, model) {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body = {
      model,
      temperature: 0.8,
      max_tokens: 600,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: `Run summary: ${JSON.stringify(summary)}` },
      ],
    };
    // gpt-oss models spend tokens on reasoning. Low effort keeps the reply fast and inside max_tokens.
    if (/^openai\/gpt-oss/i.test(model)) body.reasoning_effort = 'low';

    const response = await fetch(GROQ_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
    });
    const ms = Date.now() - started;

    if (!response.ok) {
      let code = '';
      let message = '';
      try {
        const errData = await response.json();
        const err = errData && errData.error;
        if (err) {
          code = err.code || err.type || '';
          message = err.message || '';
        }
      } catch (e) {
        // Error body was not JSON. The status code is enough.
      }
      return { ok: false, model, ms, ...describeGroqError(response.status, code, message) };
    }

    const data = await response.json();
    const content =
      data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    const parsed = parseJsonObject(content);
    if (!parsed) {
      return { ok: false, model, ms, status: response.status, code: 'bad_json', message: 'Reply was not a JSON object' };
    }
    return { ok: true, model, ms, raw: parsed };
  } catch (e) {
    const timeout = e && e.name === 'AbortError';
    return {
      ok: false,
      model,
      ms: Date.now() - started,
      status: 0,
      code: timeout ? 'timeout' : 'network_error',
      message: timeout ? `No reply inside ${TIMEOUT_MS} ms` : String((e && e.message) || e),
    };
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

  const started = Date.now();
  const summary = cleanSummary(await readBody(req));
  const apiKey = process.env.GROQ_API_KEY;

  let raw = null;
  let aiSource = 'fallback';
  let modelUsed = null;
  let failure = null;

  if (!apiKey) {
    // Safe log: only says the key is missing. It never prints any key value.
    console.warn('[director] GROQ_API_KEY is not set; using fallback');
  } else {
    let attempt = await callGroq(summary, apiKey, GROQ_MODEL);
    // If GROQ_MODEL points at a removed model, try the current default once.
    if (!attempt.ok && attempt.status === 404 && attempt.code === 'model_not_found' && GROQ_MODEL !== DEFAULT_MODEL) {
      console.warn(
        '[director] groq model unavailable; retrying with default model',
        JSON.stringify({ model: GROQ_MODEL, fallback_model: DEFAULT_MODEL })
      );
      attempt = await callGroq(summary, apiKey, DEFAULT_MODEL);
    }
    if (attempt.ok) {
      raw = attempt.raw;
      aiSource = 'groq';
      modelUsed = attempt.model;
      console.log(
        '[director] groq ok',
        JSON.stringify({ model: modelUsed, ms: attempt.ms, outcome: summary.outcome })
      );
    } else {
      failure = attempt;
      console.warn(
        '[director] groq failed; using fallback',
        JSON.stringify(attempt)
      );
    }
  }

  // Always answer with a valid, clamped config. ai_source tells the client where it came from.
  const config = clampConfig(raw || FALLBACK);
  config.ai_source = aiSource;
  res.statusCode = 200;
  console.log(
    '[director] response',
    JSON.stringify({
      ai_source: aiSource,
      model: modelUsed,
      total_ms: Date.now() - started,
      has_key: Boolean(apiKey),
      failure: failure ? { status: failure.status, code: failure.code } : null,
    })
  );
  res.end(JSON.stringify(config));
}
