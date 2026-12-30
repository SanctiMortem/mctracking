/**
 * PREVIEW ONLY, never merged. A local 4-seat Commander table with the rules engine on, driven to chosen combat moments
 * without a server: TableEngine + the server's rules plug, exactly what the table server runs. Seat 0 is this phone.
 */
import { fixedRolls } from '@/game/actions';
import { apply } from '@/game/core';
import { TableEngine } from '@/game/engine';
import type { CardDef, SeatId, TableDeck, TableState } from '@/game/types';
import { buildCatalog, type TableCatalog } from '@/rules/engine/catalog';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { rulesPlug } from '@/rules/engine/server';
import type { Question } from '@/rules/stack/resolve';
import CARDS from './cards.json';
import RECORDS from './records.json';

type Raw = { typeLine: string; manaCost: string | null; power: string | null; toughness: string | null; text: string; colors: string[]; small: string | null; normal: string | null };
const raw = CARDS as Record<string, Raw>;
export const NAMES = ['Gabo', 'Ana', 'Beto', 'Caro'];
export const ART = { on: true };

function defOf(name: string): CardDef {
  const c = raw[name];
  if (!c) throw new Error(`No card ${name} in preview/cards.json`);
  const mv = [...(c.manaCost ?? '').matchAll(/\{([^}]+)\}/g)].reduce((n, [, s]) => n + (/^\d+$/.test(s) ? Number(s) : 1), 0);
  const token = /^Token/.test(c.typeLine);
  return { id: `${token ? 'token:' : 't:'}${name}`, name, typeLine: c.typeLine, oracleText: c.text, imageNormal: ART.on ? c.normal : null, imageSmall: ART.on ? c.small : null, faces: null, manaCost: c.manaCost, manaValue: mv, power: c.power, toughness: c.toughness, oracleId: (c as { oracleId?: string }).oracleId ?? null, colors: c.colors, ...((c as { loyalty?: string }).loyalty ? { loyalty: (c as { loyalty?: string }).loyalty } : {}) };
}

/** The pay sheet's states: one Phyrexian symbol, none of the mana left, two of the same, a free cast by a card, convoke, a price in life. */
const PAY: Record<string, { field: string[]; hand: string[]; tapped?: boolean }> = {
  pay1: { field: ['Centaur Courser', 'Serra Angel', 'Swamp', 'Swamp', 'Forest', 'Forest'], hand: ['Vault Skirge'] },
  pay1f: { field: ['Centaur Courser', 'Serra Angel', 'Forest', 'Forest'], hand: ['Vault Skirge'] },
  pay1n: { field: ['Centaur Courser', 'Serra Angel', 'Forest', 'Forest'], hand: ['Mutagenic Growth'], tapped: true },
  pay2: { field: ['Centaur Courser', 'Serra Angel', 'Swamp', 'Swamp', 'Swamp', 'Forest'], hand: ['Dismember'] },
  pay2n: { field: ['Goblin Electromancer', 'Centaur Courser', 'Serra Angel', 'Swamp', 'Swamp'], hand: ['Dismember'], tapped: true },
  pay4: { field: ['Centaur Courser', 'Serra Angel', 'Swamp', 'Swamp'], hand: ['Snuff Out'], tapped: true },
  payfree: { field: ['Dracogenesis', 'Centaur Courser', 'Serra Angel', 'Mountain', 'Mountain'], hand: ['Shivan Dragon'] },
  payfree6: { field: ['Dracogenesis', 'Centaur Courser', 'Serra Angel', ...Array<string>(6).fill('Mountain')], hand: ['Shivan Dragon'] },
  payconv1: { field: ['Centaur Courser', 'Serra Angel', 'Forest'], hand: ['Pause for Reflection'] },
  payconv0: { field: ['Serra Angel', 'Plains'], hand: ['Ledev Guardian'] },
  payconv: { field: ['Centaur Courser', 'Serra Angel', 'Savannah Lions', 'Youthful Knight', 'Grizzly Bears', 'Plains', 'Plains'], hand: ['Ledev Guardian'], tapped: true },
  payconv2: { field: ['Centaur Courser', 'Serra Angel', 'Savannah Lions', 'Youthful Knight', 'Grizzly Bears', 'Plains', 'Plains'], hand: ['Ledev Guardian'] },
};
interface SeatSpec { field: string[]; tokens: [string, number][]; hand: string[] }
const SEATS: SeatSpec[] = [
  { field: ['Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw', 'Youthful Knight', 'Typhoid Rats', 'Grizzly Bears', 'Centaur Courser', 'Giant Spider', 'Savannah Lions', 'Sol Ring', 'Plains', 'Plains', 'Plains', 'Forest', 'Forest', 'Forest'], tokens: [['Soldier', 4]], hand: ['Giant Growth', 'Lightning Bolt', 'Craw Wurm', 'Forest'] },
  { field: ['Wind Drake', 'Boggart Brute', 'Colossal Dreadmaw', 'Youthful Knight', 'Typhoid Rats', 'Hill Giant', 'Craw Wurm', 'Vampire Nighthawk', 'Sol Ring', 'Swamp', 'Swamp', 'Swamp', 'Mountain', 'Mountain'], tokens: [['Goblin', 5]], hand: ['Lightning Bolt', 'Mountain'] },
  { field: ['Serra Angel', 'Alaborn Grenadier', 'Savannah Lions', 'Giant Spider', 'Centaur Courser', 'Grizzly Bears', 'Craw Wurm', 'Colossal Dreadmaw', 'Sol Ring', 'Forest', 'Forest', 'Forest', 'Plains', 'Plains'], tokens: [['Saproling', 4]], hand: ['Giant Growth', 'Forest'] },
  { field: ['Wind Drake', 'Hill Giant', 'Vampire Nighthawk', 'Typhoid Rats', 'Boggart Brute', 'Serra Angel', 'Youthful Knight', 'Savannah Lions', 'Sol Ring', 'Island', 'Island', 'Island', 'Swamp', 'Swamp'], tokens: [['Soldier', 4]], hand: ['Cancel', 'Island'] },
];

/** Nobody holds anything to answer with: only cards for a main phase; or ('empty') no cards at all, the only way the engine passes after blocks. */
const QUIET = [['Craw Wurm', 'Forest'], ['Mountain'], ['Forest'], ['Island']];

export class CombatGame {
  engine: TableEngine;
  catalog: TableCatalog;
  heard = new Set<() => void>();

  constructor(active: SeatId, quiet: false | 'cards' | 'empty' = false, big: boolean | 'wurm' | 'few' | 'ten' | 'eight' | 'crowd' | 'goblins' | 'grown' | 'late' | 'recon' | 'maze0' | 'maze1' | 'lone' | 'mana' | 'thirteen' | 'srm' | 'show' | 'numbers' | 'hl' | 'hlland' | 'menus' | 'unearth' | 'bolt' | 'mix' | 'three' | 'nil' | 'sr' | 'srlong' | `pile${number}` | 'hurt5' | 'walker' | 'clasm5' | 'clasm6' | 'strikes' | `pay${string}` = false) {
    const SPECS = quiet ? SEATS.map((s, i) => ({ ...s, hand: quiet === 'empty' ? [] : QUIET[i] })) : [...SEATS];
    if (big === 'few') SPECS.forEach((x, i) => { const at = x.field.indexOf('Sol Ring'); SPECS[i] = { ...x, field: [...x.field.slice(0, 5), ...x.field.slice(at)] }; });
    if (big === 'ten' || big === 'eight') SPECS[3] = { ...SPECS[3], tokens: [], field: [...(big === 'ten' ? ['Centaur Courser', 'Giant Spider'] : []), ...SPECS[3].field] };
    if (big === 'crowd') SPECS[3] = { ...SPECS[3], field: [...Array(60).fill('Grizzly Bears'), ...SPECS[3].field] };
    const extra = { recon: [0, 'Reconnaissance'], maze0: [0, 'Maze of Ith'], maze1: [1, 'Maze of Ith'] }[String(big)] as [number, string] | undefined;
    if (extra) SPECS[extra[0]] = { ...SPECS[extra[0]], field: [extra[1], ...SPECS[extra[0]].field] };
    if (big === 'late') SPECS[0] = { ...SPECS[0], field: ['Wall of Wood', ...SPECS[0].field] };
    if (big === 'mana') SPECS[0] = { ...SPECS[0], field: ['Selesnya Signet', "Seer's Lantern", ...SPECS[0].field, 'Swamp'] };
    if (big === 'thirteen') SPECS[0] = { ...SPECS[0], field: ['Hill Giant', 'Wind Drake', 'Vampire Nighthawk', 'Alaborn Grenadier', ...SPECS[0].field] };
    if (big === 'show') SPECS[1] = { ...SPECS[1], field: [...SPECS[1].field, 'Forest', 'Island', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'], hand: ['Murder', 'Unsummon', 'Prey Upon', 'Diabolic Edict', 'Murder', 'Lightning Strike'] };
    if (big === 'numbers') for (const i of [0, 2]) SPECS[i] = { ...SPECS[i], tokens: i ? [] : SPECS[i].tokens, field: ['Centaur Courser', 'Hill Giant', 'Grizzly Bears', 'Giant Spider', 'Serra Angel', 'Boggart Brute', 'Colossal Dreadmaw', 'Mountain', 'Mountain', 'Mountain', 'Swamp', 'Swamp'], hand: ['Shock', 'Shock', 'Shock', 'Nameless Inversion'] };
    if (big === 'hl' || big === 'hlland') {
      SPECS[1] = { ...SPECS[1], field: [...SPECS[1].field, 'Grizzly Bears', 'Forest', 'Island', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp'], hand: ['Murder', 'Murder', 'Unsummon', 'Prey Upon', 'Shock', 'Lightning Strike', 'Grizzly Bears', 'Mountain'] };
      SPECS[0] = { ...SPECS[0], field: [...SPECS[0].field, 'Mountain'], hand: ['Craw Wurm', 'Forest', 'Shock'] };
      if (big === 'hlland') SPECS[1] = { ...SPECS[1], field: [...SPECS[1].field, 'Island'], hand: ['Boomerang', ...SPECS[1].hand] };
    }
    // (The show redesign: every spell of the contract's cases in Ana's hand, a Murder each for Beto and Caro, a Shock for him.)
    if (big === 'sr' || big === 'srlong' || big === 'srm') {
      SPECS[1] = { ...SPECS[1], field: [...SPECS[1].field, 'Grizzly Bears', 'Prodigal Pyromancer', 'Forest', 'Island', 'Island', 'Swamp', 'Swamp', 'Plains', 'Plains', 'Plains', 'Plains'], hand: ['Murder', 'Unsummon', 'Shock', 'Lightning Strike', 'Giant Growth', 'Pressure Point', 'Swords to Plowshares', 'Wrath of God', 'Perilous Voyage', 'Grizzly Bears'] };
      if (big === 'srm') SPECS[1].hand = SPECS[1].hand.map((n) => ({ 'Pressure Point': 'Last Gasp', 'Perilous Voyage': 'Fleeting Distraction' })[n] ?? n);
      for (const i of [2, 3]) SPECS[i] = { ...SPECS[i], field: [...SPECS[i].field, 'Swamp', 'Swamp', 'Swamp'], hand: ['Murder', ...SPECS[i].hand] };
      SPECS[0] = { ...SPECS[0], field: [...(big === 'srlong' ? ['Skithiryx, the Blight Dragon'] : []), ...SPECS[0].field, 'Mountain'], hand: ['Shock', 'Craw Wurm', 'Forest'] };
    }
    if (big === 'menus') { SPECS.length = 3; SPECS[0] = { ...SPECS[0], field: ['Prodigal Pyromancer', 'Holy Strength', 'Grizzly Bears', 'Serra Angel', 'Centaur Courser', 'Sol Ring', 'Plains', 'Plains', 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest'], tokens: [['Treasure', 4]], hand: ['Giant Growth', 'Lightning Bolt', 'Craw Wurm', 'Forest', 'Shock'] }; }
    if (big === 'unearth') { SPECS.length = 3; SPECS[0] = { ...SPECS[0], field: ['Dregscape Zombie', 'Grizzly Bears', 'Serra Angel', 'Centaur Courser', 'Sol Ring', 'Plains', 'Plains', 'Swamp', 'Forest', 'Forest'], tokens: [], hand: ['Giant Growth', 'Craw Wurm', 'Forest'] }; }
    if (big === 'bolt') SPECS[0] = { ...SPECS[0], field: ['Centaur Courser', 'Serra Angel', 'Mountain', 'Mountain', 'Mountain', 'Mountain'], tokens: [], hand: ['Lightning Bolt', 'Craw Wurm', 'Forest'] };
    if (big === 'mix') SPECS[0] = { ...SPECS[0], field: ['Centaur Courser', 'Serra Angel', 'Mountain', 'Mountain', 'Forest', 'Forest'], tokens: [], hand: ['Rip-Clan Crasher', 'Craw Wurm', 'Forest'] };
    // (The pay sheet: his board and his hand for each state of it. ALL is every other card he has there.)
    const pay = typeof big === 'string' ? PAY[big] : undefined;
    if (pay) SPECS[0] = { field: pay.field, tokens: [], hand: [...pay.hand, 'Craw Wurm', 'Forest'] };
    // (Damage divided over a pile: so many identical 2/2 tokens of Ana's, and a 6/4 of his without trample.)
    if (typeof big === 'string' && big.startsWith('pile')) { SPECS[1] = { ...SPECS[1], tokens: [['Zombie', +big.slice(4)]] }; SPECS[0] = { ...SPECS[0], field: ['Craw Wurm', ...SPECS[0].field] }; }
    // (The arrows: a planeswalker of Ana's; five or six creatures on the whole table and a Pyroclasm in her hand; creatures grown for two strikes.)
    if (big === 'walker') SPECS[1] = { ...SPECS[1], field: ['Jace Beleren', ...SPECS[1].field] };
    if (big === 'clasm5' || big === 'clasm6') {
      const few = [['Centaur Courser', 'Serra Angel'], ['Hill Giant', 'Grizzly Bears'], ['Giant Spider'], big === 'clasm6' ? ['Wind Drake'] : []];
      SPECS.forEach((x, i) => { SPECS[i] = { ...x, tokens: [], field: [...few[i], ...x.field.slice(x.field.indexOf('Sol Ring'))] }; });
      SPECS[1] = { ...SPECS[1], hand: ['Pyroclasm', 'Mountain'] };
    }
    // (A pile of five on his board and on Ana's, for the first of each to be hurt.)
    if (big === 'hurt5') for (const i of [0, 1]) SPECS[i] = { ...SPECS[i], tokens: [['Zombie', 5]] };
    if (big === 'three') SPECS[0] = { ...SPECS[0], tokens: [['Soldier', 3]] };
    if (big === 'lone') SPECS[0] = { ...SPECS[0], tokens: [['Soldier', 1]] };
    if (big === 'goblins') SPECS[0] = { ...SPECS[0], tokens: [['Goblin', 12]] };
    if (big === 'wurm') SPECS[1] = { ...SPECS[1], field: [...SPECS[1].field, 'Sandwurm Convergence'] };
    if (big === true) SPECS[0] = { ...SPECS[0], hand: [...SPECS[0].hand, 'Austere Command'] };
    const decks: TableDeck[] = SPECS.map((s, i) => {
      const count = new Map<string, number>();
      for (const n of [...s.field, ...s.hand, ...Array(20).fill('Forest')]) count.set(n, (count.get(n) ?? 0) + 1);
      return { deckId: `d${i}`, name: `${NAMES[i]}'s deck`, commanders: [], library: [...count].map(([n, quantity]) => ({ def: defOf(n), quantity })) };
    });
    const tokens = SPECS.map((s) => s.tokens.map(([n]) => defOf(n)));
    this.catalog = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.library.map((l) => l.def), ...tokens[seat]] })), RECORDS as unknown as Parameters<typeof buildCatalog>[1]);
    let k = 7;
    const rng = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
    const plug = rulesPlug(this.catalog, fixedRolls(20, 1, 1, 1));
    const made = TableEngine.create(decks.map((deck, i) => ({ name: big === 'srlong' && i === 1 ? 'Maximiliano' : NAMES[i], deck })), rng, plug);
    let t = made.state;
    SPECS.forEach((s, seat) => {
      const lib = [...t.players[seat].zones.library];
      const take = (n: string) => lib.splice(lib.findIndex((iid) => t.defs[t.cards[iid].defId].name === n), 1)[0];
      t = apply(t, { type: 'move', seat, iids: s.hand.map(take), to: 'hand' });
      t = apply(t, { type: 'move', seat, iids: s.field.map(take), to: 'battlefield' });
      for (const [n, count] of s.tokens) t = apply(t, { type: 'token_create', seat, def: defOf(n), count });
    });
    if (big === true) t = apply(t, { type: 'flip', seat: 1, iid: t.players[1].zones.battlefield.find((i) => t.defs[t.cards[i].defId].name === 'Vampire Nighthawk')!, faceDown: true });
    // Everything has been there since an earlier turn (nothing is summoning sick).
    t = { ...t, phase: 'playing', turn: 5 + active, activeSeat: active, players: t.players.map((p, i) => ({ ...p, kept: true, life: [31, 36, 28, 40][i] })) };
    if (pay) t = { ...t, players: t.players.map((p, i) => (i ? p : { ...p, life: 40 })), cards: Object.fromEntries(Object.entries(t.cards).map(([i, c]) => [i, pay.tapped && t.players[0].zones.battlefield.includes(i) && /Land/.test(t.defs[c.defId].typeLine) ? { ...c, tapped: true } : c])) };
    if (big === 'nil') { const cards = { ...t.cards }; for (const i of t.players[0].zones.battlefield) if (/Creature/.test(t.defs[t.cards[i].defId].typeLine)) cards[i] = { ...cards[i], tapped: true }; t = { ...t, cards }; }
    if (big === 'wurm') { const rat = t.players[0].zones.battlefield.find((i) => t.defs[t.cards[i].defId].name === 'Typhoid Rats')!; t = { ...t, cards: { ...t.cards, [rat]: { ...t.cards[rat], tapped: true } } }; }
    // (His Dreadmaw 14/14 and his Knight 5/4, by counters.)
    if (big === 'walker') t = apply(t, { type: 'counter', seat: 1, iid: t.players[1].zones.battlefield.find((i) => t.defs[t.cards[i].defId].name === 'Jace Beleren')!, kind: 'loyalty', delta: 3 });
    if (big === 'grown' || big === 'strikes') { const cards = { ...t.cards }; for (const i of t.players[0].zones.battlefield) { const n = { 'Colossal Dreadmaw': 8, 'Youthful Knight': 3, 'Typhoid Rats': 2 }[t.defs[t.cards[i].defId].name]; if (n) cards[i] = { ...cards[i], counters: { '+1/+1': n } }; } t = { ...t, cards }; }
    // (Numbers: a -1/-1 counter on the Giant, a +1/+1 on the Bears and the Angel, an indestructible counter on the Brute.)
    if (big === 'numbers') { const cards = { ...t.cards }; for (const s of [0, 2]) for (const i of t.players[s].zones.battlefield) { const n = ({ 'Hill Giant': { '-1/-1': 1 }, 'Grizzly Bears': { '+1/+1': 1 }, 'Serra Angel': { '+1/+1': 1 }, 'Boggart Brute': { indestructible: 1 } } as Record<string, Record<string, number>>)[t.defs[t.cards[i].defId].name]; if (n) cards[i] = { ...cards[i], counters: n }; } t = { ...t, cards }; }
    // (Told apart by their counters, or they would lie in one pile.)
    if (big === 'crowd') { const cards = { ...t.cards }; t.players[3].zones.battlefield.filter((i) => t.defs[t.cards[i].defId].name === 'Grizzly Bears').forEach((i, n) => { cards[i] = { ...cards[i], counters: { charge: n + 1 } }; }); t = { ...t, cards }; }
    if (big === 'menus') { const at = (n: string) => t.players[0].zones.battlefield.find((i) => t.defs[t.cards[i].defId].name === n)!, py = at('Prodigal Pyromancer');
      t = apply(t, { type: 'counter', seat: 0, iid: py, kind: '+1/+1', delta: 2 }); t = apply(t, { type: 'attach', seat: 0, iid: at('Holy Strength'), to: py }); t = apply(t, { type: 'flip', seat: 0, iid: at('Grizzly Bears'), faceDown: true }); }
    if (big === 'unearth') t = apply(t, { type: 'move', seat: 0, iids: t.players[0].zones.battlefield.filter((i) => t.defs[t.cards[i].defId].name === 'Dregscape Zombie'), to: 'graveyard' });
    this.engine = new TableEngine({ initial: t, log: [], seats: made.seats }, rng, plug);
    this.act(0, { kind: 'start', flow: 'auto' });
  }

  get t(): TableState { return this.engine.state; }
  get snap(): RulesSnapshot { return this.t.rules as unknown as RulesSnapshot; }
  get question(): Question | undefined { const p = this.snap.pending; return p ? this.snap.private[String(p.seat)]?.question : undefined; }
  refusal(seat: SeatId, action: RulesAction): string | null {
    const { messages } = this.engine.handle(seat, { kind: 'rules', action });
    const no = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
    this.heard.forEach((f) => f());
    return no ? no.reason : null;
  }
  act(seat: SeatId, action: RulesAction) { const no = this.refusal(seat, action); if (no) throw new Error(no); return this; }
  field(seat: SeatId, name: string) { return this.t.players[seat].zones.battlefield.filter((i) => this.t.defs[this.t.cards[i].defId]?.name === name); }

  /** Where the game stands, in a line (to see why a moment was not reached). */
  get where() { const p = this.snap.pending; return `turn ${this.t.turn} seat ${this.t.activeSeat} ${this.t.step}; priority ${this.snap.stack.priority}; asked ${p ? `${p.seat} ${p.kind} "${p.text}"` : 'nobody'}; attackers ${this.snap.overlay.combat?.attackers.length ?? 'none'}; life ${this.t.players.map((x) => x.life).join('/')}`; }

  /** Everybody goes on (passes, other seats don't block) until `done`; stops there or throws. */
  until(done: () => boolean, answer: () => unknown = () => (this.question?.kind === 'choose_objects' && !this.question.min ? [] : defaultAnswer(this.question!))) {
    for (let i = 0; i < 40; i++) {
      if (done()) return this;
      const q = this.snap.pending;
      if (q) this.act(q.seat, { kind: 'answer', seat: q.seat, answer: answer() } as RulesAction);
      else if (this.snap.stack.priority !== null) this.act(this.snap.stack.priority, { kind: 'pass', seat: this.snap.stack.priority });
      else break;
    }
    if (done()) return this;
    throw new Error(`Not reached: ${this.where}`);
  }
  /** Ana's blocks, answered as her phone would: which creatures block, then "X blocks which attacker?" for each. True when all is said. */
  anaBlocks(pairs: [string, string][]) {
    const name = (i: string) => this.t.defs[this.t.cards[i].defId].name;
    const left = [...pairs]; let said = false;
    for (let i = 0; i < 20 && this.asked(1); i++) {
      const q = this.question as { kind: string; options?: string[]; text: string };
      if (q.kind === 'choose_objects' && !said) { said = true; this.act(1, { kind: 'answer', seat: 1, answer: pairs.map((p) => p[0]) } as RulesAction); }
      else if (q.kind === 'choose_option' && /blocks which attacker/.test(q.text)) {
        const k = Math.max(0, left.findIndex((p) => q.text.includes(`: ${name(p[0])} blocks`))), [[, to]] = left.splice(k, 1);
        this.act(1, { kind: 'answer', seat: 1, answer: (q.options ?? []).findIndex((o) => o.startsWith(name(to))) } as RulesAction);
      } else if (q.kind === 'divide') { const d = q as unknown as { parts: { id: string; label: string }[] }; const n = q.text.match(/Ana: \d+ (\w+)/)?.[1]; this.act(1, { kind: 'answer', seat: 1, answer: d.parts.map((x) => pairs.filter((p) => name(p[0]) === n && (p[1] === x.id || x.label.startsWith(name(p[1])))).length) } as RulesAction);
      } else throw new Error(`Ana is asked something else: ${q.kind} ${q.text}`);
    }
    return this;
  }
  /** Austere Command is cast with its two longest modes, all six lands paying (script): it waits on the stack. */
  castBig() {
    const iid = this.t.players[0].zones.hand.find((i) => this.t.defs[this.t.cards[i].defId].name === 'Austere Command')!;
    this.act(0, { kind: 'cast', seat: 0, iid, modes: [2, 3], pay: { sources: [...this.field(0, 'Plains'), ...this.field(0, 'Forest')].map((l) => ({ iid: l, index: 0 })) } } as RulesAction);
    return this;
  }
  /** Ana casts it, her lands paying; what it is aimed at by name, [seat, card] (or a seat alone), in the order she is asked. What she was asked, for the log. */
  anaCasts(name: string, lands: string[], at: ([SeatId, string] | SeatId)[]) {
    const iid = this.t.players[1].zones.hand.find((i) => this.t.defs[this.t.cards[i].defId].name === name)!, used = new Set<string>(), said: string[] = [];
    this.act(1, { kind: 'cast', seat: 1, iid, pay: { sources: lands.map((l) => { const x = this.field(1, l).find((i) => !this.t.cards[i].tapped && !used.has(i))!; used.add(x); return { iid: x, index: 0 }; }) } } as RulesAction);
    for (let i = 0; i < 6 && this.snap.pending?.seat === 1; i++) {
      const q = this.question as unknown as { kind: string; text: string; options?: string[]; among?: string[] }, a = at.shift()!;
      said.push(`${q.kind} "${q.text}" ${JSON.stringify(q.options ?? q.among ?? Object.keys(q)).slice(0, 160)}`);
      const id = typeof a === 'number' ? `p${a}` : this.field(a[0], a[1])[0];
      this.act(1, { kind: 'answer', seat: 1, answer: q.kind === 'choose_option' ? q.options!.findIndex((o) => o.startsWith(typeof a === 'number' ? NAMES[a] : a[1])) : [id] } as RulesAction);
    }
    return said;
  }
  /** Any seat that has priority casts it (or uses that creature's ability), aimed by name; nobody passes. */
  puts(seat: SeatId, name: string, lands: string[], at: ([SeatId, string] | SeatId)[], ability = false) {
    const from = this.t.players[seat].zones[ability ? 'battlefield' : 'hand'], iid = from.find((i) => this.t.defs[this.t.cards[i].defId].name === name)!, used = new Set<string>(), said: string[] = [], to = [...at];
    const pay = { sources: lands.map((l) => { const x = this.field(seat, l).find((i) => !this.t.cards[i].tapped && !used.has(i))!; used.add(x); return { iid: x, index: 0 }; }) };
    this.act(seat, (ability ? { kind: 'activate', seat, iid, index: 0, pay } : { kind: 'cast', seat, iid, pay }) as RulesAction);
    for (let i = 0; i < 6 && this.snap.pending?.seat === seat; i++) {
      const q = this.question as unknown as { kind: string; text: string; options?: string[] }, a = to.shift()!;
      said.push(`${q.kind} "${q.text}"`);
      this.act(seat, { kind: 'answer', seat, answer: q.kind === 'choose_option' ? q.options!.findIndex((o) => o.startsWith(typeof a === 'number' ? NAMES[a] : a[1])) : [typeof a === 'number' ? `p${a}` : this.field(a[0], a[1])[0]] } as RulesAction);
    }
    return said;
  }
  /** He or anybody casts it at one creature, a land of each name paying, and it resolves. */
  casts(seat: SeatId, name: string, lands: string[], at: [SeatId, string]) {
    const iid = this.t.players[seat].zones.hand.find((i) => this.t.defs[this.t.cards[i].defId].name === name)!, used = new Set<string>();
    this.act(seat, { kind: 'cast', seat, iid, pay: { sources: lands.map((l) => { const x = this.field(seat, l).find((i) => !this.t.cards[i].tapped && !used.has(i))!; used.add(x); return { iid: x, index: 0 }; }) } } as RulesAction);
    for (let i = 0; i < 4 && this.snap.pending?.seat === seat; i++) this.act(seat, { kind: 'answer', seat, answer: [this.field(at[0], at[1])[0]] } as RulesAction);
    return this.until(() => !this.snap.pending && !this.snap.stack.items.length && this.snap.stack.priority === 0);
  }
  /** His Zombie back from the graveyard with unearth, the Swamp paying: exiled at the next end step, which is what is "coming up". */
  unearths() {
    const iid = this.t.players[0].zones.graveyard.find((i) => this.t.defs[this.t.cards[i].defId].name === 'Dregscape Zombie')!;
    for (let index = 0; index < 4; index++) if (!this.refusal(0, { kind: 'activate', seat: 0, iid, index, pay: { sources: [{ iid: this.field(0, 'Swamp')[0], index: 0 }] } } as RulesAction)) break;
    return this.until(() => !this.snap.pending && !this.snap.stack.items.length && this.snap.stack.priority === 0);
  }
  /** By name, for the script: [blocker, attacker]. */
  anaBlocksBy(names: [string, string][]) { return this.anaBlocks(names.map(([b, a]) => [this.field(1, b)[0], this.field(0, a)[0]])); }
  /** Ana's attack, answered as her phone would while she is asked: [creature, whom]; the nth of that name each time. */
  anaAttacksBy(list: [string, SeatId][]) {
    const used = new Map<string, number>(), who = list.map(([n]) => { const k = used.get(n) ?? 0; used.set(n, k + 1); return this.field(1, n)[k]; });
    this.act(1, { kind: 'answer', seat: 1, answer: who } as RulesAction);
    for (let i = 0; i < 20 && this.asked(1); i++) this.anaWhom(list);
    return this;
  }
  /** The same, one answer at each call (a round trip between them). */
  anaNext(list: [string, SeatId][]) {
    if (this.question?.kind !== 'choose_objects') return this.anaWhom(list);
    return this.act(1, { kind: 'answer', seat: 1, answer: list.map(([n]) => this.field(1, n)[0]) } as RulesAction);
  }
  private anaWhom(list: [string, SeatId][]) {
    {
      const q = this.question as { kind: string; options?: string[]; text: string }, k = list.findIndex(([n], j) => q.text.includes(n) && !this.done.has(`${this.t.turn}:${j}`));
      const split = (q.options ?? []).indexOf('Split them up'); if (split >= 0) { this.act(1, { kind: 'answer', seat: 1, answer: split } as RulesAction); return this; }
      if (q.kind === 'divide') { const n = Object.keys(CARDS).find((x) => q.text.includes(` ${x} attack`)); this.act(1, { kind: 'answer', seat: 1, answer: [0, 2, 3].map((d) => list.filter((l) => l[0] === n && l[1] === d).length) } as RulesAction); return this; }
      if (q.kind !== 'choose_option' || k < 0) throw new Error(`Ana is asked something else: ${q.kind} ${q.text} ${JSON.stringify(q.options)}`);
      this.done.add(`${this.t.turn}:${k}`); this.act(1, { kind: 'answer', seat: 1, answer: (q.options ?? []).findIndex((o) => o.startsWith(list[k][1] === 0 ? 'Gabo' : NAMES[list[k][1]])) } as RulesAction);
    }
    return this;
  }
  done = new Set<string>();
  asked(seat: SeatId) { return this.snap.pending?.seat === seat && this.snap.pending.kind === 'combat'; }

  /** Gabo's own ids, for tapping from a script. */
  get mine() { return Object.fromEntries(this.t.players[0].zones.battlefield.map((i) => [i, this.t.defs[this.t.cards[i].defId].name])); }
  /** Ana's attackers at Gabo: a flyer, a menace creature, a trampler and a pile of three Goblins; two more Goblins go at Beto. */
  anaAttacks() {
    const f = (n: string) => this.field(1, n), g = f('Goblin');
    const at = (iid: string, defender: SeatId) => ({ iid, defender });
    this.act(1, { kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [at(f('Wind Drake')[0], 0), at(f('Boggart Brute')[0], 0), at(f('Colossal Dreadmaw')[0], 0), ...g.slice(0, 3).map((x) => at(x, 0)), ...g.slice(3).map((x) => at(x, 2))] } as RulesAction);
    return this;
  }
  /** Gabo's blocks: Serra Angel on the Drake, the Bears and the Courser together on the menace Brute, one Soldier on a Goblin. */
  gaboBlocks() {
    const f = (n: string) => this.field(0, n), a = (n: string) => this.field(1, n);
    const want: [string, string][] = [[f('Serra Angel')[0], a('Wind Drake')[0]], [f('Grizzly Bears')[0], a('Boggart Brute')[0]], [f('Centaur Courser')[0], a('Boggart Brute')[0]], [f('Soldier')[0], a('Goblin')[0]]];
    this.blocks = want;
    return this;
  }
  blocks: [string, string][] = [];
}

const sent = (g: CombatGame) => {
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [['Centaur Courser', 1], ['Youthful Knight', 1], ['Serra Angel', 2]].map(([n, defender]) => ({ iid: g.field(0, n as string)[0], defender })) } as RulesAction);
  return g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
};
const gap = (first: [string, number], blocks: [string, string][], more?: [string, number], big: 'lone' | false = false) => {
  const g = new CombatGame(0, false, big);
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [first, ...(more ? [more] : []), ['Boggart Brute', 2], ['Giant Spider', 3]].map(([n, defender]) => ({ iid: g.field(0, n as string)[0], defender })) } as RulesAction);
  g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy(blocks);
  return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
};
/** The numbers: Shock (2) on the 3/3, the 5/5 and the 3/2 that cannot be destroyed, +3/-3 on the 6/6; his own, or Beto's (him casting). */
const marked = (whose: SeatId) => { const g = new CombatGame(0, false, 'numbers'); for (const n of ['Centaur Courser', 'Serra Angel', 'Boggart Brute']) g.casts(0, 'Shock', ['Mountain'], [whose, n]); return g.casts(0, 'Nameless Inversion', ['Swamp', 'Swamp'], [whose, 'Colossal Dreadmaw']); };
const five = (dread: string, nth = 0, empty = false) => {
  const g = new CombatGame(0, empty ? 'empty' : false, 'thirteen');
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: ['Centaur Courser', 'Serra Angel', 'Giant Spider', 'Hill Giant', 'Grizzly Bears'].map((n) => ({ iid: g.field(0, n)[0], defender: 1 })) } as RulesAction);
  g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
  if (empty) return g;
  g.anaBlocks([['Goblin', 'Centaur Courser', 0], ['Wind Drake', 'Serra Angel', 0], ['Boggart Brute', 'Giant Spider', 0], [dread, 'Hill Giant', nth], ['Craw Wurm', 'Grizzly Bears', 0]].map(([b, x, k]) => [g.field(1, b as string)[k as number], g.field(0, x as string)[0]] as [string, string]));
  return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
};
const hkOf = (as: 'hl' | 'hlland' | 'sr') => {
  const g = new CombatGame(0, false, as);
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: ['Centaur Courser', 'Grizzly Bears', 'Serra Angel'].map((n) => ({ iid: g.field(0, n)[0], defender: 1 })) } as RulesAction);
  g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy([['Hill Giant', 'Centaur Courser'], ['Grizzly Bears', 'Grizzly Bears']]);
  return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
};
/** a: Gabo chooses attackers, three opponents. b: Ana attacks, Gabo chooses blockers. c and d go on from b by real taps (preview/shoot.mjs). */
/** His Craw Wurm at Ana, blocked by all her `n` Zombies (and by `other`); `hurt`: damage put on the first of them beforehand, by hand, as the builder's own test does. */
const piled = (n: number, other?: string, hurt = 0, /** Another of his that goes at Beto, who does not block. */ also?: string) => {
  const g = new CombatGame(0, false, `pile${n}`), wurm = g.field(0, 'Craw Wurm')[0], z = g.field(1, 'Zombie');
  if (z.length !== n) throw new Error(`${z.length} Zombies`);
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: wurm, defender: 1 }, ...(also ? [{ iid: g.field(0, also)[0], defender: 2 }] : [])] } as RulesAction);
  g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
  g.anaBlocks([...z, ...(other ? [g.field(1, other)[0]] : [])].map((b) => [b, wurm]));
  if (hurt) { const s = g.snap; (g.engine as unknown as { state: TableState }).state = { ...g.t, rules: { ...s, overlay: { ...s.overlay, damage: { ...s.overlay.damage, [z[0]]: hurt } } } as unknown as TableState['rules'] }; }
  return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
};
/** 1 damage put by hand on the first Zombie of each of these seats (it lives), as the builder's own test does. */
const hurtFirst = (g: CombatGame, seats: SeatId[]) => {
  const s = g.snap, damage = { ...s.overlay.damage }; for (const x of seats) damage[g.field(x, 'Zombie')[0]] = 1;
  (g.engine as unknown as { state: TableState }).state = { ...g.t, rules: { ...s, overlay: { ...s.overlay, damage } } as unknown as TableState['rules'] };
  return g;
};
/** His attack, whom at, and Ana's blocks: he is to pass (or to divide), damage next. `divided`: until he is asked for a division. */
const arrows = (g: CombatGame, attack: [string, SeatId, string?][], blocks: [string, string][], divided = false) => {
  const used = new Map<string, number>(), nth = (n: string) => { const k = used.get(n) ?? 0; used.set(n, k + 1); return g.field(0, n)[k]; };
  g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: attack.map(([n, defender, walker]) => ({ iid: nth(n), defender, ...(walker ? { planeswalker: g.field(1, walker)[0] } : {}) })) } as RulesAction);
  if (blocks.length) { g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy(blocks); }
  return divided ? g.until(() => g.question?.kind === 'divide' && g.snap.pending?.seat === 0) : g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
};
export const MOMENTS: Record<string, () => CombatGame> = {
  /** The damage arrows. ar1: eight attackers at Ana, five get through, three blocked, one of them by two: eight arrows. */
  ar1: () => arrows(new CombatGame(0, false, 'thirteen'), [['Centaur Courser', 1], ['Giant Spider', 1], ['Hill Giant', 1], ['Serra Angel', 1], ['Wind Drake', 1], ['Savannah Lions', 1], ['Boggart Brute', 1], ['Alaborn Grenadier', 1]], [['Hill Giant', 'Centaur Courser'], ['Colossal Dreadmaw', 'Giant Spider'], ['Craw Wurm', 'Hill Giant'], ['Goblin', 'Hill Giant']]),
  /** ar2: every hand empty, both strikes in one go: his 5/4 first striker blocked by two (he divides), Ana's first striker in front of the Courser, the Spider blocked, the Angel through. */
  ar2: () => arrows(new CombatGame(0, 'empty', 'strikes'), [['Youthful Knight', 1], ['Centaur Courser', 1], ['Giant Spider', 1], ['Serra Angel', 1]], [['Hill Giant', 'Youthful Knight'], ['Boggart Brute', 'Youthful Knight'], ['Youthful Knight', 'Centaur Courser'], ['Craw Wurm', 'Giant Spider']], true),
  /** ar3: the Courser at Ana, the Angel and the Bears at her Jace (3 loyalty), nobody blocks. */
  ar3: () => arrows(new CombatGame(0, false, 'walker'), [['Centaur Courser', 1], ['Serra Angel', 1, 'Jace Beleren'], ['Grizzly Bears', 1, 'Jace Beleren']], []),
  /** as5, as6: Ana's main phase, a Pyroclasm in her hand, five or six creatures on the whole table. */
  as5: () => new CombatGame(1, false, 'clasm5'), as6: () => new CombatGame(1, false, 'clasm6'),
  /** hpA: his main phase, a pile of five on his board and on Ana's, the first of each hurt. hpB: her three attack him, the first hurt; his stop before blocks. */
  hpA: () => hurtFirst(new CombatGame(0, false, 'hurt5'), [0, 1]),
  hpB: () => { const g = hurtFirst(new CombatGame(1, false, 'pile3'), [1]); g.act(1, { kind: 'advance', seat: 1, until: 'declare_attackers', attackers: g.field(1, 'Zombie').map((iid) => ({ iid, defender: 0 })) } as RulesAction); return g.until(() => g.t.step === 'declare_attackers' && !g.snap.pending && g.snap.stack.priority === 0); },
  z2: () => piled(2), z3: () => piled(3), z8: () => piled(8), z2x: () => piled(2, 'Hill Giant'), z14: () => piled(14, undefined, 1),
  z8b: () => piled(8, undefined, 0, 'Centaur Courser'), z2b: () => piled(2, undefined, 0, 'Centaur Courser'), z3h: () => piled(3, undefined, 1),
  /** The menus. me: his main phase, three players. mr: Ana has attacked him, the pass is hers. mb, mx: four Mountains and a Bolt; Mountains, Forests and a red-green creature. m3: he chooses attackers, a pile of three. */
  ...Object.fromEntries(Object.keys(PAY).map((k) => [k, () => new CombatGame(0, 'cards', k as `pay${string}`)])),
  me: () => new CombatGame(0, false, 'menus'), mu: () => new CombatGame(0, false, 'unearth').unearths(), mr: () => new CombatGame(1).anaAttacks(), mb: () => new CombatGame(0, false, 'bolt'), mx: () => new CombatGame(0, false, 'mix'),
  m3: () => { const g = new CombatGame(0, false, 'three'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  /** His first main phase, a Selesnya Signet ({1}) and a Seer's Lantern ({2}) on his board, nothing floating yet (preview/mana.mjs floats it). */
  mana: () => new CombatGame(0, 'cards', 'mana'),
  a: () => { const g = new CombatGame(0); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  b: () => { const g = new CombatGame(1).anaAttacks(); return g.until(() => g.asked(0)); },
  /** Gabo's Dreadmaw at Ana, blocked by her Hill Giant and a Goblin; stopped where the blocks stand and nobody divides yet. */
  e: () => {
    const g = new CombatGame(0);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field(0, 'Colossal Dreadmaw')[0], defender: 1 }] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    const both = [g.field(1, 'Hill Giant')[0], g.field(1, 'Goblin')[0]];
    g.act(1, { kind: 'answer', seat: 1, answer: both } as RulesAction);
    return g;
  },
  /** The live show. hl: Ana's main phase, her hand full. hm: his own. hk: his Courser, Bears and Angel at Ana, her Giant and Bears block the first two; his to pass, damage next. */
  /** The show redesign. sr: Ana's main phase. srl: the same, long names. sr0: his own. srk: his Courser, Bears and Angel at Ana, two blocked. srb: Ana attacks him, he has blocked; hers to pass. */
  sr: () => new CombatGame(1, false, 'sr'), sr2: () => new CombatGame(2, false, 'sr'), sr3: () => new CombatGame(3, false, 'sr'), srl: () => new CombatGame(1, false, 'srlong'), sr0: () => new CombatGame(0, false, 'sr'), srk: () => hkOf('sr'),
  /** srm: 'sr' with Last Gasp and Fleeting Distraction in Ana's hand. sra: his three attack Ana, no blocks yet; Ana, who holds, has priority. */
  srm: () => new CombatGame(1, false, 'srm'),
  sra: () => {
    const g = new CombatGame(0, false, 'sr'), who = ['Centaur Courser', 'Grizzly Bears', 'Serra Angel'].map((n) => g.field(0, n)[0]);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); g.until(() => g.asked(0));
    g.act(1, { kind: 'hold', seat: 1, on: true, mode: 'all' } as unknown as RulesAction);
    for (let i = 0; i < 9 && g.asked(0); i++) {
      const q = g.question as unknown as { kind: string; options?: string[]; text: string };
      g.act(0, { kind: 'answer', seat: 0, answer: i === 0 ? who : q.kind === 'choose_option' ? q.options!.findIndex((o) => o.endsWith('Ana')) : ['p1'] } as RulesAction);
    }
    return g.until(() => g.t.step === 'declare_attackers' && !g.snap.pending && g.snap.stack.priority === 1);
  },
  srb: () => {
    const g = new CombatGame(1, false, 'sr').anaAttacks(); g.until(() => g.asked(0));
    const want: Record<string, string> = { 'Serra Angel': 'Wind Drake', 'Grizzly Bears': 'Boggart Brute', 'Centaur Courser': 'Boggart Brute', 'Giant Spider': 'Colossal Dreadmaw' };
    g.act(0, { kind: 'answer', seat: 0, answer: Object.keys(want).map((n) => g.field(0, n)[0]) } as RulesAction);
    for (let i = 0; i < 12 && g.asked(0); i++) { const q = g.question as { options?: string[]; text: string }, n = Object.keys(want).find((x) => q.text.includes(`: ${x} blocks`))!; g.act(0, { kind: 'answer', seat: 0, answer: (q.options ?? []).findIndex((o) => o.startsWith(want[n])) } as RulesAction); }
    return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 1);
  },
  hl: () => new CombatGame(1, false, 'hl'), hm: () => new CombatGame(0, false, 'hl'),
  hk: () => hkOf('hl'), hc: () => hkOf('hlland'),
  /** The lane in two sides: his Courser and Bears at Ana (the Giant blocks the Courser), his Angel and Brute at Beto. */
  hb: () => {
    const g = new CombatGame(0, false, 'hl'), at = (n: string, defender: number) => ({ iid: g.field(0, n)[0], defender });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Centaur Courser', 1), at('Grizzly Bears', 1), at('Serra Angel', 2), at('Boggart Brute', 2)] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy([['Hill Giant', 'Centaur Courser']]);
    return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** nb: his main phase, his creatures hurt, shrunk, grown; nt: Beto's; na: he chooses attackers with them. nw, nf: four of his are hurt and live, one dies; nf: a first striker hurts the big one first. */
  np: () => { const g = new CombatGame(0, false, 'numbers'); for (let k = 0; k < 2; k++) g.casts(0, 'Shock', ['Mountain'], [0, 'Boggart Brute']); return g; },
  nb: () => marked(0), nt: () => marked(2),
  na: () => { const g = marked(0); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  nw: () => five('Goblin', 1), nf: () => five('Youthful Knight'), nfe: () => five('Youthful Knight', 0, true),
  /** Gabo chooses attackers, a pile of twelve Goblins among his; gl: Ana's name a long one. */
  gob: () => { const g = new CombatGame(0, false, 'goblins'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  /** Ana's main phase, her hand full of things that kill, bounce and fight. shk: his Courser attacks Ana, blocked by her Craw Wurm; damage next. */
  sh: () => new CombatGame(1, false, 'show'),
  /** Gabo chooses attackers, thirteen different ones and a pile of four. wal, wall: Ana's name a long one, a very long one. */
  wa: () => { const g = new CombatGame(0, false, 'thirteen'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  wal: () => { NAMES[1] = 'Maximiliano'; return MOMENTS.wa(); },
  wall: () => { NAMES[1] = 'Maximiliano Fernandez'; return MOMENTS.wa(); },
  gobl: () => { NAMES[1] = 'Maximiliano'; return MOMENTS.gob(); },
  /** As t, Ana's name a long one. */
  tl: () => { NAMES[1] = 'Maximiliano'; return MOMENTS.t(); },
  /** The stop after combat damage. rc: he controls Reconnaissance, his Courser and Brute at Ana, the Courser dies on her Craw Wurm; his to pass, damage next. */
  rc: () => {
    const g = new CombatGame(0, false, 'recon');
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: ['Centaur Courser', 'Boggart Brute'].map((n) => ({ iid: g.field(0, n)[0], defender: 1 })) } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy([['Craw Wurm', 'Centaur Courser']]);
    return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** Closes with a gap (84760aec): his to pass, damage next. g1: Courser dies, Brute and Spider live. g2: Rats die (mid-row), the same live. gp: the front Soldier of the pile and the Courser die. gf: his Lions die to first strike. */
  g1: () => gap(['Centaur Courser', 1], [['Craw Wurm', 'Centaur Courser']]),
  g1b: () => gap(['Centaur Courser', 1], [['Craw Wurm', 'Centaur Courser'], ['Colossal Dreadmaw', 'Savannah Lions']], ['Savannah Lions', 1]),
  g2: () => gap(['Typhoid Rats', 1], [['Hill Giant', 'Typhoid Rats']]),
  gp: () => gap(['Centaur Courser', 1], [['Craw Wurm', 'Centaur Courser'], ['Goblin', 'Soldier']], ['Soldier', 1]),
  /** gl: he has one Soldier; it and the Courser die. */
  gl: () => gap(['Centaur Courser', 1], [['Craw Wurm', 'Centaur Courser'], ['Goblin', 'Soldier']], ['Soldier', 1], 'lone'),
  /** gq: all four Soldiers attack Ana, a Goblin blocks the front one: it dies, three come home. */
  gq: () => { const g = new CombatGame(0); const s = g.field(0, 'Soldier'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: s.map((iid) => ({ iid, defender: 1 })) } as RulesAction); g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy([['Goblin', 'Soldier']]); return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0); },
  gf: () => gap(['Savannah Lions', 1], [['Youthful Knight', 'Savannah Lions']]),
  /** ra: the same attack, and Ana controls Maze of Ith. */
  ra: () => {
    const g = new CombatGame(0, false, 'maze1');
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: ['Centaur Courser', 'Boggart Brute'].map((n) => ({ iid: g.field(0, n)[0], defender: 1 })) } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); g.anaBlocksBy([['Craw Wurm', 'Centaur Courser']]);
    return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** rm: Ana attacks him (Drake, Hill Giant), he controls Maze of Ith; he is asked for blocks. */
  rm: () => {
    const g = new CombatGame(1, false, 'maze0');
    g.act(1, { kind: 'advance', seat: 1, until: 'declare_attackers', attackers: ['Wind Drake', 'Hill Giant'].map((n) => ({ iid: g.field(1, n)[0], defender: 0 })) } as RulesAction);
    return g.until(() => g.asked(0));
  },
  /** As k, nobody blocking: nobody dies. */
  kn: () => {
    const g = new CombatGame(0);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field(0, 'Centaur Courser')[0], defender: 1 }, { iid: g.field(0, 'Serra Angel')[0], defender: 2 }] } as RulesAction);
    return g.until(() => g.t.step === 'declare_blockers' && g.snap.stack.priority === 0 && !g.snap.pending);
  },
  /** His Craw Wurm came this turn, his Wall of Wood is a defender: neither can attack. */
  late: () => {
    const g = new CombatGame(0, false, 'late'), wurm = g.t.players[0].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Craw Wurm')!;
    g.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [wurm], to: 'battlefield' }] } as unknown as RulesAction);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0));
  },
  /** His 14/14 Dreadmaw at Ana, blocked by three. */
  t3: () => { const g = new CombatGame(0, false, 'grown'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field(0, 'Colossal Dreadmaw')[0], defender: 1 }] } as RulesAction); g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); return g.anaBlocksBy([['Hill Giant', 'Colossal Dreadmaw'], ['Craw Wurm', 'Colossal Dreadmaw'], ['Goblin', 'Colossal Dreadmaw']]); },
  /** His 5/4 first striker at Ana, blocked by two, and his Courser, blocked by one. */
  fs: () => { const g = new CombatGame(0, false, 'grown'), at = (n: string) => ({ iid: g.field(0, n)[0], defender: 1 }); g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Youthful Knight'), at('Centaur Courser')] } as RulesAction); g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects'); return g.anaBlocksBy([['Hill Giant', 'Youthful Knight'], ['Boggart Brute', 'Youthful Knight'], ['Goblin', 'Centaur Courser']]); },
  /** Thirteen of his attack, eleven fights; Ana blocks two of the weakest, which die: his to pass, damage next. */
  nine: () => {
    const g = new CombatGame(0), at = (n: string, defender: number, k = 0) => ({ iid: g.field(0, n)[k], defender });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Colossal Dreadmaw', 1), at('Savannah Lions', 1), at('Soldier', 1), at('Soldier', 1, 1), at('Serra Angel', 2), at('Centaur Courser', 2), at('Boggart Brute', 2), at('Grizzly Bears', 2), at('Giant Spider', 3), at('Youthful Knight', 3), at('Typhoid Rats', 3)] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    g.anaBlocksBy([['Hill Giant', 'Savannah Lions'], ['Goblin', 'Soldier']]);
    return g.until(() => !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** The same, his Rats bigger: the Goblin's trade is the ninth line. */
  ninth: () => {
    const g = new CombatGame(0, false, 'grown'), at = (n: string, defender: number, k = 0) => ({ iid: g.field(0, n)[k], defender });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Colossal Dreadmaw', 1), at('Savannah Lions', 1), at('Soldier', 1), at('Soldier', 1, 1), at('Serra Angel', 2), at('Centaur Courser', 2), at('Boggart Brute', 2), at('Grizzly Bears', 2), at('Giant Spider', 3), at('Youthful Knight', 3), at('Typhoid Rats', 3)] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    g.anaBlocksBy([['Hill Giant', 'Savannah Lions'], ['Goblin', 'Soldier']]);
    return g.until(() => !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** Three attackers, one blocked, nobody of his dies; blocks in, his to pass: opened as a phone that joins midway. */
  mid: () => {
    const g = new CombatGame(0), at = (n: string, defender: SeatId) => ({ iid: g.field(0, n)[0], defender });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Centaur Courser', 1), at('Giant Spider', 1), at('Grizzly Bears', 2)] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    g.anaBlocksBy([['Boggart Brute', 'Giant Spider']]);
    return g.until(() => !g.snap.pending && g.snap.stack.priority === 0);
  },
  /** Two of Gabo's attackers at Ana, each blocked by two; stopped where the blocks stand. */
  t: () => {
    const g = new CombatGame(0), at = (n: string) => ({ iid: g.field(0, n)[0], defender: 1 });
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [at('Colossal Dreadmaw'), at('Centaur Courser')] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    return g.anaBlocksBy([['Hill Giant', 'Colossal Dreadmaw'], ['Goblin', 'Colossal Dreadmaw'], ['Wind Drake', 'Centaur Courser'], ['Boggart Brute', 'Centaur Courser']]);
  },
  /** Gabo chooses attackers. s: every hand is empty. h: everybody holds a card, none of them of any use in combat. */
  s: () => { const g = new CombatGame(0, 'empty'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  h: () => { const g = new CombatGame(0, 'cards'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  /** Ana has declared attackers at Gabo, who holds cards: his stop before he is asked to block. */
  r: () => { const g = new CombatGame(1).anaAttacks(); for (let i = 0; i < 12 && !(g.t.step === 'declare_attackers' && g.snap.stack.priority === 0); i++) { const p = g.snap.stack.priority; if (g.snap.pending || p === null || p === 0) break; g.act(p, { kind: 'pass', seat: p }); } return g; },
  /** The same stop, all his creatures tapped: nothing of his can block. */
  rn: () => { const g = new CombatGame(1, false, 'nil').anaAttacks(); return g.until(() => g.t.step === 'declare_attackers' && !g.snap.pending && g.snap.stack.priority === 0); },
  /** Ana attacks him, his Angel blocks the Drake: his stop in the blockers step. */
  rb: () => {
    const g = MOMENTS.b(); g.act(0, { kind: 'answer', seat: 0, answer: [g.field(0, 'Serra Angel')[0]] } as RulesAction);
    for (let i = 0; i < 6 && g.asked(0); i++) { const q = g.question as { options?: string[] }; g.act(0, { kind: 'answer', seat: 0, answer: (q.options ?? []).findIndex((o) => o.startsWith('Wind Drake')) } as RulesAction); }
    return g.until(() => g.t.step === 'declare_blockers' && !g.snap.pending && g.snap.stack.priority === 0);
  },
  // (Gabo's own main phase, nobody attacking: a drag moves a card.)
  m: () => new CombatGame(0),
  /** Gabo's Courser at Ana, blocked by her Hill Giant (both die), and Serra Angel at Beto, unblocked: his to pass, damage next. */
  k: () => {
    const g = new CombatGame(0);
    g.act(0, { kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: g.field(0, 'Centaur Courser')[0], defender: 1 }, { iid: g.field(0, 'Serra Angel')[0], defender: 2 }] } as RulesAction);
    g.until(() => g.t.turn === 5 && g.asked(1) && g.question?.kind === 'choose_objects');
    g.anaBlocksBy([['Hill Giant', 'Centaur Courser']]);
    return g.until(() => !g.snap.pending);
  },
  /** Gabo chooses attackers; Ana's Sandwurm Convergence stops flyers at her (Serra Angel), and his Typhoid Rats are tapped. */
  x: () => { const g = new CombatGame(0, false, 'wurm'); g.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers' }); return g.until(() => g.asked(0)); },
  /** His main phase, everybody with five creatures and a pile of tokens. */
  q: () => new CombatGame(0, false, 'few'),
  /** His main phase, Giant Growth cast: he is asked for a creature on the board. */
  y: () => { const g = new CombatGame(0), iid = g.t.players[0].zones.hand.find((i) => g.t.defs[g.t.cards[i].defId].name === 'Giant Growth')!; return g.act(0, { kind: 'cast', seat: 0, iid, pay: { sources: [{ iid: g.field(0, 'Forest')[0], index: 0 }] } } as RulesAction); },
  /** His main phase; Caro has ten, eight, or 68 different creatures. */
  ten: () => new CombatGame(0, false, 'ten'), eight: () => new CombatGame(0, false, 'eight'), crowd: () => new CombatGame(0, false, 'crowd'),
  /** His main phase, every hand empty. */
  j: () => new CombatGame(0, 'empty'),
  /** Ana's own main phase, before her combat. */
  n: () => new CombatGame(1),
  /** Ana is choosing attackers. */
  w: () => { const g = new CombatGame(1); g.act(1, { kind: 'advance', seat: 1, until: 'declare_attackers' }); return g.until(() => g.asked(1)); },
  /** Ana has attacked Beto alone: Gabo only watches. */
  v: () => { const g = new CombatGame(1); g.act(1, { kind: 'advance', seat: 1, until: 'declare_attackers', attackers: [g.field(1, 'Colossal Dreadmaw')[0], g.field(1, 'Wind Drake')[0]].map((iid) => ({ iid, defender: 2 })) } as RulesAction); return g; },
  /** Gabo's Courser and Youthful Knight (first strike) at Ana, Serra Angel at Beto; Ana is asked for blocks. p: she and the others hold cards. o: every hand is empty (blocks and damage arrive together). */
  p: () => sent(new CombatGame(0)),
  o: () => sent(new CombatGame(0, 'empty')),
  /** For the large card view: his own main phase, Austere Command in hand, Ana's Vampire Nighthawk face down. */
  g: () => new CombatGame(0, false, true),
};
