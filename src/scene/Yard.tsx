// 三合院的外面：稻埕、簷廊、紅磚外牆、紅瓦斜屋頂、兩側護龍、矮牆、曬菜脯的竹篩、遠山。
// 走動和開車看到的是同一套（屋內座標）。
import { useLayoutEffect, useMemo, useRef } from 'react';
import { DoubleSide, InstancedMesh, Object3D, Vector2, type Group } from 'three';
import { mergeStatic } from './merge-static';
import { ParkedTruck } from './ParkedTruck';
import { DoorPanel } from '../rooms/DoorPanel';
import { PILLARS, PORCH_Z, PROPS, TRAYS } from '../courtyard-layout';
import { Foliage } from './Foliage';
import { ROOM } from './items-data';
import { brick, couplet, floral, rand, terrazzo, tiles } from './textures';

type V3 = [number, number, number];
const WOOD = '#6b3d26';
const FRONT = ROOM.z0 - 0.16;

function Box({ p, s, c, ry = 0 }: { p: V3; s: V3; c: string; ry?: number }) {
  return <mesh position={p} rotation-y={ry}><boxGeometry args={s} /><meshStandardMaterial color={c} roughness={0.75} /></mesh>;
}
/** 一塊磚面：p 是中心，ry 決定朝向。 */
function Brick({ p, ry, w, h }: { p: V3; ry: number; w: number; h: number }) {
  const map = useMemo(() => brick(w, h), [w, h]);
  return <mesh position={p} rotation-y={ry} receiveShadow><planeGeometry args={[w, h]} /><meshStandardMaterial map={map} roughness={0.95} /></mesh>;
}
/** 斜屋面：沿本地 x 延伸，從屋簷 (z0, y0) 升到屋脊 (z1, y1)。 */
function Slope({ x = 0, w, z0, y0, z1, y1 }: { x?: number; w: number; z0: number; y0: number; z1: number; y1: number }) {
  const len = Math.hypot(z1 - z0, y1 - y0), map = useMemo(() => tiles(w * 1.4, len * 1.4), [w, len]);
  return <mesh position={[x, (y0 + y1) / 2, (z0 + z1) / 2]} rotation-x={Math.atan2(z1 - z0, y1 - y0)}><planeGeometry args={[w, len]} /><meshStandardMaterial map={map} roughness={0.8} side={DoubleSide} /></mesh>;
}
/** 木窗或木門，面向本地 -Z。 */
function Shutter({ x, y, w, h, door = false }: { x: number; y: number; w: number; h: number; door?: boolean }) {
  return (
    <group position={[x, y, 0]}>
      <Box p={[0, 0, 0]} s={[w, h, 0.05]} c={door ? '#7d4a2e' : '#e9d9ae'} />
      {!door && [-2, -1, 0, 1, 2].map((i) => <Box key={i} p={[i * w * 0.18, 0, -0.03]} s={[0.035, h, 0.025]} c={WOOD} />)}
      {[-h / 2, h / 2].map((dy) => <Box key={dy} p={[0, dy, -0.035]} s={[w + 0.08, 0.06, 0.05]} c={WOOD} />)}
      {[-w / 2, w / 2, ...(door ? [0] : [])].map((dx) => <Box key={dx} p={[dx, 0, -0.035]} s={[0.055, h, 0.05]} c={WOOD} />)}
    </group>
  );
}
function Tray({ x, z }: { x: number; z: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new Object3D();
    for (let i = 0; i < 34; i++) {
      const a = rand() * 6.28, r = Math.sqrt(rand()) * 0.24;
      o.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r); o.rotation.y = rand() * 3; o.updateMatrix(); ref.current!.setMatrixAt(i, o.matrix);
    }
    ref.current!.instanceMatrix.needsUpdate = true; ref.current!.computeBoundingSphere();
  }, []);
  return (
    <group position={[x, 0.5, z]}>
      <mesh><cylinderGeometry args={[0.3, 0.28, 0.04, 20]} /><meshStandardMaterial color="#b58a4c" /></mesh>
      <mesh rotation-x={Math.PI / 2} position-y={0.025}><torusGeometry args={[0.29, 0.022, 6, 24]} /><meshStandardMaterial color="#7c5428" /></mesh>
      <instancedMesh ref={ref} args={[undefined, undefined, 34]}><boxGeometry args={[0.09, 0.02, 0.025]} /><meshStandardMaterial color="#e8913a" /></instancedMesh>
      <Box p={[0, -0.05, 0]} s={[0.56, 0.05, 0.12]} c="#8a5c34" />
      {[-0.23, 0.23].map((dx) => <Box key={dx} p={[dx, -0.28, 0]} s={[0.05, 0.44, 0.1]} c="#6e4526" />)}
    </group>
  );
}
/** 曬衣竿與花布、水缸、盆栽、竹椅。 */
function Props() {
  const cloth = useMemo(() => floral(), []);
  const { x, z0, z1 } = PROPS.pole, bamboo = '#c7a45a';
  const rod = (key: string, p: V3, len: number, rot: V3, r = 0.028) => <mesh key={key} position={p} rotation={rot}><cylinderGeometry args={[r, r, len, 8]} /><meshStandardMaterial color={bamboo} roughness={0.6} /></mesh>;
  return (
    <group>
      {[z0, z1].flatMap((z) => [-1, 1].map((k) => rod(`leg${z}${k}`, [x + k * 0.14, 0.9, z], 1.86, [0, 0, k * 0.16])))}
      {rod('bar', [x, 1.76, (z0 + z1) / 2], z1 - z0 + 0.3, [Math.PI / 2, 0, 0])}
      {([[z0 + 0.9, 1.1, '#ffffff'], [z0 + 2.3, 0.8, '#b9d4e8'], [z1 - 0.6, 0.6, '#f3ead6']] as const).map(([z, w, tint], i) => (
        <mesh key={z} position={[x, 1.28, z]} rotation-y={Math.PI / 2}><planeGeometry args={[w, 0.95]} /><meshStandardMaterial map={i === 0 ? cloth : null} color={tint} side={DoubleSide} roughness={0.95} /></mesh>
      ))}
      {PROPS.jars.map(([jx, jz]) => (
        <group key={jz} position={[jx, 0, jz]}>
          <mesh><latheGeometry args={[[[0, 0], [0.2, 0], [0.3, 0.14], [0.34, 0.34], [0.3, 0.54], [0.22, 0.62], [0.24, 0.67]].map(([r, y]) => new Vector2(r, y)), 20]} /><meshStandardMaterial color="#6a4330" roughness={0.45} side={DoubleSide} /></mesh>
          <mesh position-y={0.69}><cylinderGeometry args={[0.27, 0.27, 0.045, 20]} /><meshStandardMaterial color="#a8793f" /></mesh>
        </group>
      ))}
      {PROPS.pots.map(([px, pz], i) => (
        <group key={`${px}${pz}`} position={[px, 0, pz]}>
          <mesh position-y={0.13}><cylinderGeometry args={[0.16, 0.12, 0.26, 14]} /><meshStandardMaterial color={i % 2 ? '#9a5a3a' : '#7d6a58'} roughness={0.85} /></mesh>
          <Foliage at={[0, 0.42, 0]} radius={0.18 + (i % 3) * 0.03} count={120} leaf={0.06} />
        </group>
      ))}
      {PROPS.chairs.map(([cx, cz]) => (
        <group key={cx} position={[cx, 0, cz]}>
          <Box p={[0, 0.36, 0]} s={[0.4, 0.035, 0.38]} c={bamboo} />
          {[-1, 1].flatMap((i) => [-1, 1].map((k) => rod(`c${i}${k}`, [i * 0.18, k > 0 ? 0.37 : 0.18, k * 0.17], k > 0 ? 0.74 : 0.36, [0, 0, 0], 0.022)))}
          {[0.54, 0.68].map((y) => <Box key={y} p={[0, y, 0.17]} s={[0.38, 0.05, 0.02]} c={bamboo} />)}
        </group>
      ))}
    </group>
  );
}

export function Yard({ drive = false }: { drive?: boolean }) {
  const tex = useMemo(() => ({ ground: brick(26, 24), porch: terrazzo(30, 3.6), top: couplet('闔家平安', 256, 72), left: couplet('風調雨順', 72, 320), right: couplet('國泰民安', 72, 320) }), []);
  const { door, doorH } = ROOM, side = (9 - door);
  // 不會動的東西依材質併起來畫
  const still = useRef<Group>(null);
  useLayoutEffect(() => mergeStatic(still.current!), []);
  return (
    <group>
      <group ref={still}>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.05, -10]}><planeGeometry args={[60, 60]} /><meshStandardMaterial color="#8fa866" /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.012, -12.75]}><planeGeometry args={[26, 23]} /><meshStandardMaterial map={tex.ground} roughness={0.95} /></mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.004, (PORCH_Z + ROOM.z0) / 2]} receiveShadow><planeGeometry args={[19.2, ROOM.z0 - PORCH_Z]} /><meshStandardMaterial map={tex.porch} roughness={0.7} /></mesh>
      {/* 正身外牆（朝稻埕） */}
      <Brick p={[-door - side / 2, 1.45, FRONT]} ry={Math.PI} w={side} h={2.9} />
      {/* +x 這一段開了阿嬤房間的門（x 3.75 到 4.95） */}
      <Brick p={[(door + 3.75) / 2, 1.45, FRONT]} ry={Math.PI} w={3.75 - door} h={2.9} />
      <Brick p={[(4.95 + 9) / 2, 1.45, FRONT]} ry={Math.PI} w={9 - 4.95} h={2.9} />
      <Brick p={[4.35, (2.9 + 2.05) / 2, FRONT]} ry={Math.PI} w={1.2} h={2.9 - 2.05} />
      {[3.72, 4.98].map((x) => <Box key={x} p={[x, 1.025, FRONT - 0.02]} s={[0.1, 2.05, 0.08]} c={WOOD} />)}
      <Box p={[4.35, 2.1, FRONT - 0.02]} s={[1.36, 0.1, 0.08]} c={WOOD} />
      <Brick p={[0, (2.9 + doorH) / 2, FRONT]} ry={Math.PI} w={door * 2} h={2.9 - doorH} />
      {[-9.02, 9.02].map((x) => <Brick key={x} p={[x, 1.45, 1]} ry={x < 0 ? -Math.PI / 2 : Math.PI / 2} w={4.6} h={2.9} />)}
      <group position-z={FRONT - 0.03}>
        {[-7.4, -4.6, -1.45, 1.45, 7.4].map((x) => <Shutter key={x} x={x} y={1.4} w={0.7} h={0.8} />)}
        {[-6, 6].map((x) => <Shutter key={x} x={x} y={1.0} w={1.1} h={2} door />)}
      </group>
      {[-door, door].map((x) => <Box key={x} p={[x, doorH / 2, FRONT - 0.02]} s={[0.12, doorH, 0.08]} c={WOOD} />)}
      <Box p={[0, doorH + 0.05, FRONT - 0.02]} s={[door * 2 + 0.2, 0.12, 0.08]} c={WOOD} />
      {/* 門口春聯 */}
      {([[-door - 0.17, 1.3, 0.18, 0.8, tex.left], [door + 0.17, 1.3, 0.18, 0.8, tex.right], [0, doorH + 0.24, 0.72, 0.2, tex.top]] as const).map(([x, y, w, h, map]) => (
        <mesh key={`${x}${y}`} position={[x, y, FRONT - 0.07]} rotation-y={Math.PI}><planeGeometry args={[w, h]} /><meshStandardMaterial map={map} roughness={0.9} /></mesh>
      ))}
      {/* 簷廊柱、橫梁與屋頂 */}
      {PILLARS.map((x) => <group key={x}><Box p={[x, 1.25, PORCH_Z]} s={[0.17, 2.5, 0.17]} c="#8f3a26" /><Box p={[x, 0.08, PORCH_Z]} s={[0.28, 0.16, 0.28]} c="#8d8678" /></group>)}
      <Box p={[0, 2.54, PORCH_Z]} s={[19, 0.14, 0.14]} c="#8f3a26" />
      <Slope w={19.6} z0={PORCH_Z - 0.45} y0={2.52} z1={0.9} y1={4.3} />
      <Slope w={19.6} z0={3.6} y0={3.2} z1={0.9} y1={4.3} />
      <Box p={[0, 4.34, 0.9]} s={[19.9, 0.16, 0.22]} c="#8a2f1e" />
      {[-9.7, 9.7].map((x) => <Box key={x} p={[x, 4.46, 0.9]} s={[0.5, 0.14, 0.26]} c="#8a2f1e" />)}
      {/* 左右護龍 */}
      {[-1, 1].map((k) => {
        // +x 護龍裡是廚房：往外加寬到 14.15，內牆開門（z -6.35 到 -5.15）
        const kitchen = k > 0, outer = kitchen ? 14.15 : 12.5, mid = kitchen ? 11.85 : 11.05, half = kitchen ? 2.8 : 2;
        return (
          <group key={k}>
            {kitchen ? (
              <>
                <Brick p={[9.59, 1.35, -11.175]} ry={-Math.PI / 2} w={9.65} h={2.7} />
                <Brick p={[9.59, 1.35, -4.325]} ry={-Math.PI / 2} w={1.65} h={2.7} />
                <Brick p={[9.59, 2.375, -5.75]} ry={-Math.PI / 2} w={1.2} h={0.65} />
                {[-6.38, -5.12].map((z) => <Box key={z} p={[9.56, 1.025, z]} s={[0.1, 2.05, 0.1]} c={WOOD} />)}
                <Box p={[9.56, 2.1, -5.75]} s={[0.1, 0.1, 1.36]} c={WOOD} />
              </>
            ) : <Brick p={[k * 9.6, 1.35, -9.75]} ry={-k * Math.PI / 2} w={12.5} h={2.7} />}
            <Brick p={[k * (9.6 + outer) / 2, 1.35, -16]} ry={Math.PI} w={outer - 9.6} h={2.7} />
            <Brick p={[k * outer, 1.35, -9.75]} ry={k * Math.PI / 2} w={12.5} h={2.7} />
            <group position={[k * 9.57, 0, -9.75]} rotation-y={k * Math.PI / 2}>
              {(kitchen ? [4] : [-4, 4]).map((x) => <Shutter key={x} x={x} y={1.4} w={0.8} h={0.8} />)}
              <Shutter x={0} y={1.0} w={1.1} h={2} door />
            </group>
            <group position={[k * mid, 0, -9.75]} rotation-y={k * Math.PI / 2}>
              <Slope w={13.1} z0={-half} y0={2.6} z1={0} y1={3.55} />
              <Slope w={13.1} z0={half} y0={2.6} z1={0} y1={3.55} />
              <Box p={[0, 3.6, 0]} s={[13.3, 0.14, 0.2]} c="#8a2f1e" />
            </group>
          </group>
        );
      })}
      {/* 矮牆（西邊留入口） */}
      {[-1, 1].map((k) => (
        <group key={k}>
          <Brick p={[k * 7.6, 0.4, -23.7]} ry={0} w={10.8} h={0.8} />
          <Box p={[k * 7.6, 0.86, -23.75]} s={[10.9, 0.12, 0.28]} c="#c8654a" />
          <Box p={[k * 7.6, 0.4, -23.82]} s={[10.8, 0.8, 0.1]} c="#a94c38" />
          <Box p={[k * 2.2, 0.55, -23.75]} s={[0.34, 1.1, 0.34]} c="#c8654a" />
          <Box p={[k * 13, 0.4, -19.8]} s={[0.2, 0.8, 7.8]} c="#b8533a" />
          <Box p={[k * 13, 0.86, -19.8]} s={[0.3, 0.12, 7.9]} c="#c8654a" />
        </group>
      ))}
      {TRAYS.map(([x, z]) => <Tray key={x} x={x} z={z} />)}
      <Props />
      {/* 樹與遠山 */}
      {!drive && [[-17, -12, 2.2], [17, -8, 2.6], [-14, -30, 3], [9, -31, 2.4], [20, -24, 2.8]].map(([x, z, r]) => (
        <group key={x} position={[x!, 0, z!]}>
          <mesh position-y={r! * 0.6}><cylinderGeometry args={[0.14, 0.3, r! * 1.3, 8]} /><meshStandardMaterial color="#6f4a2e" /></mesh>
          {[-1, 1].map((k) => <mesh key={k} position={[k * r! * 0.22, r! * 1.15, 0]} rotation-z={-k * 0.7}><cylinderGeometry args={[0.06, 0.1, r! * 0.7, 6]} /><meshStandardMaterial color="#6f4a2e" /></mesh>)}
          <Foliage at={[0, r! * 1.55, 0]} radius={r!} count={520} leaf={r! * 0.11} />
        </group>
      ))}
      {!drive && [[-40, -80, 20], [10, -95, 28], [55, -70, 18], [-80, -20, 22], [80, -10, 24]].map(([x, z, h]) => <mesh key={x} position={[x!, h! / 4 - 0.5, z!]}><coneGeometry args={[h!, h! / 2, 7]} /><meshStandardMaterial color="#86a595" flatShading /></mesh>)}
      </group>
      <DoorPanel kind="kitchen" />
      <DoorPanel kind="bedroom" />
      {!drive && <ParkedTruck />}
    </group>
  );
}
