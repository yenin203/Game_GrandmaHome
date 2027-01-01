// 用 OfflineAudioContext 把各種聲音各算一段，輸出成 wav 給人試聽，也拿來比音量。只有 ?test 時會呼叫。
import { brake, cabinet, carDoor, creak, engine, roll, step, type Kit } from './motion';

const RATE = 44100;
/** 主音量，和 synth.ts 一樣。 */
const MASTER = 0.9;
const DEMOS: Record<string, [number, (k: Kit) => void]> = {
  engine: [8, (k) => { const e = engine(k, 0); e.set(0, 0); e.set(1, 2); e.set(0.5, 4.5); e.set(0, 5.5); e.stop(7); }],
  brake: [2.4, (k) => { brake(k, 0.5, 0.1); brake(k, 1, 1.2); }],
  'car-door': [2, (k) => { carDoor(k, true, 0.1); carDoor(k, false, 1.1); }],
  footsteps: [5.4, (k) => { for (let i = 0; i < 6; i++) step(k, 'brick', i % 2 === 0, 0.1 + i * 0.4); for (let i = 0; i < 6; i++) step(k, 'terrazzo', i % 2 === 0, 2.9 + i * 0.4); }],
  tricycle: [5, (k) => { const r = roll(k, 0); r.set(0.4, 0.1); r.set(1, 1.5); r.set(0.3, 3.5); r.stop(4.5); for (let i = 0; i < 8; i++) creak(k, i % 2 === 0, 0.4 + i * 0.5); }],
  cabinet: [2.4, (k) => { cabinet(k, true, 0.1); cabinet(k, false, 1.3); }],
  // 比較用：擦桌子（synth.ts 的抹布聲，最快）與按摩（sfx.knead，中等力道）
  'ref-wipe': [1.5, (k) => { const s = k.ctx.createBufferSource(), f = k.ctx.createBiquadFilter(), g = k.ctx.createGain(); s.buffer = k.noise; s.loop = true; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.7; g.gain.value = 0.22; s.connect(f).connect(g).connect(k.out); s.start(0); }],
  'ref-knead': [1, (k) => { const o = k.ctx.createOscillator(), g = k.ctx.createGain(); o.frequency.setValueAtTime(140, 0.1); o.frequency.exponentialRampToValueAtTime(70, 0.32); g.gain.setValueAtTime(0.0001, 0.1); g.gain.linearRampToValueAtTime(0.28, 0.15); g.gain.exponentialRampToValueAtTime(0.0001, 0.32); o.connect(g).connect(k.out); o.start(0.1); o.stop(0.34); }],
};

/** 16 位元單聲道 wav 的 base64。 */
function wav(data: Float32Array): string {
  const view = new DataView(new ArrayBuffer(44 + data.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + data.length * 2, true); text(8, 'WAVEfmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true); view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, data.length * 2, true);
  data.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 32767, true));
  let s = '';
  const bytes = new Uint8Array(view.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export async function render(name: string): Promise<{ wav: string; loud: number; peak: number }> {
  const [seconds, play] = DEMOS[name]!, ctx = new OfflineAudioContext(1, RATE * seconds, RATE);
  const master = ctx.createGain(); master.gain.value = MASTER; master.connect(ctx.destination);
  const noise = ctx.createBuffer(1, RATE * 2, RATE), d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  play({ ctx, out: master, noise });
  const data = (await ctx.startRendering()).getChannelData(0);
  // 音量＝最大聲那 0.2 秒的均方根
  const win = RATE / 5;
  let loud = 0, peak = 0;
  for (let i = 0; i + win <= data.length; i += win / 4) { let s = 0; for (let j = i; j < i + win; j++) s += data[j]! * data[j]!; loud = Math.max(loud, Math.sqrt(s / win)); }
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  return { wav: wav(data), loud, peak };
}
