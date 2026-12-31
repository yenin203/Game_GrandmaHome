// 觸控分流（自早餐店精簡）：左下是搖桿區，其餘空白處拖曳轉頭。
import { input, look } from './move';

export const STICK_RADIUS = 60;
const DEADZONE = 0.15, RAD_PER_PX = 0.0045;

export interface StickView { ox: number; oy: number; x: number; y: number }

export function createTouchRouter(onStick: (v: StickView | null) => void) {
  const fingers = new Map<number, { stick: boolean; x: number; y: number }>();
  let stickId: number | null = null, origin = { x: 0, y: 0 };
  const stop = () => { stickId = null; input.stickX = input.stickZ = 0; onStick(null); };
  return {
    down(id: number, x: number, y: number): void {
      const stick = stickId === null && x < innerWidth * 0.45 && y > innerHeight * 0.35;
      fingers.set(id, { stick, x, y });
      if (stick) { stickId = id; origin = { x, y }; onStick({ ox: x, oy: y, x, y }); }
    },
    move(id: number, x: number, y: number): void {
      const f = fingers.get(id);
      if (!f) return;
      if (f.stick) {
        const dx = x - origin.x, dy = y - origin.y, len = Math.hypot(dx, dy), m = Math.min(1, len / STICK_RADIUS);
        const s = m < DEADZONE ? 0 : (m - DEADZONE) / (1 - DEADZONE) / len;
        input.stickX = dx * s; input.stickZ = -dy * s;
        const k = len > STICK_RADIUS ? STICK_RADIUS / len : 1;
        onStick({ ox: origin.x, oy: origin.y, x: origin.x + dx * k, y: origin.y + dy * k });
      } else look(-(x - f.x) * RAD_PER_PX, -(y - f.y) * RAD_PER_PX);
      f.x = x; f.y = y;
    },
    up(id: number): void { if (fingers.delete(id) && id === stickId) stop(); },
    cancel(): void { fingers.clear(); stop(); },
  };
}
