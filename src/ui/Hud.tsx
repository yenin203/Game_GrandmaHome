import { lazy, Suspense, useEffect, useState } from 'react';
import { setMuted } from '../audio/synth';
import { PROMPTS } from '../lines';
import { EN } from '../lines-en';
import { wave } from '../scene/greet';
import { back, putBack, restart } from '../scene/interact';
import { cancelWash, startWash } from '../scene/table-wipe';
import { ringBell } from '../scene/trike';
import { useGame } from '../store';
import { TouchControls } from './TouchControls';

const DriveControls = lazy(() => import('./DriveControls'));
const touch = window.matchMedia('(pointer: coarse)').matches;
const TAUGHT = 'grandma-home.walk-taught';

export function Hud() {
  const { phase, mode, shown, bubble, muted, prompt, guide, locked, moving, rounds, massaged, fade, held, quest, carrying, wiped, washing, washStep, tableAlmost, greet, driveStage } = useGame();
  const [teach, setTeach] = useState(false), [tucked, setTucked] = useState<string | null>(null);
  useEffect(() => { if (!quest) setTucked(null); }, [quest]);
  useEffect(() => {
    if (phase !== 'play' || !touch || localStorage.getItem(TAUGHT)) return;
    localStorage.setItem(TAUGHT, '1'); setTeach(true);
    const t = window.setTimeout(() => setTeach(false), 6000);
    return () => clearTimeout(t);
  }, [phase]);
  const toggle = () => { useGame.setState({ muted: !muted }); setMuted(!muted); localStorage.setItem('grandma-home.muted', muted ? '0' : '1'); };
  if (phase === 'loading') return <div className="veil"><p className="card">阿嬤去開門了……</p></div>;
  const playing = phase === 'play';
  return (
    <>
      {playing && mode === 'walk' && !moving && (
        <>
          {touch && <TouchControls />}
          <div className="cross" aria-hidden="true" />
          {prompt && <p className={`prompt${guide ? ' guide' : ''}`} role="status">{prompt}</p>}
          {!touch && !locked && <p className="hint">點畫面開始走動　WASD 走路・滑鼠轉頭・E 拿放</p>}
          {(held || carrying) && <button type="button" className="chip putback" data-act="putback" onClick={putBack}>放回原位{touch ? '' : '（Q）'}</button>}
          {teach && <p className="hint">{PROMPTS.walkHint}</p>}
          {greet === 'offer' && <button type="button" className="chip wave" data-act="wave" onClick={wave}>{PROMPTS.wave}{touch ? '' : '（E）'}</button>}
          {shown && <button type="button" className="chip again" data-act="again" onClick={restart}>再整理一次</button>}
        </>
      )}
      {playing && mode === 'ride' && !moving && (
        <>
          {touch && <TouchControls />}
          {prompt && <p className="prompt" role="status">{prompt}</p>}
          <button type="button" className="chip bell" data-act="bell" onClick={ringBell}>叮鈴{touch ? '' : '（F）'}</button>
          {!touch && <button type="button" className="chip back" data-act="back" onClick={back}>下車（E）</button>}
          {!touch && <p className="hint ride">W S 前進後退・A D 轉向</p>}
        </>
      )}
      {playing && (mode === 'table' || mode === 'massage') && <button type="button" className="chip back" data-act="back" onClick={back}>{mode === 'table' ? '站起來' : '好了'}</button>}
      {playing && mode === 'table' && !moving && !wiped && <button type="button" className="chip wash" data-act="wash" onClick={washing ? cancelWash : startWash}>{washing ? PROMPTS.washBack : PROMPTS.washButton}</button>}
      {playing && mode === 'table' && !moving && !wiped && !washing && <p className="hint tabletip" role="status">{tableAlmost ? PROMPTS.tableAlmost : PROMPTS.tableTip}</p>}
      {playing && mode === 'table' && washStep > 0 && <p className="hint washing" role="status">{PROMPTS.washSteps[washStep]}</p>}
      {playing && mode === 'massage' && <div id="knead" className="knead" aria-hidden="true" />}
      {playing && mode === 'massage' && rounds === 0 && !massaged && <p className="hint massage">{PROMPTS.massageHint}</p>}
      {playing && quest && tucked !== quest && mode === 'walk' && <button type="button" className="quest" onClick={() => setTucked(quest)}>幫阿嬤找：{quest}</button>}
      {phase === 'drive' && <Suspense fallback={null}><DriveControls /></Suspense>}
      <div className={`fade${fade ? ' on' : ''}`} aria-hidden="true" />
      <button type="button" className="chip mute" data-act="mute" aria-pressed={muted} onClick={toggle}>{muted ? '聲音：關' : '聲音：開'}</button>
      {bubble && (playing || (phase === 'drive' && driveStage === 'foot')) && <p className="bubble" key={bubble.key} role="status"><b>阿嬤</b>{bubble.text}{EN[bubble.text] && <span className="en" lang="en">{EN[bubble.text]}</span>}</p>}
    </>
  );
}
