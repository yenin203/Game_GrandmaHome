#!/usr/bin/env node
// 重現「放下木凳或電風扇後玩家被自己放的東西卡住」。用法：npm run build && node scripts/verify-unstuck.mjs
// 走真實流程：鍵盤滑鼠拿起、走到歸位點上（或旁邊）放下，再往前後左右走。遊戲在 ?test 時只提供唯讀狀態。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EYE = 1.5, CELL = 0.1, BODY = 0.26, R = 0.25, W = 1000, H = 700;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };
/** 玩家中心是否在矩形外擴 R 之內（留 5 公厘誤差）。 */
const inside = (p, o, r = R - 0.005) => p.x > o[0] - r && p.x < o[1] + r && p.z > o[2] - r && p.z < o[3] + r;

function route(s, goal) {
  const [bx0, bx1, bz0, bz1] = s.bounds, nx = Math.floor((bx1 - bx0) / CELL), nz = Math.floor((bz1 - bz0) / CELL);
  const pos = (i, k) => [bx0 + (i + 0.5) * CELL, bz0 + (k + 0.5) * CELL];
  const free = (x, z) => x > bx0 + BODY && x < bx1 - BODY && z > bz0 + BODY && z < bz1 - BODY && !s.obstacles.some((o) => inside({ x, z }, o, BODY));
  const si = Math.floor((s.player.x - bx0) / CELL), sk = Math.floor((s.player.z - bz0) / CELL), from = new Map([[`${si},${sk}`, null]]), queue = [[si, sk]];
  let end = null;
  for (let h = 0; h < queue.length && !end; h++) {
    const [i, k] = queue[h];
    if (goal(...pos(i, k)) && free(...pos(i, k))) { end = [i, k]; break; }
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = i + di, b = k + dk, key = `${a},${b}`;
      if (a < 0 || b < 0 || a >= nx || b >= nz || from.has(key) || !free(...pos(a, b))) continue;
      from.set(key, [i, k]); queue.push([a, b]);
    }
  }
  if (!end) return null;
  const cells = [];
  for (let c = end; c; c = from.get(`${c[0]},${c[1]}`)) cells.unshift(pos(...c));
  const clear = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.05); for (let j = 1; j <= n; j++) if (!free(a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n)) return false; return true; };
  const out = [];
  let at = [s.player.x, s.player.z];
  for (let j = 0; j < cells.length;) {
    let far = j;
    while (far + 1 < cells.length && clear(at, cells[far + 1])) far++;
    out.push(at = cells[far]); j = far + 1;
  }
  return out;
}

async function session(br, base) {
  const page = await br.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  await page.setViewport({ width: W, height: H });
  const state = () => page.evaluate(() => window.__game?.state() ?? null);
  const until = async (what, pred, ms = 8000) => { const t0 = Date.now(); for (;;) { const s = await state(); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`等不到 ${what} ${JSON.stringify(s && { held: s.held, target: s.target, player: s.player })}`); await sleep(40); } };
  let at = { x: W / 2, y: H / 2 };
  const lock = async () => {
    if (await page.evaluate(() => !!document.pointerLockElement)) return;
    await page.mouse.click(W / 2, H / 2);
    await page.waitForFunction(() => !!document.pointerLockElement, { timeout: 4000 });
  };
  const look = async (yaw, pitch) => {
    await lock();
    for (let i = 0; i < 60; i++) {
      const s = await state(), dy = wrap(yaw - s.player.yaw), dp = pitch - s.player.pitch;
      if (Math.abs(dy) < 0.02 && Math.abs(dp) < 0.02) return;
      const c = (v) => Math.max(-200, Math.min(200, v));
      at = { x: at.x + c(-dy / 0.0022), y: at.y + c(-dp / 0.0022) };
      await page.mouse.move(at.x, at.y); await sleep(30);
    }
    throw new Error('轉不到要看的方向');
  };
  const push = async (code, ms) => { await page.keyboard.down(code); await sleep(ms); await page.keyboard.up(code); await sleep(250); };
  /** 走到 (x, z)，誤差 tol 以內。 */
  const goTo = async (x, z, tol = 0.07) => {
    const s0 = await state(), path_ = route(s0, (a, b) => Math.hypot(a - x, b - z) < 0.12);
    if (!path_) throw new Error(`走不到 ${x.toFixed(2)},${z.toFixed(2)}`);
    path_.push([x, z]);
    for (const [i, [px, pz]] of path_.entries()) {
      const want = i === path_.length - 1 ? tol : 0.12;
      for (let n = 0; n < 60; n++) {
        const s = await state(), d = Math.hypot(px - s.player.x, pz - s.player.z);
        if (d < want) break;
        await look(Math.atan2(-(px - s.player.x), -(pz - s.player.z)), -0.3);
        await push('KeyW', Math.max(15, Math.min(400, (d - 0.03) * 560)));
      }
    }
    const s = await state();
    if (Math.hypot(x - s.player.x, z - s.player.z) > tol + 0.03) throw new Error(`沒走到 ${x.toFixed(2)},${z.toFixed(2)}：${JSON.stringify(s.player)}`);
  };
  const aimAt = async ([x, y, z], yawIfAbove) => {
    const s = await state(), flat = Math.hypot(x - s.player.x, z - s.player.z);
    await look(flat < 0.12 ? yawIfAbove : Math.atan2(-(x - s.player.x), -(z - s.player.z)), Math.max(-1.34, Math.atan2(y - EYE, flat)));
  };
  const act = async () => { await lock(); await page.keyboard.press('KeyE'); await sleep(200); };
  const open = async () => {
    at = { x: W / 2, y: H / 2 };
    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await until('載入', (s) => s.ready, 15000);
    await page.click('[data-act="start"]');
    await until('開始', (s) => s.phase === 'play');
  };
  return { page, errors, state, until, look, push, goTo, aimAt, act, open };
}

const DIRS = [['前', 'KeyW'], ['後', 'KeyS'], ['左', 'KeyA'], ['右', 'KeyD']];
const CASES = [
  { id: 'stool', name: '木凳', where: '正上方', off: [0, 0] },
  { id: 'stool', name: '木凳', where: '旁邊', off: [0.3, 0] },
  { id: 'fan', name: '電風扇', where: '正上方', off: [0, 0] },
  { id: 'fan', name: '電風扇', where: '旁邊', off: [0, 0.3] },
];

async function run(C, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
  const lines = [], label = `${C.name}（站${C.where}放下）`;
  try {
    const g = await session(br, base);
    let escaped = 0;
    for (const [dir, code] of DIRS) {
      try {
        await g.open();
        let s = await g.state();
        const item = s.items.find((i) => i.id === C.id);
        // 走到物品旁拿起
        const near = route(s, (x, z) => { const d = Math.hypot(x - item.at[0], z - item.at[2]); return d > 0.55 && d < 0.9; });
        await g.goTo(...near.at(-1), 0.12); await g.aimAt(item.at, 0);
        await g.until('對到物品', (v) => v.target === C.id, 2000); await g.act();
        await g.until('拿起', (v) => v.held === C.id);
        // 走到歸位點上放下
        await g.goTo(item.home[0] + C.off[0], item.home[2] + C.off[1]);
        await g.aimAt(item.home, 0);
        await g.until('對到歸位點', (v) => v.target === 'home', 2000); await g.act();
        s = await g.until('放好', (v) => v.held === null);
        const off = (o) => Math.hypot((o[0] + o[1]) / 2 - item.home[0], (o[2] + o[3]) / 2 - item.home[2]);
        const own = s.obstacles.reduce((a, o) => (off(o) < off(a) ? o : a));
        if (!inside(s.player, own)) throw new Error('放下時沒有和物品重疊，情境不成立');
        const others = s.obstacles.filter((o) => String(o) !== String(own));
        // 面向北方，往指定方向持續走
        await g.look(0, -0.3);
        const p0 = (await g.state()).player;
        await g.page.keyboard.down(code);
        let worst = null;
        for (let i = 0; i < 24; i++) { await sleep(50); const p = (await g.state()).player; const hit = others.find((o) => inside(p, o)); if (hit) worst = { p, hit }; }
        await g.page.keyboard.up(code); await sleep(250);
        const p1 = (await g.state()).player, out = !inside(p1, own), moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
        const [bx0, bx1, bz0, bz1] = s.bounds, [dx, dz] = { KeyW: [0, -0.08], KeyS: [0, 0.08], KeyA: [-0.08, 0], KeyD: [0.08, 0] }[code];
        const next = { x: p1.x + dx, z: p1.z + dz };
        // 走不出去只有一種情況可接受：那個方向緊接著就是牆或別的家具
        const walled = next.x < bx0 + R || next.x > bx1 - R || next.z < bz0 + R || next.z > bz1 - R || others.some((o) => inside(next, o, R));
        if (out) escaped++;
        lines.push([`${label}往${dir}走得動`, out || walled, `移動 ${moved.toFixed(2)} m，${out ? '已走出' : walled ? '被牆或家具擋住' : '卡住'}`]);
        lines.push([`${label}往${dir}走沒有穿進家具或牆`, !worst && p1.x >= bx0 + R - 0.01 && p1.x <= bx1 - R + 0.01 && p1.z >= bz0 + R - 0.01 && p1.z <= bz1 - R + 0.01, worst ? JSON.stringify(worst) : '']);
        if (out) {
          // 走出來後朝物品走回去，仍要被擋住
          const tx = (own[0] + own[1]) / 2, tz = (own[2] + own[3]) / 2;
          await g.look(Math.atan2(-(tx - p1.x), -(tz - p1.z)), -0.3);
          await g.push('KeyW', 1500);
          const p2 = (await g.state()).player;
          lines.push([`${label}往${dir}走出後，物品仍擋人`, !inside(p2, own) && !others.some((o) => inside(p2, o)), JSON.stringify({ x: +p2.x.toFixed(2), z: +p2.z.toFixed(2) })]);
        }
      } catch (e) { lines.push([`${label}往${dir}流程跑完`, false, e.message]); }
    }
    lines.push([`${label}至少一個方向走得出去`, escaped > 0, `${escaped}/4`]);
    lines.push([`${label}無 console 錯誤`, g.errors.length === 0, g.errors.slice(0, 2).join(' | ')]);
  } catch (e) { lines.push([`${label}流程跑完`, false, e.message]); } finally { await br.close(); }
  for (const l of lines) check(...l);
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const t0 = Date.now();
  await Promise.all(CASES.map((c) => run(c, 'http://127.0.0.1:4192/')));
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
