#!/usr/bin/env node
// 從開車玩到尾（開車、歸位、擦桌子加洗抹布、按摩、三輪車、找一樣東西），桌面與直拿，順便截圖。
// 用法：npm run build && node scripts/verify-playthrough.mjs
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/playthrough');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true },
    { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false },
];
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

/** 車子中心是否在可走區域（道路帶加稻埕）內，容許 2 公分。 */
const inArea = `(s) => {
  const [x0, x1, z0, z1] = s.area.yard;
  if (s.x >= x0 - .02 && s.x <= x1 + .02 && s.z >= z0 - .02 && s.z <= z1 + .02) return true;
  return s.area.roads.some((r) => r.some((b, i) => { if (!i) return false; const a = r[i - 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(s.x - a[0] - dx * t, s.z - a[1] - dz * t) <= s.area.half + .02; }));
}`;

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

/** 走到阿嬤面前（稻埕側）看著她。 */
async function faceGrandma(g) {
  const s = await g.state(), [sx, , sz] = s.quest.stool;
  await g.walk((x, z) => Math.hypot(x - sx, z - (sz - 0.85)) < 0.14, '阿嬤面前');
  await g.aimAt([sx, 0.95, sz]);
  await sleep(120);
}
/** 找到目前要找的東西並交給她；回傳這一輪的物品與藏處。 */
async function fetchOne(P, g, { shotTag = null, putback = false } = {}) {
  let s = await g.until('阿嬤開口', (v) => v.quest.stage === 'asked', 12000);
  const { item, spot } = s.quest;
  if (item === 'glasses') {
    await faceGrandma(g);
    await g.aimAt(s.quest.at);
    await g.until('對到頭上的眼鏡', (v) => v.target === 'glasses', 2500);
    if (shotTag) await g.shot(`${shotTag}-glasses`);
    await g.act();
  } else {
    await g.approach(s.quest.at, (v) => v.target === 'quest', `${item} 藏處${spot}`);
    if (shotTag) await g.shot(`${shotTag}-spot-${item}${spot}`);
    await g.act();
    await g.until('拿到', (v) => v.quest.stage === 'held');
    if (putback) {
      if (P.touch) await g.tapButton('[data-act="putback"]'); else { await g.lock(); await g.page.keyboard.press('KeyQ'); }
      s = await g.until('放回', (v) => v.quest.stage === 'asked', 3000);
      check(`${P.name} 找到的東西可以放回原位再拿`, s.quest.item === item && s.quest.spot === spot);
      await sleep(500);
      await g.approach(s.quest.at, (v) => v.target === 'quest', '再拿一次');
      await g.act();
      await g.until('再拿到', (v) => v.quest.stage === 'held');
    }
    await sleep(350);
    if (shotTag) await g.shot(`${shotTag}-holding`);
    await faceGrandma(g);
    await g.until('可以交給阿嬤', (v) => v.target === 'grandma' && /交給阿嬤/.test(v.prompt ?? ''), 2500);
    await g.act();
  }
  s = await g.until('阿嬤接過去', (v) => v.quest.stage === 'story', 3000);
  await sleep(700);
  const reach = (await g.state()).quest.reach;
  if (shotTag) await g.shot(`${shotTag}-story`);
  return { item, spot, reach };
}

/** 開車用的按鍵與自動駕駛（做法同 verify-drive）。 */
async function driver(P, g) {
  const KEY = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' }, held = new Map();
  let nextId = 5;
  const press = async (name) => {
    if (held.has(name)) return;
    if (!P.touch) { held.set(name, true); await g.page.keyboard.down(KEY[name]); return; }
    const el = await g.page.$(`[data-drive="${name}"]`);
    if (!el) return;
    const b = await el.boundingBox(), pt = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: nextId++ };
    held.set(name, pt);
    await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...held.values()] });
  };
  const release = async (name) => {
    const pt = held.get(name);
    if (!pt) return;
    held.delete(name);
    if (!P.touch) await g.page.keyboard.up(KEY[name]); else await g.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt] });
  };
  const set = async (want) => { for (const n of Object.keys(KEY)) if (want.includes(n)) await press(n); else await release(n); };
  const drive = () => g.page.evaluate(() => window.__drive?.state() ?? null);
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
  return { set, autopilot };
}

const play = (P, base) => guard(P.name, P, base, async (g) => {
  const shot = async (tag) => { await sleep(200); await g.page.screenshot({ path: path.join(shots, `${P.name}-${tag}.png`) }); };
  await g.page.goto(`${base}?test&quick`, { waitUntil: 'networkidle0' });
  await g.page.waitForSelector('[data-act="drive"]', { visible: true, timeout: 20000 });
  await sleep(500);
  console.log(`INFO  ${P.name} 首載 ${(g.net.bytes / 1048576).toFixed(2)} MB`);
  check(`${P.name} 新手臂不在首載`, !g.requests.some((u) => /arm\.(glb|color)|shirt-trim/.test(u)));
  await shot('00-title');

  // ── 開車 ──
  await g.tapButton('[data-act="drive"]');
  await g.page.waitForFunction(() => window.__drive?.state().stage === 'road', { timeout: 8000 });
  const d = await driver(P, g);
  await sleep(1500); await shot('01-drive');
  check(`${P.name} 開到停車框`, await d.autopilot({}));
  await g.tapButton('[data-act="engine-off"]');
  await g.page.waitForFunction(() => window.__drive?.state().stage === 'foot', { timeout: 5000 });
  await sleep(700);
  await d.set(['up']);
  await g.page.waitForFunction(() => window.__game?.state().phase === 'play', { timeout: 30000 });
  await d.set([]);
  await sleep(1200);
  check(`${P.name} 新手臂在進遊戲後載入`, g.requests.some((u) => /arm\.glb/.test(u)));

  // ── 歸位（含拿在手上的手） ──
  const ids = (await g.state()).items.map((i) => i.id);
  for (const [n, id] of ids.entries()) {
    let v = await g.state();
    const it = v.items.find((i) => i.id === id);
    await g.approach(it.at, (x) => x.target === id, id);
    await g.act();
    await g.until(`拿起 ${id}`, (x) => x.held === id);
    if (n < 3 || id === 'fan') await shot(`02-holding-${id}`);
    await g.approach(it.home, (x) => x.target === 'home', `${id} 的位置`);
    await g.act();
    await g.until(`放好 ${id}`, (x) => x.held === null);
    await sleep(250);
  }
  check(`${P.name} 10 件歸位`, (await g.state()).placed === 10);

  // ── 擦桌子與洗抹布 ──
  let s = await g.state();
  await g.approach(s.table, (x) => x.target === 'table', '飯桌');
  await g.act();
  await g.until('擦桌子鏡頭', (x) => x.mode === 'table' && !x.moving);
  await sleep(900); await shot('03-table-dusty'); await g.layout('擦桌子');
  let held = false, washes = 0, early = 0;
  const audit = async () => { const v = await g.state(); if (v.wiped && v.dustVisible > 0) early++; return v; };
  const release = async () => { if (held) { await g.up(); held = false; } };
  const wipeTo = async (x, z, ms = 7000) => {
    for (const t = Date.now(); Date.now() - t < ms;) {
      const v = await g.state();
      if (v.wiped || v.mode !== 'table') return;
      const p = await g.page.evaluate((a, b) => window.__game.tableScreen(a, b), x, z);
      const cx = Math.max(6, Math.min(P.w - 6, p.x)), cy = Math.max(6, Math.min(P.h - 6, p.y));
      if (held) await g.move(cx, cy, 1); else { await g.down(cx, cy); held = true; }
      await sleep(30);
      const at = (await g.state()).cloth;
      if (Math.hypot(at[0] - x, at[1] - z) < 0.025) return;
    }
  };
  const wash = async () => {
    await release(); await sleep(200);
    await g.tapButton('[data-act="wash"]');
    await g.until('洗的畫面', (v) => v.washStep === 1, 5000); await sleep(900);
    await g.down(P.w / 2, P.h / 2); await sleep(400); if (!washes) await shot('05-wash-press');
    await g.until('搓', (v) => v.washStep === 2, 6000); await g.up(); await sleep(150);
    await g.down(P.w / 2, P.h / 2);
    for (let i = 0; i < 60 && (await g.state()).washStep === 2; i++) { await g.move(P.w / 2 + (i % 2 ? 1 : -1) * P.w * 0.14, P.h / 2, 4); await sleep(30); if (i === 3 && !washes) await shot('06-wash-rub'); }
    await g.up(); await sleep(150);
    for (let n = 0; n < 6 && (await g.state()).washStep === 3; n++) {
      await g.down(P.w / 2, P.h / 2); await g.move(P.w / 2 + (n % 2 ? -1 : 1) * P.w * 0.3, P.h / 2, 12); if (!washes && n === 0) await shot('07-wash-wring'); await g.up(); await sleep(150);
    }
    await g.until('回到桌上', (v) => v.washStep === 0, 6000); await sleep(1000);
    washes++;
  };
  let row = 0;
  for (const z of [0.47, 0.6, 0.73, 0.86, 0.95]) {
    const [a, b] = row % 2 ? [-0.13, -1.07] : [-1.07, -0.13];
    for (const x of [a, (a + b) / 2, b]) { if ((await audit()).dirt >= 0.95) await wash(); await wipeTo(x, z); }
    if (row === 1) await shot('04-table-half');
    row++;
  }
  for (let k = 0; k < 80; k++) {
    let v = await audit();
    if (v.wiped || !v.remain?.[0]) break;
    if (v.dirt >= 0.95) { await wash(); v = await g.state(); }
    const spot = v.remain[0];
    if (!spot) break;
    await wipeTo(spot[0] - 0.05, spot[1]); await wipeTo(spot[0] + 0.05, spot[1]); await wipeTo(spot[0], spot[1]);
  }
  await release();
  s = await audit(); await shot('08-table-done');
  check(`${P.name} 桌子全部擦完才完成`, s.wiped && s.dustVisible === 0 && early === 0, `看得到灰 ${s.dustVisible}、洗 ${washes} 次`);
  await g.until('站起來', (x) => x.mode === 'walk' && !x.moving, 8000);

  // ── 按摩 ──
  s = await g.state();
  await g.approach(s.back, (x) => x.target === 'grandma', '阿嬤背後');
  await g.act();
  await g.until('按摩鏡頭', (x) => x.mode === 'massage' && !x.moving);
  await sleep(1000); await shot('09-massage-ready'); await g.layout('按摩');
  for (let n = 0; n < 5; n++) {
    await sleep(1600);
    s = await g.state();
    await g.down(s.massage.hint.x, s.massage.hint.y);
    await sleep(800); if (n < 3 || n === 4) await shot(`10-massage-${n + 1}`);
    await g.until(`第 ${n + 1} 處`, (v) => v.rounds > n, 8000);
    await g.up();
  }
  check(`${P.name} 按摩五處完成`, (await g.state()).massaged);
  await sleep(800);
  if (P.touch) await g.tapButton('[data-act="back"]'); else await g.tapButton('[data-act="back"]');
  await g.until('離開按摩', (x) => x.mode === 'walk' && !x.moving);
  await sleep(500);
  // 十件歸位、擦完、按完會跳出前後對比
  if ((await g.page.evaluate(() => window.__game.state().phase)) !== 'compare') await sleep(3500);
  await shot('11-compare');
  if ((await g.state()).phase === 'compare') {
    const close = await g.page.$('[data-act="keep"]');
    if (close) { const b = await close.boundingBox(); await g.tap(b.x + b.width / 2, b.y + b.height / 2); }
    await g.until('回到遊戲', (x) => x.phase === 'play' && !x.moving, 8000);
  }

  // ── 三輪車 ──
  await g.walk((x, z) => Math.hypot(x, z + 4.6) < 0.25, '出門');
  s = await g.until('三輪車', (v) => v.trike.ready, 9000);
  await g.approach(s.trikeSpot, (v) => v.target === 'trike', '三輪車');
  await g.act();
  await g.until('騎上', (v) => v.mode === 'ride' && !v.moving);
  await sleep(900); await shot('12-ride');
  const pedal = async (dx, dy, ms) => {
    if (P.touch) { const x = P.w * 0.18, y = P.h * 0.75; await g.down(x, y); await g.move(x + dx * 62, y - dy * 62, 3); await sleep(ms); await g.up(); }
    else { const keys = [dy > 0 ? 'KeyW' : dy < 0 ? 'KeyS' : null, dx < 0 ? 'KeyA' : dx > 0 ? 'KeyD' : null].filter(Boolean); for (const k of keys) await g.page.keyboard.down(k); await sleep(ms); for (const k of keys) await g.page.keyboard.up(k); }
    await sleep(150);
  };
  await pedal(0, 1, 900); await shot('13-ride-forward');
  await pedal(-1, 1, 700); await shot('14-ride-left');
  await pedal(1, 1, 900); await shot('15-ride-right');
  if (P.touch) await g.tapButton('[data-act="action"]'); else { await g.lock(); await g.page.keyboard.press('KeyE'); }
  await g.until('下車', (v) => v.mode === 'walk' && !v.moving, 6000);

  // ── 找一樣東西 ──
  await faceGrandma(g);
  if ((await g.state()).quest.stage === 'idle') await g.act();
  await g.until('阿嬤開口', (v) => v.quest.stage === 'asked', 12000);
  await fetchOne(P, g, { shotTag: '16-quest' });
  check(`${P.name} 找到一樣東西並交給阿嬤`, true);
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4193, strictPort: true }, logLevel: 'error' });
try { for (const P of PROFILES.filter((p) => !process.argv[2] || p.name === process.argv[2])) await play(P, 'http://127.0.0.1:4193/'); }
finally { server.httpServer.closeAllConnections?.(); await new Promise((r) => server.httpServer.close(r)); }
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
