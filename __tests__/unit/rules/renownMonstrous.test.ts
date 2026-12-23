/**
 * Renowned and monstrous as the engine reads them (audit S-06 leftover):
 *  - 702.112a renown N: combat damage to a player, if it isn't renowned: N +1/+1 counters and it becomes
 *    renowned; 702.112c a second hit (or a second instance) does nothing; 702.112b it stays renowned until it
 *    leaves the battlefield, and "is renowned" conditions and "renowned creatures" read it.
 *  - 701.37b monstrous: set by monstrosity, cleared by hand (a mark set by mistake), and gone when the
 *    permanent leaves the battlefield.
 * The card shows both as chips. Made-up cards only.
 */
import { apply } from '@/game';
import { evalCondition } from '@/rules/engine/conditions';
import { fitsObject, objInfo } from '@/rules/engine/objects';
import { readCondition } from '@/rules/behaviour/read';
import { describe as describeEvent } from '@/game/describe';
import { permanentStatus } from '@/components/table/playerStatus';
import { LiveTable, type CardSpec } from './liveTable';
import { attack, fish, passUntil, pt } from './keywordHelpers';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Duelist: ['Creature — Human Soldier', 'Renown 1', ['2', '2'], 2, '{1}{W}'],
  Hero: ['Creature — Human Knight', 'Renown 2', ['1', '1'], 2, '{1}{W}'],
  Bears: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};

describe('renown N (702.112)', () => {
  it('the first hit on a player: +N/+N counters and renowned; the second hit does nothing more', () => {
    const g = new LiveTable(CARDS, [['Hero']]).put(0, 'Hero').act({ kind: 'start' });
    const hero = g.field('Hero')[0];
    attack(g, [hero]);
    passUntil(g, 'combat_damage');
    // The trigger: on the stack after combat damage, then resolved.
    for (let i = 0; i < 20 && g.t.step !== 'main2'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(fish(g)).toBe(39);
    expect(g.t.cards[hero].counters['+1/+1']).toBe(2);
    expect(g.t.cards[hero].chosen?.renowned).toBeTruthy();
    expect(pt(g, hero)).toBe('3/3');
    expect(permanentStatus(g.t, hero).map((c) => c.name)).toContain('Renowned');
    // Next turn: hits again; no trigger resolves into more counters (the intervening "if", 603.4).
    for (let i = 0; i < 80 && !(g.t.turn === 2 && g.t.step === 'main1'); i++) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : 0 } as never);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? g.t.activeSeat });
    }
    attack(g, [hero]);
    for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    expect(fish(g)).toBe(36);
    expect(g.t.cards[hero].counters['+1/+1']).toBe(2);
  });

  it('a blocked renown creature that deals no damage to a player is not renowned', () => {
    const g = new LiveTable(CARDS, [['Duelist'], ['Bears']]).put(0, 'Duelist').put(1, 'Bears').act({ kind: 'start' });
    const duelist = g.field('Duelist')[0];
    attack(g, [duelist]);
    for (let i = 0; i < 30 && g.t.step !== 'main2'; i++) {
      const q = g.question;
      if (q?.seat === 1 && q.kind === 'choose_objects') g.act({ kind: 'answer', seat: 1, answer: g.field('Bears', 1) });
      else if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_objects' ? [] : q.kind === 'divide' ? q.preset : 0 } as never);
      else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
    }
    expect(g.t.players[1].life).toBe(40);
    expect(g.t.cards[duelist]?.chosen?.renowned).toBeFalsy();
  });

  it('"is renowned" conditions and "renowned creatures" read the designation; leaving the battlefield clears it (702.112b)', () => {
    const g = new LiveTable(CARDS, [['Duelist', 'Bears']]).put(0, 'Duelist', 'Bears').act({ kind: 'start' });
    const [duelist, bears] = [g.field('Duelist')[0], g.field('Bears')[0]];
    g.t = apply(g.t, { type: 'choose', seat: 0, iid: duelist, key: 'renowned', value: '1' });
    const env = (iid: string) => ({ table: g.t, overlay: g.snap.overlay, controller: 0, sourceIid: iid, behaviourOf: g.behaviourOf }) as never;
    expect(readCondition("it isn't renowned")).toEqual({ kind: 'not', of: { kind: 'renowned' } });
    expect(readCondition('this creature is monstrous')).toEqual({ kind: 'monstrous' });
    expect(evalCondition({ kind: 'renowned' }, env(duelist))).toBe(true);
    expect(evalCondition({ kind: 'renowned' }, env(bears))).toBe(false);
    const spec = { quantifier: 'a', types: ['creature'], is: ['renowned'] } as never;
    expect(fitsObject(spec, objInfo(g.t, duelist)!, { controller: 0, sourceIid: bears })).toBe(true);
    expect(fitsObject(spec, objInfo(g.t, bears)!, { controller: 0, sourceIid: bears })).toBe(false);
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [duelist], to: 'hand' });
    expect(g.t.cards[duelist].chosen?.renowned).toBeUndefined();
  });
});

describe('monstrous (701.37b): set, cleared by hand, gone when it leaves', () => {
  it('a monstrous mark set by mistake can be taken off, and the log says so', () => {
    const g = new LiveTable(CARDS, [['Bears']]).put(0, 'Bears').act({ kind: 'start' });
    const bears = g.field('Bears')[0];
    g.t = apply(g.t, { type: 'monstrous', seat: 0, iid: bears });
    expect(g.t.cards[bears].monstrous).toBe(true);
    expect(permanentStatus(g.t, bears).map((c) => c.name)).toContain('Monstrous');
    expect(evalCondition({ kind: 'monstrous' }, { table: g.t, overlay: g.snap.overlay, controller: 0, sourceIid: bears, behaviourOf: g.behaviourOf } as never)).toBe(true);
    const off = { type: 'monstrous' as const, seat: 0, iid: bears, off: true as const };
    expect(describeEvent(g.t, off)).toMatch(/Bears is no longer monstrous/);
    g.t = apply(g.t, off);
    expect(g.t.cards[bears].monstrous).toBeUndefined();
    expect(permanentStatus(g.t, bears).map((c) => c.name)).not.toContain('Monstrous');
  });

  it('leaving the battlefield clears it (a new object, 400.7)', () => {
    const g = new LiveTable(CARDS, [['Bears']]).put(0, 'Bears').act({ kind: 'start' });
    const bears = g.field('Bears')[0];
    g.t = apply(g.t, { type: 'monstrous', seat: 0, iid: bears });
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [bears], to: 'graveyard' });
    g.t = apply(g.t, { type: 'move', seat: 0, iids: [bears], to: 'battlefield' });
    expect(g.t.cards[bears].monstrous).toBeUndefined();
  });
});
