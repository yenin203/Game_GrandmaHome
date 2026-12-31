// 正廳牆面的設定：使用者選定後只改 HALL_WALL 這一行。
export type HallWall = 'brick' | 'dado-brick' | 'dado-green';
/** brick 是現況（整面紅磚）；另外兩種是下半牆裙、上半米白。 */
export const HALL_WALL = 'brick' as HallWall;
export const DADO = 0.9;
