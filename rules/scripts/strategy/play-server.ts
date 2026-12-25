/**
 * Strategy games: a local server in which an expert (an agent with curl) plays one seat against the
 * computer opponent (rules/ai/) in the other, through the real engine. A whole turn is one call, and
 * the answers are short plain text: each call costs the expert tokens.
 *
 *   npx tsx rules/scripts/strategy/play-server.ts [--port 8877] [--dir rules/scripts/scratch/games] [--plans plans.json]
 *   curl -s 'localhost:8877/new?id=G1&me=Yedora&them=Atla&seed=7&first=roll&plan=1'
 *   curl -s 'localhost:8877/do?id=G1' --data-binary $'keep\nland Forest\nend'
 *   curl -s 'localhost:8877/log?id=G1&what=bot'     # the computer's reasoning, once the game is over
 *   (also /result?id=G1 and /list; the commands are in PLAY.md)
 *
 * What the expert reads comes from `viewFor(state, ME)` only; the computer decides on its own view
 * (rules/ai/driver.ts). Every game is saved after each command and read back after a restart.
 *
 * The expert's seat holds every priority ("Hold: All") and this file passes for it wherever there is
 * nothing to decide, so its stops are this file's to choose (`stops`: all, responses or none).
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json and the Scryfall oracle bulk file.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { mulliganEvent, startEvents } from '@/game/actions';
import { apply, createTable } from '@/game/core';
import { shownDef } from '@/game/faceDown';
import { logTextFor } from '@/game/logText';
import { STEPS, type CardDef, type CastInfo, type SeatId, type Step, type TableEvent, type TableState, type ZoneId } from '@/game/types';
import { isPlaceholder, viewFor } from '@/game/view';
import type { CardBehaviour } from '@/rules/behaviour/types';
import RECORDS from '../../data/records.json';
import type { AiStep } from '../../ai/driver';
import type { GamePlan } from '../../ai/plan';
import type { AiPlayer } from '../../ai/player';
import type { Opponent, Rng } from '../../ai/types';
import { altCosts, paidWithLife, type AltCost } from '../../engine/altCosts';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { charsFor, summoningSick, type CharsOf } from '../../engine/characteristics';
import { applyPayHelp, costChoiceOf, modalCostsOf, modeExtras, optionalCosts, optionalExtras, optionalInfo, payHelps, spellCost, spellPart, unlockCost, type ExtraCost, type OptionalCost } from '../../engine/costs';
import { faceUpCost } from '../../engine/faceDown';
import { halvesOf, isModalDfc, layoutOf } from '../../engine/halves';
import { keywordLabel, withAllGranted } from '../../engine/keywordAbilities';
import { modeWords, rulesStep, snapshotOf, targetCheck, type Payment, type RulesAction, type RulesSnapshot } from '../../engine/live';
import { costTotal, parseCost, partsText, payFromPool, poolText, poolTotal, type CostParts, type ManaKey, type ManaSource } from '../../engine/mana';
import { exiledWithGrant, playFrom } from '../../engine/restrictions';
import type { BehaviourOf, EngineView } from '../../engine/run';
import { defaultAnswer } from '../../engine/sandbox';
import { activationTotal, timingProblem, type TimedAction } from '../../engine/timing';
import { targetSlots, type Answer, type Question } from '../../stack/resolve';
import type { StackItem } from '../../stack/stack';
import { effectsWords } from '../../stack/words';
import { appDecks, oracleCards, tableDeckOf, type AppDeck, type SimDeck } from '../judge-sim/decks';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const PORT = Number(opt('port', '8877'));
const DIR = path.resolve(opt('dir', path.join(__dirname, '..', 'scratch', 'games')));
const PLANS = path.resolve(opt('plans', path.join(__dirname, 'plans.json')));
/** Where each computer opponent is: today's, or the frozen copy (old-bot.sh) the baseline games are played against. */
const AI_DIRS = { new: path.join(__dirname, '..', '..', 'ai'), old: path.join(__dirname, '..', 'scratch', 'ai-old') };

/**
 * Everything taken from rules/ai/, from one folder or the other and never a mix: a game against the frozen
 * copy uses nothing of today's (its driver, its mulligans, its plans, and the way the expert's costs are paid).
 */
type Ai = typeof import('../../ai/driver') & typeof import('../../ai/pay') & typeof import('../../ai/plan') & typeof import('../../ai/player');
async function aiOf(which: 'new' | 'old'): Promise<Ai> {
  const dir = AI_DIRS[which];
  if (!fs.existsSync(path.join(dir, 'player.ts'))) refuse(`bot=${which} needs ${dir} (rules/scripts/strategy/old-bot.sh makes it)`);
  const [driver, pay, plan, player] = await Promise.all(['driver', 'pay', 'plan', 'player'].map((f) => import(path.join(dir, `${f}.ts`))));
  return { ...driver, ...pay, ...plan, ...player } as Ai;
}

const ME: SeatId = 0;
const BOT: SeatId = 1;
type Stops = 'all' | 'responses' | 'none';
const STOPS: readonly Stops[] = ['all', 'responses', 'none'];

/** Said to the expert as it is: a command that can't be done. Nothing of it happened. */
class Refused extends Error {}
const refuse = (why: string): never => { throw new Refused(why); };

// ─── Small words ──────────────────────────────────────────────────────────────

const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const frontType = (tl: string | null | undefined) => (tl ?? '').split(' // ')[0].split(' — ')[0];
/** "a; b" or "a, b": with a semicolon anywhere, commas belong to the names ("Atla Palani, Nest Tender"). */
const listOf = (s: string) => s.split(s.includes(';') ? ';' : ',').map((x) => x.trim()).filter(Boolean);
/** "Forest ×3, Island" */
const tally = (names: string[]) => {
  const by = new Map<string, number>();
  for (const n of names) by.set(n, (by.get(n) ?? 0) + 1);
  return [...by].map(([n, k]) => (k > 1 ? `${n}×${k}` : n));
};

/** The game's random sources, kept as numbers so a saved game goes on with the same ones (mulberry32, as `rngOf`). */
interface Seeds { table: number; math: number; ai: number }
const draw = (cell: Seeds, k: keyof Seeds): Rng => () => {
  cell[k] = (cell[k] + 0x6d2b79f5) >>> 0;
  let t = cell[k];
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ─── A game ───────────────────────────────────────────────────────────────────

/** How far to play on for the expert. `quiet`: no stop to respond on the way. */
type Goal = { quiet?: boolean } & (
  | { kind: 'stack'; base: number }
  | { kind: 'next' }
  | { kind: 'my_turn'; turn: number; early: boolean }
  /** `attack`: an attack command on its way to the declaration, finished after a question on the way. */
  | { kind: 'step'; step: Step; whose?: SeatId; turn: number; attack?: string }
);
/** Why it stopped: there, a question, a chance to respond, or the game can't go on. */
type Stop = 'there' | 'ask' | 'respond' | 'over' | 'stuck';

interface Saved {
  id: string; seed: number; me: string; them: string; first: string; plan: boolean; bot: 'new' | 'old'; stops: Stops;
  state: TableState; seeds: Seeds;
  /** "#2" of permanents that share a name: given once, kept for the game. */
  tags: Record<string, number>; tagNext: Record<string, number>;
  /** The public log, and how much of it the expert has read. */
  log: string[]; read: number;
  /** What a question interrupted. */
  goal: Goal | null;
  notes: string[];
  /** Stack items already in the log (written once their targets are chosen). */
  told: string[];
}

/** One way to cast a card: as printed, a half, its back face, face down, or for an alternative cost. */
interface Way { key: string; label: string; info: CastInfo; mana: string; timed: TimedAction; face: number; alt?: AltCost; half?: 0 | 1 | 'fuse'; back?: boolean; faceDown?: boolean; free?: boolean }
interface Ref { side?: SeatId; n?: number; name: string; times: number }
/** `as`: what it is good for on the computer's time: a spell, a swap in combat (ninjutsu), an ability with a target; undefined: nothing to stop for. */
interface Play { text: string; iid: string; as?: 'spell' | 'swap' | 'aimed'; /** A spell that only protects or pumps: nothing to cast at the end of the computer's turn. */ shield?: boolean }
interface CastOpts { x?: number; alt?: string; faceDown: boolean; face?: number; modes?: number[]; choice?: number; counts: Partial<Record<OptionalCost['key'], number>>; help: string[]; pool: boolean }

const isLandCard = (def: CardDef | undefined) => /\bLand\b/.test(frontType(def?.typeLine));

function findDeck(name: string): AppDeck {
  const all = appDecks();
  const n = norm(name);
  return all.find((d) => norm(d.name) === n) ?? all.find((d) => d.commanders.some((c) => norm(c).includes(n)))
    ?? refuse(`no deck "${name}". Commanders: ${all.map((d) => d.commanders.join('+').split(',')[0]).join('; ')}`);
}

function planFor(ai: Ai, name: string, deck: SimDeck): { plan: GamePlan | null; note: string } {
  if (!fs.existsSync(PLANS)) return { plan: null, note: `no ${path.basename(PLANS)}: the computer plays without a plan` };
  const all = JSON.parse(fs.readFileSync(PLANS, 'utf8')) as Record<string, unknown>;
  const key = Object.keys(all).find((k) => norm(deck.owner).includes(norm(k)) || norm(k) === norm(name));
  const v = key ? ai.validatePlan(all[key], deck.deck) : null;
  return { plan: v?.plan ?? null, note: !key ? 'no plan for that deck' : !v ? `the plan "${key}" was rejected` : `plan "${key}"${v.unknown.length ? ` (cards not in the deck: ${v.unknown.join(', ')})` : ''}` };
}

const MANA_ORDER: ManaKey[] = ['W', 'U', 'B', 'R', 'G', 'C'];
/** Choices the engine notes on a card that a player would want to read (the rest is its own bookkeeping). */
const CHOICES = new Set(['creature_type', 'color', 'card_type', 'card_name', 'player', 'number', 'level']);
const QUIET_EVENTS = new Set<TableEvent['type']>(['rules', 'tap', 'untap_all', 'step', 'arrange', 'shuffle', 'token_art', 'top_revealed', 'next_turn', 'look_top', 'search']);
/** Abilities that are never a reason to stop and ask "respond?". */
const NO_RESPONSE = /^(crew|saddle|station|foretell|plot|suspend|equip|reconfigure)$|cycling$/;

class Game {
  private readonly behaviourOf: BehaviourOf;
  private readonly decks: [SimDeck, SimDeck];
  private readonly rng: Rng;
  private readonly math: Rng;
  /** Pays the expert's costs (it never decides anything). */
  private readonly payer: AiPlayer;
  private readonly bot: Opponent;
  planNote = '';
  /** Answers given beforehand with "targets a; b". */
  private queue: string[] = [];
  /** This command named targets that were taken: "you may destroy target …" is then a yes. */
  private aimed = false;
  private stop: Stop = 'there';
  private lastPass = '';
  /** An answer or a block just played on to the expert's next main phase: an "end" written after it has been done. */
  private carried = false;
  /** Said once, above the state. */
  private say: string[] = [];

  constructor(readonly s: Saved, private readonly ai: Ai) {
    this.decks = [tableDeckOf(findDeck(s.me)), tableDeckOf(findDeck(s.them))];
    this.behaviourOf = buildCatalog(this.decks.map((d, seat) => ({ seat, defs: [...d.deck.commanders, ...d.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords).behaviourOf;
    this.rng = draw(s.seeds, 'table');
    this.math = draw(s.seeds, 'math');
    this.payer = new ai.AiPlayer(ME, this.behaviourOf);
    const { plan, note } = s.plan ? planFor(ai, s.them, this.decks[BOT]) : { plan: null, note: '' };
    this.planNote = note;
    this.bot = new ai.AiPlayer(BOT, this.behaviourOf, { plan, rng: draw(s.seeds, 'ai') });
  }

  static begin(ai: Ai, q: { id: string; me: string; them: string; seed: number; first: string; plan: boolean; bot: 'new' | 'old'; stops: Stops }): Game {
    const s: Saved = { ...q, state: undefined as unknown as TableState, seeds: { table: q.seed >>> 0, math: (q.seed * 7919) >>> 0, ai: (q.seed * 31 + BOT) >>> 0 }, tags: {}, tagNext: {}, log: [], read: 0, goal: null, notes: [], told: [] };
    const g = new Game(s, ai);
    s.state = createTable([{ name: 'Expert', deck: g.decks[ME].deck }, { name: 'Computer', deck: g.decks[BOT].deck }]);
    for (const e of startEvents(s.state, g.rng)) s.state = apply(s.state, e);
    for (const [seat, d] of g.decks.entries()) if (d.missing.length) g.say.push(`missing from ${seat === ME ? 'your' : 'their'} deck (not in the card file): ${d.missing.join(', ')}`);
    return g;
  }

  // ── The table as the expert sees it ──

  private seen: { state: TableState; view: TableState; ev: EngineView; chars: CharsOf } | null = null;
  private get now() {
    if (this.seen?.state !== this.s.state) {
      const view = viewFor(this.s.state, ME);
      const ev = { table: this.ai.withoutPlaceholders(view), overlay: snapshotOf(view)?.overlay } as EngineView;
      this.seen = { state: this.s.state, view, ev, chars: view.rules ? charsFor(ev, this.behaviourOf) : () => null };
      for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
        if (this.s.tags[iid]) continue;
        const n = this.plain(iid, view);
        this.s.tags[iid] = this.s.tagNext[n] = (this.s.tagNext[n] ?? 0) + 1;
      }
    }
    return this.seen!;
  }
  private get view() { return this.now.view; }
  private get snap(): RulesSnapshot | null { return snapshotOf(this.view); }
  private get question(): Question | undefined { const s = this.snap; return s?.pending?.seat === ME ? s.private[String(ME)]?.question : undefined; }
  get over() { return this.s.state.players.some((p) => p.lost); }
  private get stuck() { return snapshotOf(this.s.state)?.stuck; }

  /** A card's name as the expert may read it: the face that is up; "face-down" for one it can't see. */
  private plain(iid: string, view = this.view): string {
    const c = view.cards[iid];
    if (!c) return isPlaceholder(iid) ? 'a hidden card' : iid;
    if (c.faceDown && (c.controller !== ME || view.players.some((p) => p.zones.battlefield.includes(iid)))) return 'face-down';
    const def = shownDef(view, c);
    return def?.faces?.[c.faceIndex]?.name ?? def?.name ?? 'a hidden card';
  }
  /** The same with "#2" while several permanents share the name. */
  private label(iid: string): string {
    const p = /^p(\d+)$/.exec(iid);
    if (p) return Number(p[1]) === ME ? 'me' : 'them';
    const item = this.snap?.stack.items.find((i) => i.id === iid);
    if (item) return `${item.source.name} (on the stack)`;
    const name = this.plain(iid);
    const own = name === 'face-down' && this.view.cards[iid]?.controller === ME ? `face-down[${shownName(this.view.defs[this.view.cards[iid].defId])}]` : name;
    const field = this.field;
    return field.includes(iid) && field.filter((i) => this.plain(i) === name).length > 1 ? `${own}#${this.s.tags[iid]}` : own;
  }
  private get field() { return this.view.players.flatMap((p) => p.zones.battlefield); }
  private zoneOf(iid: string): { zone: ZoneId; seat: SeatId } | null {
    for (const p of this.view.players) for (const z of Object.keys(p.zones) as ZoneId[]) if (p.zones[z].includes(iid)) return { zone: z, seat: p.seat };
    return null;
  }
  private pt(iid: string) { const c = this.now.chars(iid); return c?.power !== undefined && /\bCreature\b/.test(c.typeLine ?? '') ? ` ${c.power}/${c.toughness}` : ''; }

  // ── Names in commands ──

  private ref(token: string): Ref {
    let t = norm(token), side: SeatId | undefined, n: number | undefined, times = 1;
    const whose = /^(my|their)\s+/.exec(t);
    if (whose) { side = whose[1] === 'my' ? ME : BOT; t = t.slice(whose[0].length); }
    const many = /\s*[x×](\d+)$/.exec(t);
    if (many) { times = Number(many[1]); t = t.slice(0, -many[0].length); }
    const nth = /\s*#(\d+)$/.exec(t);
    if (nth) { n = Number(nth[1]); t = t.slice(0, -nth[0].length); }
    return { side, n, name: t, times };
  }
  /** How well a card (or player, or stack item) answers to a name: 0 not at all, 3 exactly. */
  private fit(iid: string, r: Ref): number {
    const p = /^p(\d+)/.exec(iid);
    if (p) return (Number(p[1]) === ME ? ['me', 'myself', 'expert'] : ['them', 'bot', 'computer', 'opponent']).includes(r.name) ? 3 : 0;
    const item = this.snap?.stack.items.find((i) => i.id === iid);
    const c = this.view.cards[iid];
    if (r.side !== undefined && (item ? item.controller : c?.controller) !== r.side) return 0;
    if (r.n !== undefined && this.s.tags[iid] !== r.n) return 0;
    const names = [item?.source.name ?? this.plain(iid), ...(c && !item ? [this.view.defs[c.defId]?.name ?? '', ...(this.view.defs[c.defId]?.faces ?? []).map((f) => f.name)] : [])].filter(Boolean).map(norm);
    if (!r.name) return 0;
    return Math.max(...names.map((n) => (n === r.name || n.split(' // ').includes(r.name) ? 3 : n.startsWith(r.name) ? 2 : n.includes(r.name) ? 1 : 0)));
  }
  /** The cards among `ids` a token names ("Egg", "my Egg#2", "Egg x3"); refused when it could be two different ones. */
  private pick(ids: readonly string[], token: string, used: readonly string[] = []): string[] {
    const r = this.ref(token);
    const free = ids.filter((i) => !used.includes(i));
    const best = Math.max(0, ...free.map((i) => this.fit(i, r)));
    if (!best) return [];
    const hits = free.filter((i) => this.fit(i, r) === best);
    const kinds = new Set(hits.map((i) => `${this.view.cards[i]?.controller ?? ''}|${this.plain(i)}`));
    if (kinds.size > 1) refuse(`"${token}" could be ${[...new Set(hits.map((i) => `${this.view.cards[i]?.controller === ME ? 'my' : 'their'} ${this.label(i)}`))].join(' or ')}: say which`);
    return hits.slice(0, r.times);
  }
  private one(ids: readonly string[], token: string, where: string): string {
    return this.pick(ids, token)[0] ?? refuse(`no "${token}" ${where}`);
  }

  // ── Steps ──

  /** Apply one step's events and write what everyone at the table saw of them. */
  private take(events: TableEvent[]) {
    const was = this.now;
    for (const e of events) {
      const before = this.s.state;
      this.s.state = apply(before, e);
      this.tell(before, e);
    }
    this.tellRules(was.view);
  }

  private lastLife: { seat: SeatId; from: number; at: number } | null = null;
  private line(text: string) {
    const log = this.s.log, last = log[log.length - 1] ?? '';
    const same = /^(.*?)(?: \(×(\d+)\))?$/.exec(last);
    if (log.length > this.s.read && same && same[1] === text) log[log.length - 1] = `${text} (×${Number(same[2] ?? 1) + 1})`;
    else log.push(text);
  }

  private tell(before: TableState, e: TableEvent) {
    if (QUIET_EVENTS.has(e.type) || (e.type === 'choose' && !CHOICES.has(e.key))) return;
    const after = this.s.state;
    const who = 'seat' in e ? (e.seat === ME ? 'You' : 'Bot') : '';
    if (e.type === 'begin_turn') { this.line(`── turn ${after.turn}: ${after.activeSeat === ME ? 'YOU' : 'BOT'}`); return; }
    if (e.type === 'life') {
      const from = before.players[e.seat].life, to = after.players[e.seat].life;
      if (from === to) return;
      const l = this.lastLife;
      if (l && l.seat === e.seat && l.at === this.s.log.length - 1 && l.at >= this.s.read) this.s.log[l.at] = `life ${who} ${l.from}→${to}`;
      else { this.s.log.push(`life ${who} ${from}→${to}`); this.lastLife = { seat: e.seat, from, at: this.s.log.length - 1 }; }
      return;
    }
    if (e.type === 'draw') {
      if (e.seat !== ME) { this.line(`Bot draws${e.count > 1 ? ` ${e.count}` : ''}`); return; }
      const had = new Set(before.players[ME].zones.hand);
      this.line(`You draw ${after.players[ME].zones.hand.filter((i) => !had.has(i)).map((i) => shownName(after.defs[after.cards[i].defId])).join(', ') || 'nothing'}`);
      return;
    }
    let text = logTextFor(before, after, e, ME);
    if (!text) return;
    if (e.type === 'move') {
      const items = snapshotOf(before)?.stack.items ?? [];
      const spell = e.iids.length === 1 && items.some((i) => i.kind === 'spell' && i.source.iid === e.iids[0]);
      if (spell && e.to === 'battlefield') text = text.replace(/^(Played|Put|Cast)\s+/, 'resolves: ').replace(/ (onto the battlefield|from the command zone).*$/, '');
      if (e.played && e.iids.length === 1) text = `Played ${this.plain(e.iids[0])}`;
      if (e.played) text = text.replace(/^Played /, '').replace(/(: \w+)? → battlefield$/, '').replace(/^/, 'land ');
      if (spell) text = text.replace(/: (hand|command|graveyard|exile|library) → /, ' → ');
      text = text.replace(/: battlefield → graveyard$/, e.sacrifice ? ' sacrificed' : ' died / went to the graveyard');
    }
    if (e.type === 'commander_damage') { this.line(`commander damage to ${e.to === ME ? 'you' : 'the bot'} +${e.delta}`); return; }
    this.line(`${who}${who ? ': ' : ''}${cut(text, 160)}`);
  }

  /** A stack item in words, with what it is aimed at. */
  private itemWords(i: StackItem, max: number): string {
    const aims = Object.values(i.targets).flat().map((x) => ('seat' in x ? (x.seat === ME ? 'you' : 'the bot') : 'iid' in x ? this.label(x.iid) : this.label(x.stackId)));
    // "Mutavault (ability)" says little: what it does, in a few words.
    const does = /\((ability|trigger)\)/.test(i.text) ? (() => { try { return effectsWords(i.effects); } catch { return ''; } })() : '';
    return `${cut(does ? `${i.text.replace(/ \((ability|trigger)\)/, '')}: ${does}` : i.text, max)}${aims.length && !i.text.includes('→') ? ` → ${aims.join(', ')}` : ''}`;
  }

  /** What a step changed on the stack and in combat, and what the engine noted. */
  private tellRules(was: TableState) {
    const a = snapshotOf(was), b = this.snap;
    if (!b) return;
    for (const i of b.stack.items) {
      if (this.s.told.includes(i.id) || (b.pending?.kind === 'targets' && b.pending.itemId === i.id)) continue;
      this.s.told = [...this.s.told, i.id].slice(-80);
      const who = i.controller === ME ? 'You' : 'Bot';
      this.line(i.kind === 'spell' ? `${who} cast${who === 'Bot' ? 's' : ''} ${this.itemWords(i, 150)}${i.cast?.x !== undefined ? ` (X=${i.cast.x})` : ''}` : `${who} ${i.kind === 'activated' ? 'activate' : 'trigger'}${who === 'Bot' ? 's' : ''}: ${this.itemWords(i, 150)}`);
    }
    const c = b.overlay.combat, c0 = a?.overlay.combat;
    const fresh = (c?.attackers ?? []).filter((x) => !c0?.attackers.some((y) => y.iid === x.iid));
    if (c && fresh.length) this.line(`${c.attackingSeat === ME ? 'You attack' : 'Bot attacks'} with ${fresh.map((x) => `${this.label(x.iid)}${this.pt(x.iid)}${x.planeswalker ? ` (at ${this.label(x.planeswalker)})` : ''}`).join(', ')}`);
    const blocks = Object.entries(c?.blockers ?? {}).filter(([i]) => !c0?.blockers[i]);
    if (blocks.length) this.line(`blocks: ${blocks.map(([i, at]) => `${this.label(i)}${this.pt(i)} → ${at.map((x) => this.label(x)).join(' & ')}`).join(', ')}`);
    for (const n of b.recent ?? []) {
      if (/holds every priority|asks to hold|activated ninjutsu|: ninjutsu — it enters/.test(n) || this.s.notes.includes(n)) continue;
      this.s.notes = [...this.s.notes, n].slice(-60);
      this.line(`· ${cut(n, 170)}`);
    }
  }

  /** One action of the expert's; refused with the engine's words, and then nothing happened. */
  private act(a: RulesAction) {
    let r: ReturnType<typeof rulesStep>;
    try { r = rulesStep(this.s.state, a, this.behaviourOf, this.rng); } catch (e) { return refuse(`the engine failed on it: ${(e as Error).message}`); }
    if (r.error) refuse(r.error);
    const end = r.events[r.events.length - 1];
    // Never on the player's word: a cost the engine couldn't take, or a permission it doesn't see, undoes the move.
    const was = snapshotOf(this.s.state), casting = ['cast', 'activate', 'play_land', 'turn_face_up', 'unlock'].includes(a.kind);
    const noted = end?.type === 'rules' ? ((end.state as unknown as RulesSnapshot | null)?.recent ?? []).find((n) => !was?.recent?.includes(n) && /\bpay\b.*by hand|check that a card does \(done by hand\)/.test(n)) : undefined;
    if (noted && casting) refuse(`not done: ${noted}. ("tap <source> for <colour>" floats the right mana first)`);
    if (noted && a.kind === 'answer' && was?.pending?.kind === 'replay') refuse(`not done: ${noted}. "cancel" takes the spell back`);
    const jam = end?.type === 'rules' ? (end.state as unknown as RulesSnapshot | null)?.stuck : undefined;
    // Stuck on a cast or the like: it is as if it wasn't tried. (Passing or answering is the only way on: that one happens.)
    if (jam && a.kind !== 'pass' && a.kind !== 'answer' && a.kind !== 'cancel') refuse(`the engine got stuck on ${jam.what}: not done`);
    this.take(r.events);
  }

  private botMoves(): boolean {
    const before = this.s.state;
    const u = process.cpuUsage();
    const step = this.ai.aiStep(before, BOT, this.bot, this.behaviourOf, this.rng);
    const c = process.cpuUsage(u);
    this.botLog(before, step, Math.round((c.user + c.system) / 1000));
    if (!step) return false;
    this.take(step.events);
    return true;
  }

  /** The computer's reasoning, for a commentator to read after the game. Never shown to the expert during it. */
  private botLog(t: TableState, step: AiStep | null, ms: number) {
    const name = (iid: string) => (/^p\d$/.test(iid) ? t.players[Number(iid[1])].name : t.defs[t.cards[iid]?.defId ?? '']?.name ?? iid);
    const at = `T${t.turn} ${t.step ?? t.phase} ${t.activeSeat === BOT ? 'own turn' : "expert's turn"} life ${t.players[BOT].life}-${t.players[ME].life}`;
    const a = step?.action;
    const what = !step ? 'NO MOVE ACCEPTED' : a && 'iid' in a && a.iid ? `${a.kind.replace(/_/g, ' ')} ${name(a.iid)}${a.kind === 'activate' ? ` #${a.index}` : ''}${a.kind === 'cast' && a.info ? ` ${JSON.stringify(a.info)}` : ''}`
      : a?.kind === 'answer' ? `answer ${Array.isArray(a.answer) ? `[${(a.answer as (string | number)[]).map((x) => (typeof x === 'string' ? name(x) : x)).join(', ')}]` : cut(JSON.stringify(a.answer).replace(/"(c\d+[^"]*)"/g, (_, i: string) => `"${name(i)}"`), 160)}` : a?.kind ?? step.text ?? 'events';
    const considered = (step?.considered ?? []).map((x) => `${x.chosen ? '*' : ''}${x.what}${x.value !== undefined ? ` ${Math.round(x.value * 10) / 10}` : ''}${x.why ? ` (${x.why})` : ''}`).join(' · ');
    // The same empty pass again in the same step says nothing new.
    const plain = a?.kind === 'pass' && !considered && !step?.refused ? `${at}|${step?.why}` : '';
    if (plain && plain === this.lastPass) return;
    this.lastPass = plain;
    const refusals = step?.refusals.length ? ` | refused: ${step.refusals.map((r) => `${r.action.kind}: ${r.error}`).join('; ')}` : '';
    fs.appendFileSync(path.join(DIR, `${this.s.id}.bot.log`), `${at} | ${what} | why: ${step?.why ?? '-'}${considered ? ` | considered: ${considered}` : ''}${refusals} | ${ms}ms\n`);
  }

  // ── Playing on ──

  /** Play until the goal, a question, or a chance to respond. `pass`: give up the priority held now first. */
  private go(goal: Goal, pass = false): Stop {
    this.s.goal = goal;
    let giving = pass;
    for (let guard = 0; guard < 4000; guard++) {
      if (this.over) return (this.stop = 'over');
      const t = this.s.state;
      if (t.phase === 'playing' && !t.rules) { this.act({ kind: 'start', flow: 'auto', ...this.roll() }); continue; }
      if (this.stuck) return (this.stop = 'stuck');
      const s = snapshotOf(t);
      if (s && !s.pending && !(s.holdAll ?? []).includes(ME)) { this.act({ kind: 'hold', seat: ME, mode: 'all' }); continue; }
      if (goal.kind === 'stack' && s && !s.pending && s.stack.items.length <= goal.base) return this.there();
      const seat = this.ai.waitingOn(t);
      if (seat === BOT) { if (this.botMoves()) continue; this.say.push(`STALL: the computer has no accepted move at turn ${t.turn} ${t.step}`); return (this.stop = 'stuck'); }
      if (seat === null) { this.say.push(`STALL: nobody to move at turn ${t.turn} ${t.step}`); return (this.stop = 'stuck'); }
      if (!s) return (this.stop = 'ask'); // the opening hand
      if (s.pending) {
        const a = this.byItself(goal);
        if (a === undefined) return (this.stop = 'ask');
        this.act({ kind: 'answer', seat: ME, answer: a });
        continue;
      }
      if (s.stack.priority === null) { this.act({ kind: 'advance', seat: ME }); continue; }
      if (!giving) {
        if (this.reached(goal, s)) return this.there();
        if (!goal.quiet && this.mayRespond(goal, s)) return (this.stop = 'respond');
      }
      giving = false;
      this.act({ kind: 'pass', seat: ME, keep: true });
    }
    this.say.push('STALL: 4000 moves without getting there');
    return (this.stop = 'stuck');
  }
  private there(): Stop { this.s.goal = null; return (this.stop = 'there'); }

  /** `first=me|them`: the roll the engine is told (103.1); otherwise it rolls. */
  private roll(): { roll?: Extract<TableEvent, { type: 'starting_player' }> } {
    if (this.s.first !== 'me' && this.s.first !== 'them') return {};
    const seat = this.s.first === 'me' ? ME : BOT;
    return { roll: { type: 'starting_player', seat, rounds: [[[seat, 20], [1 - seat, 1]]] } };
  }

  private reached(goal: Goal, s: RulesSnapshot): boolean {
    const t = this.s.state, mine = t.activeSeat === ME;
    if (goal.kind === 'stack') return s.stack.items.length <= goal.base;
    if (goal.kind === 'next') return true;
    if (s.stack.items.length) return false;
    // A new main phase of its own is always the expert's.
    if (mine && t.step === 'main1' && (t.turn !== goal.turn || (goal.kind === 'my_turn' && goal.early))) return true;
    return goal.kind === 'step' && t.step === goal.step && (goal.whose === undefined || goal.whose === t.activeSeat);
  }

  /** A real stop: the computer's spell or ability, the blocks just made, or its end step, with something to do about it. */
  private mayRespond(goal: Goal, s: RulesSnapshot): boolean {
    const stops = this.s.stops, t = this.s.state;
    if (stops === 'none') return false;
    const top = s.stack.items[s.stack.items.length - 1];
    if (stops === 'all') return top ? top.controller === BOT : t.activeSeat === BOT || t.step !== 'main1';
    if (top) {
      if (top.controller !== BOT) return false;
      const aimed = Object.values(top.targets).flat().some((x) => ('seat' in x ? x.seat === ME : 'iid' in x ? t.cards[x.iid]?.controller === ME : s.stack.items.find((i) => i.id === x.stackId)?.controller === ME));
      return (top.kind !== 'triggered' || aimed) && this.plays().some((p) => p.as === 'spell' || p.as === 'aimed');
    }
    if (goal.kind === 'stack') return false;
    const fight = t.step === 'declare_blockers' && !!s.overlay.combat?.attackers.length;
    return fight ? this.plays().some((p) => p.as) : t.step === 'end' && t.activeSeat === BOT && this.plays().some((p) => p.as === 'spell' && !p.shield);
  }

  /** Answers given beforehand, and questions with only one answer; undefined: the expert must say. */
  private byItself(goal: Goal): Answer | undefined {
    const q = this.question;
    if (!q) return refuse(`asked "${this.snap?.pending?.text}" but no question is shown: try "cancel"`);
    if (q.kind === 'roll') return 1 + Math.floor(this.rng() * q.sides);
    if (q.kind === 'choose_option' && q.options.length === 1) return 0;
    if (q.kind === 'order_items' && new Set(q.items.map((i) => i.label)).size === 1) return q.items.map((i) => i.id);
    if (q.kind === 'choose_objects' && !q.among.length) return [];
    if (q.kind === 'search' && !q.among.length && !q.unsure.length) return [];
    // Playing on past its own combat: no attack, but for the creatures that must (508.1d).
    if (this.attackAsked(q) && goal.kind !== 'next' && !(goal.kind === 'step' && goal.step === 'declare_attackers')) {
      // (An additional combat, after an attack of its own this turn: asked again.)
      if (this.attackedIn === this.s.state.turn) return undefined;
      return defaultAnswer(q);
    }
    if (q.kind === 'may' && this.aimed && /\((target|targets): /.test(q.text)) return true;
    if (!this.queue.length) return undefined;
    const got = this.fromQueue(q);
    if (got === undefined) { this.say.push(`"${this.queue[0]}" doesn't answer the question below`); this.queue = []; } else this.aimed = true;
    return got;
  }
  private attackAsked(q = this.question) { return this.snap?.pending?.kind === 'combat' && q?.kind === 'choose_objects' && /with which creatures\?$/.test(q.text) && / attack\b/.test(q.text); }
  private blockAsked(q = this.question) { return this.snap?.pending?.kind === 'combat' && q?.kind === 'choose_objects' && /block with which creatures\?$/.test(q.text); }

  /** The next words of "targets …" as an answer to this question, as many as it takes; undefined when the first doesn't fit. */
  private fromQueue(q: Question): Answer | undefined {
    const next = this.queue[0];
    const take = (ids: readonly string[], max: number) => {
      const out: string[] = [];
      while (this.queue.length && out.length < max) {
        const got = this.pick(ids, this.queue[0], out);
        if (!got.length) break;
        out.push(...got.slice(0, max - out.length));
        this.queue.shift();
      }
      return out;
    };
    switch (q.kind) {
      case 'choose_objects': case 'search': {
        const ids = q.kind === 'search' ? [...new Set([...q.among, ...q.unsure])] : q.among;
        if (/^none$/i.test(next) && !q.min) { this.queue.shift(); return []; }
        const out = take(ids, q.max ?? ids.length);
        return out.length ? out : undefined;
      }
      case 'dig': { const top = take(q.fit, q.max); return top.length ? { top, away: q.cards.filter((c) => !top.includes(c)) } : undefined; }
      default: {
        const n = q.kind === 'choose_modes' ? Math.max(1, this.queue.findIndex((x) => !this.optionAt(q.options, x)) < 0 ? this.queue.length : this.queue.findIndex((x) => !this.optionAt(q.options, x))) : q.kind === 'divide' ? q.parts.length : 1;
        try { const a = this.read(q, this.queue.slice(0, n).join('; ')); this.queue.splice(0, n); return a; } catch (e) { if (e instanceof Refused) return undefined; throw e; }
      }
    }
  }
  /** An option by number (from 1) or words; 0 when none fits, else its number from 1. */
  private optionAt(options: readonly string[], token: string): number {
    if (/^\d+$/.test(token)) return Number(token) <= options.length ? Number(token) : 0;
    const t = norm(token);
    const k = options.findIndex((o) => norm(o) === t), j = k >= 0 ? k : options.findIndex((o) => norm(o).startsWith(t));
    return (j >= 0 ? j : options.findIndex((o) => norm(o).includes(t))) + 1;
  }

  /** The expert's words as the answer to a question. */
  private read(q: Question, words: string): Answer {
    const w = words.trim(), low = norm(w);
    if (low === 'ok' || low === 'default') return defaultAnswer(q);
    const tokens = listOf(w);
    const objects = (ids: readonly string[]): string[] => {
      if (/^(none|no|nothing)$/.test(low)) return [];
      if (low === 'all') return [...ids];
      const out: string[] = [];
      for (const t of tokens.flatMap((x) => (/^[\d\s]+$/.test(x) ? x.split(/\s+/) : [x]))) {
        if (/^\d+$/.test(t)) { out.push(ids[Number(t) - 1] ?? refuse(`there is no option ${t}`)); continue; }
        const got = this.pick(ids, t, out);
        if (!got.length) refuse(`"${t}" is not one of the choices`);
        out.push(...got);
      }
      return out;
    };
    const yes = /^y(es)?\b/.test(low) ? true : /^no?\b/.test(low) ? false : undefined;
    switch (q.kind) {
      case 'may': return yes ?? refuse('answer yes or no');
      case 'pay': return yes === undefined ? refuse('answer yes or no (an {X}: "yes x=3")') : yes ? this.payAsked(q, Number(/x=(\d+)/.exec(low)?.[1] ?? 0)) : false;
      case 'number': case 'roll': return /^\d+$/.test(low) ? Number(low) : refuse('answer with a number');
      case 'choose_option': return this.optionAt(q.options, w) ? this.optionAt(q.options, w) - 1 : refuse(`"${w}" is not one of the options`);
      case 'choose_modes': return tokens.flatMap((t) => (/^[\d\s]+$/.test(t) ? t.split(/\s+/) : [t])).map((t) => String((this.optionAt(q.options, t) || refuse(`"${t}" is not one of the modes`)) - 1));
      case 'choose_objects': return objects(q.among);
      case 'search': return objects([...new Set([...q.among, ...q.unsure])]);
      case 'dig': { const top = objects(q.fit); return { top, away: q.cards.filter((c) => !top.includes(c)) }; }
      case 'order_library': { const top = objects(q.cards); return { top, away: q.cards.filter((c) => !top.includes(c)) }; }
      case 'order_items': {
        const out = tokens.flatMap((t) => t.split(/\s+/)).map((t) => q.items[Number(t) - 1]?.id ?? refuse('answer with the numbers in order, or "ok"'));
        return [...out, ...q.items.map((i) => i.id).filter((i) => !out.includes(i))];
      }
      case 'divide': { const n = w.split(/[\s,;/+]+/).filter(Boolean).map(Number); return n.length === q.parts.length && n.every(Number.isInteger) ? n : refuse(`one number for each of the ${q.parts.length}, adding up to ${q.total}`); }
    }
  }

  /** "Yes, I pay": the sources are named so that the engine really takes the mana (a plain yes to attack would be the player's word). */
  private payAsked(q: Extract<Question, { kind: 'pay' }>, x: number): Answer {
    if (q.mana) return /\{X\}/i.test(q.mana.cost) ? { x, sources: this.payment(parseCost(q.mana.cost, x), q.mana.exclude ?? [])?.sources ?? [] } : true;
    if (q.tax) {
      const named = q.tax.sources ?? [];
      const pay = this.payment(parseCost(q.tax.mana + q.costs), q.tax.attackers, named);
      return { sources: [...named, ...(pay?.sources ?? [])].filter((s) => !named.some((n) => n.iid === s.iid)) };
    }
    return true;
  }

  // ── Paying ──

  /**
   * What to tap for this cost (undefined: nothing, or the floating mana covers it). Refused when it can't be
   * paid: never cast "on the player's word". `given`: sources named already for the same total.
   */
  private payment(parts: CostParts, without: readonly string[] = [], given: { iid: string; index: number }[] = []): Payment | undefined {
    const pool = this.snap?.pool?.[String(ME)];
    if (!costTotal(parts) || (!given.length && payFromPool(pool, parts))) return undefined;
    if (!without.length && !given.length) {
      const got = this.payer.payForAbility(this.view, '', partsText(parts));
      return got === null ? this.cantPay(partsText(parts)) : got === 'none' ? undefined : got;
    }
    const all = this.payer.manaSources(this.view);
    const have = all.filter((x) => given.some((g) => g.iid === x.iid));
    const rest = all.filter((x) => !without.includes(x.iid) && !have.includes(x));
    const got = this.ai.choosePayment(pool, parts, [...have.map((h) => ({ ...h, rank: -9 })), ...rest]);
    if (!got) return this.cantPay(partsText(parts));
    return { sources: got.filter((g) => !given.some((h) => h.iid === g.iid)).map((g) => ({ iid: g.iid, index: g.index })) };
  }
  private cantPay(cost: string): never { return refuse(`can't pay ${cost}: you have ${this.manaWords()}`); }

  private manaWords(): string {
    const colours = (s: ManaSource) => {
      if (s.options?.length) return s.options.join('/');
      const n = poolTotal(s.makes);
      return s.makes.any ? (n > 1 ? `any×${n}` : 'any') : MANA_ORDER.filter((k) => s.makes[k]).map((k) => k.repeat(s.makes[k]!)).join('');
    };
    const src = this.payer.manaSources(this.view);
    const float = poolText(this.snap?.pool?.[String(ME)]);
    const filters = this.mine.filter((i) => !this.view.cards[i].tapped && this.abilities(i, true).some((a) => a.cost));
    return `${src.reduce((n, s) => n + poolTotal(s.makes), 0)} mana${src.length ? ` (${tally(src.map(colours)).join(' ')})` : ''}${float ? ` + floating ${float}` : ''}${filters.length ? ` + filters: ${tally(filters.map((i) => this.plain(i))).join(', ')}` : ''}`;
  }

  // ── Casting ──

  private get castable(): string[] {
    const { ev, view } = this.now, me = view.players[ME].zones;
    const granted = (i: string) => !!view.cards[i] && ((ev.overlay.mayPlay ?? []).some((m) => m.seat === ME && m.iids.includes(i)) || !!exiledWithGrant(ev, this.behaviourOf, ME, i));
    const exile = view.players.flatMap((p) => p.zones.exile).filter((i) => granted(i) || (view.cards[i]?.owner === ME && ((this.snap?.adventures ?? []).includes(i) || !!playFrom(ev, this.behaviourOf, ME, i, 'cast') || !!this.alts(i).length)));
    const yard = view.players.flatMap((p) => p.zones.graveyard).filter((i) => granted(i) || (view.cards[i].owner === ME && (!!playFrom(ev, this.behaviourOf, ME, i, isLandCard(view.defs[view.cards[i].defId]) ? 'land' : 'cast') || !!this.alts(i).length)));
    const top = me.library[0];
    const stack = new Set((this.snap?.stack.items ?? []).flatMap((i) => (i.kind === 'spell' && i.source.iid ? [i.source.iid] : [])));
    return [...me.hand, ...me.command, ...exile, ...yard, ...(top && view.cards[top] ? [top] : [])].filter((i) => !stack.has(i));
  }
  private alts(iid: string): AltCost[] { try { return altCosts(this.now.ev, this.behaviourOf, ME, iid); } catch { return []; } }

  /** Every way this card can be cast, the plain one first. */
  private ways(iid: string): Way[] {
    const { view, ev } = this.now;
    const def = view.defs[view.cards[iid].defId], zone = this.zoneOf(iid)?.zone;
    const out: Way[] = [];
    const halves = halvesOf(def), layout = layoutOf(def);
    const back = def.faces?.[1];
    const away = (this.snap?.adventures ?? []).includes(iid);
    const free = paidWithLife(ev, this.behaviourOf, ME, iid) || (ev.overlay.mayPlay ?? []).some((m) => m.seat === ME && m.free && m.iids.includes(iid));
    if (halves && layout) {
      halves.forEach((h, k) => {
        if (away && k === 1) return;
        out.push({ key: norm(h.name), label: h.name, info: { half: k as 0 | 1 }, mana: h.manaCost || '{0}', timed: { kind: 'cast', typeLine: h.typeLine, half: k }, face: k, half: k as 0 | 1 });
      });
    } else if (!isLandCard(def)) {
      out.push({ key: '', label: shownName(def), info: {}, mana: free ? '{0}' : def.manaCost ?? '{0}', timed: isModalDfc(def) ? { kind: 'cast', typeLine: def.faces![0].typeLine ?? '' } : { kind: 'cast' }, face: 0, free });
    }
    if (back && isModalDfc(def) && !/\bLand\b/.test(frontType(back.typeLine))) out.push({ key: norm(back.name), label: back.name, info: { face: 1 }, mana: back.manaCost ?? '{0}', timed: { kind: 'cast', typeLine: back.typeLine ?? '', half: 1 }, face: 1, back: true });
    for (const alt of this.alts(iid)) {
      const instant = alt.alt === 'sneak' ? { typeLine: 'Instant' } : alt.alt === 'bestow' ? { typeLine: 'Enchantment — Aura' } : {};
      out.push({ key: `${alt.alt} ${norm(alt.label)}`, label: alt.label, info: { alt: alt.alt, ...(alt.alt === 'warp' || alt.alt === 'blitz' ? { altCost: alt.mana } : {}) }, mana: alt.mana, timed: { kind: 'cast', ...instant }, face: 0, alt });
    }
    const up = zone === 'hand' ? faceUpCost(ev.table, this.behaviourOf, iid) : null;
    if (up && (up.how === 'morph' || up.how === 'megamorph' || up.how === 'disguise')) out.push({ key: 'facedown', label: 'face down', info: { faceDown: up.how }, mana: '{3}', timed: { kind: 'cast' }, face: 0, faceDown: true });
    // From a graveyard or exile with no standing permission, only its own way back (flashback, escape) is one.
    const plain = zone !== 'graveyard' && zone !== 'exile' ? true : free || away || (ev.overlay.mayPlay ?? []).some((m) => m.seat === ME && m.iids.includes(iid)) || !!exiledWithGrant(ev, this.behaviourOf, ME, iid) || !!playFrom(ev, this.behaviourOf, ME, iid, 'cast');
    return plain ? out : out.filter((w) => w.alt);
  }

  /** The whole cost of casting it this way, extras included (601.2f). */
  private cost(iid: string, w: Way, x: number, extras: ExtraCost[] = []): CostParts {
    const { ev } = this.now;
    if (w.faceDown) return spellCost(ev, this.behaviourOf, ME, iid, 0, null, extras, { faceDown: true })?.parts ?? parseCost('{3}');
    const def = this.view.defs[this.view.cards[iid].defId];
    const part = spellPart(def, { ...(w.back ? { back: true } : {}), ...(w.half !== undefined ? { half: w.half } : {}), ...(w.alt ? { alt: w.alt.alt } : {}) });
    const instead = w.alt ?? (w.half !== undefined || w.back || w.free ? { mana: w.mana, label: w.label } : null);
    return spellCost(ev, this.behaviourOf, ME, iid, x, instead, extras, part ? { spell: part } : {})?.parts ?? parseCost(w.mana, x);
  }

  private spellIndex(iid: string, face: number) {
    const c = this.view.cards[iid];
    return this.behaviourOf(c.copyOf ?? c.defId)?.faces[face]?.abilities.findIndex((a) => a.kind === 'spell') ?? -1;
  }
  private timing() { const s = this.snap!; return { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }; }

  private castWords(rest: string): { name: string; o: CastOpts } {
    const o: CastOpts = { faceDown: false, counts: {}, help: [], pool: false };
    const [, head, tail] = /^(.*?)(?:\s+targets?\s+(.*))?$/i.exec(rest)!;
    this.queue = tail ? listOf(tail) : [];
    let name = ` ${head} `;
    const flag = (re: RegExp, f: (m: RegExpExecArray) => void) => { const m = re.exec(name); if (m) { f(m); name = name.replace(m[0], ' '); } };
    flag(/\s+help\s+(.*)$/i, (m) => { o.help = listOf(m[1]); });
    flag(/\sx=(\d+)\s/i, (m) => { o.x = Number(m[1]); });
    flag(/\sface-?down\s/i, () => { o.faceDown = true; });
    flag(/\sface=(\d)\s/i, (m) => { o.face = Number(m[1]); });
    flag(/\smodes?=([\d,]+)\s/i, (m) => { o.modes = m[1].split(',').filter(Boolean).map((n) => Number(n) - 1); });
    flag(/\schoice=(\d+)\s/i, (m) => { o.choice = Number(m[1]) - 1; });
    for (const [word, keys] of [['kick', ['kicker', 'multikicker']], ['offspring', ['offspring']], ['replicate', ['replicate']], ['squad', ['squad']]] as [string, OptionalCost['key'][]][]) {
      flag(new RegExp(`\\s${word}(?:ed)?(?:=(\\d+))?\\s`, 'i'), (m) => { for (const k of keys) o.counts[k] = Number(m[1] ?? 1); });
    }
    flag(/\salt=(.+?)\s*$/i, (m) => { o.alt = norm(m[1]); });
    return { name: name.trim(), o };
  }

  private cast(rest: string) {
    this.needGame();
    const { name, o } = this.castWords(rest);
    const cards = this.castable.filter((i) => !isLandCard(this.view.defs[this.view.cards[i].defId]) || layoutOf(this.view.defs[this.view.cards[i].defId]) === 'adventure');
    const iid = this.one(cards, name, 'you could cast (hand, command zone, or with a permission)');
    const ways = this.ways(iid), n = norm(name);
    const w = (o.faceDown ? ways.find((y) => y.faceDown) : o.alt !== undefined ? ways.find((y) => y.alt && (y.key.includes(o.alt!) || !o.alt)) : o.face !== undefined ? ways.find((y) => y.face === o.face)
      : ways.find((y) => y.key && !y.alt && !y.faceDown && y.key.startsWith(n) && !norm(ways[0].label).startsWith(n)) ?? ways[0]) ?? refuse(`no such way to cast it. Ways: ${ways.map((y) => y.label).join('; ') || 'none now'}`);
    const { ev, view, chars } = this.now;
    const late = timingProblem(ev, this.timing(), this.behaviourOf, ME, iid, w.timed);
    if (late) refuse(late);
    const card = view.cards[iid], def = view.defs[card.defId], defId = card.copyOf ?? card.defId;
    const info: CastInfo = { ...w.info };
    const extras: ExtraCost[] = [];
    let modes: number[] | undefined;
    // 601.2b before 601.2f: what is announced with the spell and changes its total.
    if (w.half === undefined && !w.faceDown && !w.back) {
      const opts = optionalCosts(ev, this.behaviourOf, iid);
      if (opts.length) { Object.assign(info, optionalInfo(opts, o.counts)); extras.push(...optionalExtras(opts, o.counts)); }
      else if (Object.keys(o.counts).length) refuse(`${def.name} has no such optional cost`);
      const mc = w.alt?.alt !== 'overload' ? modalCostsOf(this.behaviourOf, defId) : null;
      if (mc) {
        const spell = this.behaviourOf(defId)?.faces[0].abilities.find((a) => a.kind === 'spell');
        const modal = spell?.kind === 'spell' ? spell.effects.find((e) => e.kind === 'choose_modes') : undefined;
        if (!o.modes) refuse(`choose its modes with modes=1,2: ${modeWords(def.oracleText, modal?.kind === 'choose_modes' ? modal.modes : []).map((m, k) => `${k + 1} ${m}`).join(' | ')}`);
        extras.push(...modeExtras(mc, o.modes!));
      }
      modes = o.modes;
      const cc = costChoiceOf(this.behaviourOf, defId);
      if (cc) {
        const pick = cc.options[o.choice ?? -1] ?? refuse(`choose how to pay its additional cost with choice=N: ${cc.options.map((y, k) => `${k + 1} ${y.words}`).join(' | ')}`);
        info.costChoice = o.choice;
        if (pick.mana) extras.push({ mana: pick.mana, label: 'additional cost' });
      }
    }
    const hasX = !w.free && !w.faceDown && /\{X\}/.test(w.mana);
    if (hasX && o.x === undefined) refuse(`choose X: "cast ${name} x=N" (at most ${this.mostX(iid, w)})`);
    if (hasX) info.x = o.x;
    let parts = this.cost(iid, w, o.x ?? 0, extras);
    // Convoke, improvise, delve: named with "help a; b" they pay their part first (702.51a); the engine asks and is told the same.
    const helped: string[] = [];
    if (o.help.length) {
      const helps = payHelps(ev, this.behaviourOf, ME, iid, parts, chars);
      if (!helps.length) refuse(`${def.name} has no convoke, improvise or delve that something of yours can pay for now`);
      for (const t of o.help) { const got = this.pick(helps[0].among, t, helped); if (!got.length) refuse(`"${t}" can't help pay`); helped.push(...got); }
      parts = applyPayHelp(helps[0], helped.slice(0, helps[0].max), parts, chars).parts;
    }
    // As printed: the payer's own way, which keeps enough for "spells that target this cost {2} more".
    const usual = !helped.length && !extras.length && w.half === undefined && !w.back && !w.faceDown && !w.free ? this.payer.payFor(view, iid, o.x ?? 0, w.alt) : undefined;
    const pay = usual === undefined || usual === null ? this.payment(parts, helped) : usual === 'none' ? undefined : usual;
    const base = this.stackSize();
    this.act({ kind: 'cast', seat: ME, iid, ...(Object.keys(info).length ? { info } : {}), ...(modes ? { modes } : {}), ...(pay ? { pay } : {}) });
    const q = this.question;
    if (helped.length && q?.kind === 'choose_objects' && /help pay\?/.test(q.text)) this.act({ kind: 'answer', seat: ME, answer: helped.slice(0, q.max ?? helped.length) });
    this.settle(base);
  }
  /** The largest X its mana pays. */
  private mostX(iid: string, w: Way): number {
    let x = 0;
    const total = this.payer.manaSources(this.view).reduce((n, s) => n + poolTotal(s.makes), 0) + poolTotal(this.snap?.pool?.[String(ME)]);
    while (x < total && this.pays(this.cost(iid, w, x + 1))) x++;
    return x;
  }
  private pays(parts: CostParts, without: string[] = []): boolean { try { this.payment(parts, without); return true; } catch (e) { if (e instanceof Refused) return false; throw e; } }
  private stackSize() { return snapshotOf(this.s.state)?.stack.items.length ?? 0; }
  /** Resolve what the command put on the stack (down to what was there), asking on the way. */
  private settle(base: number) { this.go({ kind: 'stack', base }); this.queue = this.stop === 'there' ? [] : this.queue; }

  // ── Abilities ──

  /** The activated abilities (mana ones or the others) of a card where it is now, with their words. */
  private abilities(iid: string, mana = false): { index: number; face: number; words: string; cost: string; keyword?: string; hasX: boolean; aimed: boolean }[] {
    const { view, ev } = this.now, c = view.cards[iid], zone = this.zoneOf(iid)?.zone;
    if (!c || !zone || (c.faceDown && zone === 'battlefield')) return [];
    const own = this.behaviourOf(c.copyOf ?? c.defId);
    const b: CardBehaviour | null = zone === 'battlefield' ? withAllGranted(ev, this.behaviourOf, iid, own) : own;
    const face = b?.faces[c.faceIndex] ? c.faceIndex : 0;
    const list = b?.faces[face]?.abilities ?? [];
    const def = shownDef(view, c);
    const lines = (def?.faces?.[c.faceIndex]?.oracleText ?? def?.oracleText ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim()).filter((l) => /^[^"“]*?:\s/.test(l) && !/^(Whenever|When|At)\b/.test(l));
    let k = 0;
    return list.flatMap((a, index) => {
      if (a.kind !== 'activated') return [];
      const kw = keywordLabel(a, list);
      const words = kw ?? (a.isManaAbility && !(lines[k] ?? '').includes('Add') ? 'add mana' : lines[k++] ?? 'ability');
      if (a.isManaAbility !== mana || (a.zone ?? 'battlefield') !== zone) return [];
      return [{ index, face, words, cost: a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join(''), ...(a.keyword ? { keyword: a.keyword } : {}), hasX: a.costs.some((x) => /"X"|\{X\}/.test(JSON.stringify(x))), aimed: targetSlots(a.effects).length > 0 }];
    });
  }
  private abilityCost(iid: string, a: { index: number; face: number; cost: string }, x: number): CostParts {
    const c = this.view.cards[iid], { ev } = this.now;
    const ab = withAllGranted(ev, this.behaviourOf, iid, this.behaviourOf(c.copyOf ?? c.defId))?.faces[a.face]?.abilities[a.index];
    const now = ab?.kind === 'activated' ? activationTotal(ev, this.behaviourOf, ME, iid, ab, x) : null;
    return parseCost(now?.mana ?? a.cost, x);
  }
  private get mine() { return this.field.filter((i) => this.view.cards[i]?.controller === ME); }
  /** Where the expert's activated abilities are: its permanents, hand, command zone, graveyard and exile. */
  private get sources() { const z = this.view.players[ME].zones; return [...this.mine, ...z.hand, ...z.command, ...z.graveyard, ...z.exile]; }

  private use(rest: string) {
    this.needGame();
    const { name: given, o } = this.castWords(rest);
    const nth = /\s#(\d+)$/.exec(` ${given}`);
    const name = nth ? given.slice(0, given.length - nth[0].length + (given.length === nth[0].length - 1 ? 1 : 0)).trim() : given;
    const having = this.sources.filter((i) => this.view.cards[i] && this.abilities(i).length);
    // (Of several alike, one that can: untapped.)
    const r = this.ref(name);
    const best = Math.max(0, ...having.map((i) => this.fit(i, r)));
    const hits = having.filter((i) => best > 0 && this.fit(i, r) === best);
    if (!hits.length) refuse(`nothing of yours called "${name}" has an ability to activate`);
    if (new Set(hits.map((i) => this.plain(i))).size > 1) refuse(`"${name}" could be ${[...new Set(hits.map((i) => this.plain(i)))].join(' or ')}`);
    const late = (i: string, a: { index: number; face: number }) => timingProblem(this.now.ev, this.timing(), this.behaviourOf, ME, i, { kind: 'activate', index: a.index, face: a.face });
    const iid = hits.find((i) => !this.view.cards[i].tapped && this.abilities(i).some((a) => !late(i, a))) ?? hits[0];
    const list = this.abilities(iid), open = list.filter((a) => !late(iid, a));
    const a = nth ? list[Number(nth[1]) - 1] ?? refuse(`it has ${list.length} abilities`) : list.length === 1 ? list[0] : open.length === 1 ? open[0]
      : refuse(`which ability? ${list.map((y, k) => `#${k + 1} ${y.words}`).join(' | ')}`);
    const why = late(iid, a);
    if (why) refuse(why);
    if (a.hasX && o.x === undefined) refuse(`choose X: "use ${name} x=N"`);
    const pay = this.payment(this.abilityCost(iid, a, o.x ?? 0), [iid]);
    const base = this.stackSize();
    this.act({ kind: 'activate', seat: ME, iid, index: a.index, face: a.face, ...(o.x !== undefined ? { x: o.x } : {}), ...(pay ? { pay } : {}) });
    this.settle(base);
  }

  /** "tap Forest x2 for G": mana into the pool by hand (it is lost as the step ends). */
  private tapFor(rest: string) {
    this.needGame();
    const [, what, col] = /^(.*?)(?:\s+for\s+\{?([wubrgc])\}?)?$/i.exec(rest)!;
    const color = col?.toUpperCase() as ManaKey | undefined;
    const having = [...this.mine, ...this.view.players[ME].zones.hand].filter((i) => !this.view.cards[i].tapped && this.abilities(i, true).length);
    const ids = this.pick(having, what);
    if (!ids.length) refuse(`no untapped mana source "${what}"`);
    for (const iid of ids) {
      const pool = () => this.snap?.pool?.[String(ME)] ?? {};
      const had = pool()[color ?? 'C'] ?? 0, state = this.s.state;
      const errors: string[] = [];
      const done = this.abilities(iid, true).some((a) => {
        const act: RulesAction = { kind: 'activate', seat: ME, iid, index: a.index, face: a.face, ...(color ? { color } : {}), ...(a.cost && this.pays(parseCost(a.cost), [iid]) ? { pay: this.payment(parseCost(a.cost), [iid]) } : {}) };
        // Tried first: the ability has to make the colour asked for.
        const r = rulesStep(state, act, this.behaviourOf, this.rng);
        if (r.error) { errors.push(r.error); return false; }
        const end = r.events[r.events.length - 1];
        const after = end?.type === 'rules' ? (end.state as unknown as RulesSnapshot) : null;
        if (color && !after?.pending && (after?.pool?.[String(ME)]?.[color] ?? 0) <= had) return false;
        this.take(r.events);
        return true;
      });
      if (!done) refuse(errors[0] ?? `${this.label(iid)} doesn't make {${color}}`);
      if (this.question) { this.stop = 'ask'; this.s.goal = null; return; }
    }
    this.stop = 'there';
  }

  private faceUp(rest: string) {
    this.needGame();
    const down = this.mine.filter((i) => this.view.cards[i].faceDown);
    this.queue = [];
    const [, name, tail] = /^(.*?)(?:\s+targets?\s+(.*))?$/i.exec(rest)!;
    const r = this.ref(name);
    const iid = down.find((i) => (r.name === 'face-down' ? r.n === undefined || this.s.tags[i] === r.n : this.fit(i, r) > 0)) ?? refuse(`no face-down permanent of yours is "${name}"`);
    const up = faceUpCost(this.now.ev.table, this.behaviourOf, iid, this.snap?.overlay.castOf?.[iid]?.faceDown) ?? refuse("it can't be turned face up");
    if (tail) this.queue = listOf(tail);
    const pay = this.payment(parseCost(up.cost), [iid]);
    const base = this.stackSize();
    this.act({ kind: 'turn_face_up', seat: ME, iid, ...(pay ? { pay } : {}) });
    this.settle(base);
  }

  /** A Room's locked door (709.5e). */
  private unlock(rest: string) {
    this.needGame();
    for (const iid of this.mine) {
      const def = this.view.defs[this.view.cards[iid].copyOf ?? this.view.cards[iid].defId];
      const door = layoutOf(def) === 'room' ? halvesOf(def)!.findIndex((h) => norm(h.name).startsWith(norm(rest))) : -1;
      if (door < 0) continue;
      const pay = this.payment(parseCost(unlockCost(this.now.ev, this.behaviourOf, ME, halvesOf(def)![door].manaCost ?? '{0}').cost), [iid]);
      const base = this.stackSize();
      this.act({ kind: 'unlock', seat: ME, iid, door, ...(pay ? { pay } : {}) });
      this.settle(base);
      return;
    }
    refuse(`no Room of yours has a door "${rest}"`);
  }

  private land(rest: string) {
    this.needGame();
    const [, name, tail] = /^(.*?)(?:\s+targets?\s+(.*))?$/i.exec(rest)!;
    const lands = this.castable.filter((i) => this.ai.landFaces(this.view, i).length);
    const iid = this.one(lands, name, 'to play as a land');
    const faces = this.ai.landFaces(this.view, iid), def = this.view.defs[this.view.cards[iid].defId];
    const face = faces.find((k) => norm(def.faces?.[k]?.name ?? '').startsWith(norm(name))) ?? faces[0];
    this.queue = tail ? listOf(tail) : [];
    const base = this.stackSize();
    this.act({ kind: 'play_land', seat: ME, iid, ...(faces.length > 1 || face > 0 ? { face } : {}) });
    this.settle(base);
  }

  // ── Combat ──

  /** The turn of its last attack. */
  private attackedIn = -1;
  private attack(rest: string, quiet: boolean) {
    this.needGame();
    const t = this.s.state;
    if (!this.attackAsked()) {
      if (t.activeSeat !== ME || !['main1', 'beginning_of_combat'].includes(t.step ?? '')) refuse('attack only from your first main phase');
      // "attack Toski targets Beorn": the targets are for what triggers on the way.
      const [, who, tail] = /^(.*?)(?:\s+targets?\s+(.*))?$/i.exec(rest)!;
      if (tail) this.queue = listOf(tail);
      rest = who;
      this.go({ kind: 'step', step: 'declare_attackers', whose: ME, turn: t.turn, quiet, attack: rest }, true);
      if (!this.attackAsked()) { if (this.stop === 'there') this.say.push('no attack was asked for: no creature of yours can attack'); return; }
    }
    this.queue = [];
    const q = this.question as Extract<Question, { kind: 'choose_objects' }>;
    const [, who, at] = /^(.*?)(?:\s+at\s+(.*))?$/i.exec(rest)!;
    const ids = [...new Set([...(q.preset ?? []), ...(this.read(q, who || 'all') as string[])])];
    this.act({ kind: 'answer', seat: ME, answer: ids });
    if (ids.length) this.attackedIn = t.turn;
    // Whom each attacks: the player, or the planeswalker named.
    for (let guard = 0; guard < 20; guard++) {
      const w = this.question;
      if (this.snap?.pending?.kind !== 'combat' || !w) break;
      if (w.kind === 'choose_option' && /attacks? whom\?$/.test(w.text)) this.act({ kind: 'answer', seat: ME, answer: at ? Math.max(0, w.options.findIndex((x) => norm(x).includes(norm(at)))) : 0 });
      else if (w.kind === 'divide' && /attack — how many at each/.test(w.text)) { const k = at ? Math.max(0, w.parts.findIndex((p) => norm(p.label).includes(norm(at)))) : 0; this.act({ kind: 'answer', seat: ME, answer: w.parts.map((_, j) => (j === k ? w.total : 0)) }); }
      else break;
    }
    this.go({ kind: 'step', step: 'main2', whose: ME, turn: t.turn, quiet });
  }

  private block(rest: string, quiet: boolean) {
    const goal: Goal = this.s.goal ?? this.endGoal();
    if (!this.blockAsked()) refuse('no blocks are being asked for');
    const q = this.question as Extract<Question, { kind: 'choose_objects' }>;
    const attackers = (this.snap?.overlay.combat?.attackers ?? []).map((a) => a.iid);
    const plan: { b: string; a: string }[] = [];
    if (rest) for (const pair of listOf(rest)) {
      const [who, whom] = pair.split(/\s*(?:->|→|=>)\s*/);
      if (!whom) refuse('write blocks as "blocker -> attacker; blocker -> attacker"');
      const bs = this.pick(q.among, who, plan.map((p) => p.b));
      if (!bs.length) refuse(`"${who}" can't block`);
      for (const w of whom.split(/\s+&\s+/)) { const a = this.one(attackers, w, 'is attacking'); for (const b of bs) plan.push({ b, a }); }
    }
    // All of the blocks or none: a pair the rules don't allow puts everything back as it was asked.
    const was = { ...this.s, log: [...this.s.log], seeds: { ...this.s.seeds } };
    const undo = (why: string): never => { Object.assign(this.s.seeds, was.seeds); Object.assign(this.s, { state: was.state, log: was.log, notes: was.notes, told: was.told }); return refuse(why); };
    const calls = (i: string) => (this.plain(i) === 'face-down' ? 'Face-down creature' : this.plain(i));
    const words = (p: { b: string; a: string }) => `${this.label(p.b)} can't block ${this.label(p.a)}: no blocks made`;
    try { this.act({ kind: 'answer', seat: ME, answer: [...new Set(plan.map((p) => p.b))] }); } catch (e) { if (e instanceof Refused) return undo(e.message); throw e; }
    const left = [...plan];
    for (let guard = 0; guard < 40; guard++) {
      const w = this.question;
      if (this.snap?.pending?.kind !== 'combat' || !w) break;
      const named = left.filter((p) => w.text.includes(calls(p.b)));
      if (w.kind === 'divide' && /how many block each attacker/.test(w.text)) { this.act({ kind: 'answer', seat: ME, answer: w.parts.map((x) => named.filter((p) => p.a === x.id).length) }); for (const p of named) left.splice(left.indexOf(p), 1); continue; }
      if (w.kind === 'choose_objects' && /blocks which attackers\?/.test(w.text) && named.length) { const own = named.filter((p) => p.b === named[0].b); this.act({ kind: 'answer', seat: ME, answer: own.map((p) => p.a).filter((a) => w.among.includes(a)) }); for (const p of own) left.splice(left.indexOf(p), 1); continue; }
      if (w.kind === 'choose_option' && /blocks which attacker\?$/.test(w.text) && named.length) {
        // The options are words: attackers that share a name are told apart by their order.
        const n = calls(named[0].a);
        const same = w.options.flatMap((x, k) => (x.startsWith(n) ? [k] : []));
        const twins = attackers.filter((a) => calls(a) === n);
        if (!same.length) return undo(words(named[0]));
        this.act({ kind: 'answer', seat: ME, answer: same.length === twins.length ? same[twins.indexOf(named[0].a)] : same[0] });
        left.splice(left.indexOf(named[0]), 1);
        continue;
      }
      break;
    }
    // The engine doesn't ask about a blocker with a single attacker it can block: check it is the one that was meant.
    const made = this.snap?.overlay.combat;
    const wrong = made && this.snap?.pending?.kind !== 'combat' ? plan.find((p) => !made.blockers[p.b]?.some((a) => calls(a) === calls(p.a))) : undefined;
    if (wrong) return undo(words(wrong));
    this.go({ ...goal, ...(quiet ? { quiet } : {}) } as Goal);
    this.carried = goal.kind === 'my_turn' && this.stop === 'there';
  }

  // ── Commands ──

  private needGame() {
    if (this.s.state.phase === 'mulligan') refuse('first your opening hand: keep, or mulligan');
    if (this.question) refuse('answer the question first');
    this.s.goal = null;
    if (this.snap?.stack.priority !== ME) refuse("it isn't your priority: \"end\" plays on");
  }
  private endGoal(quiet = false): Goal {
    const t = this.s.state;
    return { kind: 'my_turn', turn: t.turn, early: t.activeSeat === ME && STEPS.indexOf(t.step ?? 'main1') < STEPS.indexOf('main1'), ...(quiet ? { quiet } : {}) };
  }

  /** One line of the expert's script. */
  private command(line: string) {
    const m = /^([a-z][a-z0-9-]*)(!?)\s*(.*)$/i.exec(line) ?? refuse(`unreadable: "${line}"`);
    const verb = m[1].toLowerCase(), quiet = m[2] === '!', rest = m[3].trim();
    const t = this.s.state;
    const carried = this.carried, was = this.s.goal;
    this.carried = false;
    this.aimed = false;
    if (this.stuck && !['resume', 'state', 'card', 'log', 'deck'].includes(verb)) refuse(`the engine is stuck on ${this.stuck.what}: "resume" lets it run again`);
    switch (verb) {
      case 'keep': case 'mulligan': case 'mull': case 'bottom': return this.opening(verb, rest);
      case 'land': case 'play': return this.land(rest);
      case 'cast': return this.cast(rest);
      case 'use': case 'activate': return this.use(rest);
      case 'tap': return this.tapFor(rest);
      case 'face-up': case 'faceup': return this.faceUp(rest);
      case 'unlock': return this.unlock(rest);
      case 'attack': return this.attack(rest, quiet);
      case 'block': return this.block(rest, quiet);
      case 'no': if (/^blocks?$/i.test(rest)) return this.block('', quiet); return this.answer('no');
      case 'answer': return this.answer(rest);
      case 'yes': return this.answer(`yes ${rest}`);
      case 'cancel': return this.cancel();
      case 'pass': {
        this.needGame();
        // At a stop to respond, on with what it interrupted (an attack, an "end").
        const goal: Goal = was ?? (t.activeSeat === ME ? { kind: 'next' } : this.endGoal(quiet));
        this.go(goal, true);
        this.carried = goal.kind === 'my_turn' && this.stop === 'there';
        return;
      }
      case 'resolve': this.needGame(); if (!this.stackSize()) refuse('the stack is empty'); this.go({ kind: 'stack', base: 0, quiet }, true); return;
      case 'main2': this.needMove(); if (t.activeSeat !== ME) refuse('only on your turn'); if (t.step !== 'main2') this.go({ kind: 'step', step: 'main2', whose: ME, turn: t.turn, quiet }, true); return;
      case 'end': if (carried) return; this.needMove(); this.go(this.endGoal(quiet), snapshotOf(t)?.stack.priority === ME); return;
      case 'until': return this.until(rest, quiet);
      case 'stops': if (!STOPS.includes(rest as Stops)) refuse('stops all | responses | none'); this.s.stops = rest as Stops; return;
      case 'state': return;
      case 'card': this.say.push(this.card(rest)); return;
      case 'deck': this.say.push(`YOUR DECK: ${this.decks[ME].deck.library.map((l) => (l.quantity > 1 ? `${l.quantity} ${l.def.name}` : l.def.name)).join('; ')}`); return;
      case 'log': this.say.push(this.s.log.slice(-Number(rest || 40)).join('\n')); return;
      case 'resume': this.act({ kind: 'resume', seat: ME }); this.stop = 'there'; return;
      case 'concede': this.act({ kind: 'manual', seat: ME, events: [{ type: 'player_lost', seat: ME, reason: 'conceded' }] }); this.stop = 'over'; return;
      default: refuse(`no command "${verb}"`);
    }
  }
  private needMove() {
    if (this.s.state.phase === 'mulligan') refuse('first your opening hand: keep, or mulligan');
    if (this.question) refuse('answer the question first');
  }

  private until(rest: string, quiet: boolean) {
    this.needMove();
    const names: Record<string, Step> = { upkeep: 'upkeep', draw: 'draw', main1: 'main1', main: 'main1', combat: 'beginning_of_combat', attackers: 'declare_attackers', attacks: 'declare_attackers', blockers: 'declare_blockers', blocks: 'declare_blockers', damage: 'combat_damage', main2: 'main2', end: 'end' };
    const [, whose, word] = /^(?:(my|their)\s+)?(\S*)/i.exec(rest)!;
    const step = names[norm(word)] ?? refuse(`until [my|their] ${Object.keys(names).join(' | ')}`);
    this.go({ kind: 'step', step, turn: this.s.state.turn, ...(whose ? { whose: norm(whose) === 'my' ? ME : BOT } : {}), quiet }, snapshotOf(this.s.state)?.stack.priority === ME);
  }

  private answer(rest: string) {
    const q = this.question ?? refuse('nothing is being asked');
    if (this.blockAsked(q)) return this.block(/^(none|no|nothing)$/i.test(rest) ? '' : rest, false);
    const goal = this.s.goal;
    this.act({ kind: 'answer', seat: ME, answer: this.read(q, rest) });
    // On with what the question interrupted.
    this.go(goal ?? { kind: 'stack', base: 0 });
    if (goal?.kind === 'step' && goal.attack !== undefined && this.attackAsked()) { this.attack(goal.attack, !!goal.quiet); return; }
    this.carried = goal?.kind === 'my_turn' && this.stop === 'there';
  }

  /** Take back a spell or ability while something about it is still being asked. */
  private cancel() {
    const p = snapshotOf(this.s.state)?.pending;
    if (p?.seat !== ME || (p.kind !== 'replay' && !(p.kind === 'targets' && p.back))) refuse("only a spell or ability still being cast can be taken back: this question has to be answered");
    this.act({ kind: 'cancel', seat: ME });
    this.queue = [];
    this.s.goal = null;
    this.stop = this.question ? 'ask' : 'there';
  }

  private opening(verb: string, rest: string) {
    const t = this.s.state, p = t.players[ME];
    if (t.phase !== 'mulligan') refuse('the opening hands are kept');
    if (verb === 'bottom') {
      if (!p.kept || !p.toBottom) refuse('nothing to put on the bottom: keep first');
      const iids: string[] = [];
      for (const x of listOf(rest)) { const got = this.pick(p.zones.hand, x, iids); if (!got.length) refuse(`no "${x}" in your hand`); iids.push(...got); }
      if (iids.length !== p.toBottom) refuse(`put ${p.toBottom} card(s) on the bottom`);
      this.take([{ type: 'move', seat: ME, iids, to: 'library', where: 'bottom' }]);
    } else {
      if (p.kept) refuse(`you kept: now "bottom" ${p.toBottom} card(s)`);
      this.take([verb === 'keep' ? { type: 'keep', seat: ME } : mulliganEvent(t, ME, this.rng)]);
    }
    this.go({ kind: 'my_turn', turn: 0, early: false });
  }

  private card(name: string): string {
    const ids = Object.keys(this.view.cards);
    const iid = this.pick(ids, name)[0];
    const known = [...this.decks[ME].deck.commanders, ...this.decks[ME].deck.library.map((l) => l.def)];
    const c = iid ? this.view.cards[iid] : undefined;
    const def = (c && c.copyOf ? this.view.defs[c.copyOf] : c && this.view.defs[c.defId]) ?? known.find((d) => norm(d.name).startsWith(norm(name))) ?? oracleDef(name) ?? refuse(`no card "${name}" that you can see`);
    const side = (x: { name: string; manaCost?: string | null; typeLine?: string | null; power?: string | null; toughness?: string | null; loyalty?: string | null; oracleText?: string | null }) => `${x.name} ${x.manaCost ?? ''} | ${x.typeLine ?? ''}${x.power ? ` ${x.power}/${x.toughness}` : ''}${x.loyalty ? ` loyalty ${x.loyalty}` : ''}\n${x.oracleText ?? ''}`;
    const now = iid && this.field.includes(iid) ? `\nnow: ${this.permanent(iid)}` : '';
    return `${def.faces?.length ? def.faces.map(side).join('\n//\n') : side(def)}${now}`;
  }

  // ── What can be done now ──

  private playsAt: { state: TableState; plays: Play[] } | null = null;
  /** Everything the expert could pay for and take now, in the commands' words. */
  private plays(): Play[] {
    if (this.playsAt?.state === this.s.state) return this.playsAt.plays;
    const out: Play[] = [];
    const { ev, view } = this.now, hand = new Set(view.players[ME].zones.hand), timing = this.timing();
    const free = <T>(f: () => T, d: T): T => { try { return f(); } catch { return d; } };
    for (const iid of this.castable) {
      const from = hand.has(iid) ? '' : ` (${this.zoneOf(iid)?.zone})`;
      if (this.ai.landFaces(view, iid).length && free(() => !timingProblem(ev, timing, this.behaviourOf, ME, iid, { kind: 'land' }), false)) out.push({ text: `land ${this.plain(iid)}${from}`, iid });
      for (const w of free(() => this.ways(iid), [])) free(() => {
        if (timingProblem(ev, timing, this.behaviourOf, ME, iid, w.timed)) return;
        const at = this.spellIndex(iid, w.face);
        if (!w.faceDown && w.alt?.alt !== 'overload' && at >= 0 && targetCheck(ev.table, this.behaviourOf, ME, iid, w.face, at).problem) return;
        if (!this.pays(this.cost(iid, w, 0))) { const full = this.cost(iid, w, 0), help = payHelps(ev, this.behaviourOf, ME, iid, full, this.now.chars)[0];
          if (!help) return;
          const by = help.among.slice(0, help.max);
          if (!this.pays(applyPayHelp(help, by, full, this.now.chars).parts, by)) return;
          out.push({ text: `cast ${this.plain(iid)}${from} with help`, iid }); return; }
        const x = /\{X\}/.test(w.mana) && !w.free ? ` x≤${this.mostX(iid, w)}` : '';
        const extra = w.half === undefined && !w.alt && !w.faceDown ? optionalCosts(ev, this.behaviourOf, iid).map((o) => ` [${o.key} ${o.mana}]`).join('') : '';
        const how = w.alt ? ` alt=${w.alt.label}` : w.faceDown ? ' facedown' : '';
        out.push({ text: `cast ${w.half !== undefined || w.back ? w.label : this.plain(iid)}${how}${x}${extra}${from}`, iid, as: 'spell', shield: this.shields(iid, at, w.face) });
      }, undefined);
    }
    for (const iid of this.sources) free(() => {
      const list = this.abilities(iid), seen = this.field.includes(iid);
      list.forEach((a, k) => {
        if (timingProblem(ev, timing, this.behaviourOf, ME, iid, { kind: 'activate', index: a.index, face: a.face }) || targetCheck(ev.table, this.behaviourOf, ME, iid, a.face, a.index).problem) return;
        const c = view.cards[iid];
        const ab = withAllGranted(ev, this.behaviourOf, iid, this.behaviourOf(c.copyOf ?? c.defId))?.faces[a.face]?.abilities[a.index];
        const taps = ab?.kind === 'activated' && ab.costs.some((x) => x.kind === 'tap');
        if (seen && taps && (c.tapped || summoningSick(ev, this.now.chars, iid))) return;
        if (!this.pays(this.abilityCost(iid, a, 0), [iid])) return;
        const zone = seen || hand.has(iid) ? '' : ` (${this.zoneOf(iid)?.zone})`;
        const sorcery = ab?.kind === 'activated' && ab.timing === 'sorcery';
        out.push({ text: `use ${this.label(iid)}${list.length > 1 ? ` #${k + 1}` : ''}${zone} "${cut(a.words, 60)}"`, iid, ...(a.keyword === 'ninjutsu' ? { as: 'swap' as const } : !sorcery && a.aimed && !NO_RESPONSE.test(a.keyword ?? '') ? { as: 'aimed' as const } : {}) });
      });
      const c = view.cards[iid];
      const up = seen && c?.faceDown ? faceUpCost(ev.table, this.behaviourOf, iid, ev.overlay.castOf?.[iid]?.faceDown) : null;
      if (up && this.pays(parseCost(up.cost), [iid])) out.push({ text: `face-up ${this.label(iid)} ${up.cost}`, iid, as: 'aimed' });
    }, undefined);
    this.playsAt = { state: this.s.state, plays: out };
    return out;
  }

  private shields(iid: string, index: number, face: number): boolean {
    const c = this.view.cards[iid], a = this.behaviourOf(c.copyOf ?? c.defId)?.faces[face]?.abilities[index];
    return a?.kind === 'spell' && a.effects.length > 0 && a.effects.every((e) => ['grant', 'grant_all', 'pump', 'phase_out', 'regenerate', 'prevent', 'untap', 'counter_spell', 'change_targets', 'player_effect'].includes(e.kind));
  }

  // ── What the expert reads ──

  private permanent(iid: string): string {
    const { view, chars, ev } = this.now, c = view.cards[iid], ch = chars(iid);
    const creature = /\bCreature\b/.test(ch?.typeLine ?? '');
    const combat = ev.overlay?.combat, atk = combat?.attackers.find((a) => a.iid === iid);
    const bits = [
      creature ? `${ch?.power}/${ch?.toughness}` : '',
      c.tapped ? 'T' : '', creature && ev.overlay && summoningSick(ev, chars, iid) ? 'sick' : '',
      Object.entries(c.counters).filter(([, n]) => n).map(([k, n]) => `${n}×${k}`).join(' '),
      ev.overlay?.damage?.[iid] ? `dmg${ev.overlay.damage[iid]}` : '',
      creature || /ward|hexproof|indestructible/.test((ch?.keywords ?? []).join()) ? (ch?.keywords ?? []).join(',') : '',
      c.attachedTo ? `→${this.label(c.attachedTo)}` : '',
      c.isToken && !creature ? 'token' : '', atk ? `ATTACKING${atk.blocked ? ' blocked' : ''}` : '',
      c.owner !== c.controller ? 'stolen' : '',
    ].filter(Boolean);
    return bits.join(' ');
  }

  private side(seat: SeatId): string {
    const { view, chars } = this.now;
    const all = this.field.filter((i) => view.cards[i]?.controller === seat);
    const isLand = (i: string) => /\bLand\b/.test(chars(i)?.typeLine ?? '') && !/\bCreature\b/.test(chars(i)?.typeLine ?? '') && !view.cards[i].faceDown;
    const lands = all.filter(isLand), rest = all.filter((i) => !isLand(i));
    const names = [...new Set(lands.map((i) => this.plain(i)))].map((n) => { const of = lands.filter((i) => this.plain(i) === n), t = of.filter((i) => view.cards[i].tapped).length; return `${n}${of.length > 1 ? `×${of.length}` : ''}${t ? `(${t === of.length ? '' : t}T)` : ''}`; });
    // Those that are the same in every way on one line: "Saproling#1,2,5 1/1".
    const groups = new Map<string, string[]>();
    for (const i of rest) { const k = `${this.label(i).replace(/#\d+$/, '')}|${this.permanent(i)}`; groups.set(k, [...(groups.get(k) ?? []), i]); }
    const lines = [...groups].map(([k, ids]) => { const [n, p] = k.split('|'); const tag = /#\d+$/.test(this.label(ids[0])) ? `#${ids.map((i) => this.s.tags[i]).join(',')}` : ''; return `${n}${tag}${p ? ` ${p}` : ''}`; });
    const p = view.players[seat];
    const away = (z: 'graveyard' | 'exile', max: number) => { const n = tally(p.zones[z].map((i) => this.plain(i))); return n.length ? `\n ${z === 'exile' ? 'exile' : 'gy'}: ${n.slice(0, max).join('; ')}${n.length > max ? ` +${n.length - max} more` : ''}` : ''; };
    const command = p.zones.command.map((i) => { const n = p.commanderCasts[view.cards[i]?.defId] ?? 0; return `${this.plain(i)}${n ? ` (tax ${2 * n})` : ''}`; });
    return `lands ${lands.length}${names.length ? `: ${names.join('; ')}` : ''}${lines.length ? `\n ${lines.join('; ')}` : ''}${command.length ? `\n command: ${command.join('; ')}` : ''}${away('graveyard', 24)}${away('exile', 8)}`;
  }

  private state(): string {
    const { view } = this.now, t = view, s = this.snap;
    const hits = (seat: SeatId) => Object.entries(t.players[seat].commanderDamage ?? {}).filter(([, n]) => n).map(([k, n]) => ` cmdr-dmg ${n} from ${(t.defs[k.slice(k.indexOf(':') + 1)]?.name ?? '?').split(',')[0]}`).join('');
    const who = (seat: SeatId) => { const p = t.players[seat]; const more = Object.entries(p.counters ?? {}).filter(([, n]) => n).map(([k, n]) => ` ${k} ${n}`).join(''); return `${p.life} life, hand ${p.zones.hand.length}, library ${p.zones.library.length}${p.poison ? `, poison ${p.poison}` : ''}${more}${hits(seat)}${t.monarch === seat ? ' MONARCH' : ''}`; };
    const plays = s && !s.pending && s.stack.priority === ME ? this.plays() : [];
    const now = new Set(plays.map((p) => p.iid));
    const me = t.players[ME];
    const hand = me.zones.hand.filter((i) => !s?.stack.items.some((x) => x.kind === 'spell' && x.source.iid === i)).map((i) => { const d = t.defs[t.cards[i].defId]; return { land: isLandCard(d), text: `${isModalDfc(d) ? d.name : shownName(d)}${isLandCard(d) ? '' : ` ${(d.manaCost ?? '').replace(/[{}]/g, '')}`}${now.has(i) ? '*' : ''}` }; }).sort((a, b) => Number(b.land) - Number(a.land)).map((x) => x.text);
    // In the hand list a star says enough; anything less plain is written out.
    const other = plays.filter((p) => !(me.zones.hand.includes(p.iid) && /^(cast|land) [^=\[≤]*$/.test(p.text) && !/ (facedown|with help)$/.test(p.text) && !t.defs[t.cards[p.iid].defId].name.includes(' // '))).map((p) => p.text);
    const uses = [...new Set(other)];
    return [
      `T${t.turn} ${t.step ?? t.phase} (${t.activeSeat === ME ? 'your' : "bot's"} turn)${s?.stack.items.length ? ` | STACK (top last): ${s.stack.items.map((i) => `${i.controller === ME ? 'your' : "bot's"} ${this.itemWords(i, 100)}`).join(' | ')}` : ''}`,
      `BOT ${who(BOT)}; ${this.side(BOT)}`,
      `YOU ${who(ME)}; ${this.side(ME)}`,
      `HAND${hand.length ? `: ${tally(hand).join('; ')}` : ' empty'}`,
      ...(s ? [`MANA ${this.manaWords()}`] : []),
      ...(uses.length ? [`ALSO: ${uses.slice(0, 16).join('; ')}${uses.length > 16 ? ` +${uses.length - 16} more` : ''}`] : []),
    ].join('\n');
  }

  private ask(): string {
    const p = this.s.state.players[ME];
    if (this.s.state.phase === 'mulligan') return p.kept ? `ASK: put ${p.toBottom} card(s) on the bottom ("bottom a; b")` : `ASK: opening hand (${p.mulligans} mulligans so far): keep | mulligan`;
    const q = this.question;
    if (!q) return '';
    const text = q.text.replace(/^Expert: /, '');
    const show = (i: string) => {
      const at = this.zoneOf(i), c = this.view.cards[i];
      const side = c && at?.zone === 'battlefield' ? (c.controller === ME ? 'my ' : 'their ') : c && at && at.zone !== 'hand' && at.zone !== 'library' && c.owner !== ME ? 'their ' : '';
      const left = c && at && at.zone !== 'battlefield' ? ` ${(this.view.defs[c.defId]?.manaCost ?? '').replace(/[{}]/g, '')}` : '';
      return `${side}${this.label(i)}${at?.zone === 'battlefield' ? this.pt(i) : left}`.trim();
    };
    const count = (min: number, max: number) => (min === max ? `${min}` : `${min}-${max}`);
    const list = (ids: readonly string[]) => ids.map((i, k) => `${k + 1} ${show(i)}`).join(' | ');
    if (this.blockAsked(q) && q.kind === 'choose_objects') {
      const at = (this.snap?.overlay.combat?.attackers ?? []).map((a) => `${this.label(a.iid)} ${this.permanent(a.iid).replace(/ ?ATTACKING/, '').replace(/\bT ?/, '').trim()}${a.planeswalker ? ` (at ${this.label(a.planeswalker)})` : ''}`);
      return `ASK blocks${/^Expert:|^$/.test(q.text) ? '' : ` (${cut(text, 200)})`}: attacking: ${at.join('; ')}. Can block: ${q.among.map((i) => `${this.label(i)}${this.pt(i)}`).join(', ')}. "block a -> x; b -> y" or "no block"`;
    }
    switch (q.kind) {
      case 'may': return `ASK yes/no: ${text}`;
      case 'pay': return `ASK yes/no: ${text}${q.mana && /\{X\}/i.test(q.mana.cost) ? ' (yes x=N)' : ''}`;
      case 'number': return `ASK a number: ${text}`;
      case 'roll': return `ASK a roll of d${q.sides}: ${text}`;
      case 'choose_option': return `ASK 1: ${text}\n ${q.options.map((o, k) => `${k + 1} ${o}`).join(' | ')}`;
      case 'choose_modes': return `ASK ${count(q.min, q.max)} modes: ${text}\n ${q.options.map((o, k) => `${k + 1} ${o}${q.unavailable?.[String(k)] ? ` [no: ${q.unavailable[String(k)]}]` : ''}`).join(' | ')}`;
      case 'choose_objects': return `ASK ${count(q.min, Math.min(q.max ?? q.among.length, q.among.length))}: ${text}${q.preset?.length ? ` (must: ${q.preset.map((i) => this.label(i)).join(', ')})` : ''}\n ${list(q.among)}`;
      case 'search': {
        // By name: a library is long.
        const ids = [...new Set([...q.among, ...q.unsure])];
        return `ASK search, up to ${q.max}${q.min ? ` (at least ${q.min})` : ''}, to ${q.to}${q.restTo ? `, the rest to ${q.restTo}` : ''}: ${text}\n ${tally(ids.map((i) => this.plain(i))).join('; ')}`;
      }
      case 'order_library': return `ASK which stay on top, in order (the others go to the ${q.away}; "none", "all"): ${text}\n ${list(q.cards)}`;
      case 'dig': return `ASK take ${count(q.min, q.max)} to ${q.to} (the rest: ${q.rest}): ${text}\n looking at: ${q.cards.map(show).join(', ')}\n ${list(q.fit)}`;
      case 'order_items': return `ASK an order (numbers, ${q.top ? 'the first ends on top' : 'the first resolves last'}; or "ok"): ${text}\n ${q.items.map((i, k) => `${k + 1} ${cut(i.label, 140)}`).join(' | ')}`;
      case 'divide': return `ASK divide ${q.total} (one number each; "ok" = ${q.preset.join(' ')}): ${text}\n ${q.parts.map((x, k) => `${k + 1} ${x.label}${x.need ? ` needs ${x.need}` : ''}`).join(' | ')}`;
    }
  }

  result() { return resultOf(this.s); }

  /** What happened since the last answer, what is asked now, and the table. */
  report(problem?: string): string {
    const news = this.s.log.slice(this.s.read);
    this.s.read = this.s.log.length;
    const said = this.say.filter(Boolean);
    this.say = [];
    const turn = !this.over && !this.question && this.s.state.phase === 'playing' && this.snap?.stack.priority === ME;
    const end = this.over ? `GAME OVER: ${this.result()}` : this.stuck ? `STUCK: the engine gave up on ${this.stuck.what}. "resume" lets it try again; otherwise the game ends here.`
      : this.ask() || (turn && this.stop === 'respond' ? 'YOUR MOVE: respond, or "pass"' : turn ? 'YOUR MOVE' : 'Not your priority: "end" plays on');
    return [...(news.length ? [news.join('\n')] : []), ...said, ...(problem ? [`✗ ${problem}`] : []), end, ...(this.over ? [] : [this.state()])].join('\n');
  }

  /** Run a script, stopping at the first line that can't be done or at a decision the next line doesn't take. */
  run(script: string): string {
    return this.seeded(() => {
      const lines = script.split(/\r?\n/).map((l) => l.replace(/^\s*[-*]\s+/, '').trim()).filter((l) => l && !l.startsWith('//'));
      for (let i = 0; i < lines.length; i++) {
        const left = lines.length - i - 1;
        this.stop = 'there';
        try { this.command(lines[i]); } catch (e) {
          this.queue = [];
          const why = e instanceof Refused ? e.message : `internal error: ${(e as Error).stack?.split('\n').slice(0, 3).join(' ')}`;
          return this.report(`"${lines[i]}": ${why}${left ? ` (${left} line${left > 1 ? 's' : ''} after it not run)` : ''}`);
        }
        if (!left || this.stop === 'there') continue;
        const next = /^[a-z0-9-]+!?/i.exec(lines[i + 1])?.[0].toLowerCase() ?? '';
        const takes = this.stop === 'ask' ? /^(answer|yes|no|block!?|bottom|keep|mull|mulligan|cancel|card|state|log|deck)$/ : this.stop === 'respond' ? /^(cast|use|activate|tap|face-?up|pass!?|resolve!?|end!|until!|card|state|log|deck|stops)$/ : /^(resume|state|log|card)$/;
        if (!takes.test(next)) return this.report(`stopped before "${lines[i + 1]}" (${left} line${left > 1 ? 's' : ''} not run)`);
      }
      return this.report();
    });
  }
  /** Shuffles and dice that use Math.random are this game's own while it runs, so games side by side replay the same. */
  seeded<T>(f: () => T): T {
    const real = Math.random;
    Math.random = this.math;
    try { return f(); } finally { Math.random = real; }
  }

  save() {
    const file = path.join(DIR, `${this.s.id}.json`);
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(this.s));
    fs.renameSync(`${file}.tmp`, file);
  }
}

/** How a game stands, in a line. */
function resultOf(s: Saved): string {
  const t = s.state, alive = t.players.filter((p) => !p.lost);
  const stuck = snapshotOf(t)?.stuck;
  const lost = t.players.filter((p) => p.lost).map((p) => `${p.seat === ME ? 'you' : 'the bot'} lost: ${p.lost}`).join('; ');
  return `${s.id} ${s.me} (you) vs ${s.them} (bot ${s.bot}${s.plan ? '+plan' : ''}) seed ${s.seed}: ${alive.length < t.players.length ? `winner ${alive.length !== 1 ? 'nobody' : alive[0].seat === ME ? 'YOU' : 'BOT'} (${lost})` : stuck ? `STUCK on ${stuck.what}` : 'in progress'}, turn ${t.turn}, life you ${t.players[ME].life} bot ${t.players[BOT].life}`;
}

const shownName = (d: CardDef | undefined) => d?.faces?.[0]?.name ?? d?.name ?? 'a hidden card';
/** A card by its whole name, from the card file (what any player may look up). */
function oracleDef(name: string): CardDef | undefined {
  const n = norm(name);
  for (const [k, c] of oracleCards()) if (norm(k) === n) return { id: c.oracle_id, name: c.name, typeLine: c.type_line ?? null, oracleText: c.oracle_text ?? c.card_faces?.map((f) => `${f.name} ${f.mana_cost ?? ''}: ${f.oracle_text ?? ''}`).join('\n') ?? null, imageNormal: null, imageSmall: null, faces: null, manaCost: c.mana_cost ?? null, power: c.power ?? null, toughness: c.toughness ?? null, colors: [] };
  return undefined;
}

// ─── The server ───────────────────────────────────────────────────────────────

const games = new Map<string, Game>();

async function gameOf(id: string): Promise<Game> {
  const have = games.get(id);
  if (have) return have;
  const file = path.join(DIR, `${id}.json`);
  if (!/^[\w-]{1,40}$/.test(id) || !fs.existsSync(file)) return refuse(`no game "${id}"`);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as Saved;
  const g = new Game(saved, await aiOf(saved.bot));
  games.set(id, g);
  return g;
}

async function handle(url: URL, body: string): Promise<string> {
  const q = url.searchParams, id = q.get('id') ?? '';
  switch (url.pathname) {
    case '/new': {
      if (!/^[\w-]{1,40}$/.test(id)) refuse('id: letters, digits, - and _');
      if (games.has(id) || fs.existsSync(path.join(DIR, `${id}.json`))) refuse(`there is a game "${id}" already`);
      const seed = Number(q.get('seed') ?? 1), first = q.get('first') ?? 'roll', stops = (q.get('stops') ?? 'responses') as Stops;
      if (!q.get('me') || !q.get('them')) refuse('me= and them=: a commander of each deck');
      if (!Number.isInteger(seed) || !['me', 'them', 'roll'].includes(first) || !STOPS.includes(stops)) refuse('seed: a whole number; first: me | them | roll; stops: all | responses | none');
      const bot = q.get('bot') === 'old' ? 'old' : 'new';
      const g = Game.begin(await aiOf(bot), { id, me: q.get('me')!, them: q.get('them')!, seed, first, plan: q.get('plan') === '1', bot, stops });
      fs.rmSync(path.join(DIR, `${id}.bot.log`), { force: true });
      games.set(id, g);
      const out = g.seeded(() => g.report());
      g.save();
      return `${g.planNote ? `(${g.planNote})\n` : ''}${out}`;
    }
    case '/do': {
      const g = await gameOf(id);
      let script = body || (q.get('cmd') ?? 'state');
      if (/^\s*[[{"]/.test(script)) {
        const j = JSON.parse(script) as string | string[] | { commands?: string | string[]; script?: string };
        const c = typeof j === 'string' || Array.isArray(j) ? j : j.commands ?? j.script ?? 'state';
        script = Array.isArray(c) ? c.join('\n') : c;
      }
      if (g.over && !/^\s*(state|log|card|deck)/.test(script)) return `GAME OVER: ${g.result()}`;
      try { return g.run(script); } finally { g.save(); }
    }
    case '/log': {
      const g = await gameOf(id);
      if (q.get('what') !== 'bot') return g.s.log.join('\n');
      if (!g.over && q.get('force') !== '1') refuse("the computer's reasoning is readable once the game is over (or with force=1)");
      const file = path.join(DIR, `${id}.bot.log`);
      return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trimEnd() : 'nothing yet';
    }
    case '/result': return (await gameOf(id)).result();
    case '/list': {
      const ids = fs.readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));
      const out: string[] = [];
      for (const i of ids) { try { out.push(resultOf(games.get(i)?.s ?? (JSON.parse(fs.readFileSync(path.join(DIR, `${i}.json`), 'utf8')) as Saved))); } catch (e) { out.push(`${i}: can't be read (${(e as Error).message})`); } }
      return out.join('\n') || 'no games';
    }
    default: return refuse('/new /do /log /result /list (the commands: rules/scripts/strategy/PLAY.md)');
  }
}

// One request at a time: a game's step is worked out in one go, and seating an older opponent waits for its files.
let line: Promise<unknown> = Promise.resolve();
fs.mkdirSync(DIR, { recursive: true });
http.createServer((req, res) => {
  const parts: Buffer[] = [];
  req.on('data', (c: Buffer) => parts.push(c));
  req.on('end', () => {
    line = line.then(async () => {
      let status = 200, out: string;
      try { out = await handle(new URL(req.url ?? '/', 'http://localhost'), Buffer.concat(parts).toString('utf8')); } catch (e) {
        status = e instanceof Refused ? 400 : 500;
        out = e instanceof Refused ? `✗ ${e.message}` : `✗ internal error: ${(e as Error).stack?.split('\n').slice(0, 4).join('\n')}`;
      }
      res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
      res.end(`${out}\n`);
    });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`play-server on http://127.0.0.1:${PORT}, games in ${DIR}`));
