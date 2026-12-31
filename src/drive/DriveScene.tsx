// 開車開場（灰盒版）：開車 → 停車 → 下車走到門口 → 淡出接屋內。
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Euler, PerspectiveCamera, type Camera } from 'three';
import { DRIVER } from '../scene/truck';
import { LINES } from '../lines';
import { resetPlayer } from '../player/move';
import { START } from '../scene/items-data';
import { say, useGame } from '../store';
import { car, engineOff, foot, input, place, releaseInput, stepCar, stepFoot } from './car';
import { cabinInCamera, charmState, Cockpit } from './Cockpit';
import { attachKeys } from './controls';
import { HALF, PARK, ROADS, ROUTE, within, YARD } from './road';
import { Scenery } from './scenery';

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const euler = new Euler(0, 0, 0, 'YXZ');
declare global { interface Window { __drive?: { state: () => unknown } } }

export default function DriveScene() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera, size = useThree((s) => s.size), gl = useThree((s) => s.gl);
  const roadside = useRef<((camera: Camera) => void) | null>(null), cockpit = useRef<((dt: number, time: number) => void) | null>(null);
  const view = useRef({ yaw: 0, note: 0, leaving: false, timers: [] as number[] });
  useEffect(() => {
    place(1.4, 0, 0); releaseInput();
    const v = view.current; v.yaw = 0; v.note = 0; v.leaving = false;
    const offKeys = attachKeys(engineOff);
    if (new URLSearchParams(location.search).has('test')) {
      window.__drive = {
        state: () => ({
          stage: useGame.getState().driveStage, x: car.x, z: car.z, yaw: car.yaw, v: car.v, steer: car.steer, roll: euler.setFromQuaternion(camera.quaternion).z,
          note: performance.now() < v.note ? 'missed' : null, cam: camera.position.toArray(), calls: gl.info.render.calls, triangles: gl.info.render.triangles, charm: charmState, cabin: (() => { const c = cabinInCamera(camera); return c && { ...c, delta: Math.atan2(Math.sin(car.yaw - v.yaw), Math.cos(car.yaw - v.yaw)), pitch: camera.rotation.x }; })(), area: { roads: ROADS, half: HALF, yard: YARD, park: PARK }, route: ROUTE,
        }),
      };
    }
    // 離開時把鏡頭的遠裁面還原
    return () => { offKeys(); v.timers.forEach(clearTimeout); delete window.__drive; camera.far = 200; camera.updateProjectionMatrix(); };
  }, [camera]);

  // 下車的瞬間面向路線
  const stage = useGame((s) => s.driveStage);
  useEffect(() => { if (stage === 'foot') view.current.yaw = foot.yaw; }, [stage]);

  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05), s = useGame.getState(), v = view.current;
    const later = (ms: number, fn: () => void) => { v.timers.push(window.setTimeout(fn, ms)); };
    let hint: string | null = null;
    const tall = size.width / size.height < 1;
    if (s.driveStage === 'foot') {
      input.left = input.right = false;
      const arrived = stepFoot(dt);
      // 最後兩公尺把視線轉成開場的朝向，接手時畫面不跳
      const near = Math.max(0, 1 - (foot.length - foot.t) / 2);
      v.yaw += wrap(foot.yaw - v.yaw) * (1 - Math.exp(-dt * 4)) * (1 - near);
      v.yaw += wrap(START.yaw - v.yaw) * near * near;
      camera.position.set(foot.x, 1.5, foot.z);
      camera.rotation.set(-0.08 + (START.pitch + 0.08) * near, v.yaw, 0, 'YXZ');
      if (arrived) {
        resetPlayer();
        useGame.setState({ phase: 'play', mode: 'walk', driveHint: null });
        say(LINES.hello, 6000);
        return;
      }
      hint = LINES.driveWalk;
    } else {
      if (!v.leaving) {
        // 停住過就出現下車鈕；熄火前仍可再開，開出框外才收起
        const stopped = stepCar(dt);
        if (s.driveStage === 'road' && stopped) useGame.setState({ driveStage: 'parked' });
        else if (s.driveStage === 'parked' && !within(car.x, car.z, PARK)) useGame.setState({ driveStage: 'road' });
        // 開過路口太遠：淡出放回路口前
        if (car.z < -245 && car.x < 5) {
          v.leaving = true; v.note = performance.now() + 4000; useGame.setState({ fade: true });
          later(450, () => { place(1.4, -200, 0); v.yaw = 0; v.leaving = false; useGame.setState({ fade: false }); });
        }
      }
      v.yaw += wrap(car.yaw - v.yaw) * (1 - Math.exp(-dt * 12));
      cockpit.current?.(raw, clock.elapsedTime);
      const [ex, ey, ez] = DRIVER[tall ? 'tall' : 'wide'].eye, c = Math.cos(car.yaw), n = Math.sin(car.yaw);
      camera.position.set(car.x + ex * c + ez * n, ey, car.z - ex * n + ez * c);
      hint = performance.now() < v.note ? LINES.driveMissed
        : s.driveStage === 'parked' ? LINES.driveArrived
          : car.x > 28 ? LINES.drivePark
            : car.z < -185 && car.z > -240 && car.x < 8 ? LINES.driveTurn
              : car.z > -30 ? LINES.driveStart : null;
    }
    // 只跟車頭方向，不側傾、不晃
    if (s.driveStage !== 'foot') camera.rotation.set(DRIVER[tall ? 'tall' : 'wide'].pitch, v.yaw, 0, 'YXZ');
    const fov = tall ? 80 : 62;
    if (camera.fov !== fov || camera.far !== 700) { camera.fov = fov; camera.far = 700; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld(); roadside.current?.(camera);
    if (useGame.getState().phase === 'drive' && hint !== s.driveHint) useGame.setState({ driveHint: hint });
  });

  // 下車後畫面由屋子那邊提供
  return stage === 'foot' ? null : (
    <>
      <Scenery update={roadside} />
      <Cockpit update={cockpit} />
    </>
  );
}
