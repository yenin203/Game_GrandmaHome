// 後照鏡下的「平安」吊飾：阻尼擺。由車子的實際加速度驅動，固定時間步長計算。
// pitch 正＝下端往前（擋風玻璃），roll 正＝下端往駕駛的右手邊；單位弧度。

const STEP = 1 / 120, G = 9.8, LENGTH = 0.15, DAMP = 2.2, GAIN = 0.45;
const LIMIT = (30 * Math.PI) / 180;

export function createCharm() {
  const s = { pitch: 0, roll: 0, twist: 0, tail: 0, vp: 0, vr: 0, vt: 0, tp: 0, vtp: 0, af: 0, ar: 0, lastV: 0, left: 0, time: 0 };
  return {
    /** v：車速（前進為正）；yawRate：左轉為正；running：引擎有沒有在轉。 */
    step(dt: number, v: number, yawRate: number, running: boolean, reduced: boolean) {
      // 掉幀或切回分頁：最多補 0.1 秒，多的不算
      s.left += Math.min(dt, 0.1);
      const accel = Math.max(-9, Math.min(9, (v - s.lastV) / Math.max(dt, STEP)));
      s.lastV = v;
      while (s.left >= STEP) {
        s.left -= STEP; s.time += STEP;
        const k = 1 - Math.exp(-STEP / 0.08);
        s.af += (accel - s.af) * k; s.ar += (-v * yawRate - s.ar) * k;      // 向右的加速度為正
        const rough = running ? Math.min(1, Math.abs(v) / 5) : 0, t = s.time;
        const bumpF = rough * (Math.sin(t * 13.7) + Math.sin(t * 7.3)) * 0.11, bumpR = rough * (Math.sin(t * 11.1) + Math.sin(t * 5.9)) * 0.09;
        // 擺的方向和加速度相反
        s.vp += (-G * Math.sin(s.pitch) - (s.af * GAIN + bumpF) * Math.cos(s.pitch)) / LENGTH * STEP - DAMP * s.vp * STEP;
        s.vr += (-G * Math.sin(s.roll) - (s.ar * GAIN + bumpR) * Math.cos(s.roll)) / LENGTH * STEP - DAMP * s.vr * STEP;
        s.pitch += s.vp * STEP; s.roll += s.vr * STEP;
        const size = Math.hypot(s.pitch, s.roll);
        if (size > LIMIT) { s.pitch *= LIMIT / size; s.roll *= LIMIT / size; s.vp *= 0.4; s.vr *= 0.4; }
        s.vt += (-24 * s.twist + s.ar * 0.5 + bumpR * 2 - 1.4 * s.vt) * STEP; s.twist += s.vt * STEP;
        // 流蘇：跟著牌子，慢半拍
        s.vtp += (90 * (s.pitch - s.tp) - 7 * s.vtp) * STEP; s.tp += s.vtp * STEP;
        s.tail = Math.max(-0.25, Math.min(0.25, s.tp - s.pitch));
      }
      const scale = reduced ? 1 / 3 : 1;
      return { pitch: s.pitch * scale, roll: s.roll * scale, twist: s.twist * scale, tail: s.tail * scale };
    },
  };
}
