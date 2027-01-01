// 擦桌子與洗抹布的場景：桌面與灰塵一直都在；抹布、手、臉盆只在擦的時候出現。
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { shadows } from './Items';
import { ALMOST, cleanRatio, group, updateWipe, washInfo } from './table-wipe';
import { useGame } from '../store';

export function Table() {
  const size = useThree((s) => s.size);
  useFrame(({ camera }, raw) => {
    updateWipe(Math.min(raw, 0.05), camera as PerspectiveCamera, size.width / size.height);
    const s = useGame.getState(), w = washInfo();
    if (s.mode === 'table') shadows.dirty = 2;
    const step = w.ready ? w.step : 0;
    const almost = cleanRatio() > ALMOST;
    if (s.washing !== w.step > 0 || s.washStep !== step || s.tableAlmost !== almost) useGame.setState({ washing: w.step > 0, washStep: step, tableAlmost: almost });
  });
  return <primitive object={group} />;
}
