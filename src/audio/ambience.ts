// 環境聲：兩層蟬聲（叫一陣、停一下）、電風扇歸位後的嗡嗡聲。
import { audio } from './synth';

let cicadaOn = false;
let fan: GainNode | null = null;

function cicada(freq: number, rate: number, level: number, offset: number): void {
  const a = audio()!, { ctx, out, noise } = a;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), trem = ctx.createGain(), lfo = ctx.createOscillator(), depth = ctx.createGain(), phrase = ctx.createGain();
  src.buffer = noise; src.loop = true; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 14;
  trem.gain.value = 0.55; lfo.frequency.value = rate; depth.gain.value = 0.45; lfo.connect(depth).connect(trem.gain);
  phrase.gain.value = 0;
  src.connect(f).connect(trem).connect(phrase).connect(out); src.start(); lfo.start();
  const next = (t: number): void => {
    const len = 5 + Math.random() * 5, rest = 1.5 + Math.random() * 3;
    phrase.gain.setTargetAtTime(level, t, 0.9);
    phrase.gain.setTargetAtTime(0.004, t + len, 0.7);
    window.setTimeout(() => next(ctx.currentTime), (len + rest) * 1000);
  };
  next(ctx.currentTime + offset);
}

export function startCicadas(): void {
  if (cicadaOn || !audio()) return;
  cicadaOn = true;
  cicada(4600, 46, 0.22, 0.2);
  cicada(5900, 31, 0.1, 4);
}

export function fanHum(on: boolean): void {
  const a = audio(); if (!a) return;
  if (!fan) {
    const s = a.ctx.createBufferSource(), f = a.ctx.createBiquadFilter();
    s.buffer = a.noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 260;
    fan = a.ctx.createGain(); fan.gain.value = 0;
    s.connect(f).connect(fan).connect(a.out); s.start();
  }
  fan.gain.setTargetAtTime(on ? 0.16 : 0, a.ctx.currentTime, 0.6);
}
