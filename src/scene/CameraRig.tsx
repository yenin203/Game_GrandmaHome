// 鏡頭：走動時就是玩家的眼睛；擦桌子、按摩時平穩地移到固定機位。另提供前後對比的兩個屋角機位。
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import { PerspectiveCamera, Quaternion, Scene, Vector2, Vector3, WebGLRenderer } from 'three';
import { walked, walkReset } from '../audio/moves';
import { surfaceAt } from '../courtyard-layout';
import { EYE, player, step } from '../player/move';
import { useGame, type Mode } from '../store';
import { massageShot } from './massage';
import { showInitialDust } from './table-dust';
import { wipeShot } from './table-wipe';
import { obstacles, shadows, showStarts } from './Items';
import { STOOL } from './items-data';

export const reducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const BACK_Z = STOOL.z + 0.1;
interface Pose { pos: Vector3; q: Quaternion; fov: number }
const probe = new PerspectiveCamera();

function pose(pos: Vector3, look: Vector3, fov: number): Pose {
  probe.position.copy(pos); probe.lookAt(look);
  return { pos: pos.clone(), q: probe.quaternion.clone(), fov };
}
/** 直拿時垂直視野放寬，水平方向才不會太窄。 */
const walkFov = (aspect: number): number => (aspect < 1 ? 80 : 62);

function modePose(mode: Mode, aspect: number): Pose {
  // 擦桌子與按摩：低頭近看，鏡頭跟著手（或下一個按的地方）平移
  if (mode === 'table' || mode === 'massage') {
    const shot = mode === 'table' ? wipeShot(aspect) : massageShot(aspect);
    return pose(shot.pos, shot.look, shot.fov);
  }
  probe.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
  return { pos: new Vector3(player.x, EYE, player.z), q: probe.quaternion.clone(), fov: walkFov(aspect) };
}

let stage: { gl: WebGLRenderer; scene: Scene } | null = null;

/** 屋角兩個固定機位，各拍「整理前」與「現在」。畫面固定 4:3，各種裝置看到一樣的範圍。 */
export function capture(): [[string, string], [string, string]] {
  const { gl, scene } = stage!, ratio = gl.getPixelRatio(), size = gl.getSize(new Vector2()), cam = new PerspectiveCamera(70, 4 / 3, 0.05, 40);
  gl.setPixelRatio(1); gl.setSize(960, 720, false);
  const views: [Vector3, Vector3][] = [[new Vector3(1.7, 2.45, 2.35), new Vector3(-0.8, 0.45, 0)], [new Vector3(-1.95, 2.65, 0.3), new Vector3(0.7, 0.35, 1.7)]];
  const shoot = () => views.map(([from, to]) => {
    cam.position.copy(from); cam.lookAt(to);
    gl.shadowMap.needsUpdate = true; gl.render(scene, cam);
    return gl.domElement.toDataURL('image/jpeg', 0.86);
  });
  const after = shoot(), restoreDust = showInitialDust(), restoreItems = showStarts();
  const before = shoot();
  restoreItems(); restoreDust();
  gl.setPixelRatio(ratio); gl.setSize(size.x, size.y, false); shadows.dirty = 3;
  return [[before[0]!, after[0]!], [before[1]!, after[1]!]];
}

export function CameraRig() {
  const { camera, size, gl, scene } = useThree();
  const mode = useGame((s) => s.mode);
  const blend = useRef({ t: 1 }), from = useRef<Pose | null>(null), last = useRef<Mode>('walk');
  useEffect(() => {
    stage = { gl, scene };
    if (last.current === mode) return;
    last.current = mode;
    const lens = camera as PerspectiveCamera;
    from.current = { pos: camera.position.clone(), q: camera.quaternion.clone(), fov: lens.fov };
    blend.current.t = 0;
    const tween = gsap.to(blend.current, { t: 1, duration: reducedMotion() ? 0.001 : 0.8, ease: 'power2.inOut', onComplete: () => { if (mode !== 'table' && mode !== 'massage') useGame.setState({ moving: false }); } });      // 擦桌子、按摩要等手放好（interact.tsx）
    return () => { tween.kill(); };
  }, [mode, camera, gl, scene]);
  useFrame(({ gl: r }, raw) => {
    const dt = Math.min(raw, 0.05), s = useGame.getState(), aspect = size.width / size.height;
    if (s.mode === 'walk' && !s.moving && s.phase === 'play') { step(dt, obstacles()); walked(player.x, player.z, surfaceAt(player.x, player.z)); }
    else if (s.phase === 'play') walkReset();
    const to = modePose(s.mode, aspect), k = blend.current.t, f = from.current, lens = camera as PerspectiveCamera;
    if (f && k < 1) { camera.position.lerpVectors(f.pos, to.pos, k); camera.quaternion.slerpQuaternions(f.q, to.q, k); }
    else { camera.position.copy(to.pos); camera.quaternion.copy(to.q); }
    const fov = f && k < 1 ? f.fov + (to.fov - f.fov) * k : to.fov;
    if (lens.fov !== fov) { lens.fov = fov; lens.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
    r.shadowMap.autoUpdate = false; if (shadows.dirty > 0) { shadows.dirty--; r.shadowMap.needsUpdate = true; }
  }, -1);
  return null;
}
