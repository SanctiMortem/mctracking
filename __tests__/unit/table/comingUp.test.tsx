/**
 * Delayed triggers were invisible until they triggered (audit S-02, S-03): unearth's "exile it at the next
 * end step" and "if it would leave, exile it instead", dash's return, a flicker's return. Now the card carries
 * a ⏳ chip with plain words, and the turn label has a "Coming up" pill that lists every pending one with its
 * source and controller, on every phone (it is public). Made-up cards through the engine.
 */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) };
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { apply, type CardDef } from '@/game';
import { viewFor } from '@/game/view';
import { ComingUpSheet } from '@/components/table/ComingUp';
import { pendingAll, pendingFor } from '@/components/table/pending';
import { permanentStatus } from '@/components/table/playerStatus';
import { TurnLabel } from '@/components/table/TurnLabel';
import type { Ability, CardBehaviour } from '@/rules/behaviour/types';
import { behaviourFor } from '@/rules/engine/catalog';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const rec = (name: string, typeLine: string, abilities: Ability[], pt?: [string, string]): CardBehaviour =>
  behaviourFor({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null } as CardDef, { [name]: { name, faces: [{ name, abilities }] } })!;
const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Ghoul: ['Creature — Zombie', 'Unearth {0}', ['3', '1'], 1, '{B}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
};
const RECORDS = { Ghoul: rec('Ghoul', 'Creature — Zombie', [{ kind: 'keyword', name: 'unearth', param: '{0}' }] as Ability[], ['3', '1']) };

function unearthed() {
  const g = new LiveTable(CARDS, [['Ghoul'], ['Bear']], RECORDS);
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand('Ghoul')], to: 'graveyard' });
  g.act({ kind: 'start' });
  const ghoul = g.t.players[0].zones.graveyard[0];
  const index = g.behaviourOf('Ghoul')!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  g.act({ kind: 'activate', seat: 0, iid: ghoul, index });
  for (let i = 0; i < 10 && g.snap.stack.items.length && !g.snap.pending; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  return { g, ghoul };
}

it('the unearthed creature says it is exiled at the next end step, and exiled if it would leave', () => {
  const { g, ghoul } = unearthed();
  expect(g.t.players[0].zones.battlefield).toContain(ghoul);
  const chips = pendingFor(g.t, ghoul, 0);
  expect(chips).toEqual(expect.arrayContaining([
    { name: '⏳ Exiled', source: 'at the next end step — unearth · from Ghoul' },
    { name: 'Exiled if it would leave', source: 'unearth: if it would leave the battlefield, it is exiled instead' },
  ]));
  // The same on the card's chips and lines everywhere (permanentStatus feeds the board and the details).
  expect(permanentStatus(g.t, ghoul, 0).map((c) => c.name)).toEqual(expect.arrayContaining(['⏳ Exiled', 'Exiled if it would leave']));
  // Public: Ana's phone reads the same.
  expect(pendingFor(viewFor(g.t, 1), ghoul, 1).map((c) => c.name)).toContain('⏳ Exiled');
});

it('"Coming up": a pill under the turn label, a list with the source and controller; a tap opens the card', () => {
  const { g, ghoul } = unearthed();
  expect(pendingAll(g.t, 0)).toEqual([expect.objectContaining({ controller: 0, sourceName: 'Ghoul', objects: [ghoul], why: 'unearth', line: 'Exiled at the next end step — unearth' })]);
  const onComingUp = jest.fn();
  render(<TurnLabel state={g.t} onComingUp={onComingUp} />);
  fireEvent.press(screen.getByTestId('coming-up-pill'));
  expect(onComingUp).toHaveBeenCalled();
  expect(screen.getByText('⏳ 1 coming up')).toBeTruthy();
  const onOpen = jest.fn();
  render(<ComingUpSheet visible state={g.t} onClose={() => {}} onOpen={onOpen} />);
  expect(screen.getByText('⏳ Ghoul: Exiled at the next end step — unearth')).toBeTruthy();
  expect(screen.getByText('from Ghoul · you')).toBeTruthy();
  fireEvent.press(screen.getByText('⏳ Ghoul: Exiled at the next end step — unearth'));
  expect(onOpen).toHaveBeenCalledWith(ghoul);
});

it('gone once it happened: nothing coming up, no chip, no pill', () => {
  const { g, ghoul } = unearthed();
  for (let i = 0; i < 80 && g.t.turn === 1; i++) {
    if (g.snap.pending) g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] as never });
    else g.act({ kind: 'pass', seat: g.snap.stack.priority ?? 0 });
  }
  expect(g.t.players[0].zones.exile).toContain(ghoul);
  expect(pendingAll(g.t, 0)).toEqual([]);
  render(<TurnLabel state={g.t} onComingUp={() => {}} />);
  expect(screen.queryByTestId('coming-up-pill')).toBeNull();
});
