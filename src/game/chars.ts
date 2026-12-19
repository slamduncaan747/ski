import type { Look3 } from '../render/skierView';

export interface Char extends Look3 { id: string; name: string; blurb: string }

/** The six racers. Each has a jacket, an accent (helmet, skis, hat) and a hat from the Blender set. */
export const CHARS: Char[] = [
  { id: 'pip', name: 'Pip', blurb: 'Pompom beanie, never stops grinning.', jacket: 0xe8383d, accent: 0xffd43b, pants: 0x2b2f45, hat: 'pompom' },
  { id: 'bjorn', name: 'Bjorn', blurb: 'Horned helmet, all gas.', jacket: 0x2f7bff, accent: 0xf2f2f2, pants: 0x1f2a44, hat: 'horns' },
  { id: 'koda', name: 'Koda', blurb: 'Bear ears, bear hugs, bear-y fast.', jacket: 0xb86a2e, accent: 0x6b3d1f, pants: 0x2e2a28, hat: 'bear' },
  { id: 'mika', name: 'Mika', blurb: 'Cat ears and cat reflexes.', jacket: 0xa65cff, accent: 0xff9fd2, pants: 0x2a2340, hat: 'cat' },
  { id: 'rex', name: 'Rex', blurb: 'Mohawk helmet, punk lines.', jacket: 0x35c46a, accent: 0x1c1e26, pants: 0x1c2a22, hat: 'mohawk' },
  { id: 'dasher', name: 'Dasher', blurb: 'Antlers and a glowing nose.', jacket: 0x18b3b3, accent: 0xff5a3c, pants: 0x183238, hat: 'antlers' },
];

export const charById = (id: string): Char => CHARS.find(c => c.id === id) ?? CHARS[0];
