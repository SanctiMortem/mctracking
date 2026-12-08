import { withPrintedValues } from '@/game/printedValues';
import type { CardDef, TableState } from '@/game/types';

const def = (id: string, more: Partial<CardDef> = {}): CardDef => ({ id, name: id, typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...more });

describe('a saved table gets the printed values it lacks from the deck as it loads now', () => {
  it('fills power, toughness, loyalty and mana cost; keeps what is there; leaves other cards alone', () => {
    const state = { defs: { a: def('a'), b: def('b', { power: '7', toughness: '7' }), 'token:x': def('token:x') } } as unknown as TableState;
    const out = withPrintedValues(state, [def('a', { power: '2', toughness: '2', manaCost: '{1}{G}' }), def('b', { power: '1', toughness: '1', manaCost: '{G}' })]);
    expect(out.defs.a).toMatchObject({ power: '2', toughness: '2', manaCost: '{1}{G}' });
    expect(out.defs.b).toMatchObject({ power: '7', toughness: '7', manaCost: '{G}' });
    expect(out.defs['token:x']).toBe(state.defs['token:x']);
  });

  it('nothing missing: the same state object comes back', () => {
    const state = { defs: { a: def('a', { power: '2', toughness: '2', manaCost: '{G}', loyalty: null }) } } as unknown as TableState;
    expect(withPrintedValues(state, [def('a', { power: '2', toughness: '2', manaCost: '{G}' })])).toBe(state);
  });
});
