/**
 * State-based actions the judge sim found missing: face-down creatures die like any 2/2 (R04,
 * 704.5f/g, 708.2a) and the world rule (R24, 704.5k).
 */
import { apply, createTable, type CardDef, type TableState } from '@/game';
import { checkCommanderStateBasedActions } from '@/rules/sba/commander';
import type { RulesOverlay } from '@/rules/state/overlay';

const def = (id: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id, name: id, typeLine, oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra });

function table(): TableState {
  return createTable([{ name: 'Gabo', deck: { deckId: 'd', name: 'd', commanders: [], library: [
    { def: def('Big Relic', 'Artifact'), quantity: 1 },
    { def: def('Old World', 'World Enchantment'), quantity: 1 },
    { def: def('New World', 'World Enchantment'), quantity: 1 },
  ] } }]);
}
const id = (s: TableState, name: string) => s.players[0].zones.library.find((i) => s.cards[i].defId === name)!;
const overlay = (extra: Partial<RulesOverlay>): RulesOverlay => ({ damage: {}, deathtouch: {}, pumps: [], seq: 0, ...extra });

it('a face-down artifact is a 2/2 creature: lethal damage destroys it, and the reason does not name it', () => {
  let s = table();
  const relic = id(s, 'Big Relic');
  s = apply(s, { type: 'move', seat: 0, iids: [relic], to: 'battlefield', faceDown: true });
  expect(checkCommanderStateBasedActions(s, { overlay: overlay({ damage: { [relic]: 1 } }) })).toEqual([]);
  const [p] = checkCommanderStateBasedActions(s, { overlay: overlay({ damage: { [relic]: 2 } }) });
  expect(p).toMatchObject({ kind: 'to_graveyard', cause: 'lethal_damage', rule: '704.5g', iid: relic });
  expect(p.reason).not.toMatch(/Big Relic/);
  expect(p.reason).toMatch(/Face-down creature 1/);
});

it('a face-down creature with two -1/-1 counters has toughness 0 (704.5f)', () => {
  let s = table();
  const relic = id(s, 'Big Relic');
  s = apply(s, { type: 'move', seat: 0, iids: [relic], to: 'battlefield', faceDown: true });
  s = apply(s, { type: 'counter', seat: 0, iid: relic, kind: '-1/-1', delta: 2 });
  expect(checkCommanderStateBasedActions(s).map((p) => `${p.kind}:${p.rule}`)).toEqual(['to_graveyard:704.5f']);
});

it('the world rule: only the newest world permanent stays (704.5k)', () => {
  let s = table();
  const [a, b] = [id(s, 'Old World'), id(s, 'New World')];
  s = apply(s, { type: 'move', seat: 0, iids: [a, b], to: 'battlefield' });
  const went = (o: RulesOverlay) => checkCommanderStateBasedActions(s, { overlay: o }).filter((p) => p.rule === '704.5k').map((p) => (p as { iid: string }).iid);
  expect(went(overlay({ entered: { [a]: { turn: 1, seq: 3 }, [b]: { turn: 2, seq: 9 } } }))).toEqual([a]);
  // Both became world permanents at the same time: both go.
  expect(went(overlay({ entered: { [a]: { turn: 2, seq: 9 }, [b]: { turn: 2, seq: 9 } } })).sort()).toEqual([a, b].sort());
  // One world permanent alone stays.
  s = apply(s, { type: 'move', seat: 0, iids: [a], to: 'graveyard' });
  expect(went(overlay({ entered: { [b]: { turn: 2, seq: 9 } } }))).toEqual([]);
});
