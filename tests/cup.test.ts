import { describe, expect, it } from 'vitest';
import { Cup, POINTS, rateCup, recommendedClass } from '../src/game/cup';
import { CUP } from '../src/track/tracks';

describe('cup', () => {
  it('scores four races and crowns the points leader', () => {
    const cup = new Cup(CUP.tracks, 'blue', 'mika');
    expect(cup.grid().at(-1)!.id).toBe('mika');
    expect(cup.grid().find(g => g.human)!.id).toBe('mika');
    const order = ['mika', 'pip', 'bjorn', 'koda', 'rex', 'dasher'];
    for (let i = 0; i < 4; i++) {
      const res = cup.record(order.map((id, k) => ({ id, time: 100 + k })));
      expect(res.map(r => r.points)).toEqual(POINTS);
    }
    expect(cup.done).toBe(true);
    expect(cup.points.get('mika')).toBe(60);
    expect(cup.standings()[0].id).toBe('mika');
    expect(cup.playerRank()).toBe(1);
  });

  it('grids the next race with the leaders at the back', () => {
    const cup = new Cup(CUP.tracks, 'green', 'pip');
    cup.record(['rex', 'pip', 'mika', 'koda', 'bjorn', 'dasher'].map(id => ({ id, time: 0 })));
    const g = cup.grid().map(x => x.id);
    expect(g[0]).toBe('dasher');
    expect(g.at(-1)).toBe('rex');
  });

  it('moves the rating with results and matches a class to it', () => {
    expect(rateCup(1000, 'green', 1)).toBeGreaterThan(1000);
    expect(rateCup(1000, 'black', 6)).toBeLessThan(1000);
    expect(recommendedClass(1000)).toBe('green');
    expect(recommendedClass(1150)).toBe('blue');
    expect(recommendedClass(1400)).toBe('black');
  });
});
