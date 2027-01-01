// 所有聲音都用 Web Audio 即時合成，不下載音檔。
let ctx: AudioContext | null = null;
let master: GainNode;
// 環境聲與移動聲各走一條，阿嬤說話時一起壓低
let ambient: GainNode, moves: GainNode, duck: GainNode;
let noise: AudioBuffer;
let wipeGain: GainNode;

/** 環境聲（蟬、電扇、收音機、水、瓦斯）接這裡。 */
export const audio = (): { ctx: AudioContext; out: GainNode; noise: AudioBuffer } | null => (ctx ? { ctx, out: ambient, noise } : null);
export const buses = () => (ctx ? { ctx, master, moves, duck, noise } : null);
/** 阿嬤說話時（語音檔之後補）：環境聲與引擎、腳步等降到一半。 */
export function speaking(on: boolean): void { if (ctx) duck.gain.setTargetAtTime(on ? 0.5 : 1, ctx.currentTime, 0.12); }

/** 要在使用者手勢裡呼叫。 */
export function unlock(muted: boolean): void {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext();
  // iOS 要在手勢裡實際放一個聲音才算解鎖
  const silent = ctx.createBufferSource(); silent.buffer = ctx.createBuffer(1, 1, 22050); silent.connect(ctx.destination); silent.start(); void ctx.resume();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.9; master.connect(ctx.destination);
  duck = ctx.createGain(); duck.connect(master);
  ambient = ctx.createGain(); ambient.connect(duck);
  moves = ctx.createGain(); moves.connect(duck);
  // 切到別的分頁整個停住，回來從原處接著
  document.addEventListener('visibilitychange', () => { if (ctx) void (document.hidden ? ctx.suspend() : ctx.resume()); });
  noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
  src.buffer = noise; src.loop = true; f.type = 'bandpass'; f.frequency.value = 1700; f.Q.value = 0.7;
  wipeGain = ctx.createGain(); wipeGain.gain.value = 0;
  src.connect(f).connect(wipeGain).connect(master); src.start();
}

export function setMuted(m: boolean): void { if (ctx) master.gain.setTargetAtTime(m ? 0 : 0.9, ctx.currentTime, 0.03); }

/** 抹布聲：speed 0 到 1。 */
export function wipeSound(speed: number): void { if (ctx) wipeGain.gain.setTargetAtTime(Math.min(1, speed) * 0.22, ctx.currentTime, 0.04); }

function tone(freq: number, to: number, dur: number, gain: number, delay = 0, type: OscillatorType = 'sine', atk = 0.005): void {
  if (!ctx) return;
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + atk); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function burst(freq: number, dur: number, gain: number, q = 2): void {
  if (!ctx) return;
  const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.02);
}

export const sfx = {
  pick: () => { tone(420, 620, 0.09, 0.12); },
  snap: () => { tone(880, 860, 0.05, 0.07); },
  place: () => { burst(2400, 0.035, 0.7, 3); tone(240, 130, 0.12, 0.35); tone(660, 660, 0.25, 0.08, 0.04); },
  back: () => { tone(190, 90, 0.2, 0.3); },
  shine: () => { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, f, 0.9, 0.11, i * 0.09)); },
  knead: (power: number) => { tone(120 + power * 40, 70, 0.22, 0.18 + power * 0.2, 0, 'sine', 0.05); burst(500, 0.12, 0.08, 1); },
  /** 阿嬤舒服的低哼，不是語音。 */
  sigh: () => { tone(330, 392, 0.35, 0.1, 0, 'triangle', 0.12); tone(392, 262, 0.7, 0.1, 0.32, 'triangle', 0.08); },
  /** 老電視：旋鈕喀一聲，加各台自己的聲音。 */
  tv: (mode: number) => {
    burst(1800, 0.05, 0.5, 4);
    if (mode === 1) burst(3000, 0.7, 0.22, 0.4);
    else if (mode === 2) tone(880, 880, 0.6, 0.06);
    else if (mode === 3) [523, 659, 784, 659, 880].forEach((f, i) => tone(f, f, 0.18, 0.09, 0.08 + i * 0.16, 'triangle'));
  },
  /** 三輪車的手撥鈴：叮鈴。 */
  bell: () => { [0, 0.14].forEach((d) => { tone(2093, 2093, 0.5, 0.14, d); tone(5588, 5588, 0.25, 0.04, d); }); },
  /** 洗抹布：按進水裡、搓、擰出來的水滴。 */
  soak: () => { burst(420, 0.5, 0.45, 0.8); tone(180, 70, 0.35, 0.16, 0, 'sine', 0.04); },
  rub: (strength: number) => { burst(900 + Math.random() * 700, 0.14, 0.14 + strength * 0.22, 0.9); },
  wring: (amount: number) => { [0, 0.07, 0.15, 0.26].forEach((d, i) => tone(1500 - i * 130, 620, 0.07, 0.07 * (1 - amount * 0.5), d)); burst(1300, 0.3, 0.12 * (1 - amount * 0.6), 0.8); },
  done: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 1.1, 0.12, i * 0.14)); },
};
