import { useEffect, useRef } from 'react';
import { startCicadas } from '../audio/ambience';
import { unlock } from '../audio/synth';
import { LINES } from '../lines';
import { say, useGame } from '../store';

const DROVE = 'grandma-home.drove';

export function Start() {
  const house = useRef<HTMLButtonElement>(null), drive = useRef<HTMLButtonElement>(null);
  // 開過一次之後，預設選「直接進屋」
  useEffect(() => { (localStorage.getItem(DROVE) ? house : drive).current?.focus(); }, []);
  const sound = () => { unlock(useGame.getState().muted); startCicadas(); };
  const enter = () => {
    sound();
    useGame.setState({ phase: 'play' });
    say(LINES.hello, 6000);
  };
  const ride = () => {
    sound();
    localStorage.setItem(DROVE, '1');
    useGame.setState({ phase: 'drive', driveStage: 'road', driveHint: null, bubble: null });
  };
  return (
    <div className="veil">
      <section className="card">
        <h2>暑假午後，回阿嬤家</h2>
        <p>擦桌子、把東西歸位、幫阿嬤按摩。<br />在屋裡走走看看，想先做哪一件都可以。</p>
        <div className="row">
          <button ref={drive} type="button" className="btn" data-act="drive" onClick={ride}>開車回阿嬤家</button>
          <button ref={house} type="button" className="btn alt" data-act="start" onClick={enter}>直接進屋</button>
        </div>
        <div className="rating">
          <img src={`${import.meta.env.BASE_URL}rating/general.png`} alt="遊戲分級：普遍級，0 歲以上" width={48} height={48} />
          <p>普遍級。請注意使用時間，避免沉迷；遊戲情節為虛構，請勿模仿。</p>
        </div>
      </section>
    </div>
  );
}
