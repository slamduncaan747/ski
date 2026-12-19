// Track definitions are written like a racing line: a sequence of straights and turns, each carrying
// sticky settings (grade, width, walls, terrain style) and features placed relative to its start.

export type ThemeId = 'pines' | 'cavern' | 'canyon' | 'summit';

/** What the land beside the track does (the renderer shapes terrain from it). */
export type SideStyle = 'hill' | 'canyon' | 'ridge' | 'cliffL' | 'cliffR' | 'cave' | 'open';

export type Walls = 'both' | 'none' | 'L' | 'R';

export type Feat =
  /** A jump ramp rising h over len metres to a lip; gap metres of nothing beyond it. */
  | { f: 'kick'; at: number; h?: number; len?: number; gap?: number }
  /** Rollers: a run of bumps to pump (or to catch air off). */
  | { f: 'roll'; at: number; len: number; amp?: number; wl?: number }
  /** Dash pad between lateral offsets d0..d1 (metres, + is right). */
  | { f: 'boost'; at: number; d?: number; w?: number; len?: number }
  /** A row of item boxes across the track. */
  | { f: 'boxes'; at: number; n?: number }
  /** An island splitting the track into two lanes. */
  | { f: 'divide'; at: number; len: number; d0: number; d1: number; kind?: 'trees' | 'rocks' | 'ice' | 'hoodoo' | 'chalet' }
  /** A roofed section. */
  | { f: 'tunnel'; at: number; len: number; kind: 'rock' | 'ice' | 'wood' }
  /** Slick ice underfoot (faster, less grip). */
  | { f: 'ice'; at: number; len: number }
  /** A named zone banner arch. */
  | { f: 'zone'; at: number; name: string }
  /** A one-off model beside or on the track. */
  | { f: 'prop'; at: number; d: number; model: string; rot?: number; scale?: number };

export interface Seg {
  k: 'S' | 'T';
  /** Straight length (m). */
  len?: number;
  /** Turn angle in degrees: positive turns right, negative left. */
  deg?: number;
  /** Tightest radius of the turn (m). */
  r?: number;
  /** Drop per metre (0.2 = 20 % downhill); sticky. */
  grade?: number;
  /** Half width (m); sticky, eased in over the segment start. */
  w?: number;
  /** Walls; sticky. */
  walls?: Walls;
  /** Terrain beside the track; sticky. */
  side?: SideStyle;
  /** Bank multiplier for this segment (default 1). */
  bank?: number;
  feats?: Feat[];
}

export interface TrackDef {
  id: string;
  name: string;
  /** One line under the name on the menu. */
  blurb: string;
  theme: ThemeId;
  /** Height of the start (only matters for the altimeter). */
  y0?: number;
  /** Starting heading in degrees (0 = +Z). */
  heading?: number;
  segs: Seg[];
  /** Music key: root note (Hz) and tempo. */
  music: { root: number; bpm: number };
}

// Small builders keep the track files readable.
export const S = (len: number, o: Omit<Seg, 'k' | 'len'> = {}): Seg => ({ k: 'S', len, ...o });
export const T = (deg: number, r: number, o: Omit<Seg, 'k' | 'deg' | 'r'> = {}): Seg => ({ k: 'T', deg, r, ...o });
