#!/usr/bin/env node
// 開車開場（灰盒版）端到端驗證：正式建置、埠 4192。用法：npm run build && node scripts/verify-drive.mjs
// 遊戲在 ?test 時只提供唯讀的 window.__drive.state()（車子、可走區域、路線）；開車一律送真的鍵盤或觸控事件。
import path from 'node:path';
import { mkdirSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/drive');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true },
  { name: 'landscape', w: 844, h: 390, dpr: 2, touch: true },
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };

/** 車子中心是否在可走區域（道路帶加稻埕）內，容許 2 公分。 */
const inArea = `(s) => {
  const [x0, x1, z0, z1] = s.area.yard;
  if (s.x >= x0 - .02 && s.x <= x1 + .02 && s.z >= z0 - .02 && s.z <= z1 + .02) return true;
  return s.area.roads.some((r) => r.some((b, i) => { if (!i) return false; const a = r[i - 1], dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((s.x - a[0]) * dx + (s.z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(s.x - a[0] - dx * t, s.z - a[1] - dz * t) <= s.area.half + .02; }));
}`;

async function session(P, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const page = await br.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
  page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.setViewport({ width: P.w, height: P.h, deviceScaleFactor: P.dpr, isMobile: P.touch, hasTouch: P.touch, isLandscape: P.w > P.h });
  const cdp = await page.createCDPSession();
  await cdp.send('Network.enable');
  const net = { bytes: 0 };
  cdp.on('Network.loadingFinished', (e) => { net.bytes += e.encodedDataLength; });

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
  const tapButton = async (sel) => {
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
    await tapButton('[data-act="drive"]');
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
  /** 放開所有按鍵等車停，再看前進或倒車能不能動。 */
  const canMove = async () => {
    await set([]); await sleep(4200);
    for (const dir of ['up', 'down']) {
      const a = await drive(); await set([dir]); await sleep(1300); await set([]); const b = await drive();
      if (Math.hypot(b.x - a.x, b.z - a.z) > 0.3) return true;
      await sleep(1800);
    }
    return false;
  };
  return { br, page, errors, net, drive, house, set, tapButton, open, startDrive, watch, autopilot, canMove };
}

const layout = async (g, name) => {
  const bad = await g.page.evaluate(() => {
    const out = [], d = document.documentElement;
    if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push('scroll');
    for (const el of document.querySelectorAll('button, a, h1, h2, .hint, .drive-hint, .bubble')) {
      const r = el.getBoundingClientRect();
      if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
      if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${el.tagName}.${el.className} 出界`);
    }
    return out;
  });
  check(`${name} 版面不出界`, bad.length === 0, bad.join(', '));
};
const guard = async (name, P, base, body) => {
  const g = await session(P, base);
  try { await g.open(); await body(g); check(`${name} 無錯誤與失敗請求`, g.errors.length === 0, g.errors.slice(0, 3).join(' | ')); }
  catch (e) { check(`${name} 流程跑完`, false, `${e.message.slice(0, 200)} ${JSON.stringify(await g.drive().then((s) => s && { stage: s.stage, x: s.x, z: s.z, v: s.v, yaw: s.yaw }).catch(() => null))}`); }
  finally { await g.br.close(); }
};
const watched = async (g, name) => {
  const w = await g.watch();
  check(`${name} 全程在可走區域內`, w.out === 0 && w.frames > 30, `出界 ${w.out}／${w.frames} 幀`);
  check(`${name} 鏡頭不側傾`, w.roll < 1e-6, `roll 最大 ${w.roll}`);
};

/** 1、5、6：三種尺寸完整開一趟。 */
const fullTrip = (P, base) => guard(P.name, P, base, async (g) => {
  const shot = async (tag) => { await g.page.screenshot({ path: path.join(shots, `${P.name}-${tag}.png`) }); };
  console.log(`INFO  ${P.name} 首載 ${(g.net.bytes / 1048576).toFixed(2)} MB`);
  check(`${P.name} 首載 <= 15 MB`, g.net.bytes <= 15 * 1048576);
  await shot('0-title'); await layout(g, `${P.name} 開始畫面`);
  const t0 = Date.now();
  await g.startDrive(); await sleep(400); await shot('1-car'); await layout(g, `${P.name} 車內`);
  check(`${P.name} 開到停車框並停好`, await g.autopilot({ onShot: shot }));
  const driven = (Date.now() - t0) / 1000;
  await shot('6-parked'); await layout(g, `${P.name} 停好`);
  await watched(g, P.name);
  await g.tapButton('[data-act="engine-off"]');
  await g.page.waitForFunction(() => window.__drive?.state().stage === 'foot', { timeout: 5000 });
  await sleep(500); await shot('7-foot'); await layout(g, `${P.name} 下車`);
  await g.set(['up']);
  await g.page.waitForFunction(() => window.__game?.state().phase === 'play', { timeout: 20000 });
  await g.set([]);
  const total = (Date.now() - t0) / 1000;
  await sleep(900); await shot('8-inside');
  const h = await g.house();
  check(`${P.name} 下車走到門口後進屋`, h.mode === 'walk' && Math.abs(h.player.x - 0.55) < 0.1 && Math.abs(h.player.z - 2) < 0.1, JSON.stringify(h.player));
  console.log(`INFO  ${P.name} 開到停好 ${driven.toFixed(1)} 秒，含下車走到進屋 ${total.toFixed(1)} 秒`);
});

/** 2：固定亂數亂開 90 秒，每 15 秒停下來確認還動得了。 */
const fuzz = (base) => guard('亂開', PROFILES[2], base, async (g) => {
  await g.startDrive();
  let seed = 20261231;
  const rand = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let moved = 0, stops = 0, driving = 0;
  const t0 = Date.now();
  while (driving < 90000) {
    const want = [];
    const a = rand(), b = rand();
    if (a < 0.62) want.push('up'); else if (a < 0.85) want.push('down');
    if (b < 0.33) want.push('left'); else if (b < 0.66) want.push('right');
    const ms = 200 + rand() * 1600;
    await g.set(want); await sleep(ms); driving += ms;
    if (driving > (stops + 1) * 15000) { stops++; if (await g.canMove()) moved++; }
  }
  await g.set([]);
  check('亂開 90 秒後每個停點都動得了', stops >= 6 && moved === stops, `${moved}／${stops} 個停點，實際 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
  await watched(g, '亂開');
});

/** 3：四種邊緣情境，做完都要能開完。 */
const edges = {
  async 頂著路邊(g) { await g.set(['up', 'left']); await sleep(9000); await g.set([]); check('頂著路邊後仍動得了', await g.canMove()); },
  async 倒車到起點(g) {
    await g.set(['down']); await sleep(7000); await g.set([]); const s = await g.drive();
    check('倒車停在起點區域內', s.z > 0.5 && s.z <= s.area.half + 0.05, `z=${s.z.toFixed(2)}`);
  },
  async 稻埕邊緣(g) {
    const s0 = await g.drive(), [, , pz0] = s0.area.park;
    await g.autopilot({ stop: false, aim: [42, pz0 - 30], limit: 70000 });
    const s = await g.drive(), [x0, x1, z0, z1] = s.area.yard;
    check('開到稻埕邊緣停住不出去', s.x >= x0 - 0.05 && s.x <= x1 + 0.05 && s.z >= z0 - 0.05 && s.z <= z1 + 0.05, `${s.x.toFixed(1)},${s.z.toFixed(1)}`);
    check('稻埕邊緣仍動得了', await g.canMove());
  },
  async 錯過路口(g) {
    const t0 = Date.now();
    let missed = false, i = 0;
    while (Date.now() - t0 < 70000 && !missed) {
      const s = await g.drive(), line = [...s.route.filter((p) => p[1] > -215 && p[0] < 20), [0, -285]];
      while (i < line.length - 1 && Math.hypot(line[i][0] - s.x, line[i][1] - s.z) < 6) i++;
      const [tx, tz] = line[i], err = wrap(Math.atan2(-(tx - s.x), -(tz - s.z)) - s.yaw);
      await g.set(['up', ...(err > 0.07 ? ['left'] : err < -0.07 ? ['right'] : [])]);
      missed = s.note === 'missed'; await sleep(45);
    }
    await g.set([]); await sleep(1200);
    const s = await g.drive();
    check('錯過路口會回到路口前', missed && s.z > -230 && s.z < -180, `z=${s.z.toFixed(1)}`);
  },
};
const edge = (name, base) => guard(name, PROFILES[2], base, async (g) => {
  await g.startDrive();
  await edges[name](g);
  check(`${name}之後仍能開完停好`, await g.autopilot({ limit: 110000 }));
  await watched(g, name);
});

/** 4：歪著停、壓邊停都算；沒停住不算。 */
const parking = (base) => guard('停車', PROFILES[2], base, async (g) => {
  await g.startDrive();
  await g.autopilot({ stop: false, limit: 60000, aim: [49, -238] });
  let s = await g.drive();
  check('沒停住只是開過停車框不算停好', s.stage === 'road', s.stage);
  await g.open(); await g.startDrive();
  const [px0, , pz0] = (await g.drive()).area.park;
  const ok = await g.autopilot({ aim: [px0 + 0.8, pz0 + 0.8] });
  s = await g.drive();
  const tilt = Math.min(...[0, 1, 2, 3].map((k) => Math.abs(wrap(s.yaw - k * Math.PI / 2))));
  check('壓在停車框邊緣、車身歪著也算停好', ok && s.stage === 'parked', `位置 ${s.x.toFixed(1)},${s.z.toFixed(1)}，偏角 ${(tilt * 180 / Math.PI).toFixed(0)} 度`);
});

/** 5：直接進屋不經開車；開過一次後預設焦點在直接進屋。 */
const direct = (base) => guard('直接進屋', PROFILES[2], base, async (g) => {
  await g.tapButton('[data-act="start"]');
  await g.page.waitForFunction(() => window.__game?.state().phase === 'play', { timeout: 8000 });
  check('直接進屋不經開車', (await g.drive()) === null);
  await g.open();
  await g.startDrive();
  await g.open();
  const focused = await g.page.evaluate(() => document.activeElement?.getAttribute('data-act'));
  check('開過一次後預設焦點在直接進屋', focused === 'start', String(focused));
});

/** 6：分塊大小。 */
function chunks() {
  const dir = path.join(root, 'dist/assets'), files = readdirSync(dir);
  const drive = files.filter((f) => /drive/i.test(f) && f.endsWith('.js'));
  const gz = drive.reduce((n, f) => n + gzipSync(readFileSync(path.join(dir, f))).length, 0);
  check('開車是獨立分塊且 gzip <= 40 KB', drive.length > 0 && gz <= 40 * 1024, `${drive.map((f) => `${f} ${(statSync(path.join(dir, f)).size / 1024).toFixed(1)} kB`).join(', ')}；gzip ${(gz / 1024).toFixed(1)} kB`);
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4192/', t0 = Date.now();
  chunks();
  // 分兩批跑，免得同時開太多瀏覽器拖慢畫面
  await Promise.all(PROFILES.map((p) => fullTrip(p, base)));
  await Promise.all([fuzz(base), parking(base), direct(base)]);
  await Promise.all(Object.keys(edges).map((n) => edge(n, base)));
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
