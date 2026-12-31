// 車內視角：貨車外觀加車內，方向盤跟著轉。本地座標車頭朝 -Z，駕駛座在左。
import { useThree } from '@react-three/fiber';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { BufferAttribute, BufferGeometry, Euler, Group, Mesh, Quaternion, Vector3, type Camera, type Object3D } from 'three';
import { reducedMotion } from '../scene/CameraRig';
import { useGame } from '../store';
import { createCharm } from './charm';
import { loadTruck, WHEEL_RADIUS } from '../scene/truck';
import { car } from './car';

let loaded: Group | null = null;
const MIRROR = new Vector3(0.012, 0.062, 0.03);
const SPIN = new Vector3(0, 0, -1), swing = new Euler(0, 0, 0, 'ZXY');
/** 給驗證讀的吊飾角度（度）。 */
export const charmState = { ready: false, pitch: 0, roll: 0, twist: 0, tail: 0 };
const mirrorAt = new Vector3(), wheelAt = new Vector3();
/** 給驗證讀：後照鏡與方向盤中心在鏡頭座標的位置。 */
export function cabinInCamera(camera: Camera): { mirror: number[]; wheel: number[] } | null {
  if (!loaded) return null;
  const charm = loaded.getObjectByName('charm')!, wheel = loaded.getObjectByName('steering-wheel')!;
  camera.updateMatrixWorld();
  charm.parent!.updateWorldMatrix(true, false);
  camera.worldToLocal(charm.parent!.localToWorld(mirrorAt.copy(charm.position).add(MIRROR)));      // 吊飾掛點上方就是後照鏡
  camera.worldToLocal(wheel.getWorldPosition(wheelAt));
  return { mirror: mirrorAt.toArray(), wheel: wheelAt.toArray() };
}
/** 流蘇的上緣（吊飾節點座標）；低於它的部分另外晃。 */
const TASSEL = -0.072;

/** 把吊飾分成牌子與流蘇兩段：流蘇是獨立的幾何塊，依三角形高度分開，不切任何面。 */
function splitCharm(charm: Object3D): Object3D {
  if (charm.userData.tail) return charm.userData.tail as Object3D;
  const tail = new Group(); tail.position.y = TASSEL;
  const meshes: Mesh[] = []; charm.traverse((o) => { if ((o as Mesh).isMesh) meshes.push(o as Mesh); });
  for (const mesh of meshes) {
    const flat = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry, pos = flat.attributes.position as BufferAttribute;
    const low: number[] = [], high: number[] = [];
    for (let i = 0; i < pos.count; i += 3) (Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) <= TASSEL + 0.0005 ? low : high).push(i, i + 1, i + 2);
    if (!low.length) continue;
    const pick = (list: number[]) => {
      const g = new BufferGeometry();
      for (const [name, a] of Object.entries(flat.attributes)) {
        const out = new Float32Array(list.length * a.itemSize);
        list.forEach((v, n) => { for (let k = 0; k < a.itemSize; k++) out[n * a.itemSize + k] = (a as BufferAttribute).getComponent(v, k); });
        g.setAttribute(name, new BufferAttribute(out, a.itemSize));
      }
      return g;
    };
    mesh.geometry = pick(high);
    const lower = new Mesh(pick(low).translate(0, -TASSEL, 0), mesh.material);
    tail.add(lower);
  }
  charm.add(tail); charm.userData.tail = tail;
  return tail;
}

/** update 由 DriveScene 在車子走完、鏡頭擺好之前呼叫，車廂和鏡頭才會是同一幀的位置。 */
export function Cockpit({ update }: { update: MutableRefObject<((dt: number, time: number) => void) | null> }) {
  const gl = useThree((s) => s.gl), body = useRef<Group>(null);
  const [truck, setTruck] = useState<Group | null>(null);
  const parts = useRef<{ wheel: Object3D; rest: Quaternion; tyres: Object3D[]; rolled: number; charm: Object3D; tail: Object3D } | null>(null);
  const hang = useRef({ sim: createCharm(), yaw: car.yaw });
  useEffect(() => {
    let live = true;
    void loadTruck(gl, 'drive').then((t) => {
      if (!live) return;
      const wheel = t.getObjectByName('steering-wheel')!;
      wheel.userData.rest ??= wheel.quaternion.clone();
      const charm = t.getObjectByName('charm')!;
      charm.rotation.order = 'YXZ';
      parts.current = { charm, tail: splitCharm(charm), wheel, rest: wheel.userData.rest as Quaternion, tyres: ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr'].map((n) => t.getObjectByName(n)!), rolled: 0 };
      setTruck(t); loaded = t;
    });
    return () => { live = false; loaded = null; };
  }, [gl]);
  update.current = (raw) => {
    body.current!.position.set(car.x, 0, car.z); body.current!.rotation.y = car.yaw;
    const p = parts.current;
    if (!p) return;
    p.wheel.quaternion.copy(p.rest); p.wheel.rotateX(-car.steer * 2);
    p.rolled += car.v * Math.min(raw, 0.05);
    for (const t of p.tyres) t.quaternion.setFromAxisAngle(SPIN, p.rolled / WHEEL_RADIUS);
    const h = hang.current, turn = Math.atan2(Math.sin(car.yaw - h.yaw), Math.cos(car.yaw - h.yaw));
    h.yaw = car.yaw;
    const yawRate = Math.max(-1.2, Math.min(1.2, turn / Math.max(raw, 1 / 120)));
    const a = h.sim.step(raw, car.v, yawRate, useGame.getState().driveStage !== 'foot', reducedMotion());
    // 吊飾本地座標：+X 是車頭、+Z 是駕駛右手邊。下端往前＝繞 Z 正轉，往右＝繞 X 負轉。
    swing.set(-a.roll, a.twist, a.pitch, 'YXZ'); p.charm.quaternion.setFromEuler(swing);
    p.tail.rotation.set(0, 0, a.tail);
    const deg = 180 / Math.PI;
    Object.assign(charmState, { ready: true, pitch: a.pitch * deg, roll: a.roll * deg, twist: a.twist * deg, tail: a.tail * deg });
  };
  return <group ref={body}>{truck && <primitive object={truck} />}</group>;
}
