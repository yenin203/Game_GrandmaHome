// 廚房與阿嬤房間：走近才載入、看得到才顯示；火與水；人在房裡時太陽的陰影跟過去。
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { AdditiveBlending, ConeGeometry, DirectionalLight, Group, Mesh, MeshBasicMaterial, PMREMGenerator, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { radioVolume } from '../audio/rooms';
import { player } from '../player/move';
import { shadows } from '../scene/Items';
import { HOME, objects, quest, unlockQuest, type QuestItem } from '../scene/quest';
import { useGame } from '../store';
import { loadRoom, models, setEnvironment } from './room-models';
import { on, ROOMS, THINGS, type RoomKind } from './rooms-data';

const KINDS: RoomKind[] = ['kitchen', 'bedroom'];
const SUN = new Vector3(-1.4, 3.6, 2.2);
export const inRoom = (kind: RoomKind, x = player.x, z = player.z): boolean => { const r = ROOMS[kind].rect; return x > r[0] && x < r[1] && z > r[2] && z < r[3]; };

/** 人在房裡，或在屋外離門不遠。 */
function seen(kind: RoomKind, already: boolean): boolean {
  if (inRoom(kind)) return true;
  const [x, z] = ROOMS[kind].door, outside = player.z < -1.3 && (kind !== 'kitchen' || player.x < x);
  return outside && Math.hypot(player.x - x, player.z - z) < (already ? 6.2 : 5.5);
}

/** 瓦斯爐兩圈小藍焰。 */
function flames(): Group {
  const one = mergeGeometries(Array.from({ length: 12 }, (_, i) => new ConeGeometry(0.011, 0.042, 5).translate(Math.cos(i * Math.PI / 6) * 0.07, 0.021, Math.sin(i * Math.PI / 6) * 0.07)));
  const material = new MeshBasicMaterial({ color: '#3f86ff', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
  const group = new Group();
  for (const x of [12.15, 12.55]) { const m = new Mesh(one, material); m.position.set(x, 0.945, -4.26); group.add(m); }
  group.visible = false;
  return group;
}

export function Rooms() {
  const { gl, scene } = useThree();
  const fire = useMemo(flames, []), stream = useRef<Mesh>(null), lit = useRef<RoomKind | null>(null);
  useEffect(() => {
    const pmrem = new PMREMGenerator(gl), env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    setEnvironment(env.texture);
    return () => { pmrem.dispose(); };
  }, [gl]);
  useFrame(({ clock }) => {
    const s = useGame.getState();
    if (s.phase !== 'play') return;
    for (const kind of KINDS) {
      const r = models[kind], want = seen(kind, r.group.visible);
      if (want) loadRoom(kind, () => { shadows.dirty = 3; });
      const show = want && r.loaded;
      if (show !== r.group.visible) { r.group.visible = show; shadows.dirty = 3; useGame.setState(kind === 'kitchen' ? { kitchenShown: show } : { bedroomShown: show }); }
      if (r.loaded && inRoom(kind)) unlockQuest(kind === 'kitchen' ? ['mug'] : ['radio', 'slipper']);
    }
    // 找東西的三樣：放在房裡的跟著房間顯示，放在外面或拿在手上的一直看得到
    for (const item of Object.keys(HOME) as QuestItem[]) {
      const o = objects[item], carried = quest.item === item && (quest.stage === 'held' || quest.stage === 'story');
      const room = KINDS.find((k) => inRoom(k, o.position.x, o.position.z));
      o.visible = carried || (room ? models[room].group.visible : true);
      if (!o.children.length) o.visible = false;
    }
    // 陰影範圍只有一塊：人在哪間房就照哪間
    const here = KINDS.find((k) => inRoom(k)) ?? null;
    if (here !== lit.current) {
      lit.current = here;
      const sun = scene.children.find((o): o is DirectionalLight => (o as DirectionalLight).isDirectionalLight);
      if (sun) {
        const mid = here ? new Vector3((ROOMS[here].rect[0] + ROOMS[here].rect[1]) / 2, 0, (ROOMS[here].rect[2] + ROOMS[here].rect[3]) / 2) : new Vector3();
        sun.position.copy(SUN).add(mid); sun.target.position.copy(mid); sun.target.updateMatrixWorld();
        shadows.dirty = 3;
      }
    }
    const t = clock.elapsedTime, k = models.kitchen;
    fire.visible = on.stove && k.group.visible;
    for (const [i, f] of fire.children.entries()) f.scale.y = 1 + Math.sin(t * 23 + i * 2) * 0.12 + Math.sin(t * 41 + i) * 0.08;
    const w = stream.current!;
    w.visible = on.faucet && k.group.visible;
    w.position.set(k.spout.x, (k.spout.y + k.sink) / 2, k.spout.z); w.scale.set(1 + Math.sin(t * 31) * 0.1, k.spout.y - k.sink, 1);
    if (on.radio) radioVolume(Math.hypot(player.x - THINGS.radio.at[0], player.z - THINGS.radio.at[2]));
  });
  return (
    <group>
      {KINDS.map((k) => <primitive key={k} object={models[k].group} />)}
      <primitive object={fire} />
      <mesh ref={stream} visible={false}><cylinderGeometry args={[0.008, 0.011, 1, 8, 1, true]} /><meshBasicMaterial color="#d9f1ff" transparent opacity={0.6} depthWrite={false} /></mesh>
    </group>
  );
}
