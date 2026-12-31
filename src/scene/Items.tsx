// 10 件物品：載入模型（缺檔用方塊）、起點與歸位點的姿勢、歸位提示的光。
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import gsap from 'gsap';
import { AdditiveBlending, Box3, BoxGeometry, Color, Euler, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, Quaternion, Vector3 } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { parked } from '../courtyard-layout';
import { openDoorRects } from '../rooms/rooms-data';
import { trike } from './trike';
import { BODY } from './truck';
import { useGame } from '../store';
import { FURNITURE, ITEMS, type ItemDef, type Rect, type Spot } from './items-data';

export interface Pose { p: Vector3; q: Quaternion; s: Vector3 }
export interface Item { def: ItemDef; obj: Group; inner: Group; ghost: Group; center: Vector3; radius: number; placed: boolean; held: boolean; home: Pose; start: Pose }
export const items: Item[] = [];
export const root = new Group();
/** 有東西在動的時候要重算陰影。 */
export const shadows = { dirty: 3 };
let set = 0;

const ghostMat = new MeshBasicMaterial({ color: '#ffd9a0', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });

function fallback(def: ItemDef): Group {
  const [w, h, d] = def.size, g = new Group();
  const m = new Mesh(new BoxGeometry(w, h, d), new MeshStandardMaterial({ color: def.color, roughness: 0.6 }));
  m.position.set(0, def.id === 'calendar' ? 0 : h / 2, def.id === 'calendar' ? d / 2 : 0);
  g.add(m); return g;
}
const poseOf = (s: Spot): Pose => ({ p: new Vector3(...s.p), q: new Quaternion().setFromEuler(new Euler(s.rx ?? 0, s.ry ?? 0, 0, 'YXZ')), s: new Vector3(...(s.s ?? [1, 1, 1])) });
export function apply(it: Item, pose: Pose): void { it.obj.position.copy(pose.p); it.obj.quaternion.copy(pose.q); it.obj.scale.copy(pose.s); }

export async function loadItems(): Promise<void> {
  if (items.length) return;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const made = await Promise.all(ITEMS.map(async (def) => {
    let model: Group | null = null;
    if (__MODELS__.includes(def.id)) model = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${def.id}.glb`).then((g) => g.scene).catch((e: unknown) => { console.error(`模型載入失敗 ${def.id}`, e); return null; });
    return { def, model: model ?? fallback(def) };
  }));
  for (const { def, model } of made) {
    if (def.scale) model.scale.multiplyScalar(def.scale);
    model.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model), center = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
    model.traverse((o) => { if ((o as Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const ghost = model.clone(true);
    ghost.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.material = ghostMat; m.castShadow = m.receiveShadow = false; } });
    const obj = new Group(), inner = new Group(), shell = new Group();
    inner.add(model); obj.add(inner); shell.add(ghost);
    const home = poseOf(def.home);
    shell.position.copy(home.p); shell.quaternion.copy(home.q); shell.scale.copy(home.s); shell.visible = false;
    root.add(obj, shell);
    items.push({ def, obj, inner, ghost: shell, center, radius: size.length() / 2, placed: false, held: false, home, start: poseOf(def.starts[0]) });
  }
  scatter(0);
}

/** 兩組預先擺好的起點輪流用，避免隨機擺放造成浮空。 */
export function scatter(next: number): void {
  set = next % 2;
  for (const it of items) {
    it.start = poseOf(it.def.starts[set]!);
    gsap.killTweensOf(it.inner.scale);
    apply(it, it.start); it.inner.scale.setScalar(1);
    it.placed = it.held = false; it.ghost.visible = false;
  }
  shadows.dirty = 3;
}
export const currentSet = (): number => set;

/** 物品中心的世界座標。 */
export function centerOf(it: Item, out: Vector3, pose: Pose = { p: it.obj.position, q: it.obj.quaternion, s: it.obj.scale }): Vector3 {
  return out.copy(it.center).multiply(pose.s).applyQuaternion(pose.q).add(pose.p);
}

/** 家具加上還放在地上的大東西。 */
export function obstacles(): Rect[] {
  const out = [...FURNITURE, ...openDoorRects()];
  if (useGame.getState().mode !== 'ride') out.push([trike.x - 0.3, trike.x + 0.3, trike.z - 0.3, trike.z + 0.3]);
  if (useGame.getState().drove) {      // 停在稻埕的車
    const c = Math.cos(parked.yaw), s = Math.sin(parked.yaw), corners = [BODY.x0, BODY.x1].flatMap((x) => [BODY.z0, BODY.z1].map((z) => [parked.x + x * c + z * s, parked.z - x * s + z * c] as const));
    const xs = corners.map((p) => p[0]), zs = corners.map((p) => p[1]);
    out.push([Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]);
  }
  for (const it of items) {
    const r = it.def.block, p = it.obj.position;
    if (r && !it.held) out.push([p.x - r, p.x + r, p.z - r, p.z + r]);
  }
  return out;
}

export function settle(it: Item, bounce: boolean): void {
  it.placed = true; it.held = false; it.ghost.visible = false;
  apply(it, it.home); it.obj.traverse((o) => { if ((o as Mesh).isMesh) o.castShadow = true; });
  shadows.dirty = 3;
  if (bounce) gsap.fromTo(it.inner.scale, { x: 1.14, y: 0.82, z: 1.14 }, { x: 1, y: 1, z: 1, duration: 0.5, ease: 'elastic.out(1.1, 0.45)', onUpdate: () => { shadows.dirty = 2; } });
  else it.inner.scale.setScalar(1);
}

/** 對比圖用：暫時擺回起點，回傳還原函式。 */
export function showStarts(): () => void {
  const keep = items.map((it) => ({ p: it.obj.position.clone(), q: it.obj.quaternion.clone(), s: it.obj.scale.clone() }));
  const ghosts = items.map((it) => it.ghost.visible);
  for (const it of items) { apply(it, it.start); it.ghost.visible = false; }
  return () => items.forEach((it, i) => { apply(it, keep[i]!); it.ghost.visible = ghosts[i]!; });
}

/** 金屬、瓷器、布料需要環境反射才有顏色。環境圖由程式產生。 */
const ENV = 0.55;
/** 場景燈光偏亮，物品底色壓一點才不會泛白。 */
const TONE = 0.76;

export function Items() {
  const gl = useThree((s) => s.gl), loaded = useGame((s) => s.phase !== 'loading');
  useEffect(() => {
    if (!loaded) return;
    const pmrem = new PMREMGenerator(gl), env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    root.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial) { m.envMap = env.texture; m.envMapIntensity = ENV; m.color.copy((m.userData.base ??= m.color.clone()) as Color).multiplyScalar(TONE); m.needsUpdate = true; }
    });
    shadows.dirty = 3;
    return () => { env.dispose(); pmrem.dispose(); };
  }, [gl, loaded]);
  useFrame(({ clock }) => { ghostMat.opacity = 0.2 + Math.sin(clock.elapsedTime * 2.4) * 0.07; });
  return <primitive object={root} />;
}
