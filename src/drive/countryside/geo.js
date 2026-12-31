// 頂點色幾何的小工具：很多零件併成一個網格，省 draw call。
import * as THREE from 'three';

export function rng(seed) {
  let s = seed;
  return (a = 0, b = 1) => { s = (s * 16807) % 2147483647; return a + (b - a) * (s - 1) / 2147483646; };
}

export class Bag {
  constructor() { this.pos = []; this.col = []; }
  tri(a, b, c, color) {
    const k = color.isColor ? color : new THREE.Color(color);
    for (const p of [a, b, c]) { this.pos.push(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]); this.col.push(k.r, k.g, k.b); }
  }
  quad(a, b, c, d, color) { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** 併入現成幾何：位置 p、旋轉 r（弧度）、縮放 s。 */
  add(geometry, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r, 'YXZ')), new THREE.Vector3(...s)));
    const a = g.attributes.position.array, k = new THREE.Color(color);
    for (let i = 0; i < a.length; i += 3) { this.pos.push(a[i], a[i + 1], a[i + 2]); this.col.push(k.r, k.g, k.b); }
    g.dispose(); geometry.dispose();
  }
  box(color, p, s, r) { this.add(new THREE.BoxGeometry(...s), color, p, r); }
  /** 兩點之間的圓柱。 */
  rod(color, a, b, r0, r1 = r0, sides = 5) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides, 1, true);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
    this.add(g, color, A.add(B).multiplyScalar(0.5).toArray());
  }
  get triangles() { return this.pos.length / 9; }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}
export const solid = () => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
