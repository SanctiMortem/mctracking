/**
 * Face-down cards per seat:
 *  - H-10, 708.5: a face-down permanent is seen by its controller only. The owner of a face-down creature
 *    another player controls (stolen, or manifested from the owner's library by someone else) sees a
 *    face-down card; exile keeps owner-or-controller (foretell, hideaway).
 *  - H-11: "Face-down creature N" is the same card on every phone, also while a face-down spell is on the
 *    stack (its card waits in the caster's hand, which only that phone has: it is "Face-down spell");
 *    face-down exiled cards are "Face-down card N", never "creature", and don't shift the battlefield numbers.
 * Made-up cards.
 */
import { apply, createTable, type CardDef, type TableDeck, type TableEvent, type TableState } from '@/game';
import { faceDownName, publicName } from '@/game/faceDown';
import { viewFor } from '@/game/view';
import { JudgeTable, type Spec } from '../rules/judgeSimTable';

const d = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Wurm', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [] });
const deck = (name: string): TableDeck => ({ deckId: name, name, commanders: [], library: [{ def: d(name), quantity: 10 }] });

function twoSeats() {
  let s = createTable([{ name: 'Gabo', deck: deck('Gabo Wurm') }, { name: 'Ana', deck: deck('Ana Wurm') }]);
  for (const p of s.players) s = apply(s, { type: 'keep', seat: p.seat } as TableEvent);
  return s;
}
const nameFor = (s: TableState, viewer: 0 | 1 | null, iid: string) => { const v = viewFor(s, viewer); return v.cards[iid] ? v.defs[v.cards[iid].defId]?.name : undefined; };

describe('708.5: only the controller sees a face-down permanent', () => {
  it('a stolen face-down creature: the new controller sees it, its owner and a spectator do not', () => {
    let s = twoSeats();
    const fd = s.players[0].zones.library[0];
    s = apply(s, { type: 'move', seat: 0, iids: [fd], to: 'battlefield', faceDown: true });
    expect(nameFor(s, 0, fd)).toBe('Gabo Wurm');
    expect(nameFor(s, 1, fd)).toBe('Face-down card');
    s = apply(s, { type: 'control', seat: 1, iid: fd, controller: 1 });
    expect(nameFor(s, 1, fd)).toBe('Gabo Wurm');
    expect(nameFor(s, 0, fd)).toBe('Face-down card');
    expect(nameFor(s, null, fd)).toBe('Face-down card');
    expect(viewFor(s, 0).cards[fd].defId).toBe('hidden');
  });

  it('exiled face down: the owner still sees it (foretell, hideaway); the others do not', () => {
    let s = twoSeats();
    const fd = s.players[0].zones.library[0];
    s = apply(s, { type: 'move', seat: 0, iids: [fd], to: 'exile', faceDown: true });
    expect(nameFor(s, 0, fd)).toBe('Gabo Wurm');
    expect(nameFor(s, 1, fd)).toBe('Face-down card');
  });
});

const CARDS: Record<string, Spec> = {
  'Qwov Sliver': ['Creature — Sliver', '{3}{G}', ['3', '3'], 'Morph {2}'],
  'Omen Jolt': ['Instant', '{2}{R}', null, 'Foretell {R}\nOmen Jolt deals 3 damage to any target.'],
  Bear: ['Creature — Bear', '{1}{G}', ['2', '2'], ''],
};

describe('face-down names are the same on every phone', () => {
  it('a number is a card\'s own: it stays as others leave or are turned up, and no later card gets it', () => {
    let s = twoSeats();
    const [a, b, c, x] = s.players[0].zones.library;
    const down = (iid: string, to: 'battlefield' | 'exile' = 'battlefield') => { s = apply(s, { type: 'move', seat: 0, iids: [iid], to, faceDown: true }); };
    down(a); down(b); down(x, 'exile');
    s = apply(s, { type: 'flip', seat: 0, iid: a, faceDown: false });
    expect(publicName(s, a)).toBe('Gabo Wurm');
    expect(publicName(s, b)).toBe('Face-down creature 2');
    s = apply(s, { type: 'move', seat: 0, iids: [b], to: 'graveyard' });
    down(c);
    expect(publicName(s, c)).toBe('Face-down creature 3');
    expect(publicName(s, x)).toBe('Face-down card 1');
    for (const v of [0, 1, null] as const) expect(faceDownName(viewFor(s, v), c)).toBe('Face-down creature 3');
  });
  it('while a face-down spell is on the stack; exiled face-down cards are "Face-down card N"', () => {
    const g = new JudgeTable(CARDS, [{ hand: ['Qwov Sliver', 'Omen Jolt'], battlefield: ['Forest', 'Forest', 'Forest', 'Mountain', 'Mountain', 'Mountain'] }, { battlefield: ['Bear'] }]);
    // Ana's Bear is turned face down (by hand), then Gabo foretells a card and casts a morph face down.
    const bear = g.field(1, 'Bear');
    g.manual(1, [{ type: 'flip', seat: 1, iid: bear, faceDown: true }]);
    const jolt = g.hand(0, 'Omen Jolt');
    g.act(0, { kind: 'activate', seat: 0, iid: jolt, index: g.abilityIndex('Omen Jolt', (a) => a.kind === 'activated'), pay: { self: true } });
    g.act(0, { kind: 'cast', seat: 0, iid: g.hand(0, 'Qwov Sliver'), info: { faceDown: 'morph' }, pay: { self: true } } as never);
    expect(g.snap.stack.items).toHaveLength(1);
    const names = [0, 1].map((v) => faceDownName(g.view(v as 0 | 1), bear));
    expect(names).toEqual(['Face-down creature 1', 'Face-down creature 1']);
    expect(g.snap.stack.items[0].source.name).toBe('Face-down spell');
    expect([0, 1].map((v) => faceDownName(g.view(v as 0 | 1), jolt))).toEqual(['Face-down card 1', 'Face-down card 1']);
    // It resolves: now two face-down creatures, numbered alike on both phones.
    g.passAll();
    const sliver = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].faceDown)!;
    for (const v of [0, 1] as const) {
      expect(faceDownName(g.view(v), bear)).toBe(faceDownName(g.t, bear));
      expect(faceDownName(g.view(v), sliver)).toBe(faceDownName(g.t, sliver));
    }
    expect(new Set([faceDownName(g.t, bear), faceDownName(g.t, sliver)])).toEqual(new Set(['Face-down creature 1', 'Face-down creature 2']));
    expect(publicName(g.view(1), jolt)).toBe('Face-down card 1');
  });
});
