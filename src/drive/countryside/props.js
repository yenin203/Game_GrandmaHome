// 小驚喜與房舍，全部併進同一個頂點色網格。
import * as THREE from 'three';

/** 在 (x,z) 面向 yaw 放一組零件：回傳把本地座標轉到世界的函式。 */
const frame = (x, z, yaw, k = 1) => (p) => [x + (p[0] * Math.cos(yaw) + p[2] * Math.sin(yaw)) * k, p[1] * k, z + (p[2] * Math.cos(yaw) - p[0] * Math.sin(yaw)) * k];

export function egret(bag, x, z, yaw, feeding = false, k = 1) {
  const at = frame(x, z, yaw, k), white = '#f6f5ee', leg = '#4a4436';
  for (const s of [-0.07, 0.07]) bag.rod(leg, at([0, 0, s]), at([0.02, 0.46, s * 0.6]), 0.012, 0.012, 3);
  bag.add(new THREE.SphereGeometry(0.17, 7, 5), white, at([0, 0.56, 0]), [0, yaw, feeding ? -0.35 : 0.3], [1.55 * k, 0.85 * k, 0.8 * k]);
  bag.tri(at([-0.2, 0.58, 0.06]), at([-0.2, 0.58, -0.06]), at([-0.45, 0.46, 0]), white);
  const head = feeding ? [0.48, 0.3, 0] : [0.3, 0.98, 0], neck = feeding ? [0.36, 0.55, 0] : [0.16, 0.8, 0];
  bag.rod(white, at([0.18, 0.6, 0]), at(neck), 0.045, 0.03, 4);
  bag.rod(white, at(neck), at(head), 0.03, 0.028, 4);
  bag.add(new THREE.SphereGeometry(0.055, 6, 4), white, at(head), [0, yaw, 0], [1.3 * k, k, k]);
  bag.rod('#e8a327', at([head[0] + 0.05, head[1], 0]), at([head[0] + 0.21, head[1] - (feeding ? 0.14 : 0.05), 0]), 0.024, 0.002, 4);
}
export function scarecrow(bag, x, z, yaw, k = 1) {
  const at = frame(x, z, yaw, k), size = (v) => v.map((n) => n * k);
  bag.rod('#8a6a3c', at([0, 0, 0]), at([0, 1.5, 0]), 0.045, 0.045, 5);
  bag.rod('#8a6a3c', at([0, 1.22, -0.62]), at([0, 1.22, 0.62]), 0.035, 0.035, 4);
  bag.box('#c9493a', at([0, 1.06, 0]), size([0.24, 0.48, 0.44]), [0, yaw, 0]);
  for (const s of [-1, 1]) {
    bag.box('#c9493a', at([0, 1.22, s * 0.36]), size([0.16, 0.16, 0.32]), [0, yaw, 0]);
    for (let i = -1; i <= 1; i++) bag.tri(at([0, 1.26, s * 0.62]), at([0, 1.18, s * 0.62]), at([i * 0.07, 1.12 + i * 0.05, s * 0.8]), '#d9b452');
  }
  bag.add(new THREE.SphereGeometry(0.16 * k, 8, 6), '#e7d3a4', at([0, 1.5, 0]));
  bag.add(new THREE.ConeGeometry(0.34 * k, 0.2 * k, 10, 1, true), '#c99a3e', at([0, 1.69, 0]));
  for (const s of [-0.055, 0.055]) bag.box('#3a2c20', at([0.165, 1.53, s]), size([0.012, 0.03, 0.03]), [0, yaw, 0]);
}
/** 土地公廟：矮台、紅牆、燕尾屋脊、香爐。「福」字牌另外貼。 */
export function shrine(bag, x, z, yaw) {
  const at = frame(x, z, yaw), red = '#b23a26', stone = '#a9a293', gold = '#d8a63c', tile = '#c4622f';
  bag.box(stone, at([0, 0.18, 0]), [1.7, 0.36, 1.9], [0, yaw, 0]);
  bag.box(stone, at([1.0, 0.07, 0]), [0.4, 0.14, 1.2], [0, yaw, 0]);
  bag.box(red, at([-0.6, 0.98, 0]), [0.14, 1.24, 1.5], [0, yaw, 0]);
  for (const s of [-0.72, 0.72]) {
    bag.box(red, at([-0.1, 0.98, s]), [1.14, 1.24, 0.12], [0, yaw, 0]);
    bag.rod(red, at([0.62, 0.36, s]), at([0.62, 1.6, s]), 0.075, 0.075, 8);
  }
  bag.box('#5a2018', at([-0.5, 0.95, 0]), [0.04, 0.8, 0.9], [0, yaw, 0]);
  bag.box(gold, at([0.62, 1.66, 0]), [0.14, 0.16, 1.66], [0, yaw, 0]);
  // 屋面與往兩端翹起的燕尾
  const n = 10;
  for (let i = 0; i < n; i++) {
    const za = -1.15 + 2.3 * i / n, zb = -1.15 + 2.3 * (i + 1) / n, lift = (v) => 0.3 * (v / 1.15) ** 4;
    for (const side of [1, -1]) bag.quad(at([side * 0.98 + 0.05, 1.7 + lift(za) * 0.4, za * 0.92]), at([side * 0.98 + 0.05, 1.7 + lift(zb) * 0.4, zb * 0.92]), at([0.05, 2.14 + lift(zb), zb]), at([0.05, 2.14 + lift(za), za]), side > 0 ? tile : '#a84e24');
    bag.rod('#7e2a1b', at([0.05, 2.17 + lift(za), za]), at([0.05, 2.17 + lift(zb), zb]), 0.05, 0.05, 5);
  }
  bag.add(new THREE.CylinderGeometry(0.17, 0.12, 0.22, 10), '#7a6a4a', at([0.95, 0.47, 0]));
  for (const s of [-0.05, 0.02, 0.07]) bag.rod('#d2452c', at([0.95, 0.55, s]), at([0.95, 0.86, s * 1.4]), 0.006, 0.006, 3);
}
/** 路邊曬稻穀：鋪成一長條，有耙出來的溝。 */
export function grain(bag, pts) {
  for (let i = 1; i < pts.length; i++) {
    const [ax, az, nx, nz] = pts[i - 1], [bx, bz, mx, mz] = pts[i];
    for (let k = 0; k < 7; k++) {
      const u = k * 0.2, v = u + 0.18;
      bag.quad([ax + nx * u, 0.035 + (k % 2) * 0.012, az + nz * u], [ax + nx * v, 0.035 + (k % 2) * 0.012, az + nz * v], [bx + mx * v, 0.035 + (k % 2) * 0.012, bz + mz * v], [bx + mx * u, 0.035 + (k % 2) * 0.012, bz + mz * u], k % 2 ? '#e7bd55' : '#d3a53f');
    }
  }
}
export function farmhouse(bag, x, z, yaw, kind) {
  const at = frame(x, z, yaw), tin = kind === 'tin';
  const wall = tin ? '#d9d6c8' : '#b8533a', roof = tin ? ['#6f9c95', '#8db7ad'] : ['#a5301f', '#c0472c'], W = 7, D = 5, H = 2.7, R = tin ? 3.5 : 4.0;
  bag.box(wall, at([0, H / 2, 0]), [D, H, W], [0, yaw, 0]);
  for (const s of [-1, 1]) bag.tri(at([-D / 2, H, s * W / 2]), at([D / 2, H, s * W / 2]), at([0, R, s * W / 2]), wall);
  // 浪板或筒瓦：深淺相間的長條
  const n = 16;
  for (let i = 0; i < n; i++) {
    const za = -W / 2 - 0.35 + (W + 0.7) * i / n, zb = za + (W + 0.7) / n;
    for (const side of [1, -1]) bag.quad(at([side * (D / 2 + 0.45), H - 0.1, za]), at([side * (D / 2 + 0.45), H - 0.1, zb]), at([0, R + 0.06, zb]), at([0, R + 0.06, za]), roof[i % 2]);
  }
  bag.rod(tin ? '#54706c' : '#7e2a1b', at([0, R + 0.1, -W / 2 - 0.4]), at([0, R + 0.1, W / 2 + 0.4]), 0.09, 0.09, 5);
  bag.box('#5a3a26', at([D / 2 + 0.02, 1.0, 0]), [0.05, 2.0, 1.1], [0, yaw, 0]);
  for (const s of [-2.2, 2.2]) {
    bag.box('#e9dcb8', at([D / 2 + 0.02, 1.45, s]), [0.05, 0.9, 1.0], [0, yaw, 0]);
    bag.box('#4a3426', at([D / 2 + 0.05, 1.45, s]), [0.04, 0.74, 0.84], [0, yaw, 0]);
  }
}
