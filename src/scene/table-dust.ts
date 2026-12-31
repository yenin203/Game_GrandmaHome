// 桌上的灰塵：顏色固定，剩多少看 alpha。完成判定直接讀畫出來的那份 alpha，看得到就是還沒擦完。
import { CanvasTexture, SRGBColorSpace } from 'three';

export const T = { x: -0.6, z: 0.7, w: 1.0, d: 0.6, top: 0.72, x0: -1.1, x1: -0.1, z0: 0.4, z1: 1.0 };
export const W = 768, H = 461;
/** 低於這個 alpha（0–255）眼睛看不出來。 */
export const UNSEEN = 10;
const BLOCK = 4, BX = Math.ceil(W / BLOCK), BY = Math.ceil(H / BLOCK);

let seed = 23;
export const rand = (): number => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
const g = canvas.getContext('2d', { willReadFrequently: true })!;
export const dustTexture = new CanvasTexture(canvas);
dustTexture.colorSpace = SRGBColorSpace;
let image: ImageData, initial: Uint8ClampedArray, total = 0, visible = 0, mass = 0, removedMass = 0;
const blockCount = new Uint16Array(BX * BY);
/** 固定的雜訊，讓抹布邊緣帶走的灰不規則。 */
const noise = Float32Array.from({ length: W * H }, () => rand());
const coarse = Float32Array.from({ length: 97 * 61 }, () => rand());
const lumpy = (x: number, y: number) => { const fx = x / 9, fy = y / 9, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, v = (a: number, b: number) => coarse[((b % 61) * 97 + (a % 97))]!; return (v(i, j) * (1 - tx) + v(i + 1, j) * tx) * (1 - ty) + (v(i, j + 1) * (1 - tx) + v(i + 1, j + 1) * tx) * ty; };

function paint(): void {
  g.clearRect(0, 0, W, H);
  g.fillStyle = 'rgba(205,190,162,0.58)'; g.fillRect(0, 0, W, H);
  const blob = (x: number, y: number, r: number, c: string) => { const grad = g.createRadialGradient(x, y, 0, x, y, r); grad.addColorStop(0, c); grad.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 260; i++) blob(rand() * W, rand() * H, 10 + rand() * 46, rand() < 0.55 ? 'rgba(232,222,200,0.34)' : 'rgba(146,128,100,0.22)');
  for (let i = 0; i < 9000; i++) { g.fillStyle = rand() < 0.55 ? `rgba(242,234,214,${0.3 + rand() * 0.45})` : `rgba(124,104,78,${0.2 + rand() * 0.4})`; g.beginPath(); g.arc(rand() * W, rand() * H, 0.5 + rand() ** 3 * 1.9, 0, 7); g.fill(); }
  g.lineWidth = 0.9;
  for (let i = 0; i < 110; i++) { const x = rand() * W, y = rand() * H; g.strokeStyle = 'rgba(238,230,212,0.45)'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + rand() * 14 - 7, y + rand() * 14 - 7, x + rand() * 24 - 12, y + rand() * 24 - 12); g.stroke(); }
  g.strokeStyle = 'rgba(120,96,66,0.38)'; g.lineWidth = 5;
  for (const [x, y, r] of [[190, 190, 40], [525, 120, 35], [620, 322, 43]] as const) { g.beginPath(); g.arc(x, y, r, 0.4, 5.5); g.stroke(); }
}

export function resetDust(): void {
  seed = 41; paint();
  image = g.getImageData(0, 0, W, H);
  initial = image.data.slice();
  blockCount.fill(0); total = visible = 0; mass = removedMass = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = image.data[(y * W + x) * 4 + 3]!;
    mass += a;
    if (a > UNSEEN) { visible++; blockCount[Math.floor(y / BLOCK) * BX + Math.floor(x / BLOCK)]!++; }
  }
  total = visible;
  dustTexture.needsUpdate = true;
}
resetDust();

export const visiblePixels = (): number => visible;
export const cleanRatio = (): number => 1 - visible / total;
/** 已經擦掉的灰占全桌的比例（抹布變髒用）。 */
export const removed = (): number => removedMass / mass;

/** 抹布蓋住的形狀，本地座標（公尺）。outline(ex, ez) 與布的外緣同一套公式。 */
export const CLOTH = { w: 0.2, d: 0.15 };
export const outline = (ex: number, ez: number): [number, number] => [ex * CLOTH.w / 2 * (1 + 0.07 * Math.sin(ez * 4.1 + 1) + 0.035 * Math.sin(ez * 11)), ez * CLOTH.d / 2 * (1 + 0.08 * Math.sin(ex * 3.3) + 0.03 * Math.sin(ex * 13 + 2))];

/** 布停在 (cx, cz) 轉 yaw 時擦一下。keep 是中心處留下的比例（乾淨布 0，髒布接近 1）。回傳這次擦掉多少。 */
export function stamp(cx: number, cz: number, yaw: number, keep: number): number {
  const c = Math.cos(yaw), s = Math.sin(yaw), sx = W / T.w, sz = H / T.d, R = 0.14, feather = 0.014;
  const x0 = Math.max(0, Math.floor((cx - R - T.x0) * sx)), x1 = Math.min(W - 1, Math.ceil((cx + R - T.x0) * sx));
  const y0 = Math.max(0, Math.floor((cz - R - T.z0) * sz)), y1 = Math.min(H - 1, Math.ceil((cz + R - T.z0) * sz));
  if (x1 <= x0 || y1 <= y0) return 0;
  const d = image.data;
  let got = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = (y * W + x) * 4 + 3, a = d[i]!;
    if (!a) continue;
    const dx = T.x0 + (x + 0.5) / sx - cx, dz = T.z0 + (y + 0.5) / sz - cz, lx = dx * c - dz * s, lz = dx * s + dz * c;
    const ex = lx / (CLOTH.w / 2), ez = lz / (CLOTH.d / 2);
    if (Math.abs(ex) > 1.3 || Math.abs(ez) > 1.3) continue;
    const hw = outline(1, Math.max(-1, Math.min(1, ez)))[0], hd = outline(Math.max(-1, Math.min(1, ex)), 1)[1];
    // 離布邊多遠（正的在裡面），加上雜訊讓邊界毛毛的
    const inside = Math.min(hw - Math.abs(lx), hd - Math.abs(lz)) + (lumpy(x, y) - 0.5) * 0.016 + (noise[y * W + x]! - 0.5) * 0.004;
    if (inside <= 0) continue;
    const f = Math.min(1, inside / feather), left = 1 - f * f * (3 - 2 * f) * (1 - keep);
    const next = f >= 1 && keep <= 0.001 ? 0 : Math.floor(a * left);
    if (next === a) continue;
    d[i] = next; got += a - next;
    if (a > UNSEEN && next <= UNSEEN) { visible--; blockCount[Math.floor(y / BLOCK) * BX + Math.floor(x / BLOCK)]!--; }
  }
  if (got) { removedMass += got; g.putImageData(image, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1); dustTexture.needsUpdate = true; }
  return got;
}

/** 看得到的灰全部擦掉了。單獨一兩個像素（小於約 5 公釐見方的四分之一）眼睛看不到，不為難玩家。 */
export function allClean(): boolean {
  if (visible > 400) return false;
  return blockCount.every((n) => n < 4);
}
/** 擦完時清掉看不到的零星像素。 */
export function settle(): void {
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 0;
  visible = 0; blockCount.fill(0); g.putImageData(image, 0, 0); dustTexture.needsUpdate = true;
}
/** 還看得到灰的地方（世界座標），大塊的在前。 */
export function remaining(limit = 3): [number, number][] {
  const list: { n: number; x: number; z: number }[] = [];
  for (let j = 0; j < BY; j += 6) for (let i = 0; i < BX; i += 6) {
    let n = 0, sx = 0, sz = 0;
    for (let b = j; b < Math.min(BY, j + 6); b++) for (let a = i; a < Math.min(BX, i + 6); a++) { const k = blockCount[b * BX + a]!; if (k >= 4) { n += k; sx += k * (a + 0.5); sz += k * (b + 0.5); } }
    if (n) list.push({ n, x: T.x0 + sx / n * BLOCK / W * T.w, z: T.z0 + sz / n * BLOCK / H * T.d });
  }
  return list.sort((a, b) => b.n - a.n).slice(0, limit).map((s) => [s.x, s.z]);
}
export function canvasVisible(): number {
  const data = g.getImageData(0, 0, W, H).data;
  let n = 0; for (let i = 3; i < data.length; i += 4) if (data[i]! > UNSEEN) n++;
  return n;
}
/** 前後對比圖用：暫時換回開場的灰，回傳還原函式。 */
export function showInitialDust(): () => void {
  const keep = image.data.slice(), put = (data: Uint8ClampedArray) => { image.data.set(data); g.putImageData(image, 0, 0); dustTexture.needsUpdate = true; };
  put(initial);
  return () => put(keep);
}
