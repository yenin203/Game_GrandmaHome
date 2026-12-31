#!/usr/bin/env node
// 廚房與阿嬤房間端到端驗證：正式建置、埠 4192。用法：npm run build && node scripts/verify-rooms.mjs
// 走路、操作一律送真的鍵盤、滑鼠或觸控事件；遊戲在 ?test 時只提供唯讀的 state()。走路輔助沿用 verify-courtyard.mjs。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/rooms');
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


// 首載上限：改動前本腳本量到的值（桌面 5.11 MB、直拿 4.91 MB）加 30 KB 程式。
const PROFILES = [
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false, firstMB: 5.14, calls: 100 },
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true, firstMB: 4.94, calls: 80 },
];
const ROOMS = {
  kitchen: { rect: [9.6, 14.1, -7.55, -3.95], outside: [8.3, -5.75], inside: [10.5, -5.75], center: [11.6, -5.75], yardView: [6.6, -5.75],
    walls: [['爐台牆', [11.8, -5.2], [1, 0]], ['菜櫥牆', [11.6, -6.0], [0, -1]], ['流理台牆', [10.3, -5.4], [0, 1]], ['門邊牆', [10.6, -4.5], [-1, 0]]], files: /kitchen(-props)?\.glb/ },
  bedroom: { rect: [2.35, 6.35, -1.3, 2.9], outside: [4.35, -2.7], inside: [4.35, -0.5], center: [4.3, 0.4], yardView: [4.35, -4.8],
    walls: [['左牆', [3.6, 0.75], [-1, 0]], ['右牆', [5.0, 0.4], [1, 0]], ['後牆', [3.35, 0.9], [0, 1]], ['門邊牆', [5.6, 0.2], [0, -1]]], files: /bedroom\.glb|radio\.glb|slippers\.glb/ },
};
const USE = { kitchen: [['stove', '瓦斯爐'], ['faucet', '水龍頭'], ['cupboard', '菜櫥門']], bedroom: [['wardrobe', '衣櫃門'], ['radio', '收音機']] };
const NEW = ['琺瑯杯', '收音機', '紅拖鞋'];
const inside = (p, r, m = 0) => p.x > r[0] + m && p.x < r[1] - m && p.z > r[2] + m && p.z < r[3] - m;

const tour = (P, base) => guard(P.name, P, base, async (g) => {
  let peak = 0;
  const calls = async () => { const c = (await g.state()).calls ?? 9999; peak = Math.max(peak, c); return c; };
  await g.page.goto(`${base}?test&quick`, { waitUntil: 'networkidle0' });
  await g.until('載入', (s) => s.ready, 20000);
  const roomFiles = () => g.requests.filter((u) => /kitchen|bedroom|radio\.glb|slippers\.glb|enamel-mug/.test(u));
  console.log(`INFO  ${P.name} 首載 ${(g.net.bytes / 1048576).toFixed(3)} MB`);
  check(`${P.name} 首載不增加`, g.net.bytes <= P.firstMB * 1048576, `${(g.net.bytes / 1048576).toFixed(2)} MB`);
  check(`${P.name} 房間檔案不在首載`, roomFiles().length === 0, roomFiles().join());
  await enter(g);
  const at = (x, z, r = 0.2) => g.walk((a, b) => Math.hypot(a - x, b - z) < r, `${x},${z}`);
  const face = async (dx, dz) => g.look(Math.atan2(-dx, -dz), -0.12);
  const push = async (key, ms) => {
    if (key === 'W') { await g.walkOn(); await sleep(ms); await g.walkOff(); }
    else if (!P.touch) { await g.page.keyboard.down('KeyS'); await sleep(ms); await g.page.keyboard.up('KeyS'); }
    else { const x = P.w * 0.18, y = P.h * 0.75; await g.down(x, y); await g.move(x, y + 62, 3); await sleep(ms); await g.up(); }
    await sleep(250);
  };
  await at(0, -3.2);

  for (const [kind, R] of Object.entries(ROOMS)) {
    await at(...R.yardView);
    await face(R.inside[0] - R.yardView[0], R.inside[1] - R.yardView[1]);
    await g.until(`${kind} 顯示`, (s) => s.rooms?.[kind]?.shown, 12000);
    await sleep(400); await calls(); await g.shot(`${kind}-1-from-yard`);
    check(`${P.name} ${kind} 走近才載入`, g.requests.some((u) => R.files.test(u)));
    await at(...R.outside); await face(R.inside[0] - R.outside[0], R.inside[1] - R.outside[1]); await calls(); await g.shot(`${kind}-2-door`);
    await at(...R.inside);
    check(`${P.name} ${kind} 走得進去`, inside((await g.state()).player, R.rect));
    await at(...R.center); await face(R.center[0] - R.inside[0], R.center[1] - R.inside[1]); await calls(); await g.shot(`${kind}-3-inside`);
    for (const [name, from, dir] of R.walls) {
      await at(...from); await face(...dir); await push('W', 2600);
      let s = await g.state();
      check(`${P.name} ${kind} ${name}撞不穿`, inside(s.player, R.rect, 0.2) && free(s, s.player, 0.23), JSON.stringify(s.player));
      const p = s.player; await push('S', 700); s = await g.state();
      check(`${P.name} ${kind} ${name}退得出來`, Math.hypot(s.player.x - p.x, s.player.z - p.z) > 0.25);
    }
    for (const [id, label] of USE[kind]) {
      await at(...R.center);
      let s = await g.state();
      await g.approach(s.rooms.spots[id], (v) => v.target === id, label);
      const before = (await g.state()).rooms.on[id];
      await g.act(); await sleep(900);
      s = await g.state();
      check(`${P.name} ${label}有反應`, before === false && s.rooms.on[id] === true);
      await calls(); await g.shot(`${kind}-4-${id}`);
      const p = s.player; await push('S', 700); s = await g.state();
      check(`${P.name} ${label}打開後人走得動`, Math.hypot(s.player.x - p.x, s.player.z - p.z) > 0.25, JSON.stringify(s.player));
      await g.approach(s.rooms.spots[id], (v) => v.target === id, `${label}再一次`);
      await g.act(); await sleep(900);
      check(`${P.name} ${label}關得回去`, (await g.state()).rooms.on[id] === false);
    }
    await at(...R.inside); await at(...R.outside);
    check(`${P.name} ${kind} 走得出來`, !inside((await g.state()).player, R.rect));
  }

  // 三樣新東西
  const got = new Set();
  for (let round = 0; round < 8 && got.size < 3; round++) {
    let s = await g.state();
    const faceGrandma = async () => { const v = await g.state(); await g.approach(v.back, (t) => t.target === 'grandma', '阿嬤'); };
    if (s.quest.stage === 'idle') { await faceGrandma(); await sleep(1200); if ((await g.state()).quest.stage === 'idle') await g.act(); }
    s = await g.until('開口', (v) => v.quest.stage === 'asked', 12000);
    const name = s.quest.hud, item = s.quest.item;
    if (item === 'glasses') { await g.aimAt(s.quest.at); await g.until('眼鏡', (v) => v.target === 'glasses', 2500); await g.act(); }
    else {
      await g.approach(s.quest.at, (v) => v.target === 'quest', `${name} 藏處`);
      if (NEW.includes(name)) await g.shot(`quest-${item}-1-found`);
      await g.act(); await g.until('拿到', (v) => v.quest.stage === 'held');
      await faceGrandma(); await g.act();
    }
    await g.until('接過去', (v) => v.quest.stage === 'story', 4000);
    if (NEW.includes(name)) { await sleep(1500); await g.shot(`quest-${item}-2-given`); got.add(name); check(`${P.name} ${name}找得到也交得出去`, true); }
    await g.until('說完', (v) => v.quest.stage === 'idle', 15000);
  }
  check(`${P.name} 三樣新東西都交過`, got.size === 3, [...got].join());
  console.log(`INFO  ${P.name} draw call 最多 ${peak}`);
  check(`${P.name} draw call <= ${P.calls}`, peak <= P.calls, String(peak));
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  for (const P of PROFILES) await tour(P, 'http://127.0.0.1:4192/');
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
