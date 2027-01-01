// 阿嬤：MakeHuman（CC0）auntie 模型坐在矮凳上面向門外，灰髮、換衣色；按的地方衣服微陷。
import { Bone, CustomBlending, DoubleSide, OneFactor, ZeroFactor, Euler, Group, Mesh, MeshStandardMaterial, SkinnedMesh, SRGBColorSpace, TextureLoader, Vector2, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { STOOL } from './items-data';

const SCALE = 0.96, BUTT = 0.085;
export const grandma = new Group();
grandma.position.set(STOOL.x, 0, STOOL.z - 0.02);
grandma.rotation.y = Math.PI;
const bones = new Map<string, Bone[]>();
const blink = { value: 0 };
/** relax 累積的放鬆程度、press 目前按的位置與力道、happy 剛按對的餘韻。 */
export const mood = { relax: 0, press: 0, pressU: 0, happy: 0, look: 0, nod: 0, lift: 0 };
/** a、b 是兩隻手按的位置，ampA、ampB 各自的凹陷深度（公尺）。 */
export const press = { a: new Vector3(), b: new Vector3(), ampA: 0, ampB: 0 };
const uniforms = { uBlink: blink, uDentA: { value: press.a }, uDentB: { value: press.b }, uDent: { value: new Vector2() } };
const VERTEX = /* glsl */`
  vec4 wp = modelMatrix * vec4( transformed, 1.0 );
  vec3 da = wp.xyz - uDentA, db = wp.xyz - uDentB;
  vDent = max( exp( -dot( da.xy, da.xy ) / .0022 ) * uDent.x, exp( -dot( db.xy, db.xy ) / .0022 ) * uDent.y ) * step( uDentA.z - .09, wp.z );
  wp.z -= vDent;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
`;
const SHADE = /* glsl */`
#include <emissivemap_fragment>
  diffuseColor.rgb *= 1. - vDent * 11.;
`;

// 貼圖版位與早餐店人物相同（u0, v0, u1, v1）
const TINT = /* glsl */`
#include <map_fragment>
  vec2 uv0 = vMapUv;
  if ( uv0.x < .44 && uv0.y > .56 ) diffuseColor.rgb = min( diffuseColor.rgb * vec3( .82, 1.25, 1.2 ), vec3( .9 ) );
  else if ( uv0.x > .6 && uv0.y < .4 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 1., .98, .95 ) * ( .36 + dot( diffuseColor.rgb, vec3( 4. ) ) * .5 ), .9 );
  else if ( uv0.x < .6 && uv0.y < .4 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( .36 ), smoothstep( .022, .008, dot( diffuseColor.rgb, vec3( .3333 ) ) ) );
  else if ( uv0.x > .44 && uv0.x < .56 && uv0.y > .4 && uv0.y < .52 && uBlink > .02 ) {
    float lid = mix( .405, .45, uBlink );
    if ( uv0.y < lid ) diffuseColor.rgb = vec3( .55, .31, .22 );
    if ( uBlink > .6 && abs( uv0.y - .436 ) < .0022 ) diffuseColor.rgb = vec3( .09, .05, .04 );
  }
`;

export async function loadGrandma(mobile: boolean): Promise<void> {
  if (grandma.children.length) return;
  const q = mobile ? 'mobile' : 'desktop', url = `${import.meta.env.BASE_URL}models/people/auntie`;
  const [gltf, map] = await Promise.all([new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${url}.${q}.glb`), new TextureLoader().loadAsync(`${url}.color.${q}.webp`)]);
  map.flipY = false; map.colorSpace = SRGBColorSpace; map.anisotropy = 4;
  const material = new MeshStandardMaterial({ map, side: DoubleSide, shadowSide: DoubleSide, alphaTest: 0.42, alphaToCoverage: true, roughness: 0.78, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1,
    // 髮絲邊緣是半透明；不改畫布的透明度，否則會透出網頁底色變成網紋（早餐店同樣做法）
    blending: CustomBlending, blendSrc: OneFactor, blendDst: ZeroFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = `uniform vec3 uDentA; uniform vec3 uDentB; uniform vec2 uDent; varying float vDent;\n${s.vertexShader.replace('#include <project_vertex>', VERTEX)}`;
    s.fragmentShader = `uniform float uBlink; varying float vDent;\n${s.fragmentShader.replace('#include <map_fragment>', TINT).replace('#include <emissivemap_fragment>', SHADE)}`;
  };
  const meshes: SkinnedMesh[] = [];
  gltf.scene.traverse((o) => { if ((o as SkinnedMesh).isSkinnedMesh) meshes.push(o as SkinnedMesh); });
  meshes.sort((a, b) => a.name.localeCompare(b.name));
  meshes.forEach((m: Mesh, i) => { m.visible = i === 0; m.material = material; m.castShadow = i === 0; m.frustumCulled = false; });
  gltf.scene.traverse((o) => { if ((o as Bone).isBone) { const list = bones.get(o.name) ?? []; list.push(o as Bone); bones.set(o.name, list); } });
  gltf.scene.updateMatrixWorld(true);
  const hip = bones.get('pelvis')![0]!.getWorldPosition(new Vector3()).y;
  grandma.scale.setScalar(SCALE); grandma.position.y = STOOL.seat + BUTT - hip * SCALE;
  grandma.add(gltf.scene);
  poseGrandma(0, 1);
}

const e = new Euler();
function set(name: string, x: number, y = 0, z = 0): void { for (const b of bones.get(name) ?? []) b.quaternion.setFromEuler(e.set(x, y, z, 'YXZ')); }

export function poseGrandma(t: number, dt: number): void {
  const r = mood.relax, p = mood.press, u = mood.pressU, breath = Math.sin(t * (1.7 - r * 0.7));
  mood.happy = Math.max(0, mood.happy - dt * 0.45);
  mood.nod = Math.max(0, mood.nod - dt * 0.6);
  const nod = mood.nod > 0 ? Math.max(0, Math.sin((1 - mood.nod) * 14)) * 0.2 : 0;
  uniforms.uDent.value.set(press.ampA, press.ampB);
  const squeeze = Math.min(1, Math.max(mood.happy * 1.4, p > 0.05 ? r * 0.5 + p * 0.5 : r * 0.25));
  blink.value += (squeeze - blink.value) * Math.min(1, dt * 7);
  for (const s of [1, -1] as const) {
    const S = s > 0 ? 'l' : 'r';
    // 骨頭 l 在畫面右邊（u > 0）
    const here = p * Math.max(0, 1 - Math.abs(u - s * 0.7) / 0.9);
    set(`thigh_${S}`, -1.48, 0.08 * s); set(`calf_${S}`, 1.42);
    set(`clav_${S}`, 0, 0, s * (0.03 - r * 0.05 - here * 0.14));
    set(`arm_${S}`, -0.3, 0, 0.06 * s); set(`fore_${S}`, -0.72, -0.3 * s); set(`fing_${S}`, -0.12);
  }
  const lean = p * u;
  set('spine1', 0.14); set('spine2', breath * 0.016, 0, lean * 0.03); set('spine3', 0.17 + breath * 0.012 + p * 0.05, mood.look * 0.22, lean * 0.04);
  set('neck', 0.13 + p * 0.07, mood.look * 0.3, -lean * 0.05);
  set('head', -0.24 + mood.happy * 0.07 + p * 0.06 + nod - mood.lift * 0.12, mood.look * 0.48 + Math.sin(t * 0.31) * 0.09 * (1 - r), -r * 0.11 - lean * 0.1 + Math.sin(t * 0.55) * 0.02);
}

/** 骨頭的世界座標。 */
export function bonePosition(name: string, out: Vector3): Vector3 {
  grandma.updateMatrixWorld(true);
  const b = bones.get(name)?.[0];
  return b ? b.getWorldPosition(out) : out.set(STOOL.x, name === 'pelvis' ? 0.56 : 1.02, STOOL.z);
}
