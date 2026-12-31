// 桌面木紋、抹布（跟著手變形）、臉盆裡的水與泡沫。全部程式產生。
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, DoubleSide, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector2, Vector3 } from 'three';
import { CLOTH, dustTexture, outline, rand, T } from './table-dust';

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const tex = (c: HTMLCanvasElement) => { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 16; return t; };

/** 淡淡的光澤中心（世界 x、z），跟著鏡頭走。 */
export const gloss = { value: new Vector2() };
/** 與 Furniture 的桌面同一套畫法（底色與 60 條木紋），解析度放大、紅味略收。 */
export function tableTop(): Mesh {
  const [c, g] = canvas(1536, 922), k = 6;
  g.fillStyle = '#7d573a'; g.fillRect(0, 0, 1536, 922);
  g.strokeStyle = '#573823';
  for (let i = 0; i < 60; i++) {
    const y = rand() * 922;
    g.globalAlpha = 0.07 + rand() * 0.15; g.lineWidth = (0.5 + rand() * 2) * k * 0.6;
    g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(480, y + (rand() * 10 - 5) * k, 1020, y + (rand() * 10 - 5) * k, 1536, y); g.stroke();
  }
  g.globalAlpha = 1;
  for (let i = 0; i < 14000; i++) { g.fillStyle = rand() < 0.5 ? 'rgba(62,38,20,0.12)' : 'rgba(208,170,128,0.10)'; g.fillRect(rand() * 1536, rand() * 922, 2 + rand() * 9, 1); }
  const material = new MeshStandardMaterial({ map: tex(c), roughness: 0.9 });
  // 擦乾淨的地方比較光滑，反光跟著光源與視角走
  material.onBeforeCompile = (s) => {
    s.uniforms.uDust = { value: dustTexture }; s.uniforms.uGloss = gloss;
    s.fragmentShader = `uniform sampler2D uDust; uniform vec2 uGloss;\n${s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix( .7, .95, smoothstep( 0., .28, texture2D( uDust, vMapUv ).a ) );')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 g = ( vec2( ${T.x0.toFixed(2)} + vMapUv.x * ${T.w.toFixed(2)}, ${T.z0.toFixed(2)} + ( 1. - vMapUv.y ) * ${T.d.toFixed(2)} ) - uGloss ) / vec2( .3, .16 );
        totalEmissiveRadiance += vec3( 1., .96, .9 ) * .045 * exp( -dot( g, g ) ) * ( 1. - smoothstep( 0., .2, texture2D( uDust, vMapUv ).a ) );`)}`;
  };
  const m = new Mesh(new PlaneGeometry(T.w, T.d), material);
  m.rotation.x = -Math.PI / 2; m.position.set(T.x, T.top + 0.0006, T.z); m.receiveShadow = true;
  return m;
}
export function dustFilm(): Mesh {
  const m = new Mesh(new PlaneGeometry(T.w, T.d), new MeshStandardMaterial({ map: dustTexture, transparent: true, roughness: 1, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.set(T.x, T.top + 0.0013, T.z); m.receiveShadow = true;
  return m;
}

function towelTexture(dirt: number): CanvasTexture {
  const [c, g] = canvas(512, 384);
  g.fillStyle = '#f4efe0'; g.fillRect(0, 0, 512, 384);
  g.fillStyle = '#c0503a'; for (const x of [46, 70, 426, 450]) g.fillRect(x, 0, 14, 384);
  for (let y = 0; y < 384; y += 3) for (let x = 0; x < 512; x += 3) { g.fillStyle = rand() < 0.5 ? 'rgba(120,100,70,0.13)' : 'rgba(255,255,255,0.42)'; g.fillRect(x + rand() * 1.5, y + rand() * 1.5, 1.8, 1.8); }
  if (dirt) {
    g.fillStyle = 'rgba(128,116,94,0.55)'; g.globalCompositeOperation = 'multiply'; g.fillRect(0, 0, 512, 384);
    for (let i = 0; i < 90; i++) { const x = 60 + rand() * 390, y = 40 + rand() * 300, r = 10 + rand() * 46, grad = g.createRadialGradient(x, y, 0, x, y, r); grad.addColorStop(0, 'rgba(112,100,80,0.24)'); grad.addColorStop(1, 'rgba(112,100,80,0)'); g.fillStyle = grad; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }
  return tex(c);
}
export function towelMaterial() {
  const dirt = { value: 0 }, dirtyMap = { value: towelTexture(1) };
  const material = new MeshStandardMaterial({ map: towelTexture(0), roughness: 1, side: DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.uDirt = dirt; s.uniforms.uDirtyMap = dirtyMap;
    s.fragmentShader = `uniform float uDirt; uniform sampler2D uDirtyMap;\n${s.fragmentShader.replace('#include <map_fragment>', 'diffuseColor *= mix( texture2D( map, vMapUv ), texture2D( uDirtyMap, vMapUv ), uDirt );')}`;
  };
  return { material, dirt, wet: (w: number) => { material.color.setRGB(1 - 0.22 * w, 1 - 0.23 * w, 1 - 0.25 * w); material.roughness = 1 - 0.55 * w; } };
}

/** 手相對於某個基準點，各處最低的高度。 */
export function handMap(points: Vector3[], ox: number, oz: number) {
  const cell = 0.004, map = new Map<number, number>(), key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
  for (const p of points) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const k = key(Math.round((p.x - ox) / cell) + i, Math.round((p.z - oz) / cell) + j); if (p.y < (map.get(k) ?? Infinity)) map.set(k, p.y); }
  return (dx: number, dz: number): number => map.get(key(Math.round(dx / cell), Math.round(dz / cell))) ?? Infinity;
}

const NX = 80, NZ = 60, COUNT = (NX + 1) * (NZ + 1);
export function clothMesh(material: MeshStandardMaterial) {
  const g = new BufferGeometry(), pos = new Float32Array(COUNT * 3), uv = new Float32Array(COUNT * 2), index: number[] = [];
  const under = new Float32Array(COUNT), high = new Float32Array(COUNT), before = new Float32Array(COUNT);
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) uv.set([i / NX, j / NZ], (j * (NX + 1) + i) * 2);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + 1, d = a + NX + 1, e = d + 1; index.push(a, d, b, b, d, e); }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index);
  const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  /** (cx, floor, cz) 是布中心；(vx, vz) 移動速度造成拖曳與皺摺；limit 回傳該處手的最低高度。 */
  const shape = (cx: number, floor: number, cz: number, yaw: number, vx: number, vz: number, thick: number, lump: number, limit: (x: number, z: number) => number) => {
    const c = Math.cos(yaw), s = Math.sin(yaw), speed = Math.min(1, Math.hypot(vx, vz) / 0.6), ux = speed > 0.001 ? vx / Math.hypot(vx, vz) : 0, uz = speed > 0.001 ? vz / Math.hypot(vx, vz) : 0;
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
      const k = j * (NX + 1) + i, ex = (i / NX) * 2 - 1, ez = (j / NZ) * 2 - 1, [lx, lz] = outline(ex, ez);
      let x = lx * c + lz * s, z = -lx * s + lz * c;
      // 離手越遠、又在移動後方的布，拖得越後面
      const far = Math.min(1, (ex * ex + ez * ez) / 1.4), back = Math.max(0, -(x * ux + z * uz) / (CLOTH.w / 2)), lag = speed * (0.012 * far + 0.02 * back * far);
      x -= ux * lag; z -= uz * lag;
      const edge = Math.min(1, (1 - Math.max(Math.abs(ex), Math.abs(ez))) * 6), round = Math.sqrt(Math.max(0, edge * (2 - edge)));
      const folds = 0.0048 * Math.sin(lx * 90 + Math.sin(lz * 60) * 1.8) + 0.0036 * Math.sin(lz * 150 + lx * 70) + 0.0018 * Math.sin((lx - lz) * 260);
      const drag = speed * far * 0.007 * Math.sin((x * ux + z * uz) * 200 + Math.sin((x * uz - z * ux) * 90));
      const h = round * (thick + folds + drag + lump * Math.exp(-(ex * ex + ez * ez) * 1.6)) + 0.001;
      pos[k * 3] = cx + x; pos[k * 3 + 2] = cz + z;
      under[k] = Math.max(floor + 0.0035, limit(cx + x, cz + z) - 0.0025);
      high[k] = Math.min(floor + h, under[k]!);
      pos[k * 3 + 1] = floor + h;
    }
    for (let pass = 0; pass < 14; pass++) {
      before.set(high);
      for (let j = 1; j < NZ; j++) for (let i = 1; i < NX; i++) { const k = j * (NX + 1) + i; high[k] = Math.min(under[k]!, before[k]!, (before[k - 1]! + before[k + 1]! + before[k - NX - 1]! + before[k + NX + 1]!) / 4 + 0.0006); }
    }
    for (let k = 0; k < COUNT; k++) pos[k * 3 + 1] = high[k]!;
    g.attributes.position!.needsUpdate = true; g.computeVertexNormals();
  };
  return { mesh, shape };
}

/** 扭擰中的布捲（沿 x 軸）；twistBy 越大扭得越緊，被手握住的斷面縮小。 */
export function twistMesh(material: MeshStandardMaterial) {
  const A = 110, B = 32, L = 0.29, g = new BufferGeometry(), pos = new Float32Array((A + 1) * (B + 1) * 3), uv = new Float32Array((A + 1) * (B + 1) * 2), index: number[] = [];
  for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) uv.set([i / A, j / B], (i * (B + 1) + j) * 2);
  for (let i = 0; i < A; i++) for (let j = 0; j < B; j++) { const a = i * (B + 1) + j, b = a + 1, d = a + B + 1, e = d + 1; index.push(a, b, d, b, e, d); }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index);
  const mesh = new Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const radius = new Float32Array(A + 1);
  const shape = (cx: number, cy: number, cz: number, twistBy: number, hands: Vector3[]) => {
    radius.fill(0.025);
    for (const p of hands) { const i = Math.round((p.x - cx + L / 2) / L * A); if (i >= 0 && i <= A) radius[i] = Math.max(0.0175, Math.min(radius[i]!, Math.hypot(p.y - cy, p.z - cz) - 0.002)); }
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < A; i++) radius[i] = Math.min(radius[i]!, (radius[i - 1]! + radius[i]! + radius[i + 1]!) / 3);
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) {
      const t = i / A, x = cx - L / 2 + L * t, a = (j / B) * Math.PI * 2, turn = (x - cx) * (14 + 40 * twistBy);
      const r = radius[i]! * (0.35 + 0.65 * Math.min(1, Math.min(t, 1 - t) * 14)) * (1 + 0.12 * Math.sin(3 * (a + turn)) + 0.05 * Math.sin(7 * (a + turn) + x * 90));
      pos.set([x, cy + Math.cos(a + turn * 0.4) * r, cz + Math.sin(a + turn * 0.4) * r], (i * (B + 1) + j) * 3);
    }
    g.attributes.position!.needsUpdate = true; g.computeVertexNormals();
  };
  return { mesh, shape };
}

export const BASIN = { x: 0.16, y: 0.55, z: 0.7, water: 0.615, r: 0.176 };
export function basin(): Group {
  const g = new Group();
  g.position.set(BASIN.x, BASIN.y, BASIN.z);
  const profile = [[0, 0.004], [0.14, 0.004], [0.165, 0.02], [0.19, 0.095], [0.202, 0.1], [0.204, 0.093], [0.178, 0.012], [0.15, -0.004], [0, -0.004]].map(([x, y]) => new Vector2(x, y));
  const bowl = new Mesh(new LatheGeometry(profile, 72), new MeshStandardMaterial({ color: '#f1efe6', roughness: 0.25, side: DoubleSide })); bowl.receiveShadow = true;
  const rim = new Mesh(new TorusGeometry(0.2, 0.0055, 10, 90), new MeshStandardMaterial({ color: '#2f5c86', roughness: 0.3 })); rim.rotation.x = Math.PI / 2; rim.position.y = 0.099;
  const top = new Mesh(new PlaneGeometry(0.62, 0.5), new MeshStandardMaterial({ color: '#6b3d26', roughness: 0.6 })); top.rotation.x = -Math.PI / 2; top.position.y = -0.008; top.receiveShadow = true;
  // 矮凳的四隻腳
  const legMaterial = top.material as MeshStandardMaterial;
  for (const x of [-0.27, 0.27]) for (const z of [-0.21, 0.21]) { const leg = new Mesh(new BoxGeometry(0.035, BASIN.y - 0.008, 0.035), legMaterial); leg.position.set(x, -(BASIN.y - 0.008) / 2 - 0.008, z); leg.castShadow = true; g.add(leg); }
  g.add(top, bowl, rim);
  return g;
}
export function water() {
  const R = 36, S = 80, g = new BufferGeometry(), pos = new Float32Array((R + 1) * (S + 1) * 3), index: number[] = [];
  for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + 1, d = a + S + 1, e = d + 1; index.push(a, b, d, b, e, d); }
  g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(index);
  const material = new MeshStandardMaterial({ color: '#a8d0d8', roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.36, depthWrite: false, side: DoubleSide });
  const mesh = new Mesh(g, material); mesh.frustumCulled = false;
  const ripples: { x: number; z: number; t: number; a: number }[] = [];
  const drop = (x: number, z: number, t: number, a: number) => { ripples.push({ x, z, t, a }); if (ripples.length > 14) ripples.shift(); };
  const update = (now: number, murky: number) => {
    material.color.set('#a8d0d8').lerp(material.emissive.set('#8d8670'), murky); material.emissive.set(0);
    material.opacity = 0.34 + 0.4 * murky;
    for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) {
      const r = (i / R) * BASIN.r, a = (j / S) * Math.PI * 2, x = BASIN.x + Math.cos(a) * r, z = BASIN.z + Math.sin(a) * r;
      let y = BASIN.water + 0.0006 * Math.sin(x * 70 + now * 1.7) * Math.sin(z * 63 - now * 1.3);
      for (const p of ripples) { const age = now - p.t; if (age > 1.8) continue; const d = Math.hypot(x - p.x, z - p.z); if (d < age * 0.22 + 0.02) y += p.a * Math.exp(-age * 2.2 - d * 9) * Math.sin(d * 230 - age * 17); }
      pos.set([x, y, z], (i * (S + 1) + j) * 3);
    }
    g.attributes.position!.needsUpdate = true; g.computeVertexNormals();
  };
  return { mesh, drop, update };
}
export function foam() {
  const N = 260, material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.08, transparent: true, opacity: 0.55, depthWrite: false, emissive: '#e8f4f8', emissiveIntensity: 0.4 });
  const mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), material, N), m = new Matrix4(); mesh.frustumCulled = false;
  const seeds = Array.from({ length: N }, (_, i) => { const side = [[-0.085, -0.04], [0.09, 0.045], [0.02, -0.075], [-0.04, 0.07]][i % 4]!, a = rand() * 6.283, d = Math.sqrt(rand()) * 0.04; return { x: side[0]! + Math.cos(a) * d, z: side[1]! + Math.sin(a) * d * 0.7, r: 0.0015 + rand() ** 3 * 0.0065, phase: rand() * 6 }; });
  const update = (amount: number, now: number) => {
    mesh.count = Math.round(N * amount);
    for (let i = 0; i < mesh.count; i++) { const s = seeds[i]!; m.makeScale(s.r, s.r * 0.62, s.r).setPosition(BASIN.x + s.x + Math.sin(now + s.phase) * 0.0015, BASIN.water + s.r * 0.25 + Math.sin(now * 2 + s.phase) * 0.0007, BASIN.z + s.z); mesh.setMatrixAt(i, m); }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, update };
}
export function drips() {
  const N = 30, mesh = new InstancedMesh(new SphereGeometry(1, 10, 8), new MeshStandardMaterial({ color: '#e4f4fb', roughness: 0.02, transparent: true, opacity: 0.6, emissive: '#bfe2f0', emissiveIntensity: 0.5 }), N), m = new Matrix4(); mesh.frustumCulled = false;
  const seeds = Array.from({ length: N }, () => ({ x: (rand() - 0.5) * 0.09, z: (rand() - 0.5) * 0.025, p: rand(), r: 0.0012 + rand() * 0.0012 }));
  const update = (amount: number, now: number, top: number) => {
    mesh.count = Math.round(N * amount);
    for (let i = 0; i < mesh.count; i++) { const s = seeds[i]!, fall = (s.p + now * 1.9) % 1; m.makeScale(s.r, s.r * (2 + fall * 4), s.r).setPosition(BASIN.x + s.x, top - fall * fall * (top - BASIN.water), BASIN.z + s.z); mesh.setMatrixAt(i, m); }
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, update };
}
