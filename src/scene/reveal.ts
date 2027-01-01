// 擦桌子、按摩的手：鏡頭快到定位才從畫面下緣伸進來；離開時先收出畫面，鏡頭才退。
import gsap from 'gsap';
import { Vector3, type PerspectiveCamera } from 'three';
import { reducedMotion } from './CameraRig';

/** 1 是手在定位，0 是完全收出畫面（這時要藏起來，鏡頭還遠的時候才不會看到懸空的手臂）。 */
export const reveal = { v: 1 };
/** 鏡頭移動 0.8 秒，走到最後一段手才進來。 */
const AFTER = 0.8 * 0.85, IN = 0.4, OUT = 0.3;
const time = (s: number): number => (reducedMotion() ? 0.001 : s);
export function revealIn(done: () => void): void {
  gsap.killTweensOf(reveal); reveal.v = 0;
  gsap.to(reveal, { v: 1, delay: time(AFTER), duration: time(IN), ease: 'power2.out', onComplete: done });
}
export function revealOut(done: () => void): void {
  gsap.killTweensOf(reveal);
  gsap.to(reveal, { v: 0, duration: time(OUT), ease: 'power1.in', onComplete: done });
}
export function revealReset(): void { gsap.killTweensOf(reveal); reveal.v = 1; }

/** 手該往畫面下方挪多少。level 是只在桌面上平移（不可以鑽到桌子底下）。 */
export function below(camera: PerspectiveCamera, v: number, level: boolean, out: Vector3): Vector3 {
  out.set(0, -1, 0).applyQuaternion(camera.quaternion);
  if (level) out.setY(0).normalize();
  return out.multiplyScalar((1 - v) * 1.1 * 0.55 * Math.tan(camera.fov * Math.PI / 360) * 2);
}
