// All graphics are generated in code: no image files are loaded.
import Phaser from 'phaser';

function createGlow(scene, key, rgb) {
  const size = 128;
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.context;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0, `rgba(${rgb},0.9)`);
  grad.addColorStop(0.35, `rgba(${rgb},0.38)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.refresh();
}

function createGrid(scene) {
  const size = 96;
  const tex = scene.textures.createCanvas('grid', size, size);
  const ctx = tex.context;
  ctx.fillStyle = '#0b0819';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#171034';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.fillStyle = '#2b2166';
  for (const [x, y] of [[0, 0], [size, 0], [0, size], [size, size]]) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.refresh();
}

function createPlayer(scene, g) {
  g.clear();
  // Hoodie / body
  g.fillStyle(0x2f6bff, 1);
  g.fillRoundedRect(13, 38, 38, 24, 10);
  g.fillStyle(0x7fb0ff, 1);
  g.fillRoundedRect(25, 40, 14, 6, 3);
  // Head
  g.fillStyle(0xffd2a6, 1);
  g.fillCircle(32, 26, 17);
  // Hair (top half circle)
  g.fillStyle(0x3a2a1e, 1);
  g.slice(32, 25, 18, Phaser.Math.DegToRad(180), Phaser.Math.DegToRad(360), false);
  g.fillPath();
  // Eyes
  g.fillStyle(0xffffff, 1);
  g.fillCircle(25, 27, 4.6);
  g.fillCircle(39, 27, 4.6);
  g.fillStyle(0x1c1430, 1);
  g.fillCircle(26, 28, 2.3);
  g.fillCircle(38, 28, 2.3);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(25.2, 27.2, 0.9);
  g.fillCircle(37.2, 27.2, 0.9);
  // Determined brows
  g.lineStyle(2.4, 0x2b1d14, 1);
  g.lineBetween(19, 20, 29, 23);
  g.lineBetween(45, 20, 35, 23);
  // Mouth
  g.lineStyle(2.2, 0x8a3b2c, 1);
  g.lineBetween(27, 37, 37, 37);
  g.generateTexture('player', 64, 64);
}

function createChaser(scene, g) {
  g.clear();
  // Horns
  g.fillStyle(0x9c1030, 1);
  g.fillTriangle(13, 24, 18, 5, 27, 22);
  g.fillTriangle(51, 24, 46, 5, 37, 22);
  // Body
  g.fillStyle(0xc81d46, 1);
  g.fillCircle(32, 35, 22);
  g.fillStyle(0xff3b63, 1);
  g.fillCircle(32, 35, 19);
  // Eyes
  g.fillStyle(0xffffff, 1);
  g.fillCircle(24, 32, 6);
  g.fillCircle(40, 32, 6);
  g.fillStyle(0x1c0b14, 1);
  g.fillCircle(25, 33, 2.9);
  g.fillCircle(39, 33, 2.9);
  // Angry brows
  g.lineStyle(4, 0x4a0716, 1);
  g.lineBetween(16, 23, 29, 29);
  g.lineBetween(48, 23, 35, 29);
  // Frown
  g.lineStyle(3, 0x4a0716, 1);
  g.beginPath();
  g.arc(32, 51, 9, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(340), false);
  g.strokePath();
  g.generateTexture('chaser', 64, 64);
}

function createZigzag(scene, g) {
  g.clear();
  // Spikes
  g.fillStyle(0xffb703, 1);
  g.fillTriangle(28, 1, 36, 18, 20, 18);
  g.fillTriangle(28, 55, 36, 38, 20, 38);
  g.fillTriangle(1, 28, 18, 20, 18, 36);
  g.fillTriangle(55, 28, 38, 20, 38, 36);
  g.fillTriangle(9, 9, 24, 15, 15, 24);
  g.fillTriangle(47, 9, 41, 24, 32, 15);
  g.fillTriangle(9, 47, 15, 32, 24, 41);
  g.fillTriangle(47, 47, 32, 41, 41, 32);
  // Body
  g.fillStyle(0xffd60a, 1);
  g.fillCircle(28, 28, 20);
  g.fillStyle(0xfff07a, 1);
  g.fillCircle(28, 28, 14);
  // Eyes
  g.fillStyle(0xffffff, 1);
  g.fillCircle(21, 25, 4.6);
  g.fillCircle(35, 25, 4.6);
  g.fillStyle(0x3a1c71, 1);
  g.fillCircle(22, 26, 2.2);
  g.fillCircle(36, 26, 2.2);
  // Zigzag mouth
  g.lineStyle(2.5, 0x5b2a86, 1);
  g.strokePoints(
    [
      { x: 16, y: 38 },
      { x: 20, y: 34 },
      { x: 24, y: 38 },
      { x: 28, y: 34 },
      { x: 32, y: 38 },
      { x: 36, y: 34 },
      { x: 40, y: 37 },
    ],
    false
  );
  g.generateTexture('zigzag', 56, 56);
}

function createCrystal(scene, g) {
  g.clear();
  const outline = [
    { x: 24, y: 2 },
    { x: 45, y: 20 },
    { x: 24, y: 54 },
    { x: 3, y: 20 },
  ];
  g.fillStyle(0x38e8ff, 1);
  g.fillPoints(outline, true);
  g.fillStyle(0xa6fbff, 1);
  g.fillPoints([{ x: 24, y: 2 }, { x: 24, y: 54 }, { x: 3, y: 20 }], true);
  g.fillStyle(0x18b9e0, 1);
  g.fillPoints([{ x: 24, y: 2 }, { x: 45, y: 20 }, { x: 24, y: 54 }], true);
  g.fillStyle(0xffffff, 0.6);
  g.fillPoints([{ x: 24, y: 2 }, { x: 14, y: 20 }, { x: 24, y: 28 }], true);
  g.lineStyle(2.5, 0xf0ffff, 0.95);
  g.strokePoints(outline, true, true);
  g.generateTexture('crystal', 48, 56);
}

function createSpark(scene, g) {
  g.clear();
  g.fillStyle(0xffffff, 0.55);
  g.fillCircle(6, 6, 5);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(6, 6, 3);
  g.generateTexture('spark', 12, 12);
}

function createChest(scene, g) {
  g.clear();
  // Body
  g.fillStyle(0x7a3e1a, 1);
  g.fillRoundedRect(6, 22, 44, 22, 6);
  // Lid dome
  g.fillStyle(0x9a5326, 1);
  g.slice(28, 22, 22, Phaser.Math.DegToRad(180), Phaser.Math.DegToRad(360), false);
  g.fillPath();
  // Gold bands
  g.fillStyle(0xffd166, 1);
  g.fillRect(11, 9, 5, 35);
  g.fillRect(40, 9, 5, 35);
  g.fillRect(26, 0, 4, 44);
  // Rim
  g.fillRect(4, 20, 48, 5);
  // Lock
  g.fillStyle(0xffe58a, 1);
  g.fillRoundedRect(22, 28, 12, 12, 3);
  g.fillStyle(0x5b2a0c, 1);
  g.fillCircle(28, 33, 2.2);
  g.fillRect(27, 34, 2, 4);
  g.generateTexture('chest', 56, 48);
}

function createChestOpen(scene, g) {
  g.clear();
  // Body
  g.fillStyle(0x7a3e1a, 1);
  g.fillRoundedRect(6, 28, 44, 18, 5);
  // Open interior
  g.fillStyle(0x1b0c06, 1);
  g.fillRect(9, 20, 38, 10);
  // Lid flipped up
  g.fillStyle(0x9a5326, 1);
  g.fillRoundedRect(8, 3, 40, 10, 4);
  // Gold trim
  g.fillStyle(0xffd166, 1);
  g.fillRect(11, 29, 5, 15);
  g.fillRect(40, 29, 5, 15);
  g.fillRect(4, 26, 48, 4);
  g.fillRect(11, 4, 5, 9);
  g.fillRect(40, 4, 5, 9);
  g.generateTexture('chest-open', 56, 48);
}

function createDeadline(scene, g) {
  g.clear();
  // Horns
  g.fillStyle(0x5c0718, 1);
  g.fillTriangle(14, 36, 20, 4, 38, 28);
  g.fillTriangle(82, 36, 76, 4, 58, 28);
  // Body
  g.fillStyle(0x9e0e2f, 1);
  g.fillCircle(48, 54, 38);
  g.fillStyle(0xff2d55, 1);
  g.fillCircle(48, 54, 34);
  // Clock on the forehead
  g.fillStyle(0x2b0712, 1);
  g.fillCircle(48, 24, 14);
  g.fillStyle(0xfff1e0, 1);
  g.fillCircle(48, 24, 11);
  g.lineStyle(2.2, 0x2b0712, 1);
  g.lineBetween(48, 24, 48, 15);
  g.lineBetween(48, 24, 55, 27);
  g.fillStyle(0x2b0712, 1);
  g.fillCircle(48, 24, 2);
  // Eyes
  g.fillStyle(0xffffff, 1);
  g.fillCircle(36, 51, 8);
  g.fillCircle(60, 51, 8);
  g.fillStyle(0x2b0712, 1);
  g.fillCircle(37, 52, 4);
  g.fillCircle(59, 52, 4);
  // Angry brows
  g.lineStyle(5, 0x4a0512, 1);
  g.lineBetween(25, 41, 43, 47);
  g.lineBetween(71, 41, 53, 47);
  // Mouth with teeth
  g.fillStyle(0x4a0512, 1);
  g.fillRoundedRect(31, 65, 34, 11, 4);
  g.fillStyle(0xffffff, 1);
  for (let i = 0; i < 4; i++) g.fillRect(34 + i * 8, 66, 5, 4);
  g.generateTexture('deadline', 96, 96);
}

function createBait(scene) {
  const size = 64;
  const tex = scene.textures.createCanvas('bait', size, size);
  const ctx = tex.context;
  const c = size / 2;
  const grad = ctx.createRadialGradient(c - 8, c - 10, 2, c, c, 28);
  grad.addColorStop(0, '#fffbe0');
  grad.addColorStop(0.45, '#ffe14d');
  grad.addColorStop(1, '#d98a00');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(c, c, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#7a4a00';
  ctx.stroke();
  ctx.font = 'bold 30px "Trebuchet MS", Verdana, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#3a1c71';
  ctx.fillText('×2', c, c + 2);
  tex.refresh();
}

function createOrb(scene, g) {
  g.clear();
  g.fillStyle(0x9e0e2f, 1);
  g.fillCircle(12, 12, 10);
  g.fillStyle(0xff2d55, 1);
  g.fillCircle(12, 12, 7.5);
  g.fillStyle(0xffe9a8, 1);
  g.fillCircle(12, 12, 3);
  g.generateTexture('orb', 24, 24);
}

export function createTextures(scene) {
  createGlow(scene, 'glow-cyan', '80, 235, 255');
  createGlow(scene, 'glow-red', '255, 60, 90');
  createGlow(scene, 'glow-gold', '255, 210, 60');
  createGlow(scene, 'glow-blue', '90, 150, 255');
  createGrid(scene);

  const g = scene.make.graphics({ x: 0, y: 0, add: false });
  createPlayer(scene, g);
  createChaser(scene, g);
  createZigzag(scene, g);
  createCrystal(scene, g);
  createSpark(scene, g);
  createChest(scene, g);
  createChestOpen(scene, g);
  createDeadline(scene, g);
  createOrb(scene, g);
  createBait(scene);
  g.destroy();
}
