// 找東西的畫面部分：藏著的東西、阿嬤頭上的眼鏡、靠近時發亮、阿嬤伸手接。
import { useFrame } from '@react-three/fiber';
import { Color, Euler, Quaternion, Vector3, type Mesh, type MeshStandardMaterial } from 'three';
import { STOOL } from './items-data';
import { player } from '../player/move';
import { useGame } from '../store';
import { headBone, objects, quest, stepQuest } from './quest';
import { shadows } from './Items';

const v = new Vector3(), q = new Quaternion(), e = new Euler(), gold = new Color('#ffcf5a');
/** 她接過去放在膝上的位置。 */
export const LAP = new Vector3(STOOL.x, 0.655, STOOL.z - 0.2);

export function Quest() {
  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.05), s = useGame.getState();
    if (s.phase !== 'play') return;
    // 走到稻埕側、離她不遠時她才開口，屋內和按摩時不打擾
    stepQuest(dt, s.mode === 'walk' && !s.moving && player.z < STOOL.z && Math.hypot(player.x - STOOL.x, player.z - STOOL.z) < 2.5);
    // 眼鏡跟著頭：平常推在額頭上，找到時拉下來戴好
    const head = headBone();
    if (head) {
      const worn = quest.item === 'glasses' && quest.stage === 'story' ? quest.reach : 0;
      head.updateWorldMatrix(true, false);
      objects.glasses.position.copy(head.localToWorld(v.set(0, 0.143 - worn * 0.058, 0.062 + worn * 0.045)));
      head.getWorldQuaternion(objects.glasses.quaternion).multiply(q.setFromEuler(e.set(-0.75 + worn * 0.75, 0, 0)));
    }
    // 東西平順地移到她膝上放好；她低頭看一下、點點頭
    if (quest.stage === 'story' && quest.item !== 'glasses') {
      const o = objects[quest.item];
      o.position.lerp(LAP, 1 - Math.exp(-dt * 6)); o.scale.setScalar(1); o.quaternion.slerp(q.setFromEuler(e.set(0, Math.PI, 0)), 1 - Math.exp(-dt * 8)); shadows.dirty = 2;
    }
    if (head && quest.reach > 0.01) {
      const nod = quest.since > 0.7 && quest.since < 2.3 ? Math.max(0, Math.sin((quest.since - 0.7) * 7.8)) * 0.16 : 0;
      head.quaternion.multiply(q.setFromEuler(e.set((0.34 + nod) * quest.reach, 0, 0)));
    }
    const target = objects[quest.item];
    quest.glow = quest.stage === 'asked' && quest.hint >= 2 && Math.hypot(player.x - target.position.x, player.z - target.position.z) < 2;
    const power = quest.glow ? 0.35 + Math.sin(clock.elapsedTime * 4) * 0.2 : 0;
    for (const o of Object.values(objects)) o.traverse((m) => {
      const mat = (m as Mesh).material as MeshStandardMaterial | undefined;
      if (mat?.emissive) { mat.emissive.copy(gold); mat.emissiveIntensity = o === target ? power : 0; }
    });
  });
  return <group>{Object.values(objects).map((o) => <primitive key={o.uuid} object={o} />)}</group>;
}
