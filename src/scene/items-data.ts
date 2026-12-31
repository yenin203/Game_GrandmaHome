// 正廳的尺寸、家具範圍與 10 件物品的起點、歸位點（公尺，Y 朝上；門在北邊 -Z）。
import { OUTSIDE, TV, WALLS, type Rect } from '../courtyard-layout';
export type { Rect };

export const ROOM = { x0: -2.2, x1: 2.2, z0: -1.3, z1: 2.9, h: 2.9, door: 0.65, doorH: 2 };
export const TABLE = { x: -0.6, z: 0.7, w: 1.0, d: 0.6, top: 0.72 };
export const CUPBOARD = { x: -2.0, z: -0.35, w: 0.9, d: 0.38, shelves: [0.36, 0.72], top: 1.08 };
export const LOWCAB = { x: 1.99, z: -0.35, w: 0.8, d: 0.4, top: 0.6 };
export const SILL = { x: 2.09, z: 0.95, w: 0.6, d: 0.22, top: 0.92 };
export const CHAIR = { x: 1.6, z: 1.75, seat: 0.455 };
export const BENCH = { x: -1.35, z: 2.65, w: 0.9, d: 0.3, top: 0.42 };
export const ALTAR = { x: 0.35, z: 2.7, w: 1.3, d: 0.38, top: 0.86 };
/** 阿嬤坐的矮凳，在門外簷廊偏南；她面向稻埕。 */
export const STOOL = { x: -1.3, z: -2.35, seat: 0.455 };
export const START = { x: 0.55, z: 2.0, yaw: 0.45, pitch: -0.27 };

const rect = (x: number, z: number, w: number, d: number): Rect => [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
export const FURNITURE: readonly Rect[] = [
  rect(TABLE.x, TABLE.z, TABLE.w, TABLE.d), rect(CUPBOARD.x, CUPBOARD.z, CUPBOARD.d, CUPBOARD.w), rect(LOWCAB.x, LOWCAB.z, LOWCAB.d, LOWCAB.w),
  rect(SILL.x, SILL.z, SILL.d, SILL.w), rect(CHAIR.x, CHAIR.z, 0.5, 0.5), rect(BENCH.x, BENCH.z, BENCH.w, BENCH.d),
  rect(ALTAR.x, ALTAR.z, ALTAR.w, ALTAR.d), rect(STOOL.x, STOOL.z, 0.6, 0.6), rect(TV.x, TV.z, 0.54, 2.1),   // 含兩端的盆栽，只能從正面靠近
  ...WALLS, ...OUTSIDE,
];

export type ItemId = 'rice-cooker' | 'fan' | 'calendar' | 'plate' | 'bowl' | 'thermos' | 'cracker-tin' | 'kueh-mold' | 'floral-cloth' | 'stool';
type V3 = [number, number, number];
export interface Spot { p: V3; ry?: number; rx?: number; s?: V3 }
export interface ItemDef { id: ItemId; name: string; size: V3; color: string; scale?: number; /** 擋路的半寬（只有放在地上的東西）。 */ block?: number; home: Spot; starts: [Spot, Spot] }

const PI = Math.PI, at = (x: number, y: number, z: number, ry = 0, rx = 0, s?: V3): Spot => ({ p: [x, y, z], ry, rx, ...(s ? { s } : {}) });
export const ITEMS: ItemDef[] = [
  { id: 'rice-cooker', name: '電鍋', size: [0.39, 0.34, 0.33], color: '#c8372c', home: at(-1.99, 1.08, -0.57, PI / 2), starts: [at(-1.2, 0.42, 2.64, PI), at(1.6, 0.455, 1.75, -PI / 2)] },
  { id: 'fan', name: '電風扇', size: [0.32, 0.47, 0.26], color: '#4c8f86', block: 0.17, home: at(0.82, 0, -0.78, -1.1), starts: [at(1.3, 0, 2.2, -2.4), at(-1.2, 0, 2.15, 1.9)] },
  { id: 'calendar', name: '農民曆', size: [0.26, 0.41, 0.05], color: '#e8d9b0', home: at(2.19, 1.36, -0.35, -PI / 2), starts: [at(0.25, 1.064, 2.852, PI, -0.18), at(0.25, 0.866, 2.68, PI, -PI / 2)] },
  { id: 'plate', name: '紅花盤', size: [0.22, 0.02, 0.22], color: '#d86a5a', scale: 1.15, home: at(-1.97, 0.72, -0.62, PI / 2), starts: [at(-0.92, 0.72, 0.65), at(-0.34, 0.72, 0.8)] },
  { id: 'bowl', name: '青花碗', size: [0.11, 0.06, 0.11], color: '#5a7fc0', scale: 1.3, home: at(-1.96, 0.72, -0.07), starts: [at(-0.6, 0.72, 0.86), at(-0.9, 0.72, 0.83)] },
  { id: 'thermos', name: '熱水瓶', size: [0.14, 0.31, 0.16], color: '#d9a23c', home: at(-1.98, 1.08, -0.12, PI / 2), starts: [at(2.09, 0.92, 0.95, -PI / 2), at(-0.05, 0.86, 2.68, PI)] },
  { id: 'cracker-tin', name: '餅乾盒', size: [0.18, 0.17, 0.18], color: '#3f8a55', home: at(-1.97, 0.36, -0.58, PI / 2), starts: [at(-0.37, 0.72, 0.58, 0.5), at(-0.6, 0.72, 0.58, -0.4)] },
  { id: 'kueh-mold', name: '粿模', size: [0.3, 0.05, 0.15], color: '#a06a3c', home: at(-1.97, 0.36, -0.16, 0.15), starts: [at(-1.97, 0.72, -0.35, 0.15), at(2.09, 0.92, 0.95, PI / 2)] },
  { id: 'floral-cloth', name: '大花布', size: [1, 0.075, 0.51], color: '#e0527a', home: at(1.99, 0.6, -0.35, PI / 2, 0, [0.76, 0.6, 0.72]), starts: [at(1.6, 0.455, 1.75, PI / 2, 0, [0.44, 0.8, 0.7]), at(-1.32, 0.42, 2.65, 0, 0, [0.5, 0.8, 0.55])] },
  { id: 'stool', name: '木凳', size: [0.41, 0.47, 0.41], color: '#8c6239', block: 0.2, home: at(-0.85, 0, 1.38), starts: [at(1.4, 0, 0.98, 0.4), at(1.45, 0, 1.12, -0.5)] },
];
