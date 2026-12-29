/**
 * Judges' council, area `pay`, the phone path (useGoldfish + useRulesEngine + QuestionPrompt) and the table server
 * (TableEngine + rulesPlug): a cost asked for while something resolves (118.12, 608.2g), with the council's own record
 * of Leaf-Crowned Visionary — the case Gabo reported from a real game.
 */
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children: unknown }) => children,
}));
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));
jest.mock('react-native-reanimated', () => ({ runOnJS: (f: unknown) => f, useAnimatedReaction: () => {} }));

import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';

import { ManaSheet, payTitle, QuestionPrompt } from '@/components/table/RulesPanel';
import { swapSeats, type CardDef, type TableDeck } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { useGoldfish } from '@/hooks/useGoldfish';
import { useRulesEngine } from '@/hooks/useRulesEngine';
import en from '@/locales/en.json';
import es from '@/locales/es.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { snapshotOf, swapActionSeats, swapSnapshotSeats, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import i18n from 'i18next';
import { Text } from 'react-native';

import RECORDS from '@/rules/data/records.json';
import type { Question } from '@/rules/stack/resolve';

jest.setTimeout(60000);

const def = (name: string, typeLine: string, manaCost: string, manaValue: number, pt?: [string, string], oracleText = ''): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, manaCost, manaValue });
const VISIONARY = def('Leaf-Crowned Visionary', 'Creature — Elf Druid', '{G}{G}', 2, ['1', '1']);
const ELF = def('Lab Elf', 'Creature — Elf', '{0}', 0, ['1', '1']);
const FOREST = def('Forest', 'Basic Land — Forest', '', 0, undefined, '({T}: Add {G}.)');
const ISLAND = def('Island', 'Basic Land — Island', '', 0, undefined, '({T}: Add {U}.)');
const CONFLUENCE = def('Lab Confluence', 'Land', '', 0, undefined, '{T}, Pay 1 life: Add one mana of any color.');
const SHOCK = def('Lab Shock', 'Instant', '{0}', 0, undefined, 'Lab Shock deals 2 damage to target creature.');
const WALL = def('Lab Warded', 'Creature — Wall', '{0}', 0, ['0', '9'], 'Ward {2}');
const ALL = [VISIONARY, ELF, FOREST, ISLAND, CONFLUENCE, SHOCK, WALL];
const REAL = Object.fromEntries(Object.entries(RECORDS as unknown as Record<string, { name: string }>).filter(([, r]) => r.name === 'Leaf-Crowned Visionary')) as never as CouncilRecords;

function phone(field: string[]) {
  const catalog = buildCatalog([{ seat: 0, defs: ALL }], REAL);
  const deck: TableDeck = { deckId: 'd', name: 'X', commanders: [], library: ALL.map((d) => ({ def: d, quantity: 8 })) };
  const h = renderHook(() => useRulesEngine(useGoldfish(deck, 'You'), catalog));
  const g = () => h.result.current.game;
  const r = () => h.result.current.rules!;
  act(() => { g().dispatch({ type: 'keep', seat: 0 }); });
  const taken = new Set<string>();
  const take = (name: string) => {
    const s = g().state;
    const i = [...s.players[0].zones.library, ...s.players[0].zones.hand].find((x) => s.defs[s.cards[x].defId].name === name && !taken.has(x))!;
    taken.add(i);
    return i;
  };
  const onField = ['Leaf-Crowned Visionary', ...field].map(take);
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: onField, to: 'battlefield' }); });
  // (The opening hand goes back: no cleanup discard on the way to the next turn.)
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: g().state.players[0].zones.hand, to: 'library', where: 'bottom' }); });
  act(() => { g().dispatch({ type: 'next_turn', seat: 0 }); });
  const elf = take('Lab Elf');
  act(() => { g().dispatch({ type: 'move', seat: 0, iids: [elf], to: 'hand' }); });
  const q = () => r().snap.private['0']?.question;
  act(() => { r().castOrActivate({ kind: 'cast', iid: elf }); });
  for (let i = 0; i < 6 && !r().snap.pending && r().snap.stack.items.some((x) => x.source.name === 'Leaf-Crowned Visionary'); i++) act(() => { r().act({ kind: 'pass', seat: 0 }); });
  const show = () => render(<><QuestionPrompt state={g().state} rules={r()} /><ManaSheet state={g().state} rules={r()} /></>);
  return { g, r, q, show, land: onField[1], hand: () => g().state.players[0].zones.hand.length, tapped: (iid: string) => !!g().state.cards[iid].tapped };
}

it('pay-01 phone: the question says what is paid and why; paying taps the Forest and draws; one Undo takes both back', () => {
  const t = phone(['Forest', 'Island']);
  expect(t.q()?.kind).toBe('pay');
  const before = t.hand();
  t.show();
  expect(screen.getByLabelText('Pay {G} to draw a card?')).toBeTruthy();
  expect(screen.queryByText(/anyway/)).toBeNull();
  fireEvent.press(screen.getByLabelText('Pay {G}: tap Forest'));
  expect([t.hand(), t.tapped(t.land), t.q()]).toEqual([before + 1, true, undefined]);
  act(() => { t.g().undo(); });
  expect([t.hand(), t.tapped(t.land), t.q()?.kind]).toEqual([before, false, 'pay']);
});

it('pay-01 phone, in Spanish: the question, the lands and every row are in Spanish; card names stay', async () => {
  await i18n.init({ lng: 'es', resources: { es: { translation: es } }, interpolation: { escapeValue: false } });
  try {
    const t = phone(['Forest', 'Island']);
    t.show();
    expect(screen.getByLabelText('¿Pagar {G} para robar una carta?')).toBeTruthy();
    expect(screen.getByText('1 en uso  −')).toBeTruthy();
    expect(screen.getByLabelText('Forest: 0 de 1 enderezadas, 1 en uso')).toBeTruthy();
    expect(screen.getByText('Pausar las reglas, lo hago a mano')).toBeTruthy();
    const words = screen.UNSAFE_getAllByType(Text).flatMap((x) => (typeof x.props.children === 'string' ? [x.props.children] : []));
    expect(words.filter((w) => /\b(pay|used|which|colour|skip|engine|untapped|tap)\b/i.test(w))).toEqual([]);
    fireEvent.press(screen.getByLabelText('Pagar {G}: girar Forest'));
    expect(t.tapped(t.land)).toBe(true);
  } finally { await i18n.changeLanguage('en'); }
});

it('pay-01 phone: "Don\'t pay": nothing drawn, nothing tapped', () => {
  const t = phone(['Forest']);
  const before = t.hand();
  t.show();
  fireEvent.press(screen.getByText("Don't pay"));
  expect([t.hand(), t.tapped(t.land), t.q()]).toEqual([before, false, undefined]);
});

it('pay-01 phone: no mana: nothing is asked', () => {
  const t = phone(['Island']);
  expect(t.r().snap.pending).toBeUndefined();
  expect([...(t.r().snap.notes ?? []), ...(t.r().snap.recent ?? [])].join('\n')).toMatch(/didn't pay \{G\} for Leaf-Crowned Visionary/);
});

it('pay-01 phone: "I paid another way" is last, asks again, and takes nothing', () => {
  const t = phone(['Forest']);
  const before = t.hand();
  t.show();
  fireEvent.press(screen.getByText('I paid another way'));
  expect(t.hand()).toBe(before);
  expect(screen.getByLabelText('Say you already paid {G} yourself?')).toBeTruthy();
  fireEvent.press(screen.getByText('Yes, I paid it'));
  expect([t.hand(), t.tapped(t.land)]).toEqual([before + 1, false]);
});

it('pay-08 phone: mana made first in the Mana sheet: the question comes back and the floating mana pays', async () => {
  const t = phone(['Lab Confluence']);
  const before = t.hand();
  const v = t.show();
  expect(screen.queryByLabelText(/^Pay \{G\}: tap/)).toBeNull();
  fireEvent.press(screen.getByText('Make mana first'));
  v.rerender(<><QuestionPrompt state={t.g().state} rules={t.r()} /><ManaSheet state={t.g().state} rules={t.r()} /></>);
  const src = t.r().floatSources().find((f) => f.name === 'Lab Confluence')!;
  act(() => { t.r().floatMana(src, 'G'); });
  act(() => { t.r().openManaSheet(null); });
  expect(t.q()?.kind).toBe('pay');
  // (The question waits a moment for the Mana sheet to be gone.)
  await waitFor(() => expect(t.r().promptBlocked).toBe(false));
  // (The same shape as before: a press on a tree whose root changed is ignored by the test renderer.)
  v.rerender(<><QuestionPrompt state={t.g().state} rules={t.r()} /><ManaSheet state={t.g().state} rules={t.r()} /></>);
  fireEvent.press(screen.getByLabelText('Pay {G}'));
  expect([t.hand(), t.r().snap.pool?.['0']?.G ?? 0, t.g().state.players[0].life]).toEqual([before + 1, 0, 39]);
});

it('pay-03 table server: ward {2} asks the caster on their own phone, checks their seat and their lands, and taps them', () => {
  const catalog = buildCatalog([{ seat: 0, defs: ALL }, { seat: 1, defs: ALL }], {});
  const deck = (n: number): TableDeck => ({ deckId: `d${n}`, name: 'X', commanders: [], library: ALL.map((d) => ({ def: d, quantity: 6 })) });
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0) }, { name: 'Ana', deck: deck(1) }], rand, rulesPlug(catalog, rand));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  const send = (seat: number, action: RulesAction) => e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage & { reason?: string };
  const run = (seat: number, action: RulesAction) => { const m = send(seat, action); if (m.t === 'reject') throw new Error(m.reason); };
  run(0, { kind: 'start' });
  const snap = () => snapshotOf(e.state)!;
  const me = e.state.activeSeat, them = 1 - me;
  const of = (seat: number, name: string, n = 1) => [...e.state.players[seat].zones.hand, ...e.state.players[seat].zones.library].filter((i) => e.state.defs[e.state.cards[i].defId].name === name).slice(0, n);
  const lands = of(me, 'Forest', 2), theirs = of(them, 'Forest', 2), wall = of(them, 'Lab Warded')[0], shock = of(me, 'Lab Shock')[0];
  run(me, { kind: 'manual', seat: me, events: [{ type: 'move', seat: me, iids: lands, to: 'battlefield' }, { type: 'move', seat: me, iids: [shock], to: 'hand' }] });
  run(them, { kind: 'manual', seat: them, events: [{ type: 'move', seat: them, iids: [wall, ...theirs], to: 'battlefield' }] });
  for (let i = 0; i < 20 && e.state.step !== 'main1'; i++) run(snap().pending?.seat ?? snap().stack.priority!, snap().pending ? { kind: 'answer', seat: snap().pending!.seat, answer: false } : { kind: 'pass', seat: snap().stack.priority! });
  run(me, { kind: 'cast', seat: me, iid: shock });
  for (let i = 0; i < 12 && !snap().stack.items.some((x) => x.kind !== 'spell'); i++) { const q = snap().private[String(me)]?.question; run(snap().pending?.seat ?? snap().stack.priority!, q ? { kind: 'answer', seat: me, answer: [wall] } : { kind: 'pass', seat: snap().stack.priority! }); }
  for (let i = 0; i < 6 && !snap().pending; i++) run(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  // Asked on the caster's phone only (drawn there as seat 0).
  expect(snap().pending?.seat).toBe(me);
  const mine = swapSnapshotSeats(snapshotOf(e.view(me))!, me, 0);
  expect(payTitle(mine.private['0']!.question as Extract<Question, { kind: 'pay' }>)).toBe('Pay {2}? If not, Lab Shock is countered');
  expect(snapshotOf(e.view(them))!.private).toEqual({});
  expect(swapSeats(e.view(me), me, 0).players[0].name).toBe(me ? 'Ana' : 'Gabo');
  const pays = (iids: string[]): RulesAction => ({ kind: 'answer', seat: me, answer: { sources: iids.map((iid) => ({ iid, index: 0 })) } });
  // The other player can't answer, their lands can't pay, one land isn't enough.
  expect(send(them, { ...pays(lands), seat: them } as RulesAction).t).toBe('reject');
  expect(send(them, pays(lands)).t).toBe('reject');
  expect(send(me, pays(theirs)).t).toBe('reject');
  expect(send(me, pays(lands.slice(0, 1))).t).toBe('reject');
  expect(lands.map((i) => !!e.state.cards[i].tapped)).toEqual([false, false]);
  // As the phone sends it: from seat 0, put back to the real one.
  run(me, swapActionSeats({ ...pays(lands), seat: 0 } as RulesAction, me, 0));
  expect(lands.map((i) => !!e.state.cards[i].tapped)).toEqual([true, true]);
  for (let i = 0; i < 6 && snap().stack.items.length; i++) run(snap().stack.priority!, { kind: 'pass', seat: snap().stack.priority! });
  expect(snap().overlay.damage[wall]).toBe(2);
});

it('pay: every string of the payment question exists in English and Spanish, with the same values', () => {
  const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
  const a = en.table.resolvePay as Record<string, string>, b = es.table.resolvePay as Record<string, string>;
  expect(Object.keys(b)).toEqual(Object.keys(a));
  for (const k of Object.keys(a)) expect([k, vars(b[k])]).toEqual([k, vars(a[k])]);
  expect(b.toDraw).toBe('¿Pagar {{cost}} para robar una carta?');
});
