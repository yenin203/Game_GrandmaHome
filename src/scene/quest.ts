// 幫阿嬤找東西：開口、三段提示、拿起、交給她、說往事。不計時、不扣分；一次一件。
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, CanvasTexture, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { sfx } from '../audio/synth';
import { LINES } from '../lines';
import { say, useGame } from '../store';
import { grandma } from './grandma-model';
import { canvas } from './textures';

export type QuestItem = 'photo' | 'box' | 'glasses' | 'mug' | 'radio' | 'slipper';
export type Stage = 'idle' | 'asked' | 'held' | 'story';
type V3 = [number, number, number];
/** 每樣東西的藏處（屋內座標）。眼鏡一直戴在阿嬤頭上。 */
const SPOTS: Record<QuestItem, V3[]> = {
  photo: [[0.5, 0.868, 2.66], [2.85, 0.385, -1.74], [-9.1, 0.718, -5.2]],        // 案桌上、簷廊竹椅上、水缸蓋上
  box: [[-1.96, 0.36, -0.37], [-1.35, 0, 2.66], [-3.9, 0, -4.9]],               // 菜櫥下層、板凳下、竹篩旁
  glasses: [[0, 0, 0]],
  // 房裡的三樣：第二個數字是往下找檯面的起點高度
  mug: [[11.8, 1.3, -4.3], [11.83, 1.0, -7.1], [13.45, 1.2, -6.4]],            // 流理台、板凳上、大灶邊
  radio: [[2.6, 1.2, -0.25], [3.05, 1.0, 0.03], [4.75, 1.0, 1.75]],              // 梳妝台、梳妝凳、床上
  slipper: [[5.25, 0, 1.38], [2.6, 0, -3.3], [5.9, 0, -1.08]],                   // 床下露一半、簷廊柱腳、房門後
};
/** 沒在找的時候放的地方。 */
export const HOME: Partial<Record<QuestItem, { p: V3; ry: number }>> = {
  mug: { p: [11.17, 0.685, -6.95], ry: 0.97 }, radio: { p: [3.84, 0.61, 2.68], ry: Math.PI }, slipper: { p: [4.865, 0, 1.12], ry: Math.PI },
};
/** 放到檯面上的高度由房間模型決定。 */
export let surface: (item: QuestItem, x: number, from: number, z: number) => number = (_i, _x, from) => from;
export const setSurface = (f: typeof surface): void => { surface = f; };
const DROP: readonly QuestItem[] = ['mug', 'radio'];
function rest(item: QuestItem): void {
  const h = HOME[item]!, o = objects[item];
  o.position.set(...h.p); o.rotation.set(0, h.ry, 0); o.scale.setScalar(1);

}
const search = new URLSearchParams(location.search), testing = search.has('test'), quick = testing && search.has('quick');
const FIRST_WAIT = quick ? 1 : 12, WAIT = quick ? 1 : 75;

// ── 模型（程式自製）──
const mat = (color: string, rough = 0.6, metal = 0) => new MeshStandardMaterial({ color, roughness: rough, metalness: metal });
function mesh(g: BoxGeometry | CylinderGeometry | TorusGeometry | PlaneGeometry, m: MeshStandardMaterial, x = 0, y = 0, z = 0): Mesh {
  const out = new Mesh(g, m); out.position.set(x, y, z); out.castShadow = true; return out;
}
function photo(): Group {
  const [c, g] = canvas(160, 112);      // 老照片：泛黃的三合院，沒有人像
  g.fillStyle = '#d9c39a'; g.fillRect(0, 0, 160, 112);
  g.fillStyle = '#8b6b47'; g.fillRect(34, 52, 92, 34); g.fillRect(8, 58, 22, 40); g.fillRect(130, 58, 22, 40);
  g.fillStyle = '#6e4f33'; g.beginPath(); g.moveTo(26, 54); g.lineTo(80, 30); g.lineTo(134, 54); g.fill();
  g.fillStyle = '#4a331f'; g.fillRect(72, 64, 16, 22);
  g.strokeStyle = '#f4ead2'; g.lineWidth = 8; g.strokeRect(4, 4, 152, 104);
  const map = new CanvasTexture(c); map.colorSpace = SRGBColorSpace;
  const group = new Group(), face = mesh(new PlaneGeometry(0.16, 0.112), new MeshStandardMaterial({ map, roughness: 0.8 }), 0, 0.015, 0);
  face.rotation.x = -Math.PI / 2;
  group.add(mesh(new BoxGeometry(0.175, 0.014, 0.127), mat('#6b4528'), 0, 0.007, 0), face);
  return group;
}
export const lid = new Group();
function box(): Group {
  const group = new Group(), blue = mat('#5c93b8', 0.45, 0.1);
  group.add(mesh(new BoxGeometry(0.15, 0.09, 0.15), blue, 0, 0.045, 0), mesh(new PlaneGeometry(0.1, 0.055), mat('#f0dfae'), 0, 0.048, 0.0757));
  // 盒蓋以後緣為軸打開，裡面是線和針插
  lid.position.set(0, 0.09, -0.0775);
  lid.add(mesh(new BoxGeometry(0.158, 0.022, 0.158), blue, 0, 0.011, 0.079), mesh(new CylinderGeometry(0.036, 0.036, 0.004, 20), mat('#c8473a'), 0, 0.024, 0.079));
  group.add(mesh(new CylinderGeometry(0.018, 0.018, 0.04, 12), mat('#d8423c'), -0.035, 0.09, 0.02), mesh(new CylinderGeometry(0.016, 0.016, 0.04, 12), mat('#e9c34a'), 0.02, 0.09, 0.03), mesh(new CylinderGeometry(0.024, 0.028, 0.025, 12), mat('#7a9a58'), 0.02, 0.09, -0.03), lid);
  return group;
}
function glasses(): Group {
  const group = new Group(), rim = mat('#5a3c22', 0.4, 0.4);
  for (const x of [-0.033, 0.033]) group.add(mesh(new TorusGeometry(0.024, 0.0035, 8, 24), rim, x, 0, 0), mesh(new BoxGeometry(0.004, 0.004, 0.09), rim, x * 1.75, 0, -0.045));
  group.add(mesh(new BoxGeometry(0.02, 0.004, 0.004), rim, 0, 0.006, 0));
  group.scale.setScalar(0.85);
  return group;
}

export const objects: Record<QuestItem, Group> = { photo: photo(), box: box(), glasses: glasses(), mug: new Group(), radio: new Group(), slipper: new Group() };
/** 拿在手上、對準用的大小：中心高度、半徑、半寬。 */
export const SHAPE: Record<QuestItem, { up: number; radius: number; half: number; tilt: number }> = {
  photo: { up: 0.008, radius: 0.11, half: 0.088, tilt: 1.0 }, box: { up: 0.055, radius: 0.12, half: 0.08, tilt: 0.3 }, glasses: { up: 0, radius: 0.07, half: 0.06, tilt: 0 },
  mug: { up: 0.042, radius: 0.09, half: 0.065, tilt: 0.25 }, radio: { up: 0.13, radius: 0.28, half: 0.26, tilt: 0.15 }, slipper: { up: 0.035, radius: 0.13, half: 0.055, tilt: 1.0 },
};

export const quest = { stage: 'idle' as Stage, item: 'photo' as QuestItem, spot: 0, hint: 0, wait: FIRST_WAIT, since: 0, reach: 0, glow: false, told: 0 };
let bag: QuestItem[] = [], last: QuestItem | null = null;
const next: Record<QuestItem, number> = testing
  ? { photo: 0, box: 0, glasses: 0, mug: 0, radio: 0, slipper: 0 }
  : { photo: Math.floor(Math.random() * 3), box: Math.floor(Math.random() * 3), glasses: 0, mug: Math.floor(Math.random() * 3), radio: Math.floor(Math.random() * 3), slipper: Math.floor(Math.random() * 3) };
/** 進過那間房，阿嬤才會請你找那裡的東西；新解鎖的排在最前面。 */
const open: QuestItem[] = ['photo', 'box', 'glasses'];
export function unlockQuest(items: QuestItem[]): void {
  for (const i of items) if (!open.includes(i)) { open.push(i); bag.unshift(i); }
}

/** 輪一圈再洗牌，不連續找同一件。 */
function draw(): QuestItem {
  if (!bag.length) {
    bag = [...open];
    if (!testing) do bag.sort(() => Math.random() - 0.5); while (bag[0] === last);
  }
  return (last = bag.shift()!);
}
export const nameOf = (i: QuestItem): string => LINES.quest[i].name;
const publish = () => useGame.setState({ quest: quest.stage === 'asked' || quest.stage === 'held' ? nameOf(quest.item) : null, carrying: quest.stage === 'held' });

export function place(): void {
  const o = objects[quest.item], [x, y, z] = SPOTS[quest.item][quest.spot]!;
  if (quest.item !== 'glasses') {
    o.position.set(x, DROP.includes(quest.item) ? surface(quest.item, x, y, z) : y, z);
    o.rotation.set(0, quest.item === 'box' && quest.spot === 0 ? Math.PI / 2 : quest.item === 'radio' ? Math.PI / 2 : 0.3, 0); o.scale.setScalar(1);
  }
  o.visible = true;
}
export function ask(): void {
  quest.item = draw(); quest.spot = next[quest.item] % SPOTS[quest.item].length; next[quest.item]++;
  Object.assign(quest, { stage: 'asked', hint: 0, glow: false, told: (quest.told + 1) % 2 });
  lid.rotation.x = 0; place(); publish();
  say(LINES.quest[quest.item].ask[quest.told]!, 5200);
}
/** 回去問她：依序給下一段提示。 */
export function askAgain(): void {
  quest.hint = Math.min(2, quest.hint + 1);
  say(quest.hint === 1 ? LINES.quest[quest.item].room : LINES.questNear, 4200);
}
export function take(): void { quest.stage = 'held'; quest.glow = false; sfx.pick(); publish(); }
export function giveBack(): void { quest.stage = 'asked'; sfx.back(); place(); publish(); }
/** 交給阿嬤（眼鏡是指給她看）。 */
export function deliver(): void {
  Object.assign(quest, { stage: 'story', since: 0, glow: false }); publish(); sfx.snap(); sfx.sigh();
  const thanks = LINES.questThanks[Math.floor(Math.random() * LINES.questThanks.length)]!;
  say(quest.item === 'glasses' ? LINES.quest.glasses.found! : thanks, 2600);
}
export function resetQuest(): void {
  Object.assign(quest, { stage: 'idle', wait: FIRST_WAIT, reach: 0, glow: false, hint: 0 });
  bag = []; last = null; lid.rotation.x = 0;
  for (const o of Object.values(objects)) o.visible = false;
  for (const i of Object.keys(HOME) as QuestItem[]) rest(i);
  objects.glasses.visible = true; publish();
}
objects.photo.visible = objects.box.visible = false;
for (const i of Object.keys(HOME) as QuestItem[]) { rest(i); objects[i].visible = false; }

/** 每幀：等待、說往事、阿嬤伸手。回傳說完了沒。 */
export function stepQuest(dt: number, near: boolean): void {
  if (quest.stage === 'idle') { quest.wait -= dt; if (quest.wait <= 0 && near) ask(); }
  const giving = quest.stage === 'story';
  quest.reach += ((giving ? 1 : 0) - quest.reach) * (1 - Math.exp(-dt * 6));
  if (!giving) return;
  const before = quest.since; quest.since += dt;
  const stories = LINES.quest[quest.item].story, end = quick ? 4.5 : 9;
  if (before < 2.6 && quest.since >= 2.6) say(stories[quest.told % stories.length]!, quick ? 1800 : 6200);
  if (before < 1.4 && quest.since >= 1.4 && quest.item === 'box') sfx.pick();
  if (quest.since >= 1.4 && quest.item === 'box') lid.rotation.x += (-1.9 - lid.rotation.x) * (1 - Math.exp(-dt * 6));
  if (quest.since >= end) { quest.stage = 'idle'; quest.wait = WAIT; if (HOME[quest.item]) rest(quest.item); else if (quest.item !== 'glasses') objects[quest.item].visible = false; publish(); }
}
export const headBone = () => grandma.getObjectByName('head');
export const tmp = new Vector3();
