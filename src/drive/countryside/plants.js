// 植栽與小物的造型。原點在地面，之後用 instancing 複製。
import * as THREE from 'three';
import { Bag, rng } from './geo.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** 一片由根往外彎的長葉：segments 段，寬度先放後收。 */
function blade(bag, base, yaw, length, rise, droop, width, color, segments = 3) {
  const dir = V(Math.cos(yaw), 0, Math.sin(yaw)), side = V(-dir.z, 0, dir.x);
  let prev = null;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments, w = width * Math.sin(Math.PI * Math.min(0.95, t * 0.85 + 0.1));
    const c = base.clone().addScaledVector(dir, length * t).add(V(0, rise * t - droop * t * t, 0));
    const pair = [c.clone().addScaledVector(side, w), c.clone().addScaledVector(side, -w)];
    if (prev) bag.quad(prev[0], prev[1], pair[1], pair[0], color);
    prev = pair;
  }
}

export function riceClump(gold = false) {
  const bag = new Bag(), r = rng(3);
  const tones = gold ? ['#b9952f', '#d0ac3c', '#a8862b'] : ['#4e8a2c', '#69a536', '#3f7526'];
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + r(-0.3, 0.3), lean = r(0.05, 0.2), h = r(0.3, 0.46), side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.018);
    const base = V(Math.cos(a) * 0.05, 0, Math.sin(a) * 0.05), tip = V(Math.cos(a) * lean, h, Math.sin(a) * lean);
    bag.tri(base.clone().add(side), base.clone().sub(side), tip, tones[i % 3]);
  }
  return bag.geometry();
}
export function grassTuft() {
  const bag = new Bag(), r = rng(9);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, lean = r(0.08, 0.22), side = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(0.022);
    bag.tri(V(0, 0, 0).add(side), V(0, 0, 0).sub(side), V(Math.cos(a) * lean, r(0.18, 0.36), Math.sin(a) * lean), i % 2 ? '#6f9a3c' : '#84ad48');
  }
  return bag.geometry();
}
export function betelPalm() {
  const bag = new Bag(), r = rng(5);
  bag.rod('#9a9480', [0, 0, 0], [0.04, 6.4, 0], 0.11, 0.075, 6);
  for (let y = 0.8; y < 6; y += 1.05) bag.add(new THREE.CylinderGeometry(0.108 - y * 0.005, 0.11 - y * 0.005, 0.07, 6, 1, true), '#77715f', [0.04 * y / 6.4, y, 0]);
  bag.rod('#7fa64a', [0.04, 6.4, 0], [0.05, 7.2, 0], 0.085, 0.06, 6);
  for (let i = 0; i < 8; i++) blade(bag, V(0.05, 7.15, 0), i * 0.785 + r(-0.2, 0.2), r(1.3, 1.7), r(0.7, 1.1), r(1.1, 1.5), 0.24, i % 2 ? '#3f7a2e' : '#58923a', 3);
  for (let i = 0; i < 3; i++) bag.add(new THREE.OctahedronGeometry(0.11), '#d99a2b', [Math.cos(i * 2.1) * 0.12, 6.3, Math.sin(i * 2.1) * 0.12], [0, 0, 0], [1, 1.5, 1]);
  return bag.geometry();
}
export function banana() {
  const bag = new Bag(), r = rng(8);
  for (const [x, z, h] of [[0, 0, 2], [0.45, 0.25, 1.5], [-0.3, 0.4, 1.1]]) {
    bag.rod('#8aa352', [x, 0, z], [x, h, z], 0.1, 0.06, 5);
    for (let i = 0; i < 4; i++) {
      const yaw = i * 1.57 + r(-0.5, 0.5), base = V(x, h - 0.1 + i * 0.05, z);
      blade(bag, base, yaw, r(1.0, 1.4), r(0.8, 1.2), r(0.6, 1.1), 0.27, ['#4f8f2f', '#6aa838', '#3f7b2a', '#8ab844'][i], 3);
    }
  }
  return bag.geometry();
}
export function bamboo() {
  const bag = new Bag(), r = rng(12);
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, base = [Math.cos(a) * r(0.1, 0.5), 0, Math.sin(a) * r(0.1, 0.5)], h = r(3.6, 5.4);
    const mid = [base[0] * 1.5, h * 0.65, base[2] * 1.5], top = [base[0] * 2.9, h, base[2] * 2.9];
    bag.rod(i % 2 ? '#9aa34a' : '#7f9442', base, mid, 0.045, 0.035, 3);
    bag.rod(i % 2 ? '#9aa34a' : '#7f9442', mid, top, 0.035, 0.012, 3);
    for (let k = 0; k < 8; k++) {
      const t = r(0.45, 1), p = V(...mid).lerp(V(...top), (t - 0.45) / 0.55).add(V(r(-0.45, 0.45), r(-0.4, 0.3), r(-0.45, 0.45)));
      const d = V(r(-1, 1), r(-0.5, 0.1), r(-1, 1)).normalize().multiplyScalar(r(0.4, 0.65)), s = V(-d.z, 0.15, d.x).multiplyScalar(0.24);
      bag.tri(p, p.clone().add(d).add(s), p.clone().add(d.multiplyScalar(1.1)).sub(s.multiplyScalar(0.3)), ['#5e8f34', '#76a83e', '#4c7b2c'][k % 3]);
    }
  }
  return bag.geometry();
}
export function tree() {
  const bag = new Bag(), r = rng(21);
  bag.rod('#6f4a2e', [0, 0, 0], [0, 1.5, 0], 0.18, 0.12, 6);
  for (const [x, y, z, s] of [[0, 2.4, 0, 1.15], [-0.8, 2.0, 0.3, 0.8], [0.75, 2.05, -0.25, 0.85], [0.1, 3.1, 0.15, 0.75]])
    bag.add(new THREE.IcosahedronGeometry(s, 0), ['#4f7d36', '#5f9040', '#6b9a46'][Math.floor(r(0, 3))], [x, y, z], [r(0, 3), r(0, 3), 0], [1, 0.82, 1]);
  return bag.geometry();
}
