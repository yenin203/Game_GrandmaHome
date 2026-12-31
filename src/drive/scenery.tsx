// 開車那段路：鄉下景物、路口牌子、阿嬤家、停車框。
import { useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Mesh, type Camera, type Group, type Material } from 'three';
import { TO_WORLD } from '../courtyard-layout';
import { Yard } from '../scene/Yard';
import { buildRoad } from './countryside/road-scene.js';
import { buildSign } from './countryside/sign.js';
import { BRANCH, HALF, MAIN, PARK, ROAD } from './road';

/** update 要在鏡頭擺好之後呼叫。 */
export function Scenery({ update }: { update: MutableRefObject<((camera: Camera) => void) | null> }) {
  const scene = useThree((s) => s.scene), yard = useRef<Group>(null);
  const road = useMemo(() => buildRoad({ MAIN, BRANCH, ROAD, HALF }, TO_WORLD), []), sign = useMemo(() => buildSign(), []);
  useEffect(() => {
    scene.fog = road.fog;
    update.current = (camera) => { road.update(camera); if (yard.current) yard.current.visible = !road.homeIsFar(); };
    return () => {
      scene.fog = null; update.current = null; road.dispose();
      sign.traverse((o) => {
        const m = o as Mesh;
        if (!m.isMesh) return;
        const mat = m.material as Material & { map?: { dispose(): void } };
        m.geometry.dispose(); mat.map?.dispose(); mat.dispose();
      });
    };
  }, [road, sign, scene, update]);
  const [px0, px1, pz0, pz1] = PARK;
  return (
    <group>
      <primitive object={road.root} />
      <primitive object={sign} />
      {/* 三合院本身與屋內走出來看到的是同一套 */}
      <group ref={yard} position={[TO_WORLD.x, 0, TO_WORLD.z]} rotation-y={TO_WORLD.rot}><Yard drive /></group>
      <mesh rotation-x={-Math.PI / 2} position={[(px0 + px1) / 2, 0.03, (pz0 + pz1) / 2]}><planeGeometry args={[px1 - px0, pz1 - pz0]} /><meshBasicMaterial color="#ffd86a" transparent opacity={0.45} /></mesh>
    </group>
  );
}
