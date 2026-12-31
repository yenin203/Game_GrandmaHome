// 廚房與阿嬤房間的格局（屋內座標，公尺）與開關狀態。房間模型的本地座標換算見 mock-rooms/INTEGRATION.md。
import type { Rect } from '../courtyard-layout';

export type RoomKind = 'kitchen' | 'bedroom';
export type Thing = 'stove' | 'faucet' | 'cupboard' | 'wardrobe' | 'radio';
type V3 = [number, number, number];

export const ROOMS: Record<RoomKind, { rect: Rect; door: [number, number]; position: V3; ry: number }> = {
  kitchen: { rect: [9.6, 14.1, -7.55, -3.95], door: [9.6, -5.75], position: [9.6, 0, -5.75], ry: Math.PI / 2 },
  bedroom: { rect: [2.35, 6.35, -1.3, 2.9], door: [4.35, -1.3], position: [4.35, 0, -1.3], ry: 0 },
};
/** 可以動手的東西：準星對的位置與範圍。 */
export const THINGS: Record<Thing, { room: RoomKind; at: V3; r: number }> = {
  stove: { room: 'kitchen', at: [12.35, 0.92, -4.3], r: 0.3 },
  faucet: { room: 'kitchen', at: [11.36, 1.14, -4.15], r: 0.2 },
  cupboard: { room: 'kitchen', at: [12.6, 1.15, -7.1], r: 0.35 },
  wardrobe: { room: 'bedroom', at: [2.95, 1.2, 1.71], r: 0.4 },
  radio: { room: 'bedroom', at: [3.84, 0.74, 2.68], r: 0.22 },
};
export const on: Record<Thing, boolean> = { stove: false, faucet: false, cupboard: false, wardrobe: false, radio: false };

/** 房間的牆（也擋準星）。門洞各寬 1.2。 */
export const ROOM_WALLS: readonly Rect[] = [
  [9.52, 9.68, -7.65, -6.35], [9.52, 9.68, -5.15, -3.85], [9.6, 14.2, -7.65, -7.55], [9.6, 14.2, -3.95, -3.85], [14.1, 14.2, -7.55, -3.95],
  [2.35, 3.75, -1.45, -1.3], [4.95, 6.35, -1.45, -1.3], [6.35, 6.5, -1.45, 3.05], [2.35, 6.35, 2.9, 3.05],
];
export const ROOM_FURNITURE: readonly Rect[] = [
  // 廚房：大灶、流理台、菜櫥、餐桌、兩張板凳、柴堆
  [13.3, 14.1, -7.55, -5.65], [10.8, 12.95, -4.55, -3.95], [12.05, 13.15, -7.55, -7.09], [10.95, 11.55, -7.5, -6.7], [11.71, 11.95, -7.45, -6.75], [10.55, 10.79, -7.45, -6.75], [13.7, 14.1, -5.63, -5.15],
  // 房間：床、床頭櫃、衣櫃、梳妝台、梳妝凳
  [4.25, 6.35, 1.36, 2.9], [3.53, 4.15, 2.44, 2.9], [2.35, 2.93, 1.1, 2.32], [2.35, 2.81, -0.5, 0.55], [2.9, 3.2, -0.12, 0.18],
];
/** 打開的櫃門。走路時移動前就重疊的不擋（player/collision.ts），所以不會把人卡住。 */
export function openDoorRects(): Rect[] {
  const out: Rect[] = [];
  if (on.cupboard) out.push([12.08, 12.62, -7.13, -7.05], [13.08, 13.16, -7.09, -6.55]);
  if (on.wardrobe) out.push([2.9, 3.45, 1.02, 1.12], [2.9, 3.45, 2.3, 2.4]);
  return out;
}
/** 三輪車不進廚房。 */
export const NO_RIDE: Rect = [9.5, 14.2, -7.65, -3.85];
