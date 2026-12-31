#!/usr/bin/env node
// 「平安」吊飾的搖晃：正式建置、埠 4192。用法：npm run build && node scripts/verify-charm.mjs
// 遊戲在 ?test 時於 window.__drive.state().charm 提供角度（度）：pitch 正＝下端往前（擋風玻璃），roll 正＝下端往駕駛的右手邊。
// 開車一律送真的鍵盤事件。
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const shots = path.resolve(root, '../shots/charm');
mkdirSync(shots, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LIMIT = 30.5;
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };
const size = (c) => Math.hypot(c.pitch, c.roll);

async function run(label, { reduced = false, w = 1440, h = 900 }, base, body) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const errors = [];
  try {
    const page = await br.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    page.on('response', (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
    await page.setViewport({ width: w, height: h });
    if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await page.click('[data-act="drive"]');
    await page.waitForFunction(() => window.__drive?.state().charm?.ready === true, { timeout: 15000 });
    await sleep(1500);
    // 每一幀記最大角度與有沒有壞數字
    await page.evaluate(() => { window.__charm = { max: 0, bad: 0 }; const f = () => { const c = window.__drive?.state().charm; if (c) { const m = Math.hypot(c.pitch, c.roll); if (!Number.isFinite(m + c.twist + c.tail)) window.__charm.bad++; else window.__charm.max = Math.max(window.__charm.max, m); } requestAnimationFrame(f); }; f(); });
    const charm = () => page.evaluate(() => window.__drive.state().charm);
    /** 按住幾個鍵一段時間，每 50 毫秒取一次角度。 */
    const hold = async (keys, ms, strip = null) => {
      const out = [];
      for (const k of keys) await page.keyboard.down(k);
      const t0 = Date.now();
      let frame = 0;
      while (Date.now() - t0 < ms) {
        out.push(await charm());
        if (strip && frame < 6 && Date.now() - t0 >= frame * 170) await page.screenshot({ path: path.join(shots, `${strip}-${frame++}.png`) });
        await sleep(40);
      }
      for (const k of keys) await page.keyboard.up(k);
      return out;
    };
    await body({ page, charm, hold });
    const w_ = await page.evaluate(() => window.__charm);
    check(`${label} 角度不超過上限、沒有壞數字`, w_.max <= (reduced ? 12 : LIMIT) && w_.bad === 0, `最大 ${w_.max.toFixed(1)} 度`);
    check(`${label} 無錯誤`, errors.length === 0, errors.slice(0, 3).join(' | '));
    return w_.max;
  } catch (e) { check(`${label} 流程跑完`, false, e.message.slice(0, 200)); return 0; }
  finally { await br.close(); }
}

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4192/';
  const full = await run('一般', {}, base, async ({ page, charm, hold }) => {
    check('靜止時幾乎不動', size(await charm()) < 1, `${size(await charm()).toFixed(1)} 度`);
    const go = await hold(['KeyW'], 1100, 'start');
    const back = Math.min(...go.map((c) => c.pitch));
    check('起步往後擺', back < -5 && Math.abs(back) > Math.max(...go.slice(0, 8).map((c) => c.pitch)), `${back.toFixed(1)} 度`);
    await hold(['KeyW'], 2500);
    const cruise = await hold(['KeyW'], 1000);
    check('直線行駛有輕微晃動但不大', cruise.every((c) => size(c) < 12), `最大 ${Math.max(...cruise.map(size)).toFixed(1)} 度`);
    const left = await hold(['KeyW', 'KeyA'], 900, 'left');
    const lr = Math.max(...left.map((c) => c.roll));
    check('左轉往右（外側）擺', lr > 6, `${lr.toFixed(1)} 度`);
    await hold(['KeyW', 'KeyD'], 900);
    const right = await hold(['KeyW', 'KeyD'], 900);
    const rr = Math.min(...right.map((c) => c.roll));
    check('右轉往左（外側）擺', rr < -6, `${rr.toFixed(1)} 度`);
    await hold(['KeyW', 'KeyA'], 850); await hold(['KeyW'], 2600);
    const stop = await hold(['KeyS'], 900, 'brake');
    const fwd = Math.max(...stop.map((c) => c.pitch));
    check('急煞往前擺', fwd > 10, `${fwd.toFixed(1)} 度`);
    check('流蘇比牌子慢半拍', stop.some((c) => Math.abs(c.tail) > 1), `${Math.max(...stop.map((c) => Math.abs(c.tail))).toFixed(1)} 度`);
    await sleep(1200);
    const after = await hold([], 1200);
    check('剛停下還在晃', Math.max(...after.map(size)) > 0.3, `${Math.max(...after.map(size)).toFixed(2)} 度`);
    await sleep(4000);
    const rest = await hold([], 1200);
    check('停車後數秒內靜止', Math.max(...rest.map(size)) < 1.2, `${Math.max(...rest.map(size)).toFixed(2)} 度`);
    // 畫面卡住 3 秒再回來
    await hold(['KeyW'], 800);
    await page.evaluate(() => { const t = performance.now(); while (performance.now() - t < 3000); });
    const gap = await hold(['KeyW'], 800);
    check('長時間間隔後不爆衝', gap.every((c) => Number.isFinite(size(c)) && size(c) <= LIMIT), `最大 ${Math.max(...gap.map(size)).toFixed(1)} 度`);
  });
  await run('減少動態', { reduced: true }, base, async ({ hold }) => {
    const go = await hold(['KeyW'], 2500);
    await hold(['KeyS'], 1000);
    check('減少動態時幅度變小但仍會動', Math.max(...go.map(size)) > 1 && Math.max(...go.map(size)) < 6, `起步 ${Math.max(...go.map(size)).toFixed(1)} 度`);
  });
  console.log(`一般模式最大角度 ${full.toFixed(1)} 度`);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
