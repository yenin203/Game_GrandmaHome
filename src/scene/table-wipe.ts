// 擦桌子（近看版）：抹布跟著指標走，看得到的灰全部擦掉才算完成；抹布髒了就到臉盆搓一搓。
import { CanvasTexture, Group, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, Plane, Vector2, Vector3 } from 'three';
import { allClean, canvasVisible, cleanRatio, remaining, removed, resetDust, settle, stamp, T } from './table-dust';
import { armsReady, createArms, type Pose, type Side } from './arms';
import { below, reveal } from './reveal';
import { BASIN, basin, clothMesh, drips, dustFilm, foam, gloss, handMap, tableTop, towelMaterial, twistMesh, water } from './table-props';

export { cleanRatio };
const arms = createArms({ mirror: T.x, shadow: true });
const hands = arms.group, { pose: poseArm, tipWorld } = arms;
export const DIST = 0.55;
const HOME = { x: -0.42, z: 0.82 }, STEP = 0.008;
/** 擦掉這麼多比例就算「快好了」：換提示字，停手一下剩下的灰會發亮。 */
export const ALMOST = 0.85;
/** 擦掉全桌這麼多比例的灰，抹布就到「很髒」；一張桌子大約洗兩次。 */
const DIRT_AT = 0.4;

const state = {
  mode: 'off' as 'off' | 'wipe' | 'wash', wiped: false, dirt: 0, washes: 0, washStep: 0, progress: 0,
  cloth: { x: HOME.x, z: HOME.z }, vel: { x: 0, z: 0 }, look: { x: -0.5, z: 0.77 }, wet: 0,
};
const pointer = { x: 0, y: 0, down: false, lastX: 0 };
let blend = 0, stale = 0, doneAt = -1, finishAt = -1, now = 0, stampedAt = { x: HOME.x, z: HOME.z }, left = { x: HOME.x - 0.25, z: HOME.z }, twist = 0, rubX = 0, portrait = false, ripple = 0;
/** 給外面（HUD、語音）接事件。 */
export type Sound =
  | { type: 'wipe'; speed: number }      // 擦的時候每幀送，speed 0..1；停下送一次 0
  | { type: 'soak' }                     // 按進水裡
  | { type: 'rub'; strength: number }    // 搓：每換一次方向
  | { type: 'wring'; amount: number }    // 擰：每多四分之一送一次，amount 0..1
  | { type: 'done' };                    // 整張擦完
export const events = { done: () => {}, dirty: () => {}, washed: () => {}, sound: (_: Sound) => {} };
let wiping = false, soaking = false, rubDir = 0, wrung = 0;
/** 手現在在哪一邊（桌上或臉盆）；換邊時先收出畫面，鏡頭移過去，快到了再伸進來。 */
let place: 'wipe' | 'wash' = 'wipe', lift = 1;

// ── 場景 ──
export const group = new Group();
const towel = towelMaterial(), cloth = clothMesh(towel.material), rag = twistMesh(towel.material), pool = water(), suds = foam(), drops = drips(), bowl = basin();
const star = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!, glow = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  glow.addColorStop(0, 'rgba(255,214,90,0.95)'); glow.addColorStop(0.45, 'rgba(255,205,70,0.4)'); glow.addColorStop(1, 'rgba(255,205,70,0)'); x.fillStyle = glow; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#fff'; x.beginPath(); x.moveTo(64, 12); x.quadraticCurveTo(68, 60, 116, 64); x.quadraticCurveTo(68, 68, 64, 116); x.quadraticCurveTo(60, 68, 12, 64); x.quadraticCurveTo(60, 60, 64, 12); x.fill();
  return new CanvasTexture(c);
})();
const sparks = Array.from({ length: 7 }, () => { const m = new Mesh(new PlaneGeometry(0.06, 0.06), new MeshBasicMaterial({ map: star, transparent: true, depthWrite: false, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.visible = false; return m; });
const sheen = (() => {
  const c = document.createElement('canvas'); c.width = 128; c.height = 8; const x = c.getContext('2d')!, l = x.createLinearGradient(0, 0, 128, 0);
  l.addColorStop(0, 'rgba(244,248,250,0)'); l.addColorStop(0.5, 'rgba(244,248,250,1)'); l.addColorStop(1, 'rgba(244,248,250,0)'); x.fillStyle = l; x.fillRect(0, 0, 128, 8);
  const m = new Mesh(new PlaneGeometry(0.28, T.d), new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0, toneMapped: false })); m.rotation.x = -Math.PI / 2; m.position.set(T.x, T.top + 0.003, T.z); return m;
})();
const tools = new Group();
tools.visible = false;
tools.add(cloth.mesh, sheen, ...sparks, bowl, pool.mesh, suds.mesh, rag.mesh, drops.mesh, hands);
group.add(tableTop(), dustFilm(), tools);

// ── 手：先在原點附近把姿勢解好，之後整隻跟著布平移 ──
interface Base { palm: Vector3; back: Vector3; along: Vector3; armDir: Vector3; curls: number[]; thumb: number; splay: number[]; dx: number; dz: number }
const FLAT = [-20, 6, 4, -14, 12, 9, -13, 14, 9, -13, 14, 9, -12, 12, 9], SPLAY = [-6, 4, 13, 20];
const SOFT = [-6, 14, 12, 8, 30, 20, 10, 34, 22, 12, 34, 22, 12, 30, 20], GRIP = [4, 20, 20, 24, 48, 34, 27, 50, 36, 29, 50, 36, 30, 46, 34];
const arm = (side: number, up = 0.45) => new Vector3(side * (portrait ? 0.28 : 0.52), portrait ? 0.16 : up, portrait ? 0.95 : 0.72);
let base: Record<'r' | 'l' | 'rubL' | 'rubR' | 'gripL' | 'gripR', Base>, rightMap: (dx: number, dz: number) => number, rubMap: typeof rightMap, gripPoints: Vector3[] = [];

function toPose(b: Base, at: Vector3, yaw = 0, roll = 0): Pose {
  const up = new Vector3(0, 1, 0), along = b.along.clone().applyAxisAngle(up, yaw), back = b.back.clone().applyAxisAngle(new Vector3(1, 0, 0), roll).normalize();
  along.addScaledVector(back, -along.dot(back)).normalize();
  return { palm: at, back, along, armDir: b.armDir.clone().applyAxisAngle(up, yaw * 0.6), curls: b.curls, thumbSpread: b.thumb, splay: b.splay };
}
function lay(side: Side, b: Base, floor: number, tipY: number): void {
  const v = new Vector3(), at = new Vector3(b.dx, T.top + 0.03, b.dz);
  for (let pass = 0; pass < 22; pass++) {
    poseArm(side, toPose(b, at));
    at.y += (floor - Math.min(...arms.vertices(side).map((p) => p.y))) * 0.6;
    for (let f = 0; f < 5; f++) { tipWorld(side, f, v); const i = f * 3; b.curls[i] = Math.max(f ? -30 : -34, Math.min(26, b.curls[i]! + Math.max(-4, Math.min(4, (v.y - tipY) * 300)))); }
  }
  b.palm.copy(at);
}
function prepare(): void {
  const make = (side: number, dx: number, dz: number, back: Vector3, along: Vector3, curls: number[], thumb: number, up = 0.45): Base => ({ palm: new Vector3(), back, along, armDir: arm(side, up), curls: [...curls], thumb, splay: SPLAY, dx, dz });
  const r = make(1, 0.014, 0.03, new Vector3(0, 1, 0.1), new Vector3(-0.34, 0, -1), FLAT, -24);
  const l = make(-1, 0, 0, new Vector3(0, 1, 0.08), new Vector3(0.4, 0, -1), FLAT, -22);
  lay('r', r, T.top + 0.017, T.top + 0.022);
  rightMap = handMap(arms.vertices('r'), 0, 0);
  lay('l', l, T.top + 0.002, T.top + 0.009);
  // 記下左手外框（相對掌心的 x、z）
  const verts = arms.vertices('l'), lo = verts.reduce((a, p) => a.min(p), new Vector3(9, 9, 9)), hi = verts.reduce((a, p) => a.max(p), new Vector3(-9, -9, -9));
  leftBox = [lo.x, hi.x].flatMap((bx) => [lo.z, hi.z].map((bz) => new Vector3(bx - l.palm.x, T.top + 0.02, bz - l.palm.z)));
  const w = BASIN.water;
  const rub = ([-1, 1] as const).map((s) => { const b = make(s, s * 0.074, 0.02 - s * 0.012, new Vector3(s * 0.4, 1, 0.12), new Vector3(-s * 0.75, -0.15, -0.66), SOFT, -22, 0.42); b.palm.set(BASIN.x + b.dx, w + 0.045, BASIN.z + b.dz); poseArm(s < 0 ? 'l' : 'r', toPose(b, b.palm)); return b; });
  rubMap = handMap([...arms.vertices('l'), ...arms.vertices('r')], BASIN.x, BASIN.z);
  const grip = ([-1, 1] as const).map((s) => { const b = make(s, s * 0.082, 0.006, new Vector3(s * 0.08, 1, 0), new Vector3(-s * 0.18, -s * 0.05, -1), GRIP, -14, 0.42); b.palm.set(BASIN.x + b.dx, w + 0.132, BASIN.z + b.dz); poseArm(s < 0 ? 'l' : 'r', toPose(b, b.palm, 0, s * 0.42)); return b; });
  gripPoints = [...arms.vertices('l'), ...arms.vertices('r')];
  base = { r, l, rubL: rub[0]!, rubR: rub[1]!, gripL: grip[0]!, gripR: grip[1]! };
}

export function enterWipe(): void {
  state.mode = 'wipe'; hands.visible = tools.visible = true; blend = 0; place = 'wipe'; lift = 1;
  pointer.down = false;
}
export function leaveWipe(): void { if (wiping) { wiping = false; events.sound({ type: 'wipe', speed: 0 }); } state.mode = 'off'; hands.visible = tools.visible = false; pointer.down = false; }
export function resetWipe(): void {
  resetDust(); Object.assign(state, { wiped: false, dirt: 0, washes: 0, washStep: 0, wet: 0 });
  Object.assign(state.cloth, HOME); stampedAt = { ...HOME }; Object.assign(state.look, { x: -0.5, z: 0.77 }); doneAt = -1; stale = 0;
}
export function startWash(): void {
  if (state.mode !== 'wipe' || state.wiped) return;
  if (wiping) { wiping = false; events.sound({ type: 'wipe', speed: 0 }); }
  state.mode = 'wash'; state.washStep = 1; state.progress = 0; twist = 0; rubX = 0; finishAt = -1; pointer.down = false;
}
export function cancelWash(): void { if (state.mode === 'wash') { state.mode = 'wipe'; state.washStep = 0; pointer.down = false; } }
/** x, y 是畫面比例 0..1。 */
export function point(x: number, y: number, down: boolean): void {
  if (down && !pointer.down) pointer.lastX = x;
  pointer.x = x; pointer.y = y; pointer.down = down;
}

// ── 鏡頭 ──
const rad = Math.PI / 180;
const frameOf = (aspect: number, wash: boolean) => (aspect < 1 ? (wash ? 0.54 : 0.7) : aspect > 2 ? 0.305 : 0.345);
export function wipeShot(aspect: number): { pos: Vector3; look: Vector3; fov: number } {
  const k = blend * blend * (3 - 2 * blend), pitch = (62 - 4 * k) * rad;
  const look = new Vector3(state.look.x, T.top, state.look.z).lerp(new Vector3(BASIN.x, BASIN.water + 0.03, BASIN.z + (aspect < 1 ? 0.035 : 0.02)), k);
  const frame = frameOf(aspect, false) + (frameOf(aspect, true) - frameOf(aspect, false)) * k;
  return { pos: look.clone().add(new Vector3(0, Math.sin(pitch) * DIST, Math.cos(pitch) * DIST)), look, fov: (2 * Math.atan(frame / 2 / DIST)) / rad };
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
function follow(dt: number, aspect: number): void {
  const frame = frameOf(aspect, false), halfW = frame * aspect / 2, halfD = frame / 2 / Math.sin(62 * rad), mx = Math.min(0.2, halfW * 0.6);
  const to = (look: number, at: number, half: number) => (at - look > half ? at - half : look - at > half ? at + half : look);
  const tx = clamp(to(state.look.x, state.cloth.x, halfW * 0.45), T.x0 + mx, T.x1 - mx), tz = clamp(to(state.look.z, state.cloth.z, halfD * 0.45), T.z0 + 0.08, T.z1 - 0.06);
  const max = 0.5 * dt, k = 1 - Math.exp(-dt * 6);
  state.look.x += clamp((tx - state.look.x) * k, -max, max); state.look.z += clamp((tz - state.look.z) * k, -max, max);
}

let leftOut = false, leftBox: Vector3[] = [];
/** 左手（手腕以上）放在 (x, z) 時，是否整隻在畫面內；margin 是畫面邊要留的比例。 */
function inView(camera: PerspectiveCamera, x: number, z: number, margin: number): boolean {
  return leftBox.every((o) => { const q = o.clone(); q.x += x; q.z += z; q.project(camera); return Math.abs(q.x) < 1 - margin && Math.abs(q.y) < 1 - margin; });
}
const ray = new Raycaster(), ndc = new Vector2(), hit = new Vector3(), top = new Plane(new Vector3(0, 1, 0), -T.top);

function wipeStep(dt: number, camera: PerspectiveCamera, aspect: number): void {
  const c = state.cloth, was = { ...c };
  if (pointer.down && !state.wiped && blend < 0.05 && lift >= 1) {
    ndc.set(pointer.x * 2 - 1, 1 - pointer.y * 2); ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(top, hit)) {
      const k = 1 - Math.exp(-dt * 18), max = 1.3 * dt;
      c.x += clamp((clamp(hit.x, T.x0, T.x1) - c.x) * k, -max, max); c.z += clamp((clamp(hit.z, T.z0, T.z1) - c.z) * k, -max, max);
    }
  }
  const s = 1 - Math.exp(-dt * 10);
  state.vel.x += ((c.x - was.x) / dt - state.vel.x) * s; state.vel.z += ((c.z - was.z) / dt - state.vel.z) * s;
  follow(dt, aspect);
  const yaw = -0.2 + clamp(state.vel.x * 0.35, -0.28, 0.28);
  // 沿路每 8 公釐蓋一次布的形狀
  let got = 0;
  if (pointer.down && !state.wiped && blend < 0.05 && lift >= 1) {
    const keep = state.dirt <= 0.6 ? 0 : 0.965 * Math.min(1, (state.dirt - 0.6) / 0.4);
    const dx = c.x - stampedAt.x, dz = c.z - stampedAt.z, d = Math.hypot(dx, dz), n = Math.floor(d / STEP);
    for (let i = 1; i <= n; i++) got += stamp(stampedAt.x + dx * (i * STEP / d), stampedAt.z + dz * (i * STEP / d), yaw, keep);
    if (n) stampedAt = { x: stampedAt.x + dx * (n * STEP / d), z: stampedAt.z + dz * (n * STEP / d) };
  } else stampedAt = { ...c };
  if (got) {
    stale = 0;
    const was2 = state.dirt;
    state.dirt = Math.min(1, state.dirt + (removed() - lastRemoved) / DIRT_AT);
    if (was2 < 0.95 && state.dirt >= 0.95) events.dirty();
  } else stale += dt;
  lastRemoved = removed();
  if (!state.wiped && allClean()) { settle(); state.wiped = true; doneAt = now; events.sound({ type: 'done' }); events.done(); }

  const speed = pointer.down && !state.wiped ? Math.min(1, Math.hypot(state.vel.x, state.vel.z) / 0.6) : 0;
  if (speed > 0.04) { wiping = true; events.sound({ type: 'wipe', speed }); }
  else if (wiping) { wiping = false; events.sound({ type: 'wipe', speed: 0 }); }

  const swing = yaw + 0.2;
  poseArm('r', toPose(base.r, new Vector3(c.x + base.r.dx, base.r.palm.y, c.z + base.r.dz), swing));
  // 左手：整隻放得下才扶在左側，否則整隻退出畫面；任何時候都不貼近右手
  const spot = { x: c.x - 0.215, z: c.z + 0.02 }, room = leftOut ? 0.015 : 0;
  leftOut = spot.x < T.x0 + 0.055 + room || !inView(camera, spot.x, spot.z, leftOut ? 0.03 : 0);
  const goal = leftOut ? { x: state.look.x - frameOf(aspect, false) * aspect / 2 - 0.22, z: state.look.z + 0.16 } : spot;
  const k = 1 - Math.exp(-dt * (leftOut ? 14 : 7));
  left.x = Math.min(left.x + (goal.x - left.x) * k, c.x - 0.19); left.z += (goal.z - left.z) * k;
  poseArm('l', toPose(base.l, new Vector3(left.x, base.l.palm.y, left.z)));
  const cos = Math.cos(swing), sin = Math.sin(swing);
  cloth.shape(c.x, T.top + 0.001, c.z, yaw, state.vel.x, state.vel.z, 0.017, 0.004, (x, z) => { const dx = x - c.x, dz = z - c.z; return rightMap(dx * cos - dz * sin, dx * sin + dz * cos); });
}
let lastRemoved = 0;

function washStep(dt: number): void {
  const w = BASIN.water, dx = pointer.down ? pointer.x - pointer.lastX : 0;
  pointer.lastX = pointer.x;
  const ready = blend > 0.95 && lift >= 1;
  if (ready && pointer.down && finishAt < 0) {
    if (state.washStep === 1) state.progress += dt / 0.8;
    else if (state.washStep === 2) state.progress += Math.abs(dx) / 2.4;
    else if (state.washStep === 3) { state.progress += Math.abs(dx) / 0.55; twist = Math.min(1, state.progress); }
    if (state.progress >= 1) {
      if (state.washStep < 3) { state.washStep++; state.progress = 0; }
      else { state.progress = 1; finishAt = now + 0.6; }
    }
  }
  const step = state.washStep, p = state.progress;
  const active = ready && pointer.down && finishAt < 0;
  if (active && step === 1 && !soaking) events.sound({ type: 'soak' });
  soaking = active && step === 1;
  if (active && step === 2 && Math.abs(dx) > 0.004 && Math.sign(dx) !== rubDir) { rubDir = Math.sign(dx); events.sound({ type: 'rub', strength: Math.min(1, Math.abs(dx) * 14) }); }
  if (step !== 3) wrung = 0;
  else if (Math.floor(p * 4) > wrung) { wrung = Math.floor(p * 4); events.sound({ type: 'wring', amount: Math.min(1, p) }); }
  rubX += (((step === 2 && pointer.down) ? clamp((pointer.x - 0.5) * 0.14, -0.035, 0.035) : 0) - rubX) * (1 - Math.exp(-dt * 16));
  ripple -= dt;
  if (ripple <= 0 && ((pointer.down && step < 3) || step === 3 && pointer.down)) { ripple = 0.14; pool.drop(BASIN.x + rubX * 2 + (Math.random() - 0.5) * 0.12, BASIN.z + (Math.random() - 0.5) * 0.08, now, step === 3 ? 0.0022 : 0.0035); }
  cloth.mesh.visible = step < 3; rag.mesh.visible = step === 3;
  if (step < 3) {
    const lift = step === 1 ? 0.06 * (1 - Math.min(1, p * 1.4)) : 0;
    for (const [side, b, s] of [['l', base.rubL, -1], ['r', base.rubR, 1]] as const) {
      const at = b.palm.clone(); at.x += rubX * (s < 0 ? 1 : 0.35); at.z += rubX * s * 0.6; at.y += lift - (step === 2 && pointer.down ? 0.004 * Math.abs(Math.sin(now * 11 + s)) : 0);
      poseArm(side, toPose(b, at, rubX * s * 2));
    }
    const sink = step === 1 ? 0.012 * (1 - Math.min(1, p)) : 0;
    cloth.shape(BASIN.x + rubX * 0.6, w - 0.022 + sink, BASIN.z + 0.005, 0.15 + rubX * 4, rubX * 8, 0, 0.022, 0.024, (x, z) => rubMap(x - BASIN.x - rubX * 0.6, z - BASIN.z) + lift);
  } else {
    for (const [side, b, s] of [['l', base.gripL, -1], ['r', base.gripR, 1]] as const) poseArm(side, toPose(b, b.palm, 0, s * (0.15 + 0.55 * twist)));
    rag.shape(BASIN.x, w + 0.085, BASIN.z - 0.008, twist, gripPoints);
  }
  drops.update(step === 3 && pointer.down ? 1 : finishAt > 0 ? 0.3 : 0, now, w + 0.06);
  if (finishAt > 0 && now >= finishAt && state.mode === 'wash') {
    state.dirt = 0; state.washes++; state.wet = 1; state.mode = 'wipe'; state.washStep = 0; finishAt = -1; pointer.down = false; events.washed();
  }
}

export function updateWipe(dt: number, camera: PerspectiveCamera, aspect: number): void {
  if (state.mode === 'off' || !armsReady()) return;
  if (!base || portrait !== aspect < 1) { portrait = aspect < 1; prepare(); }
  now += dt;
  if (state.mode !== place) { lift = Math.max(0, lift - dt / 0.25); if (lift === 0) place = state.mode; }
  else {
    blend = clamp(blend + (place === 'wash' ? 1 : -1) * dt / 0.7, 0, 1);
    if (Math.abs(blend - (place === 'wash' ? 1 : 0)) < 0.2) lift = Math.min(1, lift + dt / 0.3);
  }
  // 姿勢在原位算，算完才挪
  hands.position.set(0, 0, 0); cloth.mesh.position.set(0, 0, 0); rag.mesh.position.set(0, 0, 0); hands.updateMatrixWorld(true);
  state.wet = Math.max(0, state.wet - dt / 18);
  if (place === 'wash') washStep(dt);
  else {
    cloth.mesh.visible = true; rag.mesh.visible = false; drops.update(0, now, 0);
    wipeStep(dt, camera, aspect);
  }
  towel.dirt.value = state.mode === 'wash' && state.washStep === 3 ? state.dirt * 0.25 : state.mode === 'wash' && state.washStep === 2 ? state.dirt * (1 - 0.6 * state.progress) : state.dirt;
  towel.wet(state.mode === 'wash' ? 0.8 : state.wet);
  const murky = state.mode === 'wash' ? clamp(0.1 + (state.washes % 3) * 0.08 + state.dirt * (state.washStep === 1 ? 0.2 : state.washStep === 2 ? 0.25 + 0.55 * state.progress : 0.8), 0, 1) : 0.1;
    pool.update(now, murky);
  suds.update(state.mode === 'wash' ? (state.washStep === 2 ? state.progress : state.washStep === 3 ? 1 - 0.5 * state.progress : 0) : 0, now);
  gloss.value.set(state.look.x - 0.06, state.look.z - 0.07);
  const shown = Math.min(lift, reveal.v), show = shown > 0;
  arms.show('l', show); arms.show('r', show);
  if (!show) cloth.mesh.visible = rag.mesh.visible = false;
  else if (shown < 1) { below(camera, shown, true, hands.position); cloth.mesh.position.copy(hands.position); rag.mesh.position.copy(hands.position); }
  celebrate();
}

/** 擦完的反光與亮點；剩一點點又找不到時，殘灰輕輕閃一下。 */
function celebrate(): void {
  const age = doneAt < 0 ? -1 : now - doneAt;
  sheen.material.opacity = age >= 0 && age < 1.3 ? 0.3 * Math.sin(Math.PI * age / 1.3) : 0;
  sheen.position.x = T.x0 + 0.14 + (T.w - 0.28) * clamp(age / 1.3, 0, 1);
  const hint = !state.wiped && stale > 1.5 && cleanRatio() > ALMOST
    // 鏡頭跟著抹布，從最靠近它的開始亮，手機直拿才看得到
    ? remaining(99).sort((a, b) => Math.hypot(a[0] - state.cloth.x, a[1] - state.cloth.z) - Math.hypot(b[0] - state.cloth.x, b[1] - state.cloth.z)).slice(0, sparks.length) : [];
  sparks.forEach((m, i) => {
    let size = 0;
    if (age >= 0.2 && age < 1.8) { m.position.set(T.x0 + 0.08 + ((i * 0.37) % 0.86), T.top + 0.01, T.z0 + 0.07 + ((i * 0.23) % 0.46)); size = Math.max(0, Math.sin((age - 0.2 - i * 0.1) * 4)) * 1.6; }
    else if (hint[i]) { m.position.set(hint[i]![0], T.top + 0.006, hint[i]![1]); size = 1.15 + Math.sin(now * 4 + i * 2) * 0.35; }      // 一直亮著，大小跳動
    m.visible = size > 0.02; m.scale.setScalar(size);
  });
}

// ── 給畫面與驗證讀 ──
export const washInfo = (): { step: number; ready: boolean } => ({ step: state.mode === 'wash' ? state.washStep : 0, ready: state.mode === 'wash' && place === 'wash' && blend > 0.95 && lift >= 1 });
export function tableState() {
  return { cloth: [state.cloth.x, state.cloth.z], remain: state.wiped ? [] : remaining(3), dustVisible: canvasVisible(), dirt: state.dirt, washes: state.washes, washStep: state.washStep };
}
