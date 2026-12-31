// 玩家位置、朝向與輸入。yaw 就是相機的 rotation.y：0 看向 -Z（門），增加是向左轉；pitch 正是向上看。
import { START, type Rect } from '../scene/items-data';
import { moveSlide } from './collision';

export const WALK_SPEED = 1.6;
export const EYE = 1.5;
const SMOOTH = 12, MAX_PITCH = 1.35, TURN_KEY = 1.8;

export const player = { x: START.x, z: START.z, yaw: START.yaw, pitch: START.pitch, vx: 0, vz: 0 };
export const input = { keys: new Set<string>(), stickX: 0, stickZ: 0 };

export function resetPlayer(): void { Object.assign(player, START, { vx: 0, vz: 0 }); releaseAll(); }
export function releaseAll(): void { input.keys.clear(); input.stickX = input.stickZ = 0; player.vx = player.vz = 0; }

export function look(dyaw: number, dpitch: number): void {
  player.yaw = Math.atan2(Math.sin(player.yaw + dyaw), Math.cos(player.yaw + dyaw));
  player.pitch = Math.min(MAX_PITCH, Math.max(-MAX_PITCH, player.pitch + dpitch));
}

export function step(dt: number, obstacles: readonly Rect[]): void {
  const k = input.keys, has = (...c: string[]) => (c.some((x) => k.has(x)) ? 1 : 0);
  if (k.size) look((has('ArrowLeft') - has('ArrowRight')) * TURN_KEY * dt, 0);
  let mx = input.stickX + has('KeyD') - has('KeyA'), mz = input.stickZ + has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown');
  const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
  const s = Math.sin(player.yaw), c = Math.cos(player.yaw), a = 1 - Math.exp(-SMOOTH * dt);
  player.vx += ((-s * mz + c * mx) * WALK_SPEED - player.vx) * a;
  player.vz += ((-c * mz - s * mx) * WALK_SPEED - player.vz) * a;
  if (len === 0 && Math.hypot(player.vx, player.vz) < 0.03) { player.vx = player.vz = 0; return; }
  const m = moveSlide(player, player.vx * dt, player.vz * dt, obstacles);
  player.x = m.x; player.z = m.z;
}
