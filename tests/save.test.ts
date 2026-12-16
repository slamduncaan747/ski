import { describe, expect, it } from 'vitest';
import { decodeGhost, defaultSave, encodeGhost, loadSave, SAVE_KEY, totalStars, writeSave } from '../src/game/save';

class MemStore {
  m = new Map<string, string>();
  getItem(k: string) { return this.m.get(k) ?? null; }
  setItem(k: string, v: string) { this.m.set(k, v); }
  removeItem(k: string) { this.m.delete(k); }
}

describe('save', () => {
  it('starts fresh with no storage', () => {
    const s = loadSave(null);
    expect(s).toEqual(defaultSave());
    expect(totalStars(s)).toBe(0);
  });
  it('round-trips through storage and fills new fields', () => {
    const st = new MemStore(), s = defaultSave();
    s.coins = 99; s.stars['bunny-slalom'] = 2;
    writeSave(st, s);
    const raw = JSON.parse(st.getItem(SAVE_KEY)!);
    delete raw.lastCourse; delete raw.settings.fps;
    st.setItem(SAVE_KEY, JSON.stringify(raw));
    const back = loadSave(st);
    expect(back.coins).toBe(99);
    expect(totalStars(back)).toBe(2);
    expect(back.lastCourse).toBe('bunny');
    expect(back.settings.fps).toBe(false);
  });
  it('migrates the prototype save', () => {
    const st = new MemStore();
    st.setItem('alpine-apex-slice-v1', JSON.stringify({ coins: 140.7, hats: ['viking', 'cat', 7], hat: 'cat', jacket: 3 }));
    const s = loadSave(st);
    expect(s.coins).toBe(140);
    expect(s.owned.hats).toEqual(['bobble', 'viking', 'cat']);
    expect(s.gear.hat).toBe('cat');
    expect(s.gear.jacket).toBe(3);
  });
  it('survives a corrupt save', () => {
    const st = new MemStore();
    st.setItem(SAVE_KEY, '{nope');
    expect(loadSave(st)).toEqual(defaultSave());
  });
  it('encodes ghosts losslessly at float32 precision', () => {
    const samples = Array.from({ length: 8 * 50 }, (_, i) => Math.sin(i) * 100);
    const back = decodeGhost(encodeGhost(samples))!;
    expect(back.length).toBe(samples.length);
    samples.forEach((v, i) => expect(back[i]).toBeCloseTo(v, 3));
    expect(decodeGhost('%%%')).toBeNull();
  });
});
