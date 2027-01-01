// 背部按摩（近看版）：低頭看阿嬤的背，只有兩隻手。按對位置並按住，手才揉、圈圈才填滿。
import gsap from 'gsap';
import { Raycaster, Vector2, Vector3, type Camera, type PerspectiveCamera } from 'three';
import { sfx } from '../audio/synth';
import { HINTS, LINES } from '../lines';
import { say, useGame } from '../store';
import { createArms, PAD_COUNT, SIDES, type Pose, type Side } from './arms';
import { measureBack, surface } from './back-surface';
import { reducedMotion } from './CameraRig';
import { mood, press } from './grandma-model';
import { contact, dressGrandma, HAND_POINTS, kneadAt } from './grandma-close';
import { STOOL } from './items-data';
import { below, reveal } from './reveal';

const arms = createArms({ mirror: STOOL.x, clamp: true });
export const hands = arms.group;
const { pose: poseArm, tipWorld, palmWorld, padWorld, fingerAngles } = arms;
const SX = STOOL.x, HOLD = 1.5, REACH = 0.042, DIST = 0.55, PITCH = (28 * Math.PI) / 180, CIRCLE = 0.012;
/** 五處要揉的位置（x 相對阿嬤中線、y 離地），順序對應 HINTS。 */
const SPOTS: [number, number][] = [[0.045, 0.875], [-0.045, 0.875], [0, 0.865], [0, 0.81], [-0.045, 0.765]];
const OVERVIEW = 0.85;
/** 拇指到小指各三節（度）。MPFB 原始手指本來就彎，負值是打開。 */
const RELAX = [-18, 2, 6, -18, 16, 8, -17, 18, 8, -17, 18, 8, -16, 16, 8];
const PRESS = [-14, 4, -4, -8, 34, 16, -6, 40, 18, -4, 42, 20, -2, 40, 20];
/** 揉的時候每節多彎的幅度（度）。 */
const WORK = [4, 14, 7, 3, 6, 4, 3, 6, 4, 3, 5, 3, 3, 5, 3];

interface Hand { x: number; y: number; on: number }
const hand: Record<Side, Hand> = { l: { x: SX - 0.105, y: 0.86, on: 0 }, r: { x: SX + 0.105, y: 0.86, on: 0 } };
const pointer = { x: SX, y: 0.85, down: false, seen: false };
const cam = { y: OVERVIEW, x: 0, z: 0 };
let active: Side = 'r', hold = 0, cool = 0, wrong = 0, freeTalk = 2.5, popAt = 0, phase = 0, filled = 0, knead = 0, rest = 0, cpu = 0;
const ray = new Raycaster(), ndc = new Vector2(), v = new Vector3(), pad = new Vector3();
const tall = (): boolean => window.innerWidth < window.innerHeight;
const ease = (dt: number, rate: number) => 1 - Math.exp(-dt * rate);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const zAt = (x: number, y: number): number => { const z = surface(x, y); return Number.isFinite(z) ? z : cam.z - 0.04; };
function normalAt(x: number, y: number, out: Vector3): Vector3 {
  const e = 0.045;
  return out.set((zAt(x - e, y) - zAt(x + e, y)) / (2 * e) * 0.8, (zAt(x, y - e) - zAt(x, y + e)) / (2 * e) * 0.8, 1).normalize();
}
export function spotOf(index: number): Vector3 {
  const [x, y] = SPOTS[index % SPOTS.length]!;
  return new Vector3(SX + x, y, surface(SX + x, y));
}
const done = (): boolean => { const s = useGame.getState(); return s.massaged || s.rounds >= HINTS.length; };
function goal(): { y: number; x: number } {
  if (done()) return { y: OVERVIEW, x: 0 };
  const [x, y] = SPOTS[useGame.getState().rounds]!;
  return { y: Math.max(0.828, Math.min(0.93, y + 0.012)), x: tall() ? x * 0.45 : 0 };
}
/** 給 CameraRig：眼睛位置、看向與垂直視野。 */
export function massageShot(aspect: number): { pos: Vector3; look: Vector3; fov: number } {
  const portrait = aspect < 1, frame = portrait ? 0.7 : aspect > 2 ? 0.305 : 0.345;
  const look = new Vector3(SX + cam.x, cam.y - (portrait ? 0.02 : 0), cam.z);
  return { pos: look.clone().add(new Vector3(0, Math.sin(PITCH) * DIST, Math.cos(PITCH) * DIST)), look, fov: (2 * Math.atan(frame / 2 / DIST) * 180) / Math.PI };
}

const idleSpot = (side: Side): [number, number] => [SX + cam.x + (side === 'l' ? -1 : 1) * (tall() ? 0.092 : 0.108), cam.y - 0.038];

export function enterMassage(): void {
  dressGrandma(); measureBack();
  hold = cool = wrong = popAt = filled = knead = rest = 0; freeTalk = 2.5;
  const g = goal();
  cam.x = g.x; cam.y = g.y; cam.z = surface(SX, 0.9);
  pointer.seen = pointer.down = false; active = 'r';
  for (const s of SIDES) { const [x, y] = idleSpot(s); hand[s].x = x; hand[s].y = y; hand[s].on = 0; }
  hands.visible = true;
  if (!useGame.getState().massaged) say(HINTS[useGame.getState().rounds % HINTS.length]!.text, 6000);
}
export function leaveMassage(): void {
  if (filled > 0) advance();
  pointer.down = false; hands.visible = false; mood.press = 0; press.ampA = press.ampB = 0; kneadAt.z = 0;
  contact.forEach((c) => { c.w = 0; });
}

/** 畫面座標（CSS px）換成背上的點。 */
export function pointAt(x: number, y: number, el: HTMLElement, camera: Camera, down: boolean): void {
  ndc.set(x / el.clientWidth * 2 - 1, 1 - y / el.clientHeight * 2); ray.setFromCamera(ndc, camera);
  let z = cam.z;
  for (let i = 0; i < 6; i++) {
    ray.ray.at((z - ray.ray.origin.z) / ray.ray.direction.z, v);
    z = lerp(z, zAt(v.x, v.y), 0.7);
  }
  pointer.y = Math.max(0.735, Math.min(0.945, v.y));
  const half = pointer.y > 0.86 ? 0.085 : 0.07;
  pointer.x = Math.max(SX - half, Math.min(SX + half, v.x));
  pointer.down = down; pointer.seen = true;
}
export const releaseMassage = (): void => { pointer.down = false; };

/** 算出這隻手的姿勢：手掌貼背、每根手指彎到指腹剛好碰到。只看目標位置，所以手停住就完全不動。 */
function solve(side: Side, h: Hand, hover: number): { pose: Pose; lift: number; off: Vector3 } {
  const sign = side === 'l' ? -1 : 1, a = h.on, portrait = tall();
  const tilt = (lerp(portrait ? 8 : 14, 36, a) * Math.PI) / 180;
  const curls = RELAX.map((c, i) => lerp(c, PRESS[i]!, a));
  const pose: Pose = { palm: new Vector3(), along: new Vector3(), back: new Vector3(), armDir: new Vector3(sign * (portrait ? 0.24 : 0.52), -0.72, portrait ? 0.56 : 0.46), curls, thumbSpread: lerp(-10, 2, a) };
  const off = new Vector3(sign * 0.036 * a, -0.046 * a, 0);
  let lift = 0.02;
  for (let pass = 0; pass < 44; pass++) {
    const x = h.x + off.x, y = h.y + off.y;
    normalAt(x, y, pose.back);
    pose.along.set(-sign * Math.sin(tilt), Math.cos(tilt), 0);
    pose.along.addScaledVector(pose.back, -pose.along.dot(pose.back)).normalize().addScaledVector(pose.back, lerp(-0.03, -0.2, a)).normalize();
    pose.palm.set(x, y, zAt(x, y)).addScaledVector(pose.back, lift + hover);
    poseArm(side, pose);
    // 手掌
    let near = Infinity;
    for (let i = 0; i < PAD_COUNT; i++) {
      const thick = padWorld(side, i, pad), s = surface(pad.x, pad.y);
      if (Number.isFinite(s)) near = Math.min(near, pad.z - hover - s - thick);
    }
    if (Number.isFinite(near)) lift = Math.max(0.006, Math.min(0.07, lift - near * 0.5));
    // 手指
    let outside = false;
    for (let f = 0; f < 5; f++) {
      tipWorld(side, f, v);
      const s = surface(v.x, v.y);
      // 揉的時候指尖還會畫圈，離輪廓邊要留一圈餘裕
      const room = CIRCLE * a + 0.004;
      if (!Number.isFinite(surface(v.x - room, v.y)) || !Number.isFinite(surface(v.x + room, v.y)) || !Number.isFinite(surface(v.x, v.y + room))) outside = true;
      if (!Number.isFinite(s)) continue;
      const gap = v.z - hover - s - (f === 0 && a > 0.5 ? 0.0075 : 0.009), i = f * 3;
      const next = Math.max(f === 0 ? -48 : -32, Math.min(32, curls[i]! + Math.max(-5, Math.min(5, gap * 420))));
      if (next !== curls[i]) curls[i] = next;
      else if (gap < -0.003) {
        let eased = false;
        for (const k of [i + 1, i + 2]) if (curls[k]! > -16) { curls[k] = Math.max(-16, curls[k]! - 4); eased = true; }
        if (!eased) lift += 0.003;
      }
    }
    // 指尖伸出背的輪廓（肩膀外）：整隻手往中間、往下收
    if (outside) { off.x -= sign * 0.0045; off.y -= 0.0028; }
    // 揉的手：拇指尖停在按壓點的下外側
    if (a > 0.01) {
      tipWorld(side, 0, v);
      off.x += (h.x + sign * 0.02 - v.x) * 0.5 * a; off.y += (h.y - 0.02 - v.y) * 0.5 * a;
    }
  }
  return { pose, lift, off };
}

const radius = (): number => CIRCLE * (reducedMotion() ? 0.3 : 1);

function animateHands(dt: number, time: number): void {
  const want: Record<Side, [number, number, number]> = { l: [...idleSpot('l'), 0], r: [...idleSpot('r'), 0] };
  if (pointer.seen) {
    if (pointer.x < SX - 0.012) active = 'l'; else if (pointer.x > SX - 0.006) active = 'r';
    const other: Side = active === 'l' ? 'r' : 'l', os = other === 'l' ? -1 : 1;
    want[active] = [pointer.x, pointer.y, 1];
    const gap = tall() ? 0.092 : 0.104;
    // 沒在揉的時候，扶的手跟著指標陪移一點
    let x = SX + cam.x + os * gap + (pointer.x - SX - cam.x) * 0.35 * (1 - knead);
    if (Math.abs(x - pointer.x) < gap) x = pointer.x + os * gap;
    want[other] = [x + os * 0.006 * knead, Math.max(0.76, Math.min(0.875, pointer.y - 0.045)), 0];
  }
  let contacts = 0;
  for (const s of SIDES) {
    const h = hand[s], sign = s === 'l' ? -1 : 1;
    h.x += (want[s][0] - h.x) * ease(dt, 20); h.y += (want[s][1] - h.y) * ease(dt, 20); h.on += (want[s][2] - h.on) * ease(dt, 20);
    for (const k of ['x', 'y'] as const) if (Math.abs(h[k] - want[s][k === 'x' ? 0 : 1]) < 2e-4) h[k] = want[s][k === 'x' ? 0 : 1];
    if (Math.abs(h.on - want[s][2]) < 0.004) h.on = want[s][2];
    // 閒置時輕輕呼吸；按著（不論對錯）就不晃
    const breathe = pointer.down ? 0 : (0.5 + 0.5 * Math.sin(time * 1.7 + (sign > 0 ? 0.5 : 0))) * (reducedMotion() ? 0.0008 : 0.0022) * rest;
    const hover = breathe + (pointer.seen && !pointer.down ? 0.004 * h.on : 0);
    const { pose } = solve(s, h, hover);
    const k = knead * (s === active ? 1 : 0), turnAt = phase * Math.PI * 2;
    if (k > 0.001) {
      // 拇指與掌根畫小圈，往下壓的半圈力道大，手腕跟著轉
      const r = radius() * k, dx = Math.cos(turnAt) * r * -sign, dy = Math.sin(turnAt) * r, soft = reducedMotion() ? 0.35 : 1;
      pose.palm.x += dx; pose.palm.y += dy;
      pose.palm.z += zAt(h.x + dx, h.y + dy) - zAt(h.x, h.y) + 0.004 * k - 0.003 * k * Math.max(0, -Math.sin(turnAt)) * soft;
      pose.curls = pose.curls.map((c, i) => c + WORK[i]! * Math.sin(turnAt + (i < 3 ? 0 : 0.6 * Math.floor(i / 3))) * k * (reducedMotion() ? 0.2 : 1));
      const roll = Math.sin(turnAt + 1.2) * 0.075 * k * soft * sign;
      pose.along.applyAxisAngle(pose.back, roll);
      pose.armDir.x += Math.cos(turnAt) * 0.05 * k * soft;
    }
    poseArm(s, pose);
    for (let f = 0; f < 5 && contacts < HAND_POINTS; f++) { tipWorld(s, f, v); contact[contacts++]!.set(v.x, v.y, v.z, 0.0125); }
    for (let i = 0; i < 10 && contacts < HAND_POINTS; i++) { padWorld(s, i, v); contact[contacts++]!.set(v.x, v.y, v.z, i === 5 ? 0.034 : 0.019); }
  }
  // 拇指下的凹陷與皺摺
  tipWorld(active, 0, v);
  const depth = hand[active].on * (pointer.down ? 0.45 + 0.55 * knead : 0);
  kneadAt.set(v.x, v.y, depth, Math.sin(phase * Math.PI * 2) * 0.35);
  press.a.set(v.x, v.y, zAt(v.x, v.y)); press.ampA = depth * (0.012 + 0.007 * Math.max(0, -Math.sin(phase * Math.PI * 2)));
  palmWorld(active, pad); press.b.copy(pad); press.ampB = depth * 0.005;
}

export function updateMassage(dt: number, time: number, camera: PerspectiveCamera): void {
  if (!hands.visible) return;
  const t0 = performance.now(), s = useGame.getState(), going = !done(), spot = spotOf(s.rounds);
  const g = goal();
  cam.x += (g.x - cam.x) * ease(dt, 4.5); cam.y += (g.y - cam.y) * ease(dt, 4.5);
  const near = Math.hypot(pointer.x - spot.x, pointer.y - spot.y);
  const onSpot = going && cool <= 0 && near < REACH;
  const good = pointer.down && (onSpot || !going);
  knead += ((good ? 1 : 0) - knead) * ease(dt, 9);
  if (!good && knead < 0.004) knead = 0;
  rest += ((pointer.down ? 0 : 1) - rest) * ease(dt, 3);
  const before = phase;
  if (good) phase += dt; else if (knead === 0) phase = 0;
  if (good && Math.floor(before) !== Math.floor(phase)) sfx.knead(0.5);
  // 解手的姿勢要在原位算，算完才整組往畫面下方挪
  hands.position.set(0, 0, 0); hands.updateMatrixWorld(true);
  animateHands(dt, time);
  arms.show('l', reveal.v > 0); arms.show('r', reveal.v > 0);
  if (reveal.v < 1) {
    below(camera, reveal.v, false, hands.position);
    press.ampA = press.ampB = 0; kneadAt.z = 0; contact.forEach((c) => { c.w = 0; });
  }
  mood.press = knead * 0.6; mood.pressU = (pointer.x - SX) / 0.12;
  cpu = lerp(cpu, performance.now() - t0, 0.05);

  if (filled > 0 && (filled -= dt) <= 0) advance();
  if (cool > 0) { cool -= dt; if (cool <= 0 && going) say(HINTS[s.rounds % HINTS.length]!.text, 6000); }
  if (!pointer.down) { wrong = 0; return; }
  if (onSpot) {
    wrong = 0; hold += dt;
    if (hold >= HOLD) succeed();
    return;
  }
  if (!going) {
    freeTalk -= dt;
    if (freeTalk <= 0) { freeTalk = 4; sfx.sigh(); say(LINES.free[Math.floor(time) % LINES.free.length]!, 1600); }
    return;
  }
  // 按錯位置：手輕放、不揉不填，阿嬤只用話指方向
  if (cool <= 0) wrong += dt;
  if (wrong > 2.4) {
    wrong = 0;
    const gd = LINES.guide;
    say(spot.y - pointer.y > 0.045 ? gd.up : pointer.y - spot.y > 0.045 ? gd.down : pointer.x < spot.x ? gd.right : gd.left, 2400);
  }
}

/** 更新畫面上的圈圈（DOM）。 */
export function updateRing(toScreen: (p: Vector3) => { x: number; y: number }): void {
  const ui = document.getElementById('knead');
  if (!ui) return;
  const s = useGame.getState(), popping = performance.now() < popAt;
  ui.classList.toggle('pop', popping);
  if (popping) return;
  const show = hands.visible && s.mode === 'massage' && !s.moving && !done() && cool <= 0;
  ui.classList.toggle('show', show);
  if (!show) return;
  const spot = spotOf(s.rounds), at = toScreen(spot), right = pointer.down && knead > 0.05;
  const pulse = right && !reducedMotion() ? 1 + Math.sin(performance.now() / 100) * 0.05 : 1;
  ui.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) scale(${pulse.toFixed(3)})`;
  ui.style.setProperty('--warm', right ? '42' : '46');
  ui.style.setProperty('--deep', right ? '1' : '0.45');
  ui.style.setProperty('--fill', `${(hold / HOLD).toFixed(3)}turn`);
}

/** 圈圈填滿：先播完成的小動畫，停一下再換下一處。 */
function succeed(): void {
  const ui = document.getElementById('knead');
  ui?.style.setProperty('--fill', '1turn'); ui?.classList.add('pop');
  popAt = performance.now() + 700;
  hold = HOLD; cool = 1.6; filled = 0.35; mood.happy = 1;
  sfx.sigh();
}
function advance(): void {
  const rounds = useGame.getState().rounds + 1;
  filled = 0; hold = 0;
  gsap.to(mood, { relax: rounds / HINTS.length, duration: 1.2 });
  useGame.setState({ rounds });
  if (rounds >= HINTS.length) { useGame.setState({ massaged: true }); say(LINES.massageDone, 3200); }
  else say(LINES.good[(rounds - 1) % LINES.good.length]!, 1200);
}

/** 給驗證讀的螢幕座標與狀態。 */
export function screenPoints(toScreen: (p: Vector3) => { x: number; y: number }) {
  const s = useGame.getState(), spot = spotOf(s.rounds);
  const on = (x: number, y: number) => toScreen(new Vector3(SX + x, y, zAt(SX + x, y)));
  const offX = SPOTS[s.rounds % SPOTS.length]![0] > 0 ? -0.05 : 0.05;
  const offY = Math.max(0.77, Math.min(0.9, goal().y - (s.rounds % SPOTS.length === SPOTS.length - 1 ? -0.07 : 0.06)));
  const l = toScreen(palmWorld('l', new Vector3())), r = toScreen(palmWorld('r', new Vector3()));
  return {
    hint: toScreen(spot), off: on(offX, offY), hand: { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }, hands: [l, r], progress: hold / HOLD, fingers: fingerAngles(),
    points: { upperL: on(-0.055, 0.91), upperR: on(0.055, 0.91), middle: on(0, 0.85), waistL: on(-0.05, 0.77), waistR: on(0.05, 0.77) },
  };
}
