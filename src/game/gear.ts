import type { SkiStats } from '../sim/skier';

export interface SkiDef extends SkiStats { id: string; name: string; price: number; stars: number; color: number; desc: string }
export interface HatDef { id: string; name: string; price: number; desc: string; stars?: number; special?: string }

export const SKIS: SkiDef[] = [
  { id: 'rental', name: 'Rentals', price: 0, stars: 0, color: 0xff4d4d, speed: 1, turn: 1, pop: 1, spin: 1, desc: 'They get you down the hill.' },
  { id: 'carver', name: 'Carvers', price: 200, stars: 3, color: 0x3fb6a8, speed: 1.03, turn: 1.2, pop: 1, spin: 1.05, desc: 'Grippy and quick edge to edge.' },
  { id: 'twin', name: 'Twin-tips', price: 350, stars: 8, color: 0x7b6cff, speed: 1.02, turn: 1.1, pop: 1.2, spin: 1.28, desc: 'More pop, faster spins. Park favourite.' },
  { id: 'racer', name: 'Downhill Racers', price: 600, stars: 15, color: 0xffc23d, speed: 1.08, turn: 1.0, pop: 1.0, spin: 1.0, desc: 'Highest top speed. Built to win races.' },
  { id: 'gold', name: 'Golden Legends', price: 1200, stars: 30, color: 0xffd700, speed: 1.09, turn: 1.18, pop: 1.2, spin: 1.28, desc: 'Everything, in gold.' },
];

export const HATS: HatDef[] = [
  { id: 'bobble', name: 'Bobble Hat', price: 0, desc: 'A classic. Warm and wobbly.' },
  { id: 'beanie', name: 'Fisher Beanie', price: 60, desc: 'For the effortlessly cool.' },
  { id: 'helmet', name: 'Race Helmet', price: 120, desc: 'Safety first, speed second.' },
  { id: 'viking', name: 'Viking Helm', price: 180, desc: 'Pillage the podium.' },
  { id: 'cat', name: 'Cat Ears', price: 240, desc: 'Always lands on its feet.' },
  { id: 'party', name: 'Party Cone', price: 320, desc: 'Every run is a celebration.' },
  { id: 'crown', name: 'Gold Crown', price: 700, stars: 20, desc: 'Ruler of the mountain.' },
  { id: 'horns', name: 'Yeti Horns', price: 0, special: 'Beat the yeti in a race', desc: 'Proof you outran a legend.' },
];

export const JACKETS = [0xff6b5a, 0x3fb6a8, 0xffc23d, 0x7b6cff, 0xff8fc7, 0x2f6fe4, 0x2b2f4a, 0xf6f8ff];

export const skiById = (id: string): SkiDef => SKIS.find(s => s.id === id) ?? SKIS[0];

/** The fastest skis a player could own by the time they have `stars` stars (for calibrating events). */
export const expectedSkis = (stars: number): SkiDef =>
  SKIS.filter(s => s.stars <= stars && s.id !== 'gold').reduce((a, b) => (b.speed > a.speed ? b : a), SKIS[0]);
