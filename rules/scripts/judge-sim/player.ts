/**
 * Judge simulation: one seat's player. It sees only what its phone sees (`TableEngine.view(seat)`,
 * game/view.ts redaction: other hands and libraries are placeholders, the rules snapshot's
 * `private` holds only this seat's question) plus the card behaviours the table's catalog knows
 * (public: what the printed cards do). It acts only through the engine's own actions, the way the
 * phone's rules hook does (hooks/useRulesEngine.ts): Play land, Cast / Activate through the pay
 * step (mana sources tapped by the engine, then the pool pays), Pass, answers to questions.
 *
 * It plays reasonably, not well: lands, then the biggest thing it can pay for; removal at the
 * opponents' best permanent; counters and protection in response; attacks that don't lose much;
 * blocks that survive, trade or save its life.
 */
import type { CardBehaviour, Effect } from '@/rules/behaviour/types';
import type { SeatId, TableState } from '@/game/types';
import { charsFor, summoningSick, type CharsOf } from '@/rules/engine/characteristics';
import { altCosts } from '@/rules/engine/altCosts';
import { spellCost } from '@/rules/engine/costs';
import { activationProblem, landsLeft, timingProblem } from '@/rules/engine/timing';
import { costTotal, manaFromEffects, parseCost, payFromPool, poolTotal, suggestSources, type ManaSource } from '@/rules/engine/mana';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { abilityMana, manaYields, yieldColours } from '@/rules/engine/manaBoost';
import { withGrantedAbilities } from '@/rules/engine/statics';
import type { BehaviourOf, EngineView } from '@/rules/engine/run';
import { targetSlots, type Answer, type Question } from '@/rules/stack/resolve';
import type { StackItem } from '@/rules/stack/stack';
import { isPlaceholder } from '@/game/view';

export type Rng = () => number;

/** What the player wanted and how it went, for the record (the judges read these). */
export interface Intent { seat: SeatId; text: string }

/** Alternative costs that cast a card from its owner's graveyard. */
const FROM_YARD = new Set(['flashback', 'escape', 'retrace', 'disturb']);

const HARMFUL = new Set(['destroy', 'exile', 'damage', 'bounce', 'counter_spell', 'tap', 'gain_control', 'sacrifice', 'remove_counters', 'lose_life', 'discard', 'mill', 'phase_out']);

function snap(view: TableState): RulesSnapshot | null {
  const r = view.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
}

/** The view with other players' hidden cards (placeholder ids) left out of their zones. */
export function withoutPlaceholders(view: TableState): TableState {
  if (!view.players.some((p) => Object.values(p.zones).some((z) => z.some(isPlaceholder)))) return view;
  return { ...view, players: view.players.map((p) => ({ ...p, zones: Object.fromEntries(Object.entries(p.zones).map(([k, z]) => [k, z.filter((i) => !isPlaceholder(i))])) as typeof p.zones })) };
}

const frontType = (tl: string | null | undefined) => (tl ?? '').split(' — ')[0];

export class SeatPlayer {
  /** Blocks planned when the block question came (blocker → attacker), for "blocks which attacker?". */
  private plannedBlocks = new Map<string, string>();
  /** Cards and abilities the engine refused this turn: don't try them again until next turn. */
  private refused = new Set<string>();
  private refusedTurn = -1;
  /** Abilities already activated this turn (once each, so nothing loops). */
  private activated = new Set<string>();
  private lastWhy = '';

  constructor(readonly seat: SeatId, readonly name: string, readonly behaviourOf: BehaviourOf, readonly rng: Rng) {}

  /** The reason behind the last decision, in words (for the game record). */
  get why() { return this.lastWhy; }

  noteRefusal(key: string, turn: number) {
    if (turn !== this.refusedTurn) { this.refused.clear(); this.activated.clear(); this.refusedTurn = turn; }
    this.refused.add(key);
  }

  /**
   * The engine helpers run on this phone's view. FINDING (JUDGE_SIM_FINDINGS F1): charsFor /
   * activeStatics crash on the placeholder ids of other players' hands and libraries, which is
   * exactly what useRulesEngine feeds them on a live table. The player works on a copy with the
   * placeholders taken out, so the game can go on; the referee records the crash separately.
   */
  private ev(view: TableState): EngineView {
    return { table: withoutPlaceholders(view), overlay: snap(view)!.overlay };
  }

  private name_(view: TableState, iid: string) {
    return view.defs[view.cards[iid]?.defId]?.name ?? (isPlaceholder(iid) ? 'a hidden card' : iid);
  }

  private bOf(view: TableState, iid: string): CardBehaviour | null {
    const c = view.cards[iid];
    return c ? this.behaviourOf(c.copyOf ?? c.defId) : null;
  }

  /** How much a permanent matters (to kill theirs, or to keep ours). */
  value(view: TableState, chars: CharsOf, iid: string): number {
    const c = view.cards[iid];
    if (!c) return 0;
    const ch = chars(iid);
    const def = view.defs[c.defId];
    const mv = def?.manaValue ?? 0;
    let v = mv;
    if (/\bCreature\b/.test(ch?.typeLine ?? def?.typeLine ?? '')) v += (ch?.power ?? 0) + (ch?.toughness ?? 0);
    if (/\bLand\b/.test(frontType(def?.typeLine))) v = 0.5;
    if (c.isToken) v *= 0.6;
    if (c.commander) v += 8;
    return v;
  }

  // ── Mana: the phone's pay step (useRulesEngine.manaSources / castOrActivate) ──

  manaSources(view: TableState, exclude?: string): ManaSource[] {
    const s = snap(view)!;
    const ev = this.ev(view);
    const chars = charsFor(ev, this.behaviourOf);
    const out: ManaSource[] = [];
    for (const iid of view.players.flatMap((p) => p.zones.battlefield)) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat || c.tapped || iid === exclude) continue;
      if (summoningSick(ev, chars, iid)) continue;
      // 708.2: a face-down permanent has none of its card's abilities (the simulated player doesn't tap it for mana).
      if (c.faceDown) continue;
      // What it has now, as the phone's pay sheet: a land made a Forest lost its own ability (305.7), a granted one counts.
      const b = withGrantedAbilities(ev, this.behaviourOf, iid, this.behaviourOf(c.copyOf ?? c.defId));
      (b?.faces[c.faceIndex]?.abilities ?? []).forEach((a, index) => {
        if (a.kind !== 'activated' || !a.isManaAbility || !a.costs.some((x) => x.kind === 'tap')) return;
        if (a.costs.some((x) => x.kind !== 'tap' && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'))) return;
        if (out.some((o) => o.iid === iid)) return;
        // 602.5b, as the phone's pay sheet: not a source while its "activate only if" doesn't hold.
        if (activationProblem(ev, this.behaviourOf, this.seat, iid, c.faceIndex, index, a, b?.name)) return;
        // Counted now (Elvish Archdruid: one {G} per Elf), like the phone's pay sheet.
        const makes = abilityMana(ev, this.behaviourOf, this.seat, iid, a.effects);
        if (!makes || !poolTotal(makes)) return;
        const tl = view.defs[c.defId]?.typeLine ?? '';
        const options = yieldColours(manaYields(ev, this.behaviourOf, this.seat, iid, a.effects));
        out.push({ iid, index, makes, ...(options.length ? { options } : {}), rank: /\bLand\b/.test(tl) ? 0 : c.isToken || a.costs.some((x) => x.kind === 'sacrifice') ? 2 : 1 });
      });
    }
    void s;
    return out;
  }

  /** The payment for casting `iid` (sources to tap), null when it can't be paid, 'none' when nothing is to pay. */
  payFor(view: TableState, iid: string, x = 0): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snap(view)!;
    const sc = spellCost(this.ev(view), this.behaviourOf, this.seat, iid, x);
    if (!sc) return 'none';
    if (!costTotal(sc.parts)) return 'none';
    if (payFromPool(s.pool?.[String(this.seat)], sc.parts)) return 'none';
    const got = suggestSources(s.pool?.[String(this.seat)], sc.parts, this.manaSources(view));
    return got ? { sources: got.map((g) => ({ iid: g.iid, index: g.index })) } : null;
  }

  payForAbility(view: TableState, iid: string, mana: string, x = 0): { sources: { iid: string; index: number }[] } | 'none' | null {
    const s = snap(view)!;
    const parts = parseCost(mana, x);
    if (!costTotal(parts) || payFromPool(s.pool?.[String(this.seat)], parts)) return 'none';
    const got = suggestSources(s.pool?.[String(this.seat)], parts, this.manaSources(view, iid));
    return got ? { sources: got.map((g) => ({ iid: g.iid, index: g.index })) } : null;
  }

  // ── Deciding ──

  /** The next action for this seat, or null when it has nothing to do (no priority, no question). */
  decide(view: TableState): RulesAction | null {
    const s = snap(view);
    if (!s) return null;
    if (view.turn !== this.refusedTurn) { this.refused.clear(); this.activated.clear(); this.triedInCombat.clear(); this.combatAim = []; this.refusedTurn = view.turn; }
    if (s.pending) {
      if (s.pending.seat !== this.seat) return null;
      const q = s.private[String(this.seat)]?.question;
      if (!q) { this.lastWhy = 'asked, but my phone shows no question (cancel)'; return { kind: 'cancel', seat: this.seat }; }
      return { kind: 'answer', seat: this.seat, answer: this.answer(view, q, s) };
    }
    if (s.stack.priority !== this.seat) return null;
    const act = this.withPriority(view, s);
    if (act) return act;
    this.lastWhy = 'nothing worth doing: pass';
    return { kind: 'pass', seat: this.seat };
  }

  private withPriority(view: TableState, s: RulesSnapshot): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const chars = charsFor(ev, this.behaviourOf);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const mine = view.activeSeat === this.seat;
    const main = view.step === 'main1' || view.step === 'main2';
    const empty = !s.stack.items.length;
    const top = s.stack.items[s.stack.items.length - 1];

    // Responses: an opponent's spell or ability on the stack.
    if (top && top.controller !== this.seat) {
      const r = this.respond(view, s, top, chars);
      if (r) return r;
      return null;
    }
    if (!empty) return null; // my own item: let it resolve

    if (mine && main) {
      // 1. The land drop.
      if (landsLeft(ev, this.behaviourOf, this.seat) > 0) {
        const lands = me.zones.hand.filter((iid) => /\bLand\b/.test(frontType(view.defs[view.cards[iid]?.defId]?.typeLine)) && !this.refused.has(`land:${iid}`));
        if (lands.length) {
          // Prefer a land that makes a colour we don't make yet.
          const have = new Set(this.manaSources(view).flatMap((m) => Object.keys(m.makes)));
          const pick = lands.find((l) => (this.bOf(view, l)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility && Object.keys(manaFromEffects(a.effects) ?? {}).some((k) => !have.has(k)))) ?? lands[0];
          this.lastWhy = `land drop: ${this.name_(view, pick)}`;
          return { kind: 'play_land', seat: this.seat, iid: pick };
        }
      }
      // 1b. A land or exiled card an effect lets me play (305.1 with a permission).
      const granted = this.grantedLand(view, s);
      if (granted) return granted;
      // 2. Equip / sorcery-speed activations in main 1 (before attacks).
      const eq = this.activations(view, s, chars, true);
      if (eq) return eq;
      // 2b. Abilities of lands, artifacts, enchantments and planeswalkers (fetch lands first: mana before spells).
      const early = this.activations(view, s, chars, false, 'noncreature');
      if (early) return early;
      // 3. Casting: the most expensive thing we can pay for that makes sense now.
      const cast = this.bestCast(view, s, chars);
      if (cast) return cast;
      // 4. Creatures' abilities, in main 2 only (keep creatures for combat).
      if (view.step === 'main2') {
        const other = this.activations(view, s, chars, false);
        if (other) return other;
      }
      return null;
    }
    // Combat, with priority and an empty stack: a trick on my creature in combat, or removal on what attacks me.
    if (view.step === 'declare_attackers' || view.step === 'declare_blockers') {
      const r = this.combatPlay(view, s, chars);
      if (r) return r;
    }
    // Opponent's end step: instant-speed removal or draw, a creature with flash, an ability held until now.
    if (!mine && view.step === 'end') {
      const r = this.instantAtEnd(view, s, chars);
      if (r) return r;
      const a = this.activations(view, s, chars, false, 'instant');
      if (a) return a;
    }
    void timing;
    return null;
  }

  /** Effects of a card's spell ability (face 0). */
  private spellEffects(view: TableState, iid: string): Effect[] {
    const b = this.bOf(view, iid);
    const sp = b?.faces[0]?.abilities.find((a) => a.kind === 'spell');
    return sp && sp.kind === 'spell' ? sp.effects : [];
  }

  private kinds(effects: Effect[]): string[] {
    const out: string[] = [];
    const walk = (e: unknown) => {
      if (!e || typeof e !== 'object') return;
      if (Array.isArray(e)) { e.forEach(walk); return; }
      const k = (e as { kind?: unknown }).kind;
      if (typeof k === 'string') out.push(k);
      for (const v of Object.values(e as object)) if (v && typeof v === 'object') walk(v);
    };
    walk(effects);
    return out;
  }

  private isWipe(effects: Effect[]): boolean {
    return /"quantifier":"(all|each)"/.test(JSON.stringify(effects)) && this.kinds(effects).some((k) => k === 'destroy' || k === 'exile' || k === 'damage' || k === 'bounce');
  }

  private opponentsCreatures(view: TableState, chars: CharsOf) {
    return view.players.filter((p) => p.seat !== this.seat && !p.lost).flatMap((p) => p.zones.battlefield).filter((iid) => /\bCreature\b/.test(chars(iid)?.typeLine ?? ''));
  }

  private myCreatures(view: TableState, chars: CharsOf) {
    return view.players[this.seat].zones.battlefield.filter((iid) => view.cards[iid]?.controller === this.seat && /\bCreature\b/.test(chars(iid)?.typeLine ?? ''));
  }

  private bestCast(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const cands: { iid: string; score: number; why: string; x?: number; alt?: { alt: string; mana: string; label: string } }[] = [];
    const landCount = me.zones.battlefield.filter((i) => /\bLand\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine))).length;
    // Cards an effect lets me cast from exile or a library top ("you may play it this turn"), and my graveyard's flashback / escape cards.
    const grantedIids = (s.overlay.mayPlay ?? []).filter((m) => m.seat === this.seat).flatMap((m) => m.iids).filter((i) => view.cards[i] && !isPlaceholder(i));
    const yard = me.zones.graveyard.filter((i) => this.altsOf(view, i).some((a) => FROM_YARD.has(a.alt)));
    for (const iid of [...me.zones.hand, ...me.zones.command, ...grantedIids, ...yard]) {
      const c = view.cards[iid];
      const def = c && view.defs[c.defId];
      if (!def || /\bLand\b/.test(frontType(def.typeLine)) || this.refused.has(`cast:${iid}`)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      // An alternative cost (118.9): the only way from a graveyard; from the hand, now and then (overload, dash, a free cast).
      const alts = this.altsOf(view, iid).filter((a) => !a.costs.length || a.costs.every((x) => ['tap_other', 'pay_life', 'sacrifice', 'discard', 'exile'].includes(x.kind)));
      const inYard = yard.includes(iid);
      const altPick = inYard ? alts.find((a) => FROM_YARD.has(a.alt)) : alts.length && this.rng() < 0.5 ? alts.find((a) => !FROM_YARD.has(a.alt)) : undefined;
      if (inYard && !altPick) continue;
      const effects = this.spellEffects(view, iid);
      const kinds = this.kinds(effects);
      const permanent = /\b(Creature|Artifact|Enchantment|Planeswalker|Battle)\b/.test(frontType(def.typeLine));
      let score = (def.manaValue ?? 0) + (c.commander ? 3 : 0);
      let why = permanent ? 'develop the board' : 'spell';
      if (!permanent) {
        if (kinds.includes('counter_spell')) continue; // kept for a response
        const theirs = this.opponentsCreatures(view, chars);
        const ours = this.myCreatures(view, chars);
        if (this.isWipe(effects)) {
          if (theirs.length < ours.length + 3) continue;
          score += 5; why = `board wipe: they have ${theirs.length} creatures, I have ${ours.length}`;
        } else if (kinds.some((k) => HARMFUL.has(k) || k === 'fight')) {
          const targetsOpp = view.players.filter((p) => p.seat !== this.seat).some((p) => p.zones.battlefield.some((x) => !/\bLand\b/.test(frontType(view.defs[view.cards[x]?.defId]?.typeLine))));
          if (!targetsOpp) continue;
          if (kinds.includes('fight') && !ours.length) continue;
          why = 'removal on their best permanent';
        } else if (kinds.includes('pump') || kinds.includes('grant')) {
          if (/\bInstant\b/.test(frontType(def.typeLine))) continue; // tricks: kept for combat/responses
          if (!ours.length) continue;
        }
      } else if (/\b(Aura|Equipment)\b/.test(def.typeLine ?? '') && !this.myCreatures(view, chars).length) continue;
      // Mana first while short of it: rocks, dorks and ramp spells before the big thing.
      if (landCount < 6 && (kinds.includes('search') || kinds.includes('add_mana') || (this.bOf(view, iid)?.faces[0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.isManaAbility))) { score += 4; why = `${why}, mana first`; }
      let x: number | undefined;
      if (altPick) {
        if (this.payForAbility(view, iid, altPick.mana === '{0}' ? '' : altPick.mana) === null) continue;
        cands.push({ iid, score: score + this.rng() * 0.5, why: `${why}, ${altPick.label}`, alt: altPick });
        continue;
      }
      if (/\{X\}/.test(def.manaCost ?? '')) {
        x = this.bestX(view, iid);
        if (x < 2) continue;
        score += x;
      } else if (this.payFor(view, iid) === null) continue;
      cands.push({ iid, score: score + this.rng() * 0.5, why, x });
    }
    cands.sort((a, b) => b.score - a.score);
    const best = cands[0];
    if (!best) return null;
    if (best.alt) {
      const pay = this.payForAbility(view, best.iid, best.alt.mana === '{0}' ? '' : best.alt.mana);
      this.lastWhy = `cast ${this.name_(view, best.iid)} (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { alt: best.alt.alt } as never, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    if (best.x !== undefined) {
      // As the phone does: X set on the pay sheet, the sources for that cost tapped as it's cast.
      const pay = this.payFor(view, best.iid, best.x);
      this.pendingX = best.x;
      this.lastWhy = `cast ${this.name_(view, best.iid)} with X=${best.x} (${best.why})`;
      return { kind: 'cast', seat: this.seat, iid: best.iid, info: { x: best.x }, ...(pay && pay !== 'none' ? { pay } : {}) };
    }
    const pay = this.payFor(view, best.iid);
    this.lastWhy = `cast ${this.name_(view, best.iid)} (${best.why})`;
    return { kind: 'cast', seat: this.seat, iid: best.iid, ...(pay && pay !== 'none' ? { pay } : {}) };
  }
  private pendingX = 0;

  private altsOf(view: TableState, iid: string): { alt: string; mana: string; label: string; costs: { kind: string }[] }[] {
    try { return altCosts(this.ev(view), this.behaviourOf, this.seat, iid) as never; } catch { return []; }
  }

  /** A land an effect lets me play from somewhere else (exile, the top of my library), while I have a land drop. */
  private grantedLand(view: TableState, s: RulesSnapshot): RulesAction | null {
    for (const m of s.overlay.mayPlay ?? []) {
      if (m.seat !== this.seat || m.mode !== 'play' || landsLeft(this.ev(view), this.behaviourOf, this.seat) <= 0) continue;
      for (const iid of m.iids) {
        if (!view.cards[iid] || isPlaceholder(iid) || this.refused.has(`land:${iid}`)) continue;
        if (!/\bLand\b/.test(frontType(view.defs[view.cards[iid].defId]?.typeLine))) continue;
        this.lastWhy = `land drop from where an effect lets me play it: ${this.name_(view, iid)}`;
        return { kind: 'play_land', seat: this.seat, iid };
      }
    }
    return null;
  }

  /** In combat with priority: a pump or protection on my creature that fights, or removal on a creature attacking me. */
  private combatPlay(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const combat = s.overlay.combat;
    if (!combat?.attackers.length) return null;
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const attackingMe = combat.attackers.filter((a) => a.defender === this.seat && view.cards[a.iid]);
    const mineFighting = [
      ...combat.attackers.filter((a) => view.cards[a.iid]?.controller === this.seat && a.blocked).map((a) => a.iid),
      ...Object.keys(combat.blockers ?? {}).filter((b) => view.cards[b]?.controller === this.seat),
    ];
    for (const iid of me.zones.hand) {
      const def = view.defs[view.cards[iid]?.defId];
      if (!def || this.refused.has(`cast:${iid}`) || this.triedInCombat.has(iid)) continue;
      if (!/\bInstant\b/.test(frontType(def.typeLine))) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      const kinds = this.kinds(this.spellEffects(view, iid));
      const trick = (kinds.includes('pump') || kinds.includes('grant') || kinds.includes('add_counters')) && !kinds.some((k) => HARMFUL.has(k));
      const removal = kinds.some((k) => k === 'destroy' || k === 'exile' || k === 'damage' || k === 'bounce' || k === 'tap') && !this.isWipe(this.spellEffects(view, iid));
      const use = trick ? view.step === 'declare_blockers' && mineFighting.length > 0 : removal ? attackingMe.length > 0 && view.step === 'declare_attackers' : false;
      if (!use) continue;
      const x = /\{X\}/.test(def.manaCost ?? '') ? this.bestX(view, iid) : undefined;
      const pay = this.payFor(view, iid, x ?? 0);
      if (pay === null) continue;
      if (x !== undefined) this.pendingX = x;
      this.triedInCombat.add(iid);
      this.combatAim = trick ? mineFighting : attackingMe.map((a) => a.iid);
      this.lastWhy = trick ? `combat trick on my creature in the fight: ${this.name_(view, iid)}` : `removal on a creature attacking me: ${this.name_(view, iid)}`;
      return { kind: 'cast', seat: this.seat, iid, ...(x !== undefined ? { info: { x } } : {}), ...(pay !== 'none' ? { pay } : {}) };
    }
    void chars;
    return null;
  }
  private triedInCombat = new Set<string>();
  /** What the combat play just cast is meant for (the target question prefers these). */
  private combatAim: string[] = [];

  /** Mana this seat could make now: untapped sources (not `exclude`) plus the floating pool. */
  private available(view: TableState, exclude?: string): number {
    return this.manaSources(view, exclude).reduce((n, m) => n + poolTotal(m.makes), 0) + poolTotal(snap(view)?.pool?.[String(this.seat)]);
  }

  /** The pay sheet's X stepper: the largest X the untapped sources and the pool pay, colours included. */
  private bestX(view: TableState, iid: string): number {
    const def = view.defs[view.cards[iid]?.defId];
    let x = Math.max(0, this.available(view) - (def?.manaValue ?? 0));
    while (x > 0 && this.payFor(view, iid, x) === null) x--;
    return x;
  }

  /** Activated abilities worth using: equip (sorcery) in main 1; others once a turn in main 2. */
  private activations(view: TableState, s: RulesSnapshot, chars: CharsOf, equipOnly: boolean, only?: 'noncreature' | 'instant'): RulesAction | null {
    const landCount = view.players[this.seat].zones.battlefield.filter((i) => /\bLand\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine))).length;
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const creatures = this.myCreatures(view, chars);
    const inHand = new Set(view.players[this.seat].zones.hand);
    // From the hand too: cycling, channel and the like (in main 2 or at an opponent's end step, half the time).
    const fromHand = !equipOnly && only !== 'noncreature' && this.rng() < 0.5 ? [...inHand] : [];
    for (const iid of [...view.players.flatMap((p) => p.zones.battlefield), ...fromHand]) {
      const c = view.cards[iid];
      if (!c || c.controller !== this.seat) continue;
      const b = this.bOf(view, iid);
      const abilities = b?.faces[c.faceIndex]?.abilities ?? [];
      for (let index = 0; index < abilities.length; index++) {
        const a = abilities[index];
        // An ability works from one zone: the battlefield unless it says otherwise (cycling and channel: the hand).
        if (a.kind === 'activated' && ((a.zone ?? 'battlefield') === 'hand') !== inHand.has(iid)) continue;
        if (a.kind === 'activated' && a.zone && a.zone !== 'hand' && a.zone !== 'battlefield') continue;
        if (a.kind !== 'activated' && inHand.has(iid)) continue;
        // Equip is filed as a keyword ability (702.6); the phone shows only 'activated' rows, so try it the way an engine call would.
        if (equipOnly && a.kind === 'keyword' && a.name.toLowerCase() === 'equip' && creatures.length && !(c.attachedTo && creatures.includes(c.attachedTo))) {
          const key = `act:${iid}:${index}`;
          if (this.activated.has(key) || this.refused.has(key)) continue;
          if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
          const pay = this.payForAbility(view, iid, a.param ?? '');
          if (pay === null) continue;
          this.activated.add(key);
          this.lastWhy = `equip ${this.name_(view, iid)} (keyword ability #${index}, ${a.param ?? ''})`;
          return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex, ...(pay !== 'none' ? { pay } : {}) };
        }
        if (a.kind !== 'activated' || a.isManaAbility) continue;
        const key = `act:${iid}:${index}`;
        if (this.activated.has(key) || this.refused.has(key)) continue;
        const isEquip = this.kinds(a.effects).includes('attach') && /\bEquipment\b/.test(view.defs[c.defId]?.typeLine ?? '');
        if (equipOnly !== isEquip) continue;
        if (isEquip && (!creatures.length || (c.attachedTo && creatures.includes(c.attachedTo)))) continue;
        const isCreature = /\bCreature\b/.test(chars(iid)?.typeLine ?? '');
        if (only === 'noncreature' && isCreature) continue;
        const kindsA = this.kinds(a.effects);
        const selfSac = a.costs.some((x) => x.kind === 'sacrifice' && x.what.quantifier === 'this');
        const isLand = /\bLand\b/.test(frontType(view.defs[c.defId]?.typeLine));
        // A land that sacrifices itself: only to fetch another (Fabled Passage), and while lands are still wanted.
        if (selfSac && isLand && !(kindsA.includes('search') && landCount < 9)) continue;
        // A creature that sacrifices itself, or a cost that gives up something else (sacrifice, discard, exile, life): now and then.
        const steep = a.costs.some((x) => !['mana', 'tap', 'loyalty'].includes(x.kind) && !(x.kind === 'sacrifice' && x.what.quantifier === 'this'));
        if ((steep || (selfSac && isCreature)) && this.rng() > 0.35) continue;
        // Costs the engine doesn't model for a phone (tap other creatures and the like) are left to the question it asks; unknown kinds are skipped.
        if (a.costs.some((x) => !['mana', 'tap', 'loyalty', 'sacrifice', 'discard', 'pay_life', 'exile', 'remove_counters', 'tap_other'].includes(x.kind))) continue;
        // Explore and the like need a creature of mine.
        if (kindsA.includes('explore') && !creatures.length) continue;
        if (a.costs.some((x) => x.kind === 'pay_life' && typeof x.amount === 'number' && x.amount >= view.players[this.seat].life - 5)) continue;
        // At an opponent's end step: only what does something then (not a sorcery-speed pump of my own team).
        if (only === 'instant' && !(kindsA.some((k) => HARMFUL.has(k)) || kindsA.includes('draw') || kindsA.includes('create_token') || kindsA.includes('add_counters') || kindsA.includes('scry'))) continue;
        if (a.costs.some((x) => x.kind === 'tap') && (c.tapped || summoningSick(ev, chars, iid))) continue;
        if (a.costs.some((x) => x.kind === 'loyalty' && typeof x.amount === 'number' && x.amount < 0 && (c.counters.loyalty ?? 0) + x.amount < 0)) continue;
        if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'activate', index, face: c.faceIndex })) continue;
        const kinds = this.kinds(a.effects);
        if (kinds.some((k) => HARMFUL.has(k)) && !this.opponentsCreatures(view, chars).length && !kinds.includes('damage')) continue;
        const mana = a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('');
        // As the phone's pay sheet does: X set first (the largest the sources pay, at least 1), then its sources.
        let x: number | undefined;
        if (/\{X\}/.test(mana)) {
          x = Math.max(1, this.available(view, iid) - (parseCost(mana).generic + Object.values(parseCost(mana).colored).reduce((n, v) => n + (v ?? 0), 0)));
          while (x > 1 && this.payForAbility(view, iid, mana, x) === null) x--;
        }
        const pay = this.payForAbility(view, iid, mana, x ?? 0);
        if (pay === null) continue;
        this.activated.add(key);
        if (x !== undefined) this.pendingX = x;
        this.lastWhy = `activate ${this.name_(view, iid)} ability #${index}${isEquip ? ' (equip)' : ''}${x !== undefined ? ` with X=${x}` : ''}`;
        return { kind: 'activate', seat: this.seat, iid, index, face: c.faceIndex, ...(x !== undefined ? { x } : {}), ...(pay !== 'none' ? { pay } : {}) };
      }
    }
    return null;
  }

  /** Respond to an opponent's item: counter it, or protect what it aims at. */
  private respond(view: TableState, s: RulesSnapshot, top: StackItem, chars: CharsOf): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    const aimsAtMe = Object.values(top.targets ?? {}).flat().some((t) => ('iid' in t && view.cards[t.iid]?.controller === this.seat) || ('seat' in t && t.seat === this.seat));
    const topEffects = top.effects ?? [];
    const threatening = top.kind === 'spell' && ((() => {
      const iid = top.source.iid;
      const def = iid ? view.defs[view.cards[iid]?.defId] : undefined;
      return (def?.manaValue ?? 0) >= 5 || this.isWipe(topEffects) || aimsAtMe;
    })());
    for (const iid of me.zones.hand) {
      if (this.refused.has(`cast:${iid}`)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      const kinds = this.kinds(this.spellEffects(view, iid));
      const counter = kinds.includes('counter_spell');
      const protect = aimsAtMe && (kinds.includes('grant') || kinds.includes('phase_out') || kinds.includes('change_targets')) && !kinds.some((k) => HARMFUL.has(k));
      if (!(counter && (threatening || top.kind !== 'spell' && aimsAtMe)) && !protect) continue;
      // An X spell (Tyvar's Stand {X}{G}): X chosen first, as on the pay sheet, then the sources for that cost.
      const x = /\{X\}/.test(view.defs[view.cards[iid]?.defId]?.manaCost ?? '') ? this.bestX(view, iid) : undefined;
      const pay = this.payFor(view, iid, x ?? 0);
      if (pay === null) continue;
      if (x !== undefined) this.pendingX = x;
      this.lastWhy = `respond to ${top.source.name}: ${counter ? 'counter it' : 'protect my permanent'} with ${this.name_(view, iid)}${x !== undefined ? ` (X=${x})` : ''}`;
      return { kind: 'cast', seat: this.seat, iid, ...(x !== undefined ? { info: { x } } : {}), ...(pay !== 'none' ? { pay } : {}) };
    }
    void chars;
    return null;
  }

  private instantAtEnd(view: TableState, s: RulesSnapshot, chars: CharsOf): RulesAction | null {
    const me = view.players[this.seat];
    const ev = this.ev(view);
    const timing = { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain };
    for (const iid of me.zones.hand) {
      const def = view.defs[view.cards[iid]?.defId];
      if (!def || !/\bInstant\b/.test(frontType(def.typeLine)) || this.refused.has(`cast:${iid}`)) continue;
      if (timingProblem(ev, timing, this.behaviourOf, this.seat, iid, { kind: 'cast' })) continue;
      const kinds = this.kinds(this.spellEffects(view, iid));
      if (kinds.includes('counter_spell') || kinds.includes('pump') || kinds.includes('grant')) continue;
      const removal = kinds.some((k) => k === 'destroy' || k === 'exile' || k === 'damage');
      if (removal && !this.opponentsCreatures(view, chars).length) continue;
      if (!removal && !kinds.includes('draw')) continue;
      const pay = this.payFor(view, iid);
      if (pay === null) continue;
      this.lastWhy = `end of opponent's turn: ${this.name_(view, iid)}`;
      return { kind: 'cast', seat: this.seat, iid, ...(pay !== 'none' ? { pay } : {}) };
    }
    return null;
  }

  // ── Answering ──

  private itemOf(s: RulesSnapshot, id: string): StackItem | undefined {
    return s.stack.items.find((i) => i.id === id);
  }

  /** Is the slot being asked harmful to what it targets (removal) or helpful (a pump, an aura)? */
  private slotHarmful(s: RulesSnapshot): boolean | null {
    const p = s.pending;
    if (!p || p.kind !== 'targets') return null;
    const item = this.itemOf(s, p.itemId);
    if (!item) return null;
    const slot = targetSlots(item.effects).find((x) => x.slot === p.slot);
    const e = slot ? item.effects[slot.effectIndex] : undefined;
    if (!e) return null;
    if (e.kind === 'fight') return slot!.slot.endsWith('b') || JSON.stringify(e.b).includes('target') && !JSON.stringify(e.a).includes('target');
    if (e.kind === 'pump') { const pw = (e as { power?: unknown }).power; return typeof pw === 'number' ? pw < 0 : false; }
    if (e.kind === 'attach' || e.kind === 'grant' || e.kind === 'add_counters' || e.kind === 'untap' || e.kind === 'regenerate' || e.kind === 'return_from_graveyard') return false;
    return HARMFUL.has(e.kind) || (e.kind as string) === 'fight';
  }

  answer(view: TableState, q: Question, s: RulesSnapshot): Answer {
    const ev = this.ev(view);
    const chars = charsFor(ev, this.behaviourOf);
    const me = view.players[this.seat];
    const val = (iid: string) => this.value(view, chars, iid);
    const ctl = (iid: string) => view.cards[iid]?.controller;
    const text = q.text;
    const set = (w: string) => { this.lastWhy = w; };
    switch (q.kind) {
      case 'may': {
        // The commander goes back to the command zone; other "you may": mostly yes, now and then no.
        const no = !/command zone/i.test(text) && this.rng() < 0.12;
        set(no ? 'no (declined this time)' : 'yes');
        return !no;
      }
      case 'pay': {
        const life = /life/i.test(q.costs);
        // Mana asked while something resolves: pay when the untapped sources and the pool cover it.
        const mana = (q.costs.match(/\{[^}]+\}/g) ?? []).join('');
        const afford = !mana || (() => { try { return this.payForAbility(view, '', mana) !== null; } catch { return false; } })();
        const ok = life ? me.life > 14 : afford;
        set(`${ok ? 'pay' : "don't pay"} ${q.costs}`);
        return ok;
      }
      case 'number': {
        const x = /choose X/i.test(text) ? this.pendingX : 1;
        set(`X = ${x}`);
        return x;
      }
      case 'roll': { const r = 1 + Math.floor(this.rng() * q.sides); set(`rolled ${r}`); return r; }
      case 'choose_modes': {
        // Modes that can be done, in a random order; one more than the minimum now and then.
        const open = q.options.map((_, i) => String(i)).filter((i) => !q.unavailable?.[i]);
        for (let i = open.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [open[i], open[j]] = [open[j], open[i]]; }
        const n = Math.min(open.length, Math.max(q.min, 1) + (q.max > Math.max(q.min, 1) && this.rng() < 0.5 ? 1 : 0));
        const pick = open.slice(0, n).sort();
        set(`modes: ${pick.map((i) => q.options[Number(i)]).join(' + ') || 'none'}`);
        return pick;
      }
      case 'order_items': set('as offered'); return q.items.map((i) => i.id);
      case 'divide': {
        // Trample: lethal to blockers, the rest past them; else the preset.
        set('the engine\'s division');
        return q.preset;
      }
      case 'order_library': {
        const lands = me.zones.battlefield.filter((i) => /\bLand\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine))).length;
        const keep = q.cards.filter((iid) => { const land = /\bLand\b/.test(frontType(view.defs[view.cards[iid]?.defId]?.typeLine)); return lands < 6 ? true : !land; });
        set(`keep ${keep.length} on top`);
        return { top: keep, away: q.cards.filter((c) => !keep.includes(c)) };
      }
      case 'dig': {
        const top = [...q.fit].sort((a, b) => val(b) - val(a)).slice(0, q.max);
        set(`take ${top.map((t) => this.name_(view, t)).join(', ') || 'nothing'}`);
        return { top, away: q.cards.filter((c) => !top.includes(c)) };
      }
      case 'search': {
        const isLand = (i: string) => /\bLand\b/.test(frontType(view.defs[view.cards[i]?.defId]?.typeLine));
        const lands = me.zones.battlefield.filter(isLand).length;
        // Short of lands: a land; else the best card (a basic over nothing).
        const ranked = [...q.among, ...q.unsure].sort((a, b) => (lands < 5 ? Number(isLand(b)) - Number(isLand(a)) : 0) || (view.defs[view.cards[b]?.defId]?.manaValue ?? 0) - (view.defs[view.cards[a]?.defId]?.manaValue ?? 0));
        const pick = ranked.slice(0, q.max);
        set(`find ${pick.map((t) => this.name_(view, t)).join(', ') || 'nothing'}`);
        return pick;
      }
      case 'choose_option': return this.option(view, q, s, chars);
      case 'choose_objects': {
        // Players ("target which player?").
        if (!q.among.length) { set('nothing to choose'); return []; }
        if (q.among.every((a) => /^p\d+$/.test(a))) {
          const helpful = /draw|gain|create/i.test(this.cardTextOfPending(view, s));
          const opps = q.among.filter((a) => a !== `p${this.seat}`);
          const pick = helpful && q.among.includes(`p${this.seat}`) ? `p${this.seat}` : [...opps].sort((a, b) => view.players[Number(a.slice(1))].life - view.players[Number(b.slice(1))].life)[0] ?? q.among[0];
          set(`player ${view.players[Number(pick.slice(1))]?.name}`);
          return [pick];
        }
        if (/attack .*with which creatures/i.test(text)) return this.attackers(view, q, chars);
        if (/block with which creatures/i.test(text)) return this.blockers(view, q, s, chars);
        const harmful = this.slotHarmful(s);
        if (harmful !== null) {
          const theirs = q.among.filter((i) => ctl(i) !== this.seat);
          const ours = q.among.filter((i) => ctl(i) === this.seat);
          const pool = harmful ? (theirs.length ? theirs : ours) : (ours.length ? ours : theirs);
          const aim = this.combatAim.filter((i) => pool.includes(i));
          const sorted = [...(aim.length ? aim : pool)].sort((a, b) => val(b) - val(a));
          // "Up to two / three targets": as many as are worth it.
          const n = Math.max(q.min, Math.min(q.max, harmful ? 3 : 1, sorted.length));
          const pick = harmful && !theirs.length && q.min === 0 ? [] : sorted.slice(0, n);
          set(`target ${pick.map((p) => `${this.name_(view, p)}${ctl(p) === this.seat ? ' (mine)' : ` (${view.players[ctl(p)!]?.name}'s)`}`).join(', ') || 'none'} — ${harmful ? 'removal' : 'help'}`);
          return pick;
        }
        // Costs and "you choose" lists: give up the least, take the most.
        const losing = /sacrifice|discard|exile|destroy|put .* bottom|return .* to .* hand/i.test(text);
        const sorted = [...q.among].sort((a, b) => (losing ? val(a) - val(b) : val(b) - val(a)));
        const n = losing ? q.min : Math.max(q.min, q.max === Infinity ? q.among.length : Math.min(q.max, q.among.length));
        const pick = sorted.slice(0, n);
        set(`${losing ? 'give up' : 'choose'} ${pick.map((p) => this.name_(view, p)).join(', ') || 'none'}`);
        return pick;
      }
    }
  }

  private cardTextOfPending(view: TableState, s: RulesSnapshot): string {
    const p = s.pending;
    const iid = p?.kind === 'replay' && 'iid' in p.action ? (p.action as { iid: string }).iid : undefined;
    const b = iid ? this.bOf(view, iid) : null;
    return b ? JSON.stringify(b.faces[0]?.abilities ?? []) : (p?.text ?? '');
  }

  private option(view: TableState, q: Extract<Question, { kind: 'choose_option' }>, s: RulesSnapshot, chars: CharsOf): Answer {
    const text = q.text;
    // Attack whom: the weakest-defended opponent with the lowest life.
    if (/attack whom|attacks whom/i.test(text)) {
      // Several attackers and several opponents: now and then send them at different players.
      const splitAt = q.options.findIndex((o) => /Split/.test(o));
      if (splitAt >= 0 && this.rng() < 0.3) { this.lastWhy = 'split the attackers between opponents'; return splitAt; }
      const opts = q.options.map((o, i) => ({ o, i })).filter((x) => !/Split/.test(x.o));
      const seatOf = (label: string) => view.players.find((p) => label.endsWith(p.name))?.seat;
      const scored = opts.map((x) => {
        const seat = seatOf(x.o);
        const p = seat !== undefined ? view.players[seat] : null;
        const blockers = p ? p.zones.battlefield.filter((i) => view.cards[i]?.controller === p.seat && !view.cards[i].tapped && /\bCreature\b/.test(chars(i)?.typeLine ?? '')).length : 9;
        return { ...x, score: (p?.life ?? 99) + blockers * 4 + this.rng() * 6 };
      }).sort((a, b) => a.score - b.score);
      const pick = scored[0]?.i ?? 0;
      this.lastWhy = `attack ${q.options[pick]}`;
      return pick;
    }
    if (/blocks which attacker/i.test(text)) {
      const blocker = [...this.plannedBlocks.keys()].find((b) => text.includes(this.name_(view, b)));
      const want = blocker ? this.plannedBlocks.get(blocker) : undefined;
      const wantName = want ? this.name_(view, want) : '';
      const k = Math.max(0, q.options.findIndex((o) => wantName && o.startsWith(wantName)));
      if (blocker) this.plannedBlocks.delete(blocker);
      this.lastWhy = `block ${q.options[k]}`;
      return k;
    }
    // A colour: the one most of my cards are.
    const COLOURS: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
    if (q.options.length >= 2 && q.options.every((o) => COLOURS[o.toLowerCase()])) {
      const mine = [...view.players[this.seat].zones.hand, ...view.players[this.seat].zones.battlefield].flatMap((i) => view.defs[view.cards[i]?.defId]?.colors ?? []);
      const k = q.options.map((o, i) => ({ i, n: mine.filter((c) => c === COLOURS[o.toLowerCase()]).length })).sort((a, b) => b.n - a.n)[0].i;
      this.lastWhy = `colour ${q.options[k]} (most of my cards)`;
      return k;
    }
    // A creature type: the one most of my creatures share.
    if (/creature type/i.test(text)) {
      const types = this.myCreatures(view, chars).flatMap((i) => (chars(i)?.typeLine ?? '').split(' — ')[1]?.split(' ') ?? []);
      const k = q.options.map((o, i) => ({ i, n: types.filter((t) => t === o).length })).sort((a, b) => b.n - a.n)[0];
      if (k && k.n > 0) { this.lastWhy = `creature type ${q.options[k.i]} (most of my creatures)`; return k.i; }
    }
    // Anything else: the first option mostly, another now and then (so every branch gets played).
    const k = q.options.length > 1 && this.rng() < 0.3 ? 1 + Math.floor(this.rng() * (q.options.length - 1)) : 0;
    this.lastWhy = `option "${q.options[k]}"`;
    void s;
    return k;
  }

  private attackers(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, chars: CharsOf): string[] {
    const me = view.players[this.seat];
    // Keep one blocker home when low on life.
    // Not the small creatures that tap for mana or for an ability (they do more at home).
    const utility = (iid: string) => (chars(iid)?.power ?? 0) <= 1 && (this.bOf(view, iid)?.faces[view.cards[iid]?.faceIndex ?? 0]?.abilities ?? []).some((a) => a.kind === 'activated' && a.costs.some((x) => x.kind === 'tap'));
    const pick = q.among.filter((iid) => (chars(iid)?.power ?? 0) > 0 && !utility(iid))
      .sort((a, b) => (chars(b)?.power ?? 0) - (chars(a)?.power ?? 0));
    const out = me.life < 15 && pick.length > 1 ? pick.slice(0, pick.length - 1) : pick;
    this.lastWhy = `attack with ${out.map((i) => `${this.name_(view, i)} ${chars(i)?.power}/${chars(i)?.toughness}`).join(', ') || 'nobody'}`;
    return out;
  }

  private blockers(view: TableState, q: Extract<Question, { kind: 'choose_objects' }>, s: RulesSnapshot, chars: CharsOf): string[] {
    const combat = s.overlay.combat;
    const me = view.players[this.seat];
    const attackers = (combat?.attackers ?? []).filter((a) => a.defender === this.seat).map((a) => a.iid);
    const incoming = attackers.reduce((n, a) => n + (chars(a)?.power ?? 0), 0);
    const free = new Set(q.among);
    const plan = new Map<string, string>();
    const P = (i: string) => chars(i)?.power ?? 0;
    const T = (i: string) => chars(i)?.toughness ?? 0;
    const kw = (i: string, k: string) => chars(i)?.keywords.includes(k) ?? false;
    let left = incoming;
    for (const a of [...attackers].sort((x, y) => P(y) - P(x))) {
      const options = [...free].sort((x, y) => this.value(view, chars, x) - this.value(view, chars, y));
      const survive = options.find((b) => T(b) > P(a) && !kw(a, 'deathtouch'));
      const kill = options.find((b) => (P(b) >= T(a) || kw(b, 'deathtouch')) && this.value(view, chars, b) <= this.value(view, chars, a));
      const canBlock = (b: string) => !(kw(a, 'flying') && !kw(b, 'flying') && !kw(b, 'reach'));
      const able = options.filter(canBlock);
      // Two blockers that kill it together (and menace needs two anyway): the attacker divides its damage.
      const pair = able.length >= 2 && (kw(a, 'menace') || !(survive ?? kill)) ? (() => {
        for (let i = 0; i < able.length; i++) for (let j = i + 1; j < able.length; j++) {
          if (P(able[i]) + P(able[j]) >= T(a) && this.value(view, chars, able[i]) + this.value(view, chars, able[j]) <= this.value(view, chars, a) * 2 + 2) return [able[i], able[j]];
        }
        return null;
      })() : null;
      if (pair) {
        for (const b of pair) { plan.set(b, a); free.delete(b); }
        if (!kw(a, 'trample')) left -= P(a);
        continue;
      }
      if (kw(a, 'menace')) continue;
      const chump = me.life - left <= 8 ? able[0] : undefined;
      const b = [survive, kill, chump].find((x) => x && canBlock(x));
      if (!b) continue;
      plan.set(b, a);
      free.delete(b);
      if (!kw(a, 'trample')) left -= P(a);
    }
    this.plannedBlocks = plan;
    this.lastWhy = plan.size ? `block: ${[...plan].map(([b, a]) => `${this.name_(view, b)} → ${this.name_(view, a)}`).join(', ')} (incoming ${incoming}, life ${me.life})` : `no blocks (incoming ${incoming}, life ${me.life})`;
    return [...plan.keys()];
  }
}
