// 近看時的阿嬤：衣身花樣改用 shader 畫（不糊、也蓋掉貼圖烘進去的腋下黑塊）、輪廓細分修順、
// 手的接觸陰影、拇指下的凹陷與皺摺。
import { BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, SkinnedMesh, TextureLoader, Vector3, Vector4 } from 'three';
import { grandma } from './grandma-model';

export const HAND_POINTS = 30;
const trim = { value: null as unknown };
const uniforms = {
  uHand: { value: Array.from({ length: HAND_POINTS }, () => new Vector4(0, -9, 0, 0)) },
  /** xy 位置、z 力道 0..1、w 皺摺旋轉相位。 */
  uKnead: { value: new Vector4(0, -9, 0, 0) },
  uRest: { value: new Matrix4() }, uTrim: trim,
};
export const contact = uniforms.uHand.value, kneadAt = uniforms.uKnead.value;

export async function loadGrandmaClose(): Promise<void> {
  if (trim.value) return;
  const t = await new TextureLoader().loadAsync(`${import.meta.env.BASE_URL}models/people/shirt-trim.webp`);
  t.flipY = false; t.anisotropy = 8; trim.value = t;
}

/** 三角形一分為四，新頂點依法線鼓出（Phong 細分），蒙皮權重取兩端平均。 */
function smooth(src: BufferGeometry): BufferGeometry {
  const P = src.attributes.position!, N = src.attributes.normal!, U = src.attributes.uv!, J = src.attributes.skinIndex!, W = src.attributes.skinWeight!, index = src.index!;
  const n = P.count, v3 = (a: typeof P, i: number) => new Vector3(a.getX(i), a.getY(i), a.getZ(i));
  const key = (i: number) => `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`, keys = Array.from({ length: n }, (_, i) => key(i));
  const weld = new Map<string, Vector3>();
  for (let i = 0; i < n; i++) (weld.get(keys[i]!) ?? weld.set(keys[i]!, new Vector3()).get(keys[i]!)!).add(v3(N, i).normalize());
  weld.forEach((v) => v.normalize());
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ji: number[] = [], wt: number[] = [], out: number[] = [];
  const push = (p: Vector3, m: Vector3, u: number, v: number, w: Map<number, number>) => {
    pos.push(p.x, p.y, p.z); nor.push(m.x, m.y, m.z); uv.push(u, v);
    const top = [...w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, x) => s + x[1], 0) || 1;
    for (let k = 0; k < 4; k++) { ji.push(top[k]?.[0] ?? 0); wt.push((top[k]?.[1] ?? 0) / sum); }
    return pos.length / 3 - 1;
  };
  const weights = (i: number, into = new Map<number, number>(), f = 1) => { for (let k = 0; k < 4; k++) if (W.getComponent(i, k)) into.set(J.getComponent(i, k), (into.get(J.getComponent(i, k)) ?? 0) + W.getComponent(i, k) * f); return into; };
  for (let i = 0; i < n; i++) push(v3(P, i), v3(N, i).normalize(), U.getX(i), U.getY(i), weights(i));
  const mids = new Map<string, number>();
  const mid = (a: number, b: number) => {
    const k = a < b ? `${a},${b}` : `${b},${a}`;
    let id = mids.get(k);
    if (id !== undefined) return id;
    const A = v3(P, a), B = v3(P, b), na = weld.get(keys[a]!)!, nb = weld.get(keys[b]!)!, M = A.clone().add(B).multiplyScalar(0.5);
    const project = (v: Vector3, m: Vector3) => M.clone().addScaledVector(m, -M.clone().sub(v).dot(m));
    const p = M.clone().lerp(project(A, na).add(project(B, nb)).multiplyScalar(0.5), 0.7);
    id = push(p, v3(N, a).add(v3(N, b)).normalize(), (U.getX(a) + U.getX(b)) / 2, (U.getY(a) + U.getY(b)) / 2, weights(b, weights(a, new Map(), 0.5), 0.5));
    mids.set(k, id);
    return id;
  };
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t + 1), c = index.getX(t + 2), ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
    out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(ji), 4));
  g.setAttribute('skinWeight', new BufferAttribute(new Float32Array(wt), 4)); g.setIndex(out);
  return g;
}

// 底色與花色取自原貼圖（經 grandma-model 的 TINT），小花位置、大小、疏密照原貼圖，只把邊緣做清晰
const FRAGMENT = /* glsl */`
  if ( vMapUv.x < .44 && vMapUv.y > .56 ) {
    vec2 tuv = vec2( vMapUv.x / .43994, ( vMapUv.y - .56006 ) / .43994 );
    vec3 marks = texture2D( uTrim, tuv ).rgb;
    float edge = smoothstep( .35, .65, marks.r ), soft = fwidth( marks.g ) * .8 + .02;
    float bloom = smoothstep( .5 - soft, .5 + soft, marks.g );
    // 原貼圖只取很模糊的明暗，保留衣褶、不帶烘進去的腋下黑塊
    float fold = clamp( dot( texture2D( map, vMapUv, 4. ).rgb, vec3( .333 ) ) * 4.2, .84, 1.08 );
    vec2 thread = vRest.xy * 2400.;
    float weave = 1. + .05 * sin( thread.x ) * sin( thread.y ) * clamp( 1.6 - fwidth( thread.x ), 0., 1. );
    vec3 cloth = mix( vec3( 0.296, 0.122, 0.194 ), mix( diffuseColor.rgb, vec3( 0.474, 0.585, 0.482 ), .6 ), bloom );
    diffuseColor.rgb = mix( cloth, vec3( .56, .52, .43 ), edge ) * fold * weave;
  }
`;
const AFTER = /* glsl */`
  float dark = 0.;
  for ( int i = 0; i < ${HAND_POINTS}; i++ ) {
    vec4 h = uHand[ i ];
    vec2 d = vMock.xy - h.xy + vec2( -.006, .009 );
    dark = max( dark, ( h.w < .015 ? .4 : 1. ) * exp( -dot( d, d ) / ( h.w * h.w + 1e-6 ) ) * smoothstep( .075, .02, vMock.z < h.z ? h.z - vMock.z : 0. ) * step( 1e-4, h.w ) );
  }
  gl_FragColor.rgb *= 1. - .4 * dark;
  vec2 f = vMock.xy - uKnead.xy; float r = length( f ), ang = atan( f.y, f.x ) + uKnead.w;
  // 凹陷：上緣背光、下緣受光；外圈放射狀皺摺
  float ring = exp( -r * r / .00048 );
  float creases = sin( ang * 9. + sin( ang * 4. ) * 2. ) * smoothstep( .012, .026, r ) * exp( -r * r / .0028 );
  gl_FragColor.rgb *= 1. + uKnead.z * ( ring * ( -.3 - clamp( f.y / .022, -1., 1. ) * .55 ) + creases * .5 );
`;

let done = false;
export function dressGrandma(): void {
  if (done || !trim.value || !grandma.children.length) return;
  done = true;
  grandma.traverse((o) => {
    const mesh = o as SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.visible) return;
    mesh.geometry = smooth(mesh.geometry);
    mesh.updateMatrixWorld(true);
    uniforms.uRest.value.copy(mesh.matrixWorld);
    const material = mesh.material as MeshStandardMaterial, before = material.onBeforeCompile.bind(material);
    material.onBeforeCompile = (s, r) => {
      before(s, r);
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = `uniform mat4 uRest; varying vec3 vMock; varying vec3 vRest; varying vec3 vRestN;\n${s.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = ( uRest * vec4( position, 1. ) ).xyz; vRestN = mat3( uRest ) * normal;')
        .replace('vec4 mvPosition = viewMatrix * wp;', 'vMock = wp.xyz;\n  vec4 mvPosition = viewMatrix * wp;')}`;
      s.fragmentShader = `uniform sampler2D uTrim; uniform vec4 uHand[ ${HAND_POINTS} ]; uniform vec4 uKnead; varying vec3 vMock; varying vec3 vRest; varying vec3 vRestN;\n${s.fragmentShader
        .replace('#include <emissivemap_fragment>', `${FRAGMENT}\n#include <emissivemap_fragment>\n  if ( vMapUv.x < .44 && vMapUv.y > .56 ) totalEmissiveRadiance = diffuseColor.rgb * .1;`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n${AFTER}`)}`;
    };
    material.customProgramCacheKey = () => 'grandma-close';
    material.needsUpdate = true;
  });
}
