import type { ItemId } from '../sim/race';

// Portraits and item icons rendered in Blender (tools/blender/icons.py).
const files = import.meta.glob('../assets/icons/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export const portrait = (id: string): string => files[`../assets/icons/char_${id}.webp`] ?? '';
export const itemIcon = (id: ItemId): string => files[`../assets/icons/item_${id}.webp`] ?? '';
export const ITEM_IDS: ItemId[] = ['rocket', 'snowball', 'homing', 'ice'];

export const ordinal = (n: number): string => (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
