// 騎三輪車時握把手的兩隻手。把手位置從車子模型本身量出來，前臂從畫面下緣進來。
import { Mesh, Object3D, Quaternion, Vector3, type Camera } from 'three';
import { createArms, type Side } from './arms';

const arms = createArms({ stretch: 2 });
export const trikeArms = arms.group;
const GRIP = [4, 20, 20, 30, 52, 36, 34, 56, 38, 36, 56, 38, 36, 52, 36];
let fork: Object3D | null = null;
const grips = {} as Record<Side, Vector3>;
const palm = new Vector3(), along = new Vector3(), back = new Vector3(), armDir = new Vector3(), q = new Quaternion(), seen = new Vector3();

/** 前叉上左右最外側那一段（把手套）的中心，前叉本地座標。 */
export function measureGrips(model: Object3D): void {
  fork = model.getObjectByName('fork')!;
  model.updateMatrixWorld(true);
  const points: Vector3[] = [];
  fork.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position!;
    for (let i = 0; i < p.count; i++) {
      const v = fork!.worldToLocal(new Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
      if (v.y > 0.2) points.push(v);
    }
  });
  // 車子模型轉了半圈：本地 -x 是騎士的右手邊
  for (const [side, sign] of [['r', -1], ['l', 1]] as const) {
    const end = Math.max(...points.map((v) => v.x * sign));
    const grip = points.filter((v) => v.x * sign > end - 0.05);
    grips[side] = grip.reduce((a, v) => a.add(v), new Vector3()).divideScalar(grip.length);
  }
}
export const gripPoints = (): Record<Side, number[]> => ({ l: grips.l?.toArray() ?? [], r: grips.r?.toArray() ?? [] });

export function updateTrikeHands(camera: Camera, riding: boolean): void {
  trikeArms.visible = riding && !!fork;
  if (!riding || !fork) return;
  fork.updateWorldMatrix(true, false);
  fork.getWorldQuaternion(q);
  along.set(0, -0.5, 0.866).applyQuaternion(q); back.set(0, 0.866, 0.5).applyQuaternion(q);
  for (const [side, sign] of [['l', -1], ['r', 1]] as const) {
    // 掌心疊在把手套上方
    palm.copy(grips[side]).applyMatrix4(fork.matrixWorld).addScaledVector(back, 0.022);
    // 手臂往眼睛下方走，末端一定在畫面外
    armDir.set(sign * 0.3, -0.75, -0.05).applyMatrix4(camera.matrixWorld).sub(palm).normalize();
    // 握把轉出畫面時整隻手收起來：只剩半隻手從畫面邊緣冒出來，看起來像懸空的
    seen.copy(grips[side]).applyMatrix4(fork.matrixWorld).project(camera);
    arms.show(side, seen.z < 1 && Math.abs(seen.x) < 1 && seen.y > -1);
    arms.pose(side, { palm, along, back, armDir, curls: GRIP, thumbSpread: -14 });
  }
}
/** 給檢查用：掌心與把手中心的距離（公尺）、手臂末端用的群組。 */
export function gripGap(): number[] {
  if (!fork) return [];
  return (['l', 'r'] as const).map((s) => arms.palmWorld(s, new Vector3()).distanceTo(grips[s].clone().applyMatrix4(fork!.matrixWorld)));
}
