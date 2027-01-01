// 跟阿嬤揮手：打完招呼後出現一次提示；按了舉手揮幾下，阿嬤轉頭看你、點頭、回一句。
// 開車回來的那一趟在門外走到她面前就自動打招呼，不用按。直接進屋的人在正廳裡看不到她（隔著牆），按下去會先走到門外。
import { Vector3, type PerspectiveCamera } from 'three';
import { GREET_SPOT, roundPath } from '../courtyard-layout';
import { LINES } from '../lines';
import { player, releaseAll } from '../player/move';
import { say, useGame } from '../store';
import { createArms } from './arms';
import { reducedMotion } from './CameraRig';
import { mood } from './grandma-model';
import { STOOL } from './items-data';
import { obstacles } from './Items';

const OFFER_MS = 12000, WALK = 1.8, WAVE = 2.4, REPLY_AT = 0.7, LOOK_AFTER = 2.5;
/** 門外打招呼停多久、離多遠開始把視線轉向她。 */
const HOLD = 4.5, NOTICE = 3.5;
let arriving: 'coming' | 'greeting' | 'done' = 'done', greeted = WAVE, focus = 0, wasUp = false;
export function startArrival(): void { arriving = 'coming'; greeted = WAVE; focus = 0; }
/** 開車回來走路的每一幀：hold 是停下來打招呼，focus 是視線轉向阿嬤的比重。停下後重新按一次前進可以提早走。 */
export function arrival(dt: number, t: number, greetAt: number, up: boolean): { hold: boolean; focus: number } {
  if (arriving === 'coming' && t >= greetAt) {
    arriving = 'greeting'; greeted = 0; offered = true; wasUp = up;
    say(LINES.hello, 6000); armed = false;
    mood.happy = 1; mood.nod = 1;
  }
  if (greeted < HOLD) greeted += dt;
  if (arriving === 'greeting') {
    if (greeted >= (reducedMotion() ? 2.5 : HOLD) || (greeted > 1 && up && !wasUp)) arriving = 'done';
    wasUp = up;
  }
  const want = arriving === 'greeting' ? 1 : arriving === 'coming' ? Math.max(0, Math.min(1, (1 - (greetAt - t) / NOTICE) * 1.5)) : 0;      // 停下前就已經看著她
  focus += (want - focus) * (1 - Math.exp(-dt * (reducedMotion() ? 20 : 3)));
  return { hold: arriving === 'greeting', focus };
}
const arms = createArms({ stretch: 2 });
export const greetArms = arms.group;
greetArms.matrixAutoUpdate = false;

let armed = false, offered = false, timer = 0, t = -1, walk = 0, replied = false, linger = 0;
let path: [number, number][] = [], from = { yaw: 0, pitch: 0 }, to = { yaw: 0, pitch: 0 };

const dismiss = (): void => { clearTimeout(timer); if (useGame.getState().greet === 'offer') useGame.setState({ greet: 'none' }); };
useGame.subscribe((s, before) => {
  if (s.phase !== before.phase && (s.phase === 'start' || s.phase === 'drive')) { armed = offered = false; dismiss(); }
  const now = s.bubble?.text, was = before.bubble?.text;
  if (now === LINES.hello && was !== LINES.hello) armed = true;
  else if (armed && was === LINES.hello && now !== LINES.hello) {
    // 招呼說完、玩家還沒開始做別的事才問
    armed = false;
    if (!s.bubble && !offered && s.phase === 'play' && s.mode === 'walk' && !s.held) {
      offered = true;
      useGame.setState({ greet: 'offer' });
      timer = window.setTimeout(dismiss, OFFER_MS);
    }
  }
  if (s.greet === 'offer' && (s.mode !== 'walk' || s.held || s.carrying || s.phase !== 'play' || (s.bubble && s.bubble !== before.bubble))) dismiss();
});

export function wave(): void {
  const s = useGame.getState();
  if (s.greet !== 'offer' || s.mode !== 'walk' || s.moving) return;
  clearTimeout(timer); releaseAll();
  const inHall = Math.abs(player.x) < 2.2 && player.z > -1.45;
  const free = (x: number, z: number) => !obstacles().some((o) => x > o[0] - 0.27 && x < o[1] + 0.27 && z > o[2] - 0.27 && z < o[3] + 0.27);
  path = inHall ? roundPath([[player.x, player.z], [0, -0.5], [0, -2], GREET_SPOT], free) : [[player.x, player.z]];
  const [x, z] = path[path.length - 1]!;
  from = { yaw: player.yaw, pitch: player.pitch };
  to = { yaw: Math.atan2(-(STOOL.x - x), -(STOOL.z - z)), pitch: Math.atan2(1.12 - 1.5, Math.hypot(STOOL.x - x, STOOL.z - z)) };
  walk = reducedMotion() ? 0.001 : inHall ? WALK : 0.5;
  t = 0; replied = false;
  useGame.setState({ greet: 'waving', moving: true });
}

const ease = (k: number): number => k * k * (3 - 2 * k);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
function along(k: number): void {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i]![0], p[1] - path[i]![1]));
  let left = k * lengths.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]! || i === lengths.length - 1) {
      const u = lengths[i] ? Math.min(1, left / lengths[i]!) : 1, a = path[i]!, b = path[i + 1]!;
      player.x = a[0] + (b[0] - a[0]) * u; player.z = a[1] + (b[1] - a[1]) * u;
      return;
    }
    left -= lengths[i]!;
  }
}
const palm = new Vector3(), up = new Vector3(), back = new Vector3(), armDir = new Vector3(), axis = new Vector3(0, 0, 1);
function hand(camera: PerspectiveCamera, time: number): void {
  const depth = 0.42, halfH = depth * Math.tan(camera.fov * Math.PI / 360), halfW = halfH * camera.aspect;
  const raise = ease(Math.max(0, Math.min(1, time / 0.4, (WAVE - time) / 0.4))), swing = Math.sin((time - 0.4) * 9) * 0.32 * raise;
  greetArms.matrix.copy(camera.matrixWorld); greetArms.matrixWorldNeedsUpdate = true;
  palm.set(Math.min(0.19, halfW * 0.62) - swing * 0.06, -halfH * 0.54 - (1 - raise) * halfH * 1.5, -depth);
  up.set(0, 1, 0).applyAxisAngle(axis, swing); back.set(0, 0, 1);
  arms.pose('r', { palm, along: up, back, armDir: armDir.set(0.12 + swing * 0.3, -1, 0.22), curls: [-6, 14, 10, -2, 8, 6, -2, 8, 6, -2, 8, 6, 0, 10, 8], thumbSpread: -22 });
  arms.show('l', false);
}

/** 每幀。阿嬤的轉頭角度放在 mood.look。開車回來走路時，眼睛在 (foot.x, foot.z)，由呼叫端給。 */
export function updateGreet(dt: number, camera: PerspectiveCamera): void {
  const s = useGame.getState(), outside = s.phase === 'drive' && s.driveStage === 'foot';
  const px = outside ? camera.position.x : player.x, pz = outside ? camera.position.z : player.z;
  let want = 0;
  greetArms.visible = false;
  if (t >= 0 && s.phase === 'play') {
    t += dt;
    const k = ease(Math.min(1, t / walk)), time = t - walk;
    along(k);
    player.yaw = from.yaw + wrap(to.yaw - from.yaw) * k; player.pitch = from.pitch + (to.pitch - from.pitch) * k;
    if (time > 0) {
      want = 1; greetArms.visible = true; hand(camera, time);
      if (!replied && time > REPLY_AT) { replied = true; mood.happy = 1; mood.nod = 1; say(LINES.good[4]!, 3000); }
    }
    if (time >= WAVE) { t = -1; linger = LOOK_AFTER; greetArms.visible = false; useGame.setState({ greet: 'none', moving: false }); }
  } else if (linger > 0) { linger -= dt; want = 1; }
  // 走近了她先抬頭看過來
  if (outside && Math.hypot(px - STOOL.x, pz - STOOL.z) < 4) want = 1;
  if (outside && greeted < WAVE) { greetArms.visible = true; hand(camera, greeted); }
  // 她臉朝 -z，角度換到她自己的座標
  const angle = Math.atan2(-(px - STOOL.x), -(pz - STOOL.z));
  const rate = 1 - Math.exp(-dt * 4);
  mood.look += ((want ? Math.max(-1.5, Math.min(1.5, angle)) : 0) - mood.look) * rate;
  mood.lift += (want - mood.lift) * rate;
}
