#!/usr/bin/env node
// 端到端驗證：正式建置、埠 4190、系統 Chrome。用法：npm run build && npm run verify
// 遊戲在 ?test 時提供唯讀的 window.__game.state()（螢幕座標與進度）；所有操作都是真的滑鼠或觸控事件。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots');
mkdirSync(shots, { recursive: true });
const PROFILES = [
  { name: 'portrait', w: 390, h: 844, dpr: 2, touch: true, order: ['items', 'table', 'massage'] },
  { name: 'landscape', w: 844, h: 390, dpr: 2, touch: true, order: ['massage', 'items', 'table'] },
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false, order: ['table', 'massage', 'items'] },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };

async function run(P, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  try {
    const page = await br.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warn' && /WebGL|THREE/.test(m.text())) errors.push(`${m.type()} ${m.text().slice(0, 200)}`); });
    page.on('requestfailed', (r) => errors.push(`requestfailed ${r.url()}`));
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    await page.setViewport({ width: P.w, height: P.h, deviceScaleFactor: P.dpr, isMobile: P.touch, hasTouch: P.touch, isLandscape: P.w > P.h });
    const cdp = await page.createCDPSession();
    await cdp.send('Network.enable');
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => { bytes += e.encodedDataLength; });

    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    let at = { x: 0, y: 0 };
    const down = async (x, y) => { at = { x, y }; if (P.touch) await touch('touchStart', x, y); else { await page.mouse.move(x, y); await page.mouse.down(); } };
    const move = async (x, y, steps = 8) => {
      const from = at; at = { x, y };
      for (let i = 1; i <= steps; i++) {
        const px = from.x + (x - from.x) * i / steps, py = from.y + (y - from.y) * i / steps;
        if (P.touch) await touch('touchMove', px, py); else await page.mouse.move(px, py);
        await sleep(8);
      }
    };
    const up = async () => { if (P.touch) await touch('touchEnd'); else await page.mouse.up(); };
    const tap = async (x, y) => { await down(x, y); await sleep(30); await up(); };
    const state = () => page.evaluate(() => window.__game?.state() ?? null);
    const until = async (what, pred, ms = 9000) => {
      const t0 = Date.now();
      for (;;) { const s = await state(); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`${P.name}: 等不到 ${what} ${JSON.stringify(s && { mode: s.mode, placed: s.placed, clean: s.cleanRatio, rounds: s.rounds })}`); await sleep(60); }
    };
    const tapButton = async (sel) => {
      const el = await page.waitForSelector(sel, { visible: true, timeout: 6000 });
      const b = await el.boundingBox();
      await tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    const shot = async (tag) => { await sleep(250); await page.screenshot({ path: path.join(shots, `${P.name}-${tag}.png`) }); };
    const layout = async (tag) => {
      const bad = await page.evaluate(() => {
        const out = [], d = document.documentElement;
        if (d.scrollWidth > innerWidth || d.scrollHeight > innerHeight) out.push('scroll');
        for (const el of document.querySelectorAll('button, a, h1, h2, .bubble, .counter, input')) {
          const r = el.getBoundingClientRect();
          if (!r.width || getComputedStyle(el).visibility === 'hidden') continue;
          if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5) out.push(`${el.tagName}.${el.className} 出界`);
        }
        return out;
      });
      check(`${P.name} ${tag} 版面不出界`, bad.length === 0, bad.join(', '));
    };
    const settled = (mode) => until(`鏡頭停在 ${mode}`, (s) => s.mode === mode && !s.moving);
    const drag = async (a, b) => { await down(a.x, a.y); await sleep(40); await move(b.x, b.y, 14); await sleep(120); await up(); };

    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await until('載入完成', (s) => s.ready);
    check(`${P.name} 首載 <= 15 MB`, bytes <= 15 * 1024 * 1024, `${(bytes / 1024 / 1024).toFixed(2)} MB`);
    await shot('0-start'); await layout('開始畫面');
    await tapButton('[data-act="start"]');
    await settled('overview');
    await shot('1-overview'); await layout('總覽');

    const chores = {
      async items() {
        let s = await state();
        const first = s.items[0];
        const far = s.items.slice(1).map((i) => i.to).sort((a, b) => Math.hypot(b.x - first.to.x, b.y - first.to.y) - Math.hypot(a.x - first.to.x, a.y - first.to.y))[0];
        await drag(first.from, far);
        await sleep(900);
        s = await state();
        const back = s.items[0];
        check(`${P.name} 放錯會彈回、進度不變`, s.placed === 0 && !back.placed && Math.hypot(back.from.x - first.from.x, back.from.y - first.from.y) < 4, `placed=${s.placed}`);
        for (let n = 0; n < s.items.length; n++) {
          const it = (await state()).items[n];
          await drag(it.from, it.to);
          await until(`${it.id} 放好`, (v) => v.items[n].placed, 3000);
          if (n === 4) await shot('2-items-half');
          await sleep(120);
        }
        await sleep(500);
        await shot('3-items-done');
        check(`${P.name} 10 件歸位完成`, (await state()).placed === 10);
      },
      async table() {
        let s = await state();
        await tap(s.table.x, s.table.y);
        s = await settled('table');
        await shot('4-table-dusty'); await layout('擦桌子');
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
        s = await state();
        check(`${P.name} 只擦一道不算完成`, !s.wiped && s.cleanRatio > 0.05 && s.cleanRatio < 0.7, `clean=${s.cleanRatio.toFixed(2)}`);
        await shot('5-table-wiping');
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
        await until('擦完', (v) => v.wiped, 3000);
        await sleep(350);
        await shot('6-table-clean');
        check(`${P.name} 桌子擦完`, true);
        const now = await state();
        if (!now.compare) await settled('overview');
      },
      async massage() {
        let s = await state();
        await tap(s.grandma.x, s.grandma.y);
        s = await settled('grandma');
        await shot('7-massage-start'); await layout('按摩');
        for (let n = 0; n < 5; n++) {
          s = await state();
          const m = s.massage, x = m.cx + m.pos * m.half;
          await down(x, m.cy); await sleep(40); await move(x, m.cy + m.power * m.range, 8);
          if (n === 1) { await sleep(500); await shot('8-massage-press'); }
          await until(`按摩第 ${n + 1} 句`, (v) => v.rounds > n, 6000);
          await up(); await sleep(150);
        }
        await until('按摩完成', (v) => v.massaged, 3000);
        await shot('9-massage-done');
        check(`${P.name} 按摩 5 句完成`, true);
        const now = await state();
        if (!now.compare) await settled('overview');
      },
    };
    for (const c of P.order) await chores[c]();

    await until('前後對比', (s) => s.compare, 9000);
    await page.waitForSelector('[data-act="keep"]', { visible: true });
    await shot('10-compare'); await layout('對比');
    const imgs = await page.$$eval('.compare img', (els) => els.map((e) => e.src));
    check(`${P.name} 出現前後對比兩張圖`, imgs.length === 2 && imgs[0] !== imgs[1] && imgs.every((u) => u.length > 5000));
    await tapButton('[data-act="keep"]');
    await settled('overview');
    let s = await state();
    await tap(s.grandma.x, s.grandma.y);
    await settled('grandma');
    check(`${P.name} 完成後可繼續按摩`, true);
    await tapButton('[data-act="back"]');
    await settled('overview');
    await tapButton('[data-act="again"]');
    s = await until('重新開始', (v) => v.placed === 0 && !v.wiped && !v.massaged);
    check(`${P.name} 再整理一次會重置`, s.cleanRatio < 0.01);
    await shot('11-again'); await layout('重來');
    check(`${P.name} 無錯誤與失敗請求`, errors.length === 0, errors.slice(0, 4).join(' | '));
  } catch (e) {
    check(`${P.name} 流程跑完`, false, e.message);
  } finally {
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
    seen.title.push(title); seen.desc.push(desc);
  }
  check('兩頁 title 與 description 不重複', new Set(seen.title).size === 2 && new Set(seen.desc).size === 2);
  for (const f of ['favicon.svg', 'robots.txt', 'sitemap.xml']) {
    const res = await fetch(base + f), body = await res.text();
    check(`${f} 回 200`, res.ok && !body.includes('<div id="root">'));
  }
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4190, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4190/', t0 = Date.now();
  await meta(base);
  await Promise.all(PROFILES.map((p) => run(p, base)));
  console.log(`耗時 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
