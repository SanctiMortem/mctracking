/**
 * The by-hand line in the log when a card's owner and its controller are two players (110.2): a creature that was taken, a
 * permanent that was given away. Every kind of move by hand says it as its controller's, whoever owns it, whether it came
 * from the By hand sheet (`by_hand`) or from the card's own menu (`manual`, which its owner may still use); one's own is what
 * one controls. A face-down card is never named, nor a card in a hand or library. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import { TableEngine } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import type { RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import { validate, validateByHand, type TableEvent, type TableState } from '@/game';
import { byHand, manualLine, type HandLive } from '@/rules/engine/byHand';
import { BASE, LiveTable } from './newDecksHelpers';

const CARDS = { ...BASE, Hat: ['Artifact — Equipment', ''] as [string, string] };
const notes = (g: LiveTable) => g.log.flatMap((e) => (e.type === 'hand_note' ? [e.text] : []));
const last = (g: LiveTable) => notes(g)[notes(g).length - 1];

/** Gabo (0) owns the Bear and the Hat, which Ana (1) controls; Ana owns the Ogre, which Gabo controls; Cara (2) looks on. */
function game() {
  const g = new LiveTable(CARDS, [['Bear', 'Hat', 'Wolf'], ['Ogre', 'Elf'], ['Hero']]).put(0, 'Bear', 'Hat', 'Wolf').put(1, 'Ogre', 'Elf');
  const bear = g.field('Bear')[0], hat = g.field('Hat')[0], wolf = g.field('Wolf')[0], ogre = g.field('Ogre', 1)[0], elf = g.field('Elf', 1)[0];
  // (A back face, for "transform".)
  g.t = { ...g.t, defs: { ...g.t.defs, Bear: { ...g.t.defs.Bear, faces: [{ name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, power: '2', toughness: '2' }, { name: 'Big Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, power: '4', toughness: '4' }] } } } as unknown as TableState;
  g.act({ kind: 'start' });
  for (const [iid, to] of [[bear, 1], [hat, 1], [ogre, 0]] as const) g.act({ kind: 'by_hand', seat: 0, edit: { what: 'control', iid, to, until: 'permanent' } });
  g.log = [];
  expect([bear, hat, ogre].map((i) => [g.t.cards[i].owner, g.t.cards[i].controller])).toEqual([[0, 1], [0, 1], [1, 0]]);
  return { g, bear, hat, wolf, ogre, elf };
}
type Ids = Omit<ReturnType<typeof game>, 'g'>;
/** Per kind of move: the event, made by `seat` on the card `iid`, and the words after "By hand: " when it is Ana's Bear. */
const KINDS: [string, (seat: number, iid: string, ids: Ids) => TableEvent, string][] = [
  ['tap', (seat, iid) => ({ type: 'tap', seat, iids: [iid], tapped: true }), "tapped Ana's Bear"],
  ['untap', (seat, iid) => ({ type: 'tap', seat, iids: [iid], tapped: false }), "untapped Ana's Bear"],
  ['to the graveyard', (seat, iid) => ({ type: 'move', seat, iids: [iid], to: 'graveyard' }), "Ana's Bear → graveyard"],
  ['to exile', (seat, iid) => ({ type: 'move', seat, iids: [iid], to: 'exile' }), "Ana's Bear → exile"],
  ['to the hand', (seat, iid) => ({ type: 'move', seat, iids: [iid], to: 'hand' }), "Ana's Bear → its owner's hand"],
  ['to the library', (seat, iid) => ({ type: 'move', seat, iids: [iid], to: 'library', where: 'top' }), "Ana's Bear → its owner's library"],
  ['counter', (seat, iid) => ({ type: 'counter', seat, iid, kind: 'charge', delta: 2 }), "+2 charge on Ana's Bear"],
  ['phase out', (seat, iid) => ({ type: 'phase', seat, iids: [iid], out: true }), "Ana's Bear phased out"],
  ['goad', (seat, iid) => ({ type: 'goad', seat, iids: [iid] }), "goaded: Ana's Bear"],
  ['mark', (seat, iid) => ({ type: 'choose', seat, iid, key: 'creature_type', value: 'Elf' }), "creature type \"Elf\" on Ana's Bear"],
  ['mark cleared', (seat, iid) => ({ type: 'choose', seat, iid, key: 'color', value: null }), "cleared \"color\" on Ana's Bear"],
  ['player chosen', (seat, iid) => ({ type: 'choose', seat, iid, key: 'player', value: '2' }), "player \"Cara\" on Ana's Bear"],
  ['monstrous', (seat, iid) => ({ type: 'monstrous', seat, iid }), "Ana's Bear became monstrous"],
  ['copy', (seat, iid) => ({ type: 'become_copy', seat, iid, of: 'Elf' }), "Ana's Bear became a copy of Elf"],
  ['transform', (seat, iid) => ({ type: 'transform', seat, iid }), "transformed Ana's Bear"],
  ['turn face down', (seat, iid) => ({ type: 'flip', seat, iid, faceDown: true }), "turned Ana's Bear face down"],
  ['attach', (seat, iid, { elf }) => ({ type: 'attach', seat, iid, to: elf }), "attached Ana's Bear to Ana's Elf"],
  ['unattach', (seat, iid) => ({ type: 'attach', seat, iid, to: null }), "unattached Ana's Bear"],
];
// (Turning a card over is its owner's or controller's alone, from the card's menu.)
const SHEET = KINDS.filter(([k]) => k !== 'turn face down');

describe('a card one owns that another player controls', () => {
  it.each(SHEET)('%s, from the By hand sheet of its owner', (_k, make, words) => {
    const { g, ...ids } = game(), e = make(0, ids.bear, ids);
    expect(validateByHand(g.t, e, 0)).toBeNull();
    g.act({ kind: 'by_hand', seat: 0, events: [e] });
    expect(notes(g)).toEqual([`By hand: ${words}`]);
  });

  it.each(KINDS)('%s, from the card\'s own menu', (_k, make, words) => {
    const { g, ...ids } = game(), e = make(0, ids.bear, ids);
    expect(validate(g.t, e, 0)).toBeNull();
    g.act({ kind: 'manual', seat: 0, events: [e] });
    expect(notes(g)).toEqual([`By hand: ${words}`]);
  });

  it.each(SHEET)('%s, by a third player: the same words', (_k, make, words) => {
    const { g, ...ids } = game();
    g.act({ kind: 'by_hand', seat: 2, events: [make(2, ids.bear, ids)] });
    expect(notes(g)).toEqual([`By hand: ${words}`]);
  });

  it.each(SHEET)('%s, by the player who controls it: their own, so nothing more to say', (_k, make) => {
    for (const kind of ['by_hand', 'manual'] as const) {
      const { g, ...ids } = game();
      // (Attached to one's own, that is.)
      g.act({ kind, seat: 1, events: [make(1, ids.bear, ids)] });
      expect(notes(g)).toEqual([]);
    }
  });
});

it('a creature one took is one\'s own: silent for its controller, said as theirs when its owner acts on it', () => {
  const { g, ogre } = game();
  const tap = (seat: number, tapped: boolean): TableEvent => ({ type: 'tap', seat, iids: [ogre], tapped });
  g.act({ kind: 'by_hand', seat: 0, events: [tap(0, true)] });
  expect(notes(g)).toEqual([]);
  g.act({ kind: 'by_hand', seat: 1, events: [tap(1, false)] });
  expect(notes(g)).toEqual(["By hand: untapped Gabo's Ogre"]);
});

it('several at once: only those another player controls, each with its controller', () => {
  const { g, bear, ogre, wolf, elf } = game();
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'tap', seat: 0, iids: [wolf, bear, ogre, elf], tapped: true }] });
  expect(last(g)).toBe("By hand: tapped Ana's Bear, Ana's Elf");
  g.act({ kind: 'by_hand', seat: 2, events: [{ type: 'tap', seat: 2, iids: [wolf, bear, ogre, elf], tapped: false }] });
  expect(last(g)).toBe("By hand: untapped Gabo's Wolf, Ana's Bear, Gabo's Ogre, Ana's Elf");
});

it('attaching names both sides, each with who controls it; one\'s own without a name', () => {
  const { g, hat, wolf, elf } = game();
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'attach', seat: 0, iid: hat, to: wolf }] });
  expect(last(g)).toBe("By hand: attached Ana's Hat to Wolf");
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'attach', seat: 0, iid: hat, to: elf }] });
  expect(last(g)).toBe("By hand: attached Ana's Hat to Ana's Elf");
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'attach', seat: 0, iid: hat, to: null }] });
  expect(last(g)).toBe("By hand: unattached Ana's Hat");
});

it('phased out and in again, still its controller\'s', () => {
  const { g, bear } = game();
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'phase', seat: 0, iids: [bear], out: true }] });
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'phase', seat: 0, iids: [bear], out: false }] });
  expect(notes(g)).toEqual(["By hand: Ana's Bear phased out", "By hand: Ana's Bear phased in"]);
});

it('moved from the battlefield to the battlefield nobody gains control of it, and nothing is said', () => {
  const { g, bear } = game();
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'battlefield' }] });
  expect(g.t.cards[bear].controller).toBe(1);
  expect(notes(g)).toEqual([]);
});

it('back in its owner\'s zones it is its owner\'s again (108.4a): silent for them, theirs for the others', () => {
  const { g, bear } = game();
  g.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'graveyard' }] });
  g.act({ kind: 'by_hand', seat: 1, events: [{ type: 'move', seat: 1, iids: [bear], to: 'exile' }] });
  g.act({ kind: 'by_hand', seat: 0, events: [{ type: 'counter', seat: 0, iid: bear, kind: 'time', delta: 1 }] });
  expect(notes(g)).toEqual(["By hand: Ana's Bear → graveyard", "By hand: Gabo's Bear → exile"]);
});

describe('nothing hidden is said', () => {
  it('a face-down permanent, whoever owns it, is a face-down creature in every line', () => {
    for (const [, make] of SHEET.filter(([k]) => !/copy|transform/.test(k))) {
      const { g, ...ids } = game();
      g.act({ kind: 'manual', seat: 1, events: [{ type: 'flip', seat: 1, iid: ids.bear, faceDown: true }] });
      g.log = [];
      g.act({ kind: 'by_hand', seat: 0, events: [make(0, ids.bear, ids)] });
      const line = notes(g).find((x) => x.startsWith('By hand: '))!;
      expect(line).toMatch(/Ana's Face-down creature/);
      expect(line).not.toMatch(/Bear/);
    }
  });

  it('a card in another player\'s hand or library is refused, and would have no name in the line', () => {
    const g = new LiveTable(CARDS, [['Bear'], ['Elf']]);
    g.act({ kind: 'start' });
    const elf = g.hand('Elf', 1), top = g.t.players[1].zones.library[0];
    for (const iid of [elf, top]) {
      const e: TableEvent = { type: 'move', seat: 0, iids: [iid], to: 'graveyard' };
      expect(validateByHand(g.t, e, 0)).toBe('That card is hidden');
      expect(validate(g.t, e, 0)).toBe('That card is not yours');
      let said: string | undefined;
      const live: HandLive = { table: g.t, snap: g.snap, settleByHand: (events, _o, line) => { said = line!(events)?.text; } };
      byHand(live, 0, [e]);
      expect(said).toBe("By hand: a card of Ana's → graveyard");
      expect(manualLine(g.t, [e])!([e])?.text).toBe("By hand: a card of Ana's → graveyard");
    }
  });
});

it('at a table of two phones: both read the same line, with who controls the card', () => {
  const BEAR = { id: 'Bear', name: 'Bear', typeLine: 'Creature — Bear', oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], power: '2', toughness: '2' };
  let s = 5;
  const e = TableEngine.create([0, 1].map((n) => ({ name: ['Gabo', 'Ana'][n], deck: { deckId: `d${n}`, name: 'd', commanders: [], library: [{ def: BEAR, quantity: 40 }] } })),
    () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; }, rulesPlug(buildCatalog([0, 1].map((seat) => ({ seat, defs: [BEAR] })), {}), fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  const act = (seat: number, action: RulesAction) => { const out = e.handle(seat, { kind: 'rules', action }); expect(out.messages.get(seat)?.t).not.toBe('reject'); return out.entries; };
  act(0, { kind: 'start', flow: 'auto' });
  const bear = e.state.players[0].zones.hand[0];
  act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [bear], to: 'battlefield' }] });
  act(0, { kind: 'by_hand', seat: 0, edit: { what: 'control', iid: bear, to: 1, until: 'permanent' } });
  for (const kind of ['manual', 'by_hand'] as const) {
    const tapped = kind === 'manual';
    const line = act(0, { kind, seat: 0, events: [{ type: 'tap', seat: 0, iids: [bear], tapped }] }).find((x) => x.event.type === 'hand_note')!;
    expect(line.actor).toBe(0);
    for (const seat of ['0', '1']) expect(line.text[seat]).toBe(`By hand: ${tapped ? 'tapped' : 'untapped'} Ana's Bear`);
  }
});
