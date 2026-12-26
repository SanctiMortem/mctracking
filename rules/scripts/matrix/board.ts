/**
 * The matrix (docs/ENGINE_SEAMS.md): every effect and trigger kind the engine knows, on an object in every odd state.
 * This file: the made-up cards, the odd states an object can be put in, and the table read as plain values, with the few rules
 * that say how a change to it looks (a small model of the rules, not of the engine). No real card and no printed text here.
 */
import type { CardDef, SeatId, TableState, ZoneId } from '@/game/types';
import type { Ability, CardBehaviour, Effect } from '../../behaviour/types';
import { withKeywordAbilities } from '../../engine/catalog';
import { STOCK } from '../judge-sim/scene';
import { LAB, Seam, type SeamScene } from '../seams/kit';

export interface Made { def: CardDef; behaviour: CardBehaviour }
const face = (name: string, typeLine: string, x: Partial<CardDef> = {}): CardDef => ({ id: name, name, typeLine, oracleText: '', imageNormal: null, imageSmall: null, faces: null, colors: [], ...x });
export function card(name: string, typeLine: string, x: Partial<CardDef> = {}, abilities: unknown[] = []): Made {
  const def = face(name, typeLine, x);
  return { def, behaviour: withKeywordAbilities({ oracleId: name, name, faces: [{ name, abilities: abilities as Ability[], ...(x.manaCost ? { manaCost: x.manaCost } : {}) }], source: 'council', version: 1, schema: 1 } as unknown as CardBehaviour, def) };
}
/** The same card as the back of another: its front is a plain 1/1 that has none of it. */
export function behind(m: Made): Made {
  const name = `Front of ${m.def.name}`, f = (d: CardDef) => ({ name: d.name, typeLine: d.typeLine, oracleText: '', imageNormal: null, imageSmall: null, power: d.power ?? null, toughness: d.toughness ?? null, loyalty: d.loyalty ?? null, colors: d.colors });
  const front = face(name, 'Creature — Moth', { power: '1', toughness: '1', manaCost: '{W}', manaValue: 1, colors: ['W'] });
  return {
    def: { ...front, id: `${m.def.name} (back)`, name: `${name} // ${m.def.name}`, faces: [{ ...f(front), manaCost: '{W}' }, { ...f(m.def), oracleText: 'transform' }], imageBack: 'x' } as unknown as CardDef,
    behaviour: { ...m.behaviour, name: `${name} // ${m.def.name}`, faces: [{ name, abilities: [], manaCost: '{W}' }, { ...m.behaviour.faces[0], manaCost: undefined }] } as unknown as CardBehaviour,
  };
}
export const SHELL = card('Shell', 'Artifact Creature — Shapeshifter', { power: '0', toughness: '7', manaCost: '{5}', manaValue: 5 });
/** Creatures with this subtype lose all abilities (613.1f). */
export const HUSH = card('Hush', 'Enchantment', { manaCost: '{W}', manaValue: 1, colors: ['W'] }, [{ kind: 'static', effect: { kind: 'grant_all', removeAll: true, what: { quantifier: 'each', noun: 'permanent', subtypes: ['Subject'] }, keywords: [], layer: '6' } }]);
export const instant = (name: string, ...effects: unknown[]) => card(name, 'Instant', { manaCost: '{U}', manaValue: 1, colors: ['U'] }, [{ kind: 'spell', effects: effects as Effect[] }]);

/** The odd states. Each says, by the rules, what is different about the object. */
export const STATES = ['plain', 'token', 'copy', 'face down', 'other face', 'borrowed', 'no abilities', 'came back', 'phased out', 'its player left', 'four players'] as const;
export type State = (typeof STATES)[number];
export const WHY: Record<State, string> = {
  plain: 'the base', token: '111.7, 111.8: gone from any other zone', copy: '707.2: is what it copies; its own card in any other zone', 'face down': '708.2a: a 2/2 creature with nothing else',
  'other face': '712.8: only the face that is up', borrowed: '108.4, 400.3: its controller\'s, but goes to its owner\'s zones', 'no abilities': '613.1f', 'came back': '400.7: another object', 'phased out': '702.26b: treated as though it didn\'t exist',
  'its player left': '800.4a', 'four players': '101.4, 603.3b: each other player is there and nothing is theirs',
};

/** An object as anybody at the table reads it. */
export interface Obj { iid: string; card: string; name: string; seat: SeatId; owner: SeatId; token: boolean; types: string; pt: string; colors: string; keywords: string[]; tapped: boolean; counters: Record<string, number>; damage: number; on: string | null; faceDown: boolean; attacking: boolean; goaded: number[] }
export interface Table { life: number[]; poison: number[]; lost: boolean[]; hand: string[][]; graveyard: string[][]; exile: string[][]; library: string[][]; phased: string[]; field: Record<string, Obj>; fresh: string[] }

export function read(s: Seam, before?: Table): Table {
  const t: TableState = s.t, spell = new Set(s.snap?.stack.items.filter((i) => i.kind === 'spell').map((i) => (i.source as { iid?: string }).iid));
  const names = (z: ZoneId) => t.players.map((p) => p.zones[z].filter((i) => !spell.has(i)).map((i) => s.name(i)));
  const field: Record<string, Obj> = {}, fresh: string[] = [];
  for (const p of t.players) for (const iid of p.zones.battlefield) {
    const c = t.cards[iid], ch = s.chars(iid)!;
    const o: Obj = { iid, card: s.name(iid), name: (ch.name === 'Face-down creature' ? '' : ch.name) || '(none)', seat: c.controller, owner: c.owner, token: c.isToken, types: ch.typeLine, pt: ch.power === undefined || ch.power === null ? '' : `${ch.power}/${ch.toughness}`, colors: [...ch.colors].sort().join(''), keywords: [...ch.keywords].map((k) => k.toLowerCase()).sort(), tapped: c.tapped, counters: Object.fromEntries(Object.entries(c.counters).filter(([, n]) => n)), damage: s.snap?.overlay?.damage?.[iid] ?? 0, on: c.attachedTo, faceDown: !!c.faceDown, attacking: !!s.snap?.overlay.combat?.attackers?.some((a) => a.iid === iid), goaded: [...(c.goadedBy ?? [])] };
    if (before && !before.field[iid]) fresh.push(`${o.name} ${o.pt} ${t.players[o.seat].name}${o.tapped ? ' tapped' : ''}${o.token ? ' token' : ''}`); else field[iid] = o;
  }
  return { life: t.players.map((p) => p.life), poison: t.players.map((p) => p.poison ?? 0), lost: t.players.map((p) => !!p.lost), hand: names('hand').map((l) => l.sort()), graveyard: names('graveyard').map((l) => l.sort()), exile: names('exile').map((l) => l.sort()), library: names('library'), phased: t.players.flatMap((p) => ((p.zones as Record<string, string[]>).phased ?? []).map((i) => s.name(i))).sort(), field, fresh: fresh.sort() };
}
/** What the rules do to a table, for writing what is expected. */
export class Model {
  constructor(readonly t: Table) {}
  static of(t: Table) { return new Model(JSON.parse(JSON.stringify(t)) as Table); }
  /** It leaves the battlefield for a zone of its owner (400.3); a token is gone (111.7); what was on it stays, unattached. */
  leave(id: string, to: 'hand' | 'graveyard' | 'exile' | 'top' | 'bottom') {
    const o = this.t.field[id]; if (!o) return;
    delete this.t.field[id];
    for (const x of Object.values(this.t.field)) if (x.on === id) x.on = null;
    if (o.token) return;
    if (to === 'top') this.t.library[o.owner].unshift(o.card); else if (to === 'bottom') this.t.library[o.owner].push(o.card); else { this.t[to][o.owner].push(o.card); this.t[to][o.owner].sort(); }
  }
  size(id: string) { return this.t.field[id].pt.split('/').map(Number) as [number, number]; }
  pump(id: string, p: number, q = p) { const o = this.t.field[id], [a, b] = this.size(id); o.pt = `${a + p}/${b + q}`; this.dies(id); }
  hurt(id: string, n: number) { this.t.field[id].damage += n; this.dies(id); }
  count(id: string, kind: string, n: number) { const o = this.t.field[id], c = Math.max(0, (o.counters[kind] ?? 0) + n), d = c - (o.counters[kind] ?? 0); if (c) o.counters[kind] = c; else delete o.counters[kind]; const s = kind === '+1/+1' ? d : kind === '-1/-1' ? -d : 0; if (s) this.pump(id, s); }
  keyword(id: string, k: string) { const o = this.t.field[id]; if (!o.keywords.includes(k)) o.keywords = [...o.keywords, k].sort(); }
  /** 704.5f-g. */
  dies(id: string) { const o = this.t.field[id]; if (!o || !o.types.includes('Creature')) return; const [, q] = this.size(id); if (q <= 0) this.leave(id, 'graveyard'); else if (o.damage >= q && !o.keywords.includes('indestructible')) this.leave(id, 'graveyard'); }
  gain(seat: SeatId, n: number) { this.t.life[seat] += n; }
  draw(seat: SeatId, n: number) { for (let i = 0; i < n; i++) this.t.hand[seat].push(this.t.library[seat].shift()!); this.t.hand[seat].sort(); }
  mill(seat: SeatId, n: number) { for (let i = 0; i < n; i++) this.t.graveyard[seat].push(this.t.library[seat].shift()!); this.t.graveyard[seat].sort(); }
  discard(seat: SeatId, name: string) { this.t.hand[seat].splice(this.t.hand[seat].indexOf(name), 1); this.t.graveyard[seat].push(name); this.t.graveyard[seat].sort(); }
  fresh(name: string, pt: string, seat: SeatId, more = ' token') { this.t.fresh.push(`${name} ${pt} ${['You', 'Opp', 'Cara', 'Dani'][seat]}${more}`); this.t.fresh.sort(); }
}
/** What differs between two tables, in words. */
export function differ(want: unknown, got: unknown, at = ''): string[] {
  if (JSON.stringify(want) === JSON.stringify(got)) return [];
  if (want && got && typeof want === 'object' && typeof got === 'object') return [...new Set([...Object.keys(want), ...Object.keys(got)])].flatMap((k) => differ((want as Record<string, unknown>)[k], (got as Record<string, unknown>)[k], at ? `${at}.${k}` : k));
  return [`${at}: should be ${JSON.stringify(want)}, is ${JSON.stringify(got)}`];
}

const LEASH = instant('Leash', { kind: 'gain_control', what: { quantifier: 'target', types: ['Creature'] }, duration: 'permanent' });
const VANISH = instant('Vanish', { kind: 'phase_out', what: { quantifier: 'target', noun: 'permanent' } });
const BLINK = instant('Blink', { kind: 'exile', what: { quantifier: 'target', noun: 'permanent' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'battlefield' });
const ZAP = instant('Zap', { kind: 'damage', to: 'any_target', amount: 1 });
export const HELP = [ZAP, LEASH, VANISH, BLINK, HUSH, SHELL];

/**
 * A board with the object `m` on it in this state (its id is `s.subject`), controlled by `seat`. States that come about while something
 * waits on the stack ('came back', 'phased out', 'its player left') start as the plain one: `strike` brings them about.
 */
export class Bench extends Seam {
  subject = '';
  constructor(id: string, m: Made, state: State, seat: SeatId, seats: SeamScene['seats'], more: Made[] = []) {
    const all = [m, behind(m), ...HELP, ...more], put = seats.map((x) => ({ ...x }));
    while (put.length < (state === 'four players' ? 4 : 3)) put.push({});
    const owner = state === 'borrowed' ? 2 : seat, was = put[owner];
    const from = state === 'copy' ? SHELL.def.name : state === 'other face' ? behind(m).def.name : state === 'token' ? null : m.def.name;
    if (from) put[owner] = { ...was, battlefield: [from, ...(was.battlefield ?? [])] };
    if (state === 'no abilities') put[2] = { ...put[2], battlefield: [...(put[2].battlefield ?? []), HUSH.def.name] };
    // (The definition has to be at the table for something to be a copy or a token of it.)
    put[2] = { ...put[2], exile: [...(put[2].exile ?? []), m.def.name] };
    super({ id, seam: '', setup: '', steps: [], seats: put, play: () => {}, facts: [], made: all.map((x) => x.def), behaviours: Object.fromEntries(all.map((x) => [x.def.name, x.behaviour])) });
    if (state === 'token') this.setup({ type: 'token_create', seat, def: { ...m.def, id: `token:${m.def.id}` }, count: 1 });
    this.behaviours[`token:${m.def.id}`] = m.behaviour;
    this.subject = state === 'token' ? this.t.players[seat].zones.battlefield.find((i) => this.t.cards[i].isToken)! : this.find(from!, owner, 'battlefield');
    if (state === 'copy') this.setup({ type: 'become_copy', seat, iid: this.subject, of: m.def.id });
    if (state === 'other face') this.setup({ type: 'transform', seat, iid: this.subject });
    if (state === 'face down') this.setup({ type: 'flip', seat, iid: this.subject, faceDown: true });
    if (state === 'borrowed') this.act({ kind: 'by_hand', seat, edit: { what: 'control', iid: this.subject, to: seat, until: 'permanent' } }, 'takes control of it');
  }
  /** What happens to it while something waits on the stack (or before the event). */
  strike(state: State) {
    const who = this.t.cards[this.subject].controller;
    if (state === 'came back') this.quick('Blink', who);
    if (state === 'phased out') this.quick('Vanish', who);
    if (state === 'its player left') { this.act({ kind: 'by_hand', seat: 0, events: [{ type: 'player_lost', seat: who, reason: 'conceded' as never }] }, 'loses the game'); this.replies(); }
    return this;
  }
  /** An instant from nowhere, by `seat` at the subject, resolved at once above whatever waits. */
  quick(name: string, seat: SeatId, at = this.subject) {
    this.give(name, seat);
    this.choose(seat, at); this.prio(seat); this.put(name, seat, {}, { pay: 'self' }); this.resolve();
    return this.sweep(name);
  }
  /** A card made now in a player's hand. */
  give(name: string, seat: SeatId, zone: ZoneId = 'hand', owner = seat) {
    const iid = `made-${name}-${this.steps}-${Object.keys(this.t.cards).length}`, mine = [...HELP, ...this.extra].find((x) => x.def.name === name), from = mine?.def ?? [...Object.values(this.t.defs), ...LAB, ...Object.values(STOCK)].find((d) => d.name === name)!;
    const p = this.t.players[owner];
    if (mine) this.behaviours[from.id] ??= mine.behaviour;
    this.t = { ...this.t, defs: { ...this.t.defs, [from.id]: from }, cards: { ...this.t.cards, [iid]: { iid, defId: from.id, owner, controller: owner, tapped: false, faceDown: false, faceIndex: 0, counters: {}, attachedTo: null, pos: null, isToken: false } as never }, players: this.t.players.map((x) => (x.seat === owner ? { ...x, zones: { ...p.zones, [zone]: [...p.zones[zone], iid] } } : x)) };
    return iid;
  }
  /** This happens now, by an instant of this player that is gone right after; what it triggers waits on the stack. */
  does(seat: SeatId, effects: unknown[], ...targets: string[]) {
    const m = instant(`Cause ${++this.causes}`, ...effects);
    this.extra.push(m); this.give(m.def.name, seat);
    for (const t of targets) this.choose(seat, t);
    this.prio(seat);
    const ok = this.put(m.def.name, seat, {}, { pay: 'self' });
    this.resolve();
    this.sweep(m.def.name);
    return ok;
  }
  private causes = 0;
  /** Its card is out of the way: only what it did counts. */
  sweep(name: string) { for (const p of this.t.players) for (const i of p.zones.graveyard) if (this.name(i) === name) this.drop(i); return this; }
  /** Activate the ability a keyword of this card gives (crew, cycling). */
  keyed(name: string, keyword: string, seat: SeatId, zone: ZoneId = 'battlefield') {
    const iid = this.t.cards[name] ? name : this.find(name, seat, zone), index = this.behaviourOf(this.t.cards[iid].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated' && a.keyword === keyword);
    this.prio(seat);
    const ok = this.act({ kind: 'activate', seat, iid, index, pay: { self: true } }, `${keyword} of ${name}`);
    if (ok) this.replies();
    return ok;
  }
  /** A permanent put there now. */
  lay(name: string, seat: SeatId) { const iid = this.give(name, seat); this.setup({ type: 'move', seat, iids: [iid], to: 'battlefield' }); return iid; }
  extra: Made[] = [];
  private drop(iid: string) { this.t = { ...this.t, players: this.t.players.map((p) => ({ ...p, zones: Object.fromEntries(Object.entries(p.zones).map(([z, l]) => [z, (l as string[]).filter((i) => i !== iid)])) as never })) }; }
  get it() { return this.subject; }
}
