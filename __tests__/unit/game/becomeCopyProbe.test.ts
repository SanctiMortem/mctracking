/**
 * "Become a copy" by hand can't be used to probe the table (review of 2026-12-22): a phone sending `become_copy`
 * with any card id, or any card kind to copy, gets ONE refusal for an id that isn't at the table and for a card it
 * can't see (another player's hand, any library, a face-down card), so the answer never says whether the card
 * exists. Copies of what it can see still work. Plain table (`validate`) and the by-hand action (`validateByHand`),
 * and through the server's TableEngine. Made-up cards.
 */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { TableEngine } from '@/game/engine';
import { COPY_UNSEEN, validate, validateByHand } from '@/game/validate';

const def = (name: string): CardDef => ({ id: name, name, typeLine: 'Creature — Test', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' });
const deck = (names: string[]) => ({ deckId: 'd', name: 'd', commanders: [], library: names.map((n) => ({ def: def(n), quantity: 1 })) });

function table(): { t: TableState; mine: string; theirOnField: string; theirInHand: string; inMyLibrary: string } {
  let t = createTable([{ name: 'Gabo', deck: deck(['Mimic', 'Hidden Lib']) }, { name: 'Ana', deck: deck(['Ana Field', 'Ana Secret']) }]);
  t = { ...t, phase: 'playing', turn: 1 };
  const id = (seat: number, name: string) => t.players[seat].zones.library.find((i) => t.cards[i].defId === name)!;
  const mine = id(0, 'Mimic');
  const theirOnField = id(1, 'Ana Field');
  const theirInHand = id(1, 'Ana Secret');
  t = apply(t, { type: 'move', seat: 0, iids: [mine], to: 'battlefield' });
  t = apply(t, { type: 'move', seat: 1, iids: [theirOnField], to: 'battlefield' });
  t = apply(t, { type: 'move', seat: 1, iids: [theirInHand], to: 'hand' });
  return { t, mine, theirOnField, theirInHand, inMyLibrary: id(0, 'Hidden Lib') };
}

describe('become_copy: the same refusal for an unknown card and for one this seat cannot see', () => {
  it('the card kind to copy: not at the table / in Ana\'s hand / in a library / face down: one answer; on the battlefield: allowed', () => {
    const { t, mine } = table();
    const of = (x: string) => ({ type: 'become_copy' as const, seat: 0, iid: mine, of: x });
    for (const check of [validate, validateByHand]) {
      expect(check(t, of('Nothing Like It'), 0)).toBe(COPY_UNSEEN);
      expect(check(t, of('Ana Secret'), 0)).toBe(COPY_UNSEEN);
      expect(check(t, of('Hidden Lib'), 0)).toBe(COPY_UNSEEN);
      expect(check(t, of('Ana Field'), 0)).toBeNull();
      expect(check(t, { type: 'become_copy', seat: 0, iid: mine, of: null }, 0)).toBeNull();
    }
  });

  it('the permanent to change: an unknown id and Ana\'s card in hand get the same answer', () => {
    const { t, theirInHand } = table();
    for (const check of [validate, validateByHand]) {
      expect(check(t, { type: 'become_copy', seat: 0, iid: 'c999', of: 'Ana Field' }, 0)).toBe(COPY_UNSEEN);
      expect(check(t, { type: 'become_copy', seat: 0, iid: theirInHand, of: 'Ana Field' }, 0)).toBe(COPY_UNSEEN);
    }
  });

  it('a face-down permanent of Ana\'s: its card kind can\'t be named by copying it', () => {
    let { t, mine, theirOnField } = table();
    t = apply(t, { type: 'flip', seat: 1, iid: theirOnField, faceDown: true });
    expect(validate(t, { type: 'become_copy', seat: 0, iid: mine, of: 'Ana Field' }, 0)).toBe(COPY_UNSEEN);
    // Ana herself may (she sees her own card).
    expect(validate(t, { type: 'become_copy', seat: 1, iid: theirOnField, of: 'Ana Field' }, 1)).toBeNull();
  });

  it('through the server: the reject message is the same word for word', () => {
    const e = TableEngine.create([{ name: 'Gabo', deck: deck(['Mimic']) }, { name: 'Ana', deck: deck(['Ana Secret']) }], () => 0.5);
    e.start(new Date(0));
    const mine = e.state.players[0].zones.hand[0] ?? e.state.players[0].zones.library[0];
    e.handle(0, { kind: 'events', events: [{ type: 'move', seat: 0, iids: [mine], to: 'battlefield' }] });
    const reject = (of: string) => e.handle(0, { kind: 'events', events: [{ type: 'become_copy', seat: 0, iid: mine, of }] }).messages.get(0);
    const a = reject('Ana Secret') as { reason?: string };
    const b = reject('No Such Card') as { reason?: string };
    expect(a).toMatchObject({ t: 'reject' });
    expect(a.reason).toBe(b.reason);
  });
});
