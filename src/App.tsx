import { Canvas } from '@react-three/fiber';
import { lazy, Suspense, useEffect } from 'react';
import { CameraRig } from './scene/CameraRig';
import { Table } from './scene/Table';
import { loadArms } from './scene/arms';
import { carryArms } from './scene/carry-hands';
import { dressGrandma, loadGrandmaClose } from './scene/grandma-close';
import { Furniture } from './scene/Furniture';
import { Grandma } from './scene/Grandma';
import { loadGrandma } from './scene/grandma-model';
import { Items, loadItems, shadows } from './scene/Items';
import { Interact } from './scene/interact';
import { hands } from './scene/massage';
import { Room } from './scene/Room';
import { Rooms } from './rooms/Rooms';
import { Yard } from './scene/Yard';
import { Tv } from './scene/Tv';
import { Tricycle } from './scene/Tricycle';
import { Quest } from './scene/QuestScene';
import { useGame } from './store';
import { Compare } from './ui/Compare';
import { Hud } from './ui/Hud';
import { Start } from './ui/Start';

const DriveScene = lazy(() => import('./drive/DriveScene'));
const mobile = window.matchMedia('(pointer: coarse)').matches;

export function App() {
  const phase = useGame((s) => s.phase), onFoot = useGame((s) => s.driveStage === 'foot');
  useEffect(() => {
    void Promise.all([loadItems(), loadGrandma(mobile)]).then(
      () => { shadows.dirty = 3; if (useGame.getState().phase === 'loading') useGame.setState({ phase: 'start' }); },
      (e: unknown) => console.error('載入失敗', e),
    );
  }, []);
  // 手臂與近看的衣服花樣不算首載：按了開始（開車或進屋）才抓
  const started = phase !== 'loading' && phase !== 'start';
  useEffect(() => {
    if (!started) return;
    void Promise.all([loadArms(), loadGrandmaClose()]).then(() => { dressGrandma(); shadows.dirty = 3; }, (e: unknown) => console.error('載入失敗', e));
  }, [started]);
  // 開完車回到屋內要重算一次陰影
  useEffect(() => { if (phase === 'play') shadows.dirty = 3; }, [phase]);
  return (
    <>
      <Canvas shadows="percentage" dpr={[1, mobile ? 1.5 : 2]} camera={{ fov: 62, near: 0.05, far: 200 }} aria-label="三合院正廳">
        <color attach="background" args={['#bcdcee']} />
        <hemisphereLight args={['#fff0d2', '#96705a', 1.6]} />
        <directionalLight position={[-1.4, 3.6, 2.2]} color="#ffd9a0" intensity={1.5} castShadow shadow-mapSize={[1024, 1024]} shadow-bias={-0.0004} shadow-normalBias={0.02}
          shadow-camera-left={-3.2} shadow-camera-right={3.2} shadow-camera-top={3.2} shadow-camera-bottom={-3.2} shadow-camera-far={10} />
        {/* 下車後屋子就在眼前：開車的最後一段和走動是同一個場景，進門不換畫面 */}
        {(phase !== 'drive' || onFoot) && (
          <>
            <Room />
            <Yard />
            <Rooms />
            <Furniture />
            <Items />
            <Tv />
            <Tricycle />
            <Table />
            <Grandma />
            <Quest />
            <CameraRig />
            <Interact />
            <primitive object={hands} />
            <primitive object={carryArms} />
          </>
        )}
        {phase === 'drive' && <Suspense fallback={null}><DriveScene /></Suspense>}
      </Canvas>
      <Hud />
      {phase === 'start' && <Start />}
      {phase === 'compare' && <Compare />}
    </>
  );
}
