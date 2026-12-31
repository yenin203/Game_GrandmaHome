// 玩家的手與前臂（MPFB 本體，CC0；即時蒙皮、每指三節）。右手是模型本身，左手是同一份模型鏡像。
// 按摩、擦桌子、拿東西、騎三輪車各用一組，模型與貼圖只下載一次。座標是 group 的本地座標。
import { DoubleSide, Float32BufferAttribute, FrontSide, Group, Matrix4, MeshStandardMaterial, Quaternion, SRGBColorSpace, TextureLoader, Vector3, type BufferGeometry, type Object3D, type SkinnedMesh, type Texture } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { AREA, surfaceMap } from './back-surface';

export const SIDES = ['l', 'r'] as const;
export type Side = (typeof SIDES)[number];
const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'] as const;
/** 量化單位（assets/arm/pack-arm.py 的 Q）與拉長段的起點（模型本地 y，量化值）。 */
const Q = 3e-5, ELBOW = -0.19 / Q;
interface Info { axis: number[]; tip: number[] }
let source: Object3D | null = null, skin: Texture, loading: Promise<void> | null = null;
let meta: { info: Record<string, Info>; foreDir: number[]; palm: number[] };
export const armsReady = (): boolean => !!source;

export function loadArms(): Promise<void> {
  const url = `${import.meta.env.BASE_URL}models/people/arm`;
  loading ??= Promise.all([new GLTFLoader().loadAsync(`${url}.glb`), new TextureLoader().loadAsync(`${url}.color.webp`)]).then(([gltf, map]) => {
    map.flipY = false; map.colorSpace = SRGBColorSpace; map.anisotropy = 8;
    skin = map; meta = gltf.scene.userData as typeof meta; gltf.scene.updateMatrixWorld(true); source = gltf.scene;
  }, (e: unknown) => { loading = null; throw e; });
  return loading;
}

export interface Pose {
  palm: Vector3; along: Vector3; back: Vector3; armDir: Vector3;
  /** 拇指到小指各三節的彎曲角度（度），共 15 個。 */
  curls: number[]; thumbSpread: number;
  /** 食指到小指的併攏角度。 */
  splay?: number[];
}
export interface ArmOptions {
  /** 左手的鏡像面（本地 x）。 */
  mirror?: number;
  /** 碰到阿嬤的背時由 shader 壓平。 */
  clamp?: boolean;
  shadow?: boolean;
  /** 前臂尾端再拉長幾倍，讓末端留在畫面外。 */
  stretch?: number;
}

/** 手掌要貼著表面的幾個點與各自的厚度。 */
const PADS = [['index1', 0.009], ['middle1', 0.009], ['ring1', 0.009], ['pinky1', 0.008], ['thumb2', 0.009], ['hand', 0.014], ['index2', 0.0095], ['middle2', 0.0095], ['ring2', 0.0095], ['pinky2', 0.009]] as const;
/** 掌心側的肉墊（手掌骨本地座標）：拇指根、掌根、小指側。 */
const FLESH = [[-0.008, 0.027, -0.022], [-0.024, 0.038, -0.028], [-0.017, 0.032, -0.026], [-0.022, 0.062, -0.022], [0.02, 0.03, -0.014], [-0.003, 0.082, -0.019]] as const;
export const PAD_COUNT = PADS.length + FLESH.length;

function makeMaterial(clamp: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ map: skin, emissiveMap: skin, roughness: 0.62, emissive: '#ffffff', emissiveIntensity: 0.07, side: FrontSide, shadowSide: DoubleSide });
  if (!clamp) return material;
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uSurface: { value: surfaceMap } });
    s.vertexShader = `uniform highp sampler2D uSurface;\n${s.vertexShader.replace('#include <project_vertex>', `
    vec4 wp = modelMatrix * vec4( transformed, 1.0 );
    vec2 at = ( wp.xy - vec2( ${AREA.x0.toFixed(4)}, ${AREA.y0.toFixed(4)} ) ) / vec2( ${AREA.w.toFixed(4)}, ${AREA.h.toFixed(4)} );
    if ( at.x > 0. && at.x < 1. && at.y > 0. && at.y < 1. ) {
      float back = texture2D( uSurface, at ).r;
      if ( wp.z < back + .0025 && wp.z > back - .04 ) wp.z = back + .0025;
    }
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;`)}`;
  };
  material.customProgramCacheKey = () => 'arm-clamp';
  return material;
}
function longer(src: BufferGeometry, factor: number): BufferGeometry {
  const g = src.clone(), p = src.attributes.position!, out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); out.set([p.getX(i), y < ELBOW ? ELBOW + (y - ELBOW) * factor : y, p.getZ(i)], i * 3); }
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  return g;
}

interface Rig { root: Group; mesh: SkinnedMesh; bone: Map<string, Object3D>; rest: Map<string, Vector3> }
const m1 = new Matrix4(), m2 = new Matrix4(), x = new Vector3(), y = new Vector3(), z = new Vector3();
const basis = (out: Matrix4, d: Vector3, r: Vector3) => { x.copy(d).normalize(); y.copy(r).addScaledVector(x, -r.dot(x)).normalize(); z.crossVectors(x, y); return out.makeBasis(x, y, z); };
const turn = (out: Quaternion, d0: Vector3, r0: Vector3, d1: Vector3, r1: Vector3) => out.setFromRotationMatrix(basis(m1, d1, r1).multiply(basis(m2, d0, r0).transpose()));
const Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), axis = new Vector3(), foreDir = new Vector3();
const qHand = new Quaternion(), qFore = new Quaternion(), qSplay = new Quaternion();
const along = new Vector3(), back = new Vector3(), armDir = new Vector3(), palm = new Vector3(), wrist = new Vector3();

export function createArms({ mirror = 0, clamp = false, shadow = false, stretch = 1 }: ArmOptions = {}) {
  const group = new Group(), rigs = {} as Record<Side, Rig>;
  group.visible = false;
  function build(): boolean {
    if (rigs.r) return true;
    if (!source) return false;
    const material = makeMaterial(clamp);
    for (const side of SIDES) {
      const scene = clone(source), root = new Group(), bone = new Map<string, Object3D>(), rest = new Map<string, Vector3>();
      let mesh!: SkinnedMesh;
      scene.updateMatrixWorld(true);
      scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) mesh = o as SkinnedMesh; else { bone.set(o.name, o); rest.set(o.name, o.getWorldPosition(new Vector3())); } });
      mesh.material = material; mesh.frustumCulled = false; mesh.castShadow = shadow;
      if (stretch !== 1) mesh.geometry = longer(mesh.geometry, stretch);
      if (side === 'l') { root.scale.x = -1; root.position.x = 2 * mirror; }
      root.add(scene); group.add(root);
      rigs[side] = { root, mesh, bone, rest };
    }
    return true;
  }
  function pose(side: Side, p: Pose): void {
    if (!build()) return;
    const r = rigs[side], flip = side === 'l' ? -1 : 1;
    along.copy(p.along); back.copy(p.back); armDir.copy(p.armDir); palm.copy(p.palm);
    if (flip < 0) { along.x *= -1; back.x *= -1; armDir.x *= -1; palm.x = 2 * mirror - palm.x; }
    turn(qHand, Y, Z, along.normalize(), back.normalize());
    wrist.fromArray(meta.palm).applyQuaternion(qHand).negate().add(palm);
    turn(qFore, foreDir.fromArray(meta.foreDir), Z, armDir.normalize(), back);
    r.bone.get('fore')!.position.copy(wrist); r.bone.get('fore')!.quaternion.copy(qFore);
    r.bone.get('hand')!.quaternion.copy(qFore).invert().multiply(qHand);
    const splay = [p.thumbSpread, ...(p.splay ?? [-3, 1, 10, 15])];
    FINGERS.forEach((f, i) => {
      for (let j = 1; j <= 3; j++) {
        const q = r.bone.get(`${f}${j}`)!.quaternion.setFromAxisAngle(axis.fromArray(meta.info[`${f}${j}`]!.axis).normalize(), (p.curls[i * 3 + j - 1]! * Math.PI) / 180);
        if (j === 1) q.premultiply(qSplay.setFromAxisAngle(Z, (splay[i]! * Math.PI) / 180));
      }
    });
    r.root.updateWorldMatrix(true, true);
  }
  /** 單邊收起來或放出來。 */
  const show = (side: Side, visible: boolean): void => { if (rigs[side]) rigs[side].root.visible = visible; };
  return {
    group, pose, show,
    /** 指尖（0 拇指到 4 小指）的世界座標。 */
    tipWorld(side: Side, finger: number, out: Vector3): Vector3 {
      const r = rigs[side], name = `${FINGERS[finger]}3`;
      if (!r) return out.set(0, 0, 0);
      return out.fromArray(meta.info[name]!.tip).sub(r.rest.get(name)!).applyMatrix4(r.bone.get(name)!.matrixWorld);
    },
    palmWorld(side: Side, out: Vector3): Vector3 {
      const r = rigs[side];
      return r ? out.fromArray(meta.palm).applyMatrix4(r.bone.get('hand')!.matrixWorld) : out.set(0, 0, 0);
    },
    /** 第 i 個貼合點的世界座標，回傳那裡的厚度。 */
    padWorld(side: Side, i: number, out: Vector3): number {
      if (i >= PADS.length) {
        const hand = rigs[side]?.bone.get('hand');
        if (hand) out.fromArray(FLESH[i - PADS.length]!).applyMatrix4(hand.matrixWorld);
        return 0.002;
      }
      const [name, thick] = PADS[i]!;
      rigs[side]?.bone.get(name)!.getWorldPosition(out);
      return thick;
    },
    /** 給驗證讀的：30 個指節目前彎幾度。 */
    fingerAngles: (): number[] => SIDES.flatMap((s) => FINGERS.flatMap((f) => [1, 2, 3].map((j) => {
      const q = rigs[s]?.bone.get(`${f}${j}`)!.quaternion;
      return q ? (2 * Math.acos(Math.min(1, Math.abs(q.w))) * 180) / Math.PI : 0;
    }))),
    /** 手腕以上（每 3 個頂點取 1）蒙皮後的世界座標。 */
    vertices(side: Side): Vector3[] {
      const r = rigs[side], out: Vector3[] = [];
      if (!r) return out;
      const pos = r.mesh.geometry.attributes.position!;
      r.mesh.skeleton.update();
      for (let i = 0; i < pos.count; i += 3) if (pos.getY(i) * Q > 0.01) out.push(r.mesh.getVertexPosition(i, new Vector3()).applyMatrix4(r.mesh.matrixWorld));
      return out;
    },
  };
}
