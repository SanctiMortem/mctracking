/**
 * A sandbox table for playing rules scenarios end to end: cast, activate,
 * pass, resolve, state-based actions, triggers, and back to the stack.
 * Used by the trigger tests and `rules/scripts/trigger-bench.ts`; the real
 * table will drive the same pieces (stack, resolve, settle) from player input.
 */
import { apply, commanderTax, createTable } from '@/game/core';
import type { CardDef, CastInfo, SeatId, TableState } from '@/game/types';
import type { CardBehaviour } from '../behaviour/types';
import { applyOverlay, emptyOverlay, type RulesOverlay } from '../state/overlay';
import { plainModes, resolveItem, stackItemFrom, stormTrigger, targetLegal, targetSlots, triggerItems, type Answer, type ChoiceTotal, type Question, type Resolution, type TargetSlot } from '../stack/resolve';
import { applyStack, emptyStack, topItem, type NewItem, type StackItem, type StackState, type Target } from '../stack/stack';
import { castsThisTurn, listenersOf, type GameEvent, type Triggered } from '../stack/triggers';
import { detectAndRemember, keywordsOf, reflexiveHolds, settle } from './run';
import { charsFor } from './characteristics';
import { modifyDamage } from './replace';
import { addPool, settledYield, type ManaPool } from './mana';
import { manaYields } from './manaBoost';
import { shuffleEvents } from './search';
import { tokenBehaviour } from './tokens';
import { canAdvance, hasPriority, startNextStep } from './turn';
import type { AttackDecl, Assignment, BlockDecl } from './combat';
import type { Step } from '@/game/types';

export interface SandboxCard {
  def: CardDef;
  behaviour: CardBehaviour | null;
}

/** A scenario that is asked more than this answers what isn't asked: it fails with the question's words, and doesn't go on until the memory is gone. */
const ASKED_AT_MOST = 500;

export class Sandbox {
  table: TableState;
  stack: StackState;
  overlay: RulesOverlay = emptyOverlay();
  readonly seats: SeatId[];
  /** Manual steps the engine handed to players. */
  manual: string[] = [];
  /** Questions asked while resolving, with the answers given. */
  asked: { q: Question; a: Answer }[] = [];
  /** Every trigger, as `Name@seat`, in the order they triggered. */
  triggerLog: string[] = [];
  unsure: string[] = [];
  caveats: string[] = [];
  /** Spells cast this turn per seat (their type lines), for "first spell each turn". */
  private casts: Record<number, string[]> = {};
  private permanentSpells: Record<string, string> = {};
  private behaviours: Record<string, CardBehaviour | null> = {};
  /** Triggers from the untap step wait for upkeep (503.1a). */
  private held: Triggered[] = [];
  /** Something happened during cleanup: after priority, another cleanup step (514.3a). */
  private cleanupAgain = false;
  /** Steps started, as `turn:step`, for checks. */
  stepLog: string[] = [];
  /** Combat choices, used when the matching step starts, then cleared. */
  plan: { attackers?: AttackDecl[]; blockers?: BlockDecl[]; assign?: Record<string, Assignment> } = {};
  warnings: string[] = [];
  notes: string[] = [];
  /** Mana that resolving spells and abilities added, per seat (106.3). Nothing spends it here. */
  pool: Record<number, ManaPool> = {};
  /** Ask a question and record it (replacement order, the commander's zone, "pay 2 life?"). */
  readonly ask = (q: Question): Answer => { const a = this.answer(q); this.asked.push({ q, a }); return a; };

  /** Pick targets for a trigger (the controller's choice). Default: players → the next opponent; objects → none. */
  chooseTargets: (t: Triggered, slot: TargetSlot) => Target[] = (t, slot) =>
    slot.kind === 'player' ? [{ seat: this.seats.find((x) => x !== t.controller)! }] : [];
  /** Card names whose triggers a player puts on the stack last (so they resolve first), when ordering their own. */
  resolveFirst: string[] = [];
  /** Answer a question asked while something resolves. */
  answer: (q: Question) => Answer = (q) => defaultAnswer(q);

  constructor(seats: { name: string; cards: SandboxCard[]; commanders?: SandboxCard[] }[]) {
    for (const s of seats) for (const c of [...s.cards, ...(s.commanders ?? [])]) this.behaviours[c.def.id] = c.behaviour;
    this.table = createTable(seats.map((s) => ({
      name: s.name,
      deck: { deckId: s.name, name: s.name, commanders: (s.commanders ?? []).map((c) => c.def), library: s.cards.map((c) => ({ def: c.def, quantity: 1 })) },
    })));
    this.table = { ...this.table, phase: 'playing', turn: 1 }; // skip mulligans: scenarios start mid-game
    this.seats = seats.map((_, i) => i);
    this.stack = emptyStack(0, this.seats);
  }

  readonly behaviourOf = (defId: string) => this.behaviours[defId] ?? tokenBehaviour(defId);

  find(seat: SeatId, name: string, zone: 'library' | 'battlefield' | 'graveyard' | 'hand' | 'command' = 'library'): string {
    const pick = (z: typeof zone) => this.table.players[seat].zones[z].find((i) => this.table.defs[this.table.cards[i].defId]?.name === name);
    // The sandbox casts from the library; a card drawn meanwhile is cast from the hand.
    const iid = pick(zone) ?? (zone === 'library' ? pick('hand') : undefined);
    if (!iid) throw new Error(`${name} is not in seat ${seat}'s ${zone}`);
    return iid;
  }

  /**
   * The legal targets of a card's ability (its `index`-th ability: the spell, an activated or a
   * triggered one), per target slot, among the permanents on the battlefield: what the target
   * picker offers.
   */
  legalTargets(seat: SeatId, iid: string, index: number): Record<string, string[]> {
    const card = this.table.cards[iid];
    const b = this.behaviourOf(card.copyOf ?? card.defId);
    if (!b) return {};
    const item = { ...stackItemFrom({ behaviour: b, index, sourceIid: iid, controller: seat, targets: {} }), id: 'probe', origin: 'engine' } as StackItem;
    const chars = charsFor(this.view, this.behaviourOf);
    const pool = this.table.players.flatMap((p) => p.zones.battlefield);
    return Object.fromEntries(targetSlots(item.effects).map((sl) => [sl.slot, pool.filter((x) => targetLegal(this.table, item, sl, { iid: x }, this.seats, [], { overlay: this.overlay, charsOf: chars }))]));
  }

  /** Put cards onto the battlefield as setup (no triggers). */
  put(seat: SeatId, ...names: string[]) {
    for (const n of names) {
      const inCommand = this.table.players[seat].zones.command.find((i) => this.table.defs[this.table.cards[i].defId]?.name === n);
      this.table = apply(this.table, { type: 'move', seat, iids: [inCommand ?? this.find(seat, n)], to: 'battlefield' });
    }
  }

  /** Cards of a seat on the battlefield with this name, in order. */
  all(seat: SeatId, name: string): string[] {
    return this.table.players[seat].zones.battlefield.filter((i) => this.table.defs[this.table.cards[i].defId]?.name === name);
  }

  get view() { return { table: this.table, overlay: this.overlay }; }

  private givePriority(seat: SeatId) {
    for (let guard = 0; this.stack.priority !== seat; guard++) {
      if (this.stack.priority === null || guard > this.seats.length) throw new Error(`seat ${seat} can't get priority now`);
      this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
    }
  }

  private pushTriggers(triggered: Triggered[]) {
    if (!triggered.length) return;
    this.triggerLog.push(...triggered.map((t) => `${t.behaviour.name}@${t.controller}`));
    this.caveats.push(...triggered.flatMap((t) => t.caveats.map((c) => `${t.behaviour.name}: ${c}`)));
    this.stack = applyStack(this.stack, { type: 'trigger', items: triggerItems(triggered, this.chooseTargets) });
    for (const seat of [...this.stack.mustOrder]) {
      const mine = this.stack.pendingTriggers.filter((x) => x.controller === seat);
      const rank = (n: string) => this.resolveFirst.indexOf(n);
      const ids = [...mine].sort((a, b) => rank(a.source.name) - rank(b.source.name)).map((x) => x.id);
      this.stack = applyStack(this.stack, { type: 'order_triggers', seat, ids });
    }
  }

  private settleWith(tableEvents: Parameters<typeof settle>[1], overlayEvents: Parameters<typeof settle>[2], extraEvents: GameEvent[] = [], copies: Resolution['copies'] = []) {
    const s = settle({ table: this.table, overlay: this.overlay }, tableEvents, overlayEvents, this.behaviourOf, { extraEvents, choose: this.ask, copies });
    this.notes.push(...s.notes);
    this.table = s.table;
    this.overlay = s.overlay;
    this.unsure.push(...s.unsure);
    for (const seat of s.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat });
    this.pushTriggers(s.triggered);
  }

  /** One player left standing: the game is over (104.2a). */
  get gameOver(): boolean {
    return this.table.players.filter((p) => !p.lost).length <= 1;
  }

  /** Apply table events by hand (setup or a player's action), then settle: SBAs, control, triggers. */
  act(events: Parameters<typeof settle>[1]) {
    this.settleWith(events, []);
  }

  /** Play a land from the library (the sandbox skips the hand). */
  playLand(seat: SeatId, name: string) {
    this.givePriority(seat);
    this.settleWith([{ type: 'move', seat, iids: [this.find(seat, name)], to: 'battlefield', played: true }], []);
  }

  /** Tap a permanent for mana (its mana ability; mana itself isn't tracked). */
  tapForMana(seat: SeatId, name: string) {
    this.settleWith([{ type: 'tap', seat, iids: [this.find(seat, name, 'battlefield')], tapped: true, forMana: true }], []);
  }

  /** Cast a spell from the library (the sandbox skips the hand). */
  cast(seat: SeatId, name: string, targets: Record<string, Target[]> = {}, info: CastInfo = {}) {
    const inCommand = this.table.players[seat].zones.command.find((i) => this.table.defs[this.table.cards[i].defId]?.name === name);
    const inYard = this.table.players[seat].zones.graveyard.find((i) => this.table.defs[this.table.cards[i].defId]?.name === name);
    const iid = info.from === 'graveyard' && inYard ? inYard : inCommand ?? this.find(seat, name);
    this.castCard(seat, iid, targets, info);
  }

  /** Cast a specific card (from wherever it is: hand, exile, graveyard, the command zone). */
  castCard(seat: SeatId, iid: string, targets: Record<string, Target[]> = {}, info: CastInfo = {}) {
    this.givePriority(seat);
    const name = this.table.defs[this.table.cards[iid].defId].name;
    const inCommand = this.table.players[seat].zones.command.includes(iid) ? iid : undefined;
    if ((this.overlay.mayPlay ?? []).some((m) => m.iids.includes(iid))) this.overlay = applyOverlay(this.overlay, { type: 'may_play_used', iid });
    // How it was cast: from where (the sandbox's library stands in for the hand), and commander tax (903.8).
    const from = inCommand === iid ? 'command' : info.from ?? 'hand';
    const cast: CastInfo = { ...info, from, ...(from === 'command' ? { commanderTax: commanderTax(this.table, seat, this.table.cards[iid].defId) } : {}) };
    const def = this.table.defs[this.table.cards[iid].defId];
    const b = this.behaviourOf(def.id);
    const idx = b?.faces[0].abilities.findIndex((a) => a.kind === 'spell') ?? -1;
    let item: NewItem;
    // The spell's own card is its source (its colour matters: "a red source you control").
    if (b && idx >= 0) item = stackItemFrom({ behaviour: b, index: idx, sourceIid: iid, controller: seat, targets, cast });
    else {
      item = { kind: 'spell', controller: seat, source: { iid, oracleId: b?.oracleId ?? null, name }, ability: null, effects: [], targets: {}, text: `${name} (permanent spell)`, origin: 'engine', cast };
      this.permanentSpells[name] = iid;
    }
    // A spell cast from a hand, graveyard or exile leaves it (it's on the stack, then in the graveyard).
    if (b && idx >= 0 && ['hand', 'graveyard', 'exile'].some((z) => this.table.players[seat].zones[z as 'hand'].includes(iid))) this.table = apply(this.table, { type: 'move', seat, iids: [iid], to: 'graveyard' });
    // The sandbox casts from the library; tuck the spell under it so "look at the top N" doesn't see it.
    if (b && idx >= 0 && this.table.players[seat].zones.library.includes(iid)) this.table = apply(this.table, { type: 'move', seat, iids: [iid], to: 'library', where: 'bottom' });
    this.stack = applyStack(this.stack, { type: 'push', seat, item });
    // Storm (702.40): copies for each spell cast before it this turn, by anyone.
    if (b?.faces[0].abilities.some((a) => a.kind === 'keyword' && a.name.toLowerCase() === 'storm')) {
      const before = castsThisTurn(this.overlay.memory, this.table.turn).length;
      if (before > 0) this.stack = applyStack(this.stack, { type: 'trigger', items: [stormTrigger(topItem(this.stack)!, before)] });
    }
    const prior = this.casts[seat] ?? [];
    this.casts[seat] = [...prior, def.typeLine ?? ''];
    const view = { table: this.table, overlay: this.overlay };
    const ls = listenersOf(this.table, this.behaviourOf);
    const d = detectAndRemember(view,
      [{ kind: 'cast', seat, iid, obj: { iid, name, controller: seat, owner: seat, typeLine: def.typeLine ?? '' }, priorCasts: prior, info: cast }],
      ls, ls, b ? { iid, controller: seat, zone: 'stack', behaviour: b } : undefined);
    this.overlay = d.overlay;
    this.unsure.push(...d.unsure);
    this.pushTriggers(d.triggered);
  }

  /** Activate a permanent's ability (the `nth` activated one): tap and sacrifice costs are paid; mana is the player's word. */
  activate(seat: SeatId, name: string, targets: Record<string, Target[]> = {}, nth = 0) {
    this.givePriority(seat);
    const source = this.find(seat, name, 'battlefield');
    const b = this.behaviourOf(this.table.cards[source].copyOf ?? this.table.cards[source].defId)!;
    const idx = b.faces[0].abilities.map((a, i) => (a.kind === 'activated' && !a.isManaAbility ? i : -1)).filter((i) => i >= 0)[nth];
    const a = b.faces[0].abilities[idx];
    if (a.kind !== 'activated') throw new Error(`${name} has no such ability`);
    const item = stackItemFrom({ behaviour: b, index: idx, sourceIid: source, controller: seat, targets });
    this.stack = applyStack(this.stack, { type: 'push', seat, item });
    const costs: Parameters<typeof settle>[1] = [];
    if (a.costs.some((c) => c.kind === 'tap')) costs.push({ type: 'tap', seat, iids: [source], tapped: true });
    if (a.costs.some((c) => c.kind === 'sacrifice' && c.what.quantifier === 'this')) costs.push({ type: 'move', seat, iids: [source], to: 'graveyard', sacrifice: true });
    if (costs.length) this.settleWith(costs, []);
  }

  /** Activate an ability whose cost is sacrificing a permanent; triggers from the cost go on top of it (603.3). */
  activateSacrificing(seat: SeatId, name: string, sacrificed: string) {
    this.givePriority(seat);
    const b = this.behaviourOf(this.table.cards[this.find(seat, name, 'battlefield')].defId)!;
    const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'activated');
    const source = this.find(seat, name, 'battlefield');
    const victim = this.find(seat, sacrificed, 'battlefield');
    // "That creature" in the effect is the one sacrificed to pay for it.
    const item = stackItemFrom({ behaviour: b, index: idx, sourceIid: source, controller: seat, context: { player: seat, iid: victim } });
    this.stack = applyStack(this.stack, { type: 'push', seat, item });
    this.settleWith([{ type: 'move', seat, iids: [victim], to: 'graveyard', sacrifice: true }], []);
  }

  /** Everyone passes and the top item resolves, once. */
  resolveTop() {
    this.givePriority(this.stack.activeSeat);
    for (let k = 0; k < this.seats.length && this.stack.priority !== null; k++) {
      this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
    }
    const top = topItem(this.stack)!;
    const permanent = top.kind === 'spell' && top.ability === null && top.source.iid;
    const answers: Answer[] = [];
    let r = resolveItem(this.table, top, { keywordsOf: keywordsOf(this.table, this.behaviourOf, this.overlay), charsOf: charsFor(this.view, this.behaviourOf), damageMod: (src, to, n, _now, shieldCounters) => modifyDamage(src, to, n, false, { ...(shieldCounters ? { shieldCounters } : {}), view: this.view, behaviourOf: this.behaviourOf, choose: this.ask, notes: this.notes }), onStack: this.stack.items.map((i) => i.id), overlay: this.overlay, answers, memory: this.overlay.memory });
    let times = 0;
    while (r.outcome === 'needs_answer') {
      if (++times > ASKED_AT_MOST) throw new Error(`Asked ${ASKED_AT_MOST} times without getting on: "${r.question!.text}" (an answer that doesn't fit is asked again)`);
      const a = this.answer(r.question!);
      this.asked.push({ q: r.question!, a });
      answers.push(a);
      r = resolveItem(this.table, top, { keywordsOf: keywordsOf(this.table, this.behaviourOf, this.overlay), charsOf: charsFor(this.view, this.behaviourOf), damageMod: (src, to, n, _now, shieldCounters) => modifyDamage(src, to, n, false, { ...(shieldCounters ? { shieldCounters } : {}), view: this.view, behaviourOf: this.behaviourOf, choose: this.ask, notes: this.notes }), onStack: this.stack.items.map((i) => i.id), overlay: this.overlay, answers, memory: this.overlay.memory });
    }
    this.manual.push(...r.manual);
    this.stack = applyStack(this.stack, { type: 'resolve', id: top.id, outcome: r.outcome as 'resolved' | 'fizzled' });
    const wereOnStack = new Set(this.stack.items.map((i) => i.id));
    for (const e of r.stackEvents) this.stack = applyStack(this.stack, e);
    // 707.10c: copies whose controller chose new targets as they were made (as the live table does).
    const fresh = this.stack.items.filter((i) => !wereOnStack.has(i.id));
    for (const ct of r.copyTargets ?? []) {
      const it = fresh[ct.nth];
      if (it) this.stack = applyStack(this.stack, { type: 'fix_targets', own: true, seat: it.controller, id: it.id, targets: ct.targets, reason: 'new targets for the copy (707.10c)' });
    }
    // A permanent spell resolves into a permanent that remembers how it was cast.
    const tableEvents = permanent ? [{ type: 'move' as const, seat: top.controller, iids: [top.source.iid!], to: 'battlefield' as const, ...(top.cast ? { cast: top.cast } : {}) }] : r.tableEvents;
    const onFieldBefore = new Set(this.table.players.flatMap((p) => p.zones.battlefield));
    this.settleWith(tableEvents, r.overlayEvents, r.gameEvents, r.copies);
    // 508.4: tokens created attacking are put into combat, never declared (the live table's rule, batch by batch).
    if (r.tokensAttack?.length && this.overlay.combat) {
      let combat = this.overlay.combat;
      const groups = new Map<string, NonNullable<Resolution['tokensAttack']>>();
      for (const ta of r.tokensAttack) groups.set(`${ta.defId}|${ta.seat}`, [...(groups.get(`${ta.defId}|${ta.seat}`) ?? []), ta]);
      for (const group of groups.values()) {
        const made = this.table.players.flatMap((p) => p.zones.battlefield).filter((x) => !onFieldBefore.has(x) && this.table.cards[x]?.isToken && (this.table.cards[x].copyOf ?? this.table.cards[x].defId) === group[0].defId && this.table.cards[x].controller === group[0].seat && !combat.attackers.some((a) => a.iid === x));
        const each = Math.max(1, Math.floor(made.length / group.length));
        made.forEach((iid, k) => {
          const ta = group[Math.min(group.length - 1, Math.floor(k / each))];
          const onField = !!ta.planeswalker && this.table.players.some((p) => p.zones.battlefield.includes(ta.planeswalker!));
          combat = { ...combat, attackers: [...combat.attackers, { iid, defender: ta.defender, blockedBy: [], blocked: false, ...(onField ? { planeswalker: ta.planeswalker } : {}) }] };
        });
      }
      this.overlay = applyOverlay(this.overlay, { type: 'combat', combat });
    }
    if (r.shuffles?.length) this.act(shuffleEvents(this.table, r.shuffles));
    // 106.3: mana a resolving spell or ability adds (a ritual): counted into that seat's pool here (the
    // sandbox pays no costs, so the pool only grows; a choice of colour takes the first one).
    for (const m of r.mana ?? []) {
      const e = { ...m.effect, who: undefined } as typeof m.effect;
      const y = manaYields(this.view, this.behaviourOf, m.seat, top.source.iid ?? '', [e]);
      if (!y) { this.manual.push(`${top.source.name}: add the mana by hand`); continue; }
      for (const part of y) {
        const made = settledYield(part.made) ?? ('oneOf' in part.made ? part.made.oneOf[0] : null);
        if (!made) { this.manual.push(`${top.source.name}: add the mana by hand`); continue; }
        this.pool[m.seat] = addPool(this.pool[m.seat], made);
      }
    }
    // 603.12: "When you do, …": a reflexive trigger goes on the stack now, its targets chosen as it does.
    if (r.reflexive?.length) {
      this.pushTriggers(r.reflexive.map((x, k): Triggered => {
        const name = `${top.source.name} (when you do)`;
        const behaviour = { oracleId: `reflexive:${top.id}:${k}`, name, source: 'reader', version: 1, schema: 1,
          faces: [{ name, abilities: [{ kind: 'triggered', event: { on: 'unparsed', text: 'when you do' }, effects: x.effects }] }] } as unknown as CardBehaviour;
        return { sourceIid: top.source.iid ?? '', controller: top.controller, behaviour, face: 0, index: 0, event: { kind: 'keyword_action', seat: top.controller, name: 'reflexive' }, copy: 0, context: x.context, caveats: [] };
      }).filter((t) => reflexiveHolds({ table: this.table, overlay: this.overlay }, this.behaviourOf, t)));
    }
    // Spells the effect lets a player cast now ("without paying its mana cost"): cast them (targets are the
    // player's to add). A card that is no longer there isn't cast: cascade's goes to the bottom with the
    // rest (702.85a), discover's into the hand (701.57a).
    const where = (iid: string) => { for (const p of this.table.players) for (const z of ['exile', 'library', 'hand', 'graveyard'] as const) if (p.zones[z].includes(iid)) return z; return null; };
    const bottoms = (r.bottomRandom ?? []).map((b) => ({ ...b, iids: [...b.iids] }));
    const toCast = (r.casts ?? []).filter((c) => {
      if (this.table.cards[c.iid] && where(c.iid)) return true;
      if (c.otherwise === 'bottom_random') { const b = bottoms.find((x) => x.seat === c.seat); if (b) b.iids.push(c.iid); else bottoms.push({ seat: c.seat, iids: [c.iid] }); }
      return false;
    });
    // 702.85a: cascade's rest go to the bottom "in a random order": the sandbox has no randomness (its
    // scenarios replay the same every time), so they go in the order given.
    for (const b of bottoms) {
      const iids = b.iids.filter((x) => where(x) === 'exile' || where(x) === 'library');
      if (iids.length) this.act([{ type: 'move', seat: b.seat, iids, to: 'library', where: 'bottom' }]);
    }
    for (const c of toCast) if (this.table.cards[c.iid]) this.castCard(c.seat, c.iid, {}, c.info);
  }

  /** Start the next step (or turn), with its turn-based actions and "at the beginning of" triggers. */
  nextStep() {
    if (!canAdvance(this.table, this.stack)) throw new Error(`Can't leave ${this.table.step}: the stack isn't empty or not everyone passed`);
    const answers: Answer[] = [];
    const step = () => startNextStep({ table: this.table, overlay: this.overlay }, this.stack, this.behaviourOf, { answers, again: this.cleanupAgain, combat: { ...this.plan, choose: this.ask } });
    let r = step();
    let times = 0;
    while ('question' in r) {
      if (++times > ASKED_AT_MOST) throw new Error(`Asked ${ASKED_AT_MOST} times without getting on: "${r.question!.text}" (an answer that doesn't fit is asked again)`);
      const a = this.answer(r.question);
      this.asked.push({ q: r.question, a });
      answers.push(a);
      r = step();
    }
    if ('problems' in r) throw new Error(r.problems.join('; '));
    const started = r.advance.step;
    if (started === 'declare_attackers') delete this.plan.attackers;
    if (started === 'declare_blockers') delete this.plan.blockers;
    if (started === 'combat_damage') delete this.plan.assign;
    this.warnings.push(...r.advance.warnings);
    for (const seat of r.lost) this.stack = applyStack(this.stack, { type: 'player_left', seat });
    this.cleanupAgain = false;
    this.table = r.table;
    this.overlay = r.overlay;
    this.stack = r.stack;
    this.unsure.push(...r.unsure);
    this.manual.push(...r.advance.manual);
    if (r.advance.newTurn) this.casts = {};
    this.stepLog.push(`${this.table.turn}:${r.advance.step}`);
    if (r.advance.step === 'untap') { this.held.push(...r.triggered); return; }
    const triggered = r.advance.step === 'upkeep' ? [...this.held, ...r.triggered] : r.triggered;
    if (r.advance.step === 'upkeep') this.held = [];
    this.pushTriggers(triggered);
    if (r.advance.step === 'cleanup' && (triggered.length || r.sba.length)) this.cleanupAgain = true;
  }

  /** Everyone passes in turn order with nothing on the stack: the step can end. */
  passStep() {
    if (this.stack.items.length) throw new Error('The stack is not empty');
    // (800.4j: an active player who left the game never gets priority; the next player in turn order has it.)
    if (this.stack.seats.includes(this.stack.activeSeat)) this.givePriority(this.stack.activeSeat);
    for (let k = 0; k < this.seats.length && this.stack.priority !== null; k++) {
      this.stack = applyStack(this.stack, { type: 'pass', seat: this.stack.priority });
    }
  }

  /**
   * Play on (everyone passing, the stack resolving as it fills) until `step`
   * of turn `turn` has just started, its triggers on the stack.
   */
  goTo(step: Step, turn: number) {
    for (let guard = 0; guard < 200; guard++) {
      if (this.stack.items.length) this.run();
      const needsPass = this.table.step !== undefined && (hasPriority(this.table.step) || this.cleanupAgain) && !this.stack.stepEnded;
      if (needsPass) this.passStep();
      this.nextStep();
      if (this.table.step === step && this.table.turn === turn) return;
    }
    throw new Error(`Never reached ${step} of turn ${turn}`);
  }

  /** Resolve until the stack is empty. */
  run() {
    for (let guard = 0; this.stack.items.length && !this.gameOver; guard++) {
      if (guard > 500) throw new Error('stack never empties');
      this.resolveTop();
    }
  }

  life() { return this.table.players.map((p) => p.life); }
  order() { return this.stack.history.map((h) => `${h.item.source.name}${h.outcome !== 'resolved' ? `[${h.outcome}]` : ''}`); }
  triggers(name: string, seat: SeatId) { return this.triggerLog.filter((x) => x === `${name}@${seat}`).length; }
  tokens(seat: SeatId) { return this.table.players[seat].zones.battlefield.filter((i) => this.table.cards[i].isToken).length; }
}

/**
 * A choice of cards that keeps to a limit on their total mana value ("any number of creature cards with total mana
 * value 6 or less", collect evidence 8), at most `max` of them, the most `worth` the limit allows. "Or less" / "less
 * than" / "exactly": the best set that fits (a small knapsack); "or more" / "more than": the fewest, biggest cards
 * that reach it. Cards whose mana value is unknown are left out. Empty when nothing fits: choosing none is legal
 * for every such question (701.59a; a search may always find nothing, 701.19b).
 */
export function pickWithinTotal(ids: string[], total: ChoiceTotal, max: number, worth: (iid: string) => number = (i) => 1 + (total.of[i] ?? 0)): string[] {
  const cards = [...new Set(ids)].filter((i) => typeof total.of[i] === 'number');
  const mv = (i: string) => Math.max(0, Math.floor(total.of[i] as number)); // (a negative power counts as 0: never over the limit)
  const limit = Math.max(0, Math.floor(max));
  if (!limit || !cards.length) return [];
  if (total.op === '>=' || total.op === '>') {
    const need = total.op === '>=' ? total.value : total.value + 1;
    if (need <= 0) return [];
    const out: string[] = [];
    let sum = 0;
    for (const i of [...cards].sort((a, b) => mv(b) - mv(a) || worth(a) - worth(b))) {
      if (sum >= need || out.length >= limit) break;
      out.push(i); sum += mv(i);
    }
    return sum >= need ? out : [];
  }
  if (total.op === '!=') return [];
  const cap = total.op === '<' ? total.value - 1 : total.value;
  if (cap < 0) return [];
  const exact = total.op === '==';
  // best[c][k]: the most worth using total exactly c with k cards (k ≤ limit); rows kept as pick lists.
  const C = Math.min(cap, 200);
  type Cell = { w: number; pick: string[] } | null;
  let best: Cell[][] = Array.from({ length: C + 1 }, () => Array<Cell>(Math.min(limit, cards.length) + 1).fill(null));
  best[0][0] = { w: 0, pick: [] };
  for (const i of cards) {
    const m = mv(i);
    if (m > C) continue;
    const next = best.map((row) => row.slice());
    for (let c = 0; c + m <= C; c++) for (let k = 0; k < best[c].length - 1; k++) {
      const cur = best[c][k];
      if (!cur) continue;
      const w = cur.w + worth(i);
      const slot = next[c + m][k + 1];
      if (!slot || w > slot.w) next[c + m][k + 1] = { w, pick: [...cur.pick, i] };
    }
    best = next;
  }
  let top: Cell = null;
  for (let c = 0; c <= C; c++) {
    if (exact && c !== total.value) continue;
    for (const cell of best[c]) if (cell && (!top || cell.w > top.w)) top = cell;
  }
  return top?.pick ?? [];
}

/** Up to `n` of them (at least the question's minimum) that keep to every limit the question states: a plain answer is always a legal one (608.2d). */
function legalPick(q: Extract<Question, { kind: 'choose_objects' | 'search' }>, n: number): string[] {
  const key = (x: string) => q.distinct!.of[x] ?? x;
  const ids = [...new Set(q.among)].filter((x, k, all) => !q.distinct || all.findIndex((y) => key(y) === key(x)) === k);
  const within = q.total && n > 0 ? pickWithinTotal(ids, q.total, n) : ids.slice(0, n);
  return within.length >= (q.min ?? 0) ? within : ids.slice(0, q.min ?? 0);
}

/** Default answers: decline "may", don't pay, choose the first options, scry everything to the bottom. */
export function defaultAnswer(q: Question, /** Where a die roll nobody makes comes from: the step's own random source, so the game can be played again. */ rng: () => number = Math.random): Answer {
  switch (q.kind) {
    case 'may': return false;
    case 'pay': return false;
    // A limit on the whole choice: the least that keeps to it (none, when none is allowed).
    // `keep`: what isn't chosen is lost, so as much as may be kept.
    // Creatures that must attack or block (508.1d, 509.1c) are the question's own pick.
    case 'choose_objects': return q.preset?.length && q.preset.length <= q.max && q.preset.length >= q.min && q.preset.every((x) => q.among.includes(x)) ? [...q.preset] : q.plain ? [...q.plain] : legalPick(q, q.keep || (q.total && q.min > 0) ? q.max : q.min);
    case 'order_library': return { top: [], away: q.cards };
    case 'choose_option': return 0;
    case 'search': return legalPick(q, q.max);
    case 'number': return 0;
    case 'dig': { const top = q.fit.slice(0, q.min); return { top, away: q.cards.filter((c) => !top.includes(c)) }; }
    case 'roll': return 1 + Math.floor(rng() * q.sides);
    case 'choose_modes': return plainModes(q, q.min);
    case 'order_items': return q.items.map((i) => i.id);
    case 'divide': return q.all ? q.all.map((x) => x.preset) : q.preset;
  }
}
