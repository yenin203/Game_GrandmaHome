// 三輪車的模型（進遊戲後才載入）、把手上的雙手、騎乘時的鏡頭。
import { useFrame } from '@react-three/fiber';
import { useEffect, useRef, useState } from 'react';
import { Mesh, Quaternion, Vector3, type Group, type Object3D, type PerspectiveCamera } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { trikeRolling, trikeStop } from '../audio/moves';
import { player } from '../player/move';
import { useGame } from '../store';
import { measureGrips, trikeArms, updateTrikeHands } from './trike-hands';
import { shadows } from './Items';
import { FRONT_R, RIDE_PITCH, stepTrike, trike } from './trike';

const EYE = 1.1, BEHIND = 0.55, REAR_R = 0.089;
/** 轉軸方向（models-yard.json）。 */
const FORK = new Vector3(0, 0.9783, -0.2071).normalize(), AXLE = new Vector3(1, 0, 0);
let model: Group | null = null, loading = false;
const q = new Quaternion();
function spin(name: string, axis: Vector3, angle: number): void {
  model?.getObjectByName(name)?.quaternion.copy(q.setFromAxisAngle(axis, angle));
}

export function Tricycle() {
  const playing = useGame((s) => s.phase === 'play');
  const [ready, setReady] = useState(!!model);
  const blend = useRef({ t: 1, from: new Vector3(), q: new Quaternion(), riding: false });
  useEffect(() => {
    if (!playing || model || loading) return;
    const timer = window.setTimeout(() => {
      loading = true;
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/yard/tricycle.glb`).then((gltf) => {
        model = gltf.scene;
        model.traverse((o: Object3D) => { if ((o as Mesh).isMesh) o.castShadow = o.receiveShadow = true; });
        measureGrips(model);
        setReady(true); useGame.setState({ trikeReady: true });
      }, (e: unknown) => { loading = false; console.error('三輪車模型載入失敗', e); });
    }, 600);
    return () => clearTimeout(timer);
  }, [playing]);

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05), s = useGame.getState(), b = blend.current, riding = s.mode === 'ride' && s.phase === 'play';
    if (riding && !s.moving) stepTrike(dt);
    if (model) {
      model.position.set(trike.x, 0, trike.z); model.rotation.y = trike.yaw + Math.PI;
      spin('fork', FORK, trike.fork); spin('wheel-front', AXLE, trike.wheel / FRONT_R); spin('crank', AXLE, trike.wheel / FRONT_R);
      spin('wheel-rear-left', AXLE, trike.wheel / REAR_R); spin('wheel-rear-right', AXLE, trike.wheel / REAR_R);
      if (riding) shadows.dirty = 2;
    }
    if (riding && !b.riding) { b.t = 0; b.from.copy(camera.position); b.q.copy(camera.quaternion); }
    b.riding = riding;
    if (!riding) { trikeStop(); updateTrikeHands(camera, false); return; }
    trikeRolling(Math.abs(trike.v) / 1.8, trike.wheel / FRONT_R);
    // CameraRig 之後蓋上騎乘視角
    b.t = Math.min(1, b.t + dt / 0.6);
    const k = b.t * b.t * (3 - 2 * b.t), at = new Vector3(trike.x + Math.sin(trike.yaw) * BEHIND, EYE, trike.z + Math.cos(trike.yaw) * BEHIND);
    player.pitch = Math.min(RIDE_PITCH[1], Math.max(RIDE_PITCH[0], player.pitch));      // 上車的過場中也擋
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
    if (k < 1) { q.copy(camera.quaternion); camera.quaternion.slerpQuaternions(b.q, q, k); at.lerpVectors(b.from, at, k); }
    camera.position.copy(at); (camera as PerspectiveCamera).updateMatrixWorld();
    updateTrikeHands(camera, true);
  });
  return ready && model ? <><primitive object={model} /><primitive object={trikeArms} /></> : null;
}
