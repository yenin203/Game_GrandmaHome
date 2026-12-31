// 正廳的老電視：進遊戲後才載入模型；螢幕畫面全部自製（雜訊、彩色測試圖、小雞走路）。
import { useFrame } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import { Box3, CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, Raycaster, SRGBColorSpace, Vector3, type Camera, type Group, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { TV } from '../courtyard-layout';
import { useGame } from '../store';
import { canvas } from './textures';

/** 墊在電視下面的矮架高度，站著看螢幕才不會只看到上緣。 */
const STAND = 0.2;
let glass: Mesh | null = null;
const probe = new Raycaster(), at = new Vector3(), dir = new Vector3();
/** 從鏡頭看螢幕：露出幾成、畫面上的下緣（CSS px）。 */
export function tvView(camera: Camera, el: HTMLElement): { clear: number; bottom: number } {
  if (!glass || !model) return { clear: 0, bottom: el.clientHeight * 0.6 };
  glass.geometry.computeBoundingBox();
  const { min, max } = glass.geometry.boundingBox!;
  let seen = 0, bottom = 0;
  for (const u of [0.12, 0.5, 0.88]) for (const v of [0.12, 0.5, 0.88]) {
    glass.localToWorld(at.set(min.x + (max.x - min.x) * u, min.y + (max.y - min.y) * v, max.z));
    probe.set(camera.position, dir.copy(at).sub(camera.position).normalize());
    if (probe.intersectObject(model as Object3D, true)[0]?.object === glass) seen++;
  }
  for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) {
    glass.localToWorld(at.set(x, y, max.z)).project(camera);
    bottom = Math.max(bottom, (1 - at.y) / 2 * el.clientHeight);
  }
  return { clear: seen / 9, bottom };
}
/** 螢幕中心（準星對這裡）；模型到手後改用實際位置。 */
export const tvSpot = new Vector3(TV.x + 0.2, 0.5, TV.z);
const W = 160, H = 120;
const [cv, g] = canvas(W, H);
const tex = new CanvasTexture(cv); tex.colorSpace = SRGBColorSpace; tex.flipY = false;
const screen = new MeshBasicMaterial({ map: tex, toneMapped: false });
const noise = g.createImageData(W, H);
let model: Group | null = null, loading = false, last = -1;

function draw(mode: number, t: number): void {
  if (mode === 1) {
    for (let i = 0; i < noise.data.length; i += 4) { const v = Math.random() * 220; noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = v; noise.data[i + 3] = 255; }
    g.putImageData(noise, 0, 0);
  } else if (mode === 2) {
    ['#e8e8e0', '#e6d34a', '#4ac3c9', '#5fbf5a', '#c45ab4', '#d04a3c', '#3f5fc0'].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * W / 7, 0, W / 7 + 1, H * 0.75); });
    g.fillStyle = '#222'; g.fillRect(0, H * 0.75, W, H * 0.25);
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.arc(W / 2, H * 0.42, 34, 0, 7); g.moveTo(W / 2 - 34, H * 0.42); g.lineTo(W / 2 + 34, H * 0.42); g.stroke();
  } else if (mode === 3) {
    g.fillStyle = '#a9dcf0'; g.fillRect(0, 0, W, H); g.fillStyle = '#7fb45a'; g.fillRect(0, 88, W, 32);
    g.fillStyle = '#ffdc4a'; g.beginPath(); g.arc(134, 22, 12, 0, 7); g.fill();
    for (let i = 0; i < 3; i++) {      // 三隻小雞排隊走過
      const x = ((t * 26 + i * 42) % (W + 40)) - 20, y = 82 - Math.abs(Math.sin(t * 7 + i)) * 4, r = i ? 9 : 13;
      g.fillStyle = i ? '#ffe36a' : '#fff6d8'; g.beginPath(); g.arc(x, y, r, 0, 7); g.arc(x + r * 0.8, y - r * 0.8, r * 0.65, 0, 7); g.fill();
      g.fillStyle = '#e8862c'; g.fillRect(x + r * 1.3, y - r, 6, 4); g.fillRect(x - 4, y + r - 1, 2, 6); g.fillRect(x + 4, y + r - 1, 2, 6);
      g.fillStyle = '#222'; g.fillRect(x + r, y - r * 1.1, 2, 2);
    }
  } else {
    g.fillStyle = '#1c2422'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ffffff14'; g.beginPath(); g.ellipse(50, 34, 34, 18, -0.4, 0, 7); g.fill();
  }
  tex.needsUpdate = true;
}

export function Tv() {
  const playing = useGame((s) => s.phase === 'play');
  const [ready, setReady] = useState(!!model);
  useEffect(() => {
    if (!playing || model || loading) return;
    // 進了遊戲、稍微空下來才抓，不佔首次載入
    const timer = window.setTimeout(() => {
      loading = true;
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${import.meta.env.BASE_URL}models/yard/tv.glb`).then((gltf) => {
        model = gltf.scene;
        model.position.set(TV.x, STAND, TV.z); model.rotation.y = Math.PI / 2;
        // 螢幕稍微往前、縮小，留在櫃框裡面，周圍一圈深色
        const node = model.getObjectByName('screen');
        const panes: Mesh[] = [];      // 先收集再加底板，避免走訪到剛加的底板
        node?.traverse((o) => { if ((o as Mesh).isMesh) panes.push(o as Mesh); });
        for (const m of panes) {
          m.geometry.computeBoundingBox();
          const box = m.geometry.boundingBox!, c = box.getCenter(new Vector3()), size = box.getSize(new Vector3());
          m.geometry = m.geometry.clone().translate(-c.x, -c.y, -c.z).scale(0.86, 0.86, 1).translate(c.x, c.y, c.z + 0.045);
          const bezel = new Mesh(new PlaneGeometry(size.x * 1.02, size.y * 1.02), new MeshBasicMaterial({ color: '#0d0b0a' }));
          bezel.position.set(c.x, c.y, box.min.z + 0.043);
          node!.add(bezel);
        }
        model.updateMatrixWorld(true);
        model.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
        const face = model.getObjectByName('screen');
        if (face) { face.traverse((o) => { const m = o as Mesh; if (m.isMesh && m.geometry.type !== 'PlaneGeometry') { glass = m; glass.material = screen; } }); new Box3().setFromObject(face).getCenter(tvSpot); }
        setReady(true); useGame.setState({ tvReady: true });
      }, (e: unknown) => { loading = false; console.error('電視模型載入失敗', e); });
    }, 600);
    return () => clearTimeout(timer);
  }, [playing]);
  useFrame(({ clock }) => {
    const mode = useGame.getState().tv;
    if (mode === last && (mode === 0 || mode === 2)) return;
    last = mode; draw(mode, clock.elapsedTime);
  });
  return (
    <group>
      <mesh position={[TV.x, STAND / 2, TV.z]} castShadow receiveShadow><boxGeometry args={[0.56, STAND, 1.06]} /><meshStandardMaterial color="#5a321d" roughness={0.6} /></mesh>
      {ready && model ? <primitive object={model} /> : <mesh position={[TV.x, STAND + 0.39, TV.z]}><boxGeometry args={[0.52, 0.77, 1]} /><meshStandardMaterial color="#6b3d26" /></mesh>}
    </group>
  );
}
