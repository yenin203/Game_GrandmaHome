// 飯桌、菜櫥、矮櫃、窗台、藤椅、板凳、案桌、阿嬤的矮凳。
import { useMemo } from 'react';
import { TV } from '../courtyard-layout';
import { Foliage } from './Foliage';
import { ALTAR, BENCH, CHAIR, CUPBOARD, LOWCAB, SILL, STOOL, TABLE } from './items-data';
import { wood } from './textures';

export function Furniture() {
  const m = useMemo(() => ({ table: wood('#8a4a26', '#3d1d0c'), cab: wood('#8f5a30', '#452510'), rattan: wood('#c59455', '#7a5226') }), []);
  const part = (key: string, p: [number, number, number], s: [number, number, number], map = m.cab, rough = 0.6) => (
    <mesh key={key} position={p} castShadow receiveShadow><boxGeometry args={s} /><meshStandardMaterial map={map} roughness={rough} /></mesh>
  );
  /** 一塊面板加四支腳。 */
  const bench = (key: string, x: number, z: number, w: number, d: number, top: number, map = m.table, thick = 0.05) => (
    <group key={key}>
      {part(`${key}top`, [x, top - thick / 2, z], [w, thick, d], map, 0.45)}
      {[-1, 1].flatMap((i) => [-1, 1].map((k) => part(`${key}${i}${k}`, [x + i * (w / 2 - 0.05), (top - thick) / 2, z + k * (d / 2 - 0.05)], [0.05, top - thick, 0.05], map)))}
    </group>
  );
  const c = CUPBOARD, l = LOWCAB;
  return (
    <group>
      {bench('table', TABLE.x, TABLE.z, TABLE.w, TABLE.d, TABLE.top)}
      {part('apron-b', [TABLE.x, TABLE.top - 0.09, TABLE.z - TABLE.d / 2 + 0.05], [TABLE.w - 0.14, 0.08, 0.025], m.table)}
      {part('apron-f', [TABLE.x, TABLE.top - 0.09, TABLE.z + TABLE.d / 2 - 0.05], [TABLE.w - 0.14, 0.08, 0.025], m.table)}
      {/* 菜櫥：開放層板，面向屋內 */}
      {[-1, 1].map((i) => part(`side${i}`, [c.x, c.top / 2, c.z + i * (c.w / 2)], [c.d, c.top, 0.04]))}
      {part('back', [c.x - c.d / 2 + 0.01, c.top / 2, c.z], [0.02, c.top, c.w])}
      {[0.06, ...c.shelves, c.top].map((y) => part(`shelf${y}`, [c.x, y - 0.02, c.z], [c.d, 0.04, c.w + 0.04]))}
      {/* 電視兩端的盆栽 */}
      {[-0.82, 0.82].map((dz) => (
        <group key={dz} position={[TV.x - 0.02, 0, TV.z + dz]}>
          <mesh position-y={0.14} castShadow><cylinderGeometry args={[0.15, 0.11, 0.28, 16]} /><meshStandardMaterial color="#9a5a3a" roughness={0.8} /></mesh>
          <Foliage at={[0, 0.44, 0]} radius={0.15} count={110} leaf={0.055} />
        </group>
      ))}
      {/* 矮櫃 */}
      {part('low', [l.x, (l.top - 0.04) / 2, l.z], [l.d, l.top - 0.04, l.w])}
      {part('low-top', [l.x, l.top - 0.02, l.z], [l.d + 0.03, 0.04, l.w + 0.04], m.table)}
      {[-1, 1].map((i) => <mesh key={i} position={[l.x - l.d / 2 - 0.012, l.top * 0.55, l.z + i * 0.05]}><sphereGeometry args={[0.018, 10, 8]} /><meshStandardMaterial color="#d9a94e" metalness={0.6} roughness={0.35} /></mesh>)}
      {part('sill', [SILL.x, SILL.top - 0.025, SILL.z], [SILL.d, 0.05, SILL.w])}
      {/* 藤椅，面向屋內 */}
      {bench('chair', CHAIR.x, CHAIR.z, 0.46, 0.5, CHAIR.seat, m.rattan)}
      {[-1, 1].map((i) => part(`post${i}`, [CHAIR.x + 0.21, 0.68, CHAIR.z + i * 0.23], [0.045, 0.5, 0.045], m.rattan))}
      {[0.64, 0.78, 0.92].map((y) => part(`rail${y}`, [CHAIR.x + 0.22, y, CHAIR.z], [0.025, 0.05, 0.46], m.rattan))}
      {bench('bench', BENCH.x, BENCH.z, BENCH.w, BENCH.d, BENCH.top, m.cab)}
      {bench('altar', ALTAR.x, ALTAR.z, ALTAR.w, ALTAR.d, ALTAR.top, m.table)}
      {part('altar-apron', [ALTAR.x, ALTAR.top - 0.13, ALTAR.z - ALTAR.d / 2 + 0.04], [ALTAR.w - 0.1, 0.14, 0.025], m.table)}
      {bench('stool', STOOL.x, STOOL.z, 0.36, 0.3, STOOL.seat, m.cab, 0.045)}
    </group>
  );
}
