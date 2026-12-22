import './style.css';
import { dateStamp, dailySeed, readBest, writeBest } from './daily.js';
import {
  COLS,
  ROWS,
  SLOT_LABELS,
  MAX_FAILED,
  BASE_CONFIG,
  generatePuzzle,
  placementFor,
  resolveLockIn,
  cellsOf,
  blockLenOnBoard,
  starsFor,
  buildShareText,
} from './puzzle.js';
import { requestDirector, fallbackDirector } from './director.js';
import {
  unlockAudio,
  sfxTick,
  sfxBlock,
  sfxScore,
  sfxHit,
  sfxWin,
  sfxLose,
  sfxDeny,
  sfxGrow,
} from './audio.js';

const app = document.getElementById('app');
const BEST_KEY = 'ragebait-best-stars';
const STREAK_KEY = 'ragebait-streak';
const DAILY_RESULT_KEY = (date) => `ragebait-daily-result-${date}`;

let state = { screen: 'title' };
let press = null;
let ghostEl = null;
let timerHandle = null;
let fallbackCounter = 0;
let activeResultToken = 0;

const $ = (sel, root = app) => root.querySelector(sel);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const byId = (id) => state.puzzle.blocks.find((b) => b.id === id);

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function starText(n) {
  const k = Math.max(0, Math.min(3, n | 0));
  return '★'.repeat(k) + '☆'.repeat(3 - k);
}

function randomSeed() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// ---------- stats ----------

function readStreak() {
  try {
    const raw = JSON.parse(localStorage.getItem(STREAK_KEY) || 'null');
    if (raw && typeof raw === 'object') return { count: Math.max(0, raw.count | 0), lastDate: typeof raw.lastDate === 'string' ? raw.lastDate : '' };
  } catch (e) {
    // ignore
  }
  return { count: 0, lastDate: '' };
}

function writeStreak(s) {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(s));
  } catch (e) {
    // ignore
  }
}

function prevDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return dateStamp(dt);
}

function recordBestStars(stars) {
  const best = readBest(BEST_KEY);
  if (stars > best) writeBest(BEST_KEY, stars);
}

function recordDailyStreak(date, win) {
  const streak = readStreak();
  if (win) {
    if (streak.lastDate === date) return;
    const count = streak.lastDate === prevDate(date) ? streak.count + 1 : 1;
    writeStreak({ count, lastDate: date });
  } else {
    if (streak.lastDate === date) return;
    writeStreak({ count: 0, lastDate: streak.lastDate });
  }
}

// ---------- title ----------

function showTitle() {
  activeResultToken += 1;
  clearTimer();
  cleanupDrag();
  state = { screen: 'title' };
  const date = dateStamp();
  const streak = readStreak();
  const best = readBest(BEST_KEY);
  const done = (() => {
    try {
      return localStorage.getItem(DAILY_RESULT_KEY(date)) || '';
    } catch (e) {
      return '';
    }
  })();

  app.innerHTML = `
  <main class="screen title-screen">
    <div class="title-wrap">
      <p class="kicker">PLAN YOUR EXAM DAY</p>
      <h1 class="logo" aria-label="RAGEBAIT"><span class="logo-a">RAGE</span><span class="logo-b">BAIT</span></h1>
      <p class="tagline">You came to study. The internet had other plans.</p>
      <div class="rule-card">
        <span class="rule-badge">THE RULE</span>
        <p class="rule-text">Place everything. Some blocks lie about how long they take.</p>
      </div>
      <div class="title-actions">
        <button class="btn btn-primary btn-big" data-act="daily">
          <span>Daily puzzle</span>
          <small>${date}${done === 'win' ? ' · cleared' : done === 'lose' ? ' · reels won' : ''}</small>
        </button>
        <button class="btn btn-ghost btn-big" data-act="random"><span>Random puzzle</span><small>Fresh layout</small></button>
      </div>
      <div class="title-stats">
        <span class="stat">Daily streak: <b>${streak.count}</b></span>
        <span class="stat">Best stars: <b class="stars" aria-label="${best} of 3 stars">${starText(best)}</b></span>
      </div>
      <p class="title-hint">Tap a block, then tap a slot. Drag and drop works too.<br />12 hourly slots, 8AM to 8PM. College and Lunch are already locked.</p>
    </div>
  </main>`;
}

// ---------- game setup ----------

function startPuzzle({ mode, seed, config, director = false, bannerTheme = '' }) {
  activeResultToken += 1;
  clearTimer();
  cleanupDrag();
  press = null;
  const puzzle = generatePuzzle({ seed, config: config || BASE_CONFIG, randomizeShape: !director });
  state = {
    screen: 'game',
    mode,
    date: dateStamp(),
    seed: String(seed),
    puzzle,
    config: config || BASE_CONFIG,
    director,
    bannerTheme: director ? bannerTheme || '' : '',
    placed: new Map(),
    selected: null,
    notice: '',
    phase: 'plan',
    lockIns: 0,
    failedLockIns: 0,
    crushedTotal: 0,
    crushCounts: {},
    results: [],
    outcome: null,
    stars: 0,
    startedAt: Date.now(),
    endedAt: 0,
    timeTaken: 0,
    result: null,
    resultPending: false,
    nextConfig: null,
  };
  renderGameShell();
  updateAll();
  renderOverlay();
  startTimer();
  unlockAudio();
}

function startDaily() {
  const date = dateStamp();
  startPuzzle({ mode: 'daily', seed: dailySeed(date), config: BASE_CONFIG, director: false });
}

function startRandom() {
  startPuzzle({ mode: 'random', seed: randomSeed(), config: BASE_CONFIG, director: false });
}

function retryPuzzle() {
  startPuzzle({ mode: state.mode, seed: state.seed, config: state.config, director: state.director, bannerTheme: state.director ? state.config.theme : '' });
}

function nextPuzzle() {
  const cfg = state.nextConfig || fallbackDirector(fallbackCounter++);
  startPuzzle({ mode: 'random', seed: randomSeed(), config: cfg, director: true, bannerTheme: cfg.theme });
}

function renderGameShell() {
  const d = state.puzzle;
  const modeLabel = state.mode === 'daily' ? `DAILY · ${state.date}` : `RANDOM · ${state.seed}`;
  const banner = state.director && state.bannerTheme
    ? `<div class="director-banner" id="director-banner">DIRECTOR MODE: ${escapeHtml(state.bannerTheme.toUpperCase())}</div>`
    : '';
  app.innerHTML = `
  <main class="screen game-screen">
    <header class="hud">
      <button type="button" class="icon-btn" data-act="home" aria-label="Back to title">←</button>
      <div class="hud-info">
        <span class="mode-tag">${escapeHtml(modeLabel)}</span>
        <span class="hud-sub"><span id="hud-attempts"></span> · <span id="hud-timer">0:00</span></span>
      </div>
      <div class="hud-best" id="hud-best" aria-label="Best stars">${starText(readBest(BEST_KEY))}</div>
    </header>
    ${banner}
    <section class="board-wrap">
      <div class="board-caption"><span>8AM</span><span class="board-caption-mid">YOUR DAY</span><span>8PM</span></div>
      <div class="board" id="board"></div>
    </section>
    <p class="rule-line">Place everything. Some blocks lie about how long they take.</p>
    <section class="tray-wrap">
      <div class="tray-title"><span>TRAY</span><span id="tray-count"></span></div>
      <div class="tray" id="tray"></div>
    </section>
    <div class="actions">
      <button type="button" class="btn btn-primary btn-lock" id="lock-btn" data-act="lock">Lock in day</button>
      <p class="lock-hint" id="lock-hint"></p>
    </div>
    <div id="overlay-root"></div>
  </main>`;
  void d;
  updateTimerText();
}

// ---------- rendering ----------

function updateAll() {
  updateHud();
  updateBoard();
  updateTray();
  updateActions();
}

function updateHud() {
  const a = $('#hud-attempts');
  if (a) a.textContent = `Failed lock-ins: ${state.failedLockIns}/${MAX_FAILED}`;
  const b = $('#hud-best');
  if (b) b.textContent = starText(readBest(BEST_KEY));
}

function updateBoard(opts = {}) {
  const board = $('#board');
  if (!board) return;
  const { growing = new Map(), crushing = new Set(), bouncing = new Set() } = opts;
  const p = state.puzzle;
  const lockedByIndex = new Map(p.prelocked.map((l) => [l.index, l]));

  // Valid tap anchors for the selected block.
  const hintCells = new Set();
  if (state.selected && state.phase === 'plan') {
    const sel = byId(state.selected);
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (placementFor(p, state.placed, sel, r, c)) hintCells.add(r * COLS + c);
      }
    }
  }

  let html = '';
  for (let r = 0; r < ROWS; r++) {
    html += '<div class="board-row"><div class="slots">';
    for (let c = 0; c < COLS; c++) {
      const idx = r * COLS + c;
      const lock = lockedByIndex.get(idx);
      if (lock) {
        html += `<div class="slot locked" aria-label="${escapeHtml(lock.name)}, locked"><span class="slot-time">${SLOT_LABELS[idx]}</span><span class="slot-lock">${escapeHtml(lock.name)}</span></div>`;
      } else {
        html += `<button type="button" class="slot${hintCells.has(idx) ? ' can-place' : ''}" data-row="${r}" data-col="${c}" aria-label="${SLOT_LABELS[idx]} slot"><span class="slot-time">${SLOT_LABELS[idx]}</span></button>`;
      }
    }
    html += '</div><div class="blocks-layer">';
    for (const b of p.blocks) {
      const pl = state.placed.get(b.id);
      if (!pl || pl.row !== r) continue;
      const len = blockLenOnBoard(b);
      const cls = ['pblock', 'kind-' + b.kind];
      if (b.liar && !b.exposed) cls.push('liar-hidden');
      if (b.liar && b.exposed) cls.push('liar-exposed');
      if (state.selected === b.id) cls.push('selected');
      let style = `left:calc(${pl.col * 25}% + 3px);width:calc(${len * 25}% - 6px);`;
      if (growing.has(b.id)) {
        const g = growing.get(b.id);
        cls.push('growing');
        if (g.dir === 'left') cls.push('grow-left');
        style += `--grow-from:${g.from};`;
      }
      if (crushing.has(b.id)) cls.push('crushing');
      if (bouncing.has(b.id)) cls.push('bouncing');
      const lied = b.liar && b.exposed;
      const sizeLabel = lied ? `${b.trueSize}h!` : `${b.size}h`;
      html += `<button type="button" class="${cls.join(' ')}" data-id="${b.id}" style="${style}" aria-label="${escapeHtml(b.name)}, ${lied ? 'really ' : ''}${lied ? b.trueSize : b.size} hours${lied ? ', this block lied' : ''}">
        <span class="pb-name">${escapeHtml(b.name)}</span>
        <span class="pb-size">${sizeLabel}</span>
        ${crushing.has(b.id) ? '<span class="crush-tag">-1 ★</span>' : ''}
      </button>`;
    }
    html += '</div></div>';
  }
  board.innerHTML = html;
}

function updateTray() {
  const tray = $('#tray');
  if (!tray) return;
  const inTray = state.puzzle.blocks.filter((b) => !state.placed.has(b.id));
  const count = $('#tray-count');
  if (count) count.textContent = `${inTray.length} left · ${state.placed.size}/${state.puzzle.blocks.length} placed`;

  if (!inTray.length) {
    tray.innerHTML = '<p class="tray-empty">Everything is on the day. Lock it in!</p>';
    return;
  }
  tray.innerHTML = inTray
    .map((b) => {
      const cls = ['tray-block', 'kind-' + b.kind];
      if (b.liar && !b.exposed) cls.push('liar-hidden');
      if (b.liar && b.exposed) cls.push('liar-exposed');
      if (state.selected === b.id) cls.push('selected');
      const lied = b.liar && b.exposed;
      const sizeLabel = lied ? `${b.trueSize}h!` : `${b.size}h`;
      return `<button type="button" class="${cls.join(' ')}" data-id="${b.id}" aria-label="${escapeHtml(b.name)}, ${b.size} hours${lied ? ', really ' + b.trueSize + ' hours, this block lied' : ''}">
        <span class="tb-main"><span class="tb-name">${escapeHtml(b.name)}</span><span class="tb-size">${sizeLabel}</span></span>
        ${lied ? '<span class="tb-flag">LIED</span>' : ''}
      </button>`;
    })
    .join('');
}

function updateActions() {
  const btn = $('#lock-btn');
  const hint = $('#lock-hint');
  const total = state.puzzle.blocks.length;
  if (btn) btn.disabled = state.phase !== 'plan';
  if (hint) {
    hint.classList.toggle('warn', Boolean(state.notice));
    if (state.notice) hint.textContent = state.notice;
    else if (state.phase === 'resolving') hint.textContent = 'Locking in…';
    else if (state.phase === 'plan' && state.placed.size < total) hint.textContent = `${total - state.placed.size} still in the tray. Locking in now fails the day.`;
    else if (state.phase === 'plan') hint.textContent = 'All placed. Ready when you are.';
    else hint.textContent = '';
  }
}

function updateTimerText() {
  const el = $('#hud-timer');
  if (!el || state.screen !== 'game') return;
  const end = state.endedAt || Date.now();
  const s = Math.max(0, Math.floor((end - state.startedAt) / 1000));
  el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function startTimer() {
  clearTimer();
  timerHandle = setInterval(updateTimerText, 300);
}

function clearTimer() {
  if (timerHandle) clearInterval(timerHandle);
  timerHandle = null;
}

function shake(ms = 340) {
  const el = $('.game-screen');
  if (!el) return;
  el.classList.remove('shake');
  void el.offsetWidth;
  el.classList.add('shake');
  clearTimeout(shake._t);
  shake._t = setTimeout(() => el.classList.remove('shake'), ms + 80);
}

function deny(id) {
  const el = app.querySelector(`[data-id="${id}"]`);
  if (el) {
    el.classList.remove('deny');
    void el.offsetWidth;
    el.classList.add('deny');
    setTimeout(() => el.classList.remove('deny'), 340);
  }
  sfxDeny();
}

// ---------- interaction ----------

function onBlockTap(id) {
  if (state.phase !== 'plan') return;
  state.notice = '';
  if (state.placed.has(id)) {
    // Pick the placed block back up. It goes to the tray and is selected.
    state.placed.delete(id);
    state.selected = id;
    sfxTick();
  } else {
    state.selected = state.selected === id ? null : id;
    sfxTick();
  }
  updateBoard();
  updateTray();
  updateActions();
}

function onSlotTap(row, col) {
  if (state.phase !== 'plan' || !state.selected) return;
  state.notice = '';
  const b = byId(state.selected);
  const pos = placementFor(state.puzzle, state.placed, b, row, col);
  if (!pos) {
    deny(b.id);
    return;
  }
  state.placed.set(b.id, pos);
  state.selected = null;
  sfxBlock();
  updateBoard();
  updateTray();
  updateActions();
}

function makeGhost(id) {
  const b = byId(id);
  const len = blockLenOnBoard(b);
  const el = document.createElement('div');
  el.className = `drag-ghost kind-${b.kind}`;
  el.innerHTML = `<span class="pb-name">${escapeHtml(b.name)}</span><span class="pb-size">${b.liar && b.exposed ? b.trueSize + 'h!' : len + 'h'}</span>`;
  document.body.appendChild(el);
  return el;
}

function beginDrag(e) {
  press.dragging = true;
  state.notice = '';
  const id = press.id;
  if (press.fromBoard) {
    state.placed.delete(id);
    updateBoard();
  }
  state.selected = id;
  updateTray();
  updateActions();
  ghostEl = makeGhost(id);
  ghostEl.style.left = e.clientX + 'px';
  ghostEl.style.top = e.clientY + 'px';
  document.body.classList.add('dragging-block');
  sfxTick();
}

function highlightDropSlot(x, y) {
  const el = document.elementFromPoint(x, y);
  const slot = el && el.closest ? el.closest('.slot') : null;
  app.querySelectorAll('.slot.drop-hover').forEach((s) => s.classList.remove('drop-hover'));
  if (slot && !slot.classList.contains('locked')) slot.classList.add('drop-hover');
}

function cleanupDrag() {
  if (ghostEl) {
    ghostEl.remove();
    ghostEl = null;
  }
  document.body.classList.remove('dragging-block');
  app.querySelectorAll('.slot.drop-hover').forEach((s) => s.classList.remove('drop-hover'));
}

function endDrag(e) {
  cleanupDrag();
  if (!state.selected) {
    updateAll();
    return;
  }
  const el = document.elementFromPoint(e.clientX, e.clientY);
  const slot = el && el.closest ? el.closest('.slot') : null;
  if (slot && !slot.classList.contains('locked')) {
    const row = Number(slot.dataset.row);
    const col = Number(slot.dataset.col);
    const pos = placementFor(state.puzzle, state.placed, byId(state.selected), row, col);
    if (pos) {
      state.placed.set(state.selected, pos);
      state.selected = null;
      sfxBlock();
      updateAll();
      return;
    }
    deny(state.selected);
  }
  updateAll();
}

app.addEventListener('pointerdown', (e) => {
  if (state.screen !== 'game') return;
  unlockAudio();
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  const blockEl = target.closest('.tray-block, .pblock');
  if (blockEl && state.phase === 'plan') {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    press = { kind: 'block', id: blockEl.dataset.id, fromBoard: blockEl.classList.contains('pblock'), x: e.clientX, y: e.clientY, moved: false, dragging: false };
    return;
  }
  const slotEl = target.closest('.slot');
  if (slotEl && !slotEl.classList.contains('locked')) {
    press = { kind: 'slot', row: Number(slotEl.dataset.row), col: Number(slotEl.dataset.col), x: e.clientX, y: e.clientY, moved: false };
  }
});

window.addEventListener('pointermove', (e) => {
  if (!press) return;
  const dx = e.clientX - press.x;
  const dy = e.clientY - press.y;
  if (!press.moved && Math.hypot(dx, dy) > 8) press.moved = true;
  if (press.kind !== 'block' || state.phase !== 'plan') return;
  if (press.moved && !press.dragging) beginDrag(e);
  if (press.dragging && ghostEl) {
    ghostEl.style.left = e.clientX + 'px';
    ghostEl.style.top = e.clientY + 'px';
    highlightDropSlot(e.clientX, e.clientY);
  }
});

window.addEventListener('pointerup', (e) => {
  const p = press;
  press = null;
  if (!p) return;
  if (p.kind === 'slot') {
    if (!p.moved) onSlotTap(p.row, p.col);
    return;
  }
  if (p.dragging) {
    endDrag(e);
    return;
  }
  if (!p.moved) onBlockTap(p.id);
});

window.addEventListener('pointercancel', () => {
  if (press && press.dragging) {
    cleanupDrag();
    press = null;
    if (state.screen === 'game') updateAll();
  } else {
    press = null;
  }
});

// ---------- lock in ----------

async function onLockIn() {
  if (state.screen !== 'game' || state.phase !== 'plan') return;
  state.phase = 'resolving';
  state.selected = null;
  state.notice = '';
  state.lockIns += 1;
  const missingAtStart = state.puzzle.blocks.length - state.placed.size;
  sfxTick();
  updateAll();

  const res = resolveLockIn(state.puzzle, state.placed);
  let crushedNow = 0;
  let bouncedNow = 0;

  for (const ev of res.events) {
    const b = byId(ev.id);
    if (ev.type === 'expand') {
      b.exposed = true;
      state.placed.set(ev.id, { row: ev.row, col: ev.col });
      sfxGrow();
      updateBoard({ growing: new Map([[ev.id, { from: ev.from / ev.len, dir: ev.dir }]]) });
      updateTray();
      await sleep(440);
    } else if (ev.type === 'bounce') {
      b.exposed = true;
      state.placed.set(ev.id, { row: ev.row, col: ev.col });
      sfxGrow();
      updateBoard({ growing: new Map([[ev.id, { from: ev.from / ev.len, dir: ev.dir }]]) });
      await sleep(380);
      state.placed.delete(ev.id);
      bouncedNow += 1;
      sfxDeny();
      updateBoard({ bouncing: new Set([ev.id]) });
      updateTray();
      updateActions();
      await sleep(320);
    } else if (ev.type === 'crush') {
      crushedNow += 1;
      state.crushedTotal += 1;
      state.crushCounts[ev.byName] = (state.crushCounts[ev.byName] || 0) + 1;
      sfxHit();
      shake(360);
      updateBoard({ crushing: new Set([ev.id]) });
      await sleep(380);
      state.placed.delete(ev.id);
      updateBoard();
      updateTray();
      updateActions();
      await sleep(120);
    }
  }

  state.placed = new Map(res.finalPlaced);
  updateAll();

  if (!res.failed) {
    state.results.push('clean');
    finishPuzzle(true);
    return;
  }
  state.results.push('fail');
  state.failedLockIns += 1;
  updateHud();
  if (state.failedLockIns >= MAX_FAILED) {
    finishPuzzle(false);
    return;
  }
  const parts = [];
  if (crushedNow) parts.push(`${crushedNow} block${crushedNow === 1 ? '' : 's'} crushed (−${crushedNow}★) and back in the tray`);
  if (bouncedNow) parts.push(`${bouncedNow} liar bounced off a locked slot`);
  const missingNow = state.puzzle.blocks.length - state.placed.size;
  if (missingNow > 0 && !crushedNow && !bouncedNow) parts.push(`${missingNow} block${missingNow === 1 ? '' : 's'} left out of the day`);
  state.notice = `Failed lock-in ${state.failedLockIns}/${MAX_FAILED}: ${parts.join('; ') || 'the day is not planned yet'}.`;
  state.phase = 'plan';
  void missingAtStart;
  updateAll();
}

// ---------- result ----------

function finishPuzzle(win) {
  state.phase = win ? 'won' : 'lost';
  state.outcome = win ? 'win' : 'lose';
  state.endedAt = Date.now();
  state.timeTaken = Math.max(0, Math.round((state.endedAt - state.startedAt) / 1000));
  state.stars = win ? starsFor(state.lockIns, state.crushedTotal) : 0;
  clearTimer();
  updateTimerText();

  recordBestStars(state.stars);
  if (state.mode === 'daily') {
    try {
      const key = DAILY_RESULT_KEY(state.date);
      if (!localStorage.getItem(key) || win) localStorage.setItem(key, win ? 'win' : 'lose');
    } catch (e) {
      // ignore
    }
    recordDailyStreak(state.date, win);
  }

  const worst = Object.entries(state.crushCounts).sort((a, b) => b[1] - a[1])[0];
  state.worstLiar = worst ? worst[0] : 'none';

  if (win) sfxWin();
  else sfxLose();
  if (win) shake(220);

  activeResultToken += 1;
  const token = activeResultToken;
  state.result = null;
  state.resultPending = true;
  state.nextConfig = null;
  updateHud();

  const summary = {
    attempts: state.lockIns,
    failed_lock_ins: state.failedLockIns,
    worst_liar: state.worstLiar,
    crushes: state.crushedTotal,
    time_taken: state.timeTaken,
    stars: state.stars,
    outcome: state.outcome,
    mode: state.mode,
  };
  const cfg = fallbackDirector(fallbackCounter++);
  requestDirector(summary, fallbackCounter - 1).then((res) => {
    if (token !== activeResultToken || state.screen !== 'game') return;
    state.result = res;
    state.resultPending = false;
    state.nextConfig = res;
    updateResult();
    sfxScore();
  });
  void cfg;

  renderOverlay();
}

function renderOverlay() {
  const root = $('#overlay-root');
  if (!root) return;
  if (state.phase !== 'won' && state.phase !== 'lost') {
    root.innerHTML = '';
    return;
  }
  const win = state.phase === 'won';
  const res = state.result;
  const roast = res ? res.roast : '';
  const tag = res
    ? res.ai_source === 'groq'
      ? 'DIRECTOR · LIVE AI (GROQ)'
      : 'DIRECTOR · OFFLINE ROAST'
    : 'DIRECTOR IS WATCHING…';
  const share = buildShareText({
    date: state.date,
    results: state.results,
    stars: state.stars,
    outcome: state.outcome,
    attempts: state.lockIns,
    mode: state.mode,
  });
  const firstLine = share.split('\n')[0];
  const best = readBest(BEST_KEY);
  const streak = readStreak();

  root.innerHTML = `
  <div class="result-overlay" role="dialog" aria-modal="true" aria-label="Result">
    <div class="result-card ${win ? 'win' : 'lose'}">
      <p class="result-kicker">${win ? (state.mode === 'daily' ? 'DAILY PUZZLE CLEARED' : 'PUZZLE CLEARED') : 'THE EXAM STARTED'}</p>
      <h2 class="result-title">${win ? 'You planned the day.' : 'You failed. Reels won.'}</h2>
      <div class="result-stars" aria-label="${state.stars} of 3 stars">
        ${[0, 1, 2].map((i) => `<span class="star ${i < state.stars ? 'on' : ''}" style="animation-delay:${i * 0.14}s">★</span>`).join('')}
      </div>
      <p class="result-line">${win ? `Attempts: ${state.lockIns} lock-in${state.lockIns === 1 ? '' : 's'}` : `${MAX_FAILED} failed lock-ins.`}${
        state.crushedTotal ? ` · Crushed blocks: ${state.crushedTotal} (−${state.crushedTotal}★)` : ''
      }</p>
      <p class="result-sub">Time: ${state.timeTaken}s · Best stars: ${starText(best)}${state.mode === 'daily' ? ` · Daily streak: ${streak.count}` : ''}</p>
      <div class="roast-box">
        <span class="roast-tag" id="roast-tag">${escapeHtml(tag)}</span>
        <p class="roast-text" id="roast-text">${roast ? escapeHtml(roast) : 'The Director is typing…'}</p>
      </div>
      <p class="share-preview" aria-label="Share result">${escapeHtml(firstLine)}</p>
      <div class="result-actions">
        ${win ? `<button type="button" class="btn btn-primary btn-big" data-act="next">Next puzzle</button>` : `<button type="button" class="btn btn-primary btn-big" data-act="retry">Try again</button>`}
        <button type="button" class="btn btn-copy" data-act="copy">Copy result</button>
        ${win ? '' : '<button type="button" class="btn btn-ghost" data-act="next">Next puzzle</button>'}
        <button type="button" class="btn btn-ghost" data-act="home">Home</button>
      </div>
    </div>
  </div>`;
}

function updateResult() {
  const res = state.result;
  if (!res) return;
  const tag = $('#roast-tag');
  const text = $('#roast-text');
  if (tag) tag.textContent = res.ai_source === 'groq' ? 'DIRECTOR · LIVE AI (GROQ)' : 'DIRECTOR · OFFLINE ROAST';
  if (text) {
    text.textContent = res.roast;
    text.classList.remove('roast-in');
    void text.offsetWidth;
    text.classList.add('roast-in');
  }
}

async function copyResult(btn) {
  const text = buildShareText({
    date: state.date,
    results: state.results,
    stars: state.stars,
    outcome: state.outcome,
    attempts: state.lockIns,
    mode: state.mode,
  });
  let ok = false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch (e) {
    // Try the old way below.
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch (e) {
      ok = false;
    }
  }
  const old = btn.dataset.label || btn.textContent;
  btn.dataset.label = old;
  btn.textContent = ok ? 'Copied!' : 'Copy failed';
  sfxScore();
  setTimeout(() => {
    if (btn.isConnected) btn.textContent = old;
  }, 1500);
}

// ---------- actions ----------

app.addEventListener('click', (e) => {
  const target = e.target instanceof Element ? e.target : null;
  if (!target) return;
  const el = target.closest('[data-act]');
  if (!el) return;
  unlockAudio();
  const act = el.dataset.act;
  if (act === 'daily') startDaily();
  else if (act === 'random') startRandom();
  else if (act === 'home') showTitle();
  else if (act === 'lock') onLockIn();
  else if (act === 'next') nextPuzzle();
  else if (act === 'retry') retryPuzzle();
  else if (act === 'copy') copyResult(el);
});

// Debug handle for local tests only. It is stripped from production builds.
if (import.meta.env.DEV) {
  window.__ragebait = {
    getState: () => state,
    startDaily,
    startRandom,
    nextPuzzle,
    retryPuzzle,
    showTitle,
    place: (id, row, col) => {
      const b = byId(id);
      const pos = placementFor(state.puzzle, state.placed, b, row, col);
      if (!pos) return false;
      state.placed.set(id, pos);
      state.selected = null;
      updateAll();
      return true;
    },
    liftAll: () => {
      state.placed.clear();
      state.selected = null;
      updateAll();
    },
    lockIn: () => onLockIn(),
    cellsOf,
  };
}

showTitle();
