// 拿東西時扶在兩側的手。姿勢在「離眼睛較遠」的座標裡擺，再整組往眼睛縮小，畫面上看起來一樣，
// 但不會插進牆裡。
import { Euler, Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { createArms } from './arms';

const arms = createArms({ stretch: 2 });
export const carryArms = arms.group;
carryArms.matrixAutoUpdate = false;
const HOLD = [-12, 26, 20, -4, 30, 20, -2, 34, 22, 0, 34, 22, 2, 30, 20];
const palm = new Vector3(), along = new Vector3(), back = new Vector3(), armDir = new Vector3(), e = new Euler(), scale = new Matrix4();

/** depth 是手上物品離眼睛的距離；half 是兩手離中線、y 是離視線下方多少（相機本地座標，公尺）。 */
export function updateCarryHands(camera: PerspectiveCamera, visible: boolean, half: number, y: number, depth: number): void {
  carryArms.visible = visible;
  if (!visible) return;
  const s = (depth / 0.6) * 0.8;
  carryArms.matrix.copy(camera.matrixWorld).multiply(scale.makeScale(s, s, s));
  carryArms.matrixWorldNeedsUpdate = true;
  for (const [side, sign] of [['l', -1], ['r', 1]] as const) {
    // 掌心朝內扶住兩側，指尖往前
    e.set(-0.7, sign * 1.1, sign * 0.35);
    along.set(0, 1, 0).applyEuler(e); back.set(0, 0, 1).applyEuler(e);
    arms.pose(side, { palm: palm.set(sign * (half + 0.008), y, -depth).divideScalar(s), along, back, armDir: armDir.set(sign * 0.42, -0.75, 0.5), curls: HOLD, thumbSpread: -12 });
  }
}
