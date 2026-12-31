import { create } from 'zustand';
import type { ItemId } from './scene/items-data';

export type Phase = 'loading' | 'start' | 'drive' | 'play' | 'compare';
export type Mode = 'walk' | 'table' | 'massage' | 'ride';

interface State {
  phase: Phase; mode: Mode; moving: boolean; locked: boolean;
  target: string | null; prompt: string | null; guide: boolean; held: ItemId | null;
  placed: number; wiped: boolean; massaged: boolean; rounds: number; shown: boolean;
  bubble: { text: string; key: number } | null;
  shots: [[string, string], [string, string]] | null;
  muted: boolean;
  washing: boolean; washStep: number;
  drove: boolean; tv: number; tvReady: boolean; trikeReady: boolean; quest: string | null; carrying: boolean;
  kitchenShown: boolean; bedroomShown: boolean;
  driveStage: 'road' | 'parked' | 'foot'; driveHint: string | null; fade: boolean;
}

export const useGame = create<State>(() => ({
  phase: 'loading', mode: 'walk', moving: false, locked: false,
  target: null, prompt: null, guide: false, held: null,
  placed: 0, wiped: false, massaged: false, rounds: 0, shown: false,
  bubble: null, shots: null,
  washing: false, washStep: 0, kitchenShown: false, bedroomShown: false,
  driveStage: 'road', driveHint: null, fade: false, drove: false, tv: 0, tvReady: false, trikeReady: false, quest: null, carrying: false,
  muted: localStorage.getItem('grandma-home.muted') === '1',
}));

let timer = 0, key = 0;
export function say(text: string, ms = 3600): void {
  clearTimeout(timer);
  useGame.setState({ bubble: { text, key: ++key } });
  timer = window.setTimeout(() => useGame.setState({ bubble: null }), ms);
}
