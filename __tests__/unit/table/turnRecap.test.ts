/** What the others did since your last turn (turnRecap.ts): all of it, in short, and nothing this phone may not know. */
import i18n from '@/constants/i18n';
import { noteTurn, recapOf, type TurnNote } from '@/components/table/turnRecap';
import type { TableState } from '@/game';
import { viewFor } from '@/game/view';
import { LiveTable, type CardSpec } from '../rules/liveTable';

afterEach(() => i18n.changeLanguage('en'));

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''], Bolt: ['Instant', 'Bolt deals 3 damage to any target.'],
  Bear: ['Creature — Bear', '', ['2', '2']], Elf: ['Creature — Elf', '', ['1', '1']],
};
/** Plays a story of states through the notes, as the phone sees them go by. */
class Phone {
  notes: TurnNote[] = [];
  constructor(public t: TableState) {}
  to(next: Partial<TableState>) { const n = { ...this.t, seq: this.t.seq + 1, ...next } as TableState; this.notes = noteTurn(this.notes, this.t, n); this.t = n; return this; }
  see(n: TableState) { this.notes = noteTurn(this.notes, this.t, n); this.t = n; return this; }
  turn(seat: number) { return this.to({ turn: this.t.turn + 1, activeSeat: seat, step: 'untap' }); }
  /** A card from this seat's library onto its battlefield. */
  enters(seat: number, name: string, over: object = {}) {
    const p = this.t.players[seat];
    const iid = [...p.zones.hand, ...p.zones.library].find((x) => this.t.defs[this.t.cards[x].defId].name === name)!;
    const players = this.t.players.map((q, i) => (i === seat ? { ...q, zones: { ...q.zones, hand: q.zones.hand.filter((x) => x !== iid), library: q.zones.library.filter((x) => x !== iid), battlefield: [...q.zones.battlefield, iid] } } : q));
    return this.to({ players, cards: { ...this.t.cards, [iid]: { ...this.t.cards[iid], controller: seat, ...over } } });
  }
  life(n: number) { return this.to({ players: this.t.players.map((p, i) => (i ? p : { ...p, life: n })) }); }
  /** Something of this seat's off the table. */
  leaves(seat: number) { return this.to({ players: this.t.players.map((p, i) => (i === seat ? { ...p, zones: { ...p.zones, battlefield: p.zones.battlefield.slice(1) } } : p)) }); }
  get words() { const r = recapOf(this.t, this.notes); return r && [r.title, r.detail]; }
}
const table = (seats = 2) => {
  const g = new LiveTable(CARDS, Array.from({ length: seats }, () => ['Bear', 'Elf'])).act({ kind: 'start' });
  return { g, phone: new Phone(g.t) };
};

it('tells the whole turn, what changed for you first', () => {
  const { phone } = table();
  phone.enters(0, 'Forest').turn(1).enters(1, 'Forest').enters(1, 'Elf').leaves(0).life(37).turn(0);
  expect(phone.words).toEqual(['What Ana did', 'Your life 40 → 37 · you no longer have Forest · land: Forest · onto the table: Elf']);
  expect(recapOf(phone.t, phone.notes)!.from).toBe(phone.t.turn - 1);
});

it('names spells as they are cast, not only what stays on the table, and once', () => {
  const g = new LiveTable(CARDS, [[], ['Bolt', 'Forest']]);
  g.t = { ...g.t, activeSeat: 0 };
  g.act({ kind: 'start' });
  const phone = new Phone(g.t).turn(1);
  // Cast and resolved between two states: the stack's history has it.
  const base = phone.t;
  const rules = base.rules as unknown as { stack: { history: unknown[]; items: unknown[] } };
  const bolt = { id: 'i1', kind: 'spell', controller: 1, text: 'Bolt', targets: {}, source: { iid: g.hand('Bolt', 1), name: 'Bolt' }, effects: [] };
  phone.to({ rules: { ...rules, stack: { ...rules.stack, items: [bolt] } } as never });
  phone.to({ rules: { ...rules, stack: { ...rules.stack, items: [], history: [{ item: bolt, outcome: 'resolved', by: 'engine' }] } } as never });
  phone.turn(0);
  expect(phone.words).toEqual(['What Ana did', 'Cast Bolt']);
});

it('an attack on you is said; a turn with nothing in it says so', async () => {
  const { phone } = table();
  phone.turn(1);
  const rules = phone.t.rules as unknown as { overlay: object };
  phone.to({ rules: { ...rules, overlay: { ...rules.overlay, combat: { attackingSeat: 1, attackers: [{ iid: 'x', defender: 0, blockedBy: [], blocked: false }], blockers: {}, struckFirst: [], damageSteps: 0 } } } as never });
  phone.life(35).to({ rules: rules as never }).turn(0);
  expect(phone.words).toEqual(['What Ana did', 'Attacked you · your life 40 → 35']);
  await i18n.changeLanguage('es');
  expect(phone.words).toEqual(['Lo que hizo Ana', 'Te atacó · tu vida 40 → 35']);
  await i18n.changeLanguage('en');
  // A turn in which nothing was played and nothing happened to me has no recap at all.
  expect(table().phone.turn(1).turn(0).words).toBeNull();
});

it('several players: each one by name, since your last turn; your next turn starts it afresh', () => {
  const { phone } = table(4);
  phone.turn(1).enters(1, 'Forest').turn(2).enters(2, 'Bear').enters(2, 'Forest').enters(2, 'Elf').life(38).turn(3).turn(0);
  const [, ana, beto, caro] = phone.t.players.map((p) => p.name);
  expect(phone.words).toEqual(['Since your last turn', `Your life 40 → 38 · ${ana}: Forest · ${beto}: Bear, Forest and 1 more · ${caro}: played nothing`]);
  // My own turn adds nothing to it, and the round after has only its own.
  const before = phone.words;
  expect(phone.enters(0, 'Bear').words).toEqual(before);
  phone.turn(1).turn(2).turn(3).turn(0);
  expect(phone.words).toBeNull();
  // One of them did something: the others are still named as having played nothing.
  phone.turn(1).enters(1, 'Forest').turn(2).turn(3).turn(0);
  expect(phone.words![1]).toBe(`${ana}: Forest · ${beto}, ${caro}: played nothing`);
});

it('a turn this phone did not see from its start has no recap: half of one reads like all of it', () => {
  const g = new LiveTable(CARDS, [[], []]).act({ kind: 'start' });
  const joined = new Phone({ ...g.t, activeSeat: 1, turn: 2 }).enters(1, 'Forest').turn(0);
  expect(joined.words).toBeNull();
  const jumped = table(4).phone.turn(1).enters(1, 'Forest');
  jumped.to({ turn: jumped.t.turn + 2, activeSeat: 3 }).turn(0);
  expect(jumped.words).toBeNull();
});

it('undone, it is not told', () => {
  const { phone } = table();
  phone.turn(1);
  const start = phone.t;
  phone.enters(1, 'Bear').life(30).see(start);
  phone.enters(1, 'Forest').turn(0);
  expect(phone.words).toEqual(['What Ana did', 'Land: Forest']);
});

it('a face-down card is never named, also when this phone holds the whole game', () => {
  const { phone } = table();
  phone.turn(1).enters(1, 'Bear', { faceDown: true });
  expect(Object.values(phone.t.cards).some((c) => c.faceDown)).toBe(true);
  phone.see(viewFor(phone.t, 0)).turn(0);
  expect(phone.words).toEqual(['What Ana did', 'Onto the table: a face-down card']);
  const whole = table().phone.turn(1).enters(1, 'Bear', { faceDown: true }).turn(0);
  expect(whole.words![1]).not.toContain('Bear');
});
