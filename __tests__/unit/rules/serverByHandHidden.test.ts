/**
 * Reviewer's adversarial checks (2026-12-22) on the by-hand tools at a table of two phones (a real TableEngine
 * with the rules plug, as the Durable Object runs it): nothing done by hand may tell a phone what a face-down
 * card it may not look at is. Made-up cards.
 */
import { fixedRolls } from '@/game/actions';
import { validate, type CardDef, type TableDeck, type TableEvent } from '@/game';
import { TableEngine, type ServerMessage } from '@/game/engine';
import { buildCatalog } from '@/rules/engine/catalog';
import { snapshotOf, type RulesAction } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';

function seeded(seed = 5) {
  let s = seed;
  return () => { s = (s * 1103515245 + 12345) % 2 ** 31; return s / 2 ** 31; };
}
const card = (name: string, typeLine: string, oracleText: string, faces: CardDef['faces'] = null): CardDef =>
  ({ id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces, colors: [], power: '2', toughness: '2' });
const ZAP = card('Zap Bolt', 'Instant', 'Zap Bolt deals 2 damage to any target.');
const OWL = card('Secret Owl', 'Creature — Bird', 'When Secret Owl dies, draw a card.');
const deck = (seat: number, def: CardDef): TableDeck => ({ deckId: `d${seat}`, name: `D${seat}`, commanders: [], library: [{ def, quantity: 40 }] });

function table() {
  const catalog = buildCatalog([{ seat: 0, defs: [ZAP] }, { seat: 1, defs: [OWL] }], {});
  const e = TableEngine.create([{ name: 'Gabo', deck: deck(0, ZAP) }, { name: 'Ana', deck: deck(1, OWL) }], seeded(), rulesPlug(catalog, fixedRolls(20, 1)));
  e.start(new Date(0));
  for (const seat of [0, 1]) e.handle(seat, { kind: 'events', events: [{ type: 'keep', seat }] });
  act(e, 0, { kind: 'start', flow: 'auto' });
  return e;
}
function send(e: TableEngine, seat: number, action: RulesAction) {
  return e.handle(seat, { kind: 'rules', action }).messages.get(seat) as ServerMessage;
}
function act(e: TableEngine, seat: number, action: RulesAction) {
  const m = send(e, seat, action);
  if (m.t === 'reject') throw new Error(m.reason);
}
/** Whether the owl's name reached that phone's view anywhere (its cards, defs, the engine's stack and notes). */
const knows = (e: TableEngine, seat: number) => JSON.stringify(e.view(seat)).includes('Secret Owl');

/** Whether that phone sees which card `iid` is. */
const sees = (e: TableEngine, seat: number, iid: string) => { const v = e.view(seat); return !!v.cards[iid] && v.cards[iid].defId !== 'hidden'; };
/** The engine's state as that phone gets it (the stack, its history, the notes), as text. */
const stackNames = (e: TableEngine, seat: number) => JSON.stringify(snapshotOf(e.view(seat)) ?? {});

/** Ana has a face-down creature (a morph, by hand). */
function faceDownOwl() {
  const e = table();
  const owl = e.state.players[1].zones.hand[0];
  act(e, 1, { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [owl], to: 'battlefield', faceDown: true }] });
  expect(knows(e, 0)).toBe(false);
  return { e, owl };
}

describe("by hand never shows another player's face-down card", () => {
  it("Gabo can't take control of Ana's face-down creature by hand (he would see it)", () => {
    const { e, owl } = faceDownOwl();
    expect(send(e, 0, { kind: 'by_hand', seat: 0, edit: { what: 'control', iid: owl, to: 0, until: 'end_of_turn' } }).t).toBe('reject');
    expect(e.state.cards[owl].controller).toBe(1);
    expect(knows(e, 0)).toBe(false);
  });

  it("Gabo can't transform or copy-change Ana's face-down creature (the answer would say whether it is double-faced)", () => {
    const { e, owl } = faceDownOwl();
    const t = send(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'transform', seat: 0, iid: owl }] });
    expect(t).toMatchObject({ t: 'reject', reason: 'That card is face down' });
    expect(send(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'become_copy', seat: 0, iid: owl, of: 'Zap Bolt' }] })).toMatchObject({ t: 'reject', reason: 'That card is face down' });
  });

  it('Gabo may still tap it and put counters on it, still nameless to him; returned to its hand, it is revealed (708.9)', () => {
    const { e, owl } = faceDownOwl();
    act(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'tap', seat: 0, iids: [owl], tapped: true }, { type: 'counter', seat: 0, iid: owl, kind: '+1/+1', delta: 1 }] });
    expect(knows(e, 0)).toBe(false);
    act(e, 0, { kind: 'by_hand', seat: 0, events: [{ type: 'move', seat: 0, iids: [owl], to: 'hand' }] });
    expect(e.state.players[1].zones.hand).toHaveLength(7);
    expect(knows(e, 0)).toBe(true);
  });
});

describe('a card exiled face down that its owner may not look at (Gabo may play it)', () => {
  function gonti() {
    const e = table();
    act(e, 0, { kind: 'exile_top', seat: 0, from: 1, faceDown: true, let: 'permanent', mode: 'play' });
    const iid = e.state.players[1].zones.exile[0];
    expect(sees(e, 1, iid)).toBe(false);
    expect(sees(e, 0, iid)).toBe(true);
    return { e, iid };
  }

  it('Ana, its owner, can\'t put "its ability" on the stack (the item would name it)', () => {
    const { e, iid } = gonti();
    expect(send(e, 1, { kind: 'put_ability', seat: 1, iid, index: 0 }).t).toBe('reject');
    expect(stackNames(e, 1)).not.toContain('Secret Owl');
    // Free words are fine: the item is named as a face-down card.
    act(e, 1, { kind: 'put_ability', seat: 1, iid, text: 'something' });
    expect(stackNames(e, 1)).not.toContain('Secret Owl');
    expect(stackNames(e, 1)).toContain('Face-down card 1: something');
  });

  it("Ana can't take it back to her hand, turn it face up or reveal it by hand", () => {
    const { e, iid } = gonti();
    for (const ev of [
      { type: 'move', seat: 1, iids: [iid], to: 'hand' },
      { type: 'flip', seat: 1, iid, faceDown: false },
      { type: 'reveal', seat: 1, iids: [iid] },
    ] as TableEvent[]) {
      expect(send(e, 1, { kind: 'manual', seat: 1, events: [ev] })).toMatchObject({ t: 'reject', reason: 'That card is face down' });
    }
    expect(sees(e, 1, iid)).toBe(false);
    // Gabo, who may look at it, may still move it by hand (he sees it anyway).
    expect(validate(e.state, { type: 'flip', seat: 0, iid, faceDown: false }, 0)).not.toBe('That card is face down');
  });
});
