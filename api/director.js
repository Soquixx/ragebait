const GROQ_URL = process.env.GROQ_API_URL || 'https://api.groq.com/openai/v1/chat/completions';
// The old default (llama-3.1-8b-instant) was removed by Groq and now returns 404.
// GROQ_MODEL can still override this, but a removed model falls back to DEFAULT_MODEL once.
const DEFAULT_MODEL = 'openai/gpt-oss-20b';
const GROQ_MODEL = process.env.GROQ_MODEL || DEFAULT_MODEL;
// Kept under the client's 2 second timeout so a slow model can still answer.
const TIMEOUT_MS = 1800;

const LIMITS = {
  theme: 24,
  name: 16,
  namesMin: 2,
  namesMax: 4,
  roast: 120,
  liar_growth: { min: 1, max: 3, fallback: 1 },
  liar_count: { min: 2, max: 4, fallback: 2 },
};

const FALLBACK = {
  theme: 'Deadline Week',
  block_names: ['Physics', 'Maths', 'Chem'],
  liar_growth: 1,
  liar_count: 2,
  roast: 'The reels thank you for your time. Same exam, same tricks.',
};

const SYSTEM_PROMPT = [
  'You are the Director for RAGEBAIT, a daily puzzle called Plan your exam day. Some blocks lie.',
  'A student places hourly study blocks and life blocks on a 12-hour day grid (8AM to 8PM, 4 columns by 3 rows, with College and Lunch pre-locked).',
  'Some life blocks are liars: they claim 1 hour, but when the day is locked in they grow longer and crush study blocks next to them. A crushed block goes back to the tray and costs a star.',
  'The player gets 4 lock-in attempts in total and 1 to 3 stars by number of attempts.',
  'Read the run summary (attempts, worst_liar, crushes, time_taken, stars, outcome, mode) and tune the NEXT puzzle.',
  'Reply with one JSON object only, with exactly these keys:',
  'theme: a short funny exam-day theme name, 2 to 4 words, under 24 characters.',
  'block_names: an array of 2 to 4 study subject names for the next puzzle, each under 16 characters.',
  'liar_growth: integer from 1 to 3. Extra hours a liar grows on top of the 1 hour it claims.',
  'liar_count: integer from 2 to 4. How many liar blocks are in the next puzzle.',
  'roast: a short playful roast of the player about lying blocks, study or distractions, under 120 characters. No slurs, no hate, no threats of real harm.',
  'If outcome is lose, or attempts is 3 or more: be gentle, use liar_count 2 and liar_growth 1 or 2.',
  'If outcome is win and attempts is 1: be harsher, use liar_count 3 or 4 and liar_growth 2 or 3.',
  'If worst_liar is not none, mention that liar by name in the roast.',
].join(' ');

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

function clampInt(value, lim) {
  const n = toNumber(value, lim.fallback);
  return Math.min(lim.max, Math.max(lim.min, Math.round(n)));
}

function clampDirector(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const theme = cleanText(src.theme, LIMITS.theme) || FALLBACK.theme;

  let names = [];
  if (Array.isArray(src.block_names)) {
    names = src.block_names.map((n) => cleanText(n, LIMITS.name)).filter(Boolean);
    const seen = new Set();
    names = names.filter((n) => {
      const k = n.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    names = names.slice(0, LIMITS.namesMax);
  }
  if (names.length < LIMITS.namesMin) names = FALLBACK.block_names.slice();

  const roast = cleanText(src.roast, LIMITS.roast) || FALLBACK.roast;

  return {
    theme,
    block_names: names,
    liar_growth: clampInt(src.liar_growth, LIMITS.liar_growth),
    liar_count: clampInt(src.liar_count, LIMITS.liar_count),
    roast,
  };
}

function cleanSummary(body) {
  const b = body && typeof body === 'object' && !Array.isArray(body) ? body : {};
  const num = (v, max) => Math.min(max, Math.max(0, toNumber(v, 0)));
  return {
    attempts: Math.round(num(b.attempts, 50)),
    failed_lock_ins: Math.round(num(b.failed_lock_ins, 50)),
    worst_liar: cleanText(b.worst_liar, 30) || 'none',
    crushes: Math.round(num(b.crushes, 100)),
    time_taken: Math.round(num(b.time_taken, 100000)),
    stars: Math.round(num(b.stars, 3)),
    outcome: b.outcome === 'win' ? 'win' : 'lose',
    mode: b.mode === 'daily' ? 'daily' : 'random',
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
      temperature: 0.9,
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
      console.warn('[director] groq failed; using fallback', JSON.stringify(attempt));
    }
  }

  // Always answer with a valid, clamped config. ai_source tells the client where it came from.
  const config = clampDirector(raw || FALLBACK);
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
