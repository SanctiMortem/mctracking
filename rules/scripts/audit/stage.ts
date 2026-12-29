/**
 * The stage an audited interaction is played on (docs/ENGINE_AUDIT.md): `Scene` with real mana, answers given by card name,
 * and a transcript of everything a player would see: each action, the table's log lines, the engine's notes, the stack after
 * it, every question with its choices and what was answered, refusals. Read the transcript, not just the final board: a right
 * result with a misleading question counts as wrong.
 */
import { apply } from '@/game/core';
import { logTextFor } from '@/game/logText';
import type { CardDef, SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import { fixedRolls } from '@/game/actions';
import { altCosts } from '../../engine/altCosts';
import { optionalCosts, optionalExtras, spellCost, spellPart, type OptionalCost } from '../../engine/costs';
import { damageWords } from '../../engine/combat';
import { anyTypeCost, rulesStep, snapshotOf, type RulesAction } from '../../engine/live';
import { parseCost } from '../../engine/mana';
import { autoPayment } from '../../engine/manaSources';
import { withGrantedAbilities } from '../../engine/statics';
import { ownWords } from '../../stack/ask';
import type { Answer, Question } from '../../stack/resolve';
import { Scene, eagerAnswer, type Placement } from '../judge-sim/scene';
import type { DealtLine } from '../../state/overlay';

const basic = (name: string, m: string): CardDef => ({ id: `basic-${name}`, name, typeLine: `Basic Land — ${name}`, oracleText: `({T}: Add {${m}}.)`, imageNormal: null, imageSmall: null, faces: null, colors: [], manaCost: '', manaValue: 0 });
const BASICS = [basic('Plains', 'W'), basic('Island', 'U'), basic('Swamp', 'B'), basic('Mountain', 'R'), basic('Forest', 'G')];

/**
 * An answer: true / false, a number, an option by its words (/regex/ or its index), objects by name ('Sol Ring'; '#2 Forest' the
 * second one offered; 'p1' a player; an id), modes ({ modes: [0, 2] }), or a function that builds the engine's own answer.
 */
export type Say = boolean | number | string | string[] | RegExp | { modes: number[] } | { top?: string[]; away?: string[] } | { divide: number[] } | { raw: Answer } | ((q: Question, s: Stage) => Answer);
export interface Rule { seat?: SeatId; when: RegExp | string; say: Say; /** Used once unless `always`. */ always?: boolean; used?: number }

/** Told every step of every stage (rules/scripts/invariants/corpus.ts); nothing is there when a round is played by hand. */
export const stageWatch: {
  step?: (s: Stage, before: TableState, a: RulesAction, events: TableEvent[], after: TableState) => void;
  /** The stage that is about to say something (rules/scripts/answer-key/trace.ts): what it prints next is of the table it holds then. */
  on?: (s: Stage) => void;
  /** Takes the scenes of a round's script instead of playing them. */
  collect?: (scenes: Record<string, () => void>) => void;
} = {};

export class Stage extends Scene {
  lines: string[] = [];
  /** Answers waiting for their question, first match first. */
  rules: Rule[] = [];
  private asked = '';
  private noted = 0;
  /** Only the names of steps are noisy: tap and step events aren't logged unless this is on. */
  verbose = false;

  constructor(readonly id: string, seats: Placement[], opts: ConstructorParameters<typeof Scene>[1] = {}) {
    // A library to draw from, where none was given.
    super(seats.map((s) => ({ ...s, library: [...(s.library ?? []), ...Array(12).fill('Forest')] })), { ...opts, extra: [...BASICS, ...(opts.extra ?? [])] });
    stageWatch.on?.(this);
    this.say_(`\n=== ${id}`);
    this.act({ kind: 'start' }, 'start');
  }
  private say_(l: string) { this.lines.push(l); console.log(l); }
  /** A remark of the script in the transcript. */
  note(l: string) { stageWatch.on?.(this); this.say_(`# ${l}`); return this; }

  /** Seats whose Hold: All stays up when they pass (`stays`). */
  private keeps = new Set<SeatId>();
  /** How many combat damage steps have been played in this scene. */
  damageSteps = 0;
  /** This player holds every priority from here on, also after passing, until their hand is lowered: the table really stops after a spell resolves in the blocks step and between the damage steps. */
  stays(seat: SeatId) { this.act({ kind: 'hold', seat, mode: 'all' }, 'raises a hand (every priority, also after passing)'); this.keeps.add(seat); return this; }
  /** Everybody passes, and what is asked is answered, until the next combat damage step has dealt its damage. */
  toDamage() {
    const from = this.damageSteps;
    for (let i = 0, turn = this.t.turn; i < 60 && this.damageSteps === from && this.t.turn === turn && !this.crashed && !this.snap?.stuck; i++) { if (this.snap?.pending) { this.replies(); continue; } const p = this.snap?.stack.priority; if (p === null || p === undefined || !this.act({ kind: 'pass', seat: p }, 'pass')) break; }
    if (this.damageSteps === from) this.say_('! SCRIPT: no combat damage step came');
    return this;
  }

  override act(a: RulesAction, label: string = a.kind): boolean {
    this.steps++;
    if (a.kind === 'hold' && a.on === false) this.keeps.delete(a.seat);
    stageWatch.on?.(this);
    let r;
    try {
      const rng = (this as unknown as { rng?: () => number }).rng ?? fixedRolls(20, 1, 1, 1);
      // The scenes were written when a plain Pass turned "Hold: All" into one last "Hold: Next" (until 2026-12-26); now it
      // stays on. They go on as written: the player picks Hold next, lowers Hold: All, then passes.
      const turned = a.kind === 'pass' && !a.keep && !this.keeps.has(a.seat) && this.snap?.holdAll?.includes(a.seat) ? ([{ mode: 'next' }, { on: false, mode: 'all' }] as const).reduce<TableEvent[]>((done, how) => [...done, ...rulesStep(done.reduce(apply, this.t), { kind: 'hold', seat: a.seat, ...how }, this.behaviourOf, rng).events], []) : [];
      const events = turned;
      r = rulesStep(events.reduce(apply, this.t), a, this.behaviourOf, rng);
      if (events.length && !r.error) r = { ...r, events: [...events, ...r.events] };
    } catch (err) { this.crashed = `${label}: ${(err as Error).message}`; this.say_(`! CRASH ${this.crashed}`); return false; }
    this.say_(`> ${'seat' in a ? `${this.t.players[a.seat]?.name}: ` : ''}${label}`);
    if (r.error) { this.errors.push(`${label}: ${r.error}`); this.say_(`  REFUSED: ${r.error}`); return false; }
    const before = this.t;
    const struck = this.struck(before, r.events);
    for (const e of r.events) { if (e.type === 'step' && e.step === 'combat_damage') { this.damageSteps++; const l = struck.shift(); if (l) this.say_(l); } this.log(e); }
    stageWatch.step?.(this, before, a, r.events, this.t);
    const s = this.snap;
    for (const n of s?.recent ?? []) { if (!this.notes.includes(n)) this.notes.push(n); this.say_(`  note: ${n}`); }
    if (s?.stuck) { this.errors.push(`STUCK on ${s.stuck.what}`); this.say_(`! STUCK on ${s.stuck.what}`); }
    this.noted++;
    const st = s?.stack.items.map((i) => `${i.source.name} [${this.t.players[i.controller]?.name}]${i.kind === 'spell' ? '' : `: ${i.text}`}${this.aims(i)}`) ?? [];
    if (st.length) this.say_(`  stack (top last): ${st.join(' || ')}; priority ${s!.stack.priority === null || s!.stack.priority === undefined ? '-' : this.t.players[s!.stack.priority].name}`);
    this.showQuestion();
    return true;
  }
  private aims(i: { targets?: Record<string, unknown[]> }) {
    const ts = Object.values(i.targets ?? {}).flat() as ({ iid: string } | { seat: SeatId } | { stackId: string })[];
    return ts.length ? ` → ${ts.map((t) => ('iid' in t ? this.name(t.iid) : 'seat' in t ? this.t.players[t.seat]?.name : this.snap?.stack.items.find((x) => x.id === t.stackId)?.source.name ?? t.stackId)).join(', ')}` : '';
  }
  /**
   * What each combat damage step of an action dealt, as the engine recorded it (after prevention, 120.4b): said right before the step's own
   * events, so the line stands on the table the damage was dealt on. "" for a step that dealt nothing. The engine keeps the combat that is on
   * and the one that ended last, until the turn's cleanup: a step whose record is gone by the end of the action is said to be unknown.
   */
  private struck(before: TableState, events: TableEvent[]): string[] {
    const steps = events.flatMap((e) => (e.type === 'step' ? [e.step as string] : []));
    if (!steps.includes('combat_damage')) return [];
    const last = [...events].reverse().find((e) => e.type === 'rules'), o = last ? snapshotOf({ ...before, rules: (last as { state: TableState['rules'] }).state })?.overlay : undefined;
    // The combats this action went through, in order; the first may have been on already.
    let n = 0, k = snapshotOf(before)?.overlay.combat?.damageSteps ?? 0;
    const at = steps.map((s) => { if (s === 'beginning_of_combat') n++; return n; }), rest = steps.slice(steps.lastIndexOf('beginning_of_combat') + 1);
    const over = rest.some((s) => !['declare_attackers', 'declare_blockers', 'combat_damage', 'end_of_combat'].includes(s));
    const kept = new Map<number, { dealt?: DealtLine[] } | null | undefined>(over ? [[n, o?.lastCombat]] : [[n, o?.combat], [n - 1, o?.lastCombat]]);
    return steps.flatMap((step, i) => {
      if (step === 'beginning_of_combat') k = 0;
      if (step !== 'combat_damage') return [];
      k++;
      if (!o || !kept.has(at[i])) return ['  damage: not known (another combat came after it in the same action)'];
      if (steps.slice(i).includes('cleanup') && !kept.get(at[i])) return ['  damage: not known (the turn ended in the same action)'];
      const now = (kept.get(at[i])?.dealt ?? []).filter((d) => d.step === k);
      return [now.length ? `  damage: Combat damage${now[0].firstStrike ? ' (first strike)' : ''}: ${now.map((d) => damageWords(d, (x) => (x === d.source ? d.sourceName : d.toName) ?? this.name(x), (s) => before.players[s]?.name ?? `seat ${s}`)).join(' · ')}` : ''];
    });
  }
  /** Apply one event, with its log line as seat 0 reads it. */
  private log(e: TableEvent) {
    if (process.env.AUDIT_TAPS && e.type === 'tap') { const no = e.iids.filter((x) => this.t.cards[x]?.tapped === e.tapped); if (no.length) this.say_(`# FALSE ${e.tapped ? 'TAP' : 'UNTAP'}: ${no.map((x) => this.name(x)).join(', ')}`); }
    const next = apply(this.t, e);
    if (this.verbose || !['rules', 'step'].includes(e.type)) { let l = ''; try { l = logTextFor(this.t, next, e, 0); } catch { l = e.type; } if (l && e.type !== ('rules' as string)) this.say_(`  log: ${l}`); }
    if (e.type === 'step') this.say_(`  -- turn ${next.turn}, ${this.t.players[next.activeSeat]?.name}: ${next.step}`);
    this.t = next;
  }
  /** Put the table in a state by hand, before the interaction (counters, life, attached Equipment, tapped, poison). */
  override setup(e: TableEvent) { stageWatch.on?.(this); this.t = apply(this.t, e); this.say_(`# setup ${e.type}`); return this; }

  label(id: string) { const m = id.match(/^p(\d)$/); return m ? this.t.players[Number(m[1])].name : this.t.cards[id] ? this.name(id) : this.snap?.stack.items.find((i) => i.id === id)?.source.name ?? this.question?.calls?.[id] ?? id; }
  private choices(q: Question): string {
    const names = (ids: string[]) => ids.map((x) => { const c = this.t.cards[x]; return `${this.label(x)}${c && q.kind === 'choose_objects' ? `(${this.t.players[c.controller]?.name})` : ''}`; }).join(', ');
    switch (q.kind) {
      case 'choose_objects': return ` [${names(q.among)}] ${q.min}-${q.max}${q.none ? ` none="${q.none}"` : ''}${q.left ? ` greyed: ${Object.entries(q.left).map(([i, w]) => `${this.label(i)} (${w})`).join(', ')}` : ''}`;
      case 'search': return ` [${names(q.among)}] up to ${q.max} → ${q.to}${q.restTo ? `, rest ${q.restTo}` : ''}`;
      case 'choose_option': return ` {${q.options.map((o, i) => `${i}: ${o}`).join(' | ')}}`;
      case 'choose_modes': return ` {${q.options.map((o, i) => `${i}: ${o}${q.unavailable?.[i] ? ` (off: ${q.unavailable[i]})` : ''}`).join(' | ')}} ${q.min}-${q.max}`;
      case 'order_items': return ` {${q.items.map((i) => i.label).join(' | ')}}`;
      case 'order_library': return ` [${names(q.cards)}] away: ${q.away}`;
      case 'dig': return ` [${names(q.cards)}] fit [${names(q.fit)}] ${q.min}-${q.max} → ${q.to}, rest ${q.rest}`;
      case 'divide': return ` ${q.total} among {${q.parts.map((p) => p.label).join(' | ')}} preset ${q.preset.join('/')}`;
      case 'pay': return ` costs ${q.costs}${q.mana ? ` (mana ${q.mana.cost}, ${q.mana.cover ?? '?'})` : ''}`;
      case 'number': return q.max !== undefined ? ` max ${q.max}` : '';
      case 'roll': return ` d${q.sides}`;
      default: return '';
    }
  }
  private showQuestion() {
    const q = this.question, p = this.snap?.pending;
    if (!q || !p) { this.asked = ''; return; }
    const line = `  ? ${this.t.players[p.seat].name} is asked (${q.kind}): ${q.text}${this.choices(q)}`;
    if (line !== this.asked) this.say_(line);
    if (line !== this.asked && q.revealed?.length) this.say_(`    (their phone also says: revealed so far: ${q.revealed.join(', ')})`);
    if (line !== this.asked && q.shownBy?.length) this.say_(`    (their phone says it by player: ${q.shownBy.map((g) => `${this.t.players[g.seat]?.name} ${g.how}: ${g.names.join(', ')}`).join('; ')})`);
    const all = this.snap?.shownBy;
    if (line !== this.asked && all) this.say_(`    (meanwhile every phone shows: ${all.groups.map((g) => `${this.t.players[g.seat]?.name} ${g.how}: ${g.iids.map((x) => `${this.name(x)}${g.to?.[x] ? ` (${g.to[x]})` : ''}`).join(', ')}`).join('; ')})`);
    if (line !== this.asked && q.milled?.length) this.say_(`    (their phone also says: milled so far: ${q.milled.join(', ')})`);
    if (line !== this.asked && q.others?.length) this.say_(`    (their phone also says: already answered: ${q.others.map((o) => `${o.who}: ${o.chose ? o.chose.join(', ') || 'none' : o.yes ? 'yes' : 'no'}`).join('; ')})`);
    if (line !== this.asked && q.drawn?.length) this.say_(`    (their phone also says: drawn or found so far: ${q.drawn.join(', ')})`);
    if (line !== this.asked && q.trig) this.say_(`    (their phone also says: this is for the trigger "${q.trig.does.en}"${q.trig.about ? ` about ${q.trig.about}` : ''}${q.trig.of > 1 ? `, ${q.trig.n} of ${q.trig.of}` : ''})`);
    if (line !== this.asked && q.untapped?.length) this.say_(`    (their phone also says: a new turn began, untapped: ${q.untapped.map((x) => this.label(x)).join(', ')})`);
    this.asked = line;
  }

  /** Queue answers: `when` is matched against the question's words. */
  will(when: RegExp | string, say: Say, seat?: SeatId, always = false) { this.rules.push({ when, say, seat, always }); return this; }
  private pickNames(among: string[], names: string[]): string[] {
    const used = new Set<string>();
    return names.map((n) => {
      if (among.includes(n)) return n;
      const m = n.match(/^#(\d+) (.+)$/), want = m ? m[2] : n;
      const fits = among.filter((x) => !used.has(x) && (this.label(x) === want || this.label(x).split(' // ').includes(want)));
      const got = fits[m ? Number(m[1]) - 1 : 0];
      if (!got) { this.say_(`# SCRIPT: "${n}" is not offered`); return ''; }
      if (!m) used.add(got);
      return got;
    }).filter(Boolean);
  }
  private toAnswer(q: Question, say: Say): Answer {
    if (typeof say === 'function') return say(q, this);
    if (say instanceof RegExp) { const opts = q.kind === 'choose_option' || q.kind === 'choose_modes' ? q.options : []; const k = opts.findIndex((o) => say.test(o)); if (k < 0) this.say_(`# SCRIPT: no option matches ${say}`); return q.kind === 'choose_modes' ? [String(Math.max(0, k))] : Math.max(0, k); }
    if (typeof say === 'object' && !Array.isArray(say)) {
      if ('raw' in say) return say.raw;
      if ('modes' in say) return say.modes.map(String);
      if ('divide' in say) return say.divide;
      const all = 'cards' in q ? (q as { cards: string[] }).cards : [];
      const top = this.pickNames(all, say.top ?? []), away = this.pickNames(all, say.away ?? []);
      return { top, away: say.away ? away : all.filter((x) => !top.includes(x)) };
    }
    if (q.kind === 'pay' && say === true && q.mana) return this.payFor(q);
    if (typeof say === 'boolean' || typeof say === 'number') return say;
    const list = Array.isArray(say) ? say : [say];
    if (q.kind === 'choose_option') return Math.max(0, q.options.findIndex((o) => o === list[0] || o.includes(list[0])));
    if (q.kind === 'order_items') return list.map((l) => q.items.find((i) => i.id === l || i.label.includes(l))?.id ?? l);
    if (q.kind === 'dig') { const top = this.pickNames(q.cards, list); return { top, away: q.cards.filter((x) => !top.includes(x)) }; }
    return this.pickNames('among' in q ? (q as { among: string[] }).among : [], list);
  }
  /** Pay the mana asked for with sources that are really there. */
  private payFor(q: Extract<Question, { kind: 'pay' }>): Answer {
    const got = autoPayment({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf, q.seat, parseCost(q.mana!.cost), { pool: this.snap!.pool?.[String(q.seat)], tied: this.snap!.tied?.[String(q.seat)] }, { exclude: q.mana!.exclude });
    return got ? { sources: got.map((g) => ({ iid: g.iid, index: g.index })) } : true;
  }
  /** Answer the question that is open: `say`, else the first waiting rule that fits, else the plain answer (marked "default"). */
  reply(say?: Say): boolean {
    const p = this.snap?.pending, q = this.question;
    if (!p || !q) { this.say_('# SCRIPT: nothing is asked'); return false; }
    this.asked = '';
    // A script's answer is about the question's own words, not about what it is told happens afterwards ("Then: …").
    const own = { ...q, text: ownWords(q.text) } as Question;
    const rule = say === undefined ? this.rules.find((r) => (r.always || !r.used) && (r.seat === undefined || r.seat === p.seat) && (typeof r.when === 'string' ? own.text.includes(r.when) : r.when.test(own.text))) : undefined;
    if (rule) rule.used = (rule.used ?? 0) + 1;
    const from = say !== undefined ? say : rule?.say;
    const a = from !== undefined ? this.toAnswer(own, from) : eagerAnswer(q);
    const shown = Array.isArray(a) ? a.map((x) => (q.kind === 'order_items' ? q.items.find((i) => i.id === String(x))?.label : q.kind === 'choose_modes' ? q.options[Number(x)] : this.label(String(x)))).join(', ') || 'none' : q.kind === 'choose_option' && typeof a === 'number' ? q.options[a] : typeof a === 'object' ? JSON.stringify(a, (_, v) => (typeof v === 'string' && this.t.cards[v] ? this.name(v) : v)) : String(a);
    return this.act({ kind: 'answer', seat: p.seat, answer: a }, `answers${from === undefined ? ' (default)' : ''}: ${shown}`);
  }
  /** Answer every open question (rules first), without passing priority. */
  replies(max = 30) { for (let i = 0; i < max && this.snap?.pending && !this.snap.stuck && !this.crashed; i++) if (!this.reply()) { if (!this.act({ kind: 'cancel', seat: this.snap.pending.seat }, 'cancel')) break; } return this; }
  /** The player who has priority passes. */
  pass(times = 1) { for (let i = 0; i < times; i++) { this.replies(); const p = this.snap?.stack.priority; if (p === null || p === undefined) return this; this.act({ kind: 'pass', seat: p }, 'pass'); } return this; }
  /** Pass and answer until the top item has left the stack (its triggers then wait on the stack). */
  resolveTop() {
    const top = this.snap?.stack.items.at(-1)?.id;
    if (!top) { this.replies(); return this; }
    for (let i = 0; i < 60 && !this.crashed && !this.snap?.stuck; i++) {
      if (this.snap?.pending) { this.replies(); continue; }
      if (!this.snap?.stack.items.some((x) => x.id === top) || this.snap.stack.priority == null) break;
      if (!this.act({ kind: 'pass', seat: this.snap.stack.priority }, 'pass')) break;
    }
    return this;
  }
  /** Pass and answer until the stack is empty. */
  settle() { for (let i = 0; i < 80 && !this.crashed && (this.snap?.pending || this.snap?.stack.items.length); i++) { const n = this.steps; this.resolveTop(); if (this.steps === n || this.snap?.stuck) break; } return this; }

  /** What a spell costs now, with the way it is cast. */
  cost(iid: string, seat: SeatId, info: CastHow = {}) {
    const view = { table: this.t, overlay: this.snap!.overlay }, def = this.t.defs[this.t.cards[iid].defId];
    const alt = info.alt ? altCosts(view, this.behaviourOf, seat, iid).find((a) => a.alt === info.alt && (!info.altCost || a.mana === info.altCost)) : undefined;
    const counts: Partial<Record<OptionalCost['key'], number>> = info.kicked ? { kicker: info.kicked, multikicker: info.kicked } : {};
    const extras = optionalExtras(optionalCosts(view, this.behaviourOf, iid), counts);
    const part = info.face || info.half !== undefined ? spellPart(def, { back: !!info.face, half: info.half }) : undefined;
    // "You may spend mana as though it were mana of any type to cast it" (609.4b), as the engine asks for it.
    const any = view.overlay.mayPlay?.find((g) => g.seat === seat && g.iids.includes(iid) && g.anyManaType), own = part?.manaCost ?? def.manaCost;
    const ofAny = any && own ? { mana: anyTypeCost(own, any.anyManaType === 'color'), label: 'mana of any type' } : null;
    return spellCost(view, this.behaviourOf, seat, iid, info.x ?? 0, info.free ? { mana: '{0}', label: 'free' } : alt ? { mana: alt.mana, label: alt.alt, alt: alt.alt } : ofAny, extras, { ...(info.faceDown ? { faceDown: true } : {}), ...(part ? { spell: part } : {}) });
  }
  /**
   * Cast a card by name (from the hand, else wherever it is) and pay for it with real sources, as the pay sheet proposes.
   * `how`: x, kicked, alt ('flashback', 'overload', …), half, face, faceDown, free. `pay`: 'self' when the player pays by hand
   * (no lands on this board), or the names of the sources to tap. Questions asked while casting are answered (rules first).
   */
  put(name: string, seat: SeatId = 0, how: CastHow = {}, o: { from?: ZoneId; pay?: 'self' | string[]; modes?: number[]; hold?: boolean } = {}): boolean {
    let iid: string;
    try { iid = this.findAny(name, seat, o.from); } catch (e) { this.say_(`# SCRIPT: ${(e as Error).message}`); return false; }
    let pay: Extract<RulesAction, { kind: 'cast' }>['pay'] = { self: true }, words = 'paid by hand';
    if (o.pay !== 'self') {
      const c = this.cost(iid, seat, how);
      const key = String(seat);
      const got = Array.isArray(o.pay) ? this.sources(o.pay, seat) : c ? autoPayment({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf, seat, c.parts, { pool: this.snap!.pool?.[key], tied: this.snap!.tied?.[key] }, { payFor: { kind: 'spell', iid } }) : null;
      words = `cost ${c?.lines.join(' ') ?? '?'}; taps ${got ? got.map((g) => this.name(g.iid)).join(', ') || 'nothing' : 'NOTHING FOUND that pays it'}`;
      pay = { sources: (got ?? []).map((g) => ({ iid: g.iid, index: g.index, ...('color' in g && g.color ? { color: g.color as never } : {}) })) };
    }
    const ok = this.act({ kind: 'cast', seat, iid, info: how as never, pay, ...(o.modes ? { modes: o.modes } : {}) }, `casts ${this.name(iid)}${Object.keys(how).length ? ` ${JSON.stringify(how)}` : ''} (${words})`);
    if (ok && !o.hold) this.replies();
    return ok;
  }
  /** Sources by name for a payment: 'Forest', or 'Command Tower:G' with a colour. */
  sources(names: string[], seat: SeatId) {
    const used = new Set<string>();
    return names.flatMap((n) => {
      const [name, color] = n.split(':');
      const iid = this.t.players[seat].zones.battlefield.find((x) => !used.has(x) && !this.t.cards[x].tapped && this.label(x) === name);
      if (!iid) { this.say_(`# SCRIPT: no untapped ${name}`); return []; }
      used.add(iid);
      // (With what another card gives it: an Island that is a Forest too makes {G}, 305.6.)
      const own = this.t.cards[iid], b = withGrantedAbilities({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf, iid, this.behaviourOf(own.copyOf ?? own.defId)), face = own.faceIndex ?? 0;
      const mana = (b?.faces[face]?.abilities ?? []).flatMap((a, i) => (a.kind === 'activated' && (a as { isManaAbility?: boolean }).isManaAbility ? [{ i, text: JSON.stringify(a) }] : []));
      const index = (color ? mana.find((m) => m.text.includes(`{${color}}`) || m.text.includes(`"${color}"`)) ?? mana.find((m) => /any/.test(m.text)) : undefined)?.i ?? mana[0]?.i ?? 0;
      return [{ iid, index, ...(color ? { color } : {}) }];
    });
  }
  findAny(name: string, seat: SeatId, zone?: ZoneId): string {
    if (this.t.cards[name]) return name;
    const zs: ZoneId[] = zone ? [zone] : ['hand', 'command', 'battlefield', 'graveyard', 'exile', 'library'];
    for (const z of zs) { const is = (x: string) => this.name(x) === name || this.name(x).split(' // ').includes(name), i = z === 'battlefield' ? this.onField(is, seat) : this.t.players[seat].zones[z].find(is); if (i) return i; }
    throw new Error(`${name} is not in ${this.t.players[seat].name}'s ${zone ?? 'zones'}`);
  }
  /** The abilities of a card as the engine numbers them, printed (for `use`). */
  abilities(name: string, seat: SeatId = 0) {
    const iid = this.findAny(name, seat), b = this.behaviourOf(this.t.cards[iid].copyOf ?? this.t.cards[iid].defId);
    (b?.faces ?? []).forEach((f, face) => f.abilities.forEach((a, i) => this.say_(`# ${f.name} ${face}.${i}: ${JSON.stringify(a).slice(0, 220)}`)));
    return this;
  }
  /** Activate the `index`th ability of a permanent (or card) and pay its mana with real sources; `pay: 'self'` to pay by hand. */
  use(name: string, index: number, seat: SeatId = 0, o: { x?: number; face?: number; pay?: 'self' | string[]; color?: string; zone?: ZoneId; hold?: boolean } = {}): boolean {
    let iid: string;
    try { iid = this.t.cards[name] ? name : this.findAny(name, seat, o.zone ?? (this.all(name, seat).length ? 'battlefield' : undefined)); } catch (e) { this.say_(`# SCRIPT: ${(e as Error).message}`); return false; }
    const pay = o.pay === 'self' ? { self: true } : o.pay ? { sources: this.sources(o.pay, seat) } : this.abilityPay(iid, index, seat, o.face, o.x);
    const ok = this.act({ kind: 'activate', seat, iid, index, ...(o.face !== undefined ? { face: o.face } : {}), ...(o.x !== undefined ? { x: o.x } : {}), ...(o.color ? { color: o.color as never } : {}), pay: pay as never }, `activates ${this.name(iid)} #${index}${o.x !== undefined ? ` X=${o.x}` : ''}`);
    if (ok && !o.hold) this.replies();
    return ok;
  }
  private abilityPay(iid: string, index: number, seat: SeatId, face?: number, x = 0) {
    const c = this.t.cards[iid], a = this.behaviourOf(c.copyOf ?? c.defId)?.faces[face ?? c.faceIndex ?? 0]?.abilities[index] as { costs?: { kind: string; mana?: string }[] } | undefined;
    const mana = a?.costs?.filter((k) => k.kind === 'mana').map((k) => k.mana ?? '').join('') ?? '';
    if (!mana) return { sources: [] };
    const got = autoPayment({ table: this.t, overlay: this.snap!.overlay }, this.behaviourOf, seat, parseCost(mana, x), { pool: this.snap!.pool?.[String(seat)], tied: this.snap!.tied?.[String(seat)] }, { exclude: [iid] });
    if (!got) this.say_(`# SCRIPT: no sources found for ${mana}`);
    return { sources: (got ?? []).map((g) => ({ iid: g.iid, index: g.index })) };
  }
  land(name: string, seat: SeatId = 0, face?: number) { const ok = this.act({ kind: 'play_land', seat, iid: this.findAny(name, seat), ...(face ? { face } : {}) }, `plays ${name}`); if (ok) this.replies(); return ok; }

  /** Go on (answering and passing) until this step of the active player's turn, or `until: 'next_turn'`. */
  to(until: NonNullable<Extract<RulesAction, { kind: 'advance' }>['until']>) {
    for (let i = 0; i < 40 && !this.crashed && !this.snap?.stuck; i++) {
      this.settle();
      const turn = this.t.turn, holder = this.snap?.stack.priority;
      if (until !== 'next_turn' && this.t.step === until) return this;
      // Somebody else has priority with nothing on the stack (a stop of theirs): they pass.
      if (holder !== null && holder !== undefined && holder !== this.t.activeSeat) { if (!this.act({ kind: 'pass', seat: holder }, 'pass')) return this; if (until === 'next_turn' && this.t.turn !== turn) { this.settle(); return this; } continue; }
      if (!this.act({ kind: 'advance', seat: this.t.activeSeat, until }, `goes to ${until}`)) return this;
      this.replies();
      if (until === 'next_turn' && this.t.turn !== turn) { this.settle(); return this; }
    }
    return this;
  }
  /** Attack with these (names or ids); a defender per attacker: a seat, or the name of a planeswalker or battle. */
  attack(who: (string | [string, SeatId | string])[], defender: SeatId = 1) {
    this.settle();
    const used = new Set<string>(), seat = this.t.activeSeat;
    const attackers = who.flatMap((w) => {
      const [n, d] = Array.isArray(w) ? w : [w, defender];
      const iid = this.t.cards[n] ? n : this.t.players[seat].zones.battlefield.find((x) => !used.has(x) && this.label(x) === n) ?? this.t.players[seat].zones.battlefield.find((x) => !used.has(x) && this.label(x).split(' // ').includes(n));
      if (!iid) { this.say_(`# SCRIPT: no ${n} to attack with`); return []; }
      used.add(iid);
      if (typeof d === 'number') return [{ iid, defender: d as SeatId }];
      const pw = Object.keys(this.t.cards).find((x) => this.label(x) === d && this.zoneOf(x) === 'battlefield')!;
      // (A battle is attacked through its protector, 508.5.)
      const guard = this.t.cards[pw].chosen?.protector;
      return [{ iid, defender: guard === undefined ? this.t.cards[pw].controller : (Number(guard) as SeatId), planeswalker: pw }];
    });
    this.act({ kind: 'advance', seat, until: 'declare_attackers', attackers }, `attacks with ${who.map((w) => (Array.isArray(w) ? `${w[0]}→${w[1]}` : w)).join(', ')}`);
    return this.replies();
  }
  /** Blocks: [blocker, attacker] by name. */
  block(pairs: [string, string][] = []) {
    this.settle();
    const ids = pairs.map(([b, a]) => ({ blocker: this.t.cards[b] ? b : this.t.players.flatMap((p) => (p.seat === this.t.activeSeat ? [] : p.zones.battlefield)).find((x) => this.label(x) === b)!, attacker: this.t.cards[a] ? a : this.t.players[this.t.activeSeat].zones.battlefield.find((x) => this.label(x) === a)! }));
    this.act({ kind: 'advance', seat: this.t.activeSeat, until: 'declare_blockers', blockers: ids }, `blocks: ${pairs.map(([b, a]) => `${b} blocks ${a}`).join(', ') || 'none'}`);
    return this.replies();
  }
  /** The table now, without the libraries. */
  show(title = 'board') { stageWatch.on?.(this); this.say_(`--- ${title}`); for (const l of this.dump().split('\n')) if (!/^\s+library:/.test(l) && !/^(notes|errors):/.test(l) && !/^\s+- /.test(l)) this.say_(`  ${l}`); const pool = this.snap?.pool; if (pool && Object.values(pool).some((p) => Object.values(p ?? {}).some(Boolean))) this.say_(`  floating mana: ${JSON.stringify(pool)}`); const tied = Object.entries(this.snap?.tied ?? {}).filter(([, l]) => l.length); if (tied.length) this.say_(`  floating mana with conditions: ${tied.map(([k, l]) => `${this.t.players[Number(k)].name} ${l.map((x) => JSON.stringify(x.mana)).join(' ')}`).join('; ')}`); return this; }
}
export interface CastHow { x?: number; kicked?: number; alt?: string; altCost?: string; half?: 0 | 1 | 'fuse'; face?: number; faceDown?: 'morph' | 'megamorph' | 'disguise'; free?: boolean }

/** Run interactions one after another; one that throws doesn't stop the rest. `ONLY=R1-004,R1-009` runs some. */
export function play(scenes: Record<string, () => void>) {
  if (stageWatch.collect) return stageWatch.collect(scenes);
  const only = process.env.ONLY?.split(',');
  for (const [id, f] of Object.entries(scenes)) if (!only || only.includes(id)) try { f(); } catch (e) { console.log(`! SCRIPT FAILED ${id}: ${(e as Error).stack?.split('\n').slice(0, 3).join(' ')}`); }
}
