import { describe, expect, it } from 'vitest';
import { autoRun, suggestStars } from '../src/game/autorun';
import { isCustomId, Levels, newEvent, normalize, starter, toJSON } from '../src/game/levels';
import { isUnlocked } from '../src/game/progress';
import { defaultSave, totalStars } from '../src/game/save';
import { COURSES } from '../src/world/courses';
import { World } from '../src/world/world';

const memStore = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } };
};

describe('levels', () => {
  it('round-trips every built-in mountain through JSON', () => {
    for (const c of COURSES) {
      const back = normalize(JSON.parse(JSON.stringify(toJSON(c))), c);
      expect(back.theme, c.id).toBe(c.theme);
      expect(back.kickers.length, c.id).toBe(c.kickers.length);
      expect(back.features.length, c.id).toBe(c.features.length);
      expect(back.events.map(e => e.id), c.id).toEqual(c.events.map(e => e.id));
      expect(back.movers?.length ?? 0, c.id).toBe(c.movers?.length ?? 0);
      expect(back.length).toBe(c.length);
    }
  });

  it('builds and finishes a starter level', () => {
    const def = starter('x-test');
    const w = new World(def);
    const { result } = autoRun(w, def.events[0], { skill: 1, risk: 1 });
    expect(result).toBeTruthy();
    expect(result!.failed).toBe(false);
  });

  it('survives garbage: every number clamped, junk dropped, still rideable', () => {
    const junk = {
      id: 'x-junk', length: 1e9, pisteW: -4, center: [[1e5, 'a', null], 'x'], slopes: [[0, 99]], bumps: NaN,
      kickers: [{ lx: 1e9, z: -1e9, h: 500 }, null, 'k', { lx: 'a' }], rails: [{ len: -3, kind: 'nope' }],
      features: [{ kind: 'fork', z0: 300, z1: 200, split: 1e3, chute: 7 }, { kind: 'volcano' }, { kind: 'berm', z0: 100, z1: 300, side: 1, h: 100 }],
      movers: [{ kind: 'ufo', lx0: 'x', z0: 500, period: 0 }], boosts: [{}], coins: [{ kind: 'line', n: 1e6 }],
      trees: { density: 99, islands: [[0, 0, 1e6]] }, rocks: [[0, 0]], events: [{ kind: 'race', stars: ['a'] }, { kind: 'collect' }, { kind: 'power' }],
      zones: [{ z: 9e9, name: 5 }], theme: 'nowhere',
    };
    const def = normalize(junk);
    expect(def.length).toBeLessThanOrEqual(5000);
    expect(def.pisteW).toBeGreaterThanOrEqual(10);
    expect(def.kickers.length).toBe(2);
    expect(def.events.map(e => e.kind)).toEqual(['race', 'power']);
    expect(def.events[1].rivals?.length).toBeGreaterThan(0);
    expect(def.trees.islands[0][2]).toBeLessThanOrEqual(20);
    const w = new World(def);
    expect(w.terrain.heightAt(0, def.length / 2)).toBeTypeOf('number');
    // A shorter one so the bot run is quick.
    const short = normalize({ ...junk, length: 600, slopes: undefined });
    const r = autoRun(new World(short), null, { skill: 1 }).result;
    expect(r).toBeTruthy();
  });

  it('stores overrides and custom levels; custom stars never count for the career', () => {
    const L = new Levels(memStore());
    const bunny = L.get('bunny')!;
    L.put({ ...bunny, name: 'Bunny Remix' });
    expect(L.get('bunny')!.name).toBe('Bunny Remix');
    expect(L.isEdited('bunny')).toBe(true);
    L.reset('bunny');
    expect(L.get('bunny')!.name).toBe(bunny.name);

    const mine = L.create('My Run');
    expect(isCustomId(mine.id)).toBe(true);
    mine.events.push(newEvent(mine, 'power'));
    L.put(mine);
    expect(L.list().at(-1)!.id).toBe(mine.id);
    expect(L.get(mine.id)!.events.every(e => e.id.startsWith(mine.id))).toBe(true);
    const s = defaultSave();
    s.stars[mine.events[0].id] = 3;
    expect(totalStars(s)).toBe(0);
    expect(isUnlocked(s, L.get(mine.id)!)).toBe(true);
    expect(isUnlocked(s, L.get('apex')!)).toBe(false);
    s.admin.unlockAll = true;
    expect(isUnlocked(s, L.get('apex')!)).toBe(true);

    // Importing a built-in's JSON makes a custom copy rather than overwriting the mountain.
    const imp = L.importJSON(JSON.stringify(toJSON(L.get('summit')!)));
    expect(isCustomId(imp.id)).toBe(true);
    expect(imp.events[0].id.startsWith(imp.id)).toBe(true);
    expect(() => L.importJSON('{"nope": true}')).toThrow();
    L.remove(mine.id);
    expect(L.get(mine.id)).toBeUndefined();
  });

  it('suggests star targets from bot runs, in the right order', () => {
    const def = starter('x-stars');
    def.events.push(newEvent(def, 'trick'));
    const w = new World(def);
    const [a, b, c] = suggestStars(w, def.events[0]);
    expect(a).toBeGreaterThan(b); expect(b).toBeGreaterThan(c);
    const [p, q, r] = suggestStars(w, def.events[1]);
    expect(p).toBeLessThan(q); expect(q).toBeLessThan(r);
  });
});
