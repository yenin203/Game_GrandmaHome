// 正廳：四面紅磚牆、門、木窗櫺、磨石子地、木梁天花板、案桌上方的畫與時鐘。
import { useMemo } from 'react';
import { AdditiveBlending, CanvasTexture, DoubleSide, RepeatWrapping, SRGBColorSpace, TextureLoader } from 'three';
import { DADO, HALL_WALL } from './hall-wall';
import { ALTAR, ROOM, SILL } from './items-data';
import { brick, canvas, couplet, outdoors, terrazzo, wood } from './textures';

export const BACK_Z = ROOM.z0;
const WOOD = '#6b3d26';
type V3 = [number, number, number];

function Box({ p, s, c, cast = false }: { p: V3; s: V3; c: string; cast?: boolean }) {
  return <mesh position={p} castShadow={cast} receiveShadow><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.7} /></mesh>;
}
/** 一塊朝屋內的磚牆；貼圖依實際尺寸重複，磚塊大小才一致。 */
function Wall(props: { p: V3; ry: number; w: number; h: number }) {
  return HALL_WALL === 'brick' ? <BrickWall {...props} /> : <PaintedWall {...props} />;
}
/** 一張牆裙寬 1 高 0.9 公尺；白灰一張 1.7 公尺。 */
function plate(name: string, w: number, h: number, tile: [number, number]) {
  const t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.webp`);
  t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = SRGBColorSpace; t.repeat.set(w / tile[0], h / tile[1]);
  return t;
}
/** 下半牆裙、上半米白。整片在牆裙高度以上的（門上那段）只有白灰。 */
function PaintedWall({ p, ry, w, h }: { p: V3; ry: number; w: number; h: number }) {
  const bottom = p[1] - h / 2, low = Math.max(0, DADO - bottom), high = h - low;
  const maps = useMemo(() => ({ low: low ? plate(HALL_WALL, w, low, [1, DADO]) : null, high: plate('plaster', w, high, [1.7, 1.7]) }), [w, low, high]);
  const part = (map: NonNullable<typeof maps.low>, height: number, y: number, glow: number) => (
    <mesh position={[p[0], y, p[2]]} rotation-y={ry} receiveShadow><planeGeometry args={[w, height]} /><meshStandardMaterial map={map} roughness={0.95} emissive="#ffffff" emissiveMap={map} emissiveIntensity={glow} /></mesh>
  );
  return <>{maps.low && part(maps.low, low, bottom + low / 2, 0.15)}{part(maps.high, high, bottom + low + high / 2, 0.2)}</>;
}
function BrickWall({ p, ry, w, h }: { p: V3; ry: number; w: number; h: number }) {
  const map = useMemo(() => brick(w, h), [w, h]);
  return <mesh position={p} rotation-y={ry} receiveShadow><planeGeometry args={[w, h]} /><meshStandardMaterial map={map} roughness={0.95} /></mesh>;
}
/** 木窗櫺，本地座標面向 +Z。 */
function Window({ p, ry = 0, w = 0.7, h = 0.8 }: { p: V3; ry?: number; w?: number; h?: number }) {
  const view = useMemo(() => outdoors(224, 256), []);
  return (
    <group position={p} rotation-y={ry}>
      <mesh position-z={0.005}><planeGeometry args={[w, h]} /><meshBasicMaterial map={view} toneMapped={false} /></mesh>
      {[-2, -1, 0, 1, 2].map((i) => <Box key={i} p={[i * w * 0.18, 0, 0.02]} s={[0.035, h, 0.025]} c={WOOD} />)}
      {[-h / 2, 0, h / 2].map((y) => <Box key={y} p={[0, y, 0.03]} s={[w + 0.08, 0.05, 0.045]} c={WOOD} />)}
      {[-w / 2, w / 2].map((x) => <Box key={x} p={[x, 0, 0.03]} s={[0.055, h + 0.06, 0.045]} c={WOOD} />)}
    </group>
  );
}
/** 風景畫：遠山與太陽。 */
function painting(warm: boolean): CanvasTexture {
  const [c, g] = canvas(128, 96);
  g.fillStyle = warm ? '#f1dfc0' : '#dde6df'; g.fillRect(0, 0, 128, 96);
  g.fillStyle = '#d96a45'; g.beginPath(); g.arc(warm ? 94 : 30, 28, 11, 0, 7); g.fill();
  for (const [color, base] of [['#8fa89a', 62], ['#5d7d68', 76]] as const) {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, 96);
    for (let x = 0; x <= 128; x += 16) g.lineTo(x, base + Math.sin(x * 0.09 + base) * 14);
    g.lineTo(128, 96); g.fill();
  }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}
function clockFace(): CanvasTexture {
  const [c, g] = canvas(128, 128);
  g.fillStyle = '#fbf3df'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = '#3a2416'; g.lineWidth = 4;
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.beginPath(); g.moveTo(64 + Math.sin(a) * 48, 64 - Math.cos(a) * 48); g.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); g.stroke(); }
  g.lineWidth = 6; g.beginPath(); g.moveTo(64, 26); g.lineTo(64, 64); g.lineTo(92, 80); g.stroke();
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

export function Room() {
  const { x0, x1, z0, z1, h, door, doorH } = ROOM, width = x1 - x0, depth = z1 - z0, mz = (z0 + z1) / 2;
  const tex = useMemo(() => ({
    floor: terrazzo(width * 1.7, depth * 1.7), ceiling: wood('#9a6a40', '#4a2a14'), pics: [painting(true), painting(false)], clock: clockFace(),
    top: couplet('闔家平安', 256, 72), left: couplet('風調雨順', 72, 320), right: couplet('國泰民安', 72, 320), spring: couplet('春', 128, 128),
    shaft: (() => { const [c, g] = canvas(64, 256), l = g.createLinearGradient(0, 0, 0, 256); l.addColorStop(0, '#6a5230'); l.addColorStop(1, '#000'); g.fillStyle = l; g.fillRect(0, 0, 64, 256); const s = g.createLinearGradient(0, 0, 64, 0); s.addColorStop(0, '#000'); s.addColorStop(0.3, '#0000'); s.addColorStop(0.7, '#0000'); s.addColorStop(1, '#000'); g.fillStyle = s; g.fillRect(0, 0, 64, 256); return new CanvasTexture(c); })(),
  }), [width, depth]);
  const side = (w: number) => (w - door) / 1;
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, mz]} receiveShadow><planeGeometry args={[width, depth]} /><meshStandardMaterial map={tex.floor} roughness={0.55} /></mesh>
      <mesh rotation-x={Math.PI / 2} position={[0, h, mz]}><planeGeometry args={[width, depth]} /><meshStandardMaterial map={tex.ceiling} roughness={0.9} emissive="#5a3a20" emissiveIntensity={0.35} /></mesh>
      {[-0.6, 0.5, 1.6].map((z) => <Box key={z} p={[0, h - 0.07, z]} s={[width, 0.14, 0.12]} c={WOOD} />)}
      {/* 北牆（門）、南牆、西牆、東牆 */}
      <Wall p={[(x0 - door) / 2, doorH / 2, z0]} ry={0} w={side(-x0)} h={doorH} />
      <Wall p={[(x1 + door) / 2, doorH / 2, z0]} ry={0} w={side(x1)} h={doorH} />
      <Wall p={[0, (h + doorH) / 2, z0]} ry={0} w={width} h={h - doorH} />
      <Wall p={[0, h / 2, z1]} ry={Math.PI} w={width} h={h} />
      <Wall p={[x0, h / 2, mz]} ry={Math.PI / 2} w={depth} h={h} />
      <Wall p={[x1, h / 2, mz]} ry={-Math.PI / 2} w={depth} h={h} />

      {[-door, door].map((x) => <Box key={x} p={[x, doorH / 2, z0]} s={[0.09, doorH, 0.16]} c={WOOD} cast />)}
      <Box p={[0, doorH + 0.04, z0]} s={[door * 2 + 0.12, 0.09, 0.16]} c={WOOD} />
      <Box p={[0, 0.02, z0]} s={[door * 2, 0.04, 0.14]} c="#8d8678" />
      {([[-door - 0.18, tex.left], [door + 0.18, tex.right]] as const).map(([x, map]) => <mesh key={x} position={[x, 1.3, z0 + 0.005]}><planeGeometry args={[0.18, 0.8]} /><meshStandardMaterial map={map} roughness={0.9} /></mesh>)}
      <mesh position={[0, 2.22, z0 + 0.005]}><planeGeometry args={[0.72, 0.2]} /><meshStandardMaterial map={tex.top} roughness={0.9} /></mesh>
      <Window p={[-1.45, 1.4, z0]} />
      <Window p={[1.45, 1.4, z0]} />
      <Window p={[x0, 1.5, 1.4]} ry={Math.PI / 2} w={0.8} />
      <Window p={[x1, SILL.top + 0.48, SILL.z]} ry={-Math.PI / 2} w={0.55} h={0.8} />
      {/* 南牆：畫、時鐘、春字 */}
      {[-0.55, 0.95].map((x, i) => (
        <group key={x} position={[x, 1.75, z1 - 0.02]} rotation-y={Math.PI}>
          <Box p={[0, 0, 0]} s={[0.56, 0.44, 0.03]} c={WOOD} />
          <mesh position-z={0.017}><planeGeometry args={[0.5, 0.38]} /><meshStandardMaterial map={tex.pics[i]!} roughness={0.8} /></mesh>
        </group>
      ))}
      <group position={[ALTAR.x - 0.15, 2.2, z1 - 0.03]} rotation-y={Math.PI}>
        <mesh rotation-x={Math.PI / 2}><cylinderGeometry args={[0.19, 0.19, 0.05, 32]} /><meshStandardMaterial color={WOOD} /></mesh>
        <mesh position-z={0.027}><circleGeometry args={[0.165, 32]} /><meshStandardMaterial map={tex.clock} /></mesh>
      </group>
      <mesh position={[-1.35, 1.35, z1 - 0.005]} rotation={[0, Math.PI, Math.PI / 4]}><planeGeometry args={[0.34, 0.34]} /><meshStandardMaterial map={tex.spring} /></mesh>
      {/* 吊燈泡 */}
      <Box p={[0, h - 0.22, 0.5]} s={[0.012, 0.34, 0.012]} c="#2a1a10" />
      <mesh position={[0, h - 0.43, 0.5]}><sphereGeometry args={[0.055, 16, 12]} /><meshBasicMaterial color="#ffe9b0" toneMapped={false} /></mesh>
      {/* 門口斜射進來的午後光 */}
      <mesh position={[0.25, 0.008, z0 + 0.85]} rotation={[-Math.PI / 2, 0, 0.28]}><planeGeometry args={[1, 1.7]} /><meshBasicMaterial map={tex.shaft} blending={AdditiveBlending} transparent depthWrite={false} opacity={0.6} side={DoubleSide} /></mesh>
    </group>
  );
}
