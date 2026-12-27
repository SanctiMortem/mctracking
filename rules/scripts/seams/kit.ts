/**
 * Scenes where parts of the engine meet (docs/ENGINE_SEAMS.md). A scene is data plus a line of play; what must come out is
 * written beside it as questions with one plain answer each (`ask`, `be`), before the engine plays it. The same questions,
 * without the answers, go to a second judge who never sees the engine (`suite.ts --blind`).
 */
import type { CardDef, SeatId, TableState, ZoneId } from '@/game/types';
import type { CardBehaviour } from '../../behaviour/types';
import type { Question } from '../../stack/resolve';
import { autoPayment } from '../../engine/manaSources';
import { Stage, type CastHow, type Say } from '../audit/stage';
import type { Placement } from '../judge-sim/scene';
import { STOCK } from '../judge-sim/scene';

type Plain = string | number | boolean | null | Plain[];
/** One fact: `ask` in neutral words, `be` its answer by the rules, `see` how it is read off the table (at the `at` mark, else at the end). */
export interface Fact { ask: string; be: Plain; rule: string; at?: string; see: (s: Seam) => unknown }
export interface SeamScene {
  id: string;
  /** Which parts meet, as in the map of docs/ENGINE_SEAMS.md. */
  seam: string;
  /** What is played, step by step, in words anybody can follow without the code. */
  setup: string;
  steps: string[];
  seats: Placement[];
  turn?: number;
  /** Made-up cards of this scene, and records for them (else their own words are read). */
  made?: CardDef[];
  behaviours?: Record<string, CardBehaviour | null>;
  play: (s: Seam) => void;
  facts: Fact[];
}
interface Asked { seat: SeatId; kind: Question['kind']; text: string; offers: string[]; min?: number; max?: number; said?: string; n: number }
interface Ready { seat?: SeatId; fits: (q: Question, s: Seam) => boolean; say: Say; words: string; used?: boolean; always?: boolean }

export const LAB: CardDef[] = [
  { ...STOCK['Lab Bolt'], id: 'Lab Bolt 3', name: 'Lab Zap', oracleText: 'Lab Zap deals 3 damage to any target.' },
  { ...STOCK['Lab Rite'], id: 'Lab Kill', name: 'Lab Kill', typeLine: 'Instant', oracleText: 'Destroy target creature.' },
  { ...STOCK['Lab Rite'], id: 'Lab Exile', name: 'Lab Exile', typeLine: 'Instant', oracleText: 'Exile target creature.' },
  { ...STOCK['Lab Rite'], id: 'Lab Bounce', name: 'Lab Bounce', typeLine: 'Instant', oracleText: "Return target creature to its owner's hand." },
  { ...STOCK['Lab Rite'], id: 'Lab Blink', name: 'Lab Blink', typeLine: 'Instant', oracleText: "Exile target creature, then return it to the battlefield under its owner's control." },
  { ...STOCK['Lab Rite'], id: 'Lab No', name: 'Lab No', typeLine: 'Instant', oracleText: 'Counter target spell.' },
  { ...STOCK['Lab Rite'], id: 'Lab Wrath', name: 'Lab Wrath', oracleText: 'Destroy all creatures.' },
  { ...STOCK['Lab Bear'], id: 'Lab Ox', name: 'Lab Ox', typeLine: 'Creature — Ox', power: '3', toughness: '3' },
];

export class Seam extends Stage {
  asks: Asked[] = [];
  private ready: Ready[] = [];
  private marks: Record<string, { t: TableState; asks: number }> = {};
  private upto = Infinity;
  private seen = '';

  constructor(readonly def: SeamScene) {
    super(def.id, def.seats, { turn: def.turn ?? 8, extra: [...LAB, ...(def.made ?? [])], ...(def.behaviours ? { behaviours: def.behaviours } : {}) });
    this.hands();
  }
  // ---- answers, by who is asked and what is offered (never by the question's words) ----
  private wait(r: Ready) { this.ready.push(r); return this; }
  private names(q: Question): string[] {
    if (q.kind === 'choose_option' || q.kind === 'choose_modes') return q.options;
    if (q.kind === 'order_items') return q.items.map((i) => i.label);
    if (q.kind === 'divide') return q.parts.map((p) => p.label);
    const ids = 'among' in q ? q.among : 'cards' in q ? q.cards : [];
    return ids.map((i) => this.label(i));
  }
  private offers(q: Question, n: string) { const w = n.replace(/^#\d+ /, ''); return this.names(q).some((x) => (q.kind === 'order_items' || q.kind === 'choose_option' || q.kind === 'choose_modes' ? x.includes(w) : x === w || x.split(' // ').includes(w))) || ('among' in q && q.among.includes(n)); }
  /** The next question to this seat that offers all of these (cards, players 'You' 'Opp' 'Cara' 'Dani', options by their words) is answered with them. */
  choose(seat: SeatId, ...names: string[]) { return this.wait({ seat, words: names.join(', '), fits: (q) => !['may', 'pay', 'number', 'divide', 'order_items'].includes(q.kind) && names.every((n) => this.offers(q, n)), say: (q) => {
    if (q.kind === 'choose_option') return q.options.findIndex((o) => o.includes(names[0]));
    if (q.kind === 'choose_modes') return names.map((n) => String(q.options.findIndex((o) => o.includes(n))));
    const ids = 'among' in q ? q.among : 'cards' in q ? q.cards : [], used = new Set<string>();
    const got = names.map((n) => { const m = n.match(/^#(\d+) (.+)$/), w = m ? m[2] : n, fit = ids.filter((i) => i === n || this.label(i) === w || this.label(i).split(' // ').includes(w)); const g = m ? fit[Number(m[1]) - 1] : fit.find((i) => !used.has(i)); if (g) used.add(g); return g ?? ''; }).filter(Boolean);
    return q.kind === 'dig' || q.kind === 'order_library' ? { top: got, away: ids.filter((i) => !got.includes(i)) } : got;
  } }); }
  /** The next question to this seat where choosing nothing is allowed: nothing. */
  none(seat: SeatId) { return this.wait({ seat, words: 'nothing', fits: (q) => ('min' in q && !q.min && q.kind !== 'choose_modes') || q.kind === 'search' || q.kind === 'order_library', say: (q) => (q.kind === 'dig' || q.kind === 'order_library' ? { top: [], away: q.cards } : []) }); }
  /** The next yes/no (or "pay?") to this seat. */
  /** The die or coin of this player comes up so (a coin: 1 heads, 2 tails). */
  rolls(seat: SeatId, n: number) { return this.wait({ seat, words: `rolls ${n}`, fits: (q) => q.kind === 'roll', say: n }); }
  yes(seat: SeatId) { return this.wait({ seat, words: 'yes', fits: (q) => q.kind === 'may' || q.kind === 'pay', say: true }); }
  no(seat: SeatId) { return this.wait({ seat, words: 'no', fits: (q) => q.kind === 'may' || q.kind === 'pay', say: false }); }
  number(seat: SeatId, n: number) { return this.wait({ seat, words: String(n), fits: (q) => q.kind === 'number', say: n }); }
  /** Modes by number (0 first). */
  modes(seat: SeatId, ...m: number[]) { return this.wait({ seat, words: `modes ${m}`, fits: (q) => q.kind === 'choose_modes' || q.kind === 'choose_option', say: (q) => (q.kind === 'choose_option' ? m[0] : m.map(String)) }); }
  /** Triggers (or cards) in this order, by a word of each label; for triggers the first goes on the stack first and resolves last. */
  order(seat: SeatId, ...words: string[]) { return this.wait({ seat, words: `order ${words}`, fits: (q) => q.kind === 'order_items' && words.every((w) => this.offers(q, w)), say: (q) => { const l = (q as Extract<Question, { kind: 'order_items' }>).items, /* (By what each is and does; what set it off, in brackets, only when nothing else fits.) */ at = (x: string) => { const own = x.replace(/ \([^()]*\)(?= → |$)/, ''), k = words.findIndex((w) => own.includes(w)), any = k < 0 ? words.findIndex((w) => x.includes(w)) : k; return any < 0 ? words.length : any; }; return [...l].sort((a, b) => at(a.label) - at(b.label)).map((i) => i.id); } }); }
  divide(seat: SeatId, ...parts: number[]) { return this.wait({ seat, words: `split ${parts}`, fits: (q) => q.kind === 'divide', say: { divide: parts } }); }

  override reply(say?: Say): boolean {
    const p = this.snap?.pending, q = this.question;
    if (!p || !q) return super.reply(say);
    let from = say;
    if (from === undefined) {
      const r = this.ready.find((x) => (!x.used || x.always) && (x.seat === undefined || x.seat === p.seat) && x.fits(q, this));
      if (r) { r.used = true; from = r.say; }
      // (Nothing said about it: no more attackers or blockers, the engine's own division of damage.)
      else if (q.kind === 'choose_objects' && /attack|block/i.test(q.text) && !q.min) from = () => [];
      else if (/^Combat damage/.test(q.text) && q.kind === 'choose_option') from = 'Deal combat damage';
    }
    const last = this.asks.at(-1), ok = super.reply(from);
    if (last && !last.said) last.said = this.lines.filter((l) => l.startsWith('> ') && l.includes('answers')).at(-1);
    return ok;
  }
  override act(...a: Parameters<Stage['act']>): boolean {
    const [x, label] = a;
    const ok = super.act(x.kind === 'pass' ? { ...x, keep: true } : x, label ?? x.kind);
    const q = this.question, p = this.snap?.pending;
    if (this.asks && q && p) {
      const now = JSON.stringify([p.seat, q.kind, q.text, this.names(q)]);
      if (now !== this.seen || x.kind === 'answer') this.asks.push({ seat: p.seat, kind: q.kind, text: q.text, offers: this.names(q).filter((_, i) => !(q.kind === 'choose_modes' && q.unavailable?.[String(i)])), ...('min' in q ? { min: q.min } : {}), ...('max' in q ? { max: q.max } : {}), n: this.steps });
      this.seen = now;
    } else this.seen = '';
    return ok;
  }
  // ---- play ----
  /** Everybody wants to be stopped at every priority. */
  hands(on = true) { for (const p of this.t.players) if (!p.lost) this.act({ kind: 'hold', seat: p.seat, ...(on ? { mode: 'all' } : { on: false }) } as never, on ? 'holds priority' : 'lowers the hand'); return this; }
  /** Pass until this seat has priority (nothing resolves on the way unless everybody passed). */
  prio(seat: SeatId) {
    this.replies();
    for (let i = 0; i < 6 && this.snap?.stack.priority !== seat; i++) { const h = this.snap?.stack.priority; if (h == null) break; this.act({ kind: 'pass', seat: h }, 'pass'); this.replies(); }
    if (this.snap?.stack.priority !== seat) this.note(`SCRIPT: ${this.t.players[seat].name} did not get priority`);
    return this;
  }
  /** Cast (by hand-made mana unless `pay: 'lands'`), choosing these targets one question after another. `false` when refused. */
  casts(name: string, seat: SeatId = 0, o: CastHow & { at?: string | string[]; pay?: 'lands' | string[]; from?: ZoneId } = {}): boolean {
    const { at, pay, from, ...how } = o;
    this.prio(seat);
    // (Asked "could it be cast?", a cost nothing on the table pays is a no. Outside a try the app lets it through, to be paid by hand.)
    if (this.trying && pay === 'lands' && !this.payable(name, seat, how, from)) { this.note(`${name}: nothing here pays for it`); return false; }
    for (const n of at === undefined ? [] : Array.isArray(at) ? at : [at]) this.choose(seat, n);
    return this.put(name, seat, how, { ...(pay === 'lands' ? {} : { pay: pay ?? 'self' }), ...(from ? { from } : {}) });
  }
  private trying = false;
  private payable(name: string, seat: SeatId, how: CastHow, from?: ZoneId): boolean {
    const iid = this.findAny(name, seat, from), c = this.cost(iid, seat, how), key = String(seat);
    return !!c && !!autoPayment({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf, seat, c.parts, { pool: this.snap!.pool?.[key], tied: this.snap!.tied?.[key] }, { payFor: { kind: 'spell', iid } });
  }
  /** The abilities the engine lists for a permanent that are activated and make no mana; `nth` of them (0 first) is activated. */
  activate(name: string, nth = 0, seat: SeatId = 0, o: { at?: string | string[]; x?: number; pay?: 'lands' | string[]; mana?: boolean } = {}): boolean {
    this.prio(seat);
    for (const n of o.at === undefined ? [] : Array.isArray(o.at) ? o.at : [o.at]) this.choose(seat, n);
    const iid = this.t.cards[name] ? name : this.perms(name).find((i) => this.t.cards[i].controller === seat) ?? this.findAny(name, seat), c = this.t.cards[iid];
    const list = (this.behaviourOf(c.copyOf ?? c.defId)?.faces[c.faceIndex ?? 0]?.abilities ?? []).flatMap((a, i) => (a.kind === 'activated' && !!(a as { isManaAbility?: boolean }).isManaAbility === !!o.mana ? [i] : []));
    if (list[nth] === undefined) { this.note(`SCRIPT: ${name} has no activated ability ${nth}`); return false; }
    return this.use(iid, list[nth], seat, { ...(o.x !== undefined ? { x: o.x } : {}), ...(o.pay === 'lands' || o.mana ? {} : { pay: o.pay ?? 'self' }) });
  }
  /** Resolve the top of the stack; what it triggers waits on the stack. */
  resolve(times = 1) { for (let i = 0; i < times; i++) this.resolveTop(); return this; }
  /** Resolve everything. */
  all_() { this.settle(); return this; }
  /** On to a step of this turn (or 'next_turn'), resolving what comes. */
  go(until: Parameters<Stage['to']>[0]) { this.settle(); this.hands(false); if (until !== 'next_turn') this.hand(this.t.activeSeat); this.to(until); this.hands(); return this; }
  /** On to the next step of this name (of `seat`'s turn), everybody passing: what triggers there is on the stack, nothing of it has resolved. */
  upTo(step: string, seat?: SeatId) {
    this.settle(); this.hands();
    const from = `${this.t.turn} ${this.t.step}`;
    for (let i = 0; i < 400 && !this.crashed && !this.snap?.stuck; i++) {
      this.replies();
      if (`${this.t.turn} ${this.t.step}` !== from && this.t.step === step && (seat === undefined || this.t.activeSeat === seat)) return this;
      const h = this.snap?.stack.priority;
      if (!(h === null || h === undefined ? this.act({ kind: 'advance', seat: this.t.activeSeat, until: 'next_turn' }, 'goes on') : this.act({ kind: 'pass', seat: h }, 'pass'))) break;
    }
    this.note(`SCRIPT: never came to ${step}`); return this;
  }
  /** (Turns that end while an end step's triggers resolve count too: never one turn too far.) */
  override to(until: Parameters<Stage['to']>[0]) {
    if (until !== 'next_turn') return super.to(until);
    const turn = this.t.turn;
    for (let i = 0; i < 40 && this.t.turn === turn && !this.crashed && !this.snap?.stuck; i++) {
      this.settle();
      if (this.t.turn !== turn) break;
      const h = this.snap?.stack.priority;
      if (!(h !== null && h !== undefined && h !== this.t.activeSeat ? this.act({ kind: 'pass', seat: h }, 'pass') : this.act({ kind: 'advance', seat: this.t.activeSeat, until }, `goes to ${until}`))) break;
      this.replies();
    }
    this.settle(); return this;
  }
  /** On to a step of a later turn, that turn's active player being `seat`. */
  turnOf(seat: SeatId, step: Parameters<Stage['to']>[0] = 'main1') { this.settle(); this.hands(false); for (let i = 0; i < 8; i++) { this.to('next_turn'); if (this.t.activeSeat === seat) break; } if (this.t.step !== step) this.to(step); this.hands(); return this; }
  /** Declare attackers (blockers aren't declared yet: everybody can still act). A defender per attacker: a seat or a planeswalker's name. */
  attacks(who: (string | [string, SeatId | string])[], defender: SeatId = 1) {
    this.settle(); this.hands(false);
    if (this.t.step !== 'beginning_of_combat') this.to('beginning_of_combat');
    this.settle(); this.hand(this.t.activeSeat); this.attack(who, defender); return this.hands();
  }
  /** Declare blocks ([blocker, attacker]); damage isn't dealt yet. Call it with nothing for no blocks. */
  blocks(pairs: [string, string][] = []) { this.settle(); this.hands(false); this.hand(this.t.activeSeat); this.block(pairs); return this.hands(); }
  /** Combat damage (both steps with first strike) and on to the second main phase, resolving what triggers. */
  damage() { this.settle(); this.hands(false); this.to('main2'); return this.hands(); }
  private hand(seat: SeatId) { this.act({ kind: 'hold', seat, mode: 'all' }, 'holds priority'); }
  /** Put a commander of the command zone somewhere before the play, still a commander. */
  /** (Put there by the setup, a commander hasn't been cast: no tax for it.) */
  bring(name: string, seat: SeatId = 0, to: ZoneId = 'battlefield') { const c = this.t.cards[this.findAny(name, seat, 'command')], had = this.t.players[seat].commanderCasts[c.defId] ?? 0; this.setup({ type: 'move', seat, iids: [this.findAny(name, seat, 'command')], to }); const n = (this.t.players[seat].commanderCasts[c.defId] ?? 0) - had; if (n) this.setup({ type: 'commander_casts', seat, defId: c.defId, delta: -n }); return this; }
  counters(name: string, kind: string, n: number, seat: SeatId = 0) { this.setup({ type: 'counter', seat, iid: this.findAny(name, seat, 'battlefield'), kind, delta: n }); return this; }
  attached(name: string, to: string, seat: SeatId = 0, toSeat: SeatId = seat) { this.setup({ type: 'attach', seat, iid: this.findAny(name, seat, 'battlefield'), to: this.findAny(to, toSeat, 'battlefield') } as never); return this; }
  /** Something that may be refused: true when the engine took it. A question left open is cancelled and the table put back. */
  tries(f: () => boolean) { const was = this.t, k = this.errors.length; this.trying = true; const ok = f() && this.errors.length === k; this.trying = false; if (!ok && this.snap?.pending) this.act({ kind: 'cancel', seat: this.snap.pending.seat }, 'cancel'); if (!ok) this.t = was; return ok; }
  /** Remember the table (and the questions so far) under a name. */
  mark(name: string) { this.replies(); this.marks[name] = { t: this.t, asks: this.asks.length }; this.show(`at "${name}"`); return this; }

  // ---- reading the table ----
  read(f: Fact): unknown {
    const end = this.t; this.upto = Infinity;
    if (f.at) { const m = this.marks[f.at]; if (!m) return `no mark "${f.at}"`; this.t = m.t; this.upto = m.asks; }
    try { return f.see(this); } catch (e) { return `can't read: ${(e as Error).message}`; } finally { this.t = end; this.upto = Infinity; }
  }
  when() { return `${this.t.players[this.t.activeSeat].name} ${this.t.step}`; }
  life(seat: SeatId) { return this.t.players[seat].life; }
  /** (The table leaves a spell's card where it was until the spell resolves; for a reader it is on the stack.) */
  private onStack(i: string) { return !!this.snap?.stack.items.some((x) => x.kind === 'spell' && (x.source as { iid?: string }).iid === i); }
  handSize(seat: SeatId) { return this.t.players[seat].zones.hand.filter((i) => !this.onStack(i)).length; }
  /** Zone(s) all cards of this name are in, as "Opp battlefield", or "stack" (tokens gone: 'nowhere'). With several, a sorted list. */
  where(name: string): Plain { const got = this.t.players.flatMap((p) => (Object.keys(p.zones) as ZoneId[]).filter((z) => p.zones[z]).flatMap((z) => p.zones[z].filter((i) => this.is(i, name)).map((i) => (this.onStack(i) ? 'stack' : `${p.name} ${z}`)))).sort(); return got.length > 1 ? got : got[0] ?? 'nowhere'; }
  private is(i: string, name: string) { const c = this.t.cards[i], now = this.zoneOf(i) === 'battlefield' && this.snap ? this.chars(i)?.name : undefined; return this.name(i) === name || this.name(i).split(' // ').includes(name) || (!!c && now === name); }
  /** Permanents a seat controls with this name (as it is now or as printed). */
  perms(name: string, seat?: SeatId): string[] { return this.t.players.filter((p) => seat === undefined || p.seat === seat).flatMap((p) => p.zones.battlefield.filter((i) => this.is(i, name))); }
  count(name: string, seat?: SeatId) { return this.perms(name, seat).length; }
  one(name: string, seat?: SeatId) { const i = this.perms(name, seat)[0]; if (!i) throw new Error(`no ${name} on the battlefield`); return i; }
  controller(name: string) { return this.t.players[this.t.cards[this.one(name)].controller].name; }
  /** "3/4", or the type line when it isn't a creature. */
  pt(name: string, seat?: SeatId) { const c = this.chars(this.one(name, seat))!; return c.power === undefined || c.power === null || !c.typeLine.includes('Creature') ? c.typeLine : `${c.power}/${c.toughness}`; }
  types(name: string, seat?: SeatId) { return this.chars(this.one(name, seat))!.typeLine; }
  has(name: string, keyword: string, seat?: SeatId) { return this.chars(this.one(name, seat))!.keywords.some((k) => k.toLowerCase().startsWith(keyword.toLowerCase())); }
  counter(name: string, kind = '+1/+1', seat?: SeatId) { const i = this.perms(name, seat)[0]; return i ? this.t.cards[i].counters[kind] ?? 0 : 0; }
  tapped(name: string, seat?: SeatId) { return !!this.t.cards[this.one(name, seat)].tapped; }
  onto(name: string) { const a = this.t.cards[this.one(name)].attachedTo; return a ? this.label(a) : 'nothing'; }
  lost(seat: SeatId) { return !!this.t.players[seat].lost; }
  /** What is on the stack, bottom first, by source. */
  stack() { return this.snap?.stack.items.map((i) => i.source.name) ?? []; }
  /** Questions put to a seat so far (up to the mark), optionally of a kind and offering these names and not those. */
  askedOf(seat: SeatId, w: { kind?: Question['kind'] | Question['kind'][]; offers?: string[]; not?: string[]; words?: RegExp } = {}) {
    return this.asks.slice(0, this.upto).filter((a) => a.seat === seat && (!w.kind || ([] as string[]).concat(w.kind).includes(a.kind)) && (!w.words || w.words.test(a.text)) && (w.offers ?? []).every((n) => a.offers.some((o) => o === n || o.includes(n))) && (w.not ?? []).every((n) => !a.offers.some((o) => o === n || o.includes(n))));
  }
  get unused() { return this.ready.filter((r) => !r.used).map((r) => `${r.seat === undefined ? '' : `${this.t.players[r.seat].name}: `}${r.words}`); }
}
/** The name of a card on the battlefield is looked up as it is now; helpers for scenes. */
export const n = (k: number, c: string) => Array(k).fill(c) as string[];
export const scenes = (l: SeamScene[]) => l;
