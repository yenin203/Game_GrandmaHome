// 三輪車：上下車、踩踏與轉向、碰撞。撞到只沿邊滑過或停下；下車一定落在空地。
import { PORCH_Z, TRIKE_HOME, BOUNDS, type Rect } from '../courtyard-layout';
import { NO_RIDE } from '../rooms/rooms-data';
import { sfx } from '../audio/synth';
import { isBlocked } from '../player/collision';
import { input, player, releaseAll } from '../player/move';
import { useGame } from '../store';
import { obstacles } from './Items';

const RADIUS = 0.36, TOP = 1.8, BACK = 0.9, TURN_RADIUS = 0.8, LOOK = 1.05;
/** 前輪半徑（公尺），輪子轉角＝滾過的距離除以它。 */
export const FRONT_R = 0.129;
/** 騎乘時的俯仰範圍。下限就是上車時的視角：再低頭只看得到手臂的切口。 */
export const RIDE_PITCH = [-0.2, 0.3] as const;
export const trike = { ...TRIKE_HOME, v: 0, steer: 0, fork: 0, wheel: 0, bells: 0 };
let rel = 0, lastYaw = 0;

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** 騎車時不能進去的地方：走路的障礙，加上整個簷廊與屋內。 */
export const rideBlocks = (): Rect[] => [...obstacles(), NO_RIDE, [BOUNDS[0], BOUNDS[1], PORCH_Z, BOUNDS[3]]];

export function resetTrike(): void { Object.assign(trike, TRIKE_HOME, { v: 0, steer: 0, fork: 0 }); }
export function ringBell(): void { if (useGame.getState().mode !== 'ride') return; trike.bells++; sfx.bell(); }

export function mount(): void {
  releaseAll(); trike.v = 0; rel = 0;
  player.yaw = lastYaw = trike.yaw; player.pitch = RIDE_PITCH[0];
  useGame.setState({ mode: 'ride', moving: true, prompt: null, target: null });
}
/** 依左、右、後、前的順序找一塊站得下的空地；找不到就留在車上。 */
export function dismount(): boolean {
  const s = useGame.getState();
  if (s.moving) return true;
  const solid: Rect[] = [...obstacles(), NO_RIDE, [trike.x - 0.3, trike.x + 0.3, trike.z - 0.3, trike.z + 0.3]];
  for (const d of [0.65, 0.9, 1.2]) for (const turn of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
    const x = trike.x - Math.sin(trike.yaw + turn) * d, z = trike.z - Math.cos(trike.yaw + turn) * d;
    if (x < BOUNDS[0] + 0.26 || x > BOUNDS[1] - 0.26 || z < BOUNDS[2] + 0.26 || z > BOUNDS[3] - 0.26 || isBlocked(x, z, solid)) continue;
    releaseAll(); trike.v = 0; trike.steer = 0;
    Object.assign(player, { x, z, yaw: trike.yaw, pitch: -0.35 });
    useGame.setState({ mode: 'walk', moving: true });
    return true;
  }
  return false;
}

export function stepTrike(dt: number): void {
  const key = (...c: string[]) => (c.some((k) => input.keys.has(k)) ? 1 : 0);
  const throttle = clamp(input.stickZ + key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown'), -1, 1);
  trike.steer = clamp(input.stickX + key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft'), -1, 1);
  const want = throttle * (throttle > 0 ? TOP : BACK);
  trike.v += clamp(want - trike.v, -3.5 * dt, 3.5 * dt);
  trike.yaw = wrap(trike.yaw - trike.steer * trike.v / TURN_RADIUS * dt);
  // 移動前就重疊的不擋（和走路一樣），X、Z 分開試，沿邊滑得過去
  const blocks = rideBlocks(), solid = blocks.filter((o) => !isBlocked(trike.x, trike.z, [o], RADIUS));
  const nx = clamp(trike.x - Math.sin(trike.yaw) * trike.v * dt, BOUNDS[0] + RADIUS, BOUNDS[1] - RADIUS);
  const okX = !isBlocked(nx, trike.z, solid, RADIUS);
  const px = trike.x, pz = trike.z;
  if (okX) trike.x = nx;
  const nz = clamp(trike.z - Math.cos(trike.yaw) * trike.v * dt, BOUNDS[2] + RADIUS, PORCH_Z - RADIUS);
  if (!isBlocked(trike.x, nz, solid, RADIUS)) trike.z = nz;
  const moved = Math.hypot(trike.x - px, trike.z - pz);
  if (moved < Math.abs(trike.v) * dt * 0.2) trike.v *= 1 - Math.min(1, 6 * dt);
  trike.wheel += Math.sign(trike.v) * moved;
  trike.fork += (-trike.steer * 0.5 - trike.fork) * (1 - Math.exp(-dt * 10));

  // 轉頭限左右 60 度，車轉彎時視線跟著車
  rel = clamp(rel + wrap(player.yaw - lastYaw), -LOOK, LOOK);
  player.yaw = lastYaw = wrap(trike.yaw + rel);
  player.pitch = clamp(player.pitch, ...RIDE_PITCH);
  player.x = trike.x; player.z = trike.z;
}
