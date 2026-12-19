import type { TrackDef } from '../def';
import { CANYON } from './canyon';
import { CAVERN } from './cavern';
import { PINEWOOD } from './pinewood';
import { SUMMIT } from './summit';

/** The Snowflake Cup, in race order. */
export const TRACKS: TrackDef[] = [PINEWOOD, CAVERN, CANYON, SUMMIT];
export const CUP = { id: 'snowflake', name: 'Snowflake Cup', tracks: TRACKS.map(t => t.id) };
export const trackById = (id: string): TrackDef => TRACKS.find(t => t.id === id) ?? TRACKS[0];
