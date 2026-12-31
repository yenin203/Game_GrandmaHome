// 阿嬤背面的高度圖：量真正的衣服表面，不用固定常數。比同一列中線深很多的是往前伸的手臂，不算背。
import { DataTexture, FloatType, NearestFilter, RedFormat, SkinnedMesh, Vector3 } from 'three';
import { grandma } from './grandma-model';
import { STOOL } from './items-data';

const STEP = 0.008, X0 = -0.26, NX = 66, Y0 = 0.46, NY = 86;
export const AREA = { x0: STOOL.x + X0, y0: Y0, w: (NX - 1) * STEP, h: (NY - 1) * STEP };
const grid = new Float32Array(NX * NY).fill(-Infinity);
/** 給手臂 shader 用：同一張高度圖，沒有背的地方是很遠的 -999。 */
export const surfaceMap = new DataTexture(new Float32Array(NX * NY).fill(-999), NX, NY, RedFormat, FloatType);
surfaceMap.minFilter = surfaceMap.magFilter = NearestFilter;

export function measureBack(): void {
  grid.fill(-Infinity);
  grandma.updateMatrixWorld(true);
  grandma.traverse((o) => {
    const m = o as SkinnedMesh;
    if (!m.isSkinnedMesh || !m.visible) return;
    m.skeleton.update();
    const index = m.geometry.index!, verts = Array.from({ length: m.geometry.attributes.position!.count }, (_, i) => m.getVertexPosition(i, new Vector3()).applyMatrix4(m.matrixWorld));
    for (let t = 0; t < index.count; t += 3) {
      const a = verts[index.getX(t)]!, b = verts[index.getX(t + 1)]!, c = verts[index.getX(t + 2)]!;
      const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
      if (Math.abs(det) < 1e-10) continue;
      for (let i = Math.max(0, Math.ceil((Math.min(a.x, b.x, c.x) - AREA.x0) / STEP)); i < NX && AREA.x0 + i * STEP <= Math.max(a.x, b.x, c.x); i++)
        for (let j = Math.max(0, Math.ceil((Math.min(a.y, b.y, c.y) - Y0) / STEP)); j < NY && Y0 + j * STEP <= Math.max(a.y, b.y, c.y); j++) {
          const x = AREA.x0 + i * STEP, y = Y0 + j * STEP, u = ((b.y - c.y) * (x - c.x) + (c.x - b.x) * (y - c.y)) / det, w = ((c.y - a.y) * (x - c.x) + (a.x - c.x) * (y - c.y)) / det;
          if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) grid[j * NX + i] = Math.max(grid[j * NX + i]!, u * a.z + w * b.z + (1 - u - w) * c.z);
        }
    }
  });
  const mid = Math.round(-X0 / STEP), data = surfaceMap.image.data as Float32Array;
  for (let j = 0; j < NY; j++) {
    let ref = -Infinity;
    for (let i = mid - 10; i <= mid + 10; i++) ref = Math.max(ref, grid[j * NX + i]!);
    for (let i = 0; i < NX; i++) {
      const k = j * NX + i;
      if (grid[k]! < ref - 0.095) grid[k] = -Infinity;
      data[k] = Number.isFinite(grid[k]!) ? grid[k]! : -999;
    }
  }
  surfaceMap.needsUpdate = true;
}

/** (x, y) 處背面的 z（越大越靠近玩家）；不在背上回傳 -Infinity。 */
export function surface(x: number, y: number): number {
  const fx = (x - AREA.x0) / STEP, fy = (y - Y0) / STEP;
  if (fx < 0 || fy < 0 || fx > NX - 1 || fy > NY - 1) return -Infinity;
  const i = Math.min(NX - 2, Math.floor(fx)), j = Math.min(NY - 2, Math.floor(fy)), tx = fx - i, ty = fy - j;
  const g = (a: number, b: number) => grid[b * NX + a]!;
  const v = (g(i, j) * (1 - tx) + g(i + 1, j) * tx) * (1 - ty) + (g(i, j + 1) * (1 - tx) + g(i + 1, j + 1) * tx) * ty;
  return Number.isFinite(v) ? v : g(Math.round(fx), Math.round(fy));
}
