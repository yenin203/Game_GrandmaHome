// 產生 public/licenses.html：素材來源與修改、授權全文、分級與隱私說明。素材或套件有變動時重跑：npm run licenses
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url), assets = new URL('../assets/', root);
const read = (u) => readFileSync(u, 'utf8');
const need = (name) => {
  const u = new URL(name, assets);
  if (!existsSync(u)) { console.error(`缺 workspace/assets/${name}（由素材轉檔那邊交付），授權頁未產生。`); process.exit(1); }
  return JSON.parse(read(u));
};
const { siteUrl } = JSON.parse(read(new URL('package.json', root)));
const items = need('items.json'), sources = need('sources.json'), changes = need('changes.json');
// 第二批素材：只列實際放進成品的
// 廚房的道具併在一個 kitchen-props.glb 裡
const inKitchen = ['gas-stove', 'wok', 'enamel-pot', 'kettle', 'faucet'];
const shipped = need('items-yard.json').filter((i) => inKitchen.includes(i.id) || existsSync(new URL(`public/models/yard/${i.id}.glb`, root)));
items.push(...shipped); sources.push(...need('sources-yard.json')); changes.push(...need('out-yard/changes-yard.json'));
for (const c of changes) if (inKitchen.includes(c.id)) c.changes.push('貼圖再壓縮（WebP 品質 62），與其他廚房道具併成一個檔案');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const details = (name, body) => `<details><summary>${esc(name)}</summary><pre>${esc(body.trim())}</pre></details>`;

const assetLicenses = new Map();
const rows = items.map((it) => {
  const src = sources.find((s) => s.id === it.id), mod = changes.find((c) => c.id === it.id);
  if (!src || !mod?.changes?.length) { console.error(`素材 ${it.id} 缺來源或修改紀錄，授權頁未產生。`); process.exit(1); }
  if (src.license !== 'CC-BY-4.0') { console.error(`素材 ${it.id} 授權不是 CC-BY-4.0：${src.license}`); process.exit(1); }
  const text = read(new URL(`raw/${src.src}/.metadata/LICENSE.txt`, assets)), hash = createHash('sha256').update(text).digest('hex');
  const group = assetLicenses.get(hash) ?? { text, names: [] };
  group.names.push(it.name); assetLicenses.set(hash, group);
  return `<li><h3>${esc(it.name)}</h3><p>原始名稱 <a href="${esc(src.url)}">${esc(src.src)}</a>，CC BY 4.0</p><ul>${mod.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></li>`;
});

const PKGS = ['three', 'react', 'react-dom', 'scheduler', '@react-three/fiber', 'zustand', 'its-fine', 'react-use-measure', 'suspend-react', 'use-sync-external-store'];
const dir = (p) => new URL(`node_modules/${p}/`, root);
const ver = (p) => JSON.parse(read(new URL('package.json', dir(p)))).version;
const licenseOf = (p) => {
  const f = readdirSync(dir(p)).find((n) => /^licen[cs]e/i.test(n));
  if (f) return read(new URL(f, dir(p)));
  if (p === '@react-three/fiber') return read(new URL('licenses/react-three-fiber.txt', import.meta.url));   // npm 包沒附授權檔，取自上游倉庫
  throw new Error(`${p} 沒有授權檔`);
};
const mit = licenseOf('three').replace(/^[\s\S]*?(?=Permission is hereby)/, '');

const desc = '整理阿嬤的老家所用的素材來源、修改紀錄、授權全文、遊戲分級與隱私說明。';
const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<title>授權與說明｜整理阿嬤的老家</title>
<meta name="description" content="${desc}" />
<link rel="canonical" href="${siteUrl}licenses.html" />
<link rel="icon" href="./favicon.svg" type="image/svg+xml" />
<meta property="og:type" content="website" />
<meta property="og:url" content="${siteUrl}licenses.html" />
<meta property="og:title" content="授權與說明｜整理阿嬤的老家" />
<meta property="og:description" content="${desc}" />
<style>
body { margin: 0; padding: 16px; background: #f3dcae; color: #43291a; font: 16px/1.7 "PingFang TC", "Noto Sans TC", system-ui, sans-serif; overflow-wrap: anywhere; }
header, nav, main, footer { max-width: 720px; margin: 0 auto; box-sizing: border-box; }
main { padding: 8px 20px 20px; background: #fff7e5; border: 3px solid #c9975c; border-radius: 18px; }
h1 { font-size: 24px; } h2 { margin: 22px 0 6px; font-size: 19px; } h3 { margin: 12px 0 0; font-size: 16px; } p { margin: 0 0 8px; }
a { color: #8f3523; font-weight: 700; } nav a { display: inline-block; padding: 10px 0; }
.items { padding: 0; list-style: none; } .items ul { margin: 0; padding-left: 20px; }
.rate { display: flex; gap: 12px; align-items: center; }
details { border-top: 1px solid #c9975c; } summary { padding: 10px 0; cursor: pointer; font-weight: 600; }
pre { white-space: pre-wrap; font: 13px/1.5 ui-monospace, Menlo, monospace; }
footer { padding: 12px 0; font-size: 13px; text-align: center; }
</style>
</head>
<body>
<header><h1>授權與說明</h1></header>
<nav aria-label="網站"><a href="./">回到遊戲</a></nav>
<main>
<h2>遊戲分級</h2>
<div class="rate"><img src="./rating/general.png" alt="普遍級，0 歲以上" width="64" height="64" /><p>普遍級。請注意使用時間，避免沉迷；遊戲情節為虛構，請勿模仿。</p></div>
<h2>隱私</h2>
<p>本遊戲不需登入，不蒐集個人資料。靜音設定只存在你的裝置上。</p>
<h2>物品模型</h2>
<p>以下模型來自 NVIDIA SimReady Assets，依 <a href="https://creativecommons.org/licenses/by/4.0/deed.zh-hant">創用 CC 姓名標示 4.0（CC BY 4.0）</a> 授權使用，均經修改。原作者未為本作品背書。</p>
<ul class="items">
${rows.join('\n')}
</ul>
${[...assetLicenses.values()].map((g) => details(`素材授權檔全文（${g.names.join('、')}）`, g.text)).join('\n')}
<h2>人物模型</h2>
<p>阿嬤使用 MakeHuman／MPFB 的 CC0 素材製作。</p>
<h2>程式元件</h2>
${PKGS.map((p) => details(`${p} ${ver(p)}（MIT）`, licenseOf(p))).join('\n')}
${details('meshoptimizer 解碼器（MIT，隨 three 附帶）', `Copyright (C) Arseny Kapoulkine\n\n${mit}`)}
${details(`GSAP ${ver('gsap')}（GSAP Standard License）`, 'Copyright 2008-2026, GreenSock. All rights reserved.\nSubject to the terms at https://gsap.com/standard-license\n@author: Jack Doyle, jack@greensock.com')}
</main>
<footer>聲音與場景皆由程式產生。</footer>
</body>
</html>
`;
writeFileSync(new URL('public/licenses.html', root), html);
console.log(`public/licenses.html：素材 ${rows.length} 件，授權檔 ${assetLicenses.size} 種，套件 ${PKGS.length + 2} 項`);
