import react from '@vitejs/plugin-react';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

// 網址只寫在 package.json 的 siteUrl；上線時改那一處。
const { siteUrl } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { siteUrl: string };
// 打包當下有哪些素材模型；沒有的在遊戲裡用方塊頂替（不發 404 請求）。
const dir = new URL('./public/models/', import.meta.url);
const models = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4)) : [];

const site: Plugin = {
  name: 'site-url',
  transformIndexHtml: (html) => html.replaceAll('__SITE_URL__', siteUrl),
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n` });
    this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${siteUrl}</loc></url>\n  <url><loc>${siteUrl}licenses.html</loc></url>\n</urlset>\n` });
  },
};

export default defineConfig({ base: './', plugins: [react(), site], define: { __MODELS__: JSON.stringify(models) }, build: { rolldownOptions: { output: { codeSplitting: { groups: [
  { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
  { name: 'three-core', test: /node_modules[\\/]three[\\/]build[\\/]three\.core/ },
  { name: 'three', test: /node_modules[\\/]three[\\/]/ },
] } } } } });
