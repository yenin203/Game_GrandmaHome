// 走動碰撞（自早餐店精簡）：玩家是圓，家具是矩形；X、Z 分開試，一軸被擋另一軸照走，所以沿牆會滑。
import { BOUNDS, type Rect } from '../courtyard-layout';

export const PLAYER_RADIUS = 0.25;
const MAX_STEP = 0.05;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
export const isBlocked = (x: number, z: number, obs: readonly Rect[], r = PLAYER_RADIUS): boolean =>
  obs.some((o) => x > o[0] - r && x < o[1] + r && z > o[2] - r && z < o[3] + r);

export function moveSlide(p: { x: number; z: number }, dx: number, dz: number, obs: readonly Rect[]): { x: number; z: number } {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / MAX_STEP)), sx = dx / n, sz = dz / n, r = PLAYER_RADIUS;
  // 移動前就已經重疊的（例如剛在腳下放下木凳）這一步不擋，走得出去；離開後照常擋路
  const solid = obs.filter((o) => !isBlocked(p.x, p.z, [o]));
  let { x, z } = p;
  for (let i = 0; i < n; i++) {
    const nx = clamp(x + sx, BOUNDS[0] + r, BOUNDS[1] - r);
    if (!isBlocked(nx, z, solid)) x = nx;
    const nz = clamp(z + sz, BOUNDS[2] + r, BOUNDS[3] - r);
    if (!isBlocked(x, nz, solid)) z = nz;
  }
  return { x, z };
}
