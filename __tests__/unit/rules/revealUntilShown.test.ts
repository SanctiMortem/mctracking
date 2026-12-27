/**
 * The owner's report: a spell that reveals cards until it finds enough creatures put them onto the battlefield, and the first
 * thing on the screen was the order of their triggers: nobody had been shown a card. A resolution is played whole before the
 * table changes, so a question that comes up in it (the order of triggers, a choice as a creature enters, whether to cast what
 * was found) goes out with what was revealed on the way (701.20a), to every seat: which cards, and where each went. Made-up cards.
 */
import { revealBetween, shownNow } from '@/components/table/reveals';
import type { CardDef, TableEvent, TableState } from '@/game';
import { shuffled } from '@/game/actions';
import { swapSeats, viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { snapshotOf, swapSnapshotSeats } from '@/rules/engine/live';
import { shownGroups } from '@/rules/engine/shown';
import { Scene } from '../../../rules/scripts/judge-sim/scene';

const made = (name: string, typeLine: string, manaCost = '{1}') =>
  ({ id: name, name, typeLine, oracleText: '', manaCost, manaValue: manaCost ? Number(manaCost.replace(/\D/g, '')) || 0 : 0, colors: [], power: /Creature/.test(typeLine) ? '1' : null, toughness: /Creature/.test(typeLine) ? '1' : null, imageNormal: null, imageSmall: null, faces: null }) as unknown as CardDef;
const card = (name: string, abilities: unknown[]) => ({ oracleId: `x-${name}`, name, source: 'council', version: 1, schema: 1, faces: [{ name, abilities }] }) as unknown as CardBehaviour;
const spell = (name: string, ...effects: unknown[]) => card(name, [{ kind: 'spell', effects }]);
const enters = (name: string, ...effects: unknown[]) => card(name, [{ kind: 'triggered', event: { on: 'enters', what: { quantifier: 'this' } }, effects }]);
const ELF = { quantifier: 'a', noun: 'card', types: ['creature'], subtypes: ['Elf'] };
const MINE = { countOf: { quantifier: 'each', types: ['creature'], subtypes: ['Elf'], controller: 'you' } };
const until = (more: object) => ({ kind: 'reveal_until', who: 'you', until: ELF, to: 'battlefield', rest: 'shuffle', ...more });
const LIFE = { kind: 'gain_life', who: 'you', amount: 1 }, CARD = { kind: 'draw', who: 'you', amount: 1 };
const elf = 'Creature — Elf';
const list: [CardDef, CardBehaviour | null][] = [
  [made('Lab Call', 'Instant'), spell('Lab Call', until({ count: MINE }))],
  [made('Lab Hunt', 'Sorcery'), spell('Lab Hunt', until({ to: 'hand', rest: 'bottom_random' }))],
  [made('Lab Sink', 'Sorcery'), spell('Lab Sink', until({ to: 'hand', rest: 'bottom_any_order' }))],
  [made('Lab Rot', 'Sorcery'), spell('Lab Rot', until({ to: 'graveyard', rest: 'graveyard' }))],
  [made('Lab Feast', 'Sorcery'), spell('Lab Feast', until({ who: 'each_player' }))],
  [made('Lab Dig', 'Sorcery'), spell('Lab Dig', { kind: 'dig', who: 'you', amount: 3, reveal: true, take: { upTo: 1, what: ELF, to: 'hand' }, rest: 'graveyard' })],
  [made('Lab Glance', 'Sorcery'), spell('Lab Glance', { kind: 'dig', who: 'you', amount: 3, take: { upTo: 1, to: 'hand' }, rest: 'bottom_any_order' })],
  [made('Lab Find', 'Sorcery'), spell('Lab Find', { kind: 'keyword_action', name: 'discover', amount: 3 })],
  [made('Lab Rush', 'Sorcery', '{5}'), card('Lab Rush', [{ kind: 'triggered', event: { on: 'cast', what: { quantifier: 'this' }, who: 'you' }, zone: 'stack', effects: [{ kind: 'keyword_action', name: 'cascade' }] }, { kind: 'spell', effects: [LIFE] }])],
  [made('Elf Singer', elf), enters('Elf Singer', LIFE)],
  [made('Elf Reader', elf), enters('Elf Reader', CARD)],
  [made('Elf Friend', elf), null],
  [made('Mountain', 'Basic Land — Mountain', ''), null],
  [made('Lab Cup', 'Artifact', '{7}'), null],
];
const extra = list.map(([d]) => d), behaviours = Object.fromEntries(list.map(([d, b]) => [d.name, b]));
const LIBRARY = ['Mountain', 'Elf Singer', 'Lab Cup', 'Elf Reader', 'Mountain', 'Elf Friend', 'Lab Cup', 'Mountain', 'Mountain'];

function scene(spellName: string, library = LIBRARY, rng?: () => number) {
  const s = new Scene([{ hand: [spellName], battlefield: ['Elf Friend', 'Elf Friend', 'Elf Friend'], library }, { library: ['Mountain', 'Elf Friend', 'Mountain'] }, { library: ['Elf Friend', 'Mountain'] }], { extra, behaviours, names: ['Gabo', 'Ana', 'Cara'], ...(rng ? { rng } : {}) } as never);
  s.setup({ type: 'step', seat: 0, step: 'main1' } as TableEvent);
  s.start();
  expect(s.cast(spellName, 0)).toBe(true);
  return s;
}
/** Everybody passes until something is asked or the stack is empty; the table just before that last pass. */
function on(s: Scene): TableState {
  let was = s.t;
  for (let i = 0; i < 12 && s.snap!.stack.items.length && !s.snap!.pending && !s.snap!.shownBy; i++) { was = s.t; s.act({ kind: 'pass', seat: s.snap!.stack.priority! }); }
  return was;
}
const phone = (t: TableState, seat: number): TableState => { const s = swapSeats(viewFor(t, seat), seat, 0), snap = snapshotOf(viewFor(t, seat)); return snap ? { ...s, rules: swapSnapshotSeats(snap, seat, 0) as unknown as TableState['rules'] } : s; };
/** What one phone shows of it, by name: whose, and where each card went. */
const seen = (t: TableState, seat: number) => shownNow(phone(t, seat))?.groups.map((g) => [g.seat === 0 ? 'You' : g.who, g.how, g.cards.map((c) => `${c.def?.name}${c.to ? ` > ${c.to}` : ''}`)]);
const answer = (s: Scene, a: unknown) => { expect(s.act({ kind: 'answer', seat: s.snap!.pending!.seat, answer: a as never })).toBe(true); };
const items = (s: Scene) => (s.question as { items: { id: string; label: string; iid?: string }[] }).items;

describe('reveal until as many as you control, onto the battlefield, the rest shuffled in', () => {
  const RUN = ['Elf Singer > battlefield', 'Elf Reader > battlefield', 'Elf Friend > battlefield', 'Mountain > shuffled', 'Lab Cup > shuffled', 'Mountain > shuffled'];

  it('the order of the triggers is asked together with the cards, on every phone, before the table has changed', () => {
    const s = scene('Lab Call'), was = on(s);
    expect(s.question).toMatchObject({ kind: 'order_items', seat: 0 });
    expect(s.t.players[0].zones.battlefield).toHaveLength(3);
    expect(seen(s.t, 0)).toEqual([['You', 'revealed', RUN]]);
    for (const seat of [1, 2]) {
      expect(seen(s.t, seat)).toEqual([['Gabo', 'revealed', RUN]]);
      expect(revealBetween(phone(was, seat), phone(s.t, seat))?.cards).toHaveLength(6);
    }
    // It opens by itself only for whoever did it (and there the question shows it).
    expect(shownNow(phone(s.t, 0))!.mine).toBe(true);
    expect(shownNow(phone(s.t, 1))!.mine).toBeUndefined();
    // An older app reads their names in the question.
    expect(s.question!.shownBy).toEqual([{ seat: 0, how: 'revealed', names: LIBRARY.slice(0, 6) }]);
  });

  it('each trigger to order brings the card it is from, which that phone can draw', () => {
    const s = scene('Lab Call');
    on(s);
    const p = phone(s.t, 0);
    expect(items(s).map((i) => p.defs[p.cards[i.iid!]?.defId]?.name)).toEqual(['Elf Singer', 'Elf Reader']);
  });

  it('once answered it is the same reveal, not a second one; and it is over with the next step', () => {
    const s = scene('Lab Call');
    on(s);
    const was = s.t, n = s.snap!.shownBy!.n;
    answer(s, items(s).map((i) => i.id));
    expect(s.t.players[0].zones.battlefield).toHaveLength(6);
    expect(s.snap!.shownBy!.n).toBe(n);
    expect(revealBetween(phone(was, 1), phone(s.t, 1))).toBeNull();
    expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', RUN]]);
    s.act({ kind: 'pass', seat: s.snap!.stack.priority! });
    expect(s.snap!.shownBy).toBeUndefined();
  });

  it('nothing asked at all: shown all the same', () => {
    const s = scene('Lab Call', ['Mountain', 'Elf Friend', 'Elf Friend', 'Lab Cup', 'Elf Friend', 'Lab Cup']), was = on(s);
    expect(s.snap!.pending).toBeUndefined();
    expect(revealBetween(phone(was, 0), phone(s.t, 0))).toMatchObject({ mine: true });
    expect(seen(s.t, 2)).toEqual([['Gabo', 'revealed', ['Elf Friend > battlefield', 'Elf Friend > battlefield', 'Elf Friend > battlefield', 'Mountain > shuffled', 'Lab Cup > shuffled']]]);
  });

  it('what is told of the cards that went back is the same however the library lies now', () => {
    const told = [0.1, 0.7].map((seed) => {
      let x = seed;
      const s = scene('Lab Call', LIBRARY, () => (x = (x * 9301 + 0.49297) % 1));
      on(s);
      const asked = [1, 2, null].map((v) => JSON.stringify(viewFor(s.t, v)));
      answer(s, items(s).map((i) => i.id));
      return { library: s.t.players[0].zones.library.join(), asked, shown: [1, 2, null].map((v) => JSON.stringify([snapshotOf(viewFor(s.t, v))!.shownBy, viewFor(s.t, v).players[0].zones.library])) };
    });
    expect(told[0].library).not.toBe(told[1].library);
    expect(told[0].asked).toEqual(told[1].asked);
    expect(told[0].shown).toEqual(told[1].shown);
  });
});

describe('its relatives: which cards, and where each went, to an opponent too', () => {
  it.each([
    ['Lab Hunt', ['Elf Singer > hand', 'Mountain > bottom']],
    ['Lab Rot', ['Mountain > graveyard', 'Elf Singer > graveyard']],
  ])('%s', (name, cards) => {
    const s = scene(name);
    on(s);
    expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', cards]]);
    expect(seen(s.t, 0)).toEqual([['You', 'revealed', cards]]);
  });

  it('the rest on the bottom in an order you choose: seen by all, the order by nobody else', () => {
    const lib = ['Mountain', 'Lab Cup', 'Elf Singer', 'Mountain'];
    const views = [false, true].map((turned) => {
      const s = scene('Lab Sink', lib);
      on(s);
      expect(s.question).toMatchObject({ kind: 'dig', rest: 'bottom_any_order' });
      expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', ['Elf Singer > hand', 'Mountain', 'Lab Cup']]]);
      const cards = (s.question as { cards: string[] }).cards;
      answer(s, { top: [], away: turned ? [...cards].reverse() : cards });
      expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', ['Elf Singer > hand', 'Mountain > bottom', 'Lab Cup > bottom']]]);
      return { library: s.t.players[0].zones.library.join(), sent: [1, 2, null].map((v) => JSON.stringify(viewFor(s.t, v))) };
    });
    expect(views[0].library).not.toBe(views[1].library);
    expect(views[0].sent).toEqual(views[1].sent);
  });

  it('each player: grouped by whose cards they are', () => {
    const s = scene('Lab Feast');
    on(s);
    expect(seen(s.t, 1)).toEqual([['You', 'revealed', ['Elf Friend > battlefield', 'Mountain > shuffled']], ['Cara', 'revealed', ['Elf Friend > battlefield']], ['Gabo', 'revealed', ['Elf Singer > battlefield', 'Mountain > shuffled']]]);
  });

  it('reveal the top three and choose: the others see them while you choose, and what became of them after', () => {
    const s = scene('Lab Dig');
    on(s);
    expect(s.question).toMatchObject({ kind: 'dig' });
    expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', ['Mountain', 'Elf Singer', 'Lab Cup']]]);
    answer(s, { top: [(s.question as { fit: string[] }).fit[0]], away: [] });
    expect(seen(s.t, 1)).toEqual([['Gabo', 'revealed', ['Elf Singer > hand', 'Mountain > graveyard', 'Lab Cup > graveyard']]]);
  });

  it.each([['Lab Find', 'hand'], ['Lab Rush', 'bottom']])('%s: the cards exiled on the way are seen with the question, and where they end after it', (name, to) => {
    const s = scene(name, ['Mountain', 'Lab Cup', 'Elf Singer', 'Mountain']);
    on(s);
    expect(s.question).toMatchObject({ kind: 'choose_objects', min: 0 });
    expect(seen(s.t, 1)).toEqual([['Gabo', 'exiled', ['Mountain > exile', 'Lab Cup > exile', 'Elf Singer > exile']]]);
    const n = s.snap!.shownBy!.n;
    answer(s, []);
    expect(s.snap!.shownBy!.n).toBe(n);
    expect(new Set(seen(s.t, 1)![0][2])).toEqual(new Set(['Mountain > bottom', 'Lab Cup > bottom', `Elf Singer > ${to}`]));
  });
});

describe('hidden information', () => {
  it('cards only looked at are shown to nobody, while they are chosen among or after', () => {
    const s = scene('Lab Glance');
    on(s);
    expect(s.question).toMatchObject({ kind: 'dig', reveal: false });
    expect(s.snap!.shownBy).toBeUndefined();
    for (const c of (s.question as { cards: string[] }).cards) expect(viewFor(s.t, 1).cards[c]).toBeUndefined();
    answer(s, { top: [(s.question as { cards: string[] }).cards[0]], away: [] });
    expect(s.snap!.shownBy).toBeUndefined();
  });

  it('a card shuffled in and drawn in the same step is not told to be in the hand; one turned face down is told nowhere', () => {
    const s = scene('Lab Call'), t = s.t, [a, b] = t.players[0].zones.library;
    const order = shuffled(t.players[0].zones.library, () => 0.3);
    const groups = (events: TableEvent[]) => shownGroups(events, t, t, [])[0].to;
    const show: TableEvent = { type: 'reveal', seat: 0, iids: [a, b] };
    expect(groups([show, { type: 'shuffle', seat: 0, order }, { type: 'move', seat: 0, iids: [a], to: 'hand' }])).toEqual({ [a]: 'shuffled', [b]: 'shuffled' });
    expect(groups([show, { type: 'move', seat: 0, iids: [a], to: 'battlefield', faceDown: true }])).toBeUndefined();
    // (Shuffled before it was revealed says nothing of the card.)
    expect(groups([{ type: 'shuffle', seat: 0, order }, show])).toBeUndefined();
  });
});
