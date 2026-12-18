// Pure data types describing a course. Nothing here touches three.js or the DOM,
// so courses can be built and simulated headlessly (tests, calibration bots).

/** World coordinates: x across the valley, y up, z downhill. `lx` is a lateral offset from the run's centreline. */

export type Surface = 'piste' | 'powder' | 'ice';

/**
 * What a world is made of: snowy pines, a crystal glacier, a candy mountain, a volcano, a haunted wood,
 * or a rainbow road in space. Sets the trees, rocks, particles and how hazards look.
 */
export type Biome = 'snow' | 'ice' | 'candy' | 'lava' | 'spooky' | 'space';

export interface Theme {
  label: string;
  skyTop: number;
  skyMid: number;
  skyHorizon: number;
  sunColor: number;
  /** Direction *towards* the sun. */
  sunDir: [number, number, number];
  fog: number;
  fogNear: number;
  fogFar: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  sunIntensity: number;
  /** Snow colours baked into terrain vertex colours. */
  snowLit: number;
  snowShade: number;
  snowWarm: number;
  rock: [number, number];
  pine: [number, number];
  /** 0..1 amount of falling snow. */
  snowfall: number;
  /** 0..1 how much lamps/windows glow (dusk courses). */
  glow: number;
  /** Background mountain tint. */
  peaks: [number, number, number];
  music: { root: number; scale: number[]; bpm: number };
  /** World kit (default snow). */
  biome?: Biome;
  /** 0..1 stars in the sky. */
  stars?: number;
}

export type TerrainFeature =
  /** Half-pipe trench running downhill. */
  | { kind: 'gully'; lx: number; z0: number; z1: number; w: number; d: number }
  /** A raised shelf that ends in a sharp drop at `z`, between lx0..lx1. */
  | { kind: 'cliff'; z: number; lx0: number; lx1: number; drop: number; run?: number }
  /** Rhythmic bumps across the piste. */
  | { kind: 'rollers'; z0: number; z1: number; spacing: number; amp: number; halfW: number }
  /** Gaussian hill: hips, spines and natural kickers. */
  | { kind: 'mound'; lx: number; z: number; r: number; h: number; rz?: number }
  /** Frozen lake: flattened and icy. */
  | { kind: 'lake'; lx: number; z: number; r: number }
  /** Flat building pad. */
  | { kind: 'pad'; lx: number; z: number; r: number; edge: number }
  /** Hard-packed ice on the piste: fast, slippery and loud. Elliptical, `rz` along the run. */
  | { kind: 'ice'; lx: number; z: number; r: number; rz?: number }
  /**
   * The run splits around a forested ridge between z0 and z1: a wide groomed lane on one side, a tight
   * icy chute on the other (`chute` is the side, +1 = +x). The groomed lane swings `split` metres off the
   * centreline; the chute stays nearer the fall line (`chuteSplit`, default 55% of split), so it is the faster line.
   */
  | { kind: 'fork'; z0: number; z1: number; split: number; chute: 1 | -1; chuteSplit?: number; ridge?: number; laneW?: number; chuteW?: number; prize?: 'gate' | 'chest' }
  /** A banked turn: the snow rises `h` metres up the `side` edge of the piste (+1 = +x) between z0 and z1. */
  | { kind: 'berm'; z0: number; z1: number; side: 1 | -1; h: number; w?: number }
  /**
   * Ice luge: the whole run sinks into a glassy U-shaped chute `w` metres either side of the line and `d` deep,
   * that follows every corner. Steep walls you can ride high on; no way out until it ends.
   */
  | { kind: 'luge'; z0: number; z1: number; w: number; d: number }
  /**
   * A crevasse across the run at z: a slot `w` metres long (downhill) and `d` deep between lx0 and lx1.
   * Clear it with speed, or take a snow bridge ([lx, half-width]); fall in and you climb out at the bottom.
   */
  | { kind: 'crevasse'; z: number; w: number; d: number; lx0: number; lx1: number; bridges?: [number, number][]; lava?: boolean }
  /**
   * A cave the run dives through between z0 and z1: sheer walls `w` metres either side of the line and a
   * roof `h` metres up. Ice caves glow blue; rock tunnels are lit by lanterns.
   */
  | { kind: 'tunnel'; z0: number; z1: number; w: number; h: number; ice?: boolean };

export interface KickerDef { lx: number; z: number; h: number; hw?: number; len?: number }
export interface RailDef { lx: number; z: number; len: number; h: number; kind: 'rail' | 'box' | 'log' }
/** A glowing chevron pad on the snow: ride over it for a burst of speed. */
export interface BoostDef { lx: number; z: number; w?: number }
/**
 * Something big that moves: a snowcat grooming back and forth across the run, or a giant snowball that
 * rolls down from the side every `period` seconds, or a ghost drifting to and fro that knocks you off balance.
 * Moves between (lx0, z0) and (lx1, z1).
 */
export interface MoverDef { kind: 'snowcat' | 'boulder' | 'ghost'; lx0: number; lx1: number; z0: number; z1?: number; period?: number; phase?: number }

export type PropDef =
  | { kind: 'hut'; lx: number; z: number; s?: number; ry?: number; roof?: number; sign?: string }
  | { kind: 'bunting'; z: number; span?: number; h?: number }
  | { kind: 'lanterns'; z0: number; z1: number; every: number; lx: number }
  | { kind: 'sign'; lx: number; z: number; text: string; bg: string; fg?: string; w?: number; h?: number; ry?: number }
  | { kind: 'arch'; z: number; text: string; color: string; span?: number }
  | { kind: 'penguins'; lx: number; z: number; r: number; n: number }
  | { kind: 'crowd'; z0: number; n: number }
  | { kind: 'bridge'; lx: number; z: number; len: number; h: number; text?: string }
  | { kind: 'snowman'; lx: number; z: number }
  | { kind: 'chairlift'; lx: number; z0: number; z1: number };

/** A trick "gap": take off inside `from`, land inside `to` (or just pass through `to` for kind 'pass'). */
export interface GapDef {
  id: string;
  name: string;
  pts: number;
  kind: 'air' | 'pass';
  /** Minimum hang time for air gaps. */
  minAir?: number;
  from?: { z0: number; z1: number; lx0: number; lx1: number };
  to: { z0: number; z1: number; lx0: number; lx1: number };
}

/** Where collectibles go. Lines are interpolated; arcs follow a jump trajectory. */
export type PickupSpec =
  | { kind: 'line'; lx0: number; z0: number; lx1: number; z1: number; n: number; h?: number }
  | { kind: 'arc'; lx: number; z0: number; z1: number; n: number; peak: number; base?: 'lip' | 'ground' }
  | { kind: 'point'; lx: number; z: number; h?: number }
  | { kind: 'rails' };

export interface RivalDef {
  name: string;
  jacket: number;
  hat: string;
  /** 0..1: line precision and reaction time (how quickly their thumbs respond). */
  skill: number;
  /** The shop skis they race on (a SKIS id; default rentals). Same skis, same speed as yours. */
  ski?: string;
  /** Lateral line preference. */
  line: number;
  yeti?: boolean;
  /** 0..1 appetite for risk: takes the chute at forks when >= 0.5. */
  risk?: number;
}

export type EventKind = 'tutorial' | 'race' | 'rivals' | 'slalom' | 'trick' | 'collect' | 'avalanche' | 'power';

export interface EventDef {
  id: string;
  kind: EventKind;
  name: string;
  blurb: string;
  /**
   * Star thresholds, worst to best.
   *  race / slalom: seconds (lower is better)
   *  trick: points; collect: tokens; tutorial: goals hit; rivals / power: finishing place (3, 2, 1)
   *  avalanche: metres of lead at the finish (0 means "just survive")
   */
  stars: [number, number, number];
  rivals?: RivalDef[];
  slalom?: { z0: number; z1: number; spacing: number; amp: number; width?: number; penalty?: number };
  pickups?: PickupSpec[];
  avalanche?: { pace: number; head: number };
  ghost?: boolean;
  /** Power races: z of each row of item boxes (default: a row every ~170 m). */
  boxes?: number[];
}

/** A named stretch of the mountain. Each zone runs from its `z` to the next zone's. */
export interface ZoneDef {
  z: number;
  name: string;
  /** Whiteout: the fog closes in and glowing trail markers show the way. */
  whiteout?: boolean;
  /** An avalanche releases behind you as you enter and chases you to the end of the zone. */
  avalanche?: { pace: number; head: number };
  /** Forest density multiplier. */
  trees?: number;
  /** Extra falling snow, 0..1. */
  snow?: number;
  /** 0..1: an exposed ridge where the mountain falls away either side, instead of a valley. */
  open?: number;
}

export interface CourseDef {
  id: string;
  name: string;
  tagline: string;
  /** Stars needed to unlock. */
  unlock: number;
  seed: number;
  theme: Theme;
  /** z of the finish line. Start gate is at z = 0. */
  length: number;
  /** Centreline: x = sum(a * sin(z * f + p)). */
  center: [number, number, number][];
  /** Hand-drawn centreline control points [z, x], added to `center`: real corners, chicanes, S-bends. */
  path?: [number, number][];
  /** Gradient profile: [z, drop per metre]; smoothly blended. */
  slopes: [number, number][];
  /** Piste marker pole colour (blue / red / black run grading). */
  marker: number;
  /** Half-width of the groomed piste. */
  pisteW: number;
  /** Valley walls: half-width, wobble amplitude, wobble frequency, and how high they rise (multiplier, default 1). */
  wall: { w: number; amp: number; freq: number; h?: number };
  /** Natural bumpiness (metres). */
  bumps: number;
  features: TerrainFeature[];
  kickers: KickerDef[];
  rails: RailDef[];
  trees: { density: number; islands: [number, number, number][]; startZ?: number; glade?: number };
  rocks: [number, number, number][];
  props: PropDef[];
  gaps: GapDef[];
  /** Free-ride snowflakes (1 coin each). */
  flakes: PickupSpec[];
  /** Hidden golden goggles. */
  secret: { lx: number; z: number };
  events: EventDef[];
  /** Altitude of the start gate in metres (for the HUD readout). */
  alt?: number;
  /** Named stretches of the mountain, in order. */
  zones?: ZoneDef[];
  boosts?: BoostDef[];
  movers?: MoverDef[];
  /** Coin trails ridden in every mode but the lesson (1 coin each). */
  coins?: PickupSpec[];
  /** The run floats in the void: the ground falls away past its edges, and riding off means a respawn. */
  floating?: boolean;
}
