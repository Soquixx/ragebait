import Phaser from 'phaser';
import { unlockAudio } from '../audio.js';
import { FALLBACK_CONFIG } from '../director.js';
import { dateStamp, dailySeed, bestKey, readBest } from '../daily.js';

const VIEW_W = 960;
const VIEW_H = 600;
const FONT = '"Trebuchet MS", Verdana, Arial, sans-serif';

export default class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    this.started = false;
    this.dayStamp = dateStamp();
    this.dailySeedValue = dailySeed(this.dayStamp);
    const normalBest = readBest(bestKey('normal'));
    const dailyBest = readBest(bestKey('daily', this.dayStamp));

    this.add.tileSprite(0, 0, VIEW_W, VIEW_H, 'grid').setOrigin(0).setDepth(-10);
    this.add.rectangle(VIEW_W / 2, VIEW_H / 2, VIEW_W, VIEW_H, 0x0b0819, 0.55).setDepth(-9);

    this.add.image(VIEW_W / 2, 130, 'glow-red').setBlendMode(Phaser.BlendModes.ADD).setScale(4.4, 2.6).setAlpha(0.4).setDepth(-8);
    this.add.image(VIEW_W / 2, 420, 'glow-cyan').setBlendMode(Phaser.BlendModes.ADD).setScale(3.4, 1.8).setAlpha(0.18).setDepth(-8);

    // The student and the distraction that follows them.
    this.add.image(150, 446, 'glow-blue').setBlendMode(Phaser.BlendModes.ADD).setScale(2.4).setAlpha(0.55).setDepth(-7);
    this.add.image(810, 446, 'glow-red').setBlendMode(Phaser.BlendModes.ADD).setScale(2.4).setAlpha(0.55).setDepth(-7);
    const hero = this.add.image(150, 440, 'player').setScale(2.3).setDepth(-6);
    const devil = this.add.image(810, 440, 'chaser').setScale(2.3).setDepth(-6);
    this.tweens.add({ targets: hero, y: 428, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: devil, y: 428, duration: 950, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    const title = this.add
      .text(VIEW_W / 2, 104, 'RAGEBAIT', {
        fontFamily: FONT,
        fontSize: '104px',
        fontStyle: 'bold',
        color: '#ff4d6d',
      })
      .setOrigin(0.5);
    title.setStroke('#2a0612', 8);
    title.setShadow(0, 0, '#ff2d55', 30, true, true);
    this.tweens.add({ targets: title, scale: 1.035, duration: 1300, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    this.add
      .text(VIEW_W / 2, 192, 'You came to study. The internet had other plans.', {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 2, '#000000', 6, false, true);

    this.add
      .text(VIEW_W / 2, 236, 'Grab study items. Touch anything else and you die.', {
        fontFamily: FONT,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#ffd166',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 264, 'Some pickups are fake. Read the label.', {
        fontFamily: FONT,
        fontSize: '16px',
        color: '#ffb3c0',
      })
      .setOrigin(0.5);

    // Normal run button
    const btn = this.add.rectangle(VIEW_W / 2 - 162, 330, 288, 60, 0xff4d6d, 0.2);
    btn.setStrokeStyle(3, 0xff4d6d, 1);
    btn.setInteractive({ useHandCursor: true });
    this.add
      .text(VIEW_W / 2 - 162, 330, 'START', {
        fontFamily: FONT,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    this.tweens.add({ targets: btn, alpha: 0.6, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    btn.on('pointerover', () => btn.setFillStyle(0xff4d6d, 0.4));
    btn.on('pointerout', () => btn.setFillStyle(0xff4d6d, 0.2));
    btn.on('pointerdown', () => this.startRun('normal'));

    // Daily Challenge button: same seed and layout for everyone today.
    const dailyBtn = this.add.rectangle(VIEW_W / 2 + 162, 330, 288, 60, 0x66f6ff, 0.14);
    dailyBtn.setStrokeStyle(3, 0x66f6ff, 1);
    dailyBtn.setInteractive({ useHandCursor: true });
    this.add
      .text(VIEW_W / 2 + 162, 330, 'DAILY CHALLENGE', {
        fontFamily: FONT,
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    dailyBtn.on('pointerover', () => dailyBtn.setFillStyle(0x66f6ff, 0.32));
    dailyBtn.on('pointerout', () => dailyBtn.setFillStyle(0x66f6ff, 0.14));
    dailyBtn.on('pointerdown', () => this.startRun('daily'));

    this.add
      .text(VIEW_W / 2, 376, `Daily seed ${this.dailySeedValue}  ·  ${this.dayStamp}  ·  same layout for everyone`, {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#a6fbff',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 402, `ENTER / SPACE starts a normal run`, {
        fontFamily: FONT,
        fontSize: '14px',
        color: '#8f88c7',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 426, `BEST  ·  NORMAL ${normalBest}  ·  DAILY ${dailyBest}`, {
        fontFamily: FONT,
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#ffd166',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 452, 'WASD / ARROWS or drag to move   ·   R or tap restarts instantly', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#b9b3e6',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 540, 'Warning: "FREE DOUBLE POINTS" is never free.', {
        fontFamily: FONT,
        fontSize: '17px',
        fontStyle: 'bold italic',
        color: '#ffb3c0',
      })
      .setOrigin(0.5);

    this.input.keyboard.on('keydown', unlockAudio);
    this.input.on('pointerdown', unlockAudio);
    this.input.keyboard.once('keydown-ENTER', () => this.startRun('normal'));
    this.input.keyboard.once('keydown-SPACE', () => this.startRun('normal'));
  }

  startRun(mode) {
    if (this.started) return;
    this.started = true;
    unlockAudio();
    if (mode === 'daily') {
      this.scene.start('Game', {
        mode: 'daily',
        seed: this.dailySeedValue,
        dayStamp: this.dayStamp,
        config: FALLBACK_CONFIG,
      });
    } else {
      this.scene.start('Game', { config: FALLBACK_CONFIG });
    }
  }
}
