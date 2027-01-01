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
  washing: boolean; washStep: number; tableAlmost: boolean;
  drove: boolean; tv: number; tvReady: boolean; trikeReady: boolean; quest: string | null; carrying: boolean;
  kitchenShown: boolean; bedroomShown: boolean; greet: 'none' | 'offer' | 'waving';
  driveStage: 'road' | 'parked' | 'foot'; driveHint: string | null; fade: boolean;
}

export const useGame = create<State>(() => ({
  phase: 'loading', mode: 'walk', moving: false, locked: false,
  target: null, prompt: null, guide: false, held: null,
  placed: 0, wiped: false, massaged: false, rounds: 0, shown: false,
  bubble: null, shots: null,
  washing: false, washStep: 0, tableAlmost: false, kitchenShown: false, bedroomShown: false, greet: 'none',
  driveStage: 'road', driveHint: null, fade: false, drove: false, tv: 0, tvReady: false, trikeReady: false, quest: null, carrying: false,
  muted: localStorage.getItem('grandma-home.muted') === '1',
}));

let timer = 0, key = 0;
/** 配音的接點（audio/voice.ts 填）：要不要讓這句蓋掉字幕、播出來、還在不在說。 */
export const voiceHook = { accepts: (_text: string): boolean => true, say: (_text: string, _key: number): void => {}, holding: (_key: number): boolean => false };
export function say(text: string, ms = 3600): void {
  if (!voiceHook.accepts(text)) return;
  clearTimeout(timer);
  const id = ++key;
  useGame.setState({ bubble: { text, key: id } });
  voiceHook.say(text, id);
  // 時間到了語音還沒說完就再等
  const clear = () => { if (voiceHook.holding(id)) timer = window.setTimeout(clear, 200); else useGame.setState({ bubble: null }); };
  timer = window.setTimeout(clear, ms);
}
