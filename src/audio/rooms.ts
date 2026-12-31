// 房間的聲音：收音機（自編的五聲音階小調，不取自任何現有歌曲）、水龍頭、瓦斯爐、櫃門。全部即時合成。
import { audio } from './synth';

// 0 是休止；每個音一拍
const TUNE = [67, 69, 72, 72, 74, 72, 69, 0, 64, 67, 69, 67, 64, 62, 64, 0, 67, 72, 74, 76, 74, 72, 69, 72, 67, 69, 64, 62, 60, 0, 0, 0];
const BEAT = 0.34;
let radio: GainNode | null = null, timer = 0, next = 0, step = 0;
const loops: Partial<Record<'water' | 'gas', GainNode>> = {};

function note(midi: number, t: number, out: AudioNode, gain: number, type: OscillatorType): void {
  const a = audio()!, o = a.ctx.createOscillator(), g = a.ctx.createGain();
  o.type = type; o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + BEAT * 1.3);
  o.connect(g).connect(out); o.start(t); o.stop(t + BEAT * 1.4);
}
function schedule(): void {
  const a = audio();
  if (!a || !radio) return;
  while (next < a.ctx.currentTime + 0.3) {
    const n = TUNE[step % TUNE.length]!;
    if (n) note(n, next, radio, 0.5, 'triangle');
    if (step % 4 === 0) note([48, 43, 45, 43][(step / 4) % 4]!, next, radio, 0.35, 'sine');
    next += BEAT; step++;
  }
}
export function playRadio(playing: boolean): void {
  const a = audio();
  if (!a) return;
  if (!playing) { clearInterval(timer); radio?.disconnect(); radio = null; return; }
  if (radio) return;
  const band = a.ctx.createBiquadFilter();      // 老收音機的窄頻
  band.type = 'bandpass'; band.frequency.value = 1100; band.Q.value = 0.6;
  radio = a.ctx.createGain(); radio.gain.value = 0.2;
  radio.connect(band).connect(a.out);
  next = a.ctx.currentTime + 0.05; step = 0; schedule();
  timer = window.setInterval(schedule, 100);
}
export function radioVolume(distance: number): void {
  const a = audio();
  if (a && radio) radio.gain.setTargetAtTime(0.24 / (1 + Math.max(0, distance - 1) * 0.8), a.ctx.currentTime, 0.2);
}
function loop(name: 'water' | 'gas', type: BiquadFilterType, freq: number, level: number): void {
  const a = audio();
  if (!a) return;
  let g = loops[name];
  if (!g) {
    const src = a.ctx.createBufferSource(), f = a.ctx.createBiquadFilter();
    src.buffer = a.noise; src.loop = true; f.type = type; f.frequency.value = freq;
    g = loops[name] = a.ctx.createGain(); g.gain.value = 0;
    src.connect(f).connect(g).connect(a.out); src.start();
  }
  g.gain.setTargetAtTime(level, a.ctx.currentTime, 0.08);
}
export const water = (level: number): void => loop('water', 'highpass', 2200, level);
export const gas = (level: number): void => loop('gas', 'lowpass', 500, level);
