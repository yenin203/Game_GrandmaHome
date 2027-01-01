#!/usr/bin/env node
// 阿嬤配音播放驗證：正式建置、埠 4192、一次一個瀏覽器。用法：npm run build && node scripts/verify-voice.mjs
// dist/voice/manifest.json 存在就驗真的音檔；沒有就用這支腳本合成的短音頂替（只在請求攔截裡，不寫進任何目錄）。
// ?test 時 window.__voice 提供唯讀狀態，另有 say（走遊戲同一條路）與 go（切階段）。聽感要人聽，這裡驗不到。
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { preview } from 'vite';
import { HINTS, LINES } from '../src/lines.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const batch = path.resolve(root, '../../../2026-12-dev-breakfast-1g/workspace/voice-book/batches/grandma-all.json');
const manifestFile = path.join(root, 'dist/voice/manifest.json');
const REAL = existsSync(manifestFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`); if (!ok) failed++; };

// lines.ts 裡阿嬤會說的每一句（開車提示與物品名稱不是台詞）
const spoken = [];
const walk = (v, key) => { if (typeof v === 'string') { if (!/^drive|^name$/.test(key)) spoken.push(v); } else if (v) for (const [k, x] of Object.entries(v)) walk(x, k); };
walk(LINES, ''); for (const h of HINTS) spoken.push(h.text);

const lines = JSON.parse(readFileSync(batch, 'utf8')).lines;
const manifest = REAL ? JSON.parse(readFileSync(manifestFile, 'utf8')) : Object.fromEntries(lines.map((l) => [l.text, `${l.id}.m4a`]));
console.log(`INFO  ${REAL ? '真的音檔' : '合成短音'}，manifest ${Object.keys(manifest).length} 句`);
const unknown = Object.keys(manifest).filter((k) => !spoken.includes(k)), unvoiced = spoken.filter((s) => !(s in manifest));
check('manifest 每個字幕都在 lines.ts', unknown.length === 0, unknown.join(' / '));
check('lines.ts 每句台詞都有語音', unvoiced.length === 0, unvoiced.join(' / '));

function tone(seconds) {
  const rate = 8000, n = Math.round(rate * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / rate * 2 * Math.PI * 330) * 9000), 44 + i * 2);
  return b;
}
const seconds = (text) => (text === LINES.hello ? 7.5 : Object.values(LINES.quest).some((q) => q.story.includes(text)) ? 3 : 1.6);

async function session(base, fake, body) {
  const br = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--hide-scrollbars', '--mute-audio'] });
  const errors = [], requests = [];
  try {
    const page = await br.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)); });
    await page.setViewport({ width: 1280, height: 800 });
    await page.setRequestInterception(true);
    page.on('request', (r) => {
      const at = r.url().indexOf('/voice/');
      if (at < 0) return r.continue();
      requests.push(r.url());
      const reply = fake?.(decodeURIComponent(r.url().slice(at + 7)));
      return reply ? r.respond(reply) : r.continue();
    });
    await page.goto(`${base}?test`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('[data-act="start"]', { visible: true, timeout: 20000 });
    const g = {
      page, requests,
      voice: () => page.evaluate(() => window.__voice?.state() ?? null),
      audio: () => page.evaluate(() => window.__audio?.state() ?? null),
      say: (text, ms) => page.evaluate((t, m) => window.__voice.say(t, m), text, ms),
      go: (patch) => page.evaluate((p) => window.__voice.go(p), patch),
      bubble: () => page.evaluate(() => document.querySelector('.bubble')?.textContent ?? null),
      until: async (what, pred, ms = 9000) => { const t0 = Date.now(); for (;;) { const s = await page.evaluate(() => window.__voice?.state() ?? null); if (s && pred(s)) return s; if (Date.now() - t0 > ms) throw new Error(`等不到 ${what} ${JSON.stringify(s)}`); await sleep(50); } },
    };
    await body(g);
    check('沒有 console 錯誤', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) { check('流程跑完', false, e.message.slice(0, 260)); } finally { await br.close(); }
}

const synthetic = (name) => {
  if (name === 'manifest.json') return { status: 200, contentType: 'application/json', body: JSON.stringify(manifest) };
  const text = Object.keys(manifest).find((k) => manifest[k] === name);
  return text ? { status: 200, contentType: 'audio/wav', body: tone(seconds(text)) } : null;
};
const HINT = HINTS[0].text, HINT2 = LINES.guide.up, CHAT = LINES.placed[0];
const STORY = LINES.quest.radio.story[0], ASK = LINES.quest.mug.ask[0], DONE = LINES.massageDone;

const main = (base) => session(base, REAL ? null : synthetic, async (g) => {
  check('開始畫面不載語音', g.requests.length === 0, g.requests.join());
  await g.page.click('[data-act="start"]');
  let s = await g.until('打招呼', (v) => v.playing?.text === LINES.hello, 6000);
  const t0 = Date.now(), long = s.playing.seconds;
  await sleep(600);
  check('字幕對到音檔', s.playing.file === manifest[LINES.hello] && (await g.bubble())?.includes(LINES.hello), s.playing.file);
  check('說話時環境聲壓低', Math.abs((await g.audio()).duck - 0.5) < 0.1, String((await g.audio()).duck));
  await sleep(Math.max(0, long * 1000 - 700 - (Date.now() - t0)));
  check('泡泡至少留到說完', (await g.bubble())?.includes(LINES.hello), `語音 ${long.toFixed(1)} 秒`);
  await g.until('說完', (v) => !v.playing, 8000); await sleep(700);
  check('說完環境聲還原', (await g.audio()).duck > 0.95);
  await g.until('預載', (v) => v.loaded >= Object.keys(manifest).length, 30000);
  check('背景把音檔都載好', true);
  // 一句多個錄音（manifest 的值是陣列）：每個檔都在、都載得到、都會被選到，不連續重複
  const multi = Object.entries(manifest).filter(([, v]) => Array.isArray(v));
  if (multi.length) {
    const files = Object.values(manifest).flat();
    check('多錄音：清單裡的檔都在', files.every((f) => existsSync(path.join(root, 'dist/voice', f))), `${files.length} 個檔`);
    await g.until('預載全部', (v) => v.loaded >= files.length, 30000);
    check('多錄音：全部預先載入', true);
    for (const [text, list] of multi) {
      const picks = await g.page.evaluate((t) => (async () => { const out = []; for (let i = 0; i < 200; i++) out.push(await window.__voice.pick(t)); return out; })(), text);
      check(`多錄音：${text} 每個都選得到、不連續重複`, list.every((f) => picks.includes(f)) && picks.every((f, i) => list.includes(f) && f !== picks[i - 1]), [...new Set(picks)].join());
    }
  }
  // 提示短句：正在說就略過、不疊
  await sleep(300);
  await g.say(HINT, 6000); await g.until('提示', (v) => v.playing?.text === HINT);
  await g.say(HINT2, 2400); await sleep(250);
  s = await g.voice();
  check('正在說時第二句提示略過、字幕照換', s.playing?.text === HINT && (await g.bubble())?.includes(HINT2), s.playing?.text);
  await g.until('說完', (v) => !v.playing);
  await g.say(HINT, 3000); await sleep(400);
  check('同一句短時間內不重播', !(await g.voice()).playing && (await g.voice()).starts.filter((t) => t === HINT).length === 1);
  // 重要的句子接手、而且不被小句子蓋掉
  await g.say(CHAT, 3000); await g.until('閒聊', (v) => v.playing?.text === CHAT);
  await g.say(STORY, 3000); await g.until('往事接手', (v) => v.playing?.text === STORY, 3000);
  await sleep(300);
  s = await g.voice();
  check('重要句子接手時舊句淡出', s.playing?.text === STORY && s.active === 1, `同時 ${s.active}`);
  await g.say(LINES.free[0], 1600); await sleep(250);
  check('往事進行中小句子不蓋字幕也不出聲', (await g.bubble())?.includes(STORY) && (await g.voice()).playing?.text === STORY);
  await g.say(ASK, 3000); await g.until('任務接手', (v) => v.playing?.text === ASK, 3000);
  await sleep(300);
  check('中斷後仍是壓低', Math.abs((await g.audio()).duck - 0.5) < 0.1);
  await g.until('說完', (v) => !v.playing); await sleep(700);
  check('整段沒有兩句同時、結束後還原', (await g.voice()).maxActive === 1 && (await g.audio()).duck > 0.95, `最多同時 ${(await g.voice()).maxActive}`);
  // 靜音
  await g.say(DONE, 3000); await g.until('按摩完成', (v) => v.playing?.text === DONE);
  await g.page.click('[data-act="mute"]'); await sleep(400); await g.audio(); await sleep(300);
  check('「聲音：關」語音也靜音', (await g.audio()).masterMax < 0.0001);
  await g.page.click('[data-act="mute"]'); await sleep(200);
  // 切分頁
  await g.until('說完', (v) => !v.playing);
  await g.say(LINES.finish, 1000); await g.until('收尾', (v) => v.playing?.text === LINES.finish);
  const hide = (v) => g.page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await hide(true); await sleep(2500);
  check('切分頁時語音停住、句子與字幕保留', (await g.audio()).ctx === 'suspended' && (await g.voice()).playing?.text === LINES.finish && (await g.bubble())?.includes(LINES.finish));
  await hide(false); await sleep(400);
  check('回來後接著說', (await g.audio()).ctx === 'running' && (await g.audio()).masterMax > 0.001);
  await g.until('說完', (v) => !v.playing);
  // 離開階段
  await g.go({ mode: 'massage' }); await sleep(200);
  await g.say(LINES.free[1], 3000); await g.until('舒服', (v) => v.playing?.text === LINES.free[1]);
  await g.go({ mode: 'walk' }); await sleep(300);
  check('離開按摩，短句停掉', !(await g.voice()).playing && (await g.voice()).active === 0);
  await g.say(LINES.again, 3000); await g.until('again', (v) => v.playing?.text === LINES.again);
  await g.go({ phase: 'start', bubble: null }); await sleep(600);
  check('離開遊戲階段不殘留、壓低還原', !(await g.voice()).playing && (await g.voice()).active === 0 && (await g.audio()).duck > 0.95);
});

/** 缺檔：manifest 沒列、檔案不存在（伺服器回首頁）、整個 manifest 都沒有。 */
const home = { status: 200, contentType: 'text/html', body: '<!doctype html><title>x</title>' };
const missing = (base, label, fake) => session(base, fake, async (g) => {
  await g.page.click('[data-act="start"]'); await sleep(2500);
  check(`${label}：只顯示文字`, !(await g.voice()).playing && (await g.bubble())?.includes(LINES.hello));
  await g.say(CHAT, 2000); await sleep(400);
  check(`${label}：下一句照常顯示`, (await g.bubble())?.includes(CHAT) && (await g.audio()).duck > 0.95);
});

const server = await preview({ root, preview: { host: '127.0.0.1', port: 4192, strictPort: true }, logLevel: 'error' });
try {
  const base = 'http://127.0.0.1:4192/';
  await main(base);
  await missing(base, '清單有、檔案沒有', (n) => (n === 'manifest.json' ? { status: 200, contentType: 'application/json', body: JSON.stringify(manifest) } : home));
  await missing(base, '清單裡沒這句', (n) => (n === 'manifest.json' ? { status: 200, contentType: 'application/json', body: '{}' } : home));
  await missing(base, '沒有清單', () => home);
} finally {
  server.httpServer.closeAllConnections?.();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(failed ? `${failed} 項未通過` : '全部通過');
process.exit(failed ? 1 : 0);
