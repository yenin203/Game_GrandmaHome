// 遊戲這邊的接點：什麼時候出聲、持續音的開關；網址帶 ?test 時提供唯讀狀態與試聽檔輸出。
import { brake, cabinet, carDoor, creak, engine, roll, step, type Kit, type Loop, type Surface } from './motion';
import { buses, speaking, unlock } from './synth';
import { render } from './render';

const counts = { brake: 0, doorOpen: 0, doorClose: 0, brick: 0, terrazzo: 0, creak: 0, cabOpen: 0, cabClose: 0 };
const kit = (): Kit | null => { const b = buses(); return b && { ctx: b.ctx, out: b.moves, noise: b.noise }; };

let motor: Loop | null = null;
export function engineSpeed(speed01: number): void {
  const k = kit();
  if (!k) return;
  (motor ??= engine(k)).set(speed01);
}
export function engineStop(): void { motor?.stop(); motor = null; }

export function brakeSound(strength: number): void { const k = kit(); if (k) { counts.brake++; brake(k, strength); } }
export function carDoorSound(open: boolean): void { const k = kit(); if (k) { counts[open ? 'doorOpen' : 'doorClose']++; carDoor(k, open); } }
export function cabinetSound(open: boolean): void { const k = kit(); if (k) { counts[open ? 'cabOpen' : 'cabClose']++; cabinet(k, open); } }

// 腳步：累積實際走過的距離，走滿一步才出聲。站著、頂著牆走不動都沒有距離。
const STRIDE = 0.62;
let last: [number, number] | null = null, gone = 0, left = false;
export function walkReset(): void { last = null; gone = STRIDE * 0.6; }
export function walked(x: number, z: number, surface: Surface): void {
  if (last) {
    const d = Math.hypot(x - last[0], z - last[1]);
    if (d > 0.5) gone = 0;                 // 瞬間移位（下車、重來）不算走路
    else gone += d;
  }
  last = [x, z];
  if (gone < STRIDE) return;
  gone = 0; left = !left;
  const k = kit();
  if (k) { counts[surface]++; step(k, surface, left); }
}

let wheels: Loop | null = null, turns = 0;
export function trikeRolling(speed01: number, crank: number): void {
  const k = kit();
  if (!k) return;
  (wheels ??= roll(k)).set(speed01);
  const half = Math.floor(crank / Math.PI);
  if (half !== turns) { turns = half; if (speed01 > 0.08) { counts.creak++; creak(k, half % 2 === 0); } }
}
export function trikeStop(): void { wheels?.stop(); wheels = null; }

declare global { interface Window { __audio?: unknown } }
if (new URLSearchParams(location.search).has('test')) {
  let moves: AnalyserNode | null = null, master: AnalyserNode | null = null, movesMax = 0, masterMax = 0, peak = 0;
  const buf = new Float32Array(2048);
  const measure = (a: AnalyserNode): number => { a.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) { s += v * v; if (Math.abs(v) > peak && a === master) peak = Math.abs(v); } return Math.sqrt(s / buf.length); };
  let now = { moves: 0, master: 0 };
  const tick = (): void => {
    const b = buses();
    if (b) {
      if (!moves) { moves = b.ctx.createAnalyser(); master = b.ctx.createAnalyser(); b.moves.connect(moves); b.master.connect(master); }
      now = b.ctx.state === 'running' ? { moves: measure(moves), master: measure(master!) } : { moves: 0, master: 0 };
      movesMax = Math.max(movesMax, now.moves); masterMax = Math.max(masterMax, now.master);
    }
    requestAnimationFrame(tick);
  };
  tick();
  window.__audio = {
    state: () => {
      const b = buses();
      if (!b) return null;
      const out = { ctx: b.ctx.state, engine: !!motor, hz: motor?.hz ?? 0, trike: !!wheels, counts: { ...counts }, moves: now.moves, movesMax, master: now.master, masterMax, peak, duck: b.duck.gain.value };
      movesMax = masterMax = 0;
      return out;
    },
    speaking, render, unlock,
  };
}
