// 房間模型：走近才抓；材質照接入說明處理；櫃門、旋鈕、把手的節點拿出來給人開關。
import { Box3, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Raycaster, Vector3, type Object3D, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { objects, setSurface } from '../scene/quest';
import { ROOMS, type RoomKind } from './rooms-data';

export interface RoomModel { group: Group; nodes: Record<string, Object3D>; loaded: boolean; loading: boolean; spout: Vector3; sink: number }
const make = (kind: RoomKind): RoomModel => {
  const group = new Group();
  group.position.set(...ROOMS[kind].position); group.rotation.y = ROOMS[kind].ry; group.visible = false;
  return { group, nodes: {}, loaded: false, loading: false, spout: new Vector3(11.36, 1.02, -4.23), sink: 0.7 };
};
export const models: Record<RoomKind, RoomModel> = { kitchen: make('kitchen'), bedroom: make('bedroom') };

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const load = (file: string): Promise<Group> => loader.loadAsync(`${import.meta.env.BASE_URL}models/${file}.glb`).then((g) => g.scene);
let environment: Texture | null = null;
export const setEnvironment = (t: Texture): void => { environment = t; };

/** 外殼與家具。 */
function dress(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    const mat = m.material as MeshStandardMaterial;
    m.receiveShadow = true;
    m.castShadow = /-static|-door-/.test(`${o.name} ${o.parent?.name}`) && !['screen', 'view', 'tile'].includes(mat.name);
    if (mat.name === 'view') { m.material = new MeshBasicMaterial({ map: mat.emissiveMap ?? mat.map, toneMapped: false }); m.castShadow = false; }
    if (mat.name === 'screen') { mat.transparent = true; mat.depthWrite = false; }
  });
}
/** 素材照 Items.tsx 的環境反射與壓色。 */
function asItem(root: Object3D): void {
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh) return;
    m.castShadow = false; m.receiveShadow = true;
    const mat = m.material as MeshStandardMaterial;
    if (mat.userData.done) return;
    mat.userData.done = true; mat.envMap = environment; mat.envMapIntensity = 0.55; mat.color.multiplyScalar(0.76);
  });
}
/** 水龍頭出水口與正下方水槽底。 */
function findSpout(r: RoomModel): void {
  const faucet = r.nodes['faucet--body'] as Mesh | undefined;
  if (!faucet) return;
  r.group.updateMatrixWorld(true);
  const pos = faucet.geometry.getAttribute('position'), v = new Vector3(), tip = new Box3();
  let far = -Infinity;
  faucet.geometry.computeBoundingBox();
  far = faucet.geometry.boundingBox!.max.z;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); if (v.z > far - 0.035) tip.expandByPoint(v); }
  tip.getCenter(v).setY(tip.min.y);
  r.spout.copy(faucet.localToWorld(v));
  const hit = new Raycaster(new Vector3(r.spout.x, r.spout.y - 0.02, r.spout.z), new Vector3(0, -1, 0)).intersectObject(r.group.children[0]!, true)[0];
  r.sink = hit ? hit.point.y : r.spout.y - 0.3;
}

async function fetchRoom(kind: RoomKind): Promise<void> {
  const r = models[kind];
  if (kind === 'kitchen') {
    const [shell, props, mug] = await Promise.all([load('rooms/kitchen'), load('rooms/kitchen-props'), load('yard/enamel-mug')]);
    dress(shell); asItem(props); asItem(mug);
    // 杯子只有一個：找東西要拿的那個，平常放在餐桌上
    const spare = props.getObjectByName('prop-enamel-mug');
    spare?.removeFromParent();
    objects.mug.add(mug);
    r.group.add(shell, props);
    for (const n of ['cupboard-door-left', 'cupboard-door-right', 'gas-stove--knob-left', 'gas-stove--knob-right', 'faucet--handle', 'faucet--body']) { const o = r.group.getObjectByName(n); if (o) r.nodes[n] = o; }
    findSpout(r);
  } else {
    const [shell, radio, slippers] = await Promise.all([load('rooms/bedroom'), load('yard/radio'), load('yard/slippers')]);
    dress(shell); asItem(radio); asItem(slippers);
    objects.radio.add(radio);
    // 一隻留在床邊，另一隻是找東西要拿的
    const other = slippers.getObjectByName('right');
    if (other) { other.position.set(0, other.position.y, 0); objects.slipper.add(other); }
    slippers.position.set(0.45, 0, 2.42); slippers.rotation.y = Math.PI;
    r.group.add(shell, slippers);
    for (const n of ['wardrobe-door-left', 'wardrobe-door-right']) { const o = r.group.getObjectByName(n); if (o) r.nodes[n] = o; }
  }
}
export function loadRoom(kind: RoomKind, done: () => void): void {
  const r = models[kind];
  if (r.loaded || r.loading) return;
  r.loading = true;
  fetchRoom(kind).then(() => { r.loaded = true; done(); }, (e: unknown) => { r.loading = false; console.error(`房間載入失敗 ${kind}`, e); });
}

// 找東西放在檯面上：由上往下找房間模型的表面
const down = new Raycaster();
setSurface((item, x, from, z) => {
  const room = models[item === 'mug' ? 'kitchen' : 'bedroom'];
  room.group.updateMatrixWorld(true);
  down.set(new Vector3(x, from, z), new Vector3(0, -1, 0));
  return down.intersectObject(room.group, true)[0]?.point.y ?? 0;
});
