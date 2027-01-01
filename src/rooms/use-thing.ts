// 動手開關房間裡的東西。
import gsap from 'gsap';
import { gas, playRadio, water } from '../audio/rooms';
import { cabinetSound } from '../audio/moves';
import { sfx } from '../audio/synth';
import { reducedMotion } from '../scene/CameraRig';
import { shadows } from '../scene/Items';
import { models } from './room-models';
import { on, type Thing } from './rooms-data';

const turn = (node: object | undefined, to: Record<string, number>) => {
  if (node) gsap.to((node as { rotation: object }).rotation, { ...to, duration: reducedMotion() ? 0.001 : 0.45, ease: 'power2.inOut', onUpdate: () => { shadows.dirty = 2; } });
};
export function setThing(thing: Thing, value: boolean): void {
  on[thing] = value;
  const k = models.kitchen.nodes, b = models.bedroom.nodes, angle = value ? 1.9 : 0;
  if (thing === 'cupboard') { turn(k['cupboard-door-left'], { y: angle }); turn(k['cupboard-door-right'], { y: -angle }); }
  if (thing === 'wardrobe') { turn(b['wardrobe-door-left'], { y: angle }); turn(b['wardrobe-door-right'], { y: -angle }); }
  if (thing === 'stove') { turn(k['gas-stove--knob-left'], { z: value ? -1.4 : 0 }); turn(k['gas-stove--knob-right'], { z: value ? 1.4 : 0 }); gas(value ? 0.06 : 0); }
  if (thing === 'faucet') { turn(k['faucet--handle'], { y: value ? 0.9 : 0 }); water(value ? 0.09 : 0); }
  if (thing === 'radio') playRadio(value);
}
export function toggleThing(thing: Thing): void {
  if (thing === 'cupboard' || thing === 'wardrobe') cabinetSound(!on[thing]); else sfx.snap();
  setThing(thing, !on[thing]);
}
export function resetThings(): void { for (const t of Object.keys(on) as Thing[]) if (on[t]) setThing(t, false); }
