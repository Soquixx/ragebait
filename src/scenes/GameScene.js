import Phaser from 'phaser';
import { unlockAudio, sfxPickup, sfxHit, sfxLose, sfxCombo, sfxTrap } from '../audio.js';
import { requestDirector, clampConfig, FALLBACK_CONFIG } from '../director.js';
import { dateStamp, dailySeed, bestKey, readBest, writeBest } from '../daily.js';

const W = 1600;
const H = 1100;
const VIEW_W = 960;
const VIEW_H = 600;
const BORDER = 48;
const PLAYER_SPEED = 285;
const SPAWN = { x: 800, y: 950 };
const HUD_H = 64;
const MAX_COMBO = 5;
const MAX_ENEMIES = 10;
const NOTIFY_RADIUS = 140;
const PICKUP_INTERVAL_MS = 1300;
const MAX_PICKUPS = 4;
const ESCAPE_FACTOR = 0.96; // distraction top speed as a fraction of player speed

const STUDY_ITEMS = ['Chapter 4', 'Formula sheet', 'Unit 2 notes', 'Lecture 7', 'Flashcards', 'Past paper'];

// Fakes look like study items. The label is the tell. Suffixes get subtler as the run goes on.
const FAKE_RULES = [
  (label, t) => (t < 14 ? `${label} (YouTube summary)` : `${label} (2 min)`),
  (label, t) => (t < 14 ? `${label} — FREE PDF` : `${label} (AI recap)`),
  (label, t) => (t < 10 ? 'FREE DOUBLE POINTS' : `${label} (TL;DR)`),
  (label, t) => (t < 20 ? `${label} (short version)` : `${label} (clip)`),
];

const REELS = { name: 'Reels', texture: 'chaser', color: '#ff8fa3', speed: 126, ping: false };
const GROUP_CHAT = { name: 'Group chat (47 unread)', texture: 'zigzag', color: '#ffd166', speed: 112, ping: false };
const NOTIFICATION = { name: 'Notification', texture: 'chaser', color: '#66f6ff', speed: 100, ping: true };
const ENEMY_TYPES = [REELS, GROUP_CHAT, NOTIFICATION];

const CHAOS_POPUPS = [
  'Someone is typing…',
  '47 unread',
  'Just 5 more mins',
  '+1 like',
  'New video (3 min)',
  'Your friends are online',
  'Trending: #ragebait',
  'One more episode',
  'Low battery 4%',
  'Reply to this?',
];

const OBSTACLES = [
  { x: 330, y: 280, w: 220, h: 56 },
  { x: 330, y: 580, w: 56, h: 240 },
  { x: 1270, y: 280, w: 220, h: 56 },
  { x: 1270, y: 580, w: 56, h: 240 },
  { x: 800, y: 260, w: 260, h: 56 },
  { x: 560, y: 580, w: 56, h: 220 },
  { x: 1040, y: 580, w: 56, h: 220 },
  { x: 800, y: 700, w: 200, h: 56 },
  { x: 560, y: 920, w: 160, h: 56 },
  { x: 1040, y: 920, w: 160, h: 56 },
];

const FONT = '"Trebuchet MS", Verdana, Arial, sans-serif';
const SEED_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const RULE_TEXT = 'Grab study items. Touch anything else and you die.';

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  makeSeed() {
    let s = '';
    for (let i = 0; i < 6; i++) s += SEED_CHARS[Math.floor(Math.random() * SEED_CHARS.length)];
    return s;
  }

  create(data) {
    // One seeded RNG per run. ?seed=CODE replays the same run.
    // A Daily Challenge run uses a seed built from today's date, so every player gets the same layout.
    const params = new URLSearchParams(window.location.search);
    const urlSeed = params.get('seed');
    this.mode = data && data.mode === 'daily' ? 'daily' : 'normal';
    this.dayStamp = (data && data.dayStamp) || dateStamp();
    if (urlSeed) this.seed = urlSeed.toUpperCase().slice(0, 12);
    else if (this.mode === 'daily') this.seed = (data && data.seed) || dailySeed(this.dayStamp);
    else this.seed = this.makeSeed();
    this.rng = new Phaser.Math.RandomDataGenerator([this.seed]);

    // Difficulty comes from the run director (or the fallback). Daily runs use one fixed config.
    const cfg = clampConfig(this.mode === 'daily' ? FALLBACK_CONFIG : data && data.config);
    this.director = cfg;
    this.aiSource = cfg.ai_source;
    this.enemySpeedMul = cfg.enemy_speed;
    this.spawnRate = cfg.spawn_rate;

    // Run state
    this.finished = false;
    this.finishedAt = 0;
    this.restarting = false;
    this.runToken = (this.runToken || 0) + 1;
    this.nextConfig = null;
    this.score = 0;
    this.comboMult = 1;
    this.bestMult = 1;
    this.fakeTaken = 0;
    this.elapsedMs = 0;
    this.speedScale = 1;
    this.invertUntil = 0;
    this.invertedVisual = false;
    this.killedBy = 'a distraction';
    this.closestApproach = Infinity;
    this.closestName = '';
    this.spawnedPickups = 0;
    this.pendingNotification = true;
    this.touchTarget = null;
    this.best = this.loadBest();

    this.reinforceTimer = 2600;
    this.pickupTimer = 700;
    this.chaosTimer = 600;
    this.shakeTimer = 1500;
    this.glows = [];
    this.labels = [];

    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setBackgroundColor('#0b0819');

    // Floor
    this.add.tileSprite(0, 0, W, H, 'grid').setOrigin(0).setDepth(0);
    this.add.rectangle(W / 2, H / 2, W - BORDER * 2, H - BORDER * 2, 0x120d2c, 0.35).setDepth(0);

    this.buildWalls();
    this.buildBursts();

    // Player: one life.
    this.player = this.physics.add.image(SPAWN.x, SPAWN.y, 'player').setDepth(20);
    this.player.body.setSize(34, 40, true);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.walls);
    this.addGlow('glow-blue', this.player, 0, 2, 1.15, 0.6, 4);

    // Groups
    this.pickups = this.physics.add.group({ allowGravity: false, immovable: true });
    this.enemies = this.physics.add.group({ allowGravity: false });

    // Placement order uses the seeded RNG: study items, then distractions.
    for (let i = 0; i < 3; i++) this.addPickup(false);
    this.spawnedPickups = 3;
    this.spawnEnemy(REELS, 560);
    this.spawnEnemy(GROUP_CHAT, 560);

    this.physics.add.overlap(this.player, this.pickups, (p, item) => this.onPickup(item));
    this.physics.add.overlap(this.player, this.enemies, (p, e) => this.onTouchEnemy(e));
    this.physics.add.collider(this.enemies, this.walls);

    // Camera follows smoothly
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    // Keyboard input
    this.cursors = this.input.keyboard.createCursorKeys();
    this.wasd = this.input.keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
    });
    this.input.keyboard.on('keydown', unlockAudio);
    this.input.keyboard.on('keydown-R', () => {
      if (this.finished) this.restartRun();
    });

    // Pointer / touch: hold or drag to move toward the finger. Tap anywhere to restart after a run.
    this.input.on('pointerdown', (pointer) => {
      unlockAudio();
      if (this.finished) {
        if (this.time.now - this.finishedAt >= 200) this.restartRun();
        return;
      }
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.touchTarget = { x: wp.x, y: wp.y, id: pointer.id };
    });
    this.input.on('pointermove', (pointer) => {
      if (this.finished || !this.touchTarget || pointer.id !== this.touchTarget.id || !pointer.isDown) return;
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
      this.touchTarget.x = wp.x;
      this.touchTarget.y = wp.y;
    });
    this.input.on('pointerup', (pointer) => {
      if (this.touchTarget && pointer.id === this.touchTarget.id) this.touchTarget = null;
    });

    this.buildHud();
    this.updateHud();
    this.showRunBanner();
  }

  // Instant restart. Daily runs replay the same daily seed. Normal runs use the Director plan.
  restartRun() {
    if (this.restarting) return;
    this.restarting = true;
    if (this.mode === 'daily') {
      this.scene.restart({ mode: 'daily', seed: this.seed, dayStamp: this.dayStamp, config: FALLBACK_CONFIG });
    } else {
      this.scene.restart({ config: this.nextConfig || FALLBACK_CONFIG });
    }
  }

  loadBest() {
    return readBest(bestKey(this.mode, this.dayStamp));
  }

  saveBest(value) {
    writeBest(bestKey(this.mode, this.dayStamp), value);
  }

  buildWalls() {
    this.walls = this.physics.add.staticGroup();

    const borders = [
      { x: W / 2, y: BORDER / 2, w: W, h: BORDER },
      { x: W / 2, y: H - BORDER / 2, w: W, h: BORDER },
      { x: BORDER / 2, y: H / 2, w: BORDER, h: H },
      { x: W - BORDER / 2, y: H / 2, w: BORDER, h: H },
    ];

    for (const r of borders) {
      const wall = this.add.rectangle(r.x, r.y, r.w, r.h, 0x1d1645, 1);
      wall.setStrokeStyle(3, 0x6a58ff, 0.9).setDepth(10);
      this.walls.add(wall);
    }

    for (const r of OBSTACLES) {
      const wall = this.add.rectangle(r.x, r.y, r.w, r.h, 0x2a2158, 1);
      wall.setStrokeStyle(3, 0x7462ff, 0.95).setDepth(10);
      this.walls.add(wall);

      if (r.w >= r.h) {
        this.add.rectangle(r.x, r.y, Math.min(24, r.w - 30), 6, 0x8d7bff, 0.7).setDepth(11);
      } else {
        this.add.rectangle(r.x, r.y, 6, Math.min(24, r.h - 30), 0x8d7bff, 0.7).setDepth(11);
      }
    }
  }

  buildBursts() {
    const base = {
      lifespan: { min: 280, max: 620 },
      speed: { min: 60, max: 280 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.3, end: 0 },
      alpha: { start: 1, end: 0 },
      emitting: false,
      blendMode: 'ADD',
    };
    this.burstCyan = this.add.particles(0, 0, 'spark', { ...base, tint: 0x66f6ff, lifespan: { min: 350, max: 750 }, speed: { min: 80, max: 320 } }).setDepth(70);
    this.burstRed = this.add.particles(0, 0, 'spark', { ...base, tint: 0xff4d6d }).setDepth(70);
    this.burstGold = this.add.particles(0, 0, 'spark', { ...base, tint: 0xffd166, lifespan: { min: 400, max: 900 }, speed: { min: 100, max: 380 } }).setDepth(70);
  }

  addGlow(texture, target, ox, oy, scale, alpha, depth) {
    const img = this.add.image(target.x + ox, target.y + oy, texture);
    img.setBlendMode(Phaser.BlendModes.ADD).setScale(scale).setAlpha(alpha).setDepth(depth);
    const link = { img, target, ox, oy, scale, alpha, phase: Math.random() * Math.PI * 2, pulse: 0 };
    this.glows.push(link);
    return link;
  }

  updateGlows(time) {
    const kept = [];
    for (const link of this.glows) {
      if (!link.target.active) {
        link.img.destroy();
        continue;
      }
      link.img.setPosition(link.target.x + link.ox, link.target.y + link.oy);
      if (link.pulse > 0) {
        link.img.setScale(link.scale * (1 + link.pulse * Math.sin(time / 240 + link.phase)));
      }
      kept.push(link);
    }
    this.glows = kept;
  }

  floatText(x, y, msg, color, size = 24, pop = false) {
    const t = this.add
      .text(x, y, msg, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color })
      .setOrigin(0.5)
      .setDepth(85);
    t.setStroke('#0b0819', pop ? 6 : 5);
    if (pop) {
      t.setScale(1.7);
      this.tweens.add({ targets: t, scale: 1, duration: 240, ease: 'Back.easeOut' });
    }
    this.tweens.add({
      targets: t,
      y: y - (pop ? 66 : 48),
      alpha: 0,
      delay: pop ? 260 : 0,
      duration: pop ? 950 : 1200,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy(),
    });
    return t;
  }

  addLabel(target, msg, color, oy = -44, size = 16) {
    const t = this.add
      .text(target.x, target.y + oy, msg, {
        fontFamily: FONT,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color,
      })
      .setOrigin(0.5, 1)
      .setDepth(45);
    t.setStroke('#0b0819', 5);
    this.labels.push({ target, text: t, oy });
    return t;
  }

  updateLabels() {
    const kept = [];
    for (const link of this.labels) {
      if (!link.target.active) {
        link.text.destroy();
        continue;
      }
      link.text.setPosition(link.target.x, link.target.y + link.oy);
      kept.push(link);
    }
    this.labels = kept;
  }

  flashBanner(text, color, y = 150, holdMs = 1500, size = 34) {
    const banner = this.add
      .text(VIEW_W / 2, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(130)
      .setAlpha(0);
    banner.setStroke('#0b0819', 6);
    banner.setShadow(0, 0, color, 18, true, true);
    this.tweens.add({ targets: banner, alpha: 1, scale: { from: 1.3, to: 1 }, duration: 220, ease: 'Back.easeOut' });
    this.tweens.add({ targets: banner, alpha: 0, delay: holdMs, duration: 380, onComplete: () => banner.destroy() });
  }

  // Director banner at the start of every run.
  showRunBanner() {
    const source = this.aiSource === 'groq' ? 'LIVE AI (GROQ)' : 'FALLBACK';
    const head =
      this.mode === 'daily'
        ? `DAILY CHALLENGE  ·  SEED ${this.seed}  ·  SAME LAYOUT FOR EVERYONE`
        : `RUN DIRECTOR  ·  ${source}`;
    const strip = this.add.rectangle(VIEW_W / 2, 128, 780, 56, 0x070514, 0.86).setScrollFactor(0).setDepth(128).setAlpha(0);
    const line1 = this.add
      .text(VIEW_W / 2, 113, head, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#8f88c7' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(129)
      .setAlpha(0);
    const line2 = this.add
      .text(VIEW_W / 2, 136, `“${this.director.taunt}”`, {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold italic',
        color: '#ffb3c0',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(129)
      .setAlpha(0);
    const items = [strip, line1, line2];
    this.tweens.add({ targets: items, alpha: 1, duration: 260 });
    this.tweens.add({ targets: items, alpha: 0, delay: 2400, duration: 420, onComplete: () => items.forEach((o) => o.destroy()) });
  }

  // Small harmless popups that fill the screen as the run goes on.
  spawnChaosPopup(text = null, color = null) {
    const msg = text || this.rng.pick(CHAOS_POPUPS);
    const col = color || this.rng.pick(['#ffb3c0', '#ffd166', '#a6fbff', '#ffffff']);
    const t = this.add
      .text(this.rng.between(100, VIEW_W - 100), this.rng.between(100, VIEW_H - 70), msg, {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: col,
        backgroundColor: '#120d2c',
        padding: { x: 6, y: 3 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(60)
      .setAlpha(0.85)
      .setAngle(this.rng.realInRange(-4, 4));
    this.tweens.add({
      targets: t,
      alpha: 0,
      y: t.y - 36,
      duration: 1250,
      ease: 'Sine.easeIn',
      onComplete: () => t.destroy(),
    });
  }

  // Finds a random point that is inside the arena and not inside or too close to a wall.
  pickOpenPoint(avoid, minDist, clearance) {
    for (let i = 0; i < 1000; i++) {
      const x = this.rng.between(BORDER + 80, W - BORDER - 80);
      const y = this.rng.between(BORDER + 80, H - BORDER - 80);
      let ok = true;

      for (const r of OBSTACLES) {
        if (
          x > r.x - r.w / 2 - clearance &&
          x < r.x + r.w / 2 + clearance &&
          y > r.y - r.h / 2 - clearance &&
          y < r.y + r.h / 2 + clearance
        ) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      for (const a of avoid) {
        if (Phaser.Math.Distance.Between(x, y, a.x, a.y) < Math.max(minDist, a.dist || 0)) {
          ok = false;
          break;
        }
      }
      if (ok) return { x, y };
    }
    return { x: 800, y: 400 };
  }

  // ------------------------------------------------------------------ Pickups

  fakeTint(elapsed) {
    if (elapsed < 10) return 0xff9fc0;
    if (elapsed < 22) return 0xffc4da;
    return 0xfff2f8;
  }

  addPickup(fake) {
    const avoid = [{ x: this.player.x, y: this.player.y, dist: 150 }];
    for (const p of this.pickups.getChildren()) if (p.active) avoid.push({ x: p.x, y: p.y, dist: 130 });
    const p = this.pickOpenPoint(avoid, 150, 56);
    const elapsed = this.elapsedMs / 1000;
    const baseLabel = this.rng.pick(STUDY_ITEMS);

    const pickup = this.physics.add.image(p.x, p.y, 'crystal').setDepth(22);
    pickup.body.setSize(30, 42, true);
    pickup.body.setAllowGravity(false);
    pickup.body.setImmovable(true);

    if (fake) {
      const label = this.rng.pick(FAKE_RULES)(baseLabel, elapsed);
      pickup.setData('kind', 'fake');
      pickup.setData('name', label);
      // Early fakes look clearly different. Late fakes look almost the same as real study items.
      pickup.setTint(this.fakeTint(elapsed));
      this.addGlow(elapsed < 10 ? 'glow-gold' : 'glow-cyan', pickup, 0, 0, 1.35, 0.7, 5).pulse = 0.14;
      this.addLabel(pickup, label, elapsed < 14 ? '#ffb3c0' : '#e6fbff', -50, 16);
    } else {
      pickup.setData('kind', 'study');
      pickup.setData('name', baseLabel);
      this.addGlow('glow-cyan', pickup, 0, 0, 1.35, 0.75, 5).pulse = 0.16;
      this.addLabel(pickup, baseLabel, '#a6fbff', -50, 16);
    }

    this.pickups.add(pickup);
    this.tweens.add({
      targets: pickup,
      y: p.y - 8,
      duration: 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  maybeSpawnPickup() {
    const active = this.pickups.getChildren().filter((p) => p.active);
    if (active.length >= MAX_PICKUPS) return;
    const studies = active.filter((p) => p.getData('kind') === 'study').length;
    const elapsed = this.elapsedMs / 1000;
    let fake = false;
    if (studies > 0) {
      const chance = elapsed < 6 ? 0.12 : Math.min(0.42, 0.14 + elapsed * 0.007);
      fake = this.rng.frac() < chance;
    }
    this.spawnedPickups += 1;
    this.addPickup(fake);
  }

  onPickup(item) {
    if (this.finished || !item.active) return;
    const x = item.x;
    const y = item.y;
    const kind = item.getData('kind');
    const name = item.getData('name');
    item.disableBody(true, true);
    item.destroy();

    if (kind === 'study') {
      // Each grab is +1 score and raises the combo multiplier.
      this.score += 1;
      this.comboMult = Math.min(MAX_COMBO, this.comboMult + 1);
      if (this.comboMult > this.bestMult) this.bestMult = this.comboMult;
      sfxPickup();
      if (this.comboMult > 1) sfxCombo();
      this.burstCyan.emitParticleAt(x, y, 18);
      this.burstGold.emitParticleAt(x, y, 8);
      this.cameras.main.flash(80, 70, 200, 255);
      this.floatText(x, y - 46, `+1  ${name}`, '#66f6ff', 24, true);
      if (this.comboMult > 1) this.floatText(x, y - 82, `COMBO ×${this.comboMult}!`, '#ffd166', 22);
    } else {
      // Fake bait: breaks the combo and spawns a swarm.
      this.fakeTaken += 1;
      const hadCombo = this.comboMult;
      this.comboMult = 1;
      const swarm = 3 + Math.min(2, Math.floor(this.elapsedMs / 15000));
      this.burstRed.emitParticleAt(x, y, 26);
      this.burstGold.emitParticleAt(x, y, 12);
      this.cameras.main.shake(420, 0.03);
      this.cameras.main.flash(160, 255, 45, 80);
      this.floatText(x, y - 46, `FAKE!  +${swarm} DISTRACTIONS`, '#ff4d6d', 26, true);
      if (hadCombo > 1) this.floatText(x, y - 82, 'COMBO BROKEN', '#ff8fa3', 20);
      for (let i = 0; i < swarm; i++) {
        const def = this.rng.frac() < 0.25 ? NOTIFICATION : this.rng.pick([REELS, GROUP_CHAT]);
        this.spawnEnemy(def, 320);
      }
      for (let i = 0; i < 5; i++) this.spawnChaosPopup();
      sfxTrap();
    }

    this.updateHud();
  }

  // ------------------------------------------------------------------ Distractions

  spawnEnemy(def, avoidDist) {
    const p = this.pickOpenPoint([{ x: this.player.x, y: this.player.y, dist: avoidDist }], avoidDist, 46);
    const e = this.physics.add.image(p.x, p.y, def.texture).setDepth(21);
    e.body.setSize(34, 34, true);
    e.setBounce(1, 1);
    e.setCollideWorldBounds(true);
    e.setData('def', def);
    e.setData('nextPingAt', 0);
    this.enemies.add(e);
    if (def === NOTIFICATION) {
      e.setTint(0x66f6ff);
      this.addGlow('glow-cyan', e, 0, 2, 1.2, 0.55, 6).pulse = 0.14;
    } else if (def === REELS) {
      this.addGlow('glow-red', e, 0, 2, 1.2, 0.6, 6);
    } else {
      this.addGlow('glow-gold', e, 0, 0, 1.05, 0.55, 6).pulse = 0.12;
    }
    this.addLabel(e, def.name, def.color, -42, 16);
    return e;
  }

  countEnemies() {
    let n = 0;
    for (const e of this.enemies.getChildren()) if (e.active) n += 1;
    return n;
  }

  triggerPing(e, time) {
    e.setData('nextPingAt', time + 5000);
    this.invertUntil = time + 1300;
    const player = this.player;
    this.floatText(player.x, player.y - 66, 'NOTIFICATION! CONTROLS FLIPPED!', '#66f6ff', 22, true);
    this.cameras.main.shake(240, 0.016);
    this.cameras.main.flash(120, 70, 200, 255);
    for (let i = 0; i < 3; i++) this.spawnChaosPopup('47 unread', '#66f6ff');
    sfxCombo();
  }

  onTouchEnemy(e) {
    if (this.finished || !e.active) return;
    const def = e.getData('def');
    this.killedBy = def.name;
    this.endRun();
  }

  // ------------------------------------------------------------------ HUD

  buildHud() {
    this.add.rectangle(0, 0, VIEW_W, HUD_H, 0x070514, 1).setOrigin(0).setScrollFactor(0).setDepth(110);
    this.add.rectangle(0, HUD_H, VIEW_W, 2, 0x6a58ff, 0.55).setOrigin(0).setScrollFactor(0).setDepth(111);

    this.scoreText = this.add
      .text(20, 12, 'SCORE 0', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffd166' })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.comboText = this.add
      .text(190, 18, 'COMBO ×1', { fontFamily: FONT, fontSize: '20px', fontStyle: 'bold', color: '#b9b3e6' })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.timeText = this.add
      .text(VIEW_W / 2, 14, 'TIME 0.0', { fontFamily: FONT, fontSize: '26px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.bestText = this.add
      .text(VIEW_W - 20, 8, 'BEST 0', { fontFamily: FONT, fontSize: '19px', fontStyle: 'bold', color: '#ffd166' })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.fakeText = this.add
      .text(VIEW_W - 20, 34, 'FAKE BAIT 0', { fontFamily: FONT, fontSize: '14px', fontStyle: 'bold', color: '#ff8fa3' })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(120);

    this.statusText = this.add
      .text(VIEW_W / 2, 74, '', { fontFamily: FONT, fontSize: '16px', fontStyle: 'bold', color: '#66f6ff' })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(120);

    this.add
      .text(VIEW_W / 2, VIEW_H - 10, RULE_TEXT, {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#d9d4ff',
      })
      .setOrigin(0.5, 1)
      .setAlpha(0.9)
      .setStroke('#0b0819', 4)
      .setScrollFactor(0)
      .setDepth(120);

    this.add
      .text(VIEW_W - 14, VIEW_H - 8, `SEED ${this.seed}`, {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#8f88c7',
      })
      .setOrigin(1, 1)
      .setAlpha(0.65)
      .setScrollFactor(0)
      .setDepth(120);
  }

  updateHud(time = this.time.now) {
    this.scoreText.setText(`SCORE ${this.score}`);
    const comboColors = ['#b9b3e6', '#ffd166', '#ffb347', '#ff8fa3', '#ff5c7a'];
    this.comboText.setText(`COMBO ×${this.comboMult}`).setColor(comboColors[this.comboMult - 1] || '#ff5c7a');
    this.timeText.setText(`TIME ${(this.elapsedMs / 1000).toFixed(1)}`);
    this.bestText.setText(`BEST ${Math.max(this.best, this.score)}`);
    this.fakeText.setText(`FAKE BAIT ${this.fakeTaken}`);
    this.statusText.setText(
      time < this.invertUntil ? `CONTROLS FLIPPED ${((this.invertUntil - time) / 1000).toFixed(1)}s` : ''
    );
  }

  // ------------------------------------------------------------------ Main loop

  update(time, delta) {
    this.updateGlows(time);
    this.updateLabels();

    if (this.finished) return;

    this.elapsedMs += delta;
    const elapsed = this.elapsedMs / 1000;
    this.speedScale = 1 + elapsed / 26;
    const player = this.player;

    // Movement: keys or touch target. Notification ping inverts the direction for a moment.
    const left = this.cursors.left.isDown || this.wasd.left.isDown;
    const right = this.cursors.right.isDown || this.wasd.right.isDown;
    const up = this.cursors.up.isDown || this.wasd.up.isDown;
    const down = this.cursors.down.isDown || this.wasd.down.isDown;
    const dir = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0));

    if (dir.lengthSq() === 0 && this.touchTarget) {
      const dx = this.touchTarget.x - player.x;
      const dy = this.touchTarget.y - player.y;
      if (Math.hypot(dx, dy) > 8) dir.set(dx, dy);
    }

    const inverted = time < this.invertUntil;
    if (inverted) dir.scale(-1);
    if (dir.lengthSq() > 0) dir.normalize().scale(PLAYER_SPEED);
    player.setVelocity(dir.x, dir.y);
    if (dir.x < -1) player.setFlipX(true);
    else if (dir.x > 1) player.setFlipX(false);
    player.setAngle(dir.lengthSq() > 0 ? Math.sin(time / 70) * 3 : 0);

    if (inverted && !this.invertedVisual) {
      this.invertedVisual = true;
      player.setTint(0x66f6ff);
    } else if (!inverted && this.invertedVisual) {
      this.invertedVisual = false;
      player.clearTint();
    }

    // Distractions: all chase the player and speed up over time.
    const maxSpeed = PLAYER_SPEED * ESCAPE_FACTOR;
    const enemies = this.enemies.getChildren();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      const def = e.getData('def');
      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      if (dist < this.closestApproach) {
        this.closestApproach = dist;
        this.closestName = def.name;
      }
      const sp = Math.min(def.speed * this.enemySpeedMul * this.speedScale, maxSpeed);
      e.setVelocity((dx / dist) * sp, (dy / dist) * sp);
      e.setFlipX(dx < 0);
      e.setAngle(Math.sin(time / 110 + i * 2) * 6);

      if (def.ping && dist < NOTIFY_RADIUS && time >= e.getData('nextPingAt')) {
        this.triggerPing(e, time);
      }
    }

    // Reinforcements arrive faster and the crowd grows as the run goes on.
    this.reinforceTimer -= delta;
    if (this.reinforceTimer <= 0) {
      const interval = Math.max(1400, 3600 - elapsed * 70) / this.spawnRate;
      this.reinforceTimer += interval;
      const cap = Math.min(MAX_ENEMIES, 3 + Math.floor(elapsed / 5));
      if (this.countEnemies() < cap) {
        const def = this.pendingNotification ? NOTIFICATION : this.rng.pick(ENEMY_TYPES);
        this.pendingNotification = false;
        const e = this.spawnEnemy(def, 460);
        this.floatText(e.x, e.y - 66, `${def.name} joined!`, def.color, 18);
      }
    }

    // Pickups keep spawning.
    this.pickupTimer -= delta;
    if (this.pickupTimer <= 0) {
      this.pickupTimer = PICKUP_INTERVAL_MS;
      this.maybeSpawnPickup();
    }

    // Chaos: harmless popup spam and small screen shakes grow with time.
    if (elapsed > 5) {
      this.chaosTimer -= delta;
      if (this.chaosTimer <= 0) {
        this.chaosTimer = Math.max(450, 1300 - elapsed * 22);
        this.spawnChaosPopup();
      }
    }
    if (elapsed > 8) {
      this.shakeTimer -= delta;
      if (this.shakeTimer <= 0) {
        this.shakeTimer = 2200;
        this.cameras.main.shake(110, Math.min(0.011, 0.003 + elapsed * 0.0002));
      }
    }

    this.updateHud(time);
  }

  // ------------------------------------------------------------------ Game over

  buildNearMiss(newBest, prevBest) {
    const lines = [];
    if (!newBest && prevBest > 0) {
      const gap = prevBest - this.score;
      lines.push(`Missed your best by ${gap} study item${gap === 1 ? '' : 's'}`);
    } else if (newBest && prevBest > 0) {
      lines.push(`New best! +${this.score - prevBest} over your old record`);
    }
    if (this.score === 0) lines.push('You died before the first study item');
    if (this.fakeTaken > 0) lines.push(`${this.fakeTaken === 1 ? 'ONE fake bait' : `${this.fakeTaken} fake baits`} grabbed — the label is the tell`);
    if (this.closestApproach < 70 && this.closestName) lines.push(`${this.closestName} missed you by a few pixels`);
    return lines.slice(0, 2);
  }

  endRun() {
    if (this.finished) return;
    this.finished = true;
    this.finishedAt = this.time.now;
    this.touchTarget = null;

    const player = this.player;
    player.setVelocity(0, 0).setAlpha(1);
    for (const e of this.enemies.getChildren()) e.setVelocity(0, 0);

    const prevBest = this.best;
    let newBest = false;
    if (this.score > this.best) {
      this.best = this.score;
      newBest = true;
      this.saveBest(this.best);
    }

    this.burstRed.emitParticleAt(player.x, player.y, 46);
    this.cameras.main.shake(480, 0.034);
    this.cameras.main.flash(200, 255, 45, 80);
    sfxHit();
    sfxLose();
    this.updateHud();
    this.showOverlay(newBest, prevBest);

    // Ask the run director for the next run's settings. The answer is optional:
    // requestDirector always resolves to a valid config (Groq answer or fallback).
    const summary = {
      time_survived: Math.round(this.elapsedMs / 1000),
      damage_taken: 1,
      chests_opened: 0,
      crystals_collected: this.score,
      bait_taken: this.fakeTaken,
      score: this.score,
      outcome: 'knockout',
    };
    const token = this.runToken;
    requestDirector(summary).then((cfg) => {
      if (token !== this.runToken) return;
      this.nextConfig = cfg;
      this.aiSource = cfg.ai_source;
      if (this.directorLabel && this.directorLabel.active) {
        this.directorLabel.setText(cfg.ai_source === 'groq' ? 'RUN DIRECTOR  ·  LIVE AI (GROQ)' : 'RUN DIRECTOR  ·  FALLBACK');
      }
      if (this.tauntText && this.tauntText.active) {
        this.tauntText.setText(`“${cfg.taunt}”`);
        if (this.mode === 'daily') {
          this.planText.setText('DAILY CHALLENGE  ·  same seed for everyone. The next daily run uses the same layout.');
        } else {
          this.planText.setText(
            `NEXT RUN  ·  enemy speed ×${cfg.enemy_speed.toFixed(2)}  ·  distractions arrive ${cfg.spawn_rate.toFixed(2)}× faster`
          );
        }
      }
    });
  }

  showOverlay(newBest, prevBest) {
    const accent = 0xff4d6d;

    this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x05030f, 0.84).setOrigin(0).setScrollFactor(0).setDepth(150);

    const panel = this.add.rectangle(VIEW_W / 2, 300, 720, 560, 0x140f2e, 0.98);
    panel.setStrokeStyle(3, accent, 0.95).setScrollFactor(0).setDepth(151);

    const title = this.add
      .text(VIEW_W / 2, 62, 'GAME OVER', {
        fontFamily: FONT,
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#ff4d6d',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);
    title.setShadow(0, 0, '#ff2d55', 26, true, true);

    // Cause of death by name.
    this.add
      .text(VIEW_W / 2, 112, `Killed by: ${this.killedBy}`, {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffb3c0',
        align: 'center',
        wordWrap: { width: 650 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    const scoreLine = newBest
      ? `Score: ${this.score}   ·   Best: ${this.best}   ★ NEW BEST! ★`
      : `Score: ${this.score}   ·   Best: ${this.best}`;
    this.add
      .text(VIEW_W / 2, 156, scoreLine, {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: newBest ? '#7dffb2' : '#ffd166',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    // Near-miss line(s) for this run.
    const nearMiss = this.buildNearMiss(newBest, prevBest);
    if (nearMiss.length) {
      this.add
        .text(VIEW_W / 2, 188, nearMiss.join('\n'), {
          fontFamily: FONT,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#a6fbff',
          align: 'center',
          lineSpacing: 2,
          wordWrap: { width: 660 },
        })
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(152);
    }

    this.add
      .text(
        VIEW_W / 2,
        252,
        `Survived ${(this.elapsedMs / 1000).toFixed(1)}s   ·   Best combo ×${this.bestMult}   ·   Fake bait ${this.fakeTaken}`,
        { fontFamily: FONT, fontSize: '15px', color: '#b9b3e6' }
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add.rectangle(VIEW_W / 2, 278, 620, 1, accent, 0.35).setScrollFactor(0).setDepth(152);

    // Run director: taunt and the next run's settings.
    this.directorLabel = this.add
      .text(VIEW_W / 2, 292, `RUN DIRECTOR  ·  ${this.aiSource === 'groq' ? 'LIVE AI (GROQ)' : 'FALLBACK'}`, {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#8f88c7',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.tauntText = this.add
      .text(VIEW_W / 2, 312, 'The Director is sizing up your run...', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold italic',
        color: '#ffb3c0',
        align: 'center',
        wordWrap: { width: 660 },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(152);

    this.planText = this.add
      .text(VIEW_W / 2, 360, 'Next-run settings load in a moment.', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#9d95d8',
        align: 'center',
        wordWrap: { width: 660 },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(152);

    // Restart button. Tap anywhere or press R.
    const btn = this.add.rectangle(VIEW_W / 2, 448, 340, 52, accent, 0.16).setScrollFactor(0).setDepth(152);
    btn.setStrokeStyle(3, accent, 1);
    btn.setInteractive({ useHandCursor: true });
    this.add
      .text(VIEW_W / 2, 448, 'RESTART  (R / TAP)', {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(153);
    btn.on('pointerover', () => btn.setFillStyle(accent, 0.35));
    btn.on('pointerout', () => btn.setFillStyle(accent, 0.16));
    btn.on('pointerdown', () => this.restartRun());

    this.add
      .text(VIEW_W / 2, 490, 'Tap anywhere or press R to restart instantly', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#8f88c7',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add
      .text(
        VIEW_W / 2,
        514,
        `Run seed: ${this.seed}${this.mode === 'daily' ? '  ·  DAILY CHALLENGE' : ''}   ·   add ?seed=${this.seed} to the URL to replay`,
        { fontFamily: FONT, fontSize: '12px', color: '#6f68a8' }
      )
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);
  }
}
