import { ROOM_FURNITURE, ROOM_WALLS } from './rooms/rooms-data';
// 三合院的共用格局（公尺）。兩套座標：
// 「開車世界」x 向東、z 向南；「屋內（走動）座標」原點在正廳，-z 是門外（實際朝西）。
/** 稻埕範圍（開車世界）。 */
export const YARD = [30, 50, -248, -224] as const;
/** 停車位（開車世界）。 */
export const PARK = [40, 46, -242, -234] as const;
/** 簷廊前緣、正對正廳的門（開車世界）。 */
export const DOOR: [number, number] = [50.5, -236];

/** 屋內座標轉到開車世界：轉 90 度再平移。 */
export const TO_WORLD = { x: 53.75, z: -236, rot: Math.PI / 2 };
export const toLocal = (x: number, z: number): [number, number] => [-(z - TO_WORLD.z), x - TO_WORLD.x];

/** 以下都是屋內座標。可走動的最大範圍。 */
export const BOUNDS = [-12.5, 14.1, -23.5, 3.05] as const;
/** 簷廊前緣的 z。 */
export const PORCH_Z = -3.5;
export const PILLARS = [-9, -5.8, -2.6, 2.6, 5.8, 9];
export const TRAYS: [number, number][] = [[-4.4, -4.6], [-3.4, -5.5]];
export const TV = { x: -1.93, z: 1.45 };
/** 下車後走進正廳的路線，終點就是開場位置。 */
export const START_PATH: [number, number][] = [[0.2, -4.4], [0, -1.3], [0.55, 2]];
/** 停好的車（開車回來才有）。 */
export const parked = { x: 2, z: -10.75, yaw: 0, door: false };

/** 三輪車停放處（朝稻埕西邊）。 */
export const TRIKE_HOME = { x: -5.8, z: -7.5, yaw: 0 };
/** 稻埕上的家常東西，都靠邊放，不擋三輪車、停車位與門。 */
export const PROPS = {
  jars: [[-9.1, -5.2], [-9.15, -6]] as [number, number][],
  pots: [[-5.2, -23.1], [-4.2, -23.15], [4.2, -23.15], [5.2, -23.1], [-9, -3.9], [9, -3.9]] as [number, number][],
  chairs: [[2.85, -1.75], [5.55, -1.75]] as [number, number][],
  /** 曬衣竿沿南護龍前擺，兩端的 z。 */
  pole: { x: 8.4, z0: -13, z1: -9 },
};
export type Rect = readonly [x0: number, x1: number, z0: number, z1: number];
/** 牆（擋路，也擋住準星）。正廳的門是 z = -1.3 上 x ±0.65 的缺口。 */
export const WALLS: readonly Rect[] = [
  [-2.35, -2.2, -1.45, 3.05], [2.2, 2.35, -1.45, 3.05], [-2.35, 2.35, 2.9, 3.05], [-2.35, -0.65, -1.45, -1.3], [0.65, 2.35, -1.45, -1.3],
  ...ROOM_WALLS,
];
/** 稻埕與房子外面擋路的東西：沒開放的屋子、護龍、簷廊柱、竹篩，以及兩間房裡的家具。 */
export const OUTSIDE: readonly Rect[] = [
  [-12.5, -2.35, -1.45, 3.05], [6.5, 14.2, -1.45, 3.05], [-12.5, -9.6, -16, PORCH_Z],
  // +x 護龍：廚房以外的部分，以及簷廊後方、稻埕西側沒有路的地方
  [9.6, 14.2, -16, -7.65], [9.6, 14.2, -3.85, PORCH_Z], [12.5, 14.2, PORCH_Z, -1.45], [12.5, 14.2, -23.5, -16], ...ROOM_FURNITURE,
  ...PILLARS.map((x): Rect => [x - 0.09, x + 0.09, PORCH_Z - 0.09, PORCH_Z + 0.09]),
  ...TRAYS.map(([x, z]): Rect => [x - 0.31, x + 0.31, z - 0.31, z + 0.31]),
  ...PROPS.jars.map(([x, z]): Rect => [x - 0.36, x + 0.36, z - 0.36, z + 0.36]),
  ...PROPS.pots.map(([x, z]): Rect => [x - 0.22, x + 0.22, z - 0.22, z + 0.22]),
  ...PROPS.chairs.map(([x, z]): Rect => [x - 0.25, x + 0.25, z - 0.25, z + 0.25]),
  [PROPS.pole.x - 0.2, PROPS.pole.x + 0.2, PROPS.pole.z0 - 0.1, PROPS.pole.z1 + 0.1],
];
