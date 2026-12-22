import Phaser from 'phaser';
import {
  unlockAudio,
  sfxPickup,
  sfxHit,
  sfxWin,
  sfxLose,
  sfxTick,
  sfxChest,
  sfxPowerup,
  sfxScore,
  sfxTrap,
  sfxBoss,
  sfxCharge,
  sfxDash,
  sfxBossHit,
  sfxBossDown,
  sfxShot,
  sfxBlock,
  sfxCombo,
  sfxWave,
} from '../audio.js';
import { requestDirector, clampConfig, FALLBACK_CONFIG } from '../director.js';
import { dateStamp, dailySeed, bestKey, readBest, writeBest } from '../daily.js';

const W = 1600;
const H = 1100;
const VIEW_W = 960;
const VIEW_H = 600;
const BORDER = 48;
const PLAYER_SPEED = 250;
const SPEED_BOOST = 1.4;
const ROUND_TIME = 60;
const BOSS_OVERTIME = 20;
const CRYSTAL_COUNT = 3;
const REINFORCE_BASE_MS = 24000;
const MAX_HEALTH = 3;
const MAX_HEARTS_CAP = 5;
const CHASER_SPEED = 125;
const ZIGZAG_SPEED = 235;
const MAX_EXTRA_ENEMIES = 7;
const BOSS_CHASE_SPEED = 85;
const BOSS_CHARGE_SPEED = 430;
const BOSS_SHOT_SPEED = 225;
const BOSS_HP = 100;
const BOSS_SLAM_DAMAGE = 25;
const STUDY_ITEMS = ['Chapter 4', 'Formula sheet', 'Unit 2 notes'];
const ENEMY_NAMES = [
  { name: 'Reels', color: '#ff8fa3' },
  { name: 'Group chat (47 unread)', color: '#ffd166' },
  { name: 'Notification', color: '#66f6ff' },
  { name: 'Just 5 more mins', color: '#ffe14d' },
];
const COMBO_LEVEL_MS = 4500;
const MAX_MULT = 5;
const COMBO_NEAR_DIST = 150;
const WAVE_FIRST_MS = 12000;
const WAVE_EVERY_MS = 13000;
const WAVE_WARN_MS = 2500;
const MAX_WAVES = 6;
const BAIT_RESPAWN_MS = 6000;
const HUD_H = 64;

const SPAWN = { x: 800, y: 950 };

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

    // Difficulty for this run comes from the run director (or the fallback).
    // Daily runs use one fixed difficulty so every player plays the same run.
    const cfg = clampConfig(this.mode === 'daily' ? FALLBACK_CONFIG : data && data.config);
    this.director = cfg;
    this.aiSource = cfg.ai_source;
    this.enemySpeedMul = cfg.enemy_speed;
    this.chestCount = cfg.chest_count;
    this.baseReinforceEvery = Math.round(REINFORCE_BASE_MS / cfg.spawn_rate);
    this.reinforceEvery = this.baseReinforceEvery;
    this.reinforceTimer = this.reinforceEvery;

    // Run stats for the director summary.
    this.damageTaken = 0;
    this.chestsOpened = 0;
    this.baitTaken = 0;
    this.bait = null;
    this.baitRespawnAt = 0;
    this.totalTime = ROUND_TIME;
    this.nextConfig = null;
    this.runToken = (this.runToken || 0) + 1;

    this.finished = false;
    this.score = 0;
    this.health = MAX_HEALTH;
    this.collected = 0;
    this.timeLeft = ROUND_TIME;
    this.lastTickSecond = Math.ceil(ROUND_TIME);
    this.invulnUntil = 0;
    this.knockbackUntil = 0;
    this.speedUntil = 0;
    this.shieldUntil = 0;
    this.glows = [];
    this.labels = [];
    this.mult = 1;
    this.comboMeter = 0;
    this.elapsedMs = 0;
    this.wave = 1;
    this.waveSpeedMul = 1;
    this.nextWaveAt = WAVE_FIRST_MS;
    this.waveWarned = false;
    this.recordPace = false;
    this.enemyNameIndex = 0;
    this.chasers = [];
    this.zigzags = [];
    this.boss = null;
    this.bossAimLine = null;
    this.best = this.loadBest();

    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setBackgroundColor('#0b0819');

    // Floor
    this.add.tileSprite(0, 0, W, H, 'grid').setOrigin(0).setDepth(0);
    this.add.rectangle(W / 2, H / 2, W - BORDER * 2, H - BORDER * 2, 0x120d2c, 0.35).setDepth(0);

    this.buildWalls();
    this.buildBursts();

    // Player
    this.player = this.physics.add.image(SPAWN.x, SPAWN.y, 'player').setDepth(20);
    this.player.body.setSize(34, 40, true);
    this.player.setCollideWorldBounds(true);
    this.physics.add.collider(this.player, this.walls);
    this.addGlow('glow-blue', this.player, 0, 2, 1.15, 0.6, 4);

    // Shield ring, shown only when the shield power-up is active.
    this.shieldRing = this.add
      .image(this.player.x, this.player.y, 'glow-cyan')
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(1.7)
      .setAlpha(0.55)
      .setDepth(5)
      .setVisible(false);

    // Groups
    this.crystals = this.physics.add.group({ allowGravity: false, immovable: true });
    this.chests = this.physics.add.group({ allowGravity: false, immovable: true });
    this.baits = this.physics.add.group({ allowGravity: false, immovable: true });
    this.enemies = this.physics.add.group({ allowGravity: false });
    this.bossShots = this.physics.add.group({ allowGravity: false });

    // Placement order uses the seeded RNG: study items, chests, bait, then enemies.
    this.spawnCrystals();
    this.spawnChests();
    this.spawnBait();
    this.spawnEnemies();

    this.physics.add.overlap(this.player, this.crystals, (p, crystal) => this.onCollect(crystal));
    this.physics.add.overlap(this.player, this.chests, (p, chest) => this.openChest(chest));
    this.physics.add.overlap(this.player, this.baits, (p, bait) => this.onBait(bait));
    this.physics.add.overlap(this.player, this.enemies, (p, enemy) => this.onPlayerHit(enemy));
    this.physics.add.overlap(this.player, this.bossShots, (p, shot) => {
      if (this.onPlayerHit(shot)) shot.destroy();
    });
    this.physics.add.collider(this.enemies, this.walls);
    this.physics.add.collider(this.bossShots, this.walls, (shot) => shot.destroy());

    // Camera follows smoothly
    this.cameras.main.startFollow(this.player, true, 0.08, 0.08);
    this.cameras.main.setRoundPixels(true);

    // Input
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
    this.input.keyboard.on('keydown-C', () => {
      if (this.finished) this.copyResult();
    });
    this.input.on('pointerdown', unlockAudio);

    this.buildHud();
    this.updateHud();
    this.showRunBanner();
  }

  // Instant restart. Daily runs replay the same daily seed. Normal runs use the Director plan.
  restartRun() {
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

      // Inner detail, purely visual.
      const detail = this.add.rectangle(r.x, r.y, r.w - 16, r.h - 16, 0x000000, 0);
      detail.setStrokeStyle(2, 0x44368f, 0.8).setDepth(10);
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
    this.burstPurple = this.add.particles(0, 0, 'spark', { ...base, tint: 0xb388ff }).setDepth(70);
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

  // World labels for study items, distractions and bait. They follow their target and disappear with it.
  addLabel(target, msg, color, oy = -44, size = 15) {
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

  nextEnemyName() {
    const entry = ENEMY_NAMES[this.enemyNameIndex % ENEMY_NAMES.length];
    this.enemyNameIndex += 1;
    return entry;
  }

  // True when an active distraction is close to the player. Close dodges fill the combo faster.
  nearEnemy(player) {
    for (const e of this.enemies.getChildren()) {
      if (!e.active) continue;
      if (Phaser.Math.Distance.Between(player.x, player.y, e.x, e.y) <= COMBO_NEAR_DIST) return true;
    }
    return false;
  }

  // Combo multiplier drops back to ×1 on a hit, a taken bait, or a trap chest.
  resetCombo(x, y) {
    const had = this.mult > 1;
    this.mult = 1;
    this.comboMeter = 0;
    if (had) this.floatText(x, y - 82, 'COMBO RESET', '#ff4d6d', 24, true);
  }

  // Short screen-space banner used for wave warnings and record pace.
  flashBanner(text, color, y = 170, holdMs = 1500, size = 34) {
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
    const strip = this.add.rectangle(VIEW_W / 2, 132, 780, 56, 0x070514, 0.86).setScrollFactor(0).setDepth(128).setAlpha(0);
    const line1 = this.add
      .text(VIEW_W / 2, 117, head, { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#8f88c7' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(129)
      .setAlpha(0);
    const line2 = this.add
      .text(VIEW_W / 2, 140, `“${this.director.taunt}”`, {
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
    this.tweens.add({ targets: items, alpha: 0, delay: 2500, duration: 420, onComplete: () => items.forEach((o) => o.destroy()) });
  }

  showWaveWarning(n) {
    const t = this.add
      .text(VIEW_W / 2, 196, `WAVE ${n} INCOMING  ·  DISTRACTIONS SPEED UP`, {
        fontFamily: FONT,
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffd166',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(130)
      .setAlpha(0);
    t.setStroke('#0b0819', 6);
    this.tweens.add({ targets: t, alpha: 1, duration: 180 });
    this.tweens.add({ targets: t, alpha: 0, delay: 1700, duration: 300, onComplete: () => t.destroy() });
    sfxWave();
  }

  // Each wave makes distractions a little faster and reinforcements a little more frequent.
  applyWave() {
    this.wave += 1;
    this.nextWaveAt += WAVE_EVERY_MS;
    this.waveWarned = false;
    this.waveSpeedMul = 1 + (this.wave - 1) * 0.05;
    this.reinforceEvery = Math.max(7000, Math.round(this.baseReinforceEvery / (1 + (this.wave - 1) * 0.12)));
    const player = this.player;
    this.floatText(player.x, player.y - 70, `WAVE ${this.wave}!  DISTRACTIONS SPEED UP`, '#ff8fa3', 24, true);
    this.cameras.main.shake(160, 0.008);
    if (this.countMinions() < MAX_EXTRA_ENEMIES) this.spawnExtraEnemy();
    sfxWave();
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
    // Fallback: an open spot near the top center.
    return { x: 800, y: 400 };
  }

  spawnCrystals() {
    const avoid = [{ x: SPAWN.x, y: SPAWN.y, dist: 220 }];
    for (let i = 0; i < CRYSTAL_COUNT; i++) {
      const p = this.pickOpenPoint(avoid, 200, 60);
      avoid.push({ x: p.x, y: p.y, dist: 200 });

      const crystal = this.physics.add.image(p.x, p.y, 'crystal').setDepth(22);
      crystal.body.setSize(30, 42, true);
      crystal.body.setAllowGravity(false);
      crystal.body.setImmovable(true);
      crystal.setData('name', STUDY_ITEMS[i % STUDY_ITEMS.length]);
      this.crystals.add(crystal);

      this.addGlow('glow-cyan', crystal, 0, 0, 1.35, 0.75, 5).pulse = 0.16;
      this.addLabel(crystal, STUDY_ITEMS[i % STUDY_ITEMS.length], '#a6fbff', -50, 16);
      this.tweens.add({
        targets: crystal,
        y: p.y - 8,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  spawnChests() {
    const avoid = [{ x: SPAWN.x, y: SPAWN.y, dist: 220 }];
    for (const c of this.crystals.getChildren()) avoid.push({ x: c.x, y: c.y, dist: 150 });

    for (let i = 0; i < this.chestCount; i++) {
      const p = this.pickOpenPoint(avoid, 180, 60);
      avoid.push({ x: p.x, y: p.y, dist: 200 });

      // The outcome is fixed at spawn by the seeded RNG, but stays hidden until it opens.
      const roll = this.rng.frac();
      let outcome;
      if (roll < 0.35) outcome = 'powerup';
      else if (roll < 0.7) outcome = 'score';
      else outcome = 'trap';
      const power = outcome === 'powerup' ? this.rng.pick(['speed', 'shield', 'heart']) : null;

      const chest = this.physics.add.image(p.x, p.y, 'chest').setDepth(19);
      chest.body.setSize(44, 38, true);
      chest.body.setAllowGravity(false);
      chest.body.setImmovable(true);
      chest.setData('outcome', outcome);
      chest.setData('power', power);
      this.chests.add(chest);

      this.addGlow('glow-gold', chest, 0, 2, 1.05, 0.55, 5).pulse = 0.14;
      this.tweens.add({
        targets: chest,
        scaleX: 1.05,
        scaleY: 0.95,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
  }

  spawnBait() {
    const avoid = [{ x: SPAWN.x, y: SPAWN.y, dist: 260 }];
    for (const c of this.crystals.getChildren()) if (c.active) avoid.push({ x: c.x, y: c.y, dist: 140 });
    for (const c of this.chests.getChildren()) if (c.active) avoid.push({ x: c.x, y: c.y, dist: 140 });
    const p = this.pickOpenPoint(avoid, 200, 60);

    const bait = this.physics.add.image(p.x, p.y, 'bait').setDepth(20);
    bait.body.setSize(44, 44, true);
    bait.body.setAllowGravity(false);
    bait.body.setImmovable(true);
    this.baits.add(bait);
    this.bait = bait;

    this.addGlow('glow-gold', bait, 0, 0, 1.7, 0.85, 5).pulse = 0.22;
    this.addLabel(bait, 'FREE DOUBLE POINTS', '#ffe14d', -46, 17);
    this.tweens.add({
      targets: bait,
      scaleX: 1.12,
      scaleY: 1.12,
      duration: 520,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  onBait(bait) {
    if (this.finished || !bait.active) return;
    const x = bait.x;
    const y = bait.y;
    bait.disableBody(true, true);
    bait.destroy();
    this.bait = null;
    this.baitTaken += 1;
    this.baitRespawnAt = this.time.now + BAIT_RESPAWN_MS;

    this.resetCombo(x, y);
    this.cameras.main.shake(360, 0.022);
    this.cameras.main.flash(150, 255, 45, 80);
    this.burstPurple.emitParticleAt(x, y, 30);
    this.burstRed.emitParticleAt(x, y, 20);
    this.floatText(x, y - 50, 'BAIT! +2 DISTRACTIONS', '#ff4d6d', 28, true);
    this.floatText(x, y - 84, 'FREE DOUBLE POINTS WAS A LIE', '#ffd166', 17);
    this.spawnExtraEnemy();
    this.spawnExtraEnemy();
    sfxTrap();
    this.updateHud();
  }

  addChaser(x, y) {
    const chaser = this.physics.add.image(x, y, 'chaser').setDepth(21);
    chaser.body.setSize(38, 38, true);
    chaser.setBounce(1, 1);
    chaser.setCollideWorldBounds(true);
    this.enemies.add(chaser);
    this.chasers.push(chaser);
    this.addGlow('glow-red', chaser, 0, 2, 1.2, 0.6, 6);
    this.makeTrail(chaser, 0xff355c, 70, 0.5, 0.8);
    const tag = this.nextEnemyName();
    chaser.setData('name', tag.name);
    this.addLabel(chaser, tag.name, tag.color, -42, 16);
    return chaser;
  }

  addZigzag(x, y) {
    const z = this.physics.add.image(x, y, 'zigzag').setDepth(21);
    z.body.setSize(34, 34, true);
    z.setBounce(1, 1);
    z.setCollideWorldBounds(true);
    z.zigTimer = 0;
    z.zigSign = 1;
    this.enemies.add(z);
    this.zigzags.push(z);
    this.addGlow('glow-gold', z, 0, 0, 1.05, 0.55, 6).pulse = 0.12;
    this.makeTrail(z, 0xffd60a, 45, 0.4, 0.7);
    const tag = this.nextEnemyName();
    z.setData('name', tag.name);
    this.addLabel(z, tag.name, tag.color, -42, 16);
    return z;
  }

  spawnEnemies() {
    const avoid = [];
    for (const c of this.crystals.getChildren()) avoid.push({ x: c.x, y: c.y, dist: 140 });

    // Chaser
    const pc = this.pickOpenPoint([{ x: SPAWN.x, y: SPAWN.y, dist: 430 }, ...avoid], 430, 45);
    this.addChaser(pc.x, pc.y);

    // Zigzaggers
    for (let i = 0; i < 2; i++) {
      const pz = this.pickOpenPoint(
        [{ x: SPAWN.x, y: SPAWN.y, dist: 430 }, { x: pc.x, y: pc.y, dist: 160 }, ...avoid],
        430,
        45
      );
      this.addZigzag(pz.x, pz.y);
    }
  }

  countMinions() {
    return this.chasers.length + this.zigzags.length;
  }

  spawnExtraEnemy() {
    const p = this.pickOpenPoint([{ x: this.player.x, y: this.player.y, dist: 300 }], 300, 45);
    if (this.rng.frac() < 0.5) return this.addChaser(p.x, p.y);
    return this.addZigzag(p.x, p.y);
  }

  makeTrail(target, tint, frequency, alpha, scale) {
    this.add.particles(0, 0, 'spark', {
      follow: target,
      frequency,
      lifespan: 260,
      speed: { min: 4, max: 26 },
      angle: { min: 0, max: 360 },
      scale: { start: scale, end: 0 },
      alpha: { start: alpha, end: 0 },
      tint,
      blendMode: 'ADD',
    }).setDepth(6);
  }

  buildHud() {
    // Opaque bar: walls and pickups can never show through the HUD.
    this.add.rectangle(0, 0, VIEW_W, HUD_H, 0x070514, 1).setOrigin(0).setScrollFactor(0).setDepth(110);
    this.add.rectangle(0, HUD_H, VIEW_W, 2, 0x6a58ff, 0.55).setOrigin(0).setScrollFactor(0).setDepth(111);

    this.heartsText = this.add
      .text(20, 16, '', { fontFamily: FONT, fontSize: '28px', fontStyle: 'bold', color: '#ff4d6d' })
      .setScrollFactor(0)
      .setDepth(120);
    this.crystalsText = this.add
      .text(205, 20, '', { fontFamily: FONT, fontSize: '21px', fontStyle: 'bold', color: '#66f6ff' })
      .setScrollFactor(0)
      .setDepth(120);
    this.timerText = this.add
      .text(VIEW_W / 2, 14, '', { fontFamily: FONT, fontSize: '30px', fontStyle: 'bold', color: '#ffffff' })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.scoreText = this.add
      .text(VIEW_W - 20, 4, '', { fontFamily: FONT, fontSize: '18px', fontStyle: 'bold', color: '#ffd166' })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(120);

    // Combo multiplier and its meter.
    this.comboText = this.add
      .text(VIEW_W - 20, 27, 'COMBO ×1', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#b9b3e6' })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.comboBarBg = this.add.rectangle(VIEW_W - 140, 54, 120, 6, 0x1c1640, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(119);
    this.comboBarFill = this.add.rectangle(VIEW_W - 140, 54, 1, 6, 0xffd166, 1).setOrigin(0, 0.5).setScrollFactor(0).setDepth(120);

    // Progress toward the personal best.
    this.paceText = this.add
      .text(604, 38, '', { fontFamily: FONT, fontSize: '13px', fontStyle: 'bold', color: '#ffd166' })
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(120);
    this.paceBarBg = this.add.rectangle(0, 58, VIEW_W, 5, 0x1c1640, 1).setOrigin(0).setScrollFactor(0).setDepth(115);
    this.paceBarFill = this.add.rectangle(0, 59, 1, 3, 0xffd166, 1).setOrigin(0).setScrollFactor(0).setDepth(116);

    this.baitText = this.add
      .text(VIEW_W - 20, 74, '', { fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#ff8fa3' })
      .setOrigin(1, 0)
      .setScrollFactor(0)
      .setDepth(120);

    // Buff timers, top-left under the HUD bar.
    this.buffText = this.add
      .text(24, 74, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#ffe14d' })
      .setScrollFactor(0)
      .setDepth(120);

    // Boss health bar
    this.bossLabel = this.add
      .text(VIEW_W / 2, 68, 'THE DEADLINE', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ff8fa3',
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(125)
      .setVisible(false);
    this.bossLabel.setShadow(0, 0, '#ff2d55', 10, true, true);
    this.bossBarBg = this.add
      .rectangle(VIEW_W / 2, 100, 388, 20, 0x160a12, 0.92)
      .setScrollFactor(0)
      .setDepth(124)
      .setStrokeStyle(2, 0x6b1730, 1)
      .setVisible(false);
    this.bossBarFill = this.add
      .rectangle(VIEW_W / 2 - 190, 100, 380, 12, 0xff3366, 1)
      .setOrigin(0, 0.5)
      .setScrollFactor(0)
      .setDepth(125)
      .setVisible(false);

    this.hintText = this.add
      .text(VIEW_W / 2, VIEW_H - 12, 'WASD / ARROWS to move   ·   Grab 3 study items   ·   Chests and FREE DOUBLE POINTS are bait', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#b9b3e6',
      })
      .setOrigin(0.5, 1)
      .setAlpha(0.75)
      .setScrollFactor(0)
      .setDepth(120);

    this.add
      .text(VIEW_W - 16, VIEW_H - 12, `SEED ${this.seed}`, {
        fontFamily: FONT,
        fontSize: '13px',
        color: '#8f88c7',
      })
      .setOrigin(1, 1)
      .setAlpha(0.7)
      .setScrollFactor(0)
      .setDepth(120);
  }

  updateHud(time = this.time.now) {
    this.heartsText.setText('♥ '.repeat(this.health) + '♡ '.repeat(Math.max(0, MAX_HEALTH - this.health)));
    this.crystalsText.setText('◆ '.repeat(this.collected) + '◇ '.repeat(CRYSTAL_COUNT - this.collected) + ` ${this.collected}/${CRYSTAL_COUNT}`);
    const t = Math.max(0, this.timeLeft);
    this.timerText.setText(`EXAM IN ${t.toFixed(1)}`);
    this.timerText.setColor(t > 15 ? '#ffffff' : t > 7 ? '#ffd166' : '#ff4d6d');
    this.scoreText.setText(`SCORE ${this.score}  ·  BEST ${Math.max(this.best, this.score)}`);
    this.baitText.setText(`BAIT TAKEN ${this.baitTaken}`);

    // Combo multiplier and its meter.
    const comboColors = ['#b9b3e6', '#ffd166', '#ffb347', '#ff8fa3', '#ff5c7a'];
    this.comboText.setText(`COMBO ×${this.mult}`);
    this.comboText.setColor(comboColors[this.mult - 1] || '#ff5c7a');
    const comboRatio = this.mult >= MAX_MULT ? 1 : Math.min(1, this.comboMeter / COMBO_LEVEL_MS);
    this.comboBarFill.setDisplaySize(Math.max(0, 120 * comboRatio), 6);
    this.comboBarFill.setFillStyle(this.mult >= MAX_MULT ? 0xff4d6d : 0xffd166);

    // Progress toward the personal best. Flash once when the score passes it.
    if (this.best <= 0) {
      this.paceText.setText('NO BEST YET').setColor('#8f88c7');
      this.paceBarFill.setDisplaySize(0, 3);
    } else if (this.score > this.best) {
      this.paceText.setText('NEW RECORD PACE!').setColor('#7dffb2');
      this.paceBarFill.setDisplaySize(VIEW_W, 3);
      this.paceBarFill.setFillStyle(0x7dffb2);
      if (!this.recordPace) {
        this.recordPace = true;
        this.flashBanner('NEW RECORD PACE!', '#7dffb2', 150, 1500, 36);
        this.floatText(this.player.x, this.player.y - 70, 'NEW RECORD PACE!', '#7dffb2', 24, true);
        sfxCombo();
      }
    } else {
      const ratio = Math.min(1, this.score / this.best);
      this.paceText.setText(`BEST PACE ${Math.floor(ratio * 100)}%`).setColor('#ffd166');
      this.paceBarFill.setDisplaySize(Math.max(0, VIEW_W * ratio), 3);
      this.paceBarFill.setFillStyle(0xffd166);
    }

    const parts = [];
    if (time < this.speedUntil) parts.push(`SPEED ${((this.speedUntil - time) / 1000).toFixed(1)}s`);
    if (time < this.shieldUntil) parts.push(`SHIELD ${((this.shieldUntil - time) / 1000).toFixed(1)}s`);
    this.buffText.setText(parts.join('   '));
    this.buffText.setColor(time < this.shieldUntil ? '#66f6ff' : '#ffe14d');
  }

  updateBossBar() {
    if (!this.boss) {
      this.bossLabel.setVisible(false);
      this.bossBarBg.setVisible(false);
      this.bossBarFill.setVisible(false);
      return;
    }
    const ratio = Math.max(0, this.boss.hp / this.boss.maxHp);
    this.bossLabel.setText(`THE DEADLINE   ${this.boss.hp} / ${this.boss.maxHp}`).setVisible(true);
    this.bossBarBg.setVisible(true);
    this.bossBarFill.setVisible(true);
    this.bossBarFill.setDisplaySize(Math.max(1, 380 * ratio), 12);
    this.bossBarFill.setFillStyle(ratio > 0.5 ? 0xff3366 : ratio > 0.25 ? 0xff8a3d : 0xffd166);
  }

  applyBuffsVisual() {
    const now = this.time.now;
    const shield = now < this.shieldUntil;
    const speed = now < this.speedUntil;
    if (shield) this.player.setTint(0x66f6ff);
    else if (speed) this.player.setTint(0xffe14d);
    else this.player.clearTint();
    this.shieldRing.setVisible(shield);
  }

  update(time, delta) {
    this.updateGlows(time);
    this.updateLabels();

    if (this.finished) return;

    // Countdown
    this.timeLeft -= delta / 1000;
    const sec = Math.ceil(this.timeLeft);
    if (sec !== this.lastTickSecond) {
      this.lastTickSecond = sec;
      if (sec <= 10 && sec > 0) sfxTick();
    }
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.updateHud(time);
      this.endGame(false, 'time');
      return;
    }

    const player = this.player;

    // Buff expiry
    if (this.speedUntil && time >= this.speedUntil) {
      this.speedUntil = 0;
      this.applyBuffsVisual();
    }
    if (this.shieldUntil && time >= this.shieldUntil) {
      this.shieldUntil = 0;
      this.applyBuffsVisual();
    }
    if (this.shieldRing.visible) {
      this.shieldRing.setPosition(player.x, player.y);
      this.shieldRing.setScale(1.7 + 0.1 * Math.sin(time / 120));
    }

    // Movement
    if (time < this.knockbackUntil) {
      player.setVelocity(player.body.velocity.x * 0.9, player.body.velocity.y * 0.9);
    } else {
      const left = this.cursors.left.isDown || this.wasd.left.isDown;
      const right = this.cursors.right.isDown || this.wasd.right.isDown;
      const up = this.cursors.up.isDown || this.wasd.up.isDown;
      const down = this.cursors.down.isDown || this.wasd.down.isDown;
      const dir = new Phaser.Math.Vector2((right ? 1 : 0) - (left ? 1 : 0), (down ? 1 : 0) - (up ? 1 : 0));
      const speed = time < this.speedUntil ? PLAYER_SPEED * SPEED_BOOST : PLAYER_SPEED;
      if (dir.lengthSq() > 0) dir.normalize().scale(speed);
      player.setVelocity(dir.x, dir.y);
      if (dir.x < -1) player.setFlipX(true);
      else if (dir.x > 1) player.setFlipX(false);
      // Small walking bob
      player.setAngle(dir.lengthSq() > 0 ? Math.sin(time / 70) * 3 : 0);
    }

    // Chasers: run straight at the player and slide along walls when blocked.
    for (let i = 0; i < this.chasers.length; i++) {
      const c = this.chasers[i];
      const dx = player.x - c.x;
      const dy = player.y - c.y;
      const dist = Math.hypot(dx, dy) || 1;
      let nx = dx / dist;
      let ny = dy / dist;
      const b = c.body;
      if (b.blocked.left || b.blocked.right) {
        nx = 0;
        ny = Math.sign(dy) || 1;
      } else if (b.blocked.up || b.blocked.down) {
        ny = 0;
        nx = Math.sign(dx) || 1;
      }
      const csp = CHASER_SPEED * this.enemySpeedMul * this.waveSpeedMul;
      c.setVelocity(nx * csp, ny * csp);
      c.setFlipX(dx < 0);
      c.setAngle(Math.sin(time / 110 + i * 2) * 7);
    }

    // Zigzaggers: fast, re-aim toward the player on a zigzag angle and bounce off walls.
    for (let i = 0; i < this.zigzags.length; i++) {
      const z = this.zigzags[i];
      z.zigTimer -= delta;
      if (z.zigTimer <= 0) {
        z.zigTimer = this.rng.integerInRange(360, 600);
        z.zigSign = -z.zigSign;
        const ang = Phaser.Math.Angle.Between(z.x, z.y, player.x, player.y);
        const a = ang + z.zigSign * 0.95 + this.rng.realInRange(-0.15, 0.15);
        const zsp = ZIGZAG_SPEED * this.enemySpeedMul * this.waveSpeedMul;
        z.setVelocity(Math.cos(a) * zsp, Math.sin(a) * zsp);
      }
      z.setFlipX(z.body.velocity.x < 0);
      z.setAngle(time * 0.25 + i * 90);
    }

    // Combo grows while the player stays alive. Dodging near a distraction fills it faster.
    if (this.mult < MAX_MULT) {
      this.comboMeter += delta * (this.nearEnemy(player) ? 2 : 1);
      if (this.comboMeter >= COMBO_LEVEL_MS) {
        this.comboMeter = 0;
        this.mult += 1;
        this.floatText(player.x, player.y - 74, `COMBO ×${this.mult}!`, '#ffd166', 28, true);
        this.cameras.main.flash(90, 255, 210, 90);
        sfxCombo();
      }
    } else {
      this.comboMeter = 0;
    }

    // Waves: warn first, then make distractions faster.
    this.elapsedMs += delta;
    if (this.wave < MAX_WAVES) {
      if (!this.waveWarned && this.elapsedMs >= this.nextWaveAt - WAVE_WARN_MS) {
        this.waveWarned = true;
        this.showWaveWarning(this.wave + 1);
      }
      if (this.elapsedMs >= this.nextWaveAt) this.applyWave();
    }

    if (!this.bait && this.baitRespawnAt && time >= this.baitRespawnAt) {
      this.baitRespawnAt = 0;
      if (this.countMinions() < MAX_EXTRA_ENEMIES) this.spawnBait();
    }

    // Reinforcements arrive at the rate set by the run director.
    this.reinforceTimer -= delta;
    if (this.reinforceTimer <= 0) {
      this.reinforceTimer += this.reinforceEvery;
      if (this.countMinions() < MAX_EXTRA_ENEMIES) {
        const extra = this.spawnExtraEnemy();
        this.floatText(extra.x, extra.y - 70, 'DISTRACTION INCOMING!', '#ff8fa3', 20);
        this.burstPurple.emitParticleAt(extra.x, extra.y, 12);
      }
    }

    if (this.boss) this.updateBoss(time, delta);

    // Boss shots expire after a while.
    for (const shot of this.bossShots.getChildren()) {
      if (!shot.active) continue;
      shot.life = (shot.life ?? 3200) - delta;
      if (shot.life <= 0) shot.destroy();
    }

    this.updateHud(time);
  }

  // ---------------------------------------------------------------- Chests

  openChest(chest) {
    if (this.finished || !chest.active) return;
    const x = chest.x;
    const y = chest.y;
    const outcome = chest.getData('outcome');
    const power = chest.getData('power');
    this.chestsOpened += 1;

    chest.disableBody(true, false);
    chest.setTexture('chest-open');
    chest.setScale(1, 1);
    this.burstGold.emitParticleAt(x, y, 16);
    this.cameras.main.shake(140, 0.008);
    sfxChest();

    if (outcome === 'powerup') {
      const now = this.time.now;
      if (power === 'speed') {
        this.speedUntil = now + 9000;
        this.floatText(x, y - 44, 'SPEED BOOST!', '#ffe14d', 26);
      } else if (power === 'shield') {
        this.shieldUntil = now + 7000;
        this.floatText(x, y - 44, 'FOCUS SHIELD!', '#66f6ff', 26);
      } else {
        this.health = Math.min(MAX_HEARTS_CAP, this.health + 1);
        this.floatText(x, y - 44, '+1 HEART', '#ff8fa3', 26);
      }
      this.applyBuffsVisual();
      this.burstCyan.emitParticleAt(x, y, 20);
      this.floatText(x, y - 76, 'LUCKY CHEST', '#7dffb2', 15);
      sfxPowerup();
    } else if (outcome === 'score') {
      const bonus = this.rng.between(3, 8) * 100 * this.mult;
      this.score += bonus;
      this.burstGold.emitParticleAt(x, y, 24);
      this.floatText(x, y - 44, `+${bonus} SCORE${this.mult > 1 ? `  ×${this.mult}` : ''}`, '#ffd166', 28);
      sfxScore();
    } else {
      // Trap. If the arena is already crowded, pay score instead so it stays fair.
      this.resetCombo(x, y);
      if (this.countMinions() <= MAX_EXTRA_ENEMIES - 2) {
        this.burstPurple.emitParticleAt(x, y, 28);
        this.burstRed.emitParticleAt(x, y, 14);
        this.cameras.main.shake(320, 0.02);
        this.floatText(x, y - 44, 'TRAP! +2 DISTRACTIONS', '#ff4d6d', 28, true);
        this.spawnExtraEnemy();
        this.spawnExtraEnemy();
        sfxTrap();
      } else {
        const trapGain = 300 * this.mult;
        this.score += trapGain;
        this.burstPurple.emitParticleAt(x, y, 18);
        this.floatText(x, y - 44, `TRAP... BUT +${trapGain} SCORE`, '#ffd166', 22);
        sfxTrap();
      }
    }

    this.updateHud();
  }

  // ---------------------------------------------------------------- Boss

  spawnBoss() {
    const p = this.pickOpenPoint([{ x: this.player.x, y: this.player.y, dist: 380 }], 380, 70);

    const sprite = this.physics.add.image(p.x, p.y, 'deadline').setDepth(22);
    sprite.setScale(0.1);
    sprite.body.setSize(76, 76, true);
    sprite.setCollideWorldBounds(true);
    this.enemies.add(sprite);
    this.tweens.add({ targets: sprite, scale: 1.25, duration: 550, ease: 'Back.easeOut' });
    this.addGlow('glow-red', sprite, 0, 0, 2.8, 0.7, 5).pulse = 0.15;

    this.boss = {
      sprite,
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      state: 'intro',
      timer: 1000,
      attackStep: 0,
      chargeX: 0,
      chargeY: 0,
      barrageLeft: 0,
      barrageTimer: 0,
    };
    this.updateBossBar();

    // Overtime so the boss fight is winnable.
    this.timeLeft += BOSS_OVERTIME;
    this.totalTime += BOSS_OVERTIME;
    this.lastTickSecond = Math.ceil(this.timeLeft);
    this.hintText.setText('BAIT THE DEADLINE INTO A WALL TO CRACK IT   ·   Dodge the red shards');
    this.hintText.setColor('#ffb3c0');

    this.cameras.main.shake(520, 0.022);
    this.cameras.main.flash(240, 255, 45, 80);
    this.burstRed.emitParticleAt(p.x, p.y, 36);
    this.floatText(this.player.x, this.player.y - 64, `+${BOSS_OVERTIME}s OVERTIME!`, '#66f6ff', 26);
    sfxBoss();

    // Warning banner
    const banner = this.add
      .text(VIEW_W / 2, 150, 'THE DEADLINE HAS ARRIVED', {
        fontFamily: FONT,
        fontSize: '44px',
        fontStyle: 'bold',
        color: '#ff4d6d',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(130)
      .setAlpha(0);
    banner.setShadow(0, 0, '#ff2d55', 24, true, true);
    this.tweens.add({ targets: banner, alpha: 1, scale: { from: 1.4, to: 1 }, duration: 280, ease: 'Back.easeOut' });
    this.tweens.add({ targets: banner, alpha: 0, delay: 1700, duration: 400, onComplete: () => banner.destroy() });
  }

  showAimLine(x, y, nx, ny) {
    this.hideAimLine();
    const len = 1400;
    const g = this.add.graphics().setDepth(8);
    g.lineStyle(6, 0xff2d55, 0.28);
    g.lineBetween(x, y, x + nx * len, y + ny * len);
    g.lineStyle(2, 0xffb3c0, 0.75);
    g.lineBetween(x, y, x + nx * len, y + ny * len);
    this.bossAimLine = g;
  }

  hideAimLine() {
    if (this.bossAimLine) {
      this.bossAimLine.destroy();
      this.bossAimLine = null;
    }
  }

  updateBoss(time, delta) {
    const b = this.boss;
    const s = b.sprite;
    const player = this.player;
    const bd = s.body;

    switch (b.state) {
      case 'intro': {
        b.timer -= delta;
        s.setVelocity(0, 0);
        s.setAngle(Math.sin(time / 45) * 5);
        if (b.timer <= 0) {
          s.setAngle(0);
          b.state = 'chase';
          b.timer = 1100;
        }
        break;
      }
      case 'chase': {
        const dx = player.x - s.x;
        const dy = player.y - s.y;
        const dist = Math.hypot(dx, dy) || 1;
        let nx = dx / dist;
        let ny = dy / dist;
        if (bd.blocked.left || bd.blocked.right) {
          nx = 0;
          ny = Math.sign(dy) || 1;
        } else if (bd.blocked.up || bd.blocked.down) {
          ny = 0;
          nx = Math.sign(dx) || 1;
        }
        const bsp = BOSS_CHASE_SPEED * this.enemySpeedMul * this.waveSpeedMul;
        s.setVelocity(nx * bsp, ny * bsp);
        s.setFlipX(dx < 0);
        s.setAngle(Math.sin(time / 140) * 4);
        b.timer -= delta;
        if (b.timer <= 0) {
          s.setVelocity(0, 0);
          if (b.attackStep % 2 === 0) {
            // Pattern 1: Rage Charge. Aims, telegraphs, then rushes in a straight line.
            b.attackStep += 1;
            b.state = 'telegraph';
            b.timer = 700;
            const a = Phaser.Math.Angle.Between(s.x, s.y, player.x, player.y);
            b.chargeX = Math.cos(a);
            b.chargeY = Math.sin(a);
            s.setFlipX(b.chargeX < 0);
            this.showAimLine(s.x, s.y, b.chargeX, b.chargeY);
            sfxCharge();
          } else {
            // Pattern 2: Deadline Barrage. Fires three fans of red shards.
            b.attackStep += 1;
            b.state = 'barrage';
            b.barrageLeft = 3;
            b.barrageTimer = 0;
            this.floatText(s.x, s.y - 76, 'DEADLINE BARRAGE!', '#ff8fa3', 22);
          }
        }
        break;
      }
      case 'telegraph': {
        b.timer -= delta;
        s.setVelocity(0, 0);
        s.setTint(Math.floor(time / 70) % 2 ? 0xffffff : 0xffb3c0);
        if (b.timer <= 0) {
          s.clearTint();
          this.hideAimLine();
          b.state = 'charge';
          b.timer = 1300;
          s.setVelocity(b.chargeX * BOSS_CHARGE_SPEED, b.chargeY * BOSS_CHARGE_SPEED);
          sfxDash();
        }
        break;
      }
      case 'charge': {
        b.timer -= delta;
        if (bd.blocked.left || bd.blocked.right || bd.blocked.up || bd.blocked.down) {
          this.bossSlam();
        } else {
          s.setVelocity(b.chargeX * BOSS_CHARGE_SPEED, b.chargeY * BOSS_CHARGE_SPEED);
          if (b.timer <= 0) {
            s.setVelocity(0, 0);
            b.state = 'recover';
            b.timer = 450;
          }
        }
        break;
      }
      case 'stunned': {
        b.timer -= delta;
        s.setVelocity(0, 0);
        s.setAngle(Math.sin(time / 70) * 10);
        if (b.timer <= 0) {
          s.setAngle(0);
          s.clearTint();
          b.state = 'chase';
          b.timer = 900;
        }
        break;
      }
      case 'recover': {
        b.timer -= delta;
        s.setVelocity(0, 0);
        if (b.timer <= 0) {
          b.state = 'chase';
          b.timer = 1000;
        }
        break;
      }
      case 'barrage': {
        s.setVelocity(0, 0);
        s.setAngle(Math.sin(time / 50) * 3);
        b.barrageTimer -= delta;
        if (b.barrageLeft > 0 && b.barrageTimer <= 0) {
          this.fireBarrage();
          b.barrageLeft -= 1;
          b.barrageTimer = 330;
        }
        if (b.barrageLeft <= 0 && b.barrageTimer <= 0) {
          s.setAngle(0);
          b.state = 'chase';
          b.timer = 900;
        }
        break;
      }
    }
  }

  bossSlam() {
    const b = this.boss;
    if (!b) return;
    const s = b.sprite;
    s.setVelocity(0, 0);
    b.hp = Math.max(0, b.hp - BOSS_SLAM_DAMAGE);
    const slamGain = 200 * this.mult;
    this.score += slamGain;

    this.cameras.main.shake(320, 0.026);
    this.cameras.main.flash(140, 255, 210, 90);
    this.burstGold.emitParticleAt(s.x, s.y, 26);
    this.burstRed.emitParticleAt(s.x, s.y, 14);
    this.floatText(s.x, s.y - 78, `CRACK! -${BOSS_SLAM_DAMAGE}  +${slamGain}`, '#ffd166', 28);
    sfxBossHit();
    this.updateBossBar();

    if (b.hp <= 0) {
      this.defeatBoss();
      return;
    }
    b.state = 'stunned';
    b.timer = 1500;
    s.setTint(0xffd166);
  }

  fireBarrage() {
    const b = this.boss;
    if (!b) return;
    const s = b.sprite;
    const base = Phaser.Math.Angle.Between(s.x, s.y, this.player.x, this.player.y);
    const offsets = [-0.5, -0.25, 0, 0.25, 0.5];
    for (const off of offsets) {
      const a = base + off;
      const shot = this.physics.add.image(s.x + Math.cos(a) * 54, s.y + Math.sin(a) * 54, 'orb').setDepth(23);
      shot.body.setCircle(8, 4, 4);
      shot.life = 3200;
      this.bossShots.add(shot);
      shot.setVelocity(Math.cos(a) * BOSS_SHOT_SPEED, Math.sin(a) * BOSS_SHOT_SPEED);
      this.addGlow('glow-red', shot, 0, 0, 0.75, 0.7, 5);
    }
    sfxShot();
  }

  clearBossShots() {
    for (const shot of this.bossShots.getChildren()) {
      if (shot.active) shot.destroy();
    }
  }

  defeatBoss() {
    const b = this.boss;
    if (!b) return;
    const s = b.sprite;
    const x = s.x;
    const y = s.y;

    this.burstRed.emitParticleAt(x, y, 44);
    this.burstGold.emitParticleAt(x, y, 44);
    this.burstCyan.emitParticleAt(x, y, 24);
    this.hideAimLine();
    this.clearBossShots();
    this.boss = null;
    s.destroy();
    this.updateBossBar();

    this.score += 2000;
    this.cameras.main.shake(540, 0.03);
    this.cameras.main.flash(240, 255, 240, 200);
    this.floatText(x, y - 40, 'DEADLINE DEFEATED! +2000', '#ffd166', 30);
    this.hintText.setText('You beat the Deadline!');
    this.hintText.setColor('#7dffb2');
    sfxBossDown();
    this.endGame(true, 'boss');
  }

  // ---------------------------------------------------------------- Game flow

  onCollect(crystal) {
    if (this.finished || !crystal.active) return;
    const x = crystal.x;
    const y = crystal.y;
    const name = crystal.getData('name') || 'Study item';
    crystal.disableBody(true, true);
    crystal.destroy();

    this.collected += 1;
    const gain = 500 * this.mult;
    this.score += gain;
    sfxPickup();
    this.burstCyan.emitParticleAt(x, y, 24);
    this.burstGold.emitParticleAt(x, y, 10);
    this.cameras.main.flash(110, 70, 200, 255);
    this.cameras.main.shake(130, 0.008);
    this.floatText(x, y - 50, `+${gain}  ${name}${this.mult > 1 ? `  ×${this.mult}` : ''}`, '#66f6ff', 24, true);
    this.updateHud();

    if (this.collected >= CRYSTAL_COUNT && !this.boss) {
      this.spawnBoss();
    }
  }

  // Returns true when the hit was applied.
  onPlayerHit(enemy) {
    if (this.finished) return false;
    const now = this.time.now;
    if (now < this.invulnUntil) return false;

    const player = this.player;

    // The boss cannot hurt the player while it arrives or while it is stunned.
    if (this.boss && enemy === this.boss.sprite && (this.boss.state === 'intro' || this.boss.state === 'stunned')) {
      return false;
    }

    // Shield power-up absorbs the hit.
    if (now < this.shieldUntil) {
      this.invulnUntil = now + 450;
      this.knockbackUntil = now + 120;
      const ang = Phaser.Math.Angle.Between(enemy.x, enemy.y, player.x, player.y);
      player.setVelocity(Math.cos(ang) * 300, Math.sin(ang) * 300);
      this.burstCyan.emitParticleAt(player.x, player.y, 12);
      this.cameras.main.shake(110, 0.008);
      this.floatText(player.x, player.y - 46, 'BLOCKED', '#66f6ff', 18);
      sfxBlock();
      return false;
    }

    this.health -= 1;
    this.damageTaken += 1;
    this.invulnUntil = now + 1300;
    this.knockbackUntil = now + 180;
    this.resetCombo(player.x, player.y);

    // Knockback away from the enemy
    const ang = Phaser.Math.Angle.Between(enemy.x, enemy.y, player.x, player.y);
    player.setVelocity(Math.cos(ang) * 430, Math.sin(ang) * 430);

    // Feedback: shake, flash, particles, blink, sound
    this.cameras.main.shake(280, 0.024);
    this.cameras.main.flash(180, 255, 45, 80);
    this.burstRed.emitParticleAt(player.x, player.y, 22);
    this.tweens.add({ targets: player, alpha: 0.3, duration: 100, yoyo: true, repeat: 5, onComplete: () => player.setAlpha(1) });
    sfxHit();
    this.updateHud();

    if (this.health <= 0) {
      this.health = 0;
      this.endGame(false, 'dead');
    }
    return true;
  }

  endGame(win, reason) {
    if (this.finished) return;
    this.finished = true;
    const prevBest = this.best;

    this.hideAimLine();
    this.clearBossShots();
    const player = this.player;
    player.setVelocity(0, 0);
    player.setAlpha(1);
    for (const e of this.enemies.getChildren()) e.setVelocity(0, 0);

    if (win) {
      const timeBonus = Math.round(Math.max(0, this.timeLeft)) * 20;
      const healthBonus = this.health * 100;
      this.score += timeBonus + healthBonus;
      this.burstCyan.emitParticleAt(player.x, player.y, 40);
      this.burstGold.emitParticleAt(player.x, player.y, 30);
      this.cameras.main.flash(220, 120, 240, 255);
      sfxWin();
    } else {
      this.burstRed.emitParticleAt(player.x, player.y, 36);
      this.cameras.main.shake(460, 0.028);
      sfxLose();
    }

    let newBest = false;
    if (this.score > this.best) {
      this.best = this.score;
      newBest = true;
      this.saveBest(this.best);
    }
    this.updateHud();
    this.showOverlay(win, reason, newBest, prevBest);

    // Ask the run director for the next run's settings. The answer is optional:
    // requestDirector always resolves to a valid config (Groq answer or fallback).
    const summary = {
      time_survived: Math.round(Math.max(0, this.totalTime - this.timeLeft)),
      damage_taken: this.damageTaken,
      chests_opened: this.chestsOpened,
      crystals_collected: this.collected,
      bait_taken: this.baitTaken,
      outcome: win ? 'victory' : reason === 'time' ? 'timeout' : 'knockout',
      score: this.score,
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
        const every = ((REINFORCE_BASE_MS / cfg.spawn_rate) / 1000).toFixed(1);
        const chests = `${cfg.chest_count} chest${cfg.chest_count === 1 ? '' : 's'}`;
        if (this.mode === 'daily') {
          this.planText.setText('DAILY CHALLENGE  ·  same seed for everyone. The next daily run uses the same layout.');
        } else {
          this.planText.setText(`NEXT RUN  ·  enemy speed ×${cfg.enemy_speed.toFixed(2)}  ·  reinforcements every ${every}s  ·  ${chests}`);
        }
      }
    });
  }

  buildRoast(win) {
    const n = this.baitTaken;
    const c = this.collected;
    const times = n === 1 ? 'once' : `${n} times`;
    const lossLines = [
      `You collected ${c} of ${CRYSTAL_COUNT} crystals and took the bait ${times}. The exam is not impressed.`,
      `Bait taken: ${n}. Crystals collected: ${c}/${CRYSTAL_COUNT}. Bold strategy. Terrible result.`,
      `You collected ${c} crystals, took the bait ${times}, and still called it "studying".`,
      `Bait taken ${n}, crystals collected ${c}. The internet ate your study time and asked for seconds.`,
    ];
    const winLines = [
      `You collected ${CRYSTAL_COUNT} crystals and took the bait ${times}. A pass is a pass.`,
      `Bait taken: ${n}. Crystals collected: ${CRYSTAL_COUNT}/${CRYSTAL_COUNT}. You studied... eventually.`,
    ];
    return this.rng.pick(win ? winLines : lossLines);
  }

  // Near-miss lines built from this run: crystals left, time left, boss HP, gap to the best score.
  buildNearMiss(win, reason, prevBest, newBest) {
    const lines = [];
    if (win) {
      const left = Math.max(0, this.timeLeft).toFixed(1);
      lines.push(this.health === 1 ? `Clutch win at 1 health with ${left}s to spare` : `Boss down with ${left}s to spare`);
      if (!newBest && prevBest > 0 && prevBest > this.score) lines.push(`Missed your best by ${prevBest - this.score} points`);
      else if (newBest && prevBest > 0) lines.push(`New best! +${this.score - prevBest} over your old record`);
      return lines;
    }
    if (this.collected === CRYSTAL_COUNT - 1) lines.push('ONE crystal away from The Deadline');
    else if (this.collected === 1) lines.push('TWO crystals away');
    else if (this.collected === 0) lines.push('ZERO crystals collected');
    if (reason === 'dead' && this.timeLeft > 0.05) lines.push(`Died with ${this.timeLeft.toFixed(1)}s left on the clock`);
    if (!newBest && prevBest > 0) lines.push(`Missed your best by ${prevBest - this.score} points`);
    if (newBest) lines.push(prevBest > 0 ? `New best! +${this.score - prevBest} over your old record` : 'New best score!');
    if (this.boss && this.boss.hp > 0) lines.push(`The Deadline had ${this.boss.hp} HP left`);
    return lines.slice(0, 3);
  }

  copyText() {
    return `RAGEBAIT ${this.dayStamp} · ${this.collected}/${CRYSTAL_COUNT} · bait taken ${this.baitTaken}x · ${this.score} pts`;
  }

  copyResult() {
    const text = this.copyText();
    const done = (ok) => {
      if (this.copyFeedback && this.copyFeedback.active) {
        this.copyFeedback.setText(ok ? 'COPIED!' : 'COPY BLOCKED');
        this.copyFeedback.setColor(ok ? '#7dffb2' : '#ff8fa3');
      }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard
          .writeText(text)
          .then(() => done(true))
          .catch(() => done(this.copyFallback(text)));
        return;
      }
    } catch (e) {
      // Fall through to the textarea method.
    }
    done(this.copyFallback(text));
  }

  copyFallback(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  showOverlay(win, reason, newBest, prevBest) {
    const accent = win ? 0x5ff6ff : 0xff4d6d;
    const accentCss = win ? '#5ff6ff' : '#ff4d6d';

    this.add.rectangle(0, 0, VIEW_W, VIEW_H, 0x05030f, 0.82).setOrigin(0).setScrollFactor(0).setDepth(150);

    const panel = this.add.rectangle(VIEW_W / 2, 300, 720, 584, 0x140f2e, 0.98);
    panel.setStrokeStyle(3, accent, 0.95).setScrollFactor(0).setDepth(151);

    const title = this.add
      .text(VIEW_W / 2, 46, win ? 'VICTORY!' : 'GAME OVER', {
        fontFamily: FONT,
        fontSize: '50px',
        fontStyle: 'bold',
        color: accentCss,
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);
    title.setShadow(0, 0, accentCss, 26, true, true);

    let subtitleText;
    if (win) subtitleText = 'The Deadline missed its own deadline. You win!';
    else if (reason === 'time') subtitleText = 'The exam started without you. The distractions win... this time.';
    else subtitleText = 'The distractions knocked you out. Rage and retry!';

    this.add
      .text(VIEW_W / 2, 88, subtitleText, {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#d9d4ff',
        align: 'center',
        wordWrap: { width: 640 },
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    // Roast line: always mentions bait taken and crystals collected.
    this.add
      .text(VIEW_W / 2, 110, this.buildRoast(win), {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold italic',
        color: '#ffd166',
        align: 'center',
        wordWrap: { width: 650 },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(152);

    const scoreLine = win
      ? `Score: ${this.score}   (study items + boss + time bonus + health bonus)`
      : `Score: ${this.score}`;
    const bestLine = newBest ? `Best: ${this.best}   ★ NEW BEST! ★` : `Best: ${this.best}`;

    this.add
      .text(VIEW_W / 2, 156, scoreLine, {
        fontFamily: FONT,
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#ffd166',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add
      .text(VIEW_W / 2, 180, bestLine, {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: newBest ? '#7dffb2' : '#b9b3e6',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    // Near-miss lines for this run.
    const nearMiss = this.buildNearMiss(win, reason, prevBest, newBest);
    if (nearMiss.length) {
      this.add
        .text(VIEW_W / 2, 222, nearMiss.join('\n'), {
          fontFamily: FONT,
          fontSize: '17px',
          fontStyle: 'bold',
          color: '#ffb3c0',
          align: 'center',
          lineSpacing: 2,
          wordWrap: { width: 660 },
        })
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(152);
    }

    const bossLine = this.boss ? 'Boss: still ticking' : win ? 'Boss: defeated' : 'Boss: not defeated';
    const shownHealth = `${this.health}/${Math.max(MAX_HEALTH, this.health)}`;
    this.add
      .text(VIEW_W / 2, 202, `Study items: ${this.collected}/${CRYSTAL_COUNT}   ·   Bait taken: ${this.baitTaken}   ·   Health: ${shownHealth}   ·   ${bossLine}`, {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#b9b3e6',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add.rectangle(VIEW_W / 2, 294, 620, 1, accent, 0.35).setScrollFactor(0).setDepth(152);

    // Restart button
    const btn = this.add.rectangle(375, 322, 280, 46, accent, 0.16).setScrollFactor(0).setDepth(152);
    btn.setStrokeStyle(3, accent, 1);
    btn.setInteractive({ useHandCursor: true });
    this.add
      .text(375, 322, 'RESTART  (R)', {
        fontFamily: FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(153);
    btn.on('pointerover', () => btn.setFillStyle(accent, 0.35));
    btn.on('pointerout', () => btn.setFillStyle(accent, 0.16));
    btn.on('pointerdown', () => {
      btn.disableInteractive();
      this.restartRun();
    });

    // Copy result button
    const copyBtn = this.add.rectangle(675, 322, 220, 46, 0xffd166, 0.14).setScrollFactor(0).setDepth(152);
    copyBtn.setStrokeStyle(3, 0xffd166, 1);
    copyBtn.setInteractive({ useHandCursor: true });
    this.add
      .text(675, 322, 'COPY RESULT  (C)', {
        fontFamily: FONT,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(153);
    copyBtn.on('pointerover', () => copyBtn.setFillStyle(0xffd166, 0.32));
    copyBtn.on('pointerout', () => copyBtn.setFillStyle(0xffd166, 0.14));
    copyBtn.on('pointerdown', () => this.copyResult());

    this.copyFeedback = this.add
      .text(675, 349, '', { fontFamily: FONT, fontSize: '12px', fontStyle: 'bold', color: '#7dffb2' })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(153);

    this.add
      .text(VIEW_W / 2, 364, 'R restarts instantly   ·   C copies your result', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#8f88c7',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add
      .text(VIEW_W / 2, 386, `Run seed: ${this.seed}${this.mode === 'daily' ? '  ·  DAILY CHALLENGE' : ''}   ·   add ?seed=${this.seed} to the URL to replay this run`, {
        fontFamily: FONT,
        fontSize: '12px',
        color: '#6f68a8',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.add.rectangle(VIEW_W / 2, 406, 620, 1, accent, 0.2).setScrollFactor(0).setDepth(152);

    // Run director: taunt and the next run's settings.
    this.directorLabel = this.add
      .text(VIEW_W / 2, 420, `RUN DIRECTOR  ·  ${this.aiSource === 'groq' ? 'LIVE AI (GROQ)' : 'FALLBACK'}`, {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#8f88c7',
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(152);

    this.tauntText = this.add
      .text(VIEW_W / 2, 438, 'The Director is sizing up your run...', {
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
      .text(VIEW_W / 2, 486, 'Next-run settings load in a moment.', {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#9d95d8',
        align: 'center',
        wordWrap: { width: 660 },
      })
      .setOrigin(0.5, 0)
      .setScrollFactor(0)
      .setDepth(152);
  }
}
