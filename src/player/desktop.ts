// 鍵盤與滑鼠（自早餐店精簡）：走路、滑鼠鎖定轉頭、E 或左鍵做事。
import { input, look, releaseAll } from './move';

const RAD_PER_PX = 0.0022;
const KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export const locked = (): boolean => !!document.pointerLockElement;
export const unlock = (): void => { if (locked()) document.exitPointerLock(); };

export function attachDesktop(canvas: HTMLCanvasElement, hooks: { walking(): boolean; act(): void; putBack(): void; bell(): void; lock(on: boolean): void }): () => void {
  const off = new AbortController(), o = { signal: off.signal };
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) { releaseAll(); return; }
    if (KEYS.has(e.code)) { e.preventDefault(); if (hooks.walking()) input.keys.add(e.code); }
    else if (e.code === 'KeyE' && !e.repeat) hooks.act();
    else if (e.code === 'KeyQ' && !e.repeat) hooks.putBack();
    else if (e.code === 'KeyF' && !e.repeat) hooks.bell();
  }, o);
  document.addEventListener('keyup', (e) => { input.keys.delete(e.code); }, o);
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || !hooks.walking()) return;
    if (locked()) hooks.act();
    else { try { void (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* 下一次點擊再試 */ } }
  }, o);
  document.addEventListener('mousemove', (e) => { if (locked()) look(-e.movementX * RAD_PER_PX, -e.movementY * RAD_PER_PX); }, o);
  document.addEventListener('pointerlockchange', () => { releaseAll(); hooks.lock(locked()); }, o);
  window.addEventListener('blur', releaseAll, o);
  document.addEventListener('visibilitychange', releaseAll, o);
  return () => off.abort();
}
