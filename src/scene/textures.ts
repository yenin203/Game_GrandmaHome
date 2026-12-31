// 程式貼圖：紅磚、磨石子地、木紋、埕地、紅紙。
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
let seed = 7;
export const rand = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

function texture(c: HTMLCanvasElement, rx = 1, ry = 1): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace; t.wrapS = t.wrapT = RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 4;
  return t;
}
function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, colors: string[], size: number): void {
  for (let i = 0; i < n; i++) { g.fillStyle = colors[Math.floor(rand() * colors.length)]!; g.fillRect(rand() * w, rand() * h, 1 + rand() * size, 1 + rand() * size); }
}

/** 一張代表 1 公尺見方：8 排磚。 */
export function brick(rx: number, ry: number): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#e3cdb0'; g.fillRect(0, 0, 256, 256);
  const tones = ['#b8533a', '#ad4a33', '#c05d40', '#a94c38', '#b75a3b'];
  for (let row = 0; row < 8; row++) for (let i = -1; i < 4; i++) {
    g.fillStyle = tones[Math.floor(rand() * tones.length)]!;
    g.fillRect(i * 64 + (row % 2) * 32 + 2, row * 32 + 2, 60, 28);
  }
  speckle(g, 256, 256, 900, ['#00000018', '#ffffff18'], 2);
  const t = texture(c, rx, ry); t.userData.kind = 'brick';      // 併網格時同一種只留一張
  return t;
}
export function terrazzo(rx: number, ry: number): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#b9ac96'; g.fillRect(0, 0, 256, 256);
  speckle(g, 256, 256, 2400, ['#8f826d', '#d9cfbb', '#a2664f', '#6f6a5c', '#cbbfa8'], 3);
  g.strokeStyle = '#8a7a5e'; g.lineWidth = 2; g.strokeRect(0, 0, 256, 256);
  const t = texture(c, rx, ry); t.userData.kind = 'terrazzo';      // 併網格時同一種只留一張
  return t;
}
export function wood(base: string, dark: string): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = dark;
  for (let i = 0; i < 60; i++) {
    const y = rand() * 256;
    g.globalAlpha = 0.12 + rand() * 0.3; g.lineWidth = 0.5 + rand() * 2;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + rand() * 10 - 5, 170, y + rand() * 10 - 5, 256, y); g.stroke();
  }
  return texture(c);
}
export function couplet(text: string, w: number, h: number): CanvasTexture {
  const [c, g] = canvas(w, h);
  g.fillStyle = '#c53a2c'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e8b44a'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = '#2b1a10'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const across = w > h, chars = [...text], cell = (across ? w - 16 : h - 16) / chars.length;
  g.font = `700 ${Math.min(cell, across ? h : w) * 0.72}px "Songti TC", "PMingLiU", serif`;
  chars.forEach((ch, i) => g.fillText(ch, across ? 8 + cell * (i + 0.5) : w / 2, across ? h / 2 : 8 + cell * (i + 0.5)));
  return texture(c);
}
/** 窗外、門外的遠景：淡天色、柔和的樹影。 */
export function outdoors(w: number, h: number): CanvasTexture {
  const [c, g] = canvas(w, h), sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#a9cfe6'); sky.addColorStop(1, '#e9ead2');
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  const count = Math.round(w / h * 46);
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = h * (0.5 + rand() * 0.55), r = h * (0.08 + rand() * 0.16), leaf = g.createRadialGradient(x, y, r * 0.3, x, y, r);
    const tone = ['110,150,90', '138,170,102', '92,132,84'][i % 3];
    leaf.addColorStop(0, `rgba(${tone},0.8)`); leaf.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = leaf; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return texture(c);
}
/** 紅瓦屋面：一排排筒瓦。一張代表 1 公尺見方。 */
export function tiles(rx: number, ry: number): CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#a53a26'; g.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    const l = g.createLinearGradient(x, 0, x + 16, 0);
    l.addColorStop(0, '#7e2a1b'); l.addColorStop(0.5, '#d2603f'); l.addColorStop(1, '#8a2f1e');
    g.fillStyle = l; g.fillRect(x + 2, 0, 12, 128);
  }
  g.fillStyle = '#00000040';
  for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 3);
  const t = texture(c, rx, ry); t.userData.kind = 'tiles';      // 併網格時同一種只留一張
  return t;
}
/** 大花布：紅底粉花。 */
export function floral(): CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = '#c8283c'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 26; i++) {
    const x = rand() * 256, y = rand() * 256, r = 12 + rand() * 16;
    g.fillStyle = '#3f7a46'; g.beginPath(); g.ellipse(x + r, y + r * 0.6, r * 0.8, r * 0.34, 0.7, 0, 7); g.fill();
    for (let k = 0; k < 6; k++) { g.fillStyle = i % 3 ? '#f39ab4' : '#f8d4dc'; g.beginPath(); g.arc(x + Math.cos(k) * r * 0.55, y + Math.sin(k) * r * 0.55, r * 0.5, 0, 7); g.fill(); }
    g.fillStyle = '#f0c64a'; g.beginPath(); g.arc(x, y, r * 0.28, 0, 7); g.fill();
  }
  return texture(c);
}
