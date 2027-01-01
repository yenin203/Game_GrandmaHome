// 做事的地方：準星對到什麼、拿起與放好、擦桌子與按摩的指標操作、收尾與重來。
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Group, Plane, Quaternion, Euler, Raycaster, Vector2, Vector3, type Mesh, type PerspectiveCamera, type WebGLRenderer } from 'three';
import { fanHum } from '../audio/ambience';
import { sfx, wipeSound } from '../audio/synth';
import { updateCarryHands } from './carry-hands';
import { cleanRatio } from './table-dust';
import { enterWipe, events, leaveWipe, point, resetWipe, tableState } from './table-wipe';
import { LINES, PROMPTS } from '../lines';
import { attachDesktop, unlock } from '../player/desktop';
import { EYE, player, releaseAll, resetPlayer } from '../player/move';
import { say, useGame } from '../store';
import { BACK_Z, capture, reducedMotion } from './CameraRig';
import { mood } from './grandma-model';
import { apply, centerOf, currentSet, items, obstacles, scatter, settle, shadows, type Item } from './Items';
import gsap from 'gsap';
import { BOUNDS, WALLS } from '../courtyard-layout';
import { tvSpot, tvView } from './Tv';
import { PORCH_Z } from '../courtyard-layout';
import { ask, askAgain, deliver, giveBack, headBone, nameOf, objects, quest, resetQuest, SHAPE, take } from './quest';
import { dismount, FRONT_R, mount, resetTrike, ringBell, rideBlocks, trike } from './trike';
import { STOOL, TABLE } from './items-data';
import { greetArms, updateGreet, wave } from './greet';
import { revealIn, revealOut, revealReset } from './reveal';
import { models } from '../rooms/room-models';
import { inRoom } from '../rooms/Rooms';
import { on, THINGS, type Thing } from '../rooms/rooms-data';
import { resetThings, setThing, toggleThing } from '../rooms/use-thing';
import { enterMassage, hands as body, leaveMassage, pointAt, releaseMassage, screenPoints, updateMassage, updateRing } from './massage';

const REACH = 1.8;
/** 拿在手上的東西畫在眼前這麼近（比身體半徑小，不會插進牆裡）。 */
const HELD_AT = 0.22;
let camera: PerspectiveCamera, el: HTMLCanvasElement, renderer: WebGLRenderer;
const ray = new Raycaster(), ndc = new Vector2(), a = new Vector3(), b = new Vector3();
const tablePlane = new Plane(new Vector3(0, 1, 0), -TABLE.top);
const BACK = new Vector3(STOOL.x, 0.9, BACK_Z);
export const carry = new Group();
carry.visible = false;

let pointerId: number | null = null, wrongUntil = 0;
let timers: number[] = [];
const later = (ms: number, fn: () => void) => { timers.push(window.setTimeout(fn, ms)); };
const held = (): Item | null => items.find((it) => it.held) ?? null;
const onTable = (): boolean => items.some((it) => !it.placed && !it.held && Math.abs(it.obj.position.y - TABLE.top) < 0.02 && Math.abs(it.obj.position.x - TABLE.x) < TABLE.w / 2 && Math.abs(it.obj.position.z - TABLE.z) < TABLE.d / 2);

/** 擦過但還沒擦完。 */
const halfWiped = (): boolean => cleanRatio() > 0.005;
/** 眼睛到目標之間有沒有隔著牆（只看平面）。 */
function walled(x: number, z: number): boolean {
  const n = 24;
  for (let i = 1; i < n; i++) {
    const px = player.x + (x - player.x) * i / n, pz = player.z + (z - player.z) * i / n;
    if (WALLS.some((w) => px > w[0] && px < w[1] && pz > w[2] && pz < w[3])) return true;
  }
  return false;
}
/** 準星與球的距離比（小於 1 算對到）。 */
function sphere(center: Vector3, r: number, reach = REACH): number {
  const along = b.copy(center).sub(ray.ray.origin).dot(ray.ray.direction);
  if (along < 0 || ray.ray.origin.distanceTo(center) > reach || walled(center.x, center.z)) return Infinity;
  return ray.ray.distanceToPoint(center) / r;
}

function aim(): { target: string | null; prompt: string | null; guide: boolean; item: Item | null } {
  const s = useGame.getState();
  ndc.set(0, 0); ray.setFromCamera(ndc, camera);
  const h = held();
  const hidden = quest.stage === 'asked' && quest.item !== 'glasses';
  // 床下的拖鞋貼著地，站直往下看剛好超過手長，這一樣放寬
  const questAim = hidden ? sphere(questCenter(a), Math.max(0.11, SHAPE[quest.item].radius), quest.item === 'slipper' ? 2 : REACH) : Infinity;
  const onQuest = () => questAim < 1;
  if (quest.stage === 'held') {
    const ok = sphere(BACK, 0.35) < 1 || sphere(headAt(a), 0.2) < 1;
    return { target: ok ? 'grandma' : null, prompt: ok ? PROMPTS.give : null, guide: false, item: null };
  }
  if (h) {
    if (hidden && onQuest()) return { target: 'quest', prompt: PROMPTS.handsFull, guide: false, item: h };
    const ok = sphere(centerOf(h, a, h.home), Math.max(0.2, h.radius)) < 1;
    return { target: ok ? 'home' : null, prompt: performance.now() < wrongUntil ? PROMPTS.wrong : ok ? PROMPTS.place : null, guide: false, item: h };
  }
  // 要找的東西和家事物品同時在準星附近時，比誰對得準
  let item: Item | null = null, best = Math.min(1, questAim);
  for (const it of items) {
    if (it.placed) continue;
    const d = sphere(centerOf(it, a), Math.max(0.09, it.radius * 0.75));
    if (d < best) { best = d; item = it; }
  }
  if (item) return { target: item.def.id, prompt: PROMPTS.pick(item.def.name), guide: false, item };
  if (hidden && onQuest()) return { target: 'quest', prompt: PROMPTS.questPick(nameOf(quest.item)), guide: false, item: null };
  if (quest.stage === 'asked' && quest.item === 'glasses' && sphere(headAt(a), 0.15) < 1) return { target: 'glasses', prompt: PROMPTS.onHead, guide: false, item: null };
  // 房間裡可以動手的東西：人要在那一間
  let thing: Thing | null = null, closest = 1;
  for (const [id, t] of Object.entries(THINGS) as [Thing, (typeof THINGS)[Thing]][]) {
    if (!models[t.room].group.visible || !inRoom(t.room)) continue;
    if (id === 'radio' && quest.item === 'radio' && quest.stage !== 'idle') continue;      // 收音機被拿去藏了
    const d = sphere(a.set(...t.at), t.r);
    if (d < closest) { closest = d; thing = id; }
  }
  if (thing) return { target: thing, prompt: PROMPTS.things[thing][on[thing] ? 1 : 0]!, guide: false, item: null };
  if (s.trikeReady && sphere(a.set(trike.x, 0.45, trike.z), 0.4) < 1) return { target: 'trike', prompt: PROMPTS.ride, guide: false, item: null };
  if (player.x - tvSpot.x > 0.6 * Math.abs(player.z - tvSpot.z) && sphere(tvSpot, 0.32) < 1) return { target: 'tv', prompt: PROMPTS.tv[s.tv]!, guide: false, item: null };
  if (sphere(BACK, 0.3) < 1 || sphere(headAt(a), 0.15) < 1) {
    // 背後是按摩；側面和前面是跟她說話
    const behind = player.z > STOOL.z + 0.25 && Math.hypot(player.x - STOOL.x, player.z - STOOL.z) < 1.3;
    return { target: 'grandma', prompt: behind ? PROMPTS.massage : quest.stage === 'asked' ? PROMPTS.askGrandma : PROMPTS.chat, guide: false, item: null };
  }
  const hit = ray.ray.intersectPlane(tablePlane, a);
  if (hit && Math.abs(a.x - TABLE.x) < TABLE.w / 2 && Math.abs(a.z - TABLE.z) < TABLE.d / 2 && ray.ray.origin.distanceTo(a) < REACH && !walled(a.x, a.z)) {
    const prompt = onTable() ? PROMPTS.clearTable : s.wiped ? null : halfWiped() ? PROMPTS.wipeMore : PROMPTS.wipe;
    return { target: 'table', prompt, guide: false, item: null };
  }
  // 十件都收好了：沒對到東西時，輕輕帶到下一件
  const next = s.placed === items.length ? (!s.wiped ? (halfWiped() ? PROMPTS.guideTableMore : PROMPTS.guideTable) : !s.massaged ? PROMPTS.guideGrandma : null) : null;
  return { target: null, prompt: next, guide: !!next, item: null };
}

export function act(): void {
  const s = useGame.getState();
  if (s.phase !== 'play' || s.moving) return;
  if (s.mode === 'ride') { if (!dismount()) wrongUntil = performance.now() + 1600; return; }
  if (s.mode !== 'walk') { back(); return; }
  const found = aim();
  // 準星對著東西就做那件事；什麼都沒對到才是揮手
  if (!found.target && !held() && s.greet === 'offer') { wave(); return; }
  if (found.target === 'quest') { if (held()) sfx.back(); else { if (quest.item === 'radio') setThing('radio', false); take(); } return; }
  if (quest.stage === 'held') { if (found.target === 'grandma') deliver(); else sfx.back(); return; }
  if (held()) {
    if (found.target === 'home') place(found.item!);
    else { wrongUntil = performance.now() + 1600; sfx.back(); }
    return;
  }
  if (found.item) pick(found.item);
  else if (found.target && found.target in THINGS) toggleThing(found.target as Thing);
  else if (found.target === 'trike') { releaseAll(); sfx.pick(); mount(); }
  else if (found.target === 'tv') { const tv = (s.tv + 1) % 4; useGame.setState({ tv }); sfx.tv(tv); }
  else if (found.target === 'table' && (found.prompt === PROMPTS.wipe || found.prompt === PROMPTS.wipeMore)) enter('table');
  else if (found.target === 'grandma' && found.prompt === PROMPTS.massage) enter('massage');
  else if (found.target === 'glasses') deliver();
  else if (found.target === 'grandma' && quest.stage === 'asked') askAgain();
  else if (found.target === 'grandma' && quest.stage === 'idle') { ask(); if (useGame.getState().quest === nameOf('radio')) setThing('radio', false); }
  else if (found.target === 'table' && found.prompt === PROMPTS.clearTable) sfx.back();
}

function pick(it: Item): void {
  it.held = true; it.obj.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = false; });
  wrongUntil = 0; shadows.dirty = 3; sfx.pick();
  useGame.setState({ held: it.def.id });
}
/** 把手上的東西放回剛才拿起的地方。 */
export function putBack(): void {
  const it = held(), s = useGame.getState();
  if (s.phase !== 'play' || s.mode !== 'walk' || s.moving) return;
  if (quest.stage === 'held') { giveBack(); return; }
  if (!it) return;
  it.held = false; wrongUntil = 0; sfx.back();
  useGame.setState({ held: null });
  const from = { p: it.obj.position.clone(), q: it.obj.quaternion.clone(), s: it.obj.scale.clone() }, to = it.start, k = { t: 0 };
  gsap.to(k, {
    t: 1, duration: reducedMotion() ? 0.001 : 0.35, ease: 'power2.inOut',
    onUpdate: () => { it.obj.position.lerpVectors(from.p, to.p, k.t); it.obj.quaternion.slerpQuaternions(from.q, to.q, k.t); it.obj.scale.lerpVectors(from.s, to.s, k.t); shadows.dirty = 2; },
    onComplete: () => { apply(it, to); it.obj.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = true; }); shadows.dirty = 3; },
  });
}
function place(it: Item): void {
  settle(it, !reducedMotion()); sfx.place();
  const placed = useGame.getState().placed + 1;
  useGame.setState({ placed, held: null });
  if (it.def.id === 'fan') fanHum(true);
  const special = LINES.placedSpecial[it.def.id];
  if (special) say(special, 2600); else if (placed % 3 === 1) say(LINES.placed[placed % LINES.placed.length]!, 2200);
  if (placed === items.length) later(1200, maybeFinish);
}

function enter(mode: 'table' | 'massage'): void {
  releaseAll(); unlock(); sfx.pick();
  useGame.setState({ mode, moving: true, prompt: null, target: null });
  revealIn(() => { useGame.setState({ moving: false }); });
  if (mode === 'table') { enterWipe(); say(LINES.tableStart); }
  else enterMassage();
}
export function back(): void {
  const s = useGame.getState();
  if (s.mode === 'walk' || s.moving) return;
  if (s.mode === 'ride') { act(); return; }
  endPointer();
  useGame.setState({ moving: true });
  revealOut(() => {
    if (useGame.getState().mode === 'walk') return;
    leaveMassage(); leaveWipe();
    useGame.setState({ mode: 'walk', moving: true });
    later(1100, maybeFinish);
  });
}

function maybeFinish(): void {
  const s = useGame.getState();
  if (s.shown || s.phase !== 'play' || s.mode !== 'walk' || s.moving || s.placed < items.length || !s.wiped || !s.massaged) return;
  useGame.setState({ shown: true, prompt: null });
  say(LINES.finish, 6000); sfx.done();
  later(2600, () => { releaseAll(); unlock(); useGame.setState({ shots: capture(), phase: 'compare' }); });
}

/** 全部弄亂再整理一次，換另一組起點。 */
export function restart(): void {
  timers.forEach(clearTimeout); timers = [];
  endPointer(); revealReset(); leaveMassage(); leaveWipe(); resetPlayer(); resetTrike(); resetQuest(); resetThings();
  scatter(currentSet() + 1); resetWipe(); fanHum(false);
  mood.relax = mood.happy = 0; wrongUntil = 0;
  useGame.setState({ phase: 'play', mode: 'walk', placed: 0, held: null, wiped: false, massaged: false, rounds: 0, shown: false, shots: null });
  say(LINES.again, 4200);
}

// ── 擦桌子、按摩時的指標操作 ──
// 擦桌子的事件：全部親手擦完才算完成
events.done = () => {
  useGame.setState({ wiped: true });
  sfx.shine(); say(LINES.tableDone);
  later(1900, () => { if (useGame.getState().mode === 'table') back(); });
};
events.dirty = () => say(LINES.clothDirty);
events.washed = () => say(LINES.clothClean);
events.sound = (s) => {
  if (s.type === 'wipe') wipeSound(s.speed);
  else if (s.type === 'soak') sfx.soak();
  else if (s.type === 'rub') sfx.rub(s.strength);
  else if (s.type === 'wring') sfx.wring(s.amount);
};
const wipeAt = (e: PointerEvent, held: boolean) => point(e.offsetX / el.clientWidth, e.offsetY / el.clientHeight, held);
function down(e: PointerEvent): void {
  const s = useGame.getState();
  if (pointerId !== null || s.phase !== 'play' || s.mode === 'walk' || s.mode === 'ride' || s.moving || e.button > 0) return;
  pointerId = e.pointerId; el.setPointerCapture(e.pointerId);
  if (s.mode === 'massage') pointAt(e.offsetX, e.offsetY, el, camera, true);
  else wipeAt(e, true);
}
function move(e: PointerEvent): void {
  const s = useGame.getState();
  if (s.moving) return;
  if (s.mode === 'massage') {
    // 滑鼠沒按住時手也跟著走，先看得到會按哪裡
    if (e.pointerId === pointerId || (pointerId === null && e.pointerType === 'mouse')) pointAt(e.offsetX, e.offsetY, el, camera, pointerId !== null);
  } else if (s.mode === 'table' && e.pointerId === pointerId) wipeAt(e, true);
}
function endPointer(e?: PointerEvent): void {
  if (e && e.pointerId !== pointerId) return;
  if (e) pointerId = null;
  if (e && useGame.getState().mode === 'table') wipeAt(e, false);
  else point(0.5, 0.5, false);
  releaseMassage();
}

const e1 = new Euler(), q1 = new Quaternion();
/** 手上的東西和兩隻手跟著眼睛走。 */
function updateCarry(): void {
  const it = held(), found = quest.stage === 'held' ? objects[quest.item] : null, walking = useGame.getState().mode === 'walk';
  carry.visible = !!(it || found) && walking;
  if (!it && !found) { updateCarryHands(camera, false, 0, 0, HELD_AT); return; }
  const t = Math.tan(camera.fov * Math.PI / 360), halfH = HELD_AT * t, k = HELD_AT / 0.6, shape = SHAPE[quest.item];
  const radius = it ? it.radius : shape.radius, scale = Math.min(1, 0.12 / radius) * k, r = radius * scale;
  const half = it ? Math.max(it.def.size[0], it.def.size[2]) * (it.def.scale ?? 1) * it.home.s.x * scale / 2 : shape.half * scale;
  a.set(0, -halfH * 0.56, -HELD_AT).applyMatrix4(camera.matrixWorld);
  if (it) {
    it.obj.visible = walking;
    it.obj.quaternion.copy(camera.quaternion).multiply(q1.setFromEuler(e1.set(it.def.id === 'plate' || it.def.id === 'kueh-mold' || it.def.id === 'floral-cloth' ? 0.7 : 0.25, it.def.id === 'calendar' ? 0 : 0.4, 0)));
    it.obj.scale.copy(it.home.s).multiplyScalar(scale);
    it.obj.position.copy(a).sub(b.copy(it.center).multiply(it.obj.scale).applyQuaternion(it.obj.quaternion));
  } else if (found) {
    found.quaternion.copy(camera.quaternion).multiply(q1.setFromEuler(e1.set(shape.tilt, 0, 0)));
    found.scale.setScalar(scale);
    found.position.copy(a).sub(b.set(0, shape.up * scale, 0).applyQuaternion(found.quaternion));
  }
  carry.position.copy(a); carry.quaternion.copy(camera.quaternion);
  updateCarryHands(camera, walking, half + 0.036 * k, -halfH * 0.56 - r * 0.35 - 0.01 * k, HELD_AT);
}

/** 阿嬤頭的位置；找東西的中心點。 */
function headAt(out: Vector3): Vector3 {
  const head = headBone();
  return head ? head.localToWorld(out.set(0, 0.08, 0.02)) : out.set(STOOL.x, 1.3, STOOL.z);
}
function questCenter(out: Vector3): Vector3 {
  const o = objects[quest.item];
  return quest.item === 'glasses' ? out.copy(o.position) : out.copy(o.position).setY(o.position.y + SHAPE[quest.item].up);
}

export interface XY { x: number; y: number }
function toScreen(p: Vector3): XY {
  const v = p.clone().project(camera);
  return { x: (v.x + 1) / 2 * el.clientWidth, y: (1 - v.y) / 2 * el.clientHeight };
}
/** 只給端到端驗證用（網址帶 ?test）：唯讀的位置與進度。 */
function testState() {
  const s = useGame.getState(), tall = el.clientWidth / el.clientHeight < 0.9;
  const xy = (p: Vector3) => [p.x, p.y, p.z];
  const x0 = TABLE.x - TABLE.w / 2, x1 = TABLE.x + TABLE.w / 2, z0 = TABLE.z - TABLE.d / 2, z1 = TABLE.z + TABLE.d / 2;
  // 畫面上的左上、右上、右下、左下
  const corners = tall ? [[x0, z1], [x0, z0], [x1, z0], [x1, z1]] : [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  return {
    ready: s.phase !== 'loading', phase: s.phase, mode: s.mode, moving: s.moving, held: s.held, target: s.target, prompt: s.prompt, placed: s.placed, wiped: s.wiped, cleanRatio: cleanRatio(), rounds: s.rounds, massaged: s.massaged, compare: s.phase === 'compare',
    player: { x: player.x, z: player.z, yaw: player.yaw, pitch: player.pitch }, eye: EYE,
    items: items.map((it) => ({ id: it.def.id, placed: it.placed, at: xy(centerOf(it, new Vector3())), home: xy(centerOf(it, new Vector3(), it.home)) })),
    table: [TABLE.x, TABLE.top, TABLE.z], back: xy(BACK), obstacles: obstacles(), bounds: [...BOUNDS], tv: s.tv, tvReady: s.tvReady, tvSpot: xy(tvSpot), tvClear: tvView(camera, el).clear, tvBottom: tvView(camera, el).bottom,
    trike: { x: trike.x, z: trike.z, yaw: trike.yaw, ready: s.trikeReady, fork: trike.fork, wheel: trike.wheel / FRONT_R }, trikeSpot: [trike.x, 0.45, trike.z], bells: trike.bells, camY: camera.position.y,
    rideBlocks: s.mode === 'ride' ? rideBlocks() : [], bodyVisible: body.visible, porch: PORCH_Z,
    rooms: { kitchen: { shown: models.kitchen.group.visible }, bedroom: { shown: models.bedroom.group.visible }, on: { ...on }, spots: Object.fromEntries(Object.entries(THINGS).map(([k, t]) => [k, t.at])) },
    calls: renderer.info.render.calls,
    quest: { stage: quest.stage, item: quest.item, spot: quest.spot, hint: quest.hint, glow: quest.glow, reach: quest.reach, at: xy(questCenter(new Vector3())), stool: [STOOL.x, STOOL.seat, STOOL.z], hud: s.quest },
    tableCorners: corners.map(([x, z]) => toScreen(new Vector3(x, TABLE.top, z))),
    massage: s.mode === 'massage' ? screenPoints(toScreen) : null,
    // 灰塵要讀畫布，只在擦桌子或剛擦完時算
    ...(s.mode === 'table' || s.wiped ? tableState() : {}),
  };
}
/** 桌面世界座標換成畫面座標（驗證腳本拖抹布用）。 */
const tableScreen = (x: number, z: number): XY => toScreen(new Vector3(x, TABLE.top, z));
declare global { interface Window { __game?: { state: typeof testState; tableScreen: typeof tableScreen } } }

export function Interact() {
  const gl = useThree((s) => s.gl), cam = useThree((s) => s.camera) as PerspectiveCamera;
  useEffect(() => {
    camera = cam; el = gl.domElement; renderer = gl;
    const off = new AbortController(), o = { signal: off.signal };
    el.addEventListener('pointerdown', down, o);
    el.addEventListener('pointermove', move, o);
    el.addEventListener('pointerup', endPointer, o);
    el.addEventListener('pointercancel', endPointer, o);
    el.addEventListener('lostpointercapture', endPointer, o);
    const offDesktop = attachDesktop(el, {
      walking: () => { const s = useGame.getState(); return s.phase === 'play' && (s.mode === 'walk' || s.mode === 'ride'); },
      act, putBack, bell: ringBell, lock: (locked) => useGame.setState({ locked }),
    });
    if (new URLSearchParams(location.search).has('test')) window.__game = { state: testState, tableScreen };
    return () => { off.abort(); offDesktop(); };
  }, [gl, cam]);
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05), s = useGame.getState();
    updateCarry();
    updateGreet(dt, camera);
    updateMassage(dt, clock.elapsedTime, camera);
    updateRing(toScreen);
    const h = held();
    if (h) h.ghost.visible = s.mode === 'walk' && Math.hypot(player.x - h.home.p.x, player.z - h.home.p.z) < 1.8;
    if (s.phase !== 'play') return;
    const found = s.mode === 'walk' && !s.moving ? aim()
      : { target: null, prompt: s.mode === 'ride' && performance.now() < wrongUntil ? PROMPTS.noDismount : null, guide: false };
    // 看電視時提示放到螢幕下面
    const tip = document.querySelector<HTMLElement>('.prompt');
    if (tip) tip.style.top = found.target === 'tv' ? `${tvView(camera, el).bottom + 16}px` : '';
    if (found.target !== s.target || found.prompt !== s.prompt || found.guide !== s.guide) useGame.setState({ target: found.target, prompt: found.prompt, guide: found.guide });
  });
  return <><primitive object={carry} /><primitive object={greetArms} /></>;
}

