// 移動相關的六種聲音：引擎、煞車、車門、腳步、三輪車、櫃門。只負責合成，任何 AudioContext（含離線）都能用。
export interface Kit { ctx: BaseAudioContext; out: AudioNode; noise: AudioBuffer }
export interface Loop { set(speed: number, t?: number): void; stop(t?: number): void; readonly hz: number }
export type Surface = 'brick' | 'terrazzo';

function tone(k: Kit, t: number, from: number, to: number, dur: number, gain: number, type: OscillatorType = 'sine', atk = 0.008): void {
  const o = k.ctx.createOscillator(), g = k.ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(k.out); o.start(t); o.stop(t + dur + 0.02);
}
function burst(k: Kit, t: number, type: BiquadFilterType, freq: number, dur: number, gain: number, q = 1, atk = 0.004): void {
  const s = k.ctx.createBufferSource(), f = k.ctx.createBiquadFilter(), g = k.ctx.createGain();
  s.buffer = k.noise; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(k.out); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}
function hiss(k: Kit, type: BiquadFilterType, freq: number): { src: AudioBufferSourceNode; filter: BiquadFilterNode } {
  const src = k.ctx.createBufferSource(), filter = k.ctx.createBiquadFilter();
  src.buffer = k.noise; src.loop = true; filter.type = type; filter.frequency.value = freq;
  src.connect(filter);
  return { src, filter };
}

/** 小貨車引擎：兩個低頻振盪器過低通。speed 0 是怠速、1 是最高速。 */
export function engine(k: Kit, t0 = k.ctx.currentTime): Loop {
  const low = k.ctx.createOscillator(), high = k.ctx.createOscillator(), filter = k.ctx.createBiquadFilter(), out = k.ctx.createGain();
  low.type = 'sawtooth'; high.type = 'triangle'; low.frequency.value = 38; high.frequency.value = 76;
  filter.type = 'lowpass'; filter.frequency.value = 190; out.gain.value = 0;
  low.connect(filter); high.connect(filter); filter.connect(out).connect(k.out);
  low.start(t0); high.start(t0);
  let hz = 38;
  out.gain.setTargetAtTime(0.017, t0, 0.3);
  return {
    get hz() { return hz; },
    set(speed, t = k.ctx.currentTime) {
      const s = Math.min(1, Math.max(0, speed));
      hz = 38 + s * 46;
      low.frequency.setTargetAtTime(hz, t, 0.15); high.frequency.setTargetAtTime(hz * 2.01, t, 0.15);
      filter.frequency.setTargetAtTime(190 + s * 230, t, 0.15); out.gain.setTargetAtTime(0.017 + s * 0.018, t, 0.2);
    },
    stop(t = k.ctx.currentTime) {
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.18);
      low.stop(t + 1.1); high.stop(t + 1.1);
      low.onended = () => out.disconnect();
    },
  };
}
/** 煞車的輕微摩擦聲。 */
export function brake(k: Kit, strength: number, t = k.ctx.currentTime): void {
  burst(k, t, 'bandpass', 900, 0.7, 0.05 + 0.04 * strength, 0.9, 0.12);
  burst(k, t + 0.04, 'lowpass', 320, 0.55, 0.06 * strength, 0.7, 0.1);
}
export function carDoor(k: Kit, open: boolean, t = k.ctx.currentTime): void {
  if (open) { burst(k, t, 'bandpass', 2100, 0.05, 0.16, 3); tone(k, t + 0.05, 170, 110, 0.14, 0.07, 'triangle'); burst(k, t + 0.1, 'bandpass', 600, 0.3, 0.035, 2, 0.08); }
  else { tone(k, t, 130, 62, 0.22, 0.17); burst(k, t, 'lowpass', 700, 0.12, 0.2); burst(k, t + 0.04, 'bandpass', 2600, 0.04, 0.07, 3); }
}
/** 一步：紅磚偏脆、磨石子偏悶而短。 */
export function step(k: Kit, surface: Surface, left: boolean, t = k.ctx.currentTime): void {
  const side = (left ? 0.92 : 1.08) * (0.95 + Math.random() * 0.1);
  if (surface === 'brick') { burst(k, t, 'bandpass', 1350 * side, 0.09, 0.14, 1.1); tone(k, t, 120 * side, 70, 0.08, 0.06); }
  else { burst(k, t, 'lowpass', 850 * side, 0.07, 0.15, 0.8); burst(k, t, 'bandpass', 3200 * side, 0.025, 0.05, 2); }
}
/** 踏板嘎吱。 */
export function creak(k: Kit, left: boolean, t = k.ctx.currentTime): void {
  const f = left ? 640 : 560;
  tone(k, t, f, f * 1.18, 0.16, 0.022, 'triangle', 0.05);
  burst(k, t + 0.02, 'bandpass', f * 3, 0.1, 0.035, 6, 0.04);
}
/** 三輪車輪子滾過磚地。 */
export function roll(k: Kit, t0 = k.ctx.currentTime): Loop {
  const { src, filter } = hiss(k, 'bandpass', 420), out = k.ctx.createGain(), wobble = k.ctx.createOscillator(), depth = k.ctx.createGain(), trem = k.ctx.createGain();
  filter.Q.value = 0.8; out.gain.value = 0; trem.gain.value = 0.75; depth.gain.value = 0.25; wobble.frequency.value = 9;
  wobble.connect(depth).connect(trem.gain);
  filter.connect(trem).connect(out).connect(k.out);
  src.start(t0); wobble.start(t0);
  return {
    hz: 0,
    set(speed, t = k.ctx.currentTime) {
      const s = Math.min(1, Math.max(0, speed));
      out.gain.setTargetAtTime(s * 0.11, t, 0.08); wobble.frequency.setTargetAtTime(5 + s * 9, t, 0.1);
    },
    stop(t = k.ctx.currentTime) {
      out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.06);
      src.stop(t + 0.4); wobble.stop(t + 0.4);
      src.onended = () => out.disconnect();
    },
  };
}
/** 菜櫥、衣櫃的木門。 */
export function cabinet(k: Kit, open: boolean, t = k.ctx.currentTime): void {
  if (open) { burst(k, t, 'bandpass', 1500, 0.04, 0.16, 3); tone(k, t + 0.04, 260, 340, 0.3, 0.035, 'triangle', 0.1); burst(k, t + 0.05, 'bandpass', 950, 0.28, 0.05, 5, 0.1); }
  else { tone(k, t, 330, 250, 0.2, 0.03, 'triangle', 0.06); tone(k, t + 0.2, 190, 120, 0.1, 0.11); burst(k, t + 0.2, 'bandpass', 1100, 0.06, 0.18, 1.5); }
}
