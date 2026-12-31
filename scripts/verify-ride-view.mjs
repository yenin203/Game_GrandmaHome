#!/usr/bin/env node
// 騎三輪車的視角限制：正式建置、埠 4192。用法：npm run build && node scripts/verify-ride-view.mjs
// 走路、操作一律送真的鍵盤、滑鼠或觸控事件；遊戲在 ?test 時只提供唯讀的 state()。走路輔助沿用 verify-courtyard.mjs。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/ride-view');
mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EYE = 1.5, CELL = 0.1, BODY = 0.26;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };
/** 屋內與屋外：正廳的門在 z = -1.3。 */
const DOOR_Z = -1.3;
const free = (s, p, r = 0.24) => p.x > s.bounds[0] + r && p.x < s.bounds[1] - r && p.z > s.bounds[2] + r && p.z < s.bounds[3] - r && !s.obstacles.some((o) => p.x > o[0] - r && p.x < o[1] + r && p.z > o[2] - r && p.z < o[3] + r);

/** 依遊戲公布的家具範圍在格子上找路，回傳要經過的點。goal(x, z) 判斷哪一格算到了。 */
function route(s, goal) {
  const [bx0, bx1, bz0, bz1] = s.bounds, nx = Math.floor((bx1 - bx0) / CELL), nz = Math.floor((bz1 - bz0) / CELL);
  const pos = (i, k) => [bx0 + (i + 0.5) * CELL, bz0 + (k + 0.5) * CELL];
  const free = (x, z) => x > bx0 + BODY && x < bx1 - BODY && z > bz0 + BODY && z < bz1 - BODY && !s.obstacles.some((o) => x > o[0] - BODY && x < o[1] + BODY && z > o[2] - BODY && z < o[3] + BODY);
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

async function open(P, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const errors = [], requests = [];
  const page = await br.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  page.on('request', (r) => requests.push(r.url()));
  page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.setViewport({ width: P.w, height: P.h, deviceScaleFactor: P.dpr, isMobile: P.touch, hasTouch: P.touch, isLandscape: P.w > P.h });
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  const net = { bytes: 0 };
  cdp.on('Network.loadingFinished', (e) => { net.bytes += e.encodedDataLength; });
  const state = () => page.evaluate(() => window.__game?.state() ?? null);
  const until = async (what, pred, ms = 9000) => {
    const t0 = Date.now();
    for (;;) { const s = await state(); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`等不到 ${what} ${JSON.stringify(s && { mode: s.mode, held: s.held, target: s.target, tv: s.tv, player: s.player })}`); await sleep(50); }
  };

    // ── 輸入 ──
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    let at = { x: P.w / 2, y: P.h / 2 };
    const down = async (x, y) => { at = { x, y }; if (P.touch) await touch('touchStart', x, y); else { await page.mouse.move(x, y); await page.mouse.down(); } };
    const move = async (x, y, steps = 6) => {
      const from = at; at = { x, y };
      for (let i = 1; i <= steps; i++) {
        const px = from.x + (x - from.x) * i / steps, py = from.y + (y - from.y) * i / steps;
        if (P.touch) await touch('touchMove', px, py); else await page.mouse.move(px, py);
        await sleep(8);
      }
    };
    const up = async () => { if (P.touch) await touch('touchEnd'); else await page.mouse.up(); };
    const tap = async (x, y) => { await down(x, y); await sleep(30); await up(); };
    const tapButton = async (sel) => { const el = await page.waitForSelector(sel, { visible: true, timeout: 5000 }); const b = await el.boundingBox(); await tap(b.x + b.width / 2, b.y + b.height / 2); };
    const lock = async () => {
      if (P.touch || await page.evaluate(() => !!document.pointerLockElement)) return;
      await page.mouse.click(P.w / 2, P.h / 2);
      await page.waitForFunction(() => !!document.pointerLockElement, { timeout: 4000 }).catch(() => { throw new Error('滑鼠鎖定取不到'); });
      at = { x: P.w / 2, y: P.h / 2 };
    };
    /** 轉頭：桌機移動滑鼠（鎖定中），手機在右側空白處拖曳。 */
    const turn = async (dx, dy) => {
      if (P.touch) { const x = P.w * 0.7, y = P.h * 0.35; await down(x, y); await move(x + dx, y + dy, 3); await up(); return; }
      if (Math.abs(at.x + dx - P.w / 2) > P.w * 0.45 || Math.abs(at.y + dy - P.h / 2) > P.h * 0.45) { at = { x: at.x - Math.sign(dx) * 1, y: at.y }; }
      at = { x: at.x + dx, y: at.y + dy }; await page.mouse.move(at.x, at.y);
    };
    const look = async (yaw, pitch) => {
      await lock();
      const gain = P.touch ? 0.0045 : 0.0022, max = P.touch ? Math.min(100, P.w * 0.25) : 200;
      for (let i = 0; i < 60; i++) {
        const s = await state(), dy = wrap(yaw - s.player.yaw), dp = pitch - s.player.pitch;
        if (Math.abs(dy) < 0.025 && Math.abs(dp) < 0.025) return;
        const c = (v) => Math.max(-max, Math.min(max, v));
        await turn(c(-dy / gain), c(-dp / gain));
        await sleep(30);
      }
      throw new Error('轉不到要看的方向');
    };
    const aimAt = async ([x, y, z]) => { const s = await state(); await look(Math.atan2(-(x - s.player.x), -(z - s.player.z)), Math.atan2(y - EYE, Math.hypot(x - s.player.x, z - s.player.z))); };
    let stick = null;
    const walkOn = async () => {
      if (!P.touch) { await page.keyboard.down('KeyW'); return; }
      const x = P.w * 0.18, y = P.h * 0.75; await down(x, y); await move(x, y - 62, 3); stick = true;
    };
    const walkOff = async () => { if (!P.touch) await page.keyboard.up('KeyW'); else if (stick) { stick = null; await up(); } };
    const walk = async (goal, label) => {
      const s0 = await state(), path_ = route(s0, goal);
      if (!path_) throw new Error(`走不到 ${label}`);
      for (const [x, z] of path_) {
        for (let tries = 0; ; tries++) {
          let s = await state();
          let d = Math.hypot(x - s.player.x, z - s.player.z);
          if (d < 0.12) break;
          if (tries > 8) throw new Error(`走向 ${label} 卡住 ${JSON.stringify(s.player)} -> ${x.toFixed(2)},${z.toFixed(2)}`);
          await look(Math.atan2(-(x - s.player.x), -(z - s.player.z)), -0.2);
          await walkOn();
          const t0 = Date.now(); let last = d;
          while (Date.now() - t0 < 4000) {
            await sleep(30); s = await state(); d = Math.hypot(x - s.player.x, z - s.player.z);
            if (d < 0.12 || d > last + 0.03 || (d < 0.35 && P.touch)) break;
            last = Math.min(last, d);
          }
          await walkOff(); await sleep(120);
          if (Math.hypot(x - (await state()).player.x, z - (await state()).player.z) < 0.2) break;
        }
      }
    };
    /** 走到離目標適當距離、能對準的地方並看著它。want(state) 為真才算對到。 */
    const approach = async (point, want, label) => {
      for (const [lo, hi] of [[0.6, 0.95], [0.5, 1.2], [0.35, 1.4]]) {
        const s = await state();
        if (!route(s, (x, z) => { const d = Math.hypot(x - point[0], z - point[2]); return d >= lo && d <= hi; })) continue;
        await walk((x, z) => { const d = Math.hypot(x - point[0], z - point[2]); return d >= lo && d <= hi; }, label);
        await aimAt(point);
        await sleep(100);
        if (want(await state())) return;
      }
      await until(`對到 ${label}`, want, 1500);
    };
    const act = async () => { if (P.touch) await tapButton('[data-act="action"]'); else { await lock(); await page.keyboard.press('KeyE'); } await sleep(150); };

    const shot = async (tag) => { await sleep(250); await page.screenshot({ path: path.join(shots, `${P.name}-${tag}.png`) }); };
    const layout = async (tag) => {
      const bad = await page.evaluate(() => {
        const out = [], d = document.documentElement;
        if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push('scroll');
        for (const el of document.querySelectorAll('button, a, h1, h2, .bubble, .prompt, .hint, .counter, input')) {
          const r = el.getBoundingClientRect();
          if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
          if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${el.tagName}.${el.className} 出界`);
        }
        return out;
      });
      check(`${P.name} ${tag} 版面不出界`, bad.length === 0, bad.join(', '));
    };

  return { br, page, cdp, errors, requests, net, state, until, down, move, up, tap, tapButton, lock, look, aimAt, walk, walkOn, walkOff, approach, act, shot, layout };
}

async function guard(name, P, base, body) {
  const g = await open(P, base);
  try {
    await body(g);
    check(`${name} 無錯誤與失敗請求`, g.errors.length === 0, g.errors.slice(0, 3).join(' | '));
  } catch (e) {
    check(`${name} 流程跑完`, false, e.message.slice(0, 260));
    await g.page.screenshot({ path: path.join(shots, `${P.name}-zz-fail.png`) }).catch(() => {});
    if (g.errors.length) console.log(`      ${name} 錯誤：${g.errors.slice(0, 3).join(' | ')}`);
  } finally { await g.br.close(); }
}
const start = async (g, base) => {
  await g.page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
  await g.until('載入', (s) => s.ready, 20000);
};
const enter = async (g) => { await g.tapButton('[data-act="start"]'); await g.until('開始', (s) => s.phase === 'play' && !s.moving); };


// 騎乘時往下最多只到預設騎乘俯角（-0.2 弧度），往上與左右照舊。桌機拖滑鼠、直拿拖手指。
const LIMIT = -0.2;
const PROFILES = [
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false },
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true },
];
const ride = (P, base) => guard(P.name, P, base, async (g) => {
  await start(g, base); await enter(g);
  await g.walk((x, z) => Math.hypot(x, z + 4.6) < 0.25, '出門');
  let s = await g.until('三輪車模型', (v) => v.trike.ready, 9000);
  await g.approach(s.trikeSpot, (v) => v.target === 'trike', '三輪車');
  await g.look((await g.state()).player.yaw, -0.9);
  check(`${P.name} 上車前走路可以低頭`, (await g.state()).player.pitch < -0.7);
  // 低著頭時直接上車（準星可能已離開車子，先記下走路看得到的範圍，再抬回來對車）
  await g.approach(s.trikeSpot, (v) => v.target === 'trike', '三輪車');
  const beforePitch = (await g.state()).player.pitch;
  // 每一幀記下最低的俯角
  await g.page.evaluate(() => { window.__low = 0; const f = () => { const v = window.__game.state(); if (v.mode === 'ride') window.__low = Math.min(window.__low, v.player.pitch); requestAnimationFrame(f); }; f(); });
  await g.act();
  s = await g.until('騎上', (v) => v.mode === 'ride' && !v.moving);
  check(`${P.name} 上車後是預設俯角`, Math.abs(s.player.pitch - LIMIT) < 0.01, `上車前 ${beforePitch.toFixed(2)} → ${s.player.pitch.toFixed(2)}`);
  await sleep(400);
  const drag = async (dx, dy, times) => {
    for (let i = 0; i < times; i++) {
      if (P.touch) { const x = P.w * 0.7, y = P.h * 0.4; await g.down(x, y); await g.move(x + dx, y + dy, 3); await g.up(); }
      else {      // 鎖定中只看位移：先解鎖、游標放回中心、再鎖定，拖出去的那段才不會被拉回來抵消
        await g.page.evaluate(() => document.exitPointerLock()); await sleep(80);
        await g.page.mouse.move(P.w / 2, P.h / 2); await g.lock(); await g.page.mouse.move(P.w / 2 + dx, P.h / 2 + dy, { steps: 4 });
      }
      await sleep(40);
    }
  };
  await drag(0, 120, 10); await sleep(200);
  s = await g.state();
  check(`${P.name} 往下拖到底不超過上限`, s.player.pitch >= LIMIT - 0.001, s.player.pitch.toFixed(3));
  await g.shot('1-down');
  await drag(0, -120, 3); await sleep(150);
  check(`${P.name} 往上照舊可以看`, (await g.state()).player.pitch > LIMIT + 0.2);
  await drag(0, 120, 10); await sleep(150);
  const yaw0 = (await g.state()).player.yaw;
  await drag(-110, 60, 10); await sleep(250);
  s = await g.state();
  check(`${P.name} 左看到底照舊`, wrap(s.player.yaw - yaw0) > 0.8, wrap(s.player.yaw - yaw0).toFixed(2));
  await g.shot('2-left');
  await drag(110, 60, 20); await sleep(250);
  s = await g.state();
  check(`${P.name} 右看到底照舊`, wrap(s.player.yaw - yaw0) < -0.8, wrap(s.player.yaw - yaw0).toFixed(2));
  await g.shot('3-right');
  await drag(-110, 0, 10);
  if (!P.touch) { await g.page.keyboard.down('KeyW'); await g.page.keyboard.down('KeyD'); await sleep(700); await g.shot('4-turning'); await g.page.keyboard.up('KeyD'); await g.page.keyboard.up('KeyW'); }
  const low = await g.page.evaluate(() => window.__low);
  check(`${P.name} 整段騎乘每一幀俯角都在上限內`, low >= LIMIT - 0.001, low.toFixed(3));
  await sleep(600);
  await g.tapButton('[data-act="action"], [data-act="back"]');
  await g.until('下車', (v) => v.mode === 'walk' && !v.moving);
  await g.look((await g.state()).player.yaw, -0.9);
  check(`${P.name} 下車後走路可以低頭`, (await g.state()).player.pitch < -0.7);
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  for (const P of PROFILES) await ride(P, 'http://127.0.0.1:4192/');
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
