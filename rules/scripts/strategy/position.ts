/**
 * Decision tests: one position with real cards where a strong player has a clearly better play, the
 * computer in seat 0, and a check of what it did. Used by `run.ts` (docs/STRATEGY_COUNCIL.md).
 *
 * A position lists each side's cards by zone (`me` is the computer). The rest of each deck is its library
 * (shuffled by a fixed seed), so searches find what the deck has. The computer plays on until `until`; the
 * other side follows its script (`they`) and otherwise passes, never blocks and gives plain answers.
 * Card names only: no card text.
 */
import { apply } from '@/game/core';
import type { SeatId, TableState } from '@/game/types';
import { aiStep, waitingOn } from '../../ai/driver';
import { keepable } from '../../ai/mulligan';
import type { GamePlan } from '../../ai/plan';
import { AiPlayer } from '../../ai/player';
import { rngOf, type Opponent } from '../../ai/types';
import type { PassLevel, RulesAction, RulesSnapshot } from '../../engine/live';
import type { BehaviourOf } from '../../engine/run';
import { memoryFor } from '../../stack/triggers';
import { objInfo } from '../../engine/objects';
import { appDecks, defOf, oracleCards } from '../judge-sim/decks';
import { eagerAnswer, Scene, type Placement } from '../judge-sim/scene';

export const DECKS = ['Yedora', 'Atla', 'Goro-Goro', 'Henzie', 'Errant', 'Tyvar', 'Kaalia', 'Tannuk', 'Kitt', 'Tuvasa', 'Voja', 'Beorn', 'Marisi', 'Skullbriar', 'Hearthhull', 'Fynn', 'Galadriel', 'Kambal', 'Arcades', 'Vihaan'] as const;
export type DeckKey = (typeof DECKS)[number];
export const TOPICS = ['mulligan', 'land', 'sequencing', 'hold', 'removal', 'attack', 'block', 'commander', 'combo', 'response', 'resources', 'politics'] as const;
export type Topic = (typeof TOPICS)[number];

/** What the other side does in its own turn (or in answer), in order; then it passes. */
export type Move = { cast: string; targets?: string[]; x?: number } | { attack: string[] } | { use: string; index?: number; targets?: string[] };

export interface Position {
  id: string;
  deck: DeckKey;
  against: DeckKey;
  topic: Topic;
  title: string;
  /** What a strong player does here, and why (plain words). */
  expert: string;
  why: string;
  me: Placement;
  them: Placement;
  /** Cards in their hand the computer can't see (count only; default 4). */
  theirHand?: number;
  /** More opponents (seats 2 and 3, "opp2:" and "opp3:" in references): they only pass, and never block. */
  others?: { deck: DeckKey; at: Placement; life?: number; hand?: number }[];
  turn?: number;
  /** Whose turn (0: the computer's, the default; 1: theirs, with `they` as their moves). */
  active?: 0 | 1;
  life?: [number, number];
  /** Tapped permanents, "me:Name" or "them:Name" (every copy with that name). */
  tapped?: string[];
  /** Permanents that entered this turn (summoning sick). */
  sick?: string[];
  counters?: Record<string, Record<string, number>>;
  /** Attachments: "me:Skullclamp" → "me:Elvish Mystic". */
  attached?: Record<string, string>;
  /** The land drop is already made this turn. */
  landPlayed?: boolean;
  /** Anything else, after the engine has started (face-down cards, damage…). */
  setup?: (s: Scene) => void;
  they?: Move[];
  /** `turn` (default): to the end of the turn. `attack` / `block`: until that is declared. `first`: its first action that isn't a pass or a mana answer. `next`: through their next turn. */
  until?: 'turn' | 'attack' | 'block' | 'first' | 'next';
  good: (r: Played) => boolean;
}

/** An opening-hand test: seven cards, keep or ship. */
export interface HandTest { id: string; deck: DeckKey; against: DeckKey; topic: 'mulligan'; title: string; expert: 'keep' | 'ship'; why: string; hand: string[]; mulligans?: number }

export interface Did { turn: number; step: string; kind: RulesAction['kind']; card: string | null; index?: number; ability?: string; names: string[]; question?: string; why: string; ms: number }

const front = (n: string) => n.split(' // ')[0];
const same = (a: string, b: string) => front(a).toLowerCase() === front(b).toLowerCase();

/** What happened, with questions a check can ask. */
export class Played {
  did: Did[] = [];
  /** Attackers the computer declared, in order, per attack. */
  attacks: string[][] = [];
  /** Whom each creature of the last attack goes for: name and the defending seat, once declared. */
  attackedSeats: { name: string; seat: SeatId }[] = [];
  blocks: { blocker: string; attacker: string }[] = [];
  error?: string;
  constructor(readonly s: Scene) {}
  private at(f: (d: Did) => boolean) { return this.did.findIndex(f); }
  castAt(name: string) { return this.at((d) => d.kind === 'cast' && !!d.card && same(d.card, name)); }
  cast(name: string) { return this.castAt(name) >= 0; }
  castAnything() { return this.did.some((d) => d.kind === 'cast'); }
  land(name?: string) { return this.did.some((d) => d.kind === 'play_land' && (!name || same(d.card ?? '', name))); }
  usedAt(name: string, what?: RegExp) { return this.at((d) => d.kind === 'activate' && !!d.card && same(d.card, name) && (!what || what.test(d.ability ?? ''))); }
  used(name: string, what?: RegExp) { return this.usedAt(name, what) >= 0; }
  faceUp(name: string) { return this.did.some((d) => d.kind === 'turn_face_up' && same(d.card ?? '', name)); }
  attacked(name?: string) { return this.attacks.some((a) => a.some((n) => !name || same(n, name))); }
  attackers() { return this.attacks[0] ?? []; }
  /** Every attacker went at this seat (and there was an attack). */
  onlyAt(seat: SeatId) { return this.attackedSeats.length > 0 && this.attackedSeats.every((a) => a.seat === seat); }
  blocked(attacker: string, blocker?: string) { return this.blocks.some((b) => same(b.attacker, attacker) && (!blocker || same(b.blocker, blocker))); }
  /** Chosen as a target or as an answer at any point. */
  chose(name: string) { return this.did.some((d) => d.names.some((n) => same(n, name))); }
  /** `a` happened (cast, used, land) and before `b` (or `b` never happened). */
  before(a: string, b: string) {
    const i = this.at((d) => !!d.card && same(d.card, a)), j = this.at((d) => !!d.card && same(d.card, b));
    return i >= 0 && (j < 0 || i < j);
  }
  /** Is it there now? */
  on(name: string, seat: SeatId = 0) { return this.s.t.players[seat].zones.battlefield.some((i) => same(this.s.name(i), name)); }
  in(name: string, zone: keyof TableState['players'][number]['zones'], seat: SeatId = 0) { return this.s.t.players[seat].zones[zone]!.some((i) => same(this.s.name(i), name)); }
  life(seat: SeatId) { return this.s.t.players[seat].life; }
  /** Untapped lands of the computer now. */
  openLands() { return this.s.t.players[0].zones.battlefield.filter((i) => /\bLand\b/.test(this.s.t.defs[this.s.t.cards[i].defId]?.typeLine ?? '') && !this.s.t.cards[i].tapped).length; }
  words() {
    return this.did.filter((d) => d.kind !== 'pass' && d.kind !== 'advance').map((d) => `${d.step} ${d.kind === 'answer' ? `${d.question?.slice(0, 60)} → ${d.names.join(', ') || '—'}` : `${d.kind} ${d.card ?? ''}${d.ability ? ` (${d.ability.slice(0, 50)})` : ''}`}`);
  }
}

const deckCards = new Map<string, { cards: string[]; commander: string }>();
export function deckOf(key: DeckKey) {
  let d = deckCards.get(key);
  if (!d) {
    const x = appDecks().find((y) => y.commanders.some((c) => c.includes(key)))!;
    const rest = [...x.cards];
    for (const c of x.commanders) { const i = rest.indexOf(c); if (i >= 0) rest.splice(i, 1); }
    d = { cards: rest, commander: x.commanders[0] };
    deckCards.set(key, d);
  }
  return d;
}

/** The rest of a deck in a fixed random order, with what is already placed taken out. */
function restOf(key: DeckKey, placed: Placement, seed: number): string[] {
  const rest = [...deckOf(key).cards];
  for (const z of Object.values(placed)) for (const n of z ?? []) { const i = rest.findIndex((x) => same(x, n)); if (i >= 0) rest.splice(i, 1); }
  const rng = rngOf(seed);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  return rest;
}

/** The real basic lands (the scene's stock ones have no text, so no mana). */
const basics = () => ['Forest', 'Mountain', 'Island', 'Swamp', 'Plains'].map((n) => defOf(oracleCards().get(n)!));

const SEAT: Record<string, SeatId> = { me: 0, them: 1, opp2: 2, opp3: 3 };

const seedOf = (id: string) => [...id].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

export type BotMaker = (seat: SeatId, behaviourOf: BehaviourOf, plan: GamePlan | null) => Opponent;
export const currentBot: BotMaker = (seat, behaviourOf, plan) => new AiPlayer(seat, behaviourOf, { plan, rng: rngOf(1) });
export interface Bot { make: BotMaker; step: typeof aiStep; /** The pass level its driver sets at its first move: set as the scene starts (it may start on the rival's turn). */ level?: PassLevel }
export const CURRENT: Bot = { make: currentBot, step: aiStep, level: 'computer' };

export function sceneOf(p: Position): Scene {
  const seed = seedOf(p.id);
  const mk = (key: DeckKey, pl: Placement, hand: number, s: number): Placement => {
    const placed = { ...pl };
    const cmd = deckOf(key).commander;
    if (!Object.values(placed).some((z) => z?.some((n) => same(n, cmd)))) placed.command = [cmd];
    const rest = restOf(key, placed, s);
    // Unseen cards in their hand are lands on purpose: nothing hidden the tests would depend on.
    const lands = rest.filter((n) => ['Forest', 'Mountain', 'Island', 'Swamp', 'Plains'].includes(n)).slice(0, hand);
    for (const l of lands) rest.splice(rest.indexOf(l), 1);
    return { ...placed, hand: [...(placed.hand ?? []), ...lands], library: [...(pl.library ?? []), ...rest] };
  };
  const more = p.others ?? [];
  const s = new Scene([mk(p.deck, p.me, 0, seed), mk(p.against, p.them, p.them.hand ? 0 : p.theirHand ?? 4, seed + 1), ...more.map((o, k) => mk(o.deck, o.at, o.at.hand ? 0 : o.hand ?? 4, seed + 2 + k))], { turn: p.turn ?? 9, names: ['Computer', 'Rival', 'Third', 'Fourth'], extra: basics() });
  const deckAt = (seat: SeatId) => (seat === 0 ? p.deck : seat === 1 ? p.against : more[seat - 2].deck);
  const ids = (ref: string): string[] => {
    const [who, ...n] = ref.split(':');
    const name = n.join(':');
    const seat = SEAT[who] ?? 1;
    const list = s.t.players[seat].zones.battlefield.filter((i) => same(s.name(i), name));
    if (!list.length) throw new Error(`${p.id}: no ${ref} on the battlefield`);
    return list;
  };
  const cards = { ...s.t.cards };
  for (const r of p.tapped ?? []) for (const i of ids(r)) cards[i] = { ...cards[i], tapped: true };
  for (const [r, c] of Object.entries(p.counters ?? {})) for (const i of ids(r)) cards[i] = { ...cards[i], counters: { ...cards[i].counters, ...c } };
  for (const [r, on] of Object.entries(p.attached ?? {})) cards[ids(r)[0]] = { ...cards[ids(r)[0]], attachedTo: ids(on)[0] };
  // The commander is one wherever it was put.
  for (const seat of s.t.players.map((x) => x.seat)) { const cmd = deckOf(deckAt(seat)).commander; for (const z of Object.values(s.t.players[seat].zones)) for (const i of z) if (same(s.name(i), cmd)) cards[i] = { ...cards[i], commander: true }; }
  s.t = { ...s.t, cards, activeSeat: p.active ?? 0, players: s.t.players.map((x, k) => ({ ...x, life: (k < 2 ? p.life?.[k] : more[k - 2].life) ?? x.life })) };
  if (!s.act({ kind: 'start', flow: 'auto' })) throw new Error(`${p.id}: the engine did not start: ${s.errors.join('; ')}`);
  if (p.sick?.length || p.landPlayed) {
    const r = s.t.rules as unknown as { overlay: { entered?: Record<string, { turn: number; order?: number }>; landsPlayed?: unknown } };
    const entered = { ...(r.overlay.entered ?? {}) };
    for (const ref of p.sick ?? []) for (const i of ids(ref)) entered[i] = { ...(entered[i] ?? {}), turn: s.t.turn } as { turn: number };
    s.t = { ...s.t, rules: { ...r, overlay: { ...r.overlay, entered } } as never };
    if (p.landPlayed) landDropUsed(s, p.active ?? 0);
  }
  p.setup?.(s);
  return s;
}

/** This turn's land drop is made (305.2): only remembered, so nothing that watches lands enter triggers in the setup. */
function landDropUsed(s: Scene, seat: SeatId) {
  const iid = s.t.players[seat].zones.library.find((i) => /Basic Land/.test(s.t.defs[s.t.cards[i].defId]?.typeLine ?? ''));
  const obj = iid && objInfo(s.t, iid);
  if (!obj) return;
  const r = s.t.rules as unknown as RulesSnapshot;
  const m = memoryFor(r.overlay.memory, s.t.turn);
  s.t = { ...s.t, rules: { ...r, overlay: { ...r.overlay, memory: { ...m, events: [...m.events, { kind: 'land_played', seat, obj }] } } } as never };
}

/** A card of mine on the battlefield turned face down as a Forest land that Yedora returned (for `setup`). */
export function asYedoraForest(s: Scene, name: string, seat: SeatId = 0) {
  // Through the engine: it dies with Yedora out and the trigger brings it back.
  const iid = s.find(name, seat, 'battlefield');
  s.act({ kind: 'manual', seat, events: [{ type: 'move', seat, iids: [iid], to: 'graveyard' }] } as RulesAction);
  s.drain('Yedora returns it');
}

function targetsFor(s: Scene, names: string[]): string[] {
  return names.map((n) => {
    if (n === 'me') return 'p0';
    if (SEAT[n] !== undefined) return `p${SEAT[n]}`;
    const [who, ...rest] = n.includes(':') ? n.split(':') : ['', n];
    const seats = SEAT[who] !== undefined ? [SEAT[who]] : s.t.players.map((x) => x.seat);
    for (const seat of seats) for (const z of ['battlefield', 'graveyard', 'hand'] as const) { const i = s.t.players[seat].zones[z].find((x) => same(s.name(x), rest.join(':'))); if (i) return i; }
    throw new Error(`no ${n} to target`);
  });
}

/** Play a position with this bot; the check is `p.good(result)`. */
export function play(p: Position, bot: Bot = CURRENT, plan: GamePlan | null = null, trace?: (l: string) => void): Played {
  const s = sceneOf(p);
  const r = new Played(s);
  const ai = bot.make(0, s.behaviourOf, plan);
  if (bot.level) s.act({ kind: 'pass_level', seat: 0, level: bot.level });
  const until = p.until ?? (p.active === 1 ? 'block' : 'turn');
  const script = [...(p.they ?? [])];
  let wanted: string[] = [];
  const turn0 = s.t.turn;
  const real = Math.random;
  Math.random = rngOf(seedOf(p.id) + 5);
  const alive = () => s.t.players.filter((x) => !x.lost).length;
  try {
    for (let n = 0; n < 220; n++) {
      // (With several opponents the game goes on when one of them is out.)
      if (s.t.players[0].lost || alive() < 2) break;
      if (s.snap?.stuck) { r.error = `engine stuck: ${s.snap.stuck.what}`; break; }
      if (until === 'next' ? s.t.turn > turn0 + alive() - 1 : s.t.turn > turn0) break;
      const seat = waitingOn(s.t);
      if (seat === null) break;
      if (seat === 0) {
        const q = s.question;
        const t0 = process.cpuUsage();
        const st = bot.step(s.t, 0, ai, s.behaviourOf, rngOf(3));
        const u = process.cpuUsage(t0);
        if (!st) { r.error = 'the computer had no move'; break; }
        const a = st.action;
        const iid = a && 'iid' in a ? (a.iid as string) : null;
        const names: string[] = [];
        if (a?.kind === 'answer') {
          const nm = (i: unknown) => (typeof i === 'string' ? (/^p\d$/.test(i) ? ['me', 'them', 'opp2', 'opp3'][Number(i[1])] : s.t.cards[i] ? s.name(i) : i) : String(i));
          if (Array.isArray(a.answer)) names.push(...(q?.kind === 'choose_modes' ? (a.answer as string[]).map((i) => q.options[Number(i)]) : (a.answer as unknown[]).map(nm)));
          else if (a.answer && typeof a.answer === 'object') names.push(...Object.entries(a.answer).map(([k, v]) => `${k}:${Array.isArray(v) ? v.map(nm).join('+') : nm(v)}`));
          else names.push(q?.kind === 'choose_option' ? String((q.options as unknown[])[Number(a.answer)] ?? a.answer) : String(a.answer));
        }
        const ab = a?.kind === 'activate' ? s.behaviourOf(s.t.cards[a.iid].copyOf ?? s.t.cards[a.iid].defId)?.faces[a.face ?? 0]?.abilities[a.index] : undefined;
        const d: Did = { turn: s.t.turn, step: s.t.step ?? '', kind: a?.kind ?? 'pass', card: iid ? s.name(iid) : null, ...(a?.kind === 'activate' ? { index: a.index, ability: ab ? JSON.stringify('effects' in ab ? ab.effects : ab) : '' } : {}), names, question: q && 'text' in q ? q.text : undefined, why: st.why, ms: (u.user + u.system) / 1000 };
        r.did.push(d);
        trace?.(`T${d.turn} ${d.step} ${d.kind} ${d.card ?? ''} ${names.join(', ')} — ${d.why} ${d.question ? `[${d.question.slice(0, 90)}]` : ''}`);
        const attackAsk = q?.kind === 'choose_objects' && /attack .*with which creatures/i.test(q.text);
        const blockAsk = q?.kind === 'choose_objects' && /block with which creatures/i.test(q.text);
        for (const e of st.events) s.t = apply(s.t, e);
        if (attackAsk) r.attacks.push(names);
        const combat = s.snap?.overlay.combat;
        if (combat?.attackers?.length && s.t.activeSeat === 0) r.attackedSeats = combat.attackers.map((x) => ({ name: s.name(x.iid), seat: x.defender }));
        // (With several opponents, whom to attack may be asked after which creatures.)
        if (until === 'attack' && r.attacks.length && (!names.length && attackAsk || s.t.players.length === 2 || (combat?.attackers?.length && !s.snap?.pending))) break;
        if (combat && (blockAsk || r.blocks.length === 0)) r.blocks = Object.entries(combat.blockers ?? {}).flatMap(([b, on]) => ([] as string[]).concat(on as never).map((x) => ({ blocker: s.name(b), attacker: s.name(x) })));
        if (blockAsk && until === 'block' && (!names.length || s.t.step !== 'declare_blockers' || !s.snap?.pending)) { if (names.length && !r.blocks.length) continue; break; }
        if (until === 'first' && a && !['pass', 'answer', 'advance'].includes(a.kind) && !s.snap?.pending) break;
        continue;
      }
      // The other side: its script, else plain.
      const q = s.question;
      if (q) {
        let answer = eagerAnswer(q);
        if (q.kind === 'choose_objects' && /attack .*with which creatures/i.test(q.text)) {
          const at = seat === 1 && script[0] && 'attack' in script[0] ? (script.shift() as { attack: string[] }).attack : [];
          const pool = [...q.among];
          answer = at.map((n) => { const k = pool.findIndex((i) => same(s.name(i), n)); if (k < 0) throw new Error(`${p.id}: ${n} can't attack`); return pool.splice(k, 1)[0]; });
        } else if (q.kind === 'choose_objects' && /block with which creatures/i.test(q.text)) answer = [];
        else if (seat === 1 && q.kind === 'choose_objects' && wanted.length) { const ids = targetsFor(s, wanted).filter((i) => q.among.includes(i)); if (ids.length) { answer = ids.slice(0, q.max); wanted = wanted.slice(ids.length); } }
        else if (q.kind === 'may') answer = true;
        if (!s.act({ kind: 'answer', seat, answer }, 'their answer') && !s.act({ kind: 'cancel', seat }, 'their cancel')) { r.error = `the other side is stuck: ${s.errors.slice(-1)[0]}`; break; }
        continue;
      }
      const next = script[0];
      const empty = !s.snap?.stack.items.length;
      if (seat === 1 && next && !('attack' in next) && empty && s.t.activeSeat === 1 && /main/.test(s.t.step ?? '')) {
        script.shift();
        wanted = [...(next.targets ?? [])];
        const ok = 'cast' in next
          ? s.act({ kind: 'cast', seat: 1, iid: [...s.t.players[1].zones.hand, ...s.t.players[1].zones.command].find((i) => same(s.name(i), next.cast))!, pay: { self: true }, ...(next.x !== undefined ? { info: { x: next.x } as never } : {}) }, `they cast ${next.cast}`)
          : s.act({ kind: 'activate', seat: 1, iid: s.t.players[1].zones.battlefield.find((i) => same(s.name(i), next.use))!, index: next.index ?? 0, pay: { self: true } }, `they use ${next.use}`);
        if (!ok) { r.error = `the script failed: ${s.errors.slice(-1)[0]}`; break; }
        trace?.(`   they: ${JSON.stringify(next)}`);
        continue;
      }
      if (s.snap?.stack.priority === null || s.snap?.stack.priority === undefined) { if (!s.act({ kind: 'advance', seat, until: 'next_turn' })) { r.error = s.errors.slice(-1)[0]; break; } continue; }
      if (!s.act({ kind: 'pass', seat }, 'they pass')) { r.error = s.errors.slice(-1)[0]; break; }
    }
  } catch (e) { r.error = (e as Error).message; } finally { Math.random = real; }
  return r;
}

/** Does the bot keep this hand? */
export function keeps(h: HandTest, plan: GamePlan | null, decide: typeof keepable = keepable): boolean {
  const rest = restOf(h.deck, { hand: h.hand }, 5);
  const s = new Scene([{ hand: h.hand, library: rest, command: [deckOf(h.deck).commander] }, { command: [deckOf(h.against).commander], library: restOf(h.against, {}, 6) }], { turn: 1, extra: basics() });
  const t = { ...s.t, phase: 'mulligan' as const, players: s.t.players.map((p, i) => (i ? p : { ...p, mulligans: h.mulligans ?? 0 })) };
  return (decide as (...a: unknown[]) => boolean)(t, 0, plan, s.behaviourOf);
}
