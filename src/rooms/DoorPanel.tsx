// 房間還沒顯示時，門洞上的一扇關著的木門。
import { useGame } from '../store';
import type { RoomKind } from './rooms-data';

const AT: Record<RoomKind, { p: [number, number, number]; ry: number }> = { kitchen: { p: [9.57, 0, -5.75], ry: -Math.PI / 2 }, bedroom: { p: [4.35, 0, -1.43], ry: Math.PI } };

export function DoorPanel({ kind }: { kind: RoomKind }) {
  const shown = useGame((s) => (kind === 'kitchen' ? s.kitchenShown : s.bedroomShown));
  return (
    <group position={AT[kind].p} rotation-y={AT[kind].ry} visible={!shown}>
      <mesh position={[0, 1.025, 0]}><boxGeometry args={[1.2, 2.05, 0.04]} /><meshStandardMaterial color="#7d4a2e" roughness={0.75} /></mesh>
      <mesh position={[0, 1.025, 0.026]}><boxGeometry args={[0.03, 2.05, 0.015]} /><meshStandardMaterial color="#4e2d1b" roughness={0.75} /></mesh>
    </group>
  );
}
