#!/usr/bin/env node
// 開車時車廂要跟鏡頭同一幀：正式建置、埠 4192。用法：npm run build && node scripts/verify-cabin.mjs
// 遊戲在 ?test 時於 window.__drive.state().cabin 提供：後照鏡與方向盤中心在「鏡頭座標」的位置（公尺）、
// delta＝車頭角度減鏡頭角度（刻意的平滑轉頭）、pitch＝鏡頭俯角。開車一律送真的鍵盤事件。
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIMIT = 0.005;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };

/** 靜止時的位置，在鏡頭水平轉開 delta 角度後應該出現在哪裡。 */
function expected(p0, pitch, delta) {
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const x = p0[0], y = p0[1] * c - p0[2] * s, z = p0[1] * s + p0[2] * c;      // 先把俯角拿掉
  const cd = Math.cos(delta), sd = Math.sin(delta), x2 = x * cd + z * sd, z2 = -x * sd + z * cd;
  return [x2, y * c + z2 * s, -y * s + z2 * c];
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

async function run(P, base) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const errors = [];
  try {
    const page = await br.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.setViewport({ width: P.w, height: P.h });
    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await page.click('[data-act="drive"]');
    await page.waitForFunction(() => window.__drive?.state().cabin, { timeout: 15000 });
    await sleep(1500);
    /** 連續取 60 幀。 */
    const frames = () => page.evaluate(() => new Promise((done) => { const out = []; const f = () => { const s = window.__drive.state(); out.push({ ...s.cabin, v: s.v }); if (out.length < 60) requestAnimationFrame(f); else done(out); }; requestAnimationFrame(f); }));
    const still = await frames(), base0 = { mirror: still.at(-1).mirror, wheel: still.at(-1).wheel };
    const measure = (label, rows) => {
      for (const [key, name] of [['mirror', '後照鏡'], ['wheel', '方向盤']]) {
        const off = rows.map((r) => dist(r[key], expected(base0[key], r.pitch, r.delta)));
        check(`${P.name} ${label}${name}和靜止時差 5 公釐以內`, Math.max(...off) <= LIMIT, `最大 ${(Math.max(...off) * 1000).toFixed(1)} mm`);
        // 跳動：扣掉刻意轉頭後，位置在這 60 幀裡變動多少
        const rest = rows.map((r) => { const e = expected(base0[key], r.pitch, r.delta); return [r[key][0] - e[0], r[key][1] - e[1], r[key][2] - e[2]]; });
        const span = Math.max(...rest.map((a) => Math.max(...rest.map((b) => dist(a, b)))));
        check(`${P.name} ${label}${name}連續 60 幀跳動 5 公釐以內`, span <= LIMIT, `${(span * 1000).toFixed(1)} mm`);
      }
    };
    measure('靜止', still);
    await page.keyboard.down('KeyW'); await sleep(3200);
    const straight = await frames();
    check(`${P.name} 直線量測時已是最高速`, straight.every((r) => r.v > 7.3), `v ${straight[0].v.toFixed(2)}`);
    measure('直線最高速', straight);
    await page.keyboard.down('KeyA'); await sleep(450);
    const turning = await frames();
    check(`${P.name} 轉彎量測時車頭有在轉`, Math.max(...turning.map((r) => Math.abs(r.delta))) > 0.02, `delta ${Math.max(...turning.map((r) => Math.abs(r.delta))).toFixed(3)}`);
    measure('轉彎', turning);
    await page.keyboard.up('KeyA'); await page.keyboard.up('KeyW');
    check(`${P.name} 無錯誤`, errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) { check(`${P.name} 流程跑完`, false, e.message.slice(0, 200)); } finally { await br.close(); }
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  for (const P of [{ name: 'desktop', w: 1440, h: 900 }, { name: 'portrait', w: 390, h: 844 }]) await run(P, 'http://127.0.0.1:4192/');
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
