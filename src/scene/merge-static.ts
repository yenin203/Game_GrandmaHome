// 把不會動的網格依材質併在一起，減少繪製次數。畫面與碰撞不變（碰撞是另一套資料）。
import { BufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, type BufferGeometry, type Group } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 傳回清除函式：拿掉併出來的網格、讓原本的重新顯示。 */
export function mergeStatic(root: Group): () => void {
  root.updateMatrixWorld(true);
  const toLocal = new Matrix4().copy(root.matrixWorld).invert(), local = new Matrix4();
  const groups = new Map<string, { material: MeshStandardMaterial; parts: BufferGeometry[]; sources: Mesh[]; receive: boolean }>();
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || (o as InstancedMesh).isInstancedMesh || !mesh.visible) return;
    const m = mesh.material as MeshStandardMaterial;
    if (!m.isMeshStandardMaterial || m.transparent) return;
    const kind = m.map?.userData.kind as string | undefined;
    // 沒有貼圖的素色零件：顏色寫進頂點，全部併成一份
    const plain = !m.map && m.metalness === 0 && m.emissive.getHex() === 0;
    const key = plain ? ['plain', m.side, m.flatShading].join() : [kind ?? m.map?.uuid ?? '', m.color.getHexString(), m.side, m.roughness, m.metalness, m.flatShading, m.emissive.getHexString(), m.emissiveIntensity].join();
    let group = groups.get(key);
    if (!group) groups.set(key, group = { material: m, parts: [], sources: [], receive: false });
    let g: BufferGeometry = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    if (kind && m.map) {      // 同一種貼圖只留一張，各自的重複次數寫進 UV
      const uv = g.attributes.uv as BufferAttribute, { x, y } = m.map.repeat;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * x, uv.getY(i) * y);
    }
    g = g.applyMatrix4(local.multiplyMatrices(toLocal, mesh.matrixWorld));
    if (plain) {
      const n = g.attributes.position!.count, color = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) m.color.toArray(color, i * 3);
      g.setAttribute('color', new BufferAttribute(color, 3)); g.deleteAttribute('uv');
    }
    group.parts.push(g); group.sources.push(mesh); group.receive ||= mesh.receiveShadow;
  });
  const made: Mesh[] = [], hidden: Mesh[] = [];
  for (const { material, parts, sources, receive } of groups.values()) {
    if (parts.length < 2) { parts[0]!.dispose(); continue; }
    const shared = material.clone();
    if (parts[0]!.attributes.color) { shared.vertexColors = true; shared.color.set('#ffffff'); shared.roughness = 0.75; }
    if (shared.map?.userData.kind) { shared.map = shared.map.clone(); shared.map.repeat.set(1, 1); }
    const mesh = new Mesh(mergeGeometries(parts), shared);
    mesh.receiveShadow = receive;
    parts.forEach((p) => p.dispose());
    for (const s of sources) { s.visible = false; hidden.push(s); }
    made.push(mesh); root.add(mesh);
  }
  return () => {
    for (const mesh of made) { root.remove(mesh); mesh.geometry.dispose(); const m = mesh.material as MeshStandardMaterial; if (m.map?.userData.kind) m.map.dispose(); m.dispose(); }
    for (const s of hidden) s.visible = true;
  };
}
