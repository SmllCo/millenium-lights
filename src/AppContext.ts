import { createContext, RefObject, useContext } from 'react';
import type { MapApi } from './components/WorldMap';
import type { LightDetail, LightPoint } from './lib/store';

export type Panel =
  | { kind: 'about'; push?: boolean }
  | { kind: 'form' }
  | { kind: 'light'; light: LightPoint; mine?: boolean }
  | { kind: 'group'; ids: string[]; n: number }
  | { kind: 'explore' }
  | { kind: 'stats' }
  | { kind: 'find' }
  | { kind: 'contact' }
  | { kind: 'share'; light: LightDetail | null }
  | { kind: 'area' }
  | { kind: 'published'; light: LightPoint }
  | { kind: 'pending'; id: string }
  | { kind: 'unavailable'; id: string }
  | { kind: 'awaiting'; id: string }
  | { kind: 'milestone'; t: number; link?: boolean }
  | { kind: 'milestone-mine'; t: number; id: string }
  | { kind: 'edit'; id: string }
  | { kind: 'countries'; period?: 'all' | 'day' }
  | { kind: 'cshare'; period: 'all' | 'day' }
  | { kind: 'mshare'; t: number; light: LightDetail | null; link?: boolean };

export type NewDoc = { id: string; color: string; lon: number; lat: number; country: string; at: number; status: string };

export type Ctx = {
  lights: LightPoint[];
  points: Map<string, LightPoint>;
  local: boolean;
  open(p: Panel): void;
  close(): void;
  openLight(L: LightPoint, opts?: { mine?: boolean; fly?: boolean }): void;
  discover(exclude?: string): void;
  map: RefObject<MapApi | null>;
  lit(doc: NewDoc, shake: boolean): void;
  forget(id: string): void;
  upsert(L: LightPoint): void;
};
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);
