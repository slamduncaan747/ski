import { fmtInt, fmtTime } from '../core/math';
import type { EventDef, EventKind } from '../world/types';

export const KIND_LABEL: Record<EventKind | 'freeride', string> = {
  tutorial: 'Lesson', race: 'Time trial', rivals: 'Race', slalom: 'Slalom', trick: 'Slopestyle',
  collect: 'Token hunt', avalanche: 'Avalanche!', power: 'Power race', freeride: 'Free ride',
};

export const KIND_ICON: Record<EventKind | 'freeride', string> = {
  tutorial: '🎓', race: '⏱️', rivals: '🏁', slalom: '🚩', trick: '🤸', collect: '🪙', avalanche: '🌨️', power: '⚡', freeride: '❄️',
};

export const KIND_GOAL: Record<EventKind, string> = {
  tutorial: 'Reach the bottom and tick off the coach\'s goals.',
  race: 'Beat the clock. Your best run comes back as a ghost to chase.',
  rivals: 'Finish ahead of the pack. Bump them off your line if you must.',
  slalom: 'Pass every gate on the correct side. Each miss adds a time penalty.',
  trick: 'Score points with tricks, grinds and gaps. Chain them into combos for multipliers.',
  collect: 'Grab the gold tokens scattered down the run.',
  avalanche: 'The mountain is coming down behind you. Keep moving and do not look back.',
  power: 'Anything goes. Ski through <b>?</b> boxes for power-ups, then swipe a thumb up (or tap the item, or press <kbd>E</kbd>) to fire: rockets, homing snowballs, ice slicks, shields and avalanche bombs. Finish first.',
};

const ord = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

/** Format a value in an event's own metric (star thresholds, personal bests). */
export function fmtMetric(ev: EventDef, v: number, tokens?: number): string {
  switch (ev.kind) {
    case 'race': case 'slalom': return fmtTime(v);
    case 'rivals': case 'power': return ord(Math.round(v));
    case 'trick': return fmtInt(v);
    case 'collect': return v <= 1 ? `${Math.round(v * 100)}%` : `${v}${tokens ? ` / ${tokens}` : ''}`;
    case 'avalanche': return v < 0 ? 'Caught' : v === 0 ? 'Escape' : `${Math.round(v)} m`;
    case 'tutorial': return `${v} / 4`;
  }
}

/** Human label for one star threshold. */
export function fmtTarget(ev: EventDef, v: number): string {
  switch (ev.kind) {
    case 'race': case 'slalom': return `under ${fmtTime(v)}`;
    case 'rivals': case 'power': return v === 1 ? 'win' : `top ${v}`;
    case 'trick': return `${fmtInt(v)} pts`;
    case 'collect': return v >= 1 ? 'all tokens' : `${Math.round(v * 100)}% tokens`;
    case 'avalanche': return v === 0 ? 'escape' : `${v} m ahead`;
    case 'tutorial': return `${v} goal${v > 1 ? 's' : ''}`;
  }
}

export function starHtml(n: number, max = 3): string {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="star${i < n ? ' on' : ''}">★</span>`;
  return s;
}

export const hex = (c: number): string => '#' + c.toString(16).padStart(6, '0');

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
