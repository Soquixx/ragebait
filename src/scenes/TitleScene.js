import Phaser from 'phaser';
import { unlockAudio } from '../audio.js';
import { FALLBACK_CONFIG } from '../director.js';

const VIEW_W = 960;
const VIEW_H = 600;
const FONT = '"Trebuchet MS", Verdana, Arial, sans-serif';

export default class TitleScene extends Phaser.Scene {
  constructor() {
    super('Title');
  }

  create() {
    this.started = false;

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
      .text(VIEW_W / 2, 118, 'RAGEBAIT', {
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
      .text(VIEW_W / 2, 208, 'You came to study. The internet had other plans.', {
        fontFamily: FONT,
        fontSize: '24px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setShadow(0, 2, '#000000', 6, false, true);

    this.add
      .text(VIEW_W / 2, 254, 'Distractions are the enemies. Study items are the goal. Grab all 3.', {
        fontFamily: FONT,
        fontSize: '18px',
        color: '#ffd166',
      })
      .setOrigin(0.5);

    // Start button
    const btn = this.add.rectangle(VIEW_W / 2, 356, 300, 62, 0xff4d6d, 0.2);
    btn.setStrokeStyle(3, 0xff4d6d, 1);
    btn.setInteractive({ useHandCursor: true });
    this.add
      .text(VIEW_W / 2, 356, 'START', {
        fontFamily: FONT,
        fontSize: '32px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);
    this.tweens.add({ targets: btn, alpha: 0.6, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    btn.on('pointerover', () => btn.setFillStyle(0xff4d6d, 0.4));
    btn.on('pointerout', () => btn.setFillStyle(0xff4d6d, 0.2));
    btn.on('pointerdown', () => this.startRun());

    this.add
      .text(VIEW_W / 2, 406, 'or press ENTER / SPACE', {
        fontFamily: FONT,
        fontSize: '15px',
        color: '#8f88c7',
      })
      .setOrigin(0.5);

    this.add
      .text(VIEW_W / 2, 448, 'WASD / ARROWS to move   ·   R restarts after a run', {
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
    this.input.keyboard.once('keydown-ENTER', () => this.startRun());
    this.input.keyboard.once('keydown-SPACE', () => this.startRun());
  }

  startRun() {
    if (this.started) return;
    this.started = true;
    unlockAudio();
    this.scene.start('Game', { config: FALLBACK_CONFIG });
  }
}
