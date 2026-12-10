/**
 * Rules council, block B12b (CR 701.40–701.68 keyword actions: manifest, exert, explore, amass,
 * connive, manifest dread, cloak, airbend …): each finding the review agreed with, pinned on the
 * phone path with made-up cards.
 */
import type { Ability, Effect } from '@/rules/behaviour/types';
import { type CardSpec, type LiveTable, names, notes, rec, settle, setup, table, toStep, toTurn } from './liveZonesKit';

const CARDS: Record<string, CardSpec> = {
  Arena: ['Land', ''],
  Stone: ['Artifact', '', undefined, 2],
  Statue: ['Artifact', "Statue doesn't untap during your untap step.", undefined, 2],
};
const gain = (n: number): Effect => ({ kind: 'gain_life', who: 'you', amount: n });
// "{T}, Exert this: you gain 1 life."
const ARENA = rec('Arena', [{ kind: 'activated', isManaAbility: false, costs: [{ kind: 'tap' }, { kind: 'keyword', name: 'exert' }], effects: [gain(1)] } as Ability]);
const tapped = (g: LiveTable, iid: string) => g.t.cards[iid].tapped;
const tap = (g: LiveTable, ...iids: string[]) => setup(g, { type: 'tap', seat: 0, iids, tapped: true });
const give = (g: LiveTable, iid: string, controller: number) => setup(g, { type: 'control', seat: controller, iid, controller } as never);

describe('B12b-01: the untap step untaps what the active player CONTROLS (502.3)', () => {
  it('a permanent another player took stays tapped in its owner\'s untap step and untaps in its controller\'s', () => {
    const g = table(CARDS, [['Bear', 'Elf'], ['Ogre']]);
    g.put(0, 'Bear', 'Elf').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear'), [elf] = g.field('Elf'), [ogre] = g.field('Ogre', 1);
    toTurn(g, 1);
    give(g, bear, 1);
    tap(g, bear, elf, ogre);
    toTurn(g, 0);
    // The owner's untap step: their own Elf untaps, the Bear the other player controls does not.
    expect([tapped(g, bear), tapped(g, elf), tapped(g, ogre)]).toEqual([true, false, true]);
    toTurn(g, 1);
    expect([tapped(g, bear), tapped(g, ogre)]).toEqual([false, false]);
    expect(g.replayed()).toEqual(g.t);
  });

  it('with a "doesn\'t untap" card in play the same holds, and that card stays tapped for whoever controls it', () => {
    const g = table(CARDS, [['Bear', 'Statue'], ['Ogre']]);
    g.put(0, 'Bear', 'Statue').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear'), [statue] = g.field('Statue'), [ogre] = g.field('Ogre', 1);
    toTurn(g, 1);
    give(g, bear, 1);
    tap(g, bear, statue, ogre);
    toTurn(g, 0);
    expect([tapped(g, bear), tapped(g, statue), tapped(g, ogre)]).toEqual([true, true, true]);
    toTurn(g, 1);
    expect([tapped(g, bear), tapped(g, statue), tapped(g, ogre)]).toEqual([false, true, false]);
  });

  it('a phased-out permanent is left alone by the untap of the table without the engine\'s list', () => {
    const g = table(CARDS, [['Bear'], ['Ogre']]);
    g.put(0, 'Bear').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [bear] = g.field('Bear');
    tap(g, bear);
    setup(g, { type: 'phase', seat: 0, iids: [bear], out: true } as never);
    setup(g, { type: 'untap_all', seat: 0 } as never);
    expect(tapped(g, bear)).toBe(true);
  });
});

describe('B12b-07: exert is about the exerting player\'s next untap step (701.43a)', () => {
  it('exerted by one player, controlled by another by then: it untaps in the new controller\'s untap step, and the note ends in the exerting player\'s', () => {
    const g = table(CARDS, [['Arena'], ['Ogre']], { Arena: ARENA });
    g.put(0, 'Arena').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [arena] = g.field('Arena');
    g.act({ kind: 'activate', seat: 0, iid: arena, index: 0 });
    settle(g);
    expect(g.t.cards[arena].chosen).toMatchObject({ exerted: '1', exertedBy: '0' });
    give(g, arena, 1);
    toTurn(g, 1);
    // The new controller's untap step is not the one the exerting player chose: it untaps.
    expect(tapped(g, arena)).toBe(false);
    expect(notes(g)).not.toMatch(/exerted/);
    tap(g, arena);
    toTurn(g, 0);
    // The exerting player's untap step: the note comes off; the permanent isn't theirs to untap.
    expect(g.t.cards[arena].chosen).toBeUndefined();
    expect(tapped(g, arena)).toBe(true);
    toTurn(g, 1);
    expect(tapped(g, arena)).toBe(false);
    expect(g.replayed()).toEqual(g.t);
  });

  it('still its exerting controller\'s: it stays tapped through their next untap step, once', () => {
    const g = table(CARDS, [['Arena'], ['Ogre']], { Arena: ARENA });
    g.put(0, 'Arena').put(1, 'Ogre');
    g.act({ kind: 'start' });
    const [arena] = g.field('Arena');
    g.act({ kind: 'activate', seat: 0, iid: arena, index: 0 });
    settle(g);
    toTurn(g, 1);
    toTurn(g, 0);
    expect(tapped(g, arena)).toBe(true);
    expect(g.t.cards[arena].chosen).toBeUndefined();
    toTurn(g, 1);
    toTurn(g, 0);
    expect(tapped(g, arena)).toBe(false);
  });
});

void names; void toStep;
