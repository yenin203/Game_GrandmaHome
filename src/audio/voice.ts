// 阿嬤的配音：字幕泡泡出現時，用字幕原文查 voice/manifest.json 播對應的檔。查不到、抓不到、解不開都只顯示文字。
// 同時只有一句：任務、往事、按摩完成、收尾這類接手舊句；提示與「舒服」短句正在說就略過。
import { HINTS, LINES } from '../lines';
import { STOOL } from '../scene/items-data';
import { player } from '../player/move';
import { say, useGame, voiceHook } from '../store';
import { audio, buses, speaking } from './synth';

type Rank = 'key' | 'chat' | 'hint';
const QUESTS = Object.values(LINES.quest);
const KEY = new Set<string>([LINES.hello, LINES.again, LINES.finish, LINES.massageDone, LINES.tableDone, LINES.questNear, ...LINES.questThanks,
  ...QUESTS.flatMap((q) => [...q.ask, q.room, ...q.story, ...(q.found ? [q.found] : [])])]);
const HINT = new Set<string>([...HINTS.map((h) => h.text), ...Object.values(LINES.guide), ...LINES.free, ...LINES.good]);
const rankOf = (text: string): Rank => (KEY.has(text) ? 'key' : HINT.has(text) ? 'hint' : 'chat');
/** 同一句這麼久內不再出聲。 */
const AGAIN = 8000, FADE = 0.08;

interface Line { text: string; rank: Rank; key: number }
interface Playing extends Line { src: AudioBufferSourceNode; gain: GainNode; file: string; seconds: number }
let pending: Line | null = null, current: Playing | null = null;
const lastAt = new Map<string, number>(), starts: string[] = [], files = new Map<string, Promise<ArrayBuffer | null>>();
let active = 0, maxActive = 0, loaded = 0;
/** 上一句淡出停乾淨了沒；下一句等它停了才開口。 */
let silent: Promise<void> = Promise.resolve();

const base = `${import.meta.env.BASE_URL}voice/`;
/** 值是陣列代表同一句有幾個錄音，每次挑一個。 */
type Manifest = Record<string, string | string[]>;
let list: Promise<Manifest> | null = null;
const manifest = (): Promise<Manifest> => (list ??= fetch(`${base}manifest.json`, { cache: 'no-cache' }).then((r) => r.json() as Promise<Manifest>).catch(() => ({})));
const lastFile = new Map<string, string>();
/** 隨機挑一個，不和上一次相同。 */
async function pick(text: string): Promise<string | undefined> {
  const entry = (await manifest())[text];
  if (!Array.isArray(entry)) return entry;
  const others = entry.filter((f) => f !== lastFile.get(text)), from = others.length ? others : entry, file = from[Math.floor(Math.random() * from.length)];
  if (file) lastFile.set(text, file);
  return file;
}
function bytes(file: string): Promise<ArrayBuffer | null> {
  let f = files.get(file);
  if (!f) {
    f = fetch(`${base}${encodeURIComponent(file)}?v=${__VOICE_VERSION__}`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    files.set(file, f);
    void f.then((b) => { if (b) loaded++; });
  }
  return f;
}
/** 進遊戲後在背景一小批一小批抓。 */
async function preload(): Promise<void> {
  const all = Object.values(await manifest()).flat();
  for (let i = 0; i < all.length; i += 4) await Promise.all(all.slice(i, i + 4).map(bytes));
}

function stop(): void {
  pending = null;
  const c = current, a = audio();
  if (!c || !a) return;
  current = null;
  c.gain.gain.setTargetAtTime(0, a.ctx.currentTime, FADE / 3);
  c.src.stop(a.ctx.currentTime + FADE);
  speaking(false);
}
/** 走遠了略小聲；重要的句子不打折。 */
const loudness = (rank: Rank): number => (rank === 'key' ? 1 : Math.max(0.6, 1 / (1 + Math.max(0, Math.hypot(player.x - STOOL.x, player.z - STOOL.z) - 3) * 0.08)));

async function start(line: Line): Promise<void> {
  const file = await pick(line.text), data = file ? await bytes(file) : null, b = buses();
  if (pending !== line) return;
  const buffer = data && b ? await b.ctx.decodeAudioData(data.slice(0)).catch(() => null) : null;
  await silent;
  if (pending !== line) return;
  pending = null;
  if (!buffer || !b || !file) return;
  const src = b.ctx.createBufferSource(), gain = b.ctx.createGain();
  src.buffer = buffer; gain.gain.value = loudness(line.rank);
  src.connect(gain).connect(b.master);
  const playing: Playing = { ...line, src, gain, file, seconds: buffer.duration };
  let done = (): void => {};
  const ended = new Promise<void>((resolve) => { done = resolve; });
  src.onended = () => { active--; gain.disconnect(); done(); if (current === playing) { current = null; speaking(false); } };
  silent = ended; current = playing; active++; maxActive = Math.max(maxActive, active);
  lastAt.set(line.text, performance.now()); starts.push(line.text);
  speaking(true); src.start();
}

voiceHook.accepts = (text) => (current ?? pending)?.rank !== 'key' || rankOf(text) === 'key';
voiceHook.holding = (key) => (current ?? pending)?.key === key;
voiceHook.say = (text, key) => {
  if (!audio()) return;
  const rank = rankOf(text), busy = current ?? pending;
  if (busy?.text === text || performance.now() - (lastAt.get(text) ?? -AGAIN) < AGAIN) return;
  // 正在說的時候：提示一律略過；閒聊只接手提示
  if (busy && rank !== 'key' && (rank === 'hint' || busy.rank !== 'hint')) return;
  stop();
  pending = { text, rank, key };
  void start(pending);
};

// 離開階段不殘留：回開始畫面或上車時全停；離開擦桌子、按摩時停掉那邊的短句
useGame.subscribe((s, before) => {
  if (s.phase !== before.phase) {
    if (s.phase === 'start' || s.phase === 'drive') stop();
    if (before.phase === 'start') window.setTimeout(() => void preload(), 1500);
  }
  const busy = current ?? pending;
  if (s.mode !== before.mode && (before.mode === 'massage' || before.mode === 'table') && busy && busy.rank !== 'key') stop();
});

declare global { interface Window { __voice?: unknown } }
if (new URLSearchParams(location.search).has('test')) {
  window.__voice = {
    state: () => ({ playing: current && { text: current.text, rank: current.rank, file: current.file, seconds: current.seconds }, starts: [...starts], active, maxActive, loaded }),
    say, pick, go: (patch: Parameters<typeof useGame.setState>[0]) => useGame.setState(patch),
  };
}
