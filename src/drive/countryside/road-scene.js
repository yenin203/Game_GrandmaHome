// 開車那段路的鄉下景物。只換景物：路線、座標全部從 road.ts 傳進來。
import * as THREE from 'three';
import { Bag, rng, solid } from './geo.js';
import { bamboo, banana, betelPalm, grassTuft, riceClump, tree } from './plants.js';
import { egret, farmhouse, grain, scarecrow, shrine } from './props.js';
import * as tex from './textures.js';
import { fade } from './fade.js';

const CHUNK = 75;
const SHRINE = { x: -1.2, z: -82, yaw: 0.25 };

export function buildRoad({ MAIN, BRANCH, ROAD, HALF }, home0) {
  const culls = [];
  /** 超過 reach 公尺的分區整塊不畫（在霧裡，看不太出來）。 */
  const cull = (mesh, sphere, reach) => culls.push({ mesh, sphere, reach });
  const root = new THREE.Group(), r = rng(41), mat = solid();
  const bags = new Map();
  /** 靜態物件依南北分區併網格，看不到的區段整塊被裁掉。 */
  const bagAt = (z) => { const k = Math.floor(z / CHUNK); if (!bags.has(k)) bags.set(k, new Bag()); return bags.get(k); };
  /** 路肩、田埂、水圳這類貼地的東西：遠到看不出來才關。 */
  const flats = new Map();
  const flatAt = (z) => { const k = Math.floor(z / CHUNK); if (!flats.has(k)) flats.set(k, new Bag()); return flats.get(k); };

  const segments = [MAIN, BRANCH].flatMap((line) => line.slice(1).map((b, i) => [line[i], b]));
  const roadDistance = (x, z) => Math.min(...segments.map(([a, b]) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
  }));
  const home = (x, z, m = 0) => x > 24 - m && x < 72 + m && z > -264 - m && z < -208 + m;
  const signArea = (x, z) => x > 3 && x < 11 && z > -224 && z < -196;
  const free = (x, z, margin) => roadDistance(x, z) > HALF + margin && !home(x, z) && !signArea(x, z);
  /** 折線上每點的右手邊法線。 */
  const normals = (line) => line.map((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [p[0], p[1], -(b[1] - a[1]) / d, (b[0] - a[0]) / d];
  });
  const offset = ([x, z, nx, nz], o, y = 0) => [x + nx * o, y, z + nz * o];

  // ---- 柏油路
  const ribbon = (line, width, y, map) => {
    const pos = [], uv = [], idx = [];
    let run = 0;
    normals(line).forEach((p, i) => {
      if (i) run += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      for (const s of [-0.5, 0.5]) { pos.push(...offset(p, s * width, y)); uv.push(s + 0.5, run / 24); }
      if (i) { const k = 2 * i; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    root.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide })));
  };
  ribbon(MAIN, ROAD * 2, 0.012, tex.asphalt(true));
  ribbon(BRANCH, ROAD * 2, 0.016, tex.asphalt(false));

  // ---- 路肩與草邊（鋪到另一條路上的就略過）
  for (const line of [MAIN, BRANCH]) {
    const ns = normals(line);
    for (let i = 1; i < ns.length; i++) for (const s of [-1, 1]) for (const [a, b, y, color] of [[ROAD - 0.05, HALF, 0.008, '#a8997a'], [HALF, HALF + 1.5, 0.004, '#7f9a46']]) {
      const q = [offset(ns[i - 1], s * a, y), offset(ns[i], s * a, y), offset(ns[i], s * b, y), offset(ns[i - 1], s * b, y)];
      if (q.every((p) => roadDistance(p[0], p[2]) > a - 0.15)) flatAt(q[0][2]).quad(...q, color);
    }
  }

  // ---- 水圳（主路右側）
  const water = [];
  {
    const ns = normals(MAIN);
    for (let i = 1; i < ns.length; i++) {
      const a = ns[i - 1], b = ns[i];
      if (b[1] < -196 || !free(...[offset(b, 4.9)[0], offset(b, 4.9)[2]], 0.9)) continue;
      const bag = flatAt(b[1]);
      for (const [u, v] of [[4.3, 4.5], [5.35, 5.55]]) {
        bag.quad(offset(a, u, 0.14), offset(b, u, 0.14), offset(b, v, 0.14), offset(a, v, 0.14), '#b9b6aa');
        bag.quad(offset(a, u, 0), offset(b, u, 0), offset(b, u, 0.14), offset(a, u, 0.14), '#8f8c82');
        bag.quad(offset(a, v, 0), offset(b, v, 0), offset(b, v, 0.14), offset(a, v, 0.14), '#8f8c82');
      }
      water.push(offset(a, 4.5, 0.05), offset(b, 4.5, 0.05), offset(b, 5.35, 0.05), offset(a, 4.5, 0.05), offset(b, 5.35, 0.05), offset(a, 5.35, 0.05));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(water.flat(), 3)); g.computeVertexNormals();
    root.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#6f9fae', side: THREE.DoubleSide })));
  }

  // ---- 田區：世界座標方格，靠路的格子切小一點貼近路邊
  const fields = { green: [], water: [], gold: [], soil: [] }, cells = [];
  const fieldAt = (x0, z0, w, d, depth) => {
    const pts = [[x0, z0], [x0 + w, z0], [x0, z0 + d], [x0 + w, z0 + d], [x0 + w / 2, z0 + d / 2], [x0 + w / 2, z0], [x0 + w / 2, z0 + d], [x0, z0 + d / 2], [x0 + w, z0 + d / 2]];
    const near = Math.min(...pts.map(([x, z]) => roadDistance(x, z)));
    if (near > 70) return;
    if (pts.some(([x, z]) => roadDistance(x, z) < HALF + 2.4 || home(x, z, 1))) {
      if (depth < 2) for (const i of [0, 1]) for (const j of [0, 1]) fieldAt(x0 + i * w / 2, z0 + j * d / 2, w / 2, d / 2, depth + 1);
      return;
    }
    const v = r();
    const kind = v < 0.5 ? 'green' : v < 0.73 ? 'water' : v < 0.9 ? 'gold' : 'soil';
    cells.push({ x0, z0, w, d, kind });
  };
  for (let x = -100; x < 110; x += 18) for (let z = -310; z < 40; z += 14) fieldAt(x, z, 18, 14, 0);
  for (const { x0, z0, w, d, kind } of cells) {
    const i = 0.35, c = [[x0 + i, z0 + i], [x0 + i, z0 + d - i], [x0 + w - i, z0 + d - i], [x0 + w - i, z0 + i]];
    for (const k of [0, 1, 2, 0, 2, 3]) fields[kind].push(c[k]);
    // 田埂
    const bag = flatAt(z0), y = 0.11;
    for (const [ax, az, bx, bz] of [[x0, z0, x0 + w, z0 + i], [x0, z0 + d - i, x0 + w, z0 + d], [x0, z0 + i, x0 + i, z0 + d - i], [x0 + w - i, z0 + i, x0 + w, z0 + d - i]])
      bag.quad([ax, y, az], [ax, y, bz], [bx, y, bz], [bx, y, az], '#8a9450');
  }
  for (const [kind, pts] of Object.entries(fields)) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flatMap(([x, z]) => [x, kind === 'water' ? 0.02 : 0.03, z]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(([x, z]) => [x / 4, z / 4]), 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 1, 0]), 3));
    const map = tex.paddy(kind);
    root.add(new THREE.Mesh(g, kind === 'water' ? new THREE.MeshBasicMaterial({ map, toneMapped: false }) : new THREE.MeshLambertMaterial({ map })));
  }
  const farMap = tex.farFields();
  farMap.repeat.set(1400 / 96, 1400 / 96);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshLambertMaterial({ map: farMap }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(10, -0.09, -140); root.add(ground);

  // ---- 電線桿（位置規則同原本）與下垂電線
  const poles = MAIN.filter((_, i) => i % 6 === 2).map((p) => [p[0] + HALF + 2.1, p[1]]).filter(([x, z]) => roadDistance(x, z) > HALF + 0.9 && !signArea(x, z));
  const wires = [];
  poles.forEach(([x, z], i) => {
    const bag = bagAt(z);
    bag.rod('#b9b5a8', [x, 0, z], [x, 7.2, z], 0.16, 0.1, 8);
    bag.box('#8f8b80', [x, 6.95, z], [1.3, 0.09, 0.09]); bag.box('#8f8b80', [x, 6.45, z], [0.9, 0.08, 0.08]);
    for (const s of [-0.55, 0, 0.55]) bag.rod('#e8e6dc', [x + s, 7.0, z], [x + s, 7.12, z], 0.035, 0.03, 5);
    const next = poles[i + 1];
    if (!next || Math.abs(next[1] - z) > 30) return;
    for (const [s, h] of [[-0.55, 7.1], [0.55, 7.1], [0.4, 6.5]]) for (let k = 0; k < 10; k++) for (const t of [k / 10, (k + 1) / 10])
      wires.push(x + s + (next[0] - x) * t, h - 0.45 * 4 * t * (1 - t), z + (next[1] - z) * t);
  });
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
  root.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#2f2a26' })));

  // ---- 植栽：同一種造型依分區 instancing
  const dummy = new THREE.Object3D();
  const leafMat = fade(solid(), 95, 130);
  const plant = (geometry, spots) => {
    const byChunk = new Map();
    for (const s of spots) { const k = Math.floor(s[1] / (CHUNK * 1.5)); if (!byChunk.has(k)) byChunk.set(k, []); byChunk.get(k).push(s); }
    for (const list of byChunk.values()) {
      const mesh = new THREE.InstancedMesh(geometry, leafMat, list.length);
      list.forEach(([x, z, s = 1, yaw = r(0, 6.28)], i) => { dummy.position.set(x, 0, z); dummy.rotation.y = yaw; dummy.scale.setScalar(s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
      mesh.computeBoundingSphere(); root.add(mesh); cull(mesh, mesh.boundingSphere, 130);
    }
  };
  const keep = (list, margin) => list.filter(([x, z]) => free(x, z, margin));
  // 阿嬤家前面留一條看得到紅瓦的視線
  const sight = (x, z) => x > 2 && x < 40 && z > -240 && z < -196;
  const betel = [];
  for (const [x0, z0, n, dx, dz] of [[-13, -8, 7, 0, -3], [17, -52, 6, 0, -3], [-10, -112, 8, 0, -3], [26, -118, 7, 3, 0], [-16, -170, 6, 0, -3], [14, -172, 6, 0, -3], [72, -222, 8, 0, -4], [62, -268, 7, -4, 0]])
    for (let i = 0; i < n; i++) betel.push([x0 + i * dx + r(-0.5, 0.5), z0 + i * dz + r(-0.5, 0.5), r(0.85, 1.12)]);
  plant(betelPalm(), keep(betel, 1.5).filter(([x, z]) => !sight(x, z)));
  const clump = (cx, cz, n, spread, s0, s1) => Array.from({ length: n }, () => [cx + r(-spread, spread), cz + r(-spread, spread), r(s0, s1)]);
  plant(banana(), keep([...clump(10, -18, 5, 2.5, 0.8, 1.15), ...clump(-22, -52, 6, 3, 0.9, 1.2), ...clump(30, -40, 5, 3, 0.9, 1.2), ...clump(-9, -75, 4, 2, 0.8, 1.1), ...clump(22, -150, 6, 3, 0.9, 1.2), ...clump(-24, -144, 5, 3, 0.9, 1.2), ...clump(-12, -205, 5, 3, 0.9, 1.1), ...clump(64, -204, 6, 3, 1, 1.2)], 1.2));
  plant(bamboo(), keep([...clump(-20, -22, 3, 3, 0.9, 1.2), ...clump(26, -72, 3, 4, 1, 1.25), ...clump(-18, -96, 3, 4, 0.9, 1.2), ...clump(30, -100, 2, 3, 1, 1.2), ...clump(-22, -192, 4, 3, 1, 1.2), ...clump(20, -262, 4, 4, 1, 1.3), ...clump(76, -250, 4, 4, 1, 1.3)], 2.5));
  plant(tree(), keep([...clump(-30, 8, 3, 5, 0.9, 1.4), ...clump(32, -12, 3, 7, 0.9, 1.4), ...clump(-40, -75, 4, 8, 1.1, 1.7), ...clump(48, -90, 5, 10, 1.1, 1.7), ...clump(-38, -125, 4, 8, 1.1, 1.6), ...clump(46, -160, 4, 9, 1.1, 1.7), ...clump(-36, -225, 5, 9, 1.1, 1.7), ...clump(10, -285, 5, 8, 1.2, 1.7), ...clump(52, -284, 5, 8, 1.2, 1.7), ...clump(84, -232, 4, 6, 1.2, 1.7)], 3));

  // ---- 房舍與小驚喜
  for (const [x, z, yaw, kind] of [[-27, -40, 0.15, 'brick'], [34, -30, Math.PI + 0.2, 'tin'], [36, -130, Math.PI - 0.1, 'brick'], [-30, -158, 0, 'tin'], [-42, -100, 0.3, 'brick'], [44, -62, Math.PI, 'tin']]) farmhouse(bagAt(z), x, z, yaw, kind);
  // 小驚喜放在彎道外側、可行駛範圍（3.8）之外，車內正前方看得到
  for (const [x, z, yaw, feeding] of [[-5.15, -50, -0.4, false], [-5.9, -53.5, 0.5, true], [-4.8, -56.5, -1.0, true], [19.4, -138, 2.7, false], [20.4, -141.5, 3.7, true], [19.2, -145, 2.2, true], [11, -27, 2.6, false], [12.4, -29.5, 3.6, true]]) egret(bagAt(z), x, z, yaw, feeding, 1.5);
  scarecrow(bagAt(-40), -4.9, -40, 0.25, 1.3);
  scarecrow(bagAt(-154), 17.6, -154, 2.75, 1.3);
  shrine(bagAt(-78), SHRINE.x, SHRINE.z, SHRINE.yaw);
  grain(bagAt(-20), normals(MAIN).filter((p) => p[1] <= -12 && p[1] >= -33).map(([x, z, nx, nz]) => [x - nx * 5.5, z - nz * 5.5, nx * 1.4, nz * 1.4]));
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ map: tex.fortune() }));
  plate.position.set(SHRINE.x + Math.cos(SHRINE.yaw) * 0.71, 1.9, SHRINE.z - Math.sin(SHRINE.yaw) * 0.71); plate.rotation.y = Math.PI / 2 + SHRINE.yaw; root.add(plate);

  const tallMat = fade(solid(), 150, 190);
  for (const [list, material, reach] of [[bags, tallMat, 190], [flats, mat, 210]])
    for (const bag of list.values()) if (bag.pos.length) { const mesh = new THREE.Mesh(bag.geometry(), material); root.add(mesh); cull(mesh, mesh.geometry.boundingSphere, reach); }

  // ---- 遠看的阿嬤家：同尺寸的紅磚紅瓦併成一個網格，靠近才換成原本的屋子
  const far = farHome(home0, mat);
  far.userData.proxy = true; // 和原本 Yard 同一套尺寸，不是新增的物件
  root.add(far);

  // ---- 遠山三層與天空
  const hills = new Bag();
  for (const [radius, height, color, seed] of [[330, 26, '#6f9484', 2], [415, 52, '#8aaaa8', 5], [500, 84, '#a9c2cc', 8]]) {
    const q = rng(seed * 13), n = 90, ph = [q(0, 6), q(0, 6), q(0, 6)];
    const top = (i) => height * (0.45 + 0.25 * Math.sin(i / n * 6.283 * 3 + ph[0]) + 0.18 * Math.sin(i / n * 6.283 * 7 + ph[1]) + 0.1 * Math.sin(i / n * 6.283 * 17 + ph[2]));
    for (let i = 0; i < n; i++) {
      const a = i / n * 6.283, b = (i + 1) / n * 6.283, at = (t, y) => [15 + Math.cos(t) * radius, y, -140 + Math.sin(t) * radius];
      hills.quad(at(a, -2), at(b, -2), at(b, top(i + 1)), at(a, top(i)), color);
    }
  }
  root.add(new THREE.Mesh(hills.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false })));
  const dome = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2 + 0.04), new THREE.MeshBasicMaterial({ map: tex.sky(), side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false }));
  dome.renderOrder = -1; root.add(dome);

  // ---- 近處的稻叢與草叢：只擺鏡頭前方最近的那些
  const tufts = [], rice = { green: [], water: [], gold: [] };
  for (const { x0, z0, w, d, kind } of cells) {
    if (!rice[kind]) continue;
    for (let x = x0 + 0.8; x < x0 + w - 0.6; x += 1.1) for (let z = z0 + 0.7; z < z0 + d - 0.6; z += 0.75)
      if (roadDistance(x, z) < 34) rice[kind].push([x + r(-0.08, 0.08), z + r(-0.08, 0.08), kind === 'water' ? r(0.4, 0.55) : r(0.85, 1.15), r(0, 6.28)]);
  }
  for (const line of [MAIN, BRANCH]) for (const p of normals(line)) for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
    const [x, , z] = offset(p, s * r(HALF + 0.05, HALF + 1.9));
    if (roadDistance(x, z) > HALF && !home(x, z, -2)) tufts.push([x + r(-1, 1) * Math.abs(p[3]), z + r(-1, 1) * Math.abs(p[2]), r(0.6, 1.25), r(0, 6.28)]);
  }
  const near = (geometry, spots, max, reach, from) => {
    const mesh = new THREE.InstancedMesh(geometry, fade(solid(), from, reach), max);
    mesh.userData.grass = true;
    mesh.frustumCulled = false; root.add(mesh);
    const forward = new THREE.Vector3();
    return (camera) => {
      camera.getWorldDirection(forward);
      const { x: cx, z: cz } = camera.position;
      const pick = [];
      for (const s of spots) {
        const dx = s[0] - cx, dz = s[1] - cz, d = Math.hypot(dx, dz);
        // 多挑 4 公尺：下次重擺前新進範圍的已經在位置上，只是還淡到看不見
        if (d < reach + 4 && dx * forward.x + dz * forward.z > d * 0.35 - 4) pick.push([d, s]);
      }
      pick.sort((a, b) => a[0] - b[0]);
      mesh.count = Math.min(max, pick.length);
      for (let i = 0; i < mesh.count; i++) { const [x, z, sc, yaw] = pick[i][1]; dummy.position.set(x, 0.02, z); dummy.rotation.y = yaw; dummy.scale.setScalar(sc); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
      mesh.instanceMatrix.needsUpdate = true;
    };
  };
  const updates = [near(riceClump(), [...rice.green, ...rice.water], 470, 20, 13), near(riceClump(true), rice.gold, 200, 20, 13), near(grassTuft(), tufts, 180, 38, 28)];

  /** 鏡頭移動超過 3 公尺或轉超過約 10 度才重擺。 */
  let last = null;
  const update = (camera) => {
    dome.position.set(camera.position.x, -6, camera.position.z);
    far.visible = Math.hypot(camera.position.x - home0.x, camera.position.z - home0.z) > 90;
    for (const { mesh, sphere, reach } of culls) mesh.visible = sphere.center.distanceTo(camera.position) - sphere.radius < reach;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    if (last && last.p.distanceTo(camera.position) < 3 && last.d.dot(dir) > 0.985) return false;
    last = { p: camera.position.clone(), d: dir };
    for (const fn of updates) fn(camera);
    return true;
  };
  /** 離開開車階段時呼叫：釋放幾何、材質與貼圖。 */
  const dispose = () => {
    root.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat().filter(Boolean)) { m.map?.dispose(); m.dispose(); }
      if (o.isInstancedMesh) o.dispose();
    });
    root.removeFromParent();
  };
  return { root, update, dispose, fog: new THREE.Fog('#cfe3ea', 90, 520), homeIsFar: () => far.visible };
}

/** 尺寸照 Yard.tsx 的正身與兩側護龍。home0 是 courtyard-layout 的 TO_WORLD。 */
function farHome({ x, z, rot }, mat) {
  const bag = new Bag(), wall = '#a94c38', tile = '#b03420';
  const roof = (cx, cz, w, d, eave, ridge, alongX) => {
    for (const s of [-1, 1]) alongX
      ? bag.quad([cx - w / 2, eave, cz + s * d / 2], [cx + w / 2, eave, cz + s * d / 2], [cx + w / 2, ridge, cz], [cx - w / 2, ridge, cz], tile)
      : bag.quad([cx + s * d / 2, eave, cz - w / 2], [cx + s * d / 2, eave, cz + w / 2], [cx, ridge, cz + w / 2], [cx, ridge, cz - w / 2], tile);
  };
  bag.box(wall, [0, 1.45, 1], [18, 2.9, 4.6]);
  roof(0, 0.0, 19.6, 7.6, 2.55, 4.3, true);
  for (const k of [-1, 1]) {
    bag.box(wall, [k * 11.05, 1.35, -9.75], [2.9, 2.7, 12.5]);
    roof(k * 11.05, -9.75, 13.1, 4, 2.6, 3.55, false);
    bag.box(wall, [k * 7.6, 0.4, -23.76], [10.8, 0.8, 0.22]);
  }
  for (const px of [-9, -5.8, -2.6, 2.6, 5.8, 9]) bag.box('#8f3a26', [px, 1.25, -3.5], [0.17, 2.5, 0.17]);
  for (const px of [-7.4, -4.6, -1.45, 1.45, 4.6, 7.4]) bag.box('#6b3d26', [px, 1.4, -1.49], [0.7, 0.8, 0.05]);
  bag.box('#3a2418', [0, 1.0, -1.49], [1.3, 2.0, 0.05]);
  bag.box('#8a2f1e', [0, 4.34, 0.9], [19.9, 0.16, 0.22]);
  const mesh = new THREE.Mesh(bag.geometry(), mat);
  mesh.position.set(x, 0, z); mesh.rotation.y = rot;
  return mesh;
}
