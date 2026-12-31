// 一叢葉子：很多小葉片分成幾團，比一整顆球自然；一叢只用一次繪製。
import { useLayoutEffect, useRef } from 'react';
import { Color, DoubleSide, InstancedMesh, Object3D } from 'three';
import { rand } from './textures';

export function Foliage({ at, radius, count, leaf }: { at: [number, number, number]; radius: number; count: number; leaf: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new Object3D(), color = new Color(), pick = () => rand() * 2 - 1;
    const clumps = Array.from({ length: 8 }, () => [pick() * radius * 0.65, pick() * radius * 0.45, pick() * radius * 0.65] as const);
    for (let i = 0; i < count; i++) {
      const c = clumps[i % clumps.length]!;
      o.position.set(c[0] + pick() * radius * 0.45, c[1] + pick() * radius * 0.35, c[2] + pick() * radius * 0.45);
      o.rotation.set(pick() * 1.4, rand() * 6.28, pick() * 1.4); o.scale.set(1, 0.55, 1).multiplyScalar(0.7 + rand() * 0.6); o.updateMatrix();
      ref.current!.setMatrixAt(i, o.matrix);
      ref.current!.setColorAt(i, color.setHSL(0.25 + rand() * 0.07, 0.38, 0.26 + rand() * 0.2));
    }
    ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere();
  }, [radius, count]);
  return <instancedMesh ref={ref} position={at} args={[undefined, undefined, count]}><circleGeometry args={[leaf, 7]} /><meshStandardMaterial side={DoubleSide} roughness={0.8} /></instancedMesh>;
}
