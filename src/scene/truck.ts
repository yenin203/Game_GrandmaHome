// 奶茶色小貨車：開車時載入外觀加車內，停在稻埕只載外觀。模型車頭朝 +X，載入後轉成遊戲的 -Z。
import { Group, Mesh, MeshStandardMaterial, PMREMGenerator, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/** 眼睛位置與俯角（truck.json 的 camera，遊戲車內座標）。 */
export const DRIVER = { wide: { eye: [-0.32, 1.265, -0.1], pitch: -0.08 }, tall: { eye: [-0.32, 1.21, -0.1], pitch: -0.028 } } as const;
/** 車身範圍（truck.json 的 collision_game_local）。 */
export const BODY = { x0: -0.904, x1: 0.904, z0: -1.786, z1: 1.797 };
export const WHEEL_RADIUS = 0.3, DOOR_OPEN = -1.1;

let env: { gl: WebGLRenderer; map: Texture } | null = null;
const cache = new Map<'drive' | 'parked', Promise<Group>>();

export function loadTruck(gl: WebGLRenderer, view: 'drive' | 'parked'): Promise<Group> {
  let made = cache.get(view);
  if (made) return made;
  if (env?.gl !== gl) env = { gl, map: new PMREMGenerator(gl).fromScene(new RoomEnvironment(), 0.04).texture };
  const map = env.map, loader = new GLTFLoader(), files = view === 'drive' ? ['truck-exterior', 'truck-interior'] : ['truck-exterior'];
  made = Promise.all(files.map((f) => loader.loadAsync(`${import.meta.env.BASE_URL}models/car/${f}.glb`))).then((parts) => {
    const car = new Group(), done = new Set<MeshStandardMaterial>();
    for (const part of parts) car.add(part.scene);
    car.traverse((o: Object3D) => {
      if (!(o as Mesh).isMesh) return;
      const m = (o as Mesh).material as MeshStandardMaterial;
      if (done.has(m)) return;
      done.add(m); m.envMap = map; m.envMapIntensity = 0.55; m.color.multiplyScalar(0.76);
      if (m.transparent) {      // 玻璃：外觀保留淡色與反光，車內幾乎全透
        m.depthWrite = false;
        if (view === 'parked') { m.envMapIntensity = 1.2; m.opacity = 0.2; } else m.opacity = 0.06;
      }
    });
    // 車內視角看不到輪子
    if (view === 'drive') for (const n of ['wheel-fl', 'wheel-fr', 'wheel-rl', 'wheel-rr']) car.getObjectByName(n)!.visible = false;
    car.rotation.y = Math.PI / 2;
    return new Group().add(car);
  });
  cache.set(view, made);
  made.catch((e: unknown) => { cache.delete(view); console.error('貨車模型載入失敗', e); });
  return made;
}
