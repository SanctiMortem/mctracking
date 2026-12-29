/**
 * What the player is passing on (the owner, 2026-12-27): the line above the buttons names whose step goes by, what is
 * answered first when something is on the stack, and what comes next only when that is sure. Made-up cards.
 */
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
import { render, screen } from '@testing-library/react-native';

import { EventLine } from '@/components/table/EventLine';
import { tableEvent } from '@/components/table/eventWords';
import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import i18n from '@/services/i18n';
import { snapshotOf } from '@/rules/engine/live';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''],
  'Lightning Bolt': ['Instant', 'Lightning Bolt deals 3 damage to any target.', undefined, 0, '{0}'],
  Bear: ['Creature — Bear', '', ['2', '2']],
  Secret: ['Creature — Spy', '', ['4', '4']],
};
const controls = (t: TableState, g: LiveTable) => ({ snap: snapshotOf(t), act: jest.fn(), showPeek: jest.fn(), abilitiesOf: () => [], catalog: { behaviourOf: g.behaviourOf } } as unknown as RulesControls);
const said = (g: LiveTable, t = g.t, passing = false) => tableEvent(t, controls(t, g), { passing });
/** Ana's end step, the player holding before the turn ends. */
function anasEnd(hers: string[] = [], seats: string[][] = []) {
  const g = new LiveTable(CARDS, [[], hers, ...seats]);
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start', flow: 'auto' }).act({ kind: 'hold_end', seat: 0, when: 'always' });
  for (let i = 0; i < 30 && !(g.t.step === 'end' && g.snap.stack.priority === 0); i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect([g.t.step, g.t.activeSeat]).toEqual(['end', 1]);
  return g;
}
/** The same table as it would be with this in the rules' state. */
const at = (g: LiveTable, over: Partial<TableState>, rules: object = {}) => ({ ...g.t, ...over, rules: { ...g.snap, ...rules } }) as unknown as TableState;
afterEach(async () => { await i18n.changeLanguage('en'); });

it("an opponent's end step with nothing on the stack: whose step, and that his turn is next", () => {
  const g = anasEnd();
  expect(said(g)).toMatchObject({ kind: 'turn', tone: 'act', title: "Ana's end step", detail: 'Respond or pass, then your turn' });
  render(<EventLine state={g.t} rules={controls(g.t, g)} plays={[]} onPlayDone={() => {}} onStack={() => {}} onLog={() => {}} onCard={() => {}} onCombat={() => {}} />);
  expect(screen.getByLabelText("Ana's end step. Respond or pass, then your turn.")).toBeTruthy();
  // "Pass this turn" is on: nothing waits for him.
  expect(said(g, g.t, true)).toBeNull();
});

it('what comes next is left out when it is not sure: another still to pass, an extra turn, a skipped one', () => {
  const three = anasEnd([], [[]]);
  expect(said(three)!.detail).toBe("Respond or pass, then Cara's turn"); // she passed before him, and plays after Ana
  expect(said(three, at(three, {}, { stack: { ...three.snap.stack, passed: [1] } }))!.detail).toBe('Respond or pass');
  const g = anasEnd();
  for (const overlay of [{ ...g.snap.overlay, extraTurns: [1] }, { ...g.snap.overlay, skips: [{ seat: 0, what: 'turn' }] }]) {
    expect(said(g, at(g, {}, { overlay }))!.detail).toBe('Respond or pass');
  }
});

it('a spell on the stack comes first, then the step', () => {
  const g = anasEnd(['Lightning Bolt']);
  const t = at(g, {}, { stack: { ...g.snap.stack, items: [{ id: 'b', kind: 'spell', controller: 1, source: { iid: g.hand('Lightning Bolt', 1), oracleId: null, name: 'Lightning Bolt' }, ability: null, effects: [], targets: { t0: [{ seat: 0 }] }, text: 'Lightning Bolt', origin: 'player' }] } });
  expect(said(g, t)).toMatchObject({ kind: 'stack', title: 'Lightning Bolt', detail: "Ana casts it → you · in Ana's end step: respond or pass" });
});

it('a face-down spell is never named', () => {
  const g = anasEnd(['Secret']);
  const iid = g.hand('Secret', 1);
  const t = at(g, { cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], faceDown: true } } }, { stack: { ...g.snap.stack, items: [{ id: 'b', kind: 'spell', controller: 1, source: { iid, oracleId: null, name: 'Secret' }, ability: null, effects: [], targets: {}, text: 'Secret', origin: 'player' }] } });
  const e = said(g, t)!;
  expect(`${e.title} ${e.detail}`).not.toContain('Secret');
  expect(e.title).toMatch(/face-down/i);
  expect(e.detail).toContain("in Ana's end step: respond or pass");
});

it('his own end step, and none in his main phase', () => {
  const g = new LiveTable(CARDS, [[], []]).act({ kind: 'start', flow: 'auto' }).act({ kind: 'hold_end', seat: 0, when: 'once' });
  expect(said(g)).toBeNull();
  for (let i = 0; i < 10 && g.t.step !== 'end'; i++) g.act({ kind: 'pass', seat: 0 });
  expect(said(g)).toMatchObject({ title: 'Your end step', detail: 'Respond or pass' });
});

it("against the computer: its seat's name", () => {
  const g = anasEnd();
  const t = { ...g.t, players: g.t.players.map((p, i) => (i ? { ...p, name: 'Computer' } : p)) };
  expect(said(g, t)).toMatchObject({ title: "Computer's end step", detail: 'Respond or pass, then your turn' });
});

it('attacked: the attack is still what it says, with the step after it and the damage that follows', () => {
  const g = new LiveTable(CARDS, [['Forest'], ['Bear']]).put(1, 'Bear');
  g.t = { ...g.t, activeSeat: 1 };
  g.act({ kind: 'start', flow: 'auto' }).act({ kind: 'pass', seat: 1 });
  g.act({ kind: 'answer', seat: 1, answer: g.field('Bear', 1) });
  expect([g.t.step, g.snap.stack.priority]).toEqual(['declare_attackers', 0]);
  expect(said(g)).toMatchObject({ kind: 'attack', title: 'Ana attacks you', detail: expect.stringMatching(/^Nothing of yours can block now\. Respond, or pass without blocking\. · .*2 damage$/) }); // (they have a Forest and nothing else) (said plainly and first since 2026-12-28: combatStopWords.test)
  g.act({ kind: 'pass', seat: 0 });
  if (g.snap.pending) g.act({ kind: 'answer', seat: 0, answer: [] });
  if (g.snap.stack.priority === 1) g.act({ kind: 'pass', seat: 1 });
  expect(g.t.step).toBe('declare_blockers');
  expect(said(g)!.detail).toMatch(/^Blocks declared\. Respond, or pass to deal combat damage\./);
});

it('in Spanish, short enough for a narrow phone; the same words in both languages', async () => {
  const g = anasEnd();
  await i18n.changeLanguage('es');
  expect(said(g)).toMatchObject({ title: 'El paso final de Ana', detail: 'Responde o pasa, luego tu turno' });
  const flat = (o: object, at = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[at + k, v] as [string, string]] : flat(v, `${at}${k}.`)));
  const vars = (o: object) => flat(o).map(([k, v]) => `${k}:${(v.match(/\{\{\w+\}\}/g) ?? []).join()}`).sort();
  expect(vars(es.table.passingOn)).toEqual(vars(en.table.passingOn));
  for (const d of [en, es]) for (const [, v] of flat({ a: d.table.passingOn.their, b: d.table.passingOn.your })) expect(v.replace('{{name}}', 'Computer').length).toBeLessThanOrEqual(36);
});

it('after combat damage: what the stop is for is named first, with its card; in Spanish too, and alone at the table', async () => {
  const cards: Record<string, CardSpec> = { ...CARDS, 'Trap Door': ['Enchantment', '{0}: Tap target attacking creature.'] };
  const fight = (seats: string[][]) => {
    const g = new LiveTable(cards, seats).put(0, 'Bear').put(0, 'Trap Door').act({ kind: 'start', ...(seats.length > 1 ? { flow: 'auto' as const } : {}) });
    for (let i = 0; i < 40 && g.t.step !== 'combat_damage'; i++) {
      const q = g.question;
      if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.kind === 'choose_option' ? 0 : /block/.test(q.text) ? [] : g.field('Bear') });
      else g.act({ kind: 'pass', seat: g.snap.stack.priority! });
    }
    return g;
  };
  const g = fight([['Bear', 'Trap Door'], []]);
  const last = () => at(g, {}, { stack: { ...g.snap.stack, passed: [1] } }); // (Ana has passed: his pass ends the step.)
  const door = g.field('Trap Door')[0];
  // First and whole, then the result; the card beside it is the one to use, not one that fought.
  expect(said(g)).toMatchObject({ kind: 'combat', hold: true, iid: door });
  expect(said(g)!.detail).toMatch(/^Use Trap Door, or pass to end combat · 2 to Ana/);
  expect(said(g, last())!.detail).toBe(said(g)!.detail);
  await i18n.changeLanguage('es');
  expect(said(g, last())!.detail).toMatch(/^Usa Trap Door, o pasa para cerrar combate · /);
  await i18n.changeLanguage('en');
  // Asked at end of combat too (a raised hand): the same words. Otherwise the pass ends the combat, as they say.
  g.act({ kind: 'hold', seat: 0, on: true }).act({ kind: 'pass', seat: 0 });
  expect(g.t.step).toBe('end_of_combat');
  expect(said(g, last())!.detail).toMatch(/^Last chance to use Trap Door, or pass to main phase 2 · /);
  // (Two rows beside "Registro" on a phone 375 wide hold about 72 letters: the ask and the result.)
  await i18n.changeLanguage('es');
  expect(said(g, last())!.detail).toMatch(/^Última vez para Trap Door, o pasa a principal 2 · /);
  expect(said(g, last())!.detail.replace('Trap Door', 'Reconnaissance').length).toBeLessThanOrEqual(72);
  await i18n.changeLanguage('en');
  expect(said(fight([['Bear', 'Trap Door']]))!.detail).toMatch(/^Use Trap Door, or pass to end combat/);
});
