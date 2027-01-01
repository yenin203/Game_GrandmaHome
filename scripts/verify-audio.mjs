#!/usr/bin/env node
// 音效端到端驗證：正式建置、埠 4192、同時最多兩個瀏覽器。用法：npm run build && node scripts/verify-audio.mjs
// ?test 時 window.__audio 提供唯讀狀態與 AnalyserNode 量到的音量；render(名稱) 用 OfflineAudioContext 輸出試聽檔。
// 走路輔助沿用 verify-rooms.mjs，自動駕駛沿用 verify-drive.mjs。聽起來像不像要人聽，這裡驗不到。
import path from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/audio');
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



const SILENT = 0.0005;
const P = { name: 'desktop', w: 1280, h: 800, dpr: 1, touch: false };
const audio = (g) => g.page.evaluate(() => window.__audio?.state() ?? null);
/** 清掉最大值、等一段時間、讀這段期間的最大值。 */
const listen = async (g, ms = 600) => { await audio(g); await sleep(ms); return audio(g); };
const open2 = async (g, base) => { await g.page.goto(`${base}?test`, { waitUntil: 'networkidle0' }); await g.until('載入', (s) => s.ready, 20000); };
const db = (v) => v.toFixed(4);

/** 開車：引擎、煞車、靜音、切分頁、下車、車門、走進屋。 */
const driving = (base) => guard('開車', P, base, async (g) => {
  await open2(g, base);
  const page = g.page, drive = () => page.evaluate(() => window.__drive?.state() ?? null);
  const KEY = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' }, held = new Set();
  const set = async (want) => { for (const n of Object.keys(KEY)) { if (want.includes(n) && !held.has(n)) { held.add(n); await page.keyboard.down(KEY[n]); } else if (!want.includes(n) && held.has(n)) { held.delete(n); await page.keyboard.up(KEY[n]); } } };
  /** 沿著路線開到停車框並停住。回傳是否停好。stop=false 時不煞車直接開過。 */
  const autopilot = async ({ stop = true, aim = null, limit = 100000, onShot = null } = {}) => {
    const t0 = Date.now(), seen = new Set();
    let i = 0, lastPark = 0;
    for (;;) {
      const s = await drive();
      if (!s || s.stage === 'parked') { await set([]); return !!s; }
      if (Date.now() - t0 > limit) { await set([]); return false; }
      const [px0, px1, pz0, pz1] = s.area.park, goal = aim ?? [(px0 + px1) / 2, (pz0 + pz1) / 2];
      const route = [...s.route.filter((p) => p[0] < goal[0] - 7), goal];
      const to = (k) => Math.hypot(route[k][0] - s.x, route[k][1] - s.z), skip = () => { while (i < route.length - 1 && to(i) < 5.5) i++; };
      if (i >= route.length || to(i) > 25) i = 0;                                   // 被放回路口前時重新找路線
      while (i < route.length - 1 && to(i + 1) < to(i)) i++;                        // 過了某一點就看下一點
      skip();
      const [tx, tz] = route[i], err = wrap(Math.atan2(-(tx - s.x), -(tz - s.z)) - s.yaw), dGoal = Math.hypot(goal[0] - s.x, goal[1] - s.z);
      const inPark = s.x > px0 && s.x < px1 && s.z > pz0 && s.z < pz1;
      const want = [];
      if (err > 0.07) want.push('left'); else if (err < -0.07) want.push('right');
      const top = s.x > 28 ? (dGoal < 7 ? 1.8 : 4) : (s.z < -205 ? 4 : 9);
      if (stop && inPark && (!aim || dGoal < 1.2)) { if (s.v > 0.4) want.push('down'); }
      else if (s.v < top) want.push('up');
      else if (s.v > top + 1.5) want.push('down');
      // 停車框開過頭或繞不進去：倒一下
      if (stop && s.x > 28 && dGoal < 4 && Math.abs(err) > 2 && Date.now() - lastPark > 4000) { lastPark = Date.now(); await set(['down']); await sleep(1800); continue; }
      await set(want);
      if (onShot) {
        if (!seen.has('start') && s.z < -12) { seen.add('start'); await onShot('2-road'); }
        if (!seen.has('bend') && s.z < -95) { seen.add('bend'); await onShot('3-bend'); }
        if (!seen.has('sign') && s.z < -207) { seen.add('sign'); await onShot('4-turn-hint'); }
        if (!seen.has('yard') && s.x > 30) { seen.add('yard'); await onShot('5-yard'); }
      }
      await sleep(45);
    }
  };

  let a = await audio(g);
  check('開始前沒有引擎聲', !a || (!a.engine && a.moves < SILENT));
  await g.tapButton('[data-act="drive"]');
  await page.waitForFunction(() => window.__drive?.state().stage === 'road', { timeout: 8000 });
  await sleep(1200);
  const idle = await listen(g);
  check('按開車後有引擎怠速聲', idle.engine && idle.moves > 0.0015, db(idle.moves));
  // 低速踩煞車不出聲
  await set(['up']); await sleep(350); await set(['down']); await sleep(250); await set([]); await sleep(600);
  check('低速煞車沒有摩擦聲', (await audio(g)).counts.brake === 0);
  await set(['up']); await sleep(2800);
  const fast = await listen(g);
  check('車速快時引擎音高與音量都提高', fast.hz > idle.hz * 1.5 && fast.moves > idle.moves * 1.2, `${idle.hz.toFixed(0)}→${fast.hz.toFixed(0)} Hz、${db(idle.moves)}→${db(fast.moves)}`);
  await set(['down']); const brk = await listen(g, 900); await set([]);
  check('高速煞車有一聲摩擦聲', brk.counts.brake === 1, String(brk.counts.brake));
  // 靜音
  await set(['up']);
  await g.tapButton('[data-act="mute"]'); await sleep(500);
  const muted = await listen(g);
  check('「聲音：關」完全靜音', muted.master < 0.0001, db(muted.master));
  await g.tapButton('[data-act="mute"]'); await sleep(300);
  check('再開聲音就回來', (await listen(g)).master > 0.001);
  await set([]);
  // 切分頁
  const hide = (v) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); await sleep(500);
  check('切到別的分頁聲音停住', (await audio(g)).ctx === 'suspended');
  await hide(false); await sleep(700);
  const back = await listen(g);
  check('回來後恢復', back.ctx === 'running' && back.engine && back.moves > 0.001, `${back.ctx} ${db(back.moves)}`);
  check('開到停車框並停好', await autopilot({}));
  await g.tapButton('[data-act="engine-off"]');
  await page.waitForFunction(() => window.__drive?.state().stage === 'foot', { timeout: 5000 });
  await sleep(1500);
  let s = await audio(g);
  check('熄火後引擎停掉', !s.engine);
  check('下車有開車門聲', s.counts.doorOpen === 1 && s.counts.doorClose === 0, JSON.stringify(s.counts));
  const still = await listen(g, 1200);
  check('站著不動沒有聲音', still.moves < SILENT && still.counts.brick + still.counts.terrazzo === 0, db(still.moves));
  await set(['up']);
  await page.waitForFunction(() => window.__game?.state().phase === 'play', { timeout: 25000 });
  await set([]); await sleep(900);
  s = await audio(g);
  check('走遠後車門關上出聲', s.counts.doorClose === 1, String(s.counts.doorClose));
  check('稻埕是紅磚腳步、進屋前後是磨石子', s.counts.brick >= 5 && s.counts.terrazzo >= 3, `磚 ${s.counts.brick}、磨石子 ${s.counts.terrazzo}`);
  const after = await listen(g, 1200);
  check('進屋後站著安靜、引擎沒有殘留', after.moves < SILENT && !after.engine, db(after.moves));
  check('開車流程沒有削波', after.peak < 0.99, after.peak.toFixed(3));
});

/** 直接進屋：腳步、撞牆、櫃門、三輪車、語音壓低、輸出試聽檔。 */
const house = (base) => guard('屋內', P, base, async (g) => {
  await open2(g, base); await enter(g);
  const at = (x, z) => g.walk((a, b) => Math.hypot(a - x, b - z) < 0.2, `${x},${z}`);
  await sleep(600);
  let s = await listen(g, 1000);
  check('站著不出腳步聲', s.moves < SILENT && s.counts.terrazzo === 0 && !s.engine, db(s.moves));
  await audio(g); await at(0, -0.6);
  s = await audio(g);
  check('屋內走路是磨石子腳步', s.counts.terrazzo >= 2 && s.counts.brick === 0 && s.movesMax > 0.0015, `${s.counts.terrazzo} 步、${db(s.movesMax)}`);
  // 頂著牆走
  await at(1.7, 0.2); await g.look(-Math.PI / 2, -0.1); await g.walkOn(); await sleep(1500);
  const before = (await audio(g)).counts.terrazzo; await sleep(1500);
  const wall = await audio(g); await g.walkOff();
  check('撞牆走不動時不出聲', wall.counts.terrazzo === before, `${before}→${wall.counts.terrazzo}`);
  await at(0, -0.6); await at(0, -5.5);
  check('稻埕走路是紅磚腳步', (await audio(g)).counts.brick >= 2);
  // 菜櫥與衣櫃
  const things = [['cupboard', [[6.6, -5.75], [10.5, -5.75], [11.6, -5.75]], [[10.5, -5.75], [8.3, -5.75]]], ['wardrobe', [[4.35, -2.7], [4.35, -0.5], [4.3, 0.4]], [[4.35, -0.5], [4.35, -2.7]]]];
  let n = 0;
  for (const [id, into, out] of things) {
    for (const p of into) { await at(...p); await sleep(id === 'cupboard' && p[0] < 7 ? 2500 : 200); }
    const v = await g.state();
    await g.approach(v.rooms.spots[id], (t) => t.target === id, id);
    await sleep(500); await audio(g); await g.act(); s = await listen(g, 500);
    check(`${id} 開門有聲`, s.counts.cabOpen === n + 1 && s.movesMax > 0.001, `${s.counts.cabOpen}、${db(s.movesMax)}`);
    await sleep(500); await g.act(); await sleep(400); n++;
    check(`${id} 關門有聲`, (await audio(g)).counts.cabClose === n);
    for (const p of out) await at(...p);
  }
  // 三輪車
  await at(0, -4.6);
  let v = await g.until('三輪車模型', (t) => t.trike.ready, 9000);
  await g.approach(v.trikeSpot, (t) => t.target === 'trike', '三輪車');
  await g.act(); await g.until('騎上', (t) => t.mode === 'ride' && !t.moving); await sleep(700);
  s = await listen(g);
  check('騎上還沒踩時安靜', s.moves < SILENT, db(s.moves));
  const creak0 = s.counts.creak;
  await g.page.keyboard.down('KeyW'); await sleep(900); s = await listen(g, 900);
  check('騎車有輪子與踏板聲', s.trike && s.movesMax > 0.0015 && s.counts.creak > creak0, `${db(s.movesMax)}、嘎吱 ${s.counts.creak - creak0}`);
  await g.page.keyboard.up('KeyW'); await sleep(1500);
  s = await listen(g);
  check('停下來就安靜', s.moves < SILENT, db(s.moves));
  await g.act(); await g.until('下車', (t) => t.mode === 'walk' && !t.moving); await sleep(600);
  s = await listen(g);
  check('下車後三輪車聲停掉', !s.trike && s.moves < SILENT, db(s.moves));
  // 阿嬤說話時壓低（函式先做好）
  await g.page.evaluate(() => window.__audio.speaking(true)); await sleep(800);
  const low = (await audio(g)).duck;
  await g.page.evaluate(() => window.__audio.speaking(false)); await sleep(800);
  const up = (await audio(g)).duck;
  check('說話時環境音與引擎降到約一半', low > 0.4 && low < 0.6 && up > 0.95, `${low.toFixed(2)}→${up.toFixed(2)}`);
  check('屋內流程沒有削波', (await audio(g)).peak < 0.99);
  // 試聽檔與音量比較
  const made = {};
  for (const name of ['ref-wipe', 'ref-knead', 'engine', 'brake', 'car-door', 'footsteps', 'tricycle', 'cabinet']) {
    const r = await g.page.evaluate((k) => window.__audio.render(k), name);
    made[name] = r;
    if (!name.startsWith('ref-')) writeFileSync(path.join(shots, `${name}.wav`), Buffer.from(r.wav, 'base64'));
  }
  const limit = Math.min(made['ref-wipe'].loud, made['ref-knead'].loud);
  console.log(`INFO  參考音量 擦桌子 ${db(made['ref-wipe'].loud)}、按摩 ${db(made['ref-knead'].loud)}`);
  for (const name of ['engine', 'brake', 'car-door', 'footsteps', 'tricycle', 'cabinet']) {
    const r = made[name];
    check(`${name} 有聲、比擦桌子和按摩小、不削波`, r.loud > 0.0015 && r.loud < limit && r.peak < 0.99, `音量 ${db(r.loud)}、峰值 ${r.peak.toFixed(3)}`);
  }
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  await Promise.all([driving('http://127.0.0.1:4192/'), house('http://127.0.0.1:4192/')]);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
