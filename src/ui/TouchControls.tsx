// 手機：左下搖桿、其餘空白處拖曳轉頭、右下大按鈕。
import { useEffect, useMemo, useRef } from 'react';
import { act } from '../scene/interact';
import { releaseAll } from '../player/move';
import { createTouchRouter, STICK_RADIUS } from '../player/touch';
import { useGame } from '../store';

export function TouchControls() {
  const ring = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null);
  const target = useGame((s) => s.target), held = useGame((s) => s.held), riding = useGame((s) => s.mode === 'ride'), carrying = useGame((s) => s.carrying);
  const router = useMemo(() => createTouchRouter((v) => {
    const r = ring.current, k = knob.current;
    if (!r || !k) return;
    r.classList.toggle('on', !!v);
    r.style.left = v ? `${v.ox - STICK_RADIUS}px` : ''; r.style.top = v ? `${v.oy - STICK_RADIUS}px` : ''; r.style.bottom = v ? 'auto' : '';
    k.style.transform = v ? `translate(${v.x - v.ox}px, ${v.y - v.oy}px)` : '';
  }), []);
  useEffect(() => {
    const reset = () => { router.cancel(); releaseAll(); };
    window.addEventListener('resize', reset); window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
    return () => { window.removeEventListener('resize', reset); window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset); reset(); };
  }, [router]);
  const can = riding || (!!target && (carrying ? target === 'grandma' : held ? target === 'home' : true));
  return (
    <div className="touch">
      <div className="touch-layer"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); router.down(e.pointerId, e.clientX, e.clientY); }}
        onPointerMove={(e) => router.move(e.pointerId, e.clientX, e.clientY)}
        onPointerUp={(e) => router.up(e.pointerId)} onPointerCancel={(e) => router.up(e.pointerId)} onLostPointerCapture={(e) => router.up(e.pointerId)} />
      <div ref={ring} className="stick" aria-hidden="true"><div ref={knob} /></div>
      <button type="button" className={`action${can ? '' : ' dim'}`} data-act="action" onPointerDown={act}>{riding ? '下車' : carrying ? '交給她' : held ? '放下' : '拿／做'}</button>
    </div>
  );
}
