import gsap from 'gsap';
import { useEffect, useState } from 'react';
import { restart } from '../scene/interact';
import { useGame } from '../store';

const VIEWS = ['左半邊', '右半邊'];

export function Compare() {
  const shots = useGame((s) => s.shots);
  const [view, setView] = useState(0), [cut, setCut] = useState(100);
  useEffect(() => {
    setCut(100);
    const k = { v: 100 }, t = gsap.to(k, { v: 50, duration: 1.6, delay: 0.3, ease: 'power2.inOut', onUpdate: () => setCut(k.v) });
    return () => { t.kill(); };
  }, [view]);
  if (!shots) return null;
  const [before, after] = shots[view]!;
  return (
    <div className="veil">
      <section className="card wide">
        <h2>整理前後</h2>
        <div className="row tabs">
          {VIEWS.map((name, i) => <button key={name} type="button" className="chip" data-act={`view-${i}`} aria-pressed={view === i} onClick={() => setView(i)}>{name}</button>)}
        </div>
        <div className="compare">
          <img src={after} alt={`整理後的正廳${VIEWS[view]}`} />
          <img src={before} alt={`整理前的正廳${VIEWS[view]}`} style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }} />
          <span className="split" style={{ left: `${cut}%` }} />
          <em className="l">整理前</em><em className="r">整理後</em>
        </div>
        <input type="range" min={0} max={100} value={cut} aria-label="左右拖動比較" onChange={(e) => setCut(Number(e.target.value))} />
        <div className="row">
          <button type="button" className="btn" data-act="keep" onClick={() => useGame.setState({ phase: 'play', shots: null })}>繼續陪阿嬤</button>
          <button type="button" className="btn alt" data-act="redo" onClick={restart}>再整理一次</button>
        </div>
      </section>
    </div>
  );
}
