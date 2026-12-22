// Pure puzzle logic for RAGEBAIT. No DOM here, so it can be tested alone.

export const COLS = 4;
export const ROWS = 3;
export const TOTAL = COLS * ROWS;
export const MAX_FAILED = 4;
export const SLOT_LABELS = ['8AM', '9AM', '10AM', '11AM', '12PM', '1PM', '2PM', '3PM', '4PM', '5PM', '6PM', '7PM'];

export const BASE_CONFIG = Object.freeze({
  theme: 'Exam Day',
  block_names: ['Physics', 'Maths', 'Chem', 'Biology', 'History', 'English'],
  liar_count: 2,
  liar_growth: 1,
});

const LIAR_NAMES = ['Quick break', "Mom's call", 'Just one reel', 'Group chat', 'Snack run', 'Quick nap', 'Coffee refill', 'Check Insta'];
const HONEST_LIFE_NAMES = ['Evening walk', 'Dinner break', 'Laundry', 'Call grandma', 'Gym hour'];
const FALLBACK_STUDY_NAMES = ['Physics', 'Maths', 'Chem', 'Biology', 'History', 'English'];

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function clampInt(v, min, max, fb) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fb;
  return Math.min(max, Math.max(min, Math.round(n)));
}

export function cellsOf(row, col, len) {
  const out = [];
  for (let k = 0; k < len; k++) out.push(row * COLS + col + k);
  return out;
}

// Length a block takes on the board right now. Hidden liars show their claim.
export function blockLenOnBoard(b) {
  return b.liar && b.exposed ? b.trueSize : b.size;
}

function studyBreakdown(total, rng) {
  const options = {
    2: [[1, 1], [2]],
    3: [[2, 1]],
    4: [[2, 2], [3, 1]],
    5: [[3, 2], [2, 2, 1]],
    6: [[3, 2, 1], [2, 2, 2]],
  }[total];
  if (!options) return null;
  const pick = options[Math.floor(rng() * options.length)].slice();
  for (let i = pick.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [pick[i], pick[j]] = [pick[j], pick[i]];
  }
  return pick;
}

// Shapes that fit a 12 hour day with 2 pre-locked slots. 10 hours are free:
// liars (1h claimed, 1+g real each) + honest life blocks (1h) + study hours.
export function shapeCandidates(liarCount, liarGrowth, rng) {
  const L = clampInt(liarCount, 2, 4, 2);
  const G = clampInt(liarGrowth, 1, 3, 1);
  const list = [];
  for (let n = 2; n <= L; n++) {
    for (let g = 1; g <= G; g++) {
      if (1 + g > COLS) continue;
      for (let h = 0; h <= 2; h++) {
        const study = TOTAL - 2 - n * (1 + g) - h;
        if (study < 2 || study > 6) continue;
        if (!studyBreakdown(study, rng)) continue;
        const score = (L - n) * 10 + (G - g) * 6 + (h === 0 ? 4 : h === 2 ? 1 : 0) + rng() * 1.5;
        list.push({ n, g, h, study, score });
      }
    }
  }
  list.sort((a, b) => a.score - b.score);
  return list;
}

// Exact cover: place every item as a horizontal run in one row, without overlap.
function packItems(blocked, items, rng) {
  const order = items.slice();
  if (rng) shuffle(order, rng);
  order.sort((a, b) => b.len - a.len);
  const occ = Uint8Array.from(blocked);
  const out = new Map();

  function rec(i) {
    if (i === order.length) return true;
    const it = order[i];
    const spots = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c + it.len <= COLS; c++) {
        let ok = true;
        for (let k = 0; k < it.len; k++) {
          if (occ[r * COLS + c + k]) {
            ok = false;
            break;
          }
        }
        if (ok) spots.push([r, c]);
      }
    }
    if (rng) shuffle(spots, rng);
    for (const [r, c] of spots) {
      for (let k = 0; k < it.len; k++) occ[r * COLS + c + k] = 1;
      out.set(it.id, { row: r, col: c });
      if (rec(i + 1)) return true;
      out.delete(it.id);
      for (let k = 0; k < it.len; k++) occ[r * COLS + c + k] = 0;
    }
    return false;
  }

  return rec(0) ? out : null;
}

// A puzzle is solvable when all TRUE footprints fit on the board at once.
export function verifySolvable(puzzle) {
  const blocked = new Uint8Array(TOTAL);
  for (const l of puzzle.prelocked) blocked[l.index] = 1;
  const items = puzzle.blocks.map((b) => ({ id: b.id, len: b.trueSize }));
  const free = TOTAL - puzzle.prelocked.length;
  const need = items.reduce((s, it) => s + it.len, 0);
  if (need > free) return false;
  return packItems(blocked, items, null) !== null;
}

function buildOnce(rng, config, shape) {
  const collegeCol = randInt(rng, 0, COLS - 1);
  const lunchCol = randInt(rng, 1, 2);
  const prelocked = [
    { index: collegeCol, name: 'College' },
    { index: COLS + lunchCol, name: 'Lunch' },
  ].sort((a, b) => a.index - b.index);
  for (const l of prelocked) {
    l.row = Math.floor(l.index / COLS);
    l.col = l.index % COLS;
  }

  const sizes = studyBreakdown(shape.study, rng);
  if (!sizes) return null;

  const names = (config.block_names || []).map((s) => String(s).trim()).filter(Boolean);
  const blocks = [];
  const used = new Set();
  let idn = 0;
  for (const size of sizes) {
    const name = names.find((x) => !used.has(x)) || FALLBACK_STUDY_NAMES.find((x) => !used.has(x)) || 'Study';
    used.add(name);
    blocks.push({ id: 'b' + idn++, name, kind: 'study', size, trueSize: size, liar: false, exposed: false });
  }
  const liarNames = shuffle(LIAR_NAMES.slice(), rng);
  for (let i = 0; i < shape.n; i++) {
    blocks.push({ id: 'b' + idn++, name: liarNames[i % liarNames.length], kind: 'life', size: 1, trueSize: 1 + shape.g, liar: true, exposed: false });
  }
  const honestNames = shuffle(HONEST_LIFE_NAMES.slice(), rng);
  for (let i = 0; i < shape.h; i++) {
    blocks.push({ id: 'b' + idn++, name: honestNames[i % honestNames.length], kind: 'life', size: 1, trueSize: 1, liar: false, exposed: false });
  }

  // Pack the TRUE footprints. The result is a winning plan for the player.
  const blocked = new Uint8Array(TOTAL);
  for (const l of prelocked) blocked[l.index] = 1;
  const placement = packItems(blocked, blocks.map((b) => ({ id: b.id, len: b.trueSize })), rng);
  if (!placement) return null;

  const solution = blocks.map((b) => {
    const p = placement.get(b.id);
    return { id: b.id, row: p.row, col: p.col };
  });
  return { prelocked, blocks, solution };
}

// Last resort layout. It is small and always solvable.
function safePuzzle() {
  const prelocked = [
    { index: 0, name: 'College', row: 0, col: 0 },
    { index: 5, name: 'Lunch', row: 1, col: 1 },
  ];
  const blocks = [
    { id: 'b0', name: 'Physics', kind: 'study', size: 2, trueSize: 2, liar: false, exposed: false },
    { id: 'b1', name: 'Maths', kind: 'study', size: 1, trueSize: 1, liar: false, exposed: false },
    { id: 'b2', name: 'Quick break', kind: 'life', size: 1, trueSize: 2, liar: true, exposed: false },
    { id: 'b3', name: 'Just one reel', kind: 'life', size: 1, trueSize: 2, liar: true, exposed: false },
  ];
  const solution = [
    { id: 'b0', row: 0, col: 1 },
    { id: 'b1', row: 0, col: 3 },
    { id: 'b2', row: 2, col: 0 },
    { id: 'b3', row: 2, col: 2 },
  ];
  return { prelocked, blocks, solution };
}

// Builds a puzzle from a seed. Every returned puzzle passes verifySolvable.
export function generatePuzzle({ seed, config, randomizeShape = true, depth = 0 }) {
  const rng = mulberry32(hashSeed(String(seed)));
  const cfg = config && typeof config === 'object' ? config : BASE_CONFIG;
  let L = clampInt(cfg.liar_count, 2, 4, 2);
  let G = clampInt(cfg.liar_growth, 1, 3, 1);
  if (randomizeShape) {
    L = randInt(rng, 2, 3);
    G = randInt(rng, 1, 2);
  }
  const shapes = shapeCandidates(L, G, rng);
  for (const shape of shapes) {
    for (let attempt = 0; attempt < 70; attempt++) {
      const built = buildOnce(rng, cfg, shape);
      if (!built) continue;
      const puzzle = {
        seed: String(seed),
        theme: cfg.theme || BASE_CONFIG.theme,
        shape: { liars: shape.n, growth: shape.g, honestLife: shape.h, studyHours: shape.study },
        ...built,
      };
      if (verifySolvable(puzzle)) return puzzle;
    }
  }
  if (depth < 3) {
    // Regenerate with a new seed. The base shape almost always solves.
    return generatePuzzle({ seed: `${seed}|retry${depth}`, config: randomizeShape ? BASE_CONFIG : cfg, randomizeShape, depth: depth + 1 });
  }
  return { seed: String(seed), theme: BASE_CONFIG.theme, shape: { liars: 2, growth: 1, honestLife: 0, studyHours: 3 }, ...safePuzzle() };
}

export function occupiedMask(puzzle, placed) {
  const occ = new Uint8Array(TOTAL);
  for (const l of puzzle.prelocked) occ[l.index] = 1;
  for (const [id, p] of placed) {
    const b = puzzle.blocks.find((x) => x.id === id);
    if (!b) continue;
    for (const cell of cellsOf(p.row, p.col, blockLenOnBoard(b))) occ[cell] = 1;
  }
  return occ;
}

// Tap anchor: the block starts at the tapped column. If it does not fit there,
// it tries to end at the tapped column.
export function placementFor(puzzle, placed, block, row, tapCol) {
  const len = blockLenOnBoard(block);
  const occ = occupiedMask(puzzle, placed);
  const fits = (c) => c >= 0 && c + len <= COLS && cellsOf(row, c, len).every((cell) => !occ[cell]);
  if (fits(tapCol)) return { row, col: tapCol };
  const ending = tapCol - len + 1;
  if (ending !== tapCol && fits(ending)) return { row, col: ending };
  return null;
}

// Resolves one "Lock in day" press. Pure: it mutates only the exposed flag of
// the hidden liars. Returns the events for the animation and the final board.
export function resolveLockIn(puzzle, placed) {
  const pre = new Set(puzzle.prelocked.map((p) => p.index));
  const hidden = puzzle.blocks
    .filter((b) => b.liar && !b.exposed && placed.has(b.id))
    .sort((a, b) => placed.get(a.id).col - placed.get(b.id).col || (a.id < b.id ? -1 : 1));
  const hiddenIds = new Set(hidden.map((b) => b.id));
  const settled = [];
  const events = [];
  const crushedBy = new Map();

  for (const liar of hidden) {
    const p = placed.get(liar.id);
    const L = liar.trueSize;
    const c2 = Math.min(p.col, COLS - L);
    const cells = cellsOf(p.row, c2, L);
    const clash =
      cells.some((cell) => pre.has(cell)) ||
      settled.some((s) => s.cells.some((cell) => cells.includes(cell)));
    if (clash) {
      events.push({ type: 'bounce', id: liar.id, row: p.row, col: c2, len: L, from: liar.size, dir: c2 < p.col ? 'left' : 'right', name: liar.name });
      continue;
    }
    settled.push({ id: liar.id, row: p.row, col: c2, len: L, cells });
    events.push({ type: 'expand', id: liar.id, row: p.row, col: c2, len: L, from: liar.size, dir: c2 < p.col ? 'left' : 'right', name: liar.name });

    for (const b of puzzle.blocks) {
      if (hiddenIds.has(b.id) || crushedBy.has(b.id)) continue;
      const bp = placed.get(b.id);
      if (!bp) continue;
      const bcells = cellsOf(bp.row, bp.col, blockLenOnBoard(b));
      if (bcells.some((cell) => cells.includes(cell))) {
        crushedBy.set(b.id, liar.id);
        events.push({ type: 'crush', id: b.id, by: liar.id, byName: liar.name, name: b.name });
      }
    }
  }

  const finalPlaced = new Map(placed);
  for (const ev of events) {
    if (ev.type === 'expand') finalPlaced.set(ev.id, { row: ev.row, col: ev.col });
    else if (ev.type === 'bounce' || ev.type === 'crush') finalPlaced.delete(ev.id);
  }
  for (const liar of hidden) liar.exposed = true;

  const crushedIds = [...crushedBy.keys()];
  const bouncedIds = events.filter((e) => e.type === 'bounce').map((e) => e.id);
  const failed = crushedIds.length > 0 || bouncedIds.length > 0 || finalPlaced.size < puzzle.blocks.length;

  return { events, finalPlaced, crushedIds, bouncedIds, crushedBy, failed };
}

// 1 lock-in = 3 stars, 2 = 2 stars, 3 or more = 1 star. Each crushed block is -1 star.
export function starsFor(attempts, crushedTotal) {
  const base = attempts <= 1 ? 3 : attempts === 2 ? 2 : 1;
  return Math.max(1, Math.min(3, base - crushedTotal));
}

export function buildShareText({ date, results, stars, outcome, attempts, mode }) {
  const cells = results.slice(0, MAX_FAILED).map((r) => (r === 'clean' ? '🟩' : '🟥'));
  while (cells.length < MAX_FAILED) cells.push('⬜');
  const starPart = outcome === 'win' ? '⭐'.repeat(Math.max(1, stars)) : '💀';
  const line1 = `RAGEBAIT ${date} ${cells.join('')} ${starPart}`;
  const line2 = `${mode === 'daily' ? 'Daily' : 'Random'} · ${outcome === 'win' ? `cleared in ${attempts} lock-in${attempts === 1 ? '' : 's'}` : 'Reels won'}`;
  return line1 + '\n' + line2;
}
