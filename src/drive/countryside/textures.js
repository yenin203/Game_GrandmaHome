// 程式貼圖：柏油路、田、遠田、天空、福字牌。
import * as THREE from 'three';
import { rng } from './geo.js';

function make(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), rng(17));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const dots = (g, r, w, h, n, colors, size) => { for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(r(0, colors.length))]; g.fillRect(r(0, w), r(0, h), r(1, size), r(1, size)); } };

/** 橫向 6.4 公尺、縱向 24 公尺。main 才有邊線與黃虛線（照遊戲原本的畫法）。 */
export const asphalt = (main) => make(256, 1024, (g, r) => {
  g.fillStyle = '#7c7a78'; g.fillRect(0, 0, 256, 1024);
  dots(g, r, 256, 1024, 9000, ['#8d8b88', '#6d6b6a', '#959390', '#63615f'], 3);
  for (const x of [62, 194]) { const l = g.createLinearGradient(x - 26, 0, x + 26, 0); l.addColorStop(0, '#0000'); l.addColorStop(0.5, '#00000026'); l.addColorStop(1, '#0000'); g.fillStyle = l; g.fillRect(x - 26, 0, 52, 1024); }
  for (const [x, y, w, h] of [[150, 430, 66, 130]]) {
    g.fillStyle = '#76747300'; g.fillRect(x, y, w, h); dots(g, r, 0, 0, 0, [], 1);
    for (let i = 0; i < 260; i++) { g.fillStyle = r() > 0.5 ? '#7a7877' : '#646262'; g.fillRect(x + r(0, w - 2), y + r(0, h - 2), 2, 2); }
    g.strokeStyle = '#66636066'; g.lineWidth = 1; g.strokeRect(x, y, w, h);
  }
  g.strokeStyle = '#55524e99'; g.lineWidth = 0.8;
  for (let i = 0; i < 3; i++) {
    let x = r(20, 236), y = r(0, 1024);
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 7; k++) { x += r(-16, 16); y += r(4, 26); g.lineTo(x, y); }
    g.stroke();
  }
  if (main) {
    g.fillStyle = '#e8e4d6'; for (const x of [3, 247]) g.fillRect(x, 0, 6, 1024);
    g.fillStyle = '#e3b93c'; for (let y = 0; y < 1024; y += 256) g.fillRect(125, y, 6, 128);
    dots(g, r, 256, 1024, 900, ['#7c7a7866'], 3);
  }
});
/** 一張 4 公尺見方。 */
export const paddy = (kind) => make(256, 256, (g, r) => {
  if (kind === 'water') {
    const s = g.createLinearGradient(0, 0, 256, 256);
    s.addColorStop(0, '#6fa6cf'); s.addColorStop(0.5, '#93c3e0'); s.addColorStop(1, '#639cc4');
    g.fillStyle = s; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 14; i++) { const x = r(20, 236), y = r(20, 236), q = g.createRadialGradient(x, y, 2, x, y, r(14, 30)); q.addColorStop(0, '#ffffffaa'); q.addColorStop(1, '#ffffff00'); g.fillStyle = q; g.fillRect(x - 32, y - 32, 64, 64); }
    g.fillStyle = '#5d8a45';
    for (let x = 12; x < 256; x += 32) for (let y = 8; y < 256; y += 22) { g.fillRect(x, y, 3, 7); g.fillStyle = '#5d8a4555'; g.fillRect(x, y + 8, 3, 6); g.fillStyle = '#5d8a45'; }
  } else if (kind === 'soil') {
    g.fillStyle = '#8c6a47'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = '#6e5236'; g.fillRect(x, 0, 12, 256); }
    dots(g, r, 256, 256, 1600, ['#a2825c', '#75593b', '#5e452c'], 4);
  } else {
    const gold = kind === 'gold';
    g.fillStyle = gold ? '#a88a34' : '#4f7a30'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = gold ? '#c9a640' : '#6d9c3a'; g.fillRect(x + 4, 0, 20, 256); }
    dots(g, r, 256, 256, 3200, gold ? ['#e2c35c', '#8d7029', '#d4b04a'] : ['#86b447', '#3f6828', '#9cc455'], 4);
  }
});
/** 遠處的田：一張 96 公尺見方的拼布。 */
export const farFields = () => make(512, 512, (g, r) => {
  g.fillStyle = '#8a9c55'; g.fillRect(0, 0, 512, 512);
  const tones = ['#7fa04a', '#93ab52', '#6f9242', '#b5a654', '#a3b35c', '#789c45', '#8dab4c'];
  for (let y = 0; y < 512; y += 64) for (let x = (y / 64 % 2) * -40; x < 512; x += 85) {
    g.fillStyle = tones[Math.floor(r(0, tones.length))]; g.fillRect(x + 3, y + 3, 80, 59);
    g.fillStyle = '#ffffff12'; for (let k = 0; k < 8; k++) g.fillRect(x + 6 + k * 10, y + 4, 3, 56);
  }
  dots(g, r, 512, 512, 2500, ['#ffffff14', '#00000014'], 3);
});
/** 天空半球：上藍下淡，加幾朵積雲。 */
export const sky = () => make(2048, 512, (g, r) => {
  const s = g.createLinearGradient(0, 0, 0, 512);
  s.addColorStop(0, '#6aa9dc'); s.addColorStop(0.55, '#9ccbe8'); s.addColorStop(0.92, '#d8ebee'); s.addColorStop(1, '#e6eee4');
  g.fillStyle = s; g.fillRect(0, 0, 2048, 512);
  const puff = (x, y, w, h, color) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, color); q.addColorStop(0.65, color); q.addColorStop(1, '#ffffff00'); g.save(); g.translate(x, y); g.scale(w, h); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
  for (let c = 0; c < 17; c++) {
    const x = (c + r(0, 0.6)) * 2048 / 17, y = r(330, 445), size = r(0.55, 1.25);
    for (let i = 0; i < 9; i++) puff(x + r(-60, 60) * size, y + r(-4, 8), r(22, 40) * size, r(8, 14) * size, '#dfe9efcc');
    for (let i = 0; i < 8; i++) puff(x + r(-42, 42) * size, y - r(4, 30) * size, r(16, 30) * size, r(12, 22) * size, '#ffffffee');
  }
}, false);
export const fortune = () => make(128, 128, (g) => {
  g.fillStyle = '#c22f22'; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = '#e8b44a'; g.lineWidth = 8; g.strokeRect(6, 6, 116, 116);
  g.fillStyle = '#f5d373'; g.font = '700 84px "Songti TC", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('福', 64, 68);
}, false);
