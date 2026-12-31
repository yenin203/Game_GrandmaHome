import type { Camera, Fog, Group } from 'three';
type Pt = [number, number];
export function buildRoad(layout: { MAIN: Pt[]; BRANCH: Pt[]; ROAD: number; HALF: number }, home: { x: number; z: number; rot: number }): {
  root: Group; fog: Fog; update(camera: Camera): boolean; dispose(): void; homeIsFar(): boolean;
};
