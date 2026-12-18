import type { CourseDef, EventDef } from '../types';
import { APEX } from './apex';
import { AVALANCHE } from './avalanche';
import { FROSTBITE } from './frostbite';
import { RIFT } from './rift';
import { VILLAGE } from './village';
import { BUNNY } from './bunny';
import { GLACIER } from './glacier';
import { PINECREST } from './pinecrest';
import { SUMMIT } from './summit';
import { SUNSET } from './sunset';
import { THUNDER } from './thunder';

export const COURSES: CourseDef[] = [BUNNY, FROSTBITE, AVALANCHE, VILLAGE, RIFT, SUMMIT, PINECREST, THUNDER, SUNSET, GLACIER, APEX];

/** A cup: four races back to back, points for every finish, a trophy for the top three overall. */
export interface CupDef { id: string; name: string; tagline: string; races: string[]; color: string }
export const CUPS: CupDef[] = [
  { id: 'frost-cup', name: 'Frost Cup', tagline: 'Caves, switchbacks, a village and a glacier rift.', races: ['frost-power', 'pass-power', 'village-power', 'rift-power'], color: '#2f6fe4' },
];

export function findEvent(id: string): { course: CourseDef; event: EventDef } | null {
  for (const course of COURSES) for (const event of course.events) if (event.id === id) return { course, event };
  return null;
}

export const ALL_EVENTS = COURSES.flatMap(c => c.events.map(e => ({ course: c, event: e })));
export const MAX_STARS = ALL_EVENTS.length * 3;
