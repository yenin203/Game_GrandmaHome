// 開車的鍵盤操作；觸控按鈕直接寫同一份 input。
import { input, releaseInput, type Input } from './car';

const KEYS: Record<string, keyof Input> = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

export function attachKeys(onE: () => void): () => void {
  const off = new AbortController(), o = { signal: off.signal };
  document.addEventListener('keydown', (e) => {
    const k = KEYS[e.code];
    if (e.ctrlKey || e.metaKey || e.altKey) { releaseInput(); return; }
    if (k) { e.preventDefault(); input[k] = true; } else if (e.code === 'KeyE' && !e.repeat) onE();
  }, o);
  document.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) input[k] = false; }, o);
  window.addEventListener('blur', releaseInput, o);
  window.addEventListener('resize', releaseInput, o);
  document.addEventListener('visibilitychange', releaseInput, o);
  return () => { off.abort(); releaseInput(); };
}
