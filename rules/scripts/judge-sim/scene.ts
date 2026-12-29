/**
 * A scripted scene with real cards, through the live engine: put named cards where you want them,
 * act, and read the board back. For checking one interaction by hand from a script (and for the
 * card lab). Cards come from the local Scryfall file and the committed records, like judge-sim.
 */
import { fixedRolls } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import type { CardDef, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import RECORDS from '../../data/records.json';
import { behaviourFor, type CouncilRecords } from '../../engine/catalog';
import { rulesStep, snapshotOf, type RulesAction, type RulesSnapshot } from '../../engine/live';
import { charsFor } from '../../engine/characteristics';
import { withTokens } from '../../engine/tokens';
import type { CardBehaviour } from '../../behaviour/types';
import { plainModes, type Answer, type Question } from '../../stack/resolve';
import { defOf, oracleCards } from './decks';

export type Placement = Partial<Record<ZoneId, string[]>>;

const made = (id: string, typeLine: string, extra: Partial<CardDef> = {}): CardDef => ({ id, name: id, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...extra });
/** Stock cards with no text, for filling a board. */
export const STOCK: Record<string, CardDef> = Object.fromEntries([
  made('Lab Bear', 'Creature — Bear', { power: '2', toughness: '2', manaCost: '{1}{G}', manaValue: 2, colors: ['G'] }),
  made('Lab Elf', 'Creature — Elf Druid', { power: '1', toughness: '1', manaCost: '{G}', manaValue: 1, colors: ['G'] }),
  made('Lab Dragon', 'Creature — Dragon', { power: '5', toughness: '5', manaCost: '{4}{R}{R}', manaValue: 6, colors: ['R'], oracleText: 'Flying' }),
  made('Lab Relic', 'Artifact', { manaCost: '{2}', manaValue: 2 }),
  made('Lab Blade', 'Artifact — Equipment', { manaCost: '{1}', manaValue: 1, oracleText: 'Equipped creature gets +1/+1.\nEquip {1}' }),
  made('Lab Shrine', 'Enchantment', { manaCost: '{1}{W}', manaValue: 2, colors: ['W'] }),
  made('Lab Bolt', 'Instant', { manaCost: '{R}', manaValue: 1, colors: ['R'], oracleText: 'Lab Bolt deals 1 damage to any target.' }),
  made('Lab Rite', 'Sorcery', { manaCost: '{1}{B}', manaValue: 2, colors: ['B'], oracleText: 'Draw a card.' }),
  made('Forest', 'Basic Land — Forest'), made('Island', 'Basic Land — Island'), made('Swamp', 'Basic Land — Swamp'),
  made('Mountain', 'Basic Land — Mountain'), made('Plains', 'Basic Land — Plains'),
].map((d) => [d.name, d]));

/** The plain choice that exercises the most: yes to "you may", the first legal picks, 2 for a number. */
export function eagerAnswer(q: Question): Answer {
  switch (q.kind) {
    case 'may': return true;
    case 'pay': return false;
    case 'choose_objects': return q.among.slice(0, Math.max(q.min, Math.min(1, q.max)));
    case 'order_library': return { top: q.cards.slice(0, 1), away: q.cards.slice(1) };
    case 'choose_option': return 0;
    case 'search': return q.among.slice(0, q.max);
    case 'number': return 2;
    case 'dig': return { top: q.fit.slice(0, Math.max(q.min, Math.min(1, q.max))), away: q.cards };
    case 'roll': return Math.ceil(q.sides / 2);
    case 'choose_modes': return plainModes(q, Math.max(q.min, 1));
    case 'order_items': return q.items.map((i) => i.id);
    case 'divide': return q.preset;
  }
}

export class Scene {
  t: TableState;
  behaviours: Record<string, CardBehaviour | null> = {};
  behaviourOf: (id: string) => CardBehaviour | null;
  /** Every note the engine left, in order. */
  notes: string[] = [];
  errors: string[] = [];
  crashed?: string;
  steps = 0;
  private rng?: () => number;
  private seenNotes = new Set<string>();

  /**
   * `seats`: per seat, card names per zone (library order as listed, top first). Names are real
   * cards (the Scryfall file) or STOCK ones; `extra` adds made-up defs (with optional behaviours).
   */
  constructor(seats: Placement[], opts: { extra?: CardDef[]; behaviours?: Record<string, CardBehaviour | null>; turn?: number; names?: string[]; /** Real dice (a different roll each step) instead of the fixed ones. */ rng?: () => number } = {}) {
    this.rng = opts.rng;
    const by = oracleCards();
    const defs = new Map<string, CardDef>();
    const defFor = (name: string): CardDef => {
      const have = defs.get(name);
      if (have) return have;
      const d = opts.extra?.find((x) => x.name === name) ?? STOCK[name] ?? (by.get(name) ? defOf(by.get(name)!) : null);
      if (!d) throw new Error(`No card named ${name}`);
      defs.set(name, d);
      this.behaviours[d.id] = opts.behaviours?.[name] !== undefined ? opts.behaviours[name] : behaviourFor(d, RECORDS as unknown as CouncilRecords);
      return d;
    };
    const order: ZoneId[] = ['battlefield', 'graveyard', 'exile', 'hand', 'command', 'library'];
    const lists = seats.map((s) => order.flatMap((z) => (s[z] ?? []).map((n) => ({ z, def: defFor(n) }))));
    let t = createTable(lists.map((l, i) => ({ name: opts.names?.[i] ?? ['You', 'Opp', 'Cara', 'Dani'][i], deck: { deckId: `d${i}`, name: 'scene', commanders: [], library: l.map((x) => ({ def: x.def, quantity: 1 })) } })));
    t = { ...t, phase: 'playing', turn: opts.turn ?? 3 };
    // createTable shuffles nothing here: the library is in list order; move each card to its zone.
    lists.forEach((l, seat) => {
      const lib = [...t.players[seat].zones.library];
      const used = new Set<string>();
      const libraryOrder: string[] = [];
      for (const x of l) {
        const iid = lib.find((i) => !used.has(i) && t.cards[i].defId === x.def.id)!;
        used.add(iid);
        if (x.z === 'library') libraryOrder.push(iid);
        else t = apply(t, { type: 'move', seat, iids: [iid], to: x.z });
      }
      if (libraryOrder.length) t = apply(t, { type: 'move', seat, iids: libraryOrder, to: 'library', where: 'top' });
    });
    // Cards placed in a command zone are that seat's commanders (903.3), as the table marks them.
    const cards = { ...t.cards };
    for (const p of t.players) for (const iid of p.zones.command) cards[iid] = { ...cards[iid], commander: true };
    t = { ...t, cards };
    this.t = t;
    this.behaviourOf = withTokens((id: string) => this.behaviours[id] ?? null);
  }

  get snap(): RulesSnapshot | null { return snapshotOf(this.t); }
  get question(): Question | undefined { const p = this.snap?.pending; return p ? this.snap!.private[String(p.seat)]?.question : undefined; }
  name(iid: string) { return this.t.defs[this.t.cards[iid]?.defId ?? '']?.name ?? iid; }
  /**
   * The permanent a script means by "seat's X": one of that seat's own cards wherever it lies now (somebody may have taken
   * it, 110.2), else one it has. Scripts name a card by whose it was as the scene began, so a change of sides never loses it.
   */
  onField(is: (iid: string) => boolean, seat: SeatId): string | undefined {
    const here = this.t.players[seat].zones.battlefield, all = [...here, ...this.t.players.flatMap((p) => (p.seat === seat ? [] : p.zones.battlefield))];
    return all.find((x) => this.t.cards[x].owner === seat && is(x)) ?? here.find(is);
  }
  /** The first card with this name in a seat's zone (any zone when omitted). */
  find(name: string, seat: SeatId = 0, zone?: ZoneId): string {
    const zs: ZoneId[] = zone ? [zone] : ['hand', 'battlefield', 'graveyard', 'exile', 'command', 'library'];
    for (const z of zs) { const is = (x: string) => this.name(x) === name, i = z === 'battlefield' ? this.onField(is, seat) : this.t.players[seat].zones[z].find(is); if (i) return i; }
    throw new Error(`${name} is not in seat ${seat}'s ${zone ?? 'zones'}`);
  }
  all(name: string, seat: SeatId = 0, zone: ZoneId = 'battlefield') { return this.t.players[seat].zones[zone].filter((x) => this.name(x) === name); }
  zoneOf(iid: string): ZoneId | null {
    for (const p of this.t.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return z;
    return null;
  }
  setup(e: TableEvent) { this.t = apply(this.t, e); return this; }

  /** One engine action; false when refused (the reason is in `errors`). */
  act(a: RulesAction, label: string = a.kind): boolean {
    this.steps++;
    let r;
    try { r = rulesStep(this.t, a, this.behaviourOf, this.rng ?? fixedRolls(20, 1, 1, 1)); } catch (err) { this.crashed = `${label}: ${(err as Error).message}`; return false; }
    if (r.error) { this.errors.push(`${label}: ${r.error}`); return false; }
    for (const e of r.events) this.t = apply(this.t, e);
    const s = this.snap;
    for (const n of s?.recent ?? []) if (!this.seenNotes.has(n)) { this.seenNotes.add(n); this.notes.push(n); }
    if (s?.stuck) this.errors.push(`${label}: STUCK on ${s.stuck.what}`);
    return true;
  }
  start() { return this.act({ kind: 'start' }); }
  /** Answer questions (with `answer`) and pass until the stack is empty and nothing is asked. */
  drain(label = 'drain', answer: (q: Question) => Answer = eagerAnswer) {
    for (let i = 0; i < 150; i++) {
      const s = this.snap;
      if (!s || s.stuck || this.crashed) return this;
      if (s.pending) {
        const q = s.private[String(s.pending.seat)]?.question;
        if (!q) { this.errors.push(`${label}: asked "${s.pending.text}" with no question`); return this; }
        if (!this.act({ kind: 'answer', seat: s.pending.seat, answer: answer(q) }, `${label} answer(${q.kind})`)) {
          if (!this.act({ kind: 'cancel', seat: s.pending.seat }, `${label} cancel`)) return this;
        }
        continue;
      }
      if (!s.stack.items.length) return this;
      const seat = s.stack.priority;
      if (seat === null || seat === undefined) return this;
      if (!this.act({ kind: 'pass', seat }, `${label} pass`)) return this;
    }
    this.errors.push(`${label}: still not settled after 150 steps`);
    return this;
  }
  cast(name: string, seat: SeatId = 0, more: Partial<Extract<RulesAction, { kind: 'cast' }>> = {}) {
    return this.act({ kind: 'cast', seat, iid: this.find(name, seat), pay: { self: true }, ...more }, `cast ${name}`);
  }
  /** Power/toughness, keywords and types as the engine sees a permanent now. */
  chars(iid: string) { return charsFor({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf)(iid); }
  /** The board in words, for printing. */
  dump(): string {
    const out: string[] = [`turn ${this.t.turn} ${this.t.step ?? ''} active ${this.t.activeSeat}`];
    for (const p of this.t.players) {
      out.push(`${p.name}: life ${p.life}`);
      for (const z of ['battlefield', 'phased', 'hand', 'graveyard', 'exile', 'command', 'library'] as ZoneId[]) {
        const cards = (p.zones[z] ?? []).map((i) => {
          const c = this.t.cards[i];
          const ch = z === 'battlefield' && this.snap ? this.chars(i) : null;
          const bits = [c.tapped ? 'T' : '', c.faceDown ? 'facedown' : '', Object.entries(c.counters).filter(([, n]) => n).map(([k, n]) => `${k}×${n}`).join(','), c.attachedTo ? `→${this.name(c.attachedTo)}` : '', ch?.power !== undefined ? `${ch.power}/${ch.toughness}` : '', ch?.keywords?.length ? ch.keywords.join('+') : ''].filter(Boolean).join(' ');
          return `${this.name(i)}${bits ? ` [${bits}]` : ''}`;
        });
        if (cards.length) out.push(`  ${z}: ${z === 'library' ? cards.slice(0, 12).join(', ') + (cards.length > 12 ? ` … (${cards.length})` : '') : cards.join(', ')}`);
      }
    }
    const s = this.snap;
    if (s?.stack.items.length) out.push(`stack: ${s.stack.items.map((i) => i.text).join(' | ')}`);
    if (s?.pending) out.push(`asked: ${s.pending.text}`);
    if (this.notes.length) out.push('notes:', ...this.notes.map((n) => `  - ${n}`));
    if (this.errors.length) out.push('errors:', ...this.errors.map((n) => `  - ${n}`));
    if (this.crashed) out.push(`CRASH ${this.crashed}`);
    return out.join('\n');
  }
}
