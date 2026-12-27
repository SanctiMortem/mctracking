/**
 * The coverage census: one card at a time through the live engine, and every ability of it seen resolving.
 *
 * `runCard` puts the card on a full made-up board (kit.ts) and tries every way it can be used: cast it (each
 * alternative cost, each half, each face), activate each ability, walk the turn, fight, and then provoke each trigger
 * that hasn't gone off with the kind of event it waits for. The engine's own hook (rules/stack/watch.ts) says which
 * ability resolved and what it left to the players, so an ability is only "full" when it was seen to run.
 *
 * What it does not say: that what the ability did is right. That is the audits' job.
 */
import { askedFirst } from '../../stack/ask';
import { fixedRolls } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import type { CardDef, CastInfo, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import type { Ability, CardBehaviour, Effect, TriggerEvent } from '../../behaviour/types';
import { looseEnds } from '../../behaviour/types';
import { altCosts } from '../../engine/altCosts';
import { behaviourFor } from '../../engine/catalog';
import { isModalDfc, layoutOf } from '../../engine/halves';
import { SCENES } from './special';
import { asInstruction, rulesStep, snapshotOf, type RulesAction } from '../../engine/live';
import { withTokens } from '../../engine/tokens';
import { plainModes, type Answer, type Question } from '../../stack/resolve';
import { watch } from '../../stack/watch';
import { kinFor, type Kit } from './kit';

export type AbilityClass = 'full' | 'by_hand' | 'refused' | 'crash' | 'unread' | 'unseen';
export interface AbilityReport {
  /** `face.index` in the card's record (after keywords are spelled out). */
  key: string;
  kind: Ability['kind'];
  /** The kind of thing it is, for the report ("triggered: dies", "keyword: ward"). */
  what: string;
  cls: AbilityClass;
  why?: string;
  /** Where it was seen working (a scenario's name), so a second run can go straight there. */
  seen?: string;
  /** Its trigger was never provoked: its effects were run by putting it on the stack. */
  forced?: true;
  /** Instructions of it never carried out in any scenario (an "otherwise" part nobody took). */
  notReached?: string[];
}
export interface CardReport { name: string; id: string; source: 'council' | 'reader' | 'none'; cls: AbilityClass; abilities: AbilityReport[]; /** By-hand notes that belong to no one ability. */ notes: string[]; steps: number; /** The scenarios that proved it, the outer ones too: what the guard test runs again (`runCard`'s `route`). */ route?: string[]; /** How long it took (only on the way to the census's log). */ ms?: number }

/** A line that leaves something to the players, or says the engine couldn't tell. */
const BY_HAND = /by hand|the engine (doesn't|can't|didn't|couldn't)|can't tell|check that/i;
/** Lines that only tell what the engine did (it picked at random, it showed a card): nothing is left to anybody. */
const TOLD = /picked at random$|the engine shows everyone|looked at the top (card|\d+ cards); nothing|leaves the stack and returns to/i;
const leftToYou = (n: string) => !TOLD.test(n) && BY_HAND.test(asInstruction(n));
/** … but these only answer for how the lab paid ("paid their own way"), or for the made-up cards. */
const NOT_THE_CARD = /paid (it|for it|their|another) |the way they|may be a loop|the number its text limits the copy by|can't tell whether "cast" happened|the engine can't tell if (?:the mana spent to cast|mana from an? .* was spent to cast)/i;

const RANK: AbilityClass[] = ['crash', 'unread', 'unseen', 'refused', 'by_hand', 'full'];
export const worst = (cs: AbilityClass[]): AbilityClass => RANK.find((r) => cs.includes(r)) ?? 'full';

const eventKinds = (e: TriggerEvent): string[] => (e.on === 'any_of' ? e.events.flatMap(eventKinds) : [e.on]);
function whatOf(a: Ability): string {
  if (a.kind === 'triggered') return `triggered: ${eventKinds(a.event).join('/')}`;
  if (a.kind === 'keyword') return `keyword: ${a.name.toLowerCase()}`;
  if (a.kind === 'static' || a.kind === 'replacement') return `${a.kind}: ${a.effect.kind}`;
  if (a.kind === 'activated') return `activated${a.keyword ? `: ${a.keyword}` : ''}`;
  return a.kind;
}

/** Every instruction an ability holds, nested ones too. */
export function instructions(a: Ability): Effect[] {
  const out: Effect[] = [];
  const walk = (v: unknown, inEffects: boolean): void => {
    if (Array.isArray(v)) return v.forEach((x) => walk(x, inEffects));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    // (What only holds other instructions is judged by them.)
    if (inEffects && typeof o.kind === 'string' && !['choose_modes', 'choose_one', 'may', 'if', 'for_each'].includes(o.kind)) out.push(o as unknown as Effect);
    // (What a token, a grant or an emblem has are abilities of something else.)
    for (const [k, x] of Object.entries(o)) if (['effects', 'then', 'else', 'ifDo', 'ifNot', 'modes', 'options', 'otherwise'].includes(k)) walk(x, true);
  };
  if ('effects' in a && !(a.kind === 'activated' && a.isManaAbility)) walk(a.effects, true);
  return out;
}

/** Told every step of a card's run (rules/scripts/clauses/trace.ts); nothing is there in a census. */
export const labWatch: { step?: (lab: Lab, before: TableState, a: RulesAction, events: TableEvent[], error?: string) => void } = {};

interface Hit { manual: string[]; where: string; path: string[] }

export interface CensusCard { def: CardDef; behaviour: CardBehaviour | null; source: CardReport['source'] }

/** An ability run without its trigger: what it says about "that player" or "that creature" is empty then, so its notes don't count. */
const FORCED = 'put on the stack';

export class Lab {
  t: TableState;
  readonly kit: Kit;
  readonly behaviourOf: (id: string) => CardBehaviour | null;
  readonly hits = new Map<string, Hit[]>();
  readonly done = new Set<string>();
  readonly refusals = new Map<string, string>();
  readonly crashes = new Map<string, string>();
  readonly cardNotes = new Set<string>();
  readonly notesOf = new Map<string, Set<string>>();
  steps = 0;
  where = 'cast';
  /** The ability being tried: what a refusal or a crash belongs to. */
  focus = '';
  /** Objects chosen first when a question offers them, and whether optional parts are taken. */
  prefer: string[] = [];
  yes = true;
  /** Attack this player where there is a choice. */
  aim: string | undefined;
  /** Chosen as a target for what is being activated: not what its cost is paid with. */
  private targeted: string[] = [];
  private resolved: string[] = [];
  private seen = new Set<string>();

  /** The scenarios being run now, outer ones first. */
  private path: string[] = [];

  /** `route`: run only these scenarios (the ones that proved the card before). */
  constructor(readonly card: CensusCard, readonly route?: ReadonlySet<string>) {
    const { def, behaviour } = card;
    this.kit = kinFor(behaviour);
    const defs = [...this.kit.cards.map((c) => c.def).filter((d) => d.name !== def.name), def];
    const by: Record<string, CardBehaviour | null> = Object.fromEntries(this.kit.cards.map((c) => [c.def.id, c.behaviour ? behaviourFor({ ...c.def, oracleId: c.def.id }, { [c.def.id]: { name: c.def.name, faces: c.behaviour.faces } }) : behaviourFor(c.def, {})]));
    by[def.id] = behaviour;
    this.behaviourOf = withTokens((id: string) => by[id] ?? null);
    const find = (n: string) => defs.find((d) => d.name === n)!;
    const zones: [ZoneId, string[]][] = [['battlefield', this.kit.board], ['graveyard', this.kit.graveyard], ['hand', this.kit.hand], ['library', this.kit.library]];
    // Three seats, so "each other opponent" and "another player" have someone.
    const own = (n: string) => n !== def.name;
    const listOf = (seat: number) => [...(seat === 0 ? [def] : []), ...zones.flatMap(([z, l]) => (seat === 2 && z === 'battlefield' ? ['Lab Console', 'Lab Cousin', 'Lab Bear', 'Lab Relic', 'Lab Field', 'Forest', 'Island'] : l).filter(own).map(find))];
    let t = createTable(['You', 'Opp', 'Cara'].map((name, seat) => ({ name, deck: { deckId: `d${seat}`, name: 'lab', commanders: seat === 2 ? [] : [find('Lab Mythic')], library: listOf(seat).map((d) => ({ def: d, quantity: 1 })) } })));
    t = { ...t, phase: 'playing', turn: 4 };
    for (const seat of [0, 1, 2]) {
      const lib = [...t.players[seat].zones.library];
      const take = (n: string) => { const i = lib.findIndex((x) => t.defs[t.cards[x].defId].name === n); return i < 0 ? [] : lib.splice(i, 1); };
      if (seat === 0) t = apply(t, { type: 'move', seat, iids: take(def.name), to: 'hand' });
      for (const [z, l] of zones) if (z !== 'library') for (const n of (seat === 2 && z === 'battlefield' ? ['Lab Console', 'Lab Cousin', 'Lab Bear', 'Lab Relic', 'Lab Field', 'Forest', 'Island'] : l).filter(own)) {
        const got = take(n);
        if (got.length) t = apply(t, { type: 'move', seat, iids: got, to: z });
      }
      // Its commander, out on the battlefield.
      if (t.players[seat].zones.command[0]) t = apply(t, { type: 'move', seat, iids: [t.players[seat].zones.command[0]], to: 'battlefield' });
      const bf = t.players[seat].zones.battlefield, at = (n: string) => bf.find((x) => t.defs[t.cards[x].defId].name === n);
      for (const [n, host] of [['Lab Blade', 'Lab Kin'], ['Lab Cloak', 'Lab Cousin']]) if (at(n) && at(host)) t = apply(t, { type: 'attach', seat, iid: at(n)!, to: at(host)! });
      if (at('Lab Sage')) t = apply(t, { type: 'counter', seat, iid: at('Lab Sage')!, kind: 'loyalty', delta: 4 });
    }
    this.t = t;
    this.act({ kind: 'start' });
    this.drain();
  }

  // ── What was seen ──

  /** Run `fn` listening to the engine. */
  listen<T>(fn: () => T): T {
    const names = new Set([this.card.def.name, ...this.card.def.name.split(' // '), ...(this.card.def.faces ?? []).map((f) => f.name)]);
    watch.resolving = (item, outcome, manual) => {
      // Mana's own trigger ("when you spend this mana …") is put on the stack under the name of what made it.
      const spent = outcome === 'resolved' && [...names].some((n) => item.source.name === `${n} (mana spent)`);
      if (spent) (this.card.behaviour?.faces ?? []).forEach((f, face) => f.abilities.forEach((x, i) => { if (x.kind === 'triggered' && eventKinds(x.event).includes('mana_spent')) this.hit(`${face}.${i}`, manual); }));
      if (!item.ability || !names.has(item.source.name) || outcome === 'needs_answer') return;
      const key = `${item.ability.face}.${item.ability.index}`;
      if (outcome === 'resolved') this.hit(key, manual);
      this.resolved.push(key);
    };
    watch.effect = (item, e) => { if (names.has(item.source.name)) this.done.add(JSON.stringify(e)); };
    watch.mana = (iid, face, index) => { if (this.t.cards[iid]?.defId === this.card.def.id) this.hit(`${face}.${index}`, []); };
    try { return fn(); } finally { watch.resolving = undefined; watch.effect = undefined; watch.mana = undefined; }
  }
  hit(key: string, manual: string[]) {
    const l = this.hits.get(key) ?? [];
    l.push({ manual: manual.filter(leftToYou), where: this.where, path: [...this.path] });
    this.hits.set(key, l);
  }
  isSeen(key: string) { return !!this.hits.get(key)?.length; }

  // ── The table ──

  get snap() { return snapshotOf(this.t); }
  name(iid: string) { return this.t.defs[this.t.cards[iid]?.defId ?? '']?.name ?? iid; }
  /** The card under test, wherever it is now (its id changes with the zone where ids hide). */
  me(zone?: ZoneId): string | undefined {
    for (const p of this.t.players) for (const z of zone ? [zone] : (['battlefield', 'hand', 'graveyard', 'exile', 'command', 'library'] as ZoneId[])) {
      const i = p.zones[z].find((x) => this.t.cards[x].defId === this.card.def.id && !this.t.cards[x].copyOf);
      if (i) return i;
    }
    return undefined;
  }
  find(name: string, seat: SeatId, zone: ZoneId = 'battlefield') { return this.t.players[seat].zones[zone].find((x) => this.name(x) === name); }
  /** The card in that player's hand, brought there from their library or graveyard when it isn't. */
  fetch(name: string, seat: SeatId = 0): string | undefined {
    const away = this.find(name, seat, 'hand') ? undefined : this.find(name, seat, 'library') ?? this.find(name, seat, 'graveyard');
    if (away) this.setup({ type: 'move', seat, iids: [away], to: 'hand' });
    return this.find(name, seat, 'hand');
  }
  /** Set the table by hand; a card that has left the table by now is skipped (the scenario then simply doesn't happen). */
  setup(...es: TableEvent[]) {
    for (const e of es) {
      if ('iids' in e && e.iids) { const iids = e.iids.filter((x) => x && this.t.cards[x]); if (iids.length) this.t = apply(this.t, { ...e, iids } as TableEvent); continue; }
      if ('iid' in e && (!e.iid || !this.t.cards[e.iid])) continue;
      this.t = apply(this.t, e);
    }
  }

  act(a: RulesAction): boolean {
    this.steps++;
    this.resolved = [];
    let r;
    try { r = rulesStep(this.t, a, this.behaviourOf, fixedRolls(20, 1, 1, 1)); } catch (err) { this.crashes.set(this.focus, `${this.where}: ${(err as Error).message}`); return false; }
    if (r.error) { labWatch.step?.(this, this.t, a, [], r.error); this.refusals.set(this.focus, r.error); return false; }
    const before = this.t;
    for (const e of r.events) this.t = apply(this.t, e);
    labWatch.step?.(this, before, a, r.events);
    const s = this.snap;
    for (const n of s?.recent ?? []) {
      if (this.seen.has(n)) continue;
      this.seen.add(n);
      if (this.where === FORCED || !BY_HAND.test(n) || TOLD.test(n) || NOT_THE_CARD.test(n) || /^Lab \w+: /.test(n)) continue;
      const keys = this.resolved.length ? this.resolved : this.focus ? [this.focus] : [];
      if (!keys.length) { this.cardNotes.add(n); if (process.env.LAB_SAY) console.log(this.where, "→", n); }
      for (const k of keys) this.notesOf.set(k, (this.notesOf.get(k) ?? new Set()).add(n));
    }
    if (s?.stuck) { this.crashes.set(this.focus, `${this.where}: stuck on ${s.stuck.what}`); return false; }
    return true;
  }
  answer(q: Question): Answer {
    const first = (among: string[], n: number) => [...among].sort((a, b) => Number(this.prefer.includes(b)) - Number(this.prefer.includes(a))).slice(0, n);
    switch (q.kind) {
      case 'may': return this.yes;
      case 'pay': return this.yes ? ({ self: true } as Answer) : false;
      // A cost is paid with something else than what was just targeted, and not with the card itself.
      case 'choose_objects': if (askedFirst(q.ask)?.key.startsWith('cost')) { const own = this.card.def.id; return [...q.among].sort((a, b) => this.worth(a, own) - this.worth(b, own)).slice(0, Math.max(q.min, 1)); }
        return first(q.among, Math.max(q.min, this.yes || q.min ? Math.min(1, q.max) : 0));
      case 'order_library': return { top: q.cards.slice(0, 1), away: q.cards.slice(1) };
      case 'choose_option': { const k = this.aim ? q.options.findIndex((o) => o.includes(this.aim!)) : -1; if (k >= 0) return k; const split = this.aim ? (q.optionAsks ?? []).findIndex((o) => o?.key === 'opt.splitUp') : -1; if (split >= 0) return split; }
        return this.yes ? 0 : q.options.length - 1;
      case 'search': return this.yes ? q.among.slice(0, q.max) : q.among.slice(0, q.min ?? 0);
      case 'number': return Math.min(2, q.max ?? 2);
      case 'dig': return { top: q.fit.slice(0, Math.max(q.min, this.yes ? Math.min(1, q.max) : 0)), away: q.cards };
      // ("Flip again until …": the coin that keeps it going comes up a few times, not for ever.)
      case 'roll': return this.yes && !(q.sides === 2 && ++this.flips > 12) ? q.sides : 1;
      case 'choose_modes': { if (q.repeat) return plainModes(q, Math.max(q.min, q.max)); const ok = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]); return (this.yes ? ok : [...ok].reverse()).slice(0, this.yes ? Math.max(q.min, q.max) : Math.max(q.min, 1)).sort(); }
      case 'order_items': return q.items.map((i) => i.id);
      case 'divide': return q.preset;
    }
  }
  private flips = 0;
  private worth(iid: string, own: string) { return (this.prefer.includes(iid) || this.targeted.includes(iid) ? 4 : 0) + (this.t.cards[iid]?.defId === own ? 2 : 0) + (/Console/.test(this.name(iid)) ? 1 : 0); }
  /** Other answers to try when the first is refused ("total power 1, crew needs 3"; "one mode only"). */
  private others(q: Question): Answer[] {
    if (q.kind === 'choose_objects') return [...[2, 3, 5, q.max].filter((n) => n <= q.max && n <= q.among.length).map((n) => q.among.slice(0, n)), ...q.among.slice(0, 12).map((x) => [x]), ...(q.max >= q.among.length ? [q.among] : []), [...new Map(q.among.map((x) => [this.name(x), x])).values()].slice(-q.max)];
    if (q.kind === 'pay') return [true, false];
    if (q.kind === 'number') return [1, 0];
    if (q.kind === 'choose_modes') return q.options.map((_, i) => [String(i)]);
    if (q.kind === 'search') return [q.among.slice(0, 1), []];
    if (q.kind === 'choose_option') return q.options.map((_, i) => i);
    if (q.kind === 'may') return [!this.yes];
    return [];
  }
  reply(): boolean {
    const s = this.snap!, q = s.private[String(s.pending!.seat)]?.question;
    if (!q) { this.crashes.set(this.focus, `${this.where}: asked "${s.pending!.text}" with no question`); return false; }
    const seat = s.pending!.seat, had = this.refusals.get(this.focus);
    for (const a of [this.answer(q), ...this.others(q)]) if (this.act({ kind: 'answer', seat, answer: a })) { if (askedFirst(q.ask)?.key.startsWith('target')) this.targeted = Array.isArray(a) ? a.map(String) : []; if (had === undefined) this.refusals.delete(this.focus); else this.refusals.set(this.focus, had); return true; }
    this.act({ kind: 'cancel', seat });
    return false;
  }
  /** Answer and pass until the stack is empty and nothing is asked. */
  drain(limit = 150) {
    const yes = this.yes;
    try { this.drained(limit); } finally { this.yes = yes; }
  }
  private drained(limit: number) {
    for (let i = 0; i < limit; i++) {
      // ("If the player pays, they may copy this spell": who always says yes never comes to an end of it.)
      if (i === limit / 2) this.yes = false;
      const s = this.snap;
      if (!s || s.stuck || this.crashes.has(this.focus)) return;
      if (s.pending) { if (!this.reply()) return; continue; }
      if (!s.stack.items.length || s.stack.priority == null) return;
      if (!this.act({ kind: 'pass', seat: s.stack.priority })) return;
    }
    this.crashes.set(this.focus, `${this.where}: not settled after ${limit} steps`);
  }
  /** Try something on a copy of the table: the table is put back afterwards unless `keep`. */
  branch(where: string, fn: () => void, keep = false) {
    if (this.route && !this.route.has(where)) return;
    const saved = this.t, w = this.where, p = this.prefer, y = this.yes;
    this.where = where;
    this.path.push(where);
    try { fn(); } finally { if (!keep) this.t = saved; this.path.pop(); this.where = w; this.prefer = p; this.yes = y; }
  }
  /** Pass on until `stop` holds (at most `max` passes); everything attacks when `attack` says so. */
  walk(stop: () => boolean, o: { max?: number; attackers?: (among: string[]) => string[]; blockers?: (among: string[]) => string[] } = {}) {
    for (let i = 0; i < (o.max ?? 90) && !stop(); i++) {
      const s = this.snap;
      if (!s || s.stuck || this.crashes.has(this.focus) || this.t.players.filter((p) => !p.lost).length < 2) return;
      if (s.pending) {
        const q = s.private[String(s.pending.seat)]?.question;
        if (s.pending.kind === 'combat' && q?.kind === 'choose_objects') {
          const pick = s.pending.seat === this.t.activeSeat ? o.attackers : o.blockers;
          const want = pick ? pick(q.among).slice(0, q.max) : q.among.slice(0, q.min);
          const had = this.refusals.get(this.focus);
          if (this.act({ kind: 'answer', seat: s.pending.seat, answer: want })) continue;
          if (had === undefined) this.refusals.delete(this.focus);
        }
        if (!this.reply()) return;
        continue;
      }
      if (!this.act({ kind: 'pass', seat: s.stack.priority ?? this.t.activeSeat })) return;
    }
  }
  toMain(seat: SeatId) {
    if (this.t.activeSeat === seat && this.t.step === 'main1' && !this.snap?.stack.items.length) return;
    const turn = this.t.turn;
    this.walk(() => this.t.activeSeat === seat && this.t.step === 'main1' && (this.t.turn !== turn || seat !== this.t.activeSeat) && !this.snap?.stack.items.length && !this.snap?.pending, { max: 200 });
  }
  /** A face-down creature of yours, on the battlefield since before (its id). */
  mask(up = false): string | undefined {
    const h = this.find('Lab Mask', 0, 'hand');
    if (!h || !this.cast(h, 0, { faceDown: 'morph' })) return undefined;
    this.drain();
    const iid = this.t.players[0].zones.battlefield.find((x) => this.t.cards[x].defId === 'Lab Mask');
    if (up && iid && this.act({ kind: 'turn_face_up', seat: 0, iid, pay: { self: true } })) this.drain();
    return iid;
  }
  /** Take a seat's creatures and planeswalkers away, so nothing blocks. */
  clear(...seats: SeatId[]) { for (const s of seats) this.setup({ type: 'move', seat: s, iids: this.t.players[s].zones.battlefield.filter((x) => /Creature|Planeswalker/.test(this.t.defs[this.t.cards[x].defId]?.typeLine ?? '')), to: 'exile' }); }
  /** Put a spell of `seat` (or its console's trigger, `trigger`) on the stack, aimed at your commander when it can be, and give you priority. */
  stackUp(name: string, seat: SeatId): boolean {
    if (seat) this.toMain(seat);
    const was = this.prefer;
    this.prefer = [this.find('Lab Mythic', 0), this.find('Lab Kin', 0)].filter((v): v is string => !!v);
    if (name !== 'trigger' && !this.find(name, seat, 'hand')) this.fetch(name, seat);
    const card = name === 'trigger' ? undefined : this.find(name, seat, 'hand');
    const iid = this.find('Lab Console', seat);
    const up = card ? this.cast(card, seat) : !!iid && this.act({ kind: 'put_ability', seat, iid, index: this.kit.buttons.indexOf('damage'), face: 0 });
    for (let i = 0; i < 6 && up && this.snap?.pending; i++) if (!this.reply()) break;
    this.prefer = was;
    for (let i = 0; i < 4 && this.snap?.stack.items.length && this.snap.stack.priority !== 0; i++) if (!this.act({ kind: 'pass', seat: this.snap.stack.priority! })) break;
    return up && !!this.snap?.stack.items.length && this.snap.stack.priority === 0;
  }
  /** One of the console's abilities, for any seat at any time. */
  press(button: string, seat: SeatId = 0, aim: (string | undefined)[] = []) {
    const iid = this.t.players[seat].zones.battlefield.find((x) => this.name(x) === 'Lab Console');
    if (!iid) return;
    const was = this.prefer;
    this.prefer = aim.filter((x): x is string => !!x);
    if (this.act({ kind: 'put_ability', seat, iid, index: this.kit.buttons.indexOf(button), face: 0 })) this.drain();
    this.prefer = was;
  }
  cast(iid: string, seat: SeatId = 0, info: CastInfo = {}): boolean {
    if (!this.act({ kind: 'cast', seat, iid, pay: { self: true }, info: { x: 3, ...info } })) return false;
    return true;
  }
}

// ── The scenarios ──

/** What may be on the stack for it to answer: whose, and which card. */
const ANSWERS = [['answering a creature spell', 'Lab Cousin', 1], ['answering an instant aimed at your commander', 'Lab Bolt', 1], ['answering an enchantment', 'Lab Rune', 1], ['answering your own spell', 'Lab Bolt', 0], ['answering your own creature spell', 'Lab Cousin', 0], ['answering an ability', 'trigger', 1], ['answering your own ability', 'trigger', 0]] as const;

/** Ways of casting it: plain, each alternative cost, each half, the back face. */
function castings(lab: Lab, iid: string): { label: string; info: CastInfo }[] {
  const { def, behaviour } = lab.card, out: { label: string; info: CastInfo }[] = [{ label: 'cast', info: {} }];
  const s = lab.snap!;
  for (const a of altCosts({ table: lab.t, overlay: s.overlay }, lab.behaviourOf, lab.t.cards[iid].owner, iid)) out.push({ label: `cast (${a.alt})`, info: { alt: a.alt, ...(a.mana ? { altCost: a.mana } : {}) } });
  const layout = layoutOf(def);
  if (layout === 'split' || layout === 'adventure' || layout === 'room') out.push({ label: 'cast (second half)', info: { half: 1 } });
  if (behaviour?.faces.some((f) => f.abilities.some((a) => a.kind === 'keyword' && /^fuse$/i.test(a.name)))) out.push({ label: 'cast (fused)', info: { half: 'fuse' } });
  if (isModalDfc(def)) out.push({ label: 'cast (back face)', info: { face: 1 } });
  if (behaviour?.faces[0]?.abilities.some((a) => a.kind === 'keyword' && /^kicker|multikicker$/i.test(a.name))) out.push({ label: 'cast (kicked)', info: { kicked: 1 } });
  const down = behaviour?.faces[0]?.abilities.find((a) => a.kind === 'keyword' && /^(morph|megamorph|disguise)$/i.test(a.name));
  if (down && down.kind === 'keyword') out.push({ label: 'cast (face down)', info: { faceDown: down.name.toLowerCase() as 'morph' } });
  return out;
}

const spellKeys = (b: CardBehaviour | null) => (b?.faces ?? []).flatMap((f, face) => f.abilities.flatMap((a, i) => (a.kind === 'spell' ? [`${face}.${i}`] : [])));

/** The card's report. `route`: only by the scenarios that proved it before, stopping once every ability was seen (the guard test). */
export function runCard(card: CensusCard, route?: string[]): CardReport {
  const lab = new Lab(card, route && new Set(route));
  const b = card.behaviour;
  const abilities = (b?.faces ?? []).flatMap((f, face) => f.abilities.map((a, index) => ({ key: `${face}.${index}`, face, index, a })));
  const triggers = abilities.filter((x) => x.a.kind === 'triggered') as { key: string; face: number; index: number; a: Extract<Ability, { kind: 'triggered' }> }[];
  const proved = () => !!route && abilities.every((x) => !['spell', 'activated', 'triggered'].includes(x.a.kind) || lab.isSeen(x.key));
  const unseen = () => triggers.filter((x) => !lab.isSeen(x.key));
  const typeLine = card.def.faces?.[0]?.typeLine ?? card.def.typeLine ?? '';
  const front = typeLine.split(' // ')[0].split(' — ')[0];
  const isLand = /\bLand\b/.test(front), isSpell = /\b(Instant|Sorcery)\b/.test(front);

  lab.listen(() => {
    // The first main phase of the turn it starts in (`toMain` would go a whole round).
    lab.walk(() => lab.t.step === 'main1' && !lab.snap?.stack.items.length && !lab.snap?.pending);
    const start = lab.t;
    const spells = spellKeys(b);
    const hand = lab.me('hand')!;

    /** Every activated ability of the face that is up, once more each while it hasn't been seen. */
    const tryAll = (label: string) => {
      const iid = lab.me('battlefield');
      if (iid) for (const x of abilities) if (x.a.kind === 'activated' && x.face === lab.t.cards[iid].faceIndex && !lab.isSeen(x.key)) lab.branch(label, () => { lab.focus = x.key; if (lab.act({ kind: 'activate', seat: 0, iid, index: x.index, face: x.face, pay: { self: true }, x: 3 })) { lab.drain(); if (x.a.kind === 'activated' && x.a.isManaAbility && !lab.snap?.pending) lab.hit(x.key, []); } });
    };
    // Cast (or play) it, every way it can be.
    let field: TableState | null = null;
    const landed = () => { if (!field && lab.me('battlefield') && lab.t.cards[lab.me('battlefield')!].faceIndex === 0 && !lab.t.cards[lab.me('battlefield')!].faceDown) field = lab.t; };
    if (isLand) lab.branch('played', () => { if (lab.act({ kind: 'play_land', seat: 0, iid: hand })) { lab.drain(); landed(); } });
    for (const c of castings(lab, hand).slice(isLand ? 1 : 0)) for (const yes of [true, false]) {
      if (!yes && !isSpell && c.label !== 'cast') continue;
      lab.branch(c.label, () => { lab.yes = yes; lab.focus = isSpell ? spells[c.info.half === 1 || c.info.face === 1 ? 1 : 0] ?? '' : ''; if (lab.cast(hand, 0, c.info)) { lab.drain(); landed(); } });
    }
    // In answer to a spell or an ability on the stack ("counter target spell", "copy target spell"), and in a fight.
    const flash = !isSpell && !isLand && triggers.some((x) => !lab.isSeen(x.key)) && b?.faces[0]?.abilities.some((a) => a.kind === 'keyword' && /^flash$/i.test(a.name));
    const wanting = () => (isSpell ? spells.some((k) => !lab.isSeen(k)) : !!flash && triggers.some((x) => eventKinds(x.a.event).includes('enters') && !lab.isSeen(x.key)));
    for (const [label, name, seat] of ANSWERS) {
      if (!(isSpell || flash) || !wanting()) break;
      lab.branch(label, () => {
        if (!lab.stackUp(name, seat)) return;
        const mine = lab.me('hand');
        for (const c of mine ? castings(lab, mine) : []) lab.branch(`${label}, ${c.label}`, () => { lab.focus = isSpell ? spells.find((k) => !lab.isSeen(k)) ?? '' : ''; if (lab.cast(mine!, 0, c.info)) lab.drain(); });
      });
    }
    for (const seat of [0, 1]) for (const step of ['declare_attackers', 'declare_blockers']) if ((isSpell || flash) && wanting()) lab.branch(`cast in ${seat ? 'an opponent’s' : 'your'} combat`, () => {
      lab.focus = ''; if (seat) lab.toMain(1);
      lab.walk(() => lab.t.step === step && lab.snap?.stack.priority === 0 && !lab.snap.pending, { attackers: (a) => a, blockers: (a) => a.slice(0, 2) });
      const mine = lab.me('hand'); lab.focus = isSpell ? spells.find((k) => !lab.isSeen(k)) ?? '' : '';
      if (mine && lab.t.step === step && lab.cast(mine)) lab.drain();
    });
    // The back face of a modal double-faced card, when it is a land; the spell on a prepared creature.
    const backLand = isModalDfc(card.def) && /\bLand\b/.test(card.def.faces?.[1]?.typeLine ?? '');
    if (backLand) lab.branch('played (back face)', () => { if (lab.act({ kind: 'play_land', seat: 0, iid: hand, face: 1 })) { lab.drain(); lab.toMain(1); lab.toMain(0); tryAll('activated on its other face'); } });

    // A back face that is a permanent spell: cast that way, then a turn later what it can do.
    if (isModalDfc(card.def) && !backLand && abilities.some((x) => x.face === 1 && !lab.isSeen(x.key))) lab.branch('cast (back face), a turn later', () => {
      if (!lab.cast(hand, 0, { face: 1 })) return;
      lab.drain(); lab.toMain(1); lab.toMain(0);
      const iid = lab.me('battlefield');
      if (iid && /Planeswalker/.test(card.def.faces?.[1]?.typeLine ?? '')) lab.setup({ type: 'counter', seat: 0, iid, kind: 'loyalty', delta: 30 });
      tryAll('activated on its back face');
    });

    // What needs one exact situation: its own hand-set scene, first of all (the general ones then have less to find).
    const runScene = (from: TableState) => {
      const scene = SCENES[card.def.name];
      if (!scene) return;
      lab.t = from; lab.focus = '';
      const at = () => lab.me('battlefield');
      lab.branch('its own scene', () => scene.run({
        lab, at,
        use: (key, x) => { const iid = at(), [face, index] = key.split('.').map(Number); lab.focus = key; const ok = !!iid && lab.act({ kind: 'activate', seat: 0, iid, index, face, pay: { self: true }, x }); if (ok) lab.drain(); lab.focus = ''; return ok; },
        fight: (attackers = (a) => a, blockers) => lab.walk(() => lab.t.step === 'main2' || lab.t.step === 'end', { attackers, blockers }),
        turn: (seat) => lab.toMain(seat),
      }));
      lab.t = from; lab.focus = '';
    };
    if (SCENES[card.def.name]?.hand) runScene(start);

    // From the graveyard (flashback, escape, disturb, unearth) and what works from the hand or graveyard.
    for (const zone of ['hand', 'graveyard', 'exile'] as const) lab.branch(`from the ${zone}`, () => {
      if (zone !== 'hand') { lab.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [hand], to: zone }] }); lab.drain(); }
      const iid = lab.me(zone);
      if (!iid) return;
      if (zone === 'graveyard') for (const c of castings(lab, iid).slice(1).filter((x) => x.info.alt || (x.info.half === 1 && b?.faces[1]?.abilities.some((a) => a.kind === 'keyword' && /^aftermath$/i.test(a.name))))) lab.branch(`${c.label} from the graveyard`, () => { lab.focus = (c.info.half === 1 ? spells[1] : spells[0]) ?? ''; if (lab.cast(iid, 0, c.info)) lab.drain(); });
      for (const x of abilities) if (x.a.kind === 'activated' && x.a.zone === zone) lab.branch(`activated from the ${zone}`, () => { lab.focus = x.key; if (lab.act({ kind: 'activate', seat: 0, iid, index: x.index, face: x.face, pay: { self: true }, x: 3 })) {
        lab.drain();
        // Mana, and special actions (foretell, plot, suspend, 116.2): done at once, never on the stack.
        if (x.a.kind === 'activated' && (x.a.isManaAbility || ['foretell', 'plot', 'suspend'].includes(x.a.keyword ?? ''))) lab.hit(x.key, []);
        if (x.a.kind === 'activated' && x.a.keyword === 'suspend') lab.branch('suspended', () => {
          const out = lab.me('exile');
          for (const y of abilities) if (out && y.a.kind === 'activated' && y.a.zone === 'exile') lab.branch('activated while suspended', () => { lab.focus = y.key; if (lab.act({ kind: 'activate', seat: 0, iid: out, index: y.index, face: y.face, pay: { self: true } })) lab.drain(); });
          if (out) lab.setup({ type: 'counter', seat: 0, iid: out, kind: 'time', delta: 1 - (lab.t.cards[out].counters.time ?? 0) });
          lab.focus = ''; lab.toMain(1); lab.toMain(0);
        });
      } });
    });
    // From the hand in combat: ninjutsu, bloodrush, channel on an attacker.
    const inFight = abilities.filter((x) => x.a.kind === 'activated' && x.a.zone === 'hand' && !lab.isSeen(x.key));
    if (inFight.length) lab.branch('from the hand in combat', () => {
      lab.clear(1);
      for (const step of ['declare_attackers', 'declare_blockers']) {
        lab.focus = ''; lab.walk(() => lab.t.step === step && lab.snap?.stack.priority === 0 && !lab.snap.pending, { attackers: (a) => a });
        for (const x of inFight) if (!lab.isSeen(x.key) && lab.me('hand')) lab.branch(`from the hand in combat (${step})`, () => { lab.focus = x.key; if (lab.act({ kind: 'activate', seat: 0, iid: lab.me('hand')!, index: x.index, face: x.face, pay: { self: true }, x: 1 })) lab.drain(); });
      }
    });

    if (proved()) return;
    // On the battlefield.
    lab.t = field ?? start;
    lab.focus = '';
    if (!field && !isSpell) { lab.setup({ type: 'move', seat: 0, iids: [hand], to: 'battlefield' }); lab.where = 'put onto the battlefield'; }
    const at = () => lab.me('battlefield');
    if (!isSpell && at()) {
      // Next turn, so it isn't summoning sick; with every kind of counter it counts.
      const quiet = lab.t;
      lab.where = 'as turns go by';
      lab.toMain(1); lab.toMain(0);
      lab.where = 'on the battlefield';
      if (proved()) return;
      if (!at()) lab.t = quiet;
      const ready = lab.t;
      if (!SCENES[card.def.name]?.hand) runScene(ready);
      const stocked = () => { const iid = at(); if (iid) for (const c of new Set(['charge', '+1/+1', ...lab.kit.counters])) if (!/loyalty|lore|time|^any$|poison|energy|experience|rad|^-/.test(c)) lab.setup({ type: 'counter', seat: 0, iid, kind: c, delta: 12 }); };
      const busy = () => { for (const p of ['gain', 'draw2', 'drain', 'token', 'treasure', 'counters']) lab.press(p); lab.press('destroy', 0, [lab.find('Lab Bear', 0)]); lab.press('destroy', 0, [lab.find('Lab Bear', 1)]); lab.press('sacrifice', 0, [lab.find('Lab Elf', 0)]); lab.press('discard'); for (const n of ['Lab Bolt', 'Lab Rite', 'Lab Cousin']) { const c = lab.find(n, 0, 'hand'); if (c && lab.cast(c)) lab.drain(); } };
      const loyal = () => { const iid = at(); if (iid && (lab.t.cards[iid].counters.loyalty !== undefined || /Planeswalker/.test(card.def.faces?.[lab.t.cards[iid].faceIndex]?.typeLine ?? ''))) lab.setup({ type: 'counter', seat: 0, iid, kind: 'loyalty', delta: 30 }); };
      const rich = () => {
        for (const p of ['hoard', 'crowd', 'food', 'clue', 'tapped']) lab.press(p);
        for (const x of lab.kit.board) for (const iid of lab.t.players[0].zones.library.filter((y) => lab.name(y) === x && /^Basic/.test(lab.t.defs[lab.t.cards[y].defId].typeLine ?? ''))) lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'battlefield' });
        lab.setup({ type: 'poison', seat: 1, delta: 4 } as TableEvent, { type: 'tap', seat: 0, iids: lab.t.players[0].zones.battlefield.filter((x) => lab.t.cards[x].isToken).slice(0, 40), tapped: true });
      };
      const settings: [string, () => void][] = [
        ['activated', loyal],
        ['activated with counters on it', stocked],
        ['activated after a busy turn', () => { stocked(); busy(); }],
        ['activated after attacking', () => { stocked(); lab.walk(() => lab.t.step === 'main2', { attackers: (a) => a.filter((x) => x !== at()).slice(0, 4) }); }],
        ['activated in combat', () => { stocked(); lab.walk(() => lab.t.step === 'declare_blockers' && lab.snap?.stack.priority === 0 && !lab.snap.pending, { attackers: (a) => a }); }],
        // (Two of theirs block, one each: what looks at two blocking creatures.)
        ['activated as two block', () => { lab.walk(() => lab.t.step === 'declare_blockers' && lab.snap?.stack.priority === 0 && !lab.snap.pending, { attackers: (x) => x, blockers: (x) => x.slice(0, 2) }); }],
        ['activated while behind', () => { stocked(); lab.setup({ type: 'counter', seat: 1, iid: lab.find('Lab Kin', 1)!, kind: 'charge', delta: 1 }); const mine = lab.t.players[0].zones.battlefield.filter((x) => x !== at() && /^(Plains|Island|Swamp|Mountain|Forest)$/.test(lab.name(x))).slice(0, 6); lab.setup({ type: 'move', seat: 0, iids: mine, to: 'graveyard' }); lab.setup({ type: 'life', seat: 0, delta: -30 }); }],
        ['activated as it arrived', () => { lab.t = quiet; }],
        ['activated after a massacre', () => { lab.press('crowd'); for (const x of lab.t.players[0].zones.battlefield.filter((y) => lab.t.cards[y].isToken).slice(0, 6)) lab.press('destroy', 0, [x]); lab.setup({ type: 'move', seat: 0, iids: lab.t.players[0].zones.library.slice(8), to: 'graveyard' }); }],
        ['activated with a face-down creature', () => lab.mask()],
        ['activated once attached', () => { stocked(); wake(); }],
        ...ANSWERS.map(([label, name, seat]) => [label.replace('answering', 'activated, answering'), () => { lab.stackUp(name, seat); }] as [string, () => void]),
        ['activated on the opponent’s turn', () => { stocked(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'declare_blockers' && lab.snap?.stack.priority === 0, { max: 200, attackers: (a) => a.slice(0, 2) }); }],
        ['activated with a crowd', () => { rich(); const iid = at(); for (const c of lab.kit.counters) if (iid && !/loyalty|lore|time|^any$|poison|energy|^[-+]/.test(c)) lab.setup({ type: 'counter', seat: 0, iid, kind: c, delta: 60 }); lab.setup({ type: 'tap', seat: 0, iids: lab.t.players[0].zones.battlefield.filter((x) => lab.t.cards[x].isToken).slice(-14), tapped: false }); }],
      ];
      /** Make it ready to fight: crewed, saddled, a land that became a creature, attached to your commander. */
      const wake = () => {
        const was = lab.prefer;
        for (const x of abilities) {
          const iid = at();
          if (!iid || x.a.kind !== 'activated' || (x.a.zone ?? 'battlefield') !== 'battlefield' || x.face !== lab.t.cards[iid].faceIndex) continue;
          if (!/^(crew|saddle|equip|reconfigure)$/.test(x.a.keyword ?? '') && !x.a.effects.some((e) => e.kind === 'attach' || (e as { kind: string }).kind === 'becomes' || (e as { kind: string }).kind === 'animate')) continue;
          lab.prefer = [lab.find('Lab Mythic', 0)!].filter(Boolean);
          if (lab.act({ kind: 'activate', seat: 0, iid, index: x.index, face: x.face, pay: { self: true } })) lab.drain();
        }
        lab.prefer = was;
        // What it was crewed or saddled with is tapped: ready again, so the attack isn't it alone.
        lab.setup({ type: 'tap', seat: 0, iids: lab.t.players[0].zones.battlefield.filter((x) => lab.t.cards[x].tapped && /Creature/.test(lab.t.defs[lab.t.cards[x].defId]?.typeLine ?? '')), tapped: false });
      };
      const face = () => lab.t.cards[at()!]?.faceIndex ?? 0;
      const tryActivated = (label: string) => {
        for (const x of abilities) {
          if (x.a.kind !== 'activated' || (x.a.zone ?? 'battlefield') !== 'battlefield' || lab.isSeen(x.key) || x.face !== (at() ? face() : -1)) continue;
          const a = x.a;
          for (const yes of [true, false]) lab.branch(label, () => {
            const iid = at();
            if (!iid) return;
            if (lab.t.cards[iid].tapped && !a.costs.some((c) => c.kind === 'untap')) lab.setup({ type: 'tap', seat: 0, iids: [iid], tapped: false });
            if (a.costs.some((c) => c.kind === 'untap')) lab.setup({ type: 'tap', seat: 0, iids: [iid], tapped: true });
            lab.yes = yes; lab.focus = x.key;
            // A host for "attached to" is another creature than its own, and never the card itself.
            lab.prefer = [lab.find('Lab Cousin', 0), lab.find('Lab Kin', 1)].filter((v): v is string => !!v);
            if (!lab.act({ kind: 'activate', seat: 0, iid, index: x.index, face: x.face, pay: { self: true }, x: 3 })) return;
            lab.drain();
            if (a.isManaAbility && !lab.snap?.pending) lab.hit(x.key, []);
          });
        }
      };
      for (const [label, prepare] of settings) {
        if (!abilities.some((x) => x.a.kind === 'activated' && (x.a.zone ?? 'battlefield') === 'battlefield' && !lab.isSeen(x.key))) break;
        lab.t = ready;
        lab.focus = '';
        lab.branch(label, () => { prepare(); if (at()) tryActivated(label); });
      }
      lab.t = ready; lab.focus = '';

      if (abilities.some((x) => x.face > 0 && x.a.kind === 'activated' && !lab.isSeen(x.key))) lab.branch('on its other face', () => {
        const iid = at(); if (!iid) return;
        if (lab.act({ kind: 'manual', seat: 0, events: [{ type: 'transform', seat: 0, iid }] })) lab.drain();
        for (const [w, f] of [['activated on its other face', loyal], ['activated on its other face, stocked', () => { loyal(); stocked(); busy(); }]] as const) lab.branch(w, () => { f(); tryActivated(w); });
      });
      // 723: a prepared creature's spell.
      const prep = abilities.find((x) => x.face === 1 && x.a.kind === 'spell' && !lab.isSeen(x.key));
      if (prep && at()) lab.branch('its prepared spell', () => { lab.setup({ type: 'choose', seat: 0, iid: at()!, key: 'prepared', value: '1' }); lab.focus = prep.key; if (lab.act({ kind: 'cast', seat: 0, iid: at()!, pay: { self: true } })) lab.drain(); });
      lab.t = ready; lab.focus = '';

      provoke(lab, ready, unseen, at, stocked, busy, tryActivated, wake, rich);
    } else if (isSpell && unseen().length) provoke(lab, start, unseen, at, () => {}, () => {}, () => {}, () => {}, () => {});

    // Whatever never went off: its effects alone, put on the stack.
    for (const x of unseen()) {
      lab.t = field ?? start;
      const iid = at() ?? lab.me();
      if (!iid) continue;
      lab.branch(FORCED, () => {
        lab.focus = x.key;
        if (x.face !== lab.t.cards[iid].faceIndex && at()) lab.setup({ type: 'transform', seat: 0, iid });
        if (lab.act({ kind: 'put_ability', seat: 0, iid, index: x.index, face: x.face })) lab.drain();
      });
    }
  });

  const reports: AbilityReport[] = abilities.map(({ key, a }) => {
    const base = { key, kind: a.kind, what: whatOf(a) };
    const loose = looseEnds(a);
    const hits = lab.hits.get(key) ?? [];
    const notes = [...(lab.notesOf.get(key) ?? [])];
    const manual = [...new Set([...hits.filter((h) => h.where !== FORCED).flatMap((h) => h.manual), ...notes])];
    if (lab.crashes.has(key)) return { ...base, cls: 'crash', why: lab.crashes.get(key) };
    if (loose.length) return { ...base, cls: manual.length || !hits.length ? 'by_hand' : 'unread', why: loose.join('; ') };
    if (a.kind === 'unparsed') return { ...base, cls: 'unread', why: a.text };
    if (manual.length) return { ...base, cls: 'by_hand', why: manual[0], ...(hits[0] ? { seen: hits[0].where } : {}) };
    if (a.kind === 'static' || a.kind === 'replacement' || a.kind === 'keyword') return { ...base, cls: 'full' };
    if (!hits.length) return a.kind === 'triggered' ? { ...base, cls: 'unseen', why: 'its trigger was never seen, and it could not be put on the stack' } : { ...base, cls: 'refused', why: lab.refusals.get(key) ?? 'never resolved' };
    const missed = instructions(a).filter((e) => !lab.done.has(JSON.stringify(e))).map((e) => e.kind);
    const forced = hits.every((h) => h.where === FORCED);
    return { ...base, cls: forced ? 'unseen' : 'full', seen: hits[0].where, ...(forced ? { forced: true as const, why: 'its trigger was never seen going off; its effects run' } : {}), ...(missed.length ? { notReached: missed } : {}) };
  });
  const notes = [...lab.cardNotes];
  if (lab.crashes.has('')) reports.push({ key: 'card', kind: 'unparsed', what: 'card', cls: 'crash', why: lab.crashes.get('') });
  const hasText = !!(card.def.oracleText || card.def.faces?.some((f) => f.oracleText));
  const cls = !b && hasText ? 'unread' : worst([...reports.map((r) => r.cls), ...(notes.length ? ['by_hand' as const] : [])]);
  const via = [...new Set(abilities.flatMap(({ key }) => (lab.hits.get(key)?.find((h) => h.where !== FORCED && !h.manual.length) ?? lab.hits.get(key)?.[0])?.path ?? []))];
  return { name: card.def.name, id: card.def.id, source: card.source, cls, abilities: reports, notes, steps: lab.steps, ...(via.length ? { route: via } : {}) };
}

/** Cause, one after another, the events its silent triggers wait for. */
function provoke(lab: Lab, ready: TableState, unseen: () => { key: string; a: Extract<Ability, { kind: 'triggered' }> }[], at: () => string | undefined, stocked: () => void, busy: () => void, tryActivated: (label: string) => void, wake: () => void, rich: () => void) {
  const COMBAT = ['attacks', 'attack_declared', 'player_attacked', 'blocks', 'becomes_blocked', 'becomes_unblocked', 'deals_combat_damage_to_player', 'deals_damage', 'dealt_damage', 'becomes_tapped', 'becomes_target'];
  const MOVES = ['enters', 'token_created', 'landfall', 'land_played', 'cast'];
  const GOES = ['dies', 'leaves', 'put_into_graveyard', 'destroyed', 'sacrifices', 'put_into_command_zone', 'leaves_graveyard'];
  const wants = (...on: string[]) => unseen().some((x) => eventKinds(x.a.event).some((k) => on.includes(k)));
  /** What to try, the closest to what its triggers wait for first; tried until every trigger was seen. */
  const plan: { where: string; rank: number; when: boolean; fn: () => void }[] = [];
  const waits = new Set(unseen().flatMap((x) => eventKinds(x.a.event)));
  const near = (kinds: string[]) => (kinds[0] === 'last' ? 9 : kinds.some((k) => waits.has(k)) ? kinds.length / 20 : 5);
  const from = (where: string, when: boolean, fn: () => void, about: string[] = []) => { plan.push({ where, rank: about.length ? near(about) : 3, when, fn }); };
  const mine = (n: string, seat = 0) => lab.find(n, seat);
  const seated = [0, 1];
  const CAUSED: Record<string, string[]> = {
    gain: ['gains_life'], lose: ['loses_life'], drain: ['loses_life'], draw: ['draws'], draw2: ['draws'], discard: ['discards'], discardAll: ['discards'], mill: ['mills', 'put_into_graveyard'], counters: ['counter_placed'], proliferate: ['counter_placed', 'keyword_action'],
    hitPlayers: ['dealt_damage', 'deals_damage', 'loses_life'], treasure: ['token_created', 'enters'], search: ['searches_library', 'landfall'], destroy: ['dies', 'destroyed', 'leaves', 'put_into_graveyard'], sacrifice: ['sacrifices', 'dies', 'leaves', 'put_into_graveyard'],
    exile: ['leaves'], bounce: ['leaves'], damageBig: ['dealt_damage', 'dies'], damage: ['dealt_damage', 'deals_damage'], tap: ['becomes_tapped', 'becomes_target'], untap: ['untaps'], grow: ['becomes_target'], steal: ['becomes_target'], flicker: ['enters', 'leaves'],
  };

  if (at() || lab.me()) {
    from('a busy turn', true, () => { busy(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1'); }, ['step', 'gains_life', 'dies', 'draws', 'token_created']);
    for (const n of ['Lab Cousin', 'Lab Wall', 'Lab Bear', 'Lab Relic', 'Lab Rune', 'Lab Bolt', 'Lab Rite', 'Lab Growth', 'Lab Crank', 'Lab Epic', 'Lab Skiff', 'Lab Sage', 'Lab Blade', 'Lab Golem', 'Lab Cloak', ...lab.kit.cards.slice(-1).map((c) => c.def.name)]) for (const seat of seated) from(`${seat ? 'an opponent casts' : 'you cast'} ${n}`, wants(...MOVES), () => {
      if (seat) lab.toMain(seat);
      const iid = lab.find(n, seat, 'hand') ?? lab.find(n, seat, 'library');
      if (!iid) return;
      if (!lab.t.players[seat].zones.hand.includes(iid)) lab.setup({ type: 'move', seat, iids: [iid], to: 'hand' });
      if (at()) lab.prefer = [at()!];
      if (lab.cast(iid, seat)) lab.drain();
      const c2 = lab.find('Lab Bolt', seat, 'hand');
      if (c2 && lab.cast(c2, seat)) lab.drain();
      lab.walk(() => lab.t.step === 'end' || lab.t.step === 'cleanup');
    }, ['cast', 'enters', 'becomes_target']);
    for (const seat of seated) {
      from('a land is played', wants('landfall', 'enters', 'land_played'), () => { if (seat) lab.toMain(seat); for (const n of ['Forest', 'Lab Field']) { const iid = lab.find(n, seat, 'hand'); if (iid && lab.act({ kind: 'play_land', seat, iid })) lab.drain(); lab.press('landDrop', seat); } lab.press('search', seat); }, ['landfall', 'land_played']);
      for (const p of ['token', 'treasure', 'food', 'clue', 'reanimate']) from(`a ${p} arrives`, wants(...MOVES), () => { lab.press(p, seat); lab.press(p, seat); lab.walk(() => lab.t.step === 'end'); }, ['token_created', 'enters']);
      for (const p of ['gain', 'lose', 'drain', 'draw', 'draw2', 'discard', 'discardAll', 'mill', 'scry', 'surveil', 'proliferate', 'explore', 'search', 'counters', 'hitPlayers', 'treasure'])
        from(`${p}`, true, () => { stocked(); lab.press(p, seat, [mine('Lab Cousin', seat)]); lab.press(p, seat, [mine('Lab Cousin', seat)]); }, CAUSED[p] ?? ['keyword_action']);
      from('a dilemma', wants('keyword_action'), () => { const x = lab.fetch('Lab Fork', seat); if (x && lab.cast(x, seat)) lab.drain(); }, ['keyword_action']);
      for (const p of ['destroy', 'sacrifice', 'exile', 'bounce', 'damageBig', 'damage', 'tap', 'untap', 'grow', 'steal', 'flicker'])
        for (const aim of ['this', 'its host', 'Lab Cousin', 'Lab Kin', 'Lab Bear', 'Lab Golem', 'Lab Relic', 'Lab Rune', 'Lab Field', 'Forest', 'token']) for (const owner of aim === 'this' || aim === 'its host' ? [0] : seated)
          from(`${p} ${aim}`, wants(...GOES, ...COMBAT, 'untaps', 'discards', 'enters', 'tapped_for_mana', 'counter_placed', 'keyword_action') && !(p === 'sacrifice' && seat !== owner), () => {
            if (p === 'untap') lab.setup({ type: 'tap', seat, iids: lab.t.players[owner].zones.battlefield, tapped: true });
            if (aim === 'token') lab.press('token', owner);
            const host = at() ? lab.t.cards[at()!].attachedTo : null;
            const target = aim === 'this' ? at() : aim === 'its host' ? host ?? undefined : aim === 'token' ? lab.t.players[owner].zones.battlefield.slice(-1)[0] : mine(aim, owner);
            if (target) lab.press(p, seat, [target]);
          }, CAUSED[p]);
    }
    from('lands are tapped for mana', wants('tapped_for_mana', 'mana_ability_resolves', 'becomes_tapped', 'activates', 'mana_spent'), () => {
      for (const seat of seated) for (const iid of [...lab.t.players[seat].zones.battlefield]) (lab.behaviourOf(lab.t.cards[iid].defId)?.faces[0].abilities ?? []).forEach((a, index) => { if (a.kind === 'activated' && a.isManaAbility) { lab.act({ kind: 'activate', seat, iid, index, face: 0, pay: { self: true } }); lab.drain(); } });
      const c = lab.find('Lab Cousin', 0, 'hand');
      if (c) { lab.act({ kind: 'cast', seat: 0, iid: c, pay: { sources: [] } }); lab.drain(); }
    }, ['tapped_for_mana', 'mana_ability_resolves']);
    from('a card is cycled', wants('cycles', 'discards'), () => { const iid = lab.find('Lab Crank', 0, 'hand'); if (iid) { const i = lab.behaviourOf('Lab Crank')!.faces[0].abilities.findIndex((a) => a.kind === 'activated'); if (lab.act({ kind: 'activate', seat: 0, iid, index: i, face: 0, pay: { self: true } })) lab.drain(); } }, ['cycles']);
    // Combat: everything attacks; only it; blocked or not; then the opponent's turn, blocked by it.
    const past = () => lab.t.step === 'main2' || lab.t.step === 'end';
    const flat = () => { for (const s of [1, 2]) { const b = lab.t.players[s].zones.battlefield.filter((x) => /Creature|Planeswalker/.test(lab.t.defs[lab.t.cards[x].defId]?.typeLine ?? '')); lab.setup({ type: 'move', seat: s, iids: b, to: 'exile' }); } };
    const host = () => (at() ? lab.t.cards[at()!].attachedTo ?? at()! : '');
    for (const [w, before, attackers, blockers] of [
      ['everything attacks, unblocked', flat, (a: string[]) => a, undefined], ['everything attacks, blocked', () => {}, (a: string[]) => a, (a: string[]) => a],
      ['made ready, everything attacks', () => { flat(); wake(); }, (a: string[]) => a, undefined], ['made ready, everything attacks, blocked', wake, (a: string[]) => a, (a: string[]) => a],
      ['it attacks alone', flat, (a: string[]) => a.filter((x) => x === host()), undefined], ['it attacks alone, blocked', () => {}, (a: string[]) => a.filter((x) => x === host()), (a: string[]) => a.slice(0, 1)],
      ['a stocked attack', () => { flat(); stocked(); busy(); }, (a: string[]) => a, undefined], ['a small attack', flat, (a: string[]) => a.filter((x) => x !== host()).slice(0, 1), undefined],
    ] as const) from(w, true, () => { before(); lab.walk(past, { attackers, blockers }); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1'); }, ['attacks', 'attack_declared', 'deals_combat_damage_to_player', 'becomes_blocked', 'becomes_unblocked', 'player_attacked']);
    for (const [w, attackers, blockers] of [['an opponent attacks', (a: string[]) => a, undefined], ['an opponent attacks and it blocks', (a: string[]) => a.slice(0, 2), (a: string[]) => a.filter((x) => x === host())], ['an opponent attacks and all block', (a: string[]) => a, (a: string[]) => a]] as const)
      from(w, wants(...COMBAT, ...GOES, 'loses_life'), () => { lab.toMain(1); lab.walk(past, { attackers, blockers }); }, ['blocks', 'player_attacked', 'dealt_damage']);
    from('made ready, its host is destroyed', wants(...GOES), () => { wake(); const h = host(); if (h) lab.press('destroy', 0, [h]); }, ['dies', 'destroyed']);
    from('made ready, it fights in a second turn', wants(...COMBAT), () => { flat(); lab.press('crowd'); lab.toMain(1); lab.toMain(0); wake(); lab.walk(past, { attackers: (a) => a }); }, ['attacks', 'deals_combat_damage_to_player']);
    from('a crowd and a hoard', wants('step', 'enters', 'landfall', 'cast', 'attacks', 'attack_declared'), () => { rich(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1', { attackers: (a) => a.slice(0, 6) }); lab.toMain(0); const f = lab.kit.board.find((n) => /^(Mountain|Plains|Forest|Swamp|Island)$/.test(n) && JSON.stringify(lab.card.behaviour ?? '').includes(n)) ?? 'Forest'; const iid = lab.find(f, 0, 'library') ?? lab.find('Forest', 0, 'hand'); if (iid) { lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); const h = lab.find(f, 0, 'hand'); if (h && lab.act({ kind: 'play_land', seat: 0, iid: h })) lab.drain(); } }, ['last']);
    from('nothing else on your side', wants('step', 'enters', 'attacks'), () => { const it = at(); lab.setup({ type: 'move', seat: 0, iids: lab.t.players[0].zones.battlefield.filter((x) => x !== it && !/Land/.test(lab.t.defs[lab.t.cards[x].defId]?.typeLine ?? '')), to: 'exile' }); lab.toMain(1); lab.toMain(0); }, ['step']);
    from('something enters tapped', wants('enters'), () => lab.press('tapped'), ['enters', 'token_created']);
    from('a face-down creature', wants('turned_face_up', 'dies', 'enters', ...COMBAT), () => {
      const down = lab.mask();
      if (!down) return;
      lab.branch('a face-down creature is turned up', () => { if (lab.act({ kind: 'turn_face_up', seat: 0, iid: down, pay: { self: true } })) lab.drain(); });
      lab.branch('a face-down creature dies', () => lab.press('destroy', 0, [down]));
      lab.branch('a face-down creature attacks', () => { flat(); lab.toMain(1); lab.toMain(0); lab.walk(past, { attackers: (a) => a }); });
    }, ['turned_face_up']);
    from('you cast with Treasure mana', wants('cast'), () => { lab.press('treasure'); const t = lab.find('Treasure', 0), c = lab.find('Lab Bolt', 0, 'hand'); if (t && c && lab.act({ kind: 'cast', seat: 0, iid: c, pay: { sources: [{ iid: t, index: 0, color: 'R' }] } })) lab.drain(); }, ['cast']);
    for (const seat of seated) from(`${seat ? 'an opponent casts' : 'you cast'} from the graveyard`, wants('cast'), () => { if (seat) lab.toMain(seat); const e = lab.find('Lab Echo', seat, 'graveyard'); const alt = e && altCosts({ table: lab.t, overlay: lab.snap!.overlay }, lab.behaviourOf, seat, e)[0]; if (e && alt && lab.cast(e, seat, { alt: alt.alt, ...(alt.mana ? { altCost: alt.mana } : {}) })) lab.drain(); }, ['cast']);
    // Cast each way it can be, answering "no" and the last option, then a turn: another mode chosen as it entered, impending, a kicker.
    from('cast another way, then a turn', true, () => {
      const iid = at(); if (iid) lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'hand' });
      const h = lab.me('hand'); if (!h) return;
      for (const c of castings(lab, h)) for (const yes of [false, true]) lab.branch(`${c.label}, then a turn`, () => { lab.yes = yes; if (lab.cast(h, 0, c.info)) { lab.drain(); lab.yes = true; flat(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1', { attackers: (a) => a }); lab.toMain(0); } });
    }, ['step']);
    from('it goes to the graveyard', wants(...GOES), () => { const iid = at() ?? lab.me('hand'); if (iid && lab.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [iid], to: 'graveyard' }] })) lab.drain(); }, ['put_into_graveyard']);
    from('your commander dies', wants('put_into_command_zone', ...GOES), () => { const c = lab.find('Lab Mythic', 0); if (c) lab.press('destroy', 0, [c]); lab.drain(); }, ['put_into_command_zone']);
    for (const [w, seat, who] of [['an opponent attacks another', 1, 'Cara'], ['you attack the third player', 0, 'Cara']] as const) from(w, wants(...COMBAT), () => { if (seat) lab.toMain(seat); lab.clear(2); lab.aim = who; lab.prefer = ['p2']; try { lab.walk(past, { attackers: (a) => a }); } finally { lab.aim = undefined; } }, ['attacks', 'deals_combat_damage_to_player', 'player_attacked']);
    // Face down, then up; doors; the other face; levels and chapters.
    from('turned face up', wants('turned_face_up'), () => {
      const iid = at(); if (!iid) return;
      lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'hand' });
      const h = lab.me('hand'); if (!h) return;
      const c = castings(lab, h).find((x) => x.info.faceDown);
      if (!c || !lab.cast(h, 0, c.info)) return;
      lab.drain();
      const down = lab.t.players[0].zones.battlefield.find((x) => lab.t.cards[x].defId === lab.card.def.id);
      if (down && lab.act({ kind: 'turn_face_up', seat: 0, iid: down, pay: { self: true } })) lab.drain();
    }, ['turned_face_up']);
    from('its doors open', wants('unlocked', 'step', ...MOVES), () => { const iid = at(); if (iid) for (const door of [0, 1]) if (lab.act({ kind: 'unlock', seat: 0, iid, door, pay: { self: true } })) lab.drain(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1'); }, ['unlocked']);
    from('it changes face', !!lab.card.behaviour && lab.card.behaviour.faces.length > 1, () => {
      const iid = at(); if (!iid) return;
      if (lab.act({ kind: 'manual', seat: 0, events: [{ type: 'transform', seat: 0, iid }] })) lab.drain();
      const other = lab.t;
      tryActivated('activated on its other face');
      lab.branch('its other face, a busy turn', () => { busy(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1', { attackers: (a) => a }); lab.toMain(0); });
      for (const p of ['destroy', 'flicker', 'exile']) lab.branch(`its other face, ${p}`, () => lab.press(p, 0, [at()]));
      lab.t = other;
      lab.branch('its other face attacks', () => { flat(); lab.walk(past, { attackers: (a) => a }); lab.toMain(1); lab.toMain(0); lab.toMain(1); lab.toMain(0); });
    });
    from('more turns', wants('chapter', 'step', 'level_reached', 'last_counter_removed'), () => { for (let i = 0; i < 4; i++) { lab.toMain(1); lab.toMain(0); } }, ['chapter', 'step', 'last_counter_removed']);
    from('its chapters', wants('chapter'), () => { const iid = at(); for (let i = 0; i < 6 && iid && lab.me('battlefield') === iid; i++) { lab.act({ kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid, kind: 'lore', delta: 1 }] }); lab.drain(); } }, ['chapter']);
    from('its levels', wants('level_reached', 'step', 'attacks', 'attack_declared', 'enters', 'cast'), () => { for (let i = 0; i < 3; i++) { const iid = at(); (lab.card.behaviour?.faces[0].abilities ?? []).forEach((a, index) => { if (iid && a.kind === 'activated' && /level/i.test(JSON.stringify(a.effects)) && lab.act({ kind: 'activate', seat: 0, iid, index, face: 0, pay: { self: true } })) lab.drain(); }); } busy(); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1', { attackers: (a) => a }); }, ['level_reached']);
    from('from the graveyard', wants(...COMBAT, ...MOVES, ...GOES, 'step'), () => { const iid = at() ?? lab.me('hand'); if (iid) lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'graveyard' }); busy(); lab.press('token'); lab.walk(() => lab.t.activeSeat === 1 && lab.t.step === 'main1', { attackers: (a) => a }); lab.toMain(0); });
    from('from the hand', wants(...COMBAT, ...MOVES, ...GOES, 'step', 'discards'), () => { const iid = at() ?? lab.me('hand'); if (iid && !lab.t.players[0].zones.hand.includes(iid)) lab.setup({ type: 'move', seat: 0, iids: [iid], to: 'hand' }); const h = lab.me('hand'); lab.press('discard', 0, [h]); lab.press('discardAll'); });
  }
  plan.sort((a, b) => a.rank - b.rank);
  for (const x of plan) {
    if (!unseen().length) return;
    if (!x.when) continue;
    lab.t = ready; lab.focus = '';
    lab.branch(x.where, x.fn);
  }
}
