#!/usr/bin/env node
// 第一人稱版端到端驗證：正式建置、埠 4192、系統 Chrome。用法：npm run build && npm run verify:fp
// 遊戲在 ?test 時只提供唯讀的 window.__game.state()（位置與進度）；走路、看、拿、放、擦、按一律送真的鍵盤、滑鼠或觸控事件。
// console 警告不過濾：逐條原文列出，有任何一條該項就是 FAIL。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/fp');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true, order: ['massage', 'items', 'table'] },
  { name: 'landscape', w: 844, h: 390, dpr: 2, touch: true, order: ['items', 'table', 'massage'] },
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false, order: ['items', 'massage', 'table'] },
];
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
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
  const errors = [], warnings = [];
  try {
    const page = await br.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); if (m.type() === 'warn') warnings.push(m.text().slice(0, 300)); });
    page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    await page.setViewport({ width: P.w, height: P.h, deviceScaleFactor: P.dpr, isMobile: P.touch, hasTouch: P.touch, isLandscape: P.w > P.h });
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });
    const state = () => page.evaluate(() => window.__game?.state() ?? null);
    const until = async (what, pred, ms = 8000) => {
      const t0 = Date.now();
      for (;;) { const s = await state(); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`等不到 ${what} ${JSON.stringify(s && { mode: s.mode, held: s.held, target: s.target, prompt: s.prompt, placed: s.placed, clean: s.cleanRatio, rounds: s.rounds, player: s.player })}`); await sleep(50); }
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

    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await until('載入完成', (s) => s.ready, 15000);
    check(`${P.name} 首載 <= 15 MB`, bytes <= 15 * 1024 * 1024, `${(bytes / 1024 / 1024).toFixed(2)} MB`);
    await shot('00-title'); await layout('開始畫面');
    await tapButton('[data-act="start"]');
    await until('開始', (s) => s.phase === 'play' && !s.moving);
    await shot('01-start'); await layout('開場');

    // 走動、轉頭、碰撞
    let s = await state();
    const p0 = { ...s.player };
    await look(p0.yaw + 0.5, -0.1);
    check(`${P.name} 轉頭有效`, Math.abs(wrap((await state()).player.yaw - p0.yaw)) > 0.4);
    await look(Math.PI / 2, -0.1);   // 朝西牆直走
    await walkOn(); await sleep(3200); await walkOff(); await sleep(200);
    s = await state();
    const inObstacle = s.obstacles.some((o) => s.player.x > o[0] - 0.2 && s.player.x < o[1] + 0.2 && s.player.z > o[2] - 0.2 && s.player.z < o[3] + 0.2);
    check(`${P.name} 走動有效且不穿牆與家具`, Math.hypot(s.player.x - p0.x, s.player.z - p0.z) > 0.3 && s.player.x > s.bounds[0] + 0.2 && !inObstacle, JSON.stringify(s.player));
    await walk((x, z) => Math.hypot(x - 0.2, z - 1.6) < 0.15, '屋子中間');
    for (const [i, yaw] of [0, Math.PI / 2, Math.PI, -Math.PI / 2].entries()) { await look(yaw, 0); await shot(`02-dir-${['north', 'west', 'south', 'east'][i]}`); }

    // 桌上有東西時不能擦
    await approach(s.table, (v) => v.target === 'table' || v.target === 'plate' || v.target === 'bowl' || v.target === 'cracker-tin', '飯桌');
    const tableAim = [s.table[0] + 0.3, s.table[1], s.table[2] + 0.15];
    await aimAt(tableAim);
    s = await state();
    if (s.target === 'table') { await act(); const v = await state(); check(`${P.name} 桌上有物時不能擦`, v.mode === 'walk' && /收/.test(v.prompt ?? ''), v.prompt); }
    else check(`${P.name} 桌上有物時不能擦`, false, `對不到桌面，對到 ${s.target}`);

    const chores = {
      async items() {
        let first = true;
        const ids = (await state()).items.map((i) => i.id);
        for (const id of ids) {
          let v = await state();
          const it = v.items.find((i) => i.id === id);
          await approach(it.at, (x) => x.target === id, id);
          if (id === 'thermos') await shot('03-aim-item');
          await act();
          await until(`拿起 ${id}`, (x) => x.held === id);
          if (id === 'rice-cooker' || id === 'bowl' || id === 'fan') await shot(`04-holding-${id}`);
          if (first) {
            first = false;
            await look((await state()).player.yaw, 0.2); await act();
            v = await state();
            check(`${P.name} 放錯處仍在手上`, v.held === id && v.placed === 0 && /放不下/.test(v.prompt ?? ''), `${v.held} ${v.prompt}`);
            const other = v.items.find((i) => i.id !== id);
            await aimAt(other.at); await act();
            check(`${P.name} 一次只能拿一件`, (await state()).held === id);
          }
          await approach(it.home, (x) => x.target === 'home', `${id} 的位置`);
          if (id === 'rice-cooker' || id === 'thermos') await shot(`05-home-${id}`);
          await act();
          await until(`放好 ${id}`, (x) => x.held === null && x.items.find((i) => i.id === id).placed);
          await sleep(350);
        }
        check(`${P.name} 10 件歸位完成`, (await state()).placed === 10);
        await walk((x, z) => Math.hypot(x - 0.2, z - 1.6) < 0.15, '屋子中間');
        await look(0.5, -0.35); await shot('06-items-done');
      },
      async table() {
        let v = await state();
        await approach(v.table, (x) => x.target === 'table', '飯桌');
        await act();
        v = await until('擦桌子鏡頭', (x) => x.mode === 'table' && !x.moving);
        await shot('07-table-dusty'); await layout('擦桌子');
        /** 把抹布拖到桌上某點：目標在畫面外就按在畫面邊，讓鏡頭跟過去。 */
        let held = false;
        const wipeTo = async (x, z, ms = 7000) => {
          for (const t = Date.now(); Date.now() - t < ms;) {
            const s = await state();
            if (s.wiped || s.mode !== 'table') return;
            const p = await page.evaluate((a, b) => window.__game.tableScreen(a, b), x, z);
            const cx = Math.max(6, Math.min(P.w - 6, p.x)), cy = Math.max(6, Math.min(P.h - 6, p.y));
            if (held) await move(cx, cy, 1); else { await down(cx, cy); held = true; }
            await sleep(30);
            const c = (await state()).cloth;
            if (Math.hypot(c[0] - x, c[1] - z) < 0.025) return;
          }
        };
        // 只擦一道
        await wipeTo(-0.45, 0.72); await wipeTo(-0.75, 0.72); await up(); held = false; await sleep(200);
        v = await state();
        check(`${P.name} 只擦一道不算完成`, !v.wiped && v.cleanRatio > 0.05 && v.cleanRatio < 0.7, `clean=${v.cleanRatio.toFixed(2)}`);
        await shot('08-table-wiping');
        // 一列一列來回，最後收拾殘灰；過程中看得到灰就不能算完成
        let early = 0;
        const audit = async () => { const s = await state(); if (s.wiped && s.dustVisible > 0) early++; return s; };
        for (const [k, z] of [0.47, 0.6, 0.73, 0.86, 0.95].entries()) {
          const [a, b] = k % 2 ? [-0.13, -1.07] : [-1.07, -0.13];
          await wipeTo(a, z); await audit(); await wipeTo(b, z); await audit();
        }
        for (let k = 0; k < 80; k++) {
          const s = await audit(), spot = s.remain?.[0];
          if (s.wiped || !spot) break;
          await wipeTo(spot[0] - 0.05, spot[1]); await wipeTo(spot[0] + 0.05, spot[1]); await wipeTo(spot[0], spot[1]);
        }
        if (held) { await up(); held = false; }
        const end = await audit();
        check(`${P.name} 看得到灰不算完成`, early === 0, `${early} 次`);
        check(`${P.name} 全部擦完才完成`, end.wiped && end.dustVisible === 0, `看得到灰 ${end.dustVisible}`);
        await until('擦完', (x) => x.wiped, 3000);
        await sleep(300); await shot('09-table-clean');
        check(`${P.name} 桌子擦完`, true);
        await until('站起來', (x) => x.mode === 'walk' && !x.moving || x.compare, 8000);
      },
      async massage() {
        let v = await state();
        await approach(v.back, (x) => x.target === 'grandma', '阿嬤背後');
        await shot('10-behind-grandma');
        await act();
        v = await until('按摩鏡頭', (x) => x.mode === 'massage' && !x.moving);
        await sleep(600); await shot('11-massage-start'); await layout('按摩');
        v = await state();
        const { off, hint } = v.massage;
        await down(off.x, off.y); await sleep(200);
        const h0 = (await state()).massage.hand;
        await move(off.x + 30, off.y - 20, 8); await sleep(300);
        const h1 = (await state()).massage.hand;
        check(`${P.name} 手跟著指標`, Math.hypot(h1.x - h0.x, h1.y - h0.y) > 12, `${Math.hypot(h1.x - h0.x, h1.y - h0.y).toFixed(0)}px`);
        await move(off.x, off.y, 6); await sleep(2000);
        check(`${P.name} 揉區外不換句`, (await state()).rounds === 0);
        await up(); await sleep(200);
        await down(hint.x, hint.y); await sleep(850); await up(); await sleep(250);
        const mid = await state();
        check(`${P.name} 分兩次按可累積（第一次未滿）`, mid.rounds === 0);
        await down(hint.x, hint.y); await sleep(950); await shot('12-massage-press'); await up();
        await until('累積滿換句', (x) => x.rounds === 1, 2000);
        check(`${P.name} 分兩次按可累積`, true);
        for (let n = 1; n < 5; n++) {
          await sleep(1500);
          v = await state();
          await down(v.massage.hint.x, v.massage.hint.y);
          await until(`第 ${n + 1} 句`, (x) => x.rounds > n, 6000);
          if (n === 4) await shot('13-massage-last');
          await up();
        }
        await until('按摩完成', (x) => x.massaged, 3000);
        await sleep(1800);
        v = await state();
        check(`${P.name} 按摩 5 句完成且不強迫離開`, v.mode === 'massage');
        const before = v.massage.hand;
        await down(off.x - 25, off.y - 30); await sleep(400);
        const after = (await state()).massage.hand;
        await up();
        check(`${P.name} 完成後仍可按`, Math.hypot(after.x - before.x, after.y - before.y) > 8);
        await tapButton('[data-act="back"]');
        await until('離開按摩', (x) => x.mode === 'walk' && !x.moving);
      },
    };
    for (const c of P.order) await chores[c]();

    await until('前後對比', (x) => x.compare, 10000);
    await page.waitForSelector('[data-act="keep"]', { visible: true });
    await sleep(2200); await shot('14-compare-left'); await layout('對比');
    const imgs = () => page.$$eval('.compare img', (els) => els.map((e) => e.src));
    const left = await imgs();
    await tapButton('[data-act="view-1"]'); await sleep(2200); await shot('15-compare-right');
    const right = await imgs();
    check(`${P.name} 兩個機位各有前後兩張`, left.length === 2 && right.length === 2 && new Set([...left, ...right]).size === 4 && [...left, ...right].every((u) => u.length > 5000));
    await tapButton('[data-act="keep"]');
    await until('繼續玩', (x) => x.phase === 'play' && !x.compare);
    await tapButton('[data-act="again"]');
    s = await until('重新開始', (x) => x.placed === 0 && !x.wiped && !x.massaged && x.mode === 'walk');
    check(`${P.name} 再整理一次會重置`, s.cleanRatio < 0.01 && s.held === null && s.rounds === 0);
    await sleep(600); await shot('16-again'); await layout('重來');
    check(`${P.name} console 錯誤與失敗請求為 0`, errors.length === 0, errors.slice(0, 4).join(' | '));
  } catch (e) {
    check(`${P.name} 流程跑完`, false, e.message);
    if (errors.length) console.log(`      ${P.name} 錯誤：${errors.slice(0, 4).join(' | ')}`);
  } finally {
    for (const w of new Set(warnings)) console.log(`WARN  ${P.name}  ${w}`);
    check(`${P.name} console 警告為 0`, warnings.length === 0, `${warnings.length} 條`);
    await br.close();
  }
}

async function meta(base) {
  const seen = { title: [], desc: [] };
  for (const file of ['', 'licenses.html']) {
    const res = await fetch(base + file), html = await res.text(), tag = file || 'index.html';
    const title = html.match(/<title>([^<]+)<\/title>/)?.[1], desc = html.match(/<meta name="description" content="([^"]+)"/)?.[1];
    const og = ['og:title', 'og:description', 'og:type', 'og:url'].filter((p) => !new RegExp(`property="${p}" content="[^"%]+"`).test(html));
    const h1 = (html.match(/<h1[\s>]/g) ?? []).length, sem = ['header', 'nav', 'main', 'footer'].filter((t) => !new RegExp(`<${t}[\\s>]`).test(html));
    check(`${tag} title/description/OG`, res.ok && !!title && !!desc && og.length === 0, og.join(','));
    check(`${tag} h1 唯一、語意標籤齊全`, h1 === 1 && sem.length === 0, `h1=${h1} 缺=${sem.join(',')}`);
    check(`${tag} 分級標示`, html.includes('普遍級'));
    seen.title.push(title); seen.desc.push(desc);
  }
  check('兩頁 title 與 description 不重複', new Set(seen.title).size === 2 && new Set(seen.desc).size === 2);
  for (const f of ['favicon.svg', 'robots.txt', 'sitemap.xml']) {
    const res = await fetch(base + f), body = await res.text();
    check(`${f} 回 200`, res.ok && !body.includes('<div id="root">'));
  }
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4192/', t0 = Date.now();
  await meta(base);
  await Promise.all(PROFILES.filter((p) => !only || p.name === only).map((p) => run(p, base)));
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
