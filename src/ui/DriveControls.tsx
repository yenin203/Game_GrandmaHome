// 開車時的畫面：提示、熄火下車鈕；手機再加左右轉向與前進、煞車。每顆按鈕各自追蹤手指，可以同時按。
import { engineOff, input, type Input } from '../drive/car';
import { useGame } from '../store';

const touch = window.matchMedia('(pointer: coarse)').matches;

function Pad({ name, label, className }: { name: keyof Input; label: string; className: string }) {
  const set = (on: boolean) => { input[name] = on; };
  return (
    <button type="button" className={`pad ${className}`} data-drive={name} aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(true); }}
      onPointerUp={() => set(false)} onPointerCancel={() => set(false)} onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}>{label}</button>
  );
}

export default function DriveControls() {
  const { driveStage, driveHint } = useGame();
  return (
    <>
      {driveHint && <p className="drive-hint" role="status">{driveHint}</p>}
      {driveStage === 'parked' && <button type="button" className="btn engine" data-act="engine-off" onClick={engineOff}>熄火下車</button>}
      {!touch && driveStage !== 'foot' && <p className="drive-keys">W 前進・S 煞車與倒車・A D 轉向</p>}
      {touch && driveStage !== 'foot' && (
        <>
          <Pad name="left" label="◀" className="pad-left" />
          <Pad name="right" label="▶" className="pad-right" />
          <Pad name="down" label="煞車" className="pad-down" />
          <Pad name="up" label="前進" className="pad-up" />
        </>
      )}
      {touch && driveStage === 'foot' && <Pad name="up" label="前進" className="pad-up" />}
    </>
  );
}
