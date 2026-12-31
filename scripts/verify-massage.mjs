#!/usr/bin/env node
// 按摩視角端到端驗證：正式建置、埠 4192。用法：npm run build && node scripts/verify-massage.mjs
// 遊戲在 ?test 時只提供唯讀的 window.__game.state()；走路、按壓一律送真的鍵盤、滑鼠或觸控事件。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/massage');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true },
  { name: 'landscape', w: 844, h: 390, dpr: 2, touch: true },
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false },
  { name: 'reduced', w: 1440, h: 900, dpr: 1, touch: false, reduced: true },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const EYE = 1.5, CELL = 0.1, BODY = 0.26;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };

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

async function run(P, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const errors = [];
  try {
    const page = await br.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    await page.setViewport({ width: P.w, height: P.h, deviceScaleFactor: P.dpr, isMobile: P.touch, hasTouch: P.touch, isLandscape: P.w > P.h });
    if (P.reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    const cdp = await page.createCDPSession();
    const state = () => page.evaluate(() => window.__game?.state() ?? null);
    const until = async (what, pred, ms = 8000) => {
      const t0 = Date.now();
      for (;;) { const s = await state(); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`等不到 ${what} ${JSON.stringify(s && { mode: s.mode, target: s.target, rounds: s.rounds, progress: s.massage?.progress, player: s.player })}`); await sleep(50); }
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

    const ring = () => page.evaluate(() => {
      const el = document.getElementById('knead');
      if (!el) return null;
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, visible: r.width > 0 && cs.visibility !== 'hidden' && +cs.opacity > 0.3, fill: parseFloat(el.style.getPropertyValue('--fill')) || 0, style: el.getAttribute('style'), pop: el.classList.contains('pop') };
    });
    const swing = (rows) => Math.max(...rows[0].map((_, i) => Math.max(...rows.map((r) => r[i])) - Math.min(...rows.map((r) => r[i]))));

    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await until('載入完成', (s) => s.ready, 20000);
    await tapButton('[data-act="start"]');
    await until('開始', (s) => s.phase === 'play' && !s.moving);
    let s = await state();
    await approach(s.back, (x) => x.target === 'grandma', '阿嬤背後');
    await act();
    s = await until('按摩鏡頭', (x) => x.mode === 'massage' && !x.moving);
    await sleep(900);

    // 還沒按：靜態圈圈
    const r0 = await ring(); await sleep(700); const r1 = await ring();
    s = await state();
    check(`${P.name} 按之前目標位置有靜止的圈圈`, !!r0 && r0.visible && r0.style === r1.style && Math.hypot(r0.x - s.massage.hint.x, r0.y - s.massage.hint.y) < 6 && s.massage.progress === 0, r0 ? `${r0.x.toFixed(0)},${r0.y.toFixed(0)}` : '沒有圈圈');
    await shot('1-ready');

    // 按錯位置 3 秒：不填滿、手指不動
    const { off, hint } = s.massage;
    await down(off.x, off.y); await sleep(600);
    const wrong = [];
    for (let i = 0; i < 24; i++) { await sleep(100); const v = await state(), g = await ring(); wrong.push({ p: v.massage.progress, f: v.massage.fingers, rounds: v.rounds, fill: g.fill, pop: g.pop }); }
    await up();
    check(`${P.name} 按錯位置 3 秒進度為 0`, wrong.every((w) => w.p === 0 && w.fill === 0 && w.rounds === 0 && !w.pop), `最大進度 ${Math.max(...wrong.map((w) => w.p))}`);
    const still = swing(wrong.map((w) => w.f));
    check(`${P.name} 按錯位置手指不動`, wrong[0].f.length >= 20 && still < 1.5, `關節 ${wrong[0].f.length} 個，最大變化 ${still.toFixed(1)} 度`);

    // 按對位置：手指有可見幅度、外圈填滿後才換下一處
    await sleep(300);
    await down(hint.x, hint.y);
    const right = [];
    let t0 = Date.now(), peak = 0, early = false, frames = 0;
    for (;;) {
      const v = await state();
      if (v.rounds > 0) { early = peak < 0.9; break; }
      peak = Math.max(peak, v.massage.progress);
      right.push({ p: v.massage.progress, f: v.massage.fingers });
      if (Date.now() - t0 > 250 + frames * 150 && frames < 6) { await page.screenshot({ path: path.join(shots, `${P.name}-knead-${frames}.png`) }); frames++; }
      if (Date.now() - t0 > 8000) break;
      await sleep(30);
    }
    const popped = (await ring()).pop;
    await up();
    const moved = right.length ? swing(right.filter((r) => r.p > 0.25).map((r) => r.f)) : 0, need = P.reduced ? 3 : 15;
    check(`${P.name} 按對位置手指有揉的動作`, moved >= need, `最大變化 ${moved.toFixed(1)} 度（至少 ${need}）`);
    if (P.reduced) check(`${P.name} 減少動態時幅度較小`, moved < 14, `${moved.toFixed(1)} 度`);
    check(`${P.name} 外圈填滿後才換下一處`, !early && (await state()).rounds === 1 && right.some((r) => r.p > 0.3 && r.p < 0.7), `換句前最大進度 ${peak.toFixed(2)}`);
    check(`${P.name} 填滿有完成動畫`, popped);

    // 放開不再增加
    await sleep(1600);
    s = await state();
    await down(s.massage.hint.x, s.massage.hint.y); await sleep(600); await up(); await sleep(150);
    const half = (await state()).massage.progress; await sleep(800);
    const later = (await state()).massage.progress;
    check(`${P.name} 放開後停止填滿`, half > 0.1 && later <= half + 0.001, `${half.toFixed(2)} -> ${later.toFixed(2)}`);

    for (let n = 1; n < 5; n++) {
      await sleep(1500);
      s = await state();
      await down(s.massage.hint.x, s.massage.hint.y);
      let top = 0;
      for (const t1 = Date.now(); Date.now() - t1 < 7000;) { const v = await state(); if (v.rounds > n) break; top = Math.max(top, v.massage.progress); await sleep(30); }
      await up();
      check(`${P.name} 第 ${n + 1} 處填滿後換下一處`, (await state()).rounds === n + 1 && top >= 0.9, `最大進度 ${top.toFixed(2)}`);
    }

    // 各部位截圖（全部做完後可以自由按）
    await sleep(2500);
    s = await state();
    const spots = [['2-upper-left', 'upperL'], ['3-upper-right', 'upperR'], ['4-middle', 'middle'], ['5-waist-left', 'waistL'], ['6-waist-right', 'waistR']];
    for (const [tag, key] of spots) {
      const p = s.massage.points[key];
      await down(p.x, p.y); await sleep(700);
      const v = await state();
      await shot(tag);
      const hit = await page.evaluate((hands) => [...document.querySelectorAll('.hint, .drive-hint, .bubble')].filter((el) => { const r = el.getBoundingClientRect(); return hands.some((h) => h.x > r.left && h.x < r.right && h.y > r.top && h.y < r.bottom); }).map((el) => el.className), v.massage.hands);
      check(`${P.name} ${key} 兩手在畫面內且沒被文字蓋住`, hit.length === 0 && v.massage.hands.length === 2 && v.massage.hands.every((h) => h.x > 0 && h.x < P.w && h.y > 0 && h.y < P.h), `${v.massage.hands.map((h) => `${h.x.toFixed(0)},${h.y.toFixed(0)}`).join(' / ')} ${hit.join(',')}`);
      await up(); await sleep(200);
    }
    await tapButton('[data-act="back"]');
    await until('離開按摩', (x) => x.mode === 'walk' && !x.moving);
    check(`${P.name} 可以離開按摩`, (await ring()) === null);
    check(`${P.name} 無錯誤與失敗請求`, errors.length === 0, errors.slice(0, 4).join(' | '));
  } catch (e) {
    check(`${P.name} 流程跑完`, false, e.message.slice(0, 300));
    if (errors.length) console.log(`      ${P.name} 錯誤：${errors.slice(0, 4).join(' | ')}`);
  } finally {
    await br.close();
  }
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const t0 = Date.now();
  await Promise.all(PROFILES.map((p) => run(p, 'http://127.0.0.1:4192/')));
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
