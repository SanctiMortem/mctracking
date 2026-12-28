/**
 * A permanent on the battlefield is there for every seat to see (110.1, 400.2): whatever way a card came onto it, each
 * phone (the view it was welcomed with and every patch since) has the card, which card it is and its picture, the same
 * as a phone that connects now. Through the table server's own engine, with three seats. Made-up cards.
 */
import { TableEngine, type ServerMessage } from '@/game/engine';
import { shownDef } from '@/game/faceDown';
import type { CardDef, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import { applyPatch, HIDDEN_DEF_ID } from '@/game/view';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { JudgeTable, type SeatSpec, type Spec } from '../rules/judgeSimTable';

const pic = (name: string, size = 'normal') => `https://cards.scryfall.io/${size}/front/${encodeURIComponent(name)}.jpg`;
const CARDS: Record<string, Spec> = {
  Walker: ['Legendary Planeswalker — Test', '{1}{G}', null, '+1: You gain 1 life.\n−2: Draw a card.'],
  Hydra: ['Creature — Hydra', '{G}', ['0', '0'], 'This creature enters with two +1/+1 counters on it.'],
  Bear: ['Creature — Bear', '{G}', ['2', '2'], ''],
  Boss: ['Legendary Creature — Elf', '{G}', ['3', '3'], ''],
  Turner: ['Creature — Human', '{G}', ['1', '1'], ''],
  Blink: ['Instant', '{G}', null, "Exile target creature you control, then return that card to the battlefield under its owner's control."],
  SendHome: ['Instant', '{G}', null, "Return target permanent to its owner's hand."],
  Raise: ['Sorcery', '{G}', null, 'Return target creature card from your graveyard to the battlefield.'],
  Muster: ['Sorcery', '{G}', null, 'Create a 1/1 white Soldier creature token.'],
  Twin: ['Sorcery', '{G}', null, "Create a token that's a copy of target creature you control."],
};

/** The same table with a picture on every card, as real decks have (and what only the deck knows: starting loyalty, the back face). */
class PhonesTable extends JudgeTable {
  phones: TableState[] = [];
  steps = 0;
  constructor(seats: SeatSpec[]) {
    super(CARDS, seats);
    const more: Record<string, Partial<CardDef>> = {
      Walker: { loyalty: '4', imageNormal: pic('chosen-art'), imageSmall: pic('chosen-art', 'small') },
      Turner: { faces: ['Turner', 'Turned'].map((name) => ({ name, typeLine: 'Creature — Human', oracleText: null, imageNormal: pic(name), imageSmall: pic(name, 'small') })) as CardDef['faces'] },
    };
    const { initial, log, seats: info } = this.engine.data;
    const defs = Object.fromEntries(Object.entries(initial.defs).map(([id, d]) => [id, { ...d, imageNormal: pic(d.name), imageSmall: pic(d.name, 'small'), ...more[d.name] }]));
    const old = this.engine as unknown as { rng: () => number; rules: ConstructorParameters<typeof TableEngine>[2] };
    this.engine = new TableEngine({ initial: { ...initial, defs }, log, seats: info }, old.rng, old.rules);
    seats.forEach((_, seat) => this.connect(seat));
    const handle = this.engine.handle.bind(this.engine);
    this.engine.handle = (seat, action, ack, now) => {
      const r = handle(seat, action, ack, now);
      for (const [v, m] of r.messages) if (v !== null) this.receive(v, m);
      this.steps++;
      this.check();
      return r;
    };
  }
  /** As over the line: what a phone holds is what was written down for it. */
  private receive(seat: SeatId, m: ServerMessage) {
    const got = JSON.parse(JSON.stringify(m)) as ServerMessage;
    if (got.t === 'welcome') this.phones[seat] = got.view;
    if (got.t === 'update') this.phones[seat] = applyPatch(this.phones[seat], got.patch);
  }
  connect(seat: SeatId) { this.receive(seat, this.engine.welcome(seat)); }
  check() {
    this.phones.forEach((phone, seat) => {
      const fresh = JSON.parse(JSON.stringify(this.engine.view(seat))) as TableState;
      for (const p of this.t.players) {
        expect(phone.players[p.seat].zones.battlefield).toEqual(p.zones.battlefield);
        for (const iid of p.zones.battlefield) {
          const card = phone.cards[iid], def = shownDef(phone, card), real = shownDef(this.t, this.t.cards[iid])!;
          expect(card).toEqual(fresh.cards[iid]);
          expect(def).toEqual(shownDef(fresh, fresh.cards[iid]));
          if (this.t.cards[iid].faceDown && this.t.cards[iid].controller !== seat) { expect(def?.id).toBe(HIDDEN_DEF_ID); continue; }
          expect(card.pos).toBeTruthy();
          expect(def).toMatchObject({ name: real.name, imageNormal: real.imageNormal, imageSmall: real.imageSmall });
          // (A token made without a picture is drawn as its words.)
          if (!real.id.startsWith('token:')) expect(def!.imageSmall).toMatch(/^https:/);
        }
      }
    });
  }
  /** Cast it, choose `target` if it asks for one, and let it resolve. */
  play(name: string, target?: string, zone: ZoneId = 'hand') {
    this.act(0, { kind: 'cast', seat: 0, iid: this.find(0, name, zone)[0], pay: { self: true } } as RulesAction);
    for (let i = 0; i < 30; i++) {
      const s = this.t.rules as unknown as RulesSnapshot, q = this.question;
      if (s.pending) {
        const among = (q as { among?: string[] }).among ?? [];
        this.answer(q!.kind === 'choose_objects' ? (target && among.includes(target) ? [target] : among.slice(0, 1)) : true);
      } else if (s.stack.items.length) this.act(s.stack.priority ?? 0, { kind: 'pass', seat: s.stack.priority ?? 0 });
      else return this;
    }
    throw new Error(`${name} did not settle`);
  }
  byHand(...events: TableEvent[]) { return this.manual(0, events); }
}
const table = (s: SeatSpec) => new PhonesTable([s, {}, {}]);

it('a planeswalker cast from the hand, with the art its owner chose, and its loyalty ability', () => {
  const g = table({ hand: ['Walker'] }).play('Walker');
  const w = g.field(0, 'Walker');
  expect(g.phones[1].cards[w].counters.loyalty).toBe(4);
  expect(g.phones[1].defs[g.phones[1].cards[w].defId].imageSmall).toBe(pic('chosen-art', 'small'));
  g.act(0, { kind: 'activate', seat: 0, iid: w, index: 0 }).passAll();
  expect(g.phones[2].cards[w].counters.loyalty).toBe(5);
});

it('returned to the hand and cast again; undone; a phone that reconnects in between', () => {
  const g = table({ hand: ['Walker', 'SendHome'] }).play('Walker');
  g.play('SendHome', g.field(0, 'Walker'));
  expect(g.find(0, 'Walker')).toHaveLength(0);
  g.connect(1);
  g.play('Walker');
  expect(g.field(0, 'Walker')).toBeTruthy();
  // Back step by step (whoever took it), past the second cast and the return to the hand.
  for (let i = 0; i < 40 && g.engine.data.log.some((e) => !e.undone && e.event.type === 'move' && e.event.to === 'hand'); i++) {
    const seat = [0, 1, 2].find((x) => g.engine.canUndo(x));
    if (seat === undefined) break;
    g.engine.handle(seat, { kind: 'undo' });
  }
  expect(g.engine.data.log.some((e) => e.undone)).toBe(true);
  expect(g.phones[1].cards[g.field(0, 'Walker')].counters.loyalty).toBe(4);
});

it('a creature that enters with counters, blinked; one returned from a graveyard', () => {
  const g = table({ hand: ['Hydra', 'Blink', 'Raise'], graveyard: ['Bear'] }).play('Hydra');
  expect(g.phones[1].cards[g.field(0, 'Hydra')].counters['+1/+1']).toBe(2);
  g.play('Blink', g.field(0, 'Hydra'));
  expect(g.phones[1].cards[g.field(0, 'Hydra')].counters['+1/+1']).toBe(2);
  g.play('Raise', g.find(0, 'Bear', 'graveyard')[0]);
  expect(g.field(0, 'Bear')).toBeTruthy();
});

it('a commander from the command zone', () => {
  const g = table({ commander: 'Boss' }).play('Boss', undefined, 'command');
  expect(g.field(0, 'Boss')).toBeTruthy();
});

it('a token, its picture put on later, and a token copy of a card', () => {
  const g = table({ hand: ['Muster', 'Twin'], battlefield: ['Bear'] }).play('Muster');
  const token = g.t.players[0].zones.battlefield.find((i) => g.t.cards[i].isToken)!;
  g.engine.handle(0, { kind: 'events', events: [{ type: 'token_art', seat: 0, defId: g.t.cards[token].defId, imageNormal: pic('soldier'), imageSmall: pic('soldier', 'small') }] });
  expect(g.phones[2].defs[g.t.cards[token].defId].imageSmall).toBe(pic('soldier', 'small'));
  g.play('Twin', g.field(0, 'Bear'));
  expect(g.find(0, 'Bear')).toHaveLength(2);
});

it('the back face of a double-faced card', () => {
  const g = table({ battlefield: ['Turner'] });
  const t = g.field(0, 'Turner');
  g.byHand({ type: 'transform', seat: 0, iid: t });
  expect(g.phones[1].cards[t].faceIndex).toBe(1);
  expect(g.phones[1].defs[g.phones[1].cards[t].defId].faces![1].imageSmall).toBe(pic('Turned', 'small'));
});

it('face down it stays a secret, and turned up it is there for all', () => {
  const g = table({ battlefield: ['Bear'] });
  const b = g.field(0, 'Bear');
  g.byHand({ type: 'flip', seat: 0, iid: b, faceDown: true });
  expect(g.phones[1].cards[b].defId).toBe(HIDDEN_DEF_ID);
  g.byHand({ type: 'flip', seat: 0, iid: b, faceDown: false });
  expect(g.phones[1].defs[g.phones[1].cards[b].defId].name).toBe('Bear');
});
