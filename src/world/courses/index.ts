import type { CourseDef, EventDef } from '../types';
import { APEX } from './apex';
import { BUNNY } from './bunny';
import { GLACIER } from './glacier';
import { PINECREST } from './pinecrest';
import { SUMMIT } from './summit';
import { SUNSET } from './sunset';
import { THUNDER } from './thunder';

export const COURSES: CourseDef[] = [BUNNY, SUMMIT, PINECREST, THUNDER, SUNSET, GLACIER, APEX];

export function findEvent(id: string): { course: CourseDef; event: EventDef } | null {
  for (const course of COURSES) for (const event of course.events) if (event.id === id) return { course, event };
  return null;
}

export const ALL_EVENTS = COURSES.flatMap(c => c.events.map(e => ({ course: c, event: e })));
export const MAX_STARS = ALL_EVENTS.length * 3;
