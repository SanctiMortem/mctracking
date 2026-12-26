/**
 * Engine coverage, builder B (2026-12-25): mechanics that used to be left "by hand", through the live engine. Council
 * records by card name (rules/data/behaviours/cov-b.json) on made-up boards.
 */
import { Scene, eagerAnswer, type Placement } from '../../../rules/scripts/judge-sim/scene';
import type { Answer, Question } from '../../../rules/stack/resolve';
import { viewFor } from '@/game/view';

jest.setTimeout(120000);

const made = (name: string, typeLine: string, oracleText = '', extra: Record<string, unknown> = {}) =>
  ({ id: name, name, typeLine, oracleText, manaCost: '{1}', manaValue: 1, colors: [], imageNormal: null, imageSmall: null, faces: null, ...extra }) as never;
const scene = (seats: Placement[], opts: ConstructorParameters<typeof Scene>[1] = {}, step = 'main1') => {
  const s = new Scene(seats.map((x) => ({ library: Array(8).fill('Island'), ...x })), opts);
  s.setup({ type: 'step', seat: 0, step } as never);
  s.start();
  return s;
};
/** Answers with the cards or players of these names (as many as may be picked), else the plain answer. */
const pick = (s: Scene, ...names: string[]) => (q: Question): Answer =>
  (q.kind === 'choose_objects' ? q.among.filter((x) => names.includes(s.t.cards[x] ? s.name(x) : x)).slice(0, q.max) : eagerAnswer(q));
/** Nothing left to the players, nothing refused. */
const clean = (s: Scene) => { expect(s.errors).toEqual([]); expect(s.crashed).toBeUndefined(); expect(s.notes.filter((n) => /by hand|can't check/.test(n))).toEqual([]); };
/** Everything a seat's phone is sent. */
const sees = (s: Scene, seat: number) => JSON.stringify(viewFor(s.t, seat));
const names = (s: Scene, zone: 'hand' | 'graveyard' | 'battlefield' | 'exile' | 'library', seat = 0) => s.t.players[seat].zones[zone].map((x) => s.name(x)).sort();

describe("cards from among those milled (608.2c)", () => {
  test('up to two creature and/or land cards of the four milled; two lands are allowed', () => {
    const s = scene([{ hand: ["Smuggler's Surprise"], library: ['Forest', 'Lab Relic', 'Swamp', 'Lab Bear', 'Island'] }, {}]);
    let offered: string[] = [];
    s.cast("Smuggler's Surprise", 0, { modes: [0] } as never);
    s.drain('s', (q) => { if (q.kind === 'choose_modes') return ['0']; if (q.kind === 'choose_objects') { offered = q.among.map((x) => s.name(x)); expect([q.min, q.max]).toEqual([0, 2]); } return pick(s, 'Forest', 'Swamp')(q); });
    clean(s);
    expect(offered.sort()).toEqual(['Forest', 'Lab Bear', 'Swamp']);
    expect(names(s, 'hand')).toEqual(['Forest', 'Swamp']);
    expect(names(s, 'graveyard')).toEqual(['Lab Bear', 'Lab Relic', "Smuggler's Surprise"]);
  });
  test('a creature put onto the battlefield by one instruction is judged as it is there by the next', () => {
    const s = scene([{ hand: ["Smuggler's Surprise", 'Lab Dragon', 'Lab Bear'] }, {}]);
    s.cast("Smuggler's Surprise", 0, { modes: [1, 2] } as never);
    s.drain('s', (q) => (q.kind === 'choose_modes' ? ['1', '2'] : pick(s, 'Lab Dragon', 'Lab Bear')(q)));
    clean(s);
    expect(s.chars(s.find('Lab Dragon', 0, 'battlefield'))!.keywords).toEqual(expect.arrayContaining(['hexproof', 'indestructible']));
    expect(s.chars(s.find('Lab Bear', 0, 'battlefield'))!.keywords).not.toContain('hexproof');
  });
});
