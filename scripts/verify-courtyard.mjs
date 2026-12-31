#!/usr/bin/env node
// 三合院第一階段端到端驗證：正式建置、埠 4192。用法：npm run build && node scripts/verify-courtyard.mjs
// 遊戲在 ?test 時只提供唯讀的 state()；走路、操作一律送真的鍵盤、滑鼠或觸控事件。
// 1a：稻埕走動、門進出、阿嬤在簷廊、電視、放回原位、開車後走進正廳。
// 1b：三輪車（延後載入、騎乘、轉向、鈴鐺、撞牆、下車、亂騎）。
// 1c：幫阿嬤找東西（老花眼鏡、老照片、針線盒）。?quick 只縮短她下一次開口的等待。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/courtyard');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true },
  { name: 'landscape', w: 844, h: 390, dpr: 2, touch: true },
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

/** 門、簷廊阿嬤、電視、放回原位：三種尺寸各走一遍。 */
const tour = (P, base) => guard(P.name, P, base, async (g) => {
  await start(g, base);
  console.log(`INFO  ${P.name} 首載 ${(g.net.bytes / 1048576).toFixed(2)} MB`);
  check(`${P.name} 首載 <= 5.6 MB`, g.net.bytes <= 5.6 * 1048576, `${(g.net.bytes / 1048576).toFixed(2)} MB`);
  check(`${P.name} 電視模型不在首載`, !g.requests.some((u) => /tv\.glb/.test(u)));
  await enter(g);

  // 門：出得去、進得來
  let s = await g.state();
  check(`${P.name} 開場在屋內`, s.player.z > DOOR_Z);
  await g.walk((x, z) => Math.hypot(x, z - (DOOR_Z + 0.5)) < 0.12, '門內');
  await g.look(0, -0.1); await g.shot('1-door-inside');
  await g.walk((x, z) => Math.hypot(x, z - DOOR_Z) < 0.12, '門檻');
  await g.shot('2-door-threshold');
  await g.walk((x, z) => Math.hypot(x, z + 3) < 0.15, '簷廊');
  s = await g.state();
  check(`${P.name} 從正廳走得出去`, s.player.z < DOOR_Z - 1.2, `z=${s.player.z.toFixed(2)}`);
  await g.walk((x, z) => Math.hypot(x - 1.5, z + 8) < 0.2, '稻埕');
  await g.look(Math.PI, 0.05); await g.shot('3-house-front');
  await g.look(0, 0); await g.shot('4-yard-west');
  await g.look(Math.PI / 2, 0); await g.shot('5-yard-south');
  s = await g.state();
  check(`${P.name} 稻埕可走`, s.player.z < -7.5, `z=${s.player.z.toFixed(2)}`);
  // 外牆擋人：從屋外朝正廳外牆直走
  await g.walk((x, z) => Math.hypot(x - 1.9, z + 2.6) < 0.15, '外牆前');
  await g.look(Math.PI, -0.1); await g.walkOn(); await sleep(2200); await g.walkOff(); await sleep(200);
  s = await g.state();
  check(`${P.name} 外牆走不穿`, s.player.z < DOOR_Z && free(s, s.player, 0.2), `z=${s.player.z.toFixed(2)}`);
  await g.walk((x, z) => Math.hypot(x - 0.2, z - 1.6) < 0.15, '回屋中間');
  s = await g.state();
  check(`${P.name} 從外面走得回正廳`, s.player.z > 1, `z=${s.player.z.toFixed(2)}`);

  // 阿嬤在簷廊，背後按摩看得到稻埕
  check(`${P.name} 阿嬤移到門外簷廊`, s.back[2] < DOOR_Z - 0.3, `z=${s.back[2].toFixed(2)}`);
  await g.approach(s.back, (v) => v.target === 'grandma', '阿嬤背後');
  await g.shot('6-behind-grandma');
  await g.act();
  await g.until('按摩', (v) => v.mode === 'massage' && !v.moving);
  await sleep(600); await g.shot('7-massage');
  await g.tapButton('[data-act="back"]');
  await g.until('離開按摩', (v) => v.mode === 'walk' && !v.moving);
  check(`${P.name} 簷廊上可按摩並離開`, true);

  // 電視
  s = await g.state();
  await g.approach(s.tvSpot, (v) => v.target === 'tv', '電視');
  await g.until('電視模型', (v) => v.tvReady, 8000);
  const view = await g.state();
  check(`${P.name} 站在電視前看得到完整螢幕`, view.tvClear >= 0.99, `可見 ${(view.tvClear * 100).toFixed(0)}%`);
  const tip = await g.page.$eval('.prompt', (el) => el.getBoundingClientRect().top);
  check(`${P.name} 電視提示字在螢幕下方`, tip >= view.tvBottom, `提示 ${tip.toFixed(0)} / 螢幕下緣 ${view.tvBottom.toFixed(0)}`);
  const seen = [(await g.state()).tv];
  await g.shot('8-tv-0');
  for (let i = 1; i <= 4; i++) { await g.act(); await sleep(500); seen.push((await g.state()).tv); if (i < 4) await g.shot(`8-tv-${i}`); }
  check(`${P.name} 電視可開關切換`, seen.join() === '0,1,2,3,0', seen.join());
  check(`${P.name} 電視模型進遊戲後才載入`, g.requests.some((u) => /tv\.glb/.test(u)));

  // 放回原位
  s = await g.state();
  const bowl = s.items.find((i) => i.id === 'bowl');
  await g.approach(bowl.at, (v) => v.target === 'bowl', '碗');
  await g.act(); await g.until('拿起碗', (v) => v.held === 'bowl');
  await sleep(300); await g.shot('9-holding'); await g.layout('手上有東西');
  await g.walk((x, z) => Math.hypot(x - 0.2, z - 1.7) < 0.2, '走開');
  if (P.touch) await g.tapButton('[data-act="putback"]'); else { await g.lock(); await g.page.keyboard.press('KeyQ'); }
  await g.until('放回', (v) => v.held === null);
  await sleep(700);
  s = await g.state();
  const back = s.items.find((i) => i.id === 'bowl');
  check(`${P.name} 放回原位`, !back.placed && s.placed === 0 && Math.hypot(back.at[0] - bowl.at[0], back.at[1] - bowl.at[1], back.at[2] - bowl.at[2]) < 0.01);
  const plate = s.items.find((i) => i.id === 'plate');
  await g.approach(plate.at, (v) => v.target === 'plate', '盤');
  await g.act(); await g.until('改拿盤', (v) => v.held === 'plate');
  check(`${P.name} 放回後能拿別的`, true);
  await g.layout('屋內');
});

/** 騎乘的操作：桌機用鍵盤，手機用左下搖桿（y 正是往前，x 正是往右）。 */
function pedal(P, g) {
  let held = false;
  const keys = new Set();
  const set = async (x, y) => {
    if (!P.touch) {
      const want = new Set([y > 0 ? 'KeyW' : y < 0 ? 'KeyS' : null, x > 0 ? 'KeyD' : x < 0 ? 'KeyA' : null].filter(Boolean));
      for (const k of [...keys]) if (!want.has(k)) { await g.page.keyboard.up(k); keys.delete(k); }
      for (const k of want) if (!keys.has(k)) { await g.page.keyboard.down(k); keys.add(k); }
      return;
    }
    const cx = P.w * 0.18, cy = P.h * 0.75;
    if (!x && !y) { if (held) { held = false; await g.up(); } return; }
    if (!held) { held = true; await g.down(cx, cy); }
    await g.move(cx + x * 62, cy - y * 62, 2);
  };
  return async (x, y, ms) => { await set(x, y); await sleep(ms); await set(0, 0); await sleep(250); };
}
const inPorch = (t) => t.z > -3.5;
const inRect = (p, o, r) => p.x > o[0] - r && p.x < o[1] + r && p.z > o[2] - r && p.z < o[3] + r;

/** 三輪車：三種尺寸各騎一趟。 */
const ride = (P, base) => guard(`${P.name} 三輪車`, P, base, async (g) => {
  await start(g, base);
  check(`${P.name} 三輪車模型不在首載`, !g.requests.some((u) => /tricycle\.glb/.test(u)));
  await enter(g);
  await g.walk((x, z) => Math.hypot(x, z + 4.6) < 0.25, '出門');
  let s = await g.until('三輪車模型', (v) => v.trike.ready, 9000);
  check(`${P.name} 三輪車模型進遊戲後才載入`, g.requests.some((u) => /tricycle\.glb/.test(u)));
  await g.approach(s.trikeSpot, (v) => v.target === 'trike', '三輪車');
  await g.shot('13-trike-parked');
  await g.act();
  s = await g.until('騎上', (v) => v.mode === 'ride' && !v.moving);
  await sleep(500); s = await g.state();
  check(`${P.name} 騎上後視線降低`, s.camY > 1.0 && s.camY < 1.3, `眼高 ${s.camY.toFixed(2)}`);
  check(`${P.name} 騎乘時不顯示身體`, s.bodyVisible === false);
  await g.shot('14-riding'); await g.layout('騎乘');
  const go = pedal(P, g);
  const t0 = s.trike;
  await go(0, 1, 1600);
  s = await g.state();
  const fwd = Math.hypot(s.trike.x - t0.x, s.trike.z - t0.z);
  check(`${P.name} 往前騎會前進、輪子轉`, fwd > 1 && Math.abs(s.trike.wheel - t0.wheel) > 3, `${fwd.toFixed(2)} m`);
  const t1 = s.trike;
  await go(-1, 1, 900);
  await g.shot('15-turning');
  s = await g.state();
  check(`${P.name} 左轉車頭向左`, wrap(s.trike.yaw - t1.yaw) > 0.5, `轉了 ${(wrap(s.trike.yaw - t1.yaw) * 57.3).toFixed(0)} 度`);
  // 轉向時前叉要跟著偏
  if (!P.touch) { await g.page.keyboard.down('KeyA'); await sleep(500); const f = (await g.state()).trike.fork; await g.page.keyboard.up('KeyA'); check(`${P.name} 前叉跟著轉`, f > 0.2, f.toFixed(2)); }
  const t2 = (await g.state()).trike;
  await go(0, -1, 1200);
  s = await g.state();
  check(`${P.name} 可以倒退`, Math.hypot(s.trike.x - t2.x, s.trike.z - t2.z) > 0.4);
  const bells = s.bells;
  if (P.touch) await g.tapButton('[data-act="bell"]'); else await g.page.keyboard.press('KeyF');
  await sleep(200);
  check(`${P.name} 按得到鈴鐺`, (await g.state()).bells === bells + 1);
  await g.tapButton('[data-act="action"], [data-act="back"]');
  s = await g.until('下車', (v) => v.mode === 'walk' && !v.moving);
  check(`${P.name} 下車落在空地`, free(s, s.player, 0.23), JSON.stringify(s.player));
  const p0 = s.player;
  await g.walk((x, z) => Math.hypot(x, z + 4.6) < 0.25, '下車後走開');
  s = await g.state();
  check(`${P.name} 下車後走得動`, Math.hypot(s.player.x - p0.x, s.player.z - p0.z) > 0.2);
  await g.shot('16-dismounted'); await g.layout('下車後');
});

/** 固定亂數亂騎 90 秒，加上撞簷廊、牆邊下車。 */
const rideFuzz = (base) => guard('亂騎', PROFILES[2], base, async (g) => {
  const P = PROFILES[2];
  await start(g, base); await enter(g);
  await g.walk((x, z) => Math.hypot(x, z + 4.6) < 0.25, '出門');
  let s = await g.until('三輪車模型', (v) => v.trike.ready, 9000);
  await g.approach(s.trikeSpot, (v) => v.target === 'trike', '三輪車');
  await g.act();
  await g.until('騎上', (v) => v.mode === 'ride' && !v.moving);
  const go = pedal(P, g);
  let seed = 20261231;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let bad = 0, stops = 0, moved = 0, rode = 0, dis = 0, disOk = 0;
  const legal = (v) => !inPorch(v.trike) && v.trike.x > v.bounds[0] + 0.3 && v.trike.x < v.bounds[1] - 0.3 && v.trike.z > v.bounds[2] + 0.3 && !v.rideBlocks.some((o) => inRect(v.trike, o, 0.33));
  while (rode < 90000) {
    const y = rand() < 0.75 ? 1 : -1, x = [-1, 0, 0, 1][Math.floor(rand() * 4)], ms = 400 + rand() * 1800;
    await go(x, y, ms); rode += ms;
    s = await g.state();
    if (!legal(s)) bad++;
    if (rode > (stops + 1) * 15000) {
      stops++;
      for (const dy of [1, -1]) {
        const a = (await g.state()).trike; await go(0, dy, 800); const b = (await g.state()).trike;
        if (Math.hypot(b.x - a.x, b.z - a.z) > 0.2) { moved++; break; }
      }
      // 在停點下車再上車
      dis++;
      await g.act(); await sleep(1100);
      s = await g.state();
      if (s.mode === 'walk' && free(s, s.player, 0.23)) {
        disOk++;
        await g.approach(s.trikeSpot, (v) => v.target === 'trike', '再上車');
        await g.act(); await g.until('再騎上', (v) => v.mode === 'ride' && !v.moving);
      } else if (s.mode === 'ride') disOk++;       // 找不到空地就留在車上
    }
  }
  check('亂騎不出界、不穿牆與家具', bad === 0, `違規 ${bad} 次`);
  check('亂騎後每個停點都動得了', stops >= 6 && moved === stops, `${moved}／${stops}`);
  check('每次下車都在空地或留在車上', dis >= 6 && disOk === dis, `${disOk}／${dis}`);
  // 朝簷廊直衝
  for (let i = 0; i < 12; i++) { s = await g.state(); const err = wrap(Math.PI - s.trike.yaw); if (Math.abs(err) < 0.3) break; await go(err > 0 ? -1 : 1, 1, 500); }
  await go(0, 1, 6000);
  s = await g.state();
  check('騎不上簷廊', !inPorch(s.trike) && s.trike.z <= -3.75, `z=${s.trike.z.toFixed(2)}`);
  const w = s.trike; await go(0, -1, 900); s = await g.state();
  check('頂住後倒車出得來', Math.hypot(s.trike.x - w.x, s.trike.z - w.z) > 0.3);
});

/** 固定亂數亂走 90 秒：不穿牆、任意停點都走得動。 */
const wander = (base) => guard('亂走', PROFILES[2], base, async (g) => {
  await start(g, base); await enter(g);
  await g.walk((x, z) => Math.hypot(x, z + 4) < 0.2, '出門');
  await g.lock();
  let seed = 20261231;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let bad = 0, stops = 0, moved = 0, walked = 0, x = 720;
  while (walked < 90000) {
    const key = ['KeyW', 'KeyW', 'KeyW', 'KeyS', 'KeyA', 'KeyD'][Math.floor(rand() * 6)], ms = 300 + rand() * 1500;
    x += (rand() - 0.5) * 900; await g.page.mouse.move(x, 450);
    await g.page.keyboard.down(key); await sleep(ms); await g.page.keyboard.up(key); walked += ms;
    const s = await g.state();
    if (!free(s, s.player)) bad++;
    if (walked > (stops + 1) * 15000) {
      stops++;
      for (const k of ['KeyS', 'KeyW', 'KeyA', 'KeyD']) {
        const a = (await g.state()).player; await g.page.keyboard.down(k); await sleep(600); await g.page.keyboard.up(k); await sleep(200);
        const b = (await g.state()).player;
        if (Math.hypot(b.x - a.x, b.z - a.z) > 0.3) { moved++; break; }
      }
    }
  }
  check('亂走不穿牆與家具', bad === 0, `違規 ${bad} 次`);
  check('亂走後每個停點都走得動', stops >= 6 && moved === stops, `${moved}／${stops}`);
});

/** 開車後用走的進正廳，鏡頭不跳。 */
const arrive = (base) => guard('開車進屋', PROFILES[2], base, async (g) => {
  const P = PROFILES[2], { page, cdp } = g;
  // ── 操作：up 前進、down 煞車倒車、left、right ──
  const KEY = { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' };
  const held = new Map();
  let nextId = 1;
  const press = async (name) => {
    if (held.has(name)) return;
    if (!P.touch) { held.set(name, true); await page.keyboard.down(KEY[name]); return; }
    const el = await page.$(`[data-drive="${name}"]`);
    if (!el) return;
    const b = await el.boundingBox(), pt = { x: b.x + b.width / 2, y: b.y + b.height / 2, id: nextId++ };
    held.set(name, pt);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [...held.values()] });
  };
  const release = async (name) => {
    const pt = held.get(name);
    if (!pt) return;
    held.delete(name);
    if (!P.touch) await page.keyboard.up(KEY[name]);
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [pt] });
  };
  const set = async (want) => { for (const n of Object.keys(KEY)) if (want.includes(n)) await press(n); else await release(n); };
  const tapDrive = async (sel) => {
    const el = await page.waitForSelector(sel, { visible: true, timeout: 5000 }), b = await el.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (!P.touch) { await page.mouse.click(x, y); return; }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: nextId++ }] }); await sleep(30);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const drive = () => page.evaluate(() => window.__drive?.state() ?? null);
  const house = () => page.evaluate(() => window.__game?.state() ?? null);
  const open = async () => {
    held.clear();
    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('[data-act="drive"]', { visible: true, timeout: 15000 });
  };
  const startDrive = async () => {
    await tapDrive('[data-act="drive"]');
    await page.waitForFunction(() => window.__drive?.state().stage === 'road', { timeout: 8000 });
    // 每一幀檢查：有沒有跑出可走區域、鏡頭有沒有側傾
    await page.evaluate(`(() => { const inArea = ${inArea}; window.__watch = { out: 0, roll: 0, frames: 0 };
      const f = () => { const s = window.__drive?.state(); if (s && (s.stage === 'road' || s.stage === 'parked')) { window.__watch.frames++; if (!inArea(s)) window.__watch.out++; window.__watch.roll = Math.max(window.__watch.roll, Math.abs(s.roll)); } requestAnimationFrame(f); }; f(); })()`);
  };
  const watch = () => page.evaluate(() => window.__watch);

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
  await start(g, base);
  await startDrive();
  check('開到停車框並停好', await autopilot({}));
  await tapDrive('[data-act="engine-off"]');
  await page.waitForFunction(() => window.__drive?.state().stage === 'foot', { timeout: 5000 });
  await sleep(900); await g.shot('10-after-car');
  await page.evaluate(() => { window.__jump = { max: 0, last: null }; const f = () => { const c = window.__drive?.state().cam; if (c) { const j = window.__jump; if (j.last) j.max = Math.max(j.max, Math.hypot(c[0] - j.last[0], c[1] - j.last[1], c[2] - j.last[2])); j.last = c; } if (window.__game?.state().phase !== 'play') requestAnimationFrame(f); }; f(); });
  await set(['up']);
  await sleep(2500); await g.shot('11-walking-in');
  await page.waitForFunction(() => window.__game?.state().phase === 'play', { timeout: 30000 });
  await set([]);
  await sleep(600); await g.shot('12-arrived');
  const jump = await page.evaluate(() => window.__jump.max), s = await g.state();
  check('走進正廳過程鏡頭不跳動', jump < 0.25, `最大單幀位移 ${jump.toFixed(3)} m`);
  check('走進後人在正廳內', s.player.z > DOOR_Z, JSON.stringify(s.player));
});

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

/** 找東西：三種尺寸各走一輪，含三段提示與放回原位。 */
const hunt = (P, base) => guard(`${P.name} 找東西`, P, base, async (g) => {
  await g.page.goto(`${base}?test&quick`, { waitUntil: 'networkidle0' });
  await g.until('載入', (s) => s.ready, 20000);
  await enter(g);
  let s = await g.state();
  check(`${P.name} 開場還沒有要找的東西`, s.quest.stage === 'idle');
  await faceGrandma(g);
  if ((await g.state()).quest.stage === 'idle') await g.act();
  s = await g.until('開口', (v) => v.quest.stage === 'asked');
  check(`${P.name} 阿嬤開口`, s.quest.hint === 0 && !s.quest.glow && /幫阿嬤找/.test(await g.page.$eval('.quest', (el) => el.textContent)), s.quest.hud);
  await sleep(300); await g.shot('17-quest-asked'); await g.layout('找東西');
  await faceGrandma(g); await g.act(); await sleep(250);
  s = await g.state();
  check(`${P.name} 再問一次說在哪一間`, s.quest.hint === 1 && !s.quest.glow);
  await g.act(); await sleep(250);
  s = await g.state();
  check(`${P.name} 第三段提示後靠近會發亮`, s.quest.hint === 2);
  await g.approach(s.quest.at, (v) => v.target === 'quest', '發亮的東西');
  check(`${P.name} 靠近 2 公尺內發亮`, (await g.state()).quest.glow === true);
  await g.shot('18-glow');
  const r = await fetchOne(P, g, { shotTag: '19', putback: true });
  check(`${P.name} 交得回去、阿嬤伸手接`, r.reach > 0.5, `${r.item} reach=${r.reach.toFixed(2)}`);
  await g.until('說完往事', (v) => v.quest.stage === 'idle', 15000);
  check(`${P.name} 說完往事後回到等待`, true);
});

/** 連續 10 輪：不連續同一件、不卡住，每樣的每個藏處都走到。 */
const rounds = (base) => guard('連續十輪', PROFILES[2], base, async (g) => {
  const P = PROFILES[2];
  await g.page.goto(`${base}?test&quick`, { waitUntil: 'networkidle0' });
  await g.until('載入', (s) => s.ready, 20000);
  await enter(g);
  const got = [];
  for (let n = 0; n < 10; n++) {
    if ((await g.state()).quest.stage === 'idle') { await faceGrandma(g); if ((await g.state()).quest.stage === 'idle') await g.act(); }
    const coming = (await g.state()).quest.item, first = !got.some((x) => x.item === coming);
    got.push(await fetchOne(P, g, { shotTag: n < 3 || first ? `20-r${n}` : null }));
    await g.until('回到等待', (v) => v.quest.stage !== 'story', 15000);
  }
  const names = got.map((x) => x.item);
  check('10 輪都完成', got.length === 10, names.join());
  check('不連續找同一件', names.every((x, i) => !i || x !== names[i - 1]), names.join());
  const spots = new Set(got.map((x) => `${x.item}${x.spot}`));
  check('每樣的每個藏處都走到、拿到、交回', ['photo0', 'photo1', 'photo2', 'box0', 'box1', 'box2', 'glasses0'].every((k) => spots.has(k)), [...spots].sort().join());
});

/** 手上拿著家事物品時，找到的東西要提示先放下。 */
const busyHands = (base) => guard('手上有東西', PROFILES[2], base, async (g) => {
  await g.page.goto(`${base}?test&quick`, { waitUntil: 'networkidle0' });
  await g.until('載入', (s) => s.ready, 20000);
  await enter(g);
  await faceGrandma(g);
  if ((await g.state()).quest.stage === 'idle') await g.act();
  let s = await g.until('開口', (v) => v.quest.stage === 'asked' && v.quest.item !== 'glasses');
  const bowl = s.items.find((i) => i.id === 'bowl');
  await g.approach(bowl.at, (v) => v.target === 'bowl', '碗');
  await g.act(); await g.until('拿起碗', (v) => v.held === 'bowl');
  s = await g.state();
  await g.approach(s.quest.at, (v) => v.target === 'quest', '要找的東西');
  s = await g.state();
  check('拿著家事物品時提示手上先放下', /手上先放下/.test(s.prompt ?? ''), s.prompt);
  await g.act(); await sleep(250);
  s = await g.state();
  check('不會同時拿兩件', s.held === 'bowl' && s.quest.stage === 'asked');
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4192/', t0 = Date.now();
  await Promise.all(PROFILES.map((p) => tour(p, base)));
  await Promise.all([wander(base), arrive(base)]);
  await Promise.all(PROFILES.map((p) => ride(p, base)));
  await rideFuzz(base);
  await Promise.all(PROFILES.map((p) => hunt(p, base)));
  await Promise.all([rounds(base), busyHands(base)]);
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
