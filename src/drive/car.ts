// 車子與下車後走到門口的狀態。沒有碰撞反彈：位置只會被限制在可走區域內，所以永遠開得出來。
import { engineStop } from '../audio/moves';
import { useGame } from '../store';
import { GREET_SPOT, parked, roundPath, START_PATH, toLocal, TO_WORLD } from '../courtyard-layout';
import { obstacles } from '../scene/Items';
import { BODY } from '../scene/truck';
import { confine, PARK, within } from './road';

export interface Input { up: boolean; down: boolean; left: boolean; right: boolean }
export const input: Input = { up: false, down: false, left: false, right: false };
export const releaseInput = (): void => { input.up = input.down = input.left = input.right = false; };

export const car = { x: 1.4, z: 0, yaw: 0, v: 0, steer: 0, parkedFor: 0, off: false };
/** 下車後走進屋的位置（屋內座標）；t 是沿路線走了多遠。 */
export const foot = { x: 0, z: 0, t: 0, length: 0, yaw: 0, greetAt: 0, path: [] as [number, number][] };
/** 視線看前面多遠，轉彎前就慢慢轉過去。 */
const AHEAD = 1.4;

const TOP = 7.5, BACK = 3;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
export function place(x: number, z: number, yaw: number): void { Object.assign(car, { x, z, yaw, v: 0, steer: 0, parkedFor: 0, off: false }); }

/** 回傳 true 代表現在是停好的狀態（在框內停住過，且還沒開出去）。熄火前隨時可以再開動。 */
export function stepCar(dt: number): boolean {
  const want = (input.left ? 1 : 0) - (input.right ? 1 : 0);
  car.steer += Math.max(-3 * dt, Math.min(3 * dt, want - car.steer));
  if (input.up) car.v = Math.min(TOP, car.v + (car.v < 0 ? 8 : 3) * dt);
  else if (input.down) car.v = Math.max(-BACK, car.v - (car.v > 0 ? 8 : 2.5) * dt);
  else car.v -= Math.sign(car.v) * Math.min(Math.abs(car.v), 2 * dt);
  car.yaw = wrap(car.yaw + Math.max(-0.8, Math.min(0.8, car.v * Math.tan(car.steer * 0.55) / 2.6)) * dt);
  const c = confine(car.x - Math.sin(car.yaw) * car.v * dt, car.z - Math.cos(car.yaw) * car.v * dt);
  car.x = c.x; car.z = c.z;
  if (c.along) {
    // 頂到路邊：車頭慢慢轉回道路方向（倒車時車尾朝裡面），速度略減
    let to = Math.atan2(-c.along[0], -c.along[1]);
    if (within(c.x, c.z, [29, 51, -249, -223])) { if (car.v < 0) to = wrap(to + Math.PI); }
    else if (Math.abs(wrap(to - car.yaw)) > Math.PI / 2) to = wrap(to + Math.PI);
    car.yaw = wrap(car.yaw + Math.max(-1.2 * dt, Math.min(1.2 * dt, wrap(to - car.yaw))));
    car.v *= 1 - 0.3 * dt;
  }
  car.parkedFor = within(car.x, car.z, PARK) && Math.abs(car.v) < 0.1 && !input.up && !input.down ? car.parkedFor + dt : 0;
  return car.parkedFor >= 0.5;
}

/** 從駕駛座門邊下車；要走到簷廊若會穿過車身，就從車頭或車尾繞過去。 */
function aroundTruck(x: number, z: number, yaw: number): [number, number][] {
  const c = Math.cos(yaw), s = Math.sin(yaw), out = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  const [tx, tz] = START_PATH[0]!, gx = (tx - x) * c - (tz - z) * s, gz = (tx - x) * s + (tz - z) * c, sx = -1.6, sz = -0.2;
  const hits = Array.from({ length: 40 }, (_, i) => (i + 1) / 40).some((k) => Math.abs(sx + (gx - sx) * k) < 1.25 && Math.abs(sz + (gz - sz) * k) < 2.15);
  if (!hits) return [out(sx, sz)];
  const end = gz < 0 ? -2.8 : 2.8;
  return [out(sx, sz), out(sx, end), ...(gx > 0 ? [out(1.6, end)] : [])];
}
/** 走路時身體要離東西這麼遠。 */
function clearOfThings(x: number, z: number): boolean {
  const c = Math.cos(parked.yaw), s = Math.sin(parked.yaw), dx = x - parked.x, dz = z - parked.z, u = dx * c - dz * s, v = dx * s + dz * c;
  if (u > BODY.x0 - 0.3 && u < BODY.x1 + 0.3 && v > BODY.z0 - 0.3 && v < BODY.z1 + 0.3) return false;
  return !obstacles().some((o) => x > o[0] - 0.3 && x < o[1] + 0.3 && z > o[2] - 0.3 && z < o[3] + 0.3);
}
/** 熄火下車（按鈕與 E 鍵共用）：先暗一下，再站到車邊。 */
export function engineOff(): void {
  const s = useGame.getState();
  if (s.phase !== 'drive' || s.driveStage !== 'parked' || s.fade) return;
  const [x, z] = toLocal(car.x, car.z);
  Object.assign(parked, { x, z, yaw: car.yaw - TO_WORLD.rot });
  // 繞車的最後一點已經在簷廊前的引導點旁邊就不用再拐過去，否則會折回一小段
  const around = aroundTruck(x, z, parked.yaw), [ex, ez] = around[around.length - 1]!, [ax, az] = START_PATH[0]!;
  foot.path = roundPath([...around, ...START_PATH.slice(Math.hypot(ex - ax, ez - az) < 2 ? 1 : 0)], clearOfThings);
  // 全長，以及離打招呼位置最近的那一點走了多遠
  let along = 0, best = Infinity;
  foot.path.forEach((p, i) => {
    if (i) along += Math.hypot(p[0] - foot.path[i - 1]![0], p[1] - foot.path[i - 1]![1]);
    const d = Math.hypot(p[0] - GREET_SPOT[0], p[1] - GREET_SPOT[1]);
    if (d < best) { best = d; foot.greetAt = along; }
  });
  foot.length = along;
  foot.t = 0; car.v = 0; car.off = true; releaseInput(); walkFoot(0);
  engineStop();
  useGame.setState({ fade: true });
  window.setTimeout(() => { releaseInput(); useGame.setState({ driveStage: 'foot', drove: true, fade: false }); }, 450);
}
function walkFoot(dt: number): void {
  foot.t = Math.max(0, Math.min(foot.length, foot.t + ((input.up ? 1 : 0) - (input.down ? 1 : 0)) * 1.6 * dt));
  parked.door = foot.t < 2.2;      // 走開一段後車門關上
  [foot.x, foot.z] = pointAt(foot.t);
  const [ax, az] = pointAt(Math.min(foot.length, foot.t + AHEAD)), [bx, bz] = pointAt(Math.max(0, Math.min(foot.t, foot.length - AHEAD)));
  const [fx, fz] = foot.t + AHEAD <= foot.length ? [foot.x, foot.z] : [bx, bz];      // 快到終點就沿最後一段看
  foot.yaw = Math.atan2(-(ax - fx), -(az - fz));
}
function pointAt(t: number): [number, number] {
  let left = t;
  for (let i = 1; i < foot.path.length; i++) {
    const a = foot.path[i - 1]!, b = foot.path[i]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left <= len || i === foot.path.length - 1) {
      const k = len ? Math.min(1, left / len) : 1;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    left -= len;
  }
  return foot.path[0]!;
}
/** 前進走進屋、後退走回來；回傳 true 代表走到正廳裡了。 */
export function stepFoot(dt: number): boolean {
  walkFoot(dt);
  return foot.t >= foot.length - 0.01;
}
