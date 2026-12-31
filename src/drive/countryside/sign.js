// 路口牌子：立柱維持原位（可行駛範圍外），牌面用懸臂掛到車道上方，車內的鏡子與吊飾擋不到。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const SIGN = { postX: 4.9, x: 1.4, y: 4.7, z: -217, w: 1.5, h: 0.75 };

export function buildSign() {
  const g = new THREE.Group();
  const c = document.createElement('canvas'); c.width = 384; c.height = 192;
  const d = c.getContext('2d');
  d.fillStyle = '#2f6b4f'; d.fillRect(0, 0, 384, 192); d.strokeStyle = '#fff'; d.lineWidth = 9; d.strokeRect(9, 9, 366, 174);
  d.fillStyle = '#fff'; d.font = '700 87px "PingFang TC", sans-serif'; d.textAlign = 'center'; d.textBaseline = 'middle'; d.fillText('阿嬤家 →', 192, 99);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const steel = new THREE.MeshLambertMaterial({ color: '#8b877d' });
  const top = SIGN.y + SIGN.h / 2 + 0.14;
  const parts = [];
  const bar = (w, h, x, y) => parts.push(new THREE.BoxGeometry(w, h, 0.09).translate(x, y, SIGN.z - 0.07));
  bar(0.16, top + 0.1, SIGN.postX, (top + 0.1) / 2);
  bar(SIGN.postX - SIGN.x + SIGN.w / 2, 0.09, (SIGN.postX + SIGN.x - SIGN.w / 2) / 2, top);
  for (const s of [-0.5, 0.5]) bar(0.05, 0.16, SIGN.x + s * SIGN.w * 0.7, top - 0.08);
  g.add(new THREE.Mesh(mergeGeometries(parts), steel));
  const board = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.w, SIGN.h), new THREE.MeshBasicMaterial({ map, toneMapped: false, fog: false }));
  board.name = 'sign-board'; board.position.set(SIGN.x, SIGN.y, SIGN.z); g.add(board);
  return g;
}
