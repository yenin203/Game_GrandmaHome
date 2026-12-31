// 開車路線與可走區域。座標：x 向東、z 向南（車子出發朝北，-z）。
export type Pt = [number, number];
/** 車子中心可以離道路中心多遠（路面半寬 3.2 加路肩）。 */
export const HALF = 3.8, ROAD = 3.2;
import { DOOR, PARK, YARD } from '../courtyard-layout';
export { DOOR, PARK, YARD };

/** Catmull-Rom 取樣，約每 3 公尺一點。 */
function smooth(c: Pt[]): Pt[] {
  const out: Pt[] = [c[0]!];
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(0, i - 1)]!, p1 = c[i]!, p2 = c[i + 1]!, p3 = c[Math.min(c.length - 1, i + 2)]!;
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      out.push([0, 1].map((a) => 0.5 * (2 * p1[a]! + (p2[a]! - p0[a]!) * t + (2 * p0[a]! - 5 * p1[a]! + 4 * p2[a]! - p3[a]!) * t * t + (3 * p1[a]! - p0[a]! - 3 * p2[a]! + p3[a]!) * t * t * t)) as Pt);
    }
  }
  return out;
}
export const MAIN = smooth([[0, 0], [0, -30], [0, -60], [6, -85], [14, -110], [14, -135], [8, -165], [0, -190], [0, -212], [0, -235], [0, -255], [0, -275]]);
export const BRANCH = smooth([[0, -212], [0.5, -224], [4, -232], [11, -236], [20, -236], [31, -236]]);
export const ROADS = [MAIN, BRANCH];
/** 開到停車場的路線。 */
export const ROUTE: Pt[] = [...MAIN.filter((p) => p[1] > -212), ...BRANCH];

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const within = (x: number, z: number, r: readonly [number, number, number, number]): boolean => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];

/** 在可走區域外就投影回最近的邊界；along 不是 null 代表剛剛超出，值是帶回來的方向。 */
export function confine(x: number, z: number): { x: number; z: number; along: Pt | null } {
  if (within(x, z, YARD)) return { x, z, along: null };
  const yx = clamp(x, YARD[0], YARD[1]), yz = clamp(z, YARD[2], YARD[3]);
  let best = { x: yx, z: yz, d: Math.hypot(x - yx, z - yz), along: [(YARD[0] + YARD[1]) / 2 - x, (YARD[2] + YARD[3]) / 2 - z] as Pt };
  for (const road of ROADS) for (let i = 1; i < road.length; i++) {
    const a = road[i - 1]!, b = road[i]!, dx = b[0] - a[0], dz = b[1] - a[1];
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1), px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(x - px, z - pz);
    if (d <= HALF) return { x, z, along: null };
    if (d - HALF < best.d) best = { x: px + (x - px) / d * HALF, z: pz + (z - pz) / d * HALF, d: d - HALF, along: [dx, dz] };
  }
  return { x: best.x, z: best.z, along: best.along };
}
