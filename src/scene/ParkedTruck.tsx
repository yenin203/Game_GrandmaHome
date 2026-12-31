// 開車回來停在稻埕的小貨車（只有外觀），車下一片接地陰影；下車走開時左門開著再關上。
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useState } from 'react';
import { CanvasTexture, type Group, type Object3D } from 'three';
import { parked } from '../courtyard-layout';
import { useGame } from '../store';
import { canvas } from './textures';
import { DOOR_OPEN, loadTruck } from './truck';

export function ParkedTruck() {
  const drove = useGame((s) => s.drove), gl = useThree((s) => s.gl);
  const [truck, setTruck] = useState<Group | null>(null), [door, setDoor] = useState<Object3D | null>(null);
  const blob = useMemo(() => {
    const [c, g] = canvas(128, 128), grad = g.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, 'rgba(40,20,10,0.6)'); grad.addColorStop(0.7, 'rgba(40,20,10,0.4)'); grad.addColorStop(1, 'rgba(40,20,10,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new CanvasTexture(c);
  }, []);
  useEffect(() => {
    if (!drove) return;
    let live = true;
    void loadTruck(gl, 'parked').then((t) => { if (live) { setTruck(t); setDoor(t.getObjectByName('door-left') ?? null); } });
    return () => { live = false; };
  }, [drove, gl]);
  useFrame((_, dt) => { if (door) door.rotation.y += ((parked.door ? DOOR_OPEN : 0) - door.rotation.y) * (1 - Math.exp(-dt * 6)); });
  if (!drove) return null;
  return (
    <group position={[parked.x, 0, parked.z]} rotation-y={parked.yaw}>
      <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position-y={0.006}><planeGeometry args={[4.3, 2.2]} /><meshBasicMaterial map={blob} transparent depthWrite={false} /></mesh>
      {truck && <primitive object={truck} />}
    </group>
  );
}
