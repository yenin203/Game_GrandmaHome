import { useFrame } from '@react-three/fiber';
import { grandma, poseGrandma } from './grandma-model';

export function Grandma() {
  useFrame(({ clock }, dt) => poseGrandma(clock.elapsedTime, Math.min(dt, 0.05)));
  return <primitive object={grandma} />;
}
