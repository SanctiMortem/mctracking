/**
 * Judge simulation: the floor judge that never blinks. Mechanical checks run after every step
 * on the full table (the judges see everything): hidden information in each seat's view and log
 * lines, state-based actions left undone, turn-based actions, land drops, summoning sickness,
 * mana that was never paid, and the replay rebuilding the same table. What it flags goes into the
 * game record for the human-style judges to rule on; it decides nothing by itself.
 */
import { playerCant } from '../../engine/restrictions';
import { apply, replay } from '@/game/core';
import type { LogEntry, TableEngine } from '@/game/engine';
import type { SeatId, TableEvent, TableState, ZoneId } from '@/game/types';
import { isPlaceholder, viewFor } from '@/game/view';
import { charsFor } from '@/rules/engine/characteristics';
import { canAct } from '@/rules/engine/autopass';
import { landsLeft, timingProblem } from '@/rules/engine/timing';
import type { RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';

export interface Flag {
  seq: number;
  turn: number;
  step?: string;
  check: string;
  text: string;
}

const snapOf = (t: TableState) => {
  const r = t.rules as unknown as RulesSnapshot | undefined;
  return r && r.v === 1 ? r : null;
};

const HIDDEN: ZoneId[] = ['hand', 'library'];

export class Referee {
  flags: Flag[] = [];
  /** Card ids revealed to everyone at some point (701.20), and so no longer secret by name. */
  private revealed = new Set<string>();
  /**
   * `owner:name` of cards everyone has seen (revealed, or public before going to a hand or library).
   * A card gets a new id when it enters a hidden zone at a shared table, so the id alone loses track:
   * a card revealed by cascade and put on the bottom is still known by name.
   */
  private revealedNames = new Set<string>();
  private landsThisTurn = new Map<SeatId, number>();
  private turnSeen = -1;
  private drewThisTurn = new Set<SeatId>();
  /** The draw step happened this turn (614.10: a skipped one never does, and no draw is owed). */
  private drawStepSeen = false;
  /** Permanents the untap step rightly left tapped (exerted, stunned). */
  private keptTapped = new Set<string>();
  private handAtTurnStart = new Map<SeatId, number>();
  /** Names shown to everyone this turn (cascade, discover, explore): saying them is no leak even if another player hides a card of that name. */
  private spokenThisTurn = new Set<string>();
  /** Cards that were face up in a public zone during the step being checked. */
  private publicThisStep = new Set<string>();

  constructor(private readonly engine: TableEngine, private readonly behaviourOf: BehaviourOf) {}

  private flag(state: TableState, check: string, text: string) {
    const f = { seq: state.seq, turn: state.turn, step: state.step, check, text };
    // Crashes are reported once per game; the rest once per turn.
    if (this.flags.some((x) => x.check === f.check && x.text === f.text && (x.turn === f.turn || check === 'phone-crash'))) return;
    this.flags.push(f);
  }

  private nameOf(t: TableState, iid: string) { return t.defs[t.cards[iid]?.defId]?.name ?? iid; }

  /** After a committed step: `before` the table before it, `entries` what it logged. */
  afterStep(before: TableState, entries: LogEntry[]) {
    const after = this.engine.state;
    // Each event against the table as it was just then (a step can run from cleanup to the next main phase).
    let mid = before;
    this.publicThisStep.clear();
    for (const e of entries) {
      const next = apply(mid, e.event);
      this.event(mid, e.event, next);
      // A card that was face up in a public zone at any moment of this step (cascade exiles cards face up,
      // then puts them on the bottom of the library) was seen by everyone: naming it in this step is no leak.
      if (e.event.type === 'move' && (e.event.to === 'exile' || e.event.to === 'graveyard' || e.event.to === 'battlefield')) {
        for (const iid of e.event.iids) if (next.cards[iid] && !next.cards[iid].faceDown) this.publicThisStep.add(iid);
      }
      mid = next;
    }
    this.hiddenInfo(after, entries, before);
    this.sba(after);
    this.councilChecks(before, after, entries);
  }

  /**
   * Classes of mistake the play council's judges found (docs/PLAY_COUNCIL.md) that a machine can see:
   * an option offered and then refused, a land on the stack, a player who left the game still being dealt
   * damage or the game going on with one player left, a permission that outlived its time, raw ids and
   * garbled words on a phone, a leaving player's cards said to go to a library.
   */
  private councilChecks(before: TableState, after: TableState, entries: LogEntry[]) {
    const s = snapOf(after);
    const prior = snapOf(before);
    const asked = s?.pending?.text ?? '';
    const fresh = newNotes(prior?.notes ?? [], s?.notes ?? []);
    // PC-06: the engine refuses what it offered ("Not allowed: …" in the next question; "set the way the rules require").
    if (/^Not allowed: /.test(asked) && asked !== (prior?.pending?.text ?? '')) this.flag(after, 'offered-then-refused', asked.slice(0, 200));
    for (const n of fresh) if (/set the way the rules require/.test(n)) this.flag(after, 'offered-then-refused', n);
    // PC-18: a land is never a spell (305.1).
    for (const i of s?.stack.items ?? []) {
      const def = i.kind === 'spell' && i.source.iid ? after.defs[after.cards[i.source.iid]?.defId] : undefined;
      const front = (def?.faces?.[0]?.typeLine ?? def?.typeLine ?? '').split(' — ')[0];
      if (def && /\bLand\b/.test(front) && !def.faces?.[1]) this.flag(after, 'land-on-stack', `${def.name} is on the stack as a spell (305.1)`);
    }
    // PC-20 / PC-16: a player who left the game (800.4e) and the end of the game (104.2a).
    for (const p of before.players) {
      const q = after.players[p.seat];
      if (p.lost && q && (q.life !== p.life || q.poison !== p.poison || JSON.stringify(q.commanderDamage ?? {}) !== JSON.stringify(p.commanderDamage ?? {}))) this.flag(after, 'departed-player', `${p.name} has left the game and their life, poison or commander damage still changed (800.4e)`);
    }
    if (before.players.length > 1 && before.players.filter((p) => !p.lost).length <= 1 && entries.some((e) => e.event.type === 'step')) this.flag(after, 'game-over', `the game went on to another step with one player left (104.2a)`);
    // PC-07: a permission to play a card that outlived "until end of turn" / "until your next end step" by a full round.
    for (const m of s?.overlay.mayPlay ?? []) {
      if ((m.until === 'end_of_turn' || m.until === 'until_your_next_end_step') && m.turn !== undefined && m.iids.length && after.turn - m.turn > after.players.length) this.flag(after, 'stale-permission', `${after.players[m.seat]?.name} may still play ${m.iids.map((i) => this.nameOf(after, i)).join(', ')} (${m.until.replace(/_/g, ' ')}, granted on turn ${m.turn}) (611.2b)`);
    }
    // PC-12/13/14: what a phone is told.
    const lostNow = after.players.some((p) => p.lost && !before.players[p.seat]?.lost);
    const words = [asked, ...fresh, ...entries.flatMap((e) => Object.values(e.text))];
    for (const w of new Set(words)) {
      if (!w) continue;
      if (/\bc\d{2,}\b/.test(w) || /\(players are p0/.test(w)) this.flag(after, 'raw-id', w.slice(0, 160));
      if (/\bone an? \w|\b(a|an) (a|an) \w|is it true that/i.test(w)) this.flag(after, 'garbled-words', w.slice(0, 160));
      if (lostNow && /on the bottom of the library/.test(w)) this.flag(after, 'left-game-words', `a player lost and the log says: ${w.slice(0, 120)} (800.4a)`);
    }
  }

  private event(before: TableState, e: TableEvent, after: TableState) {
    if (after.turn !== this.turnSeen) {
      this.turnSeen = after.turn;
      this.landsThisTurn.clear();
      this.spokenThisTurn.clear();
      this.drewThisTurn.clear();
      this.drawStepSeen = false;
      for (const p of after.players) this.handAtTurnStart.set(p.seat, p.zones.hand.length);
    }
    if (e.type === 'reveal') e.iids.forEach((i) => { this.revealed.add(i); if (before.cards[i]) this.revealedNames.add(`${before.cards[i].owner}:${this.nameOf(before, i)}`); });
    // A card everyone saw face up in a public zone (exiled by cascade, a permanent bounced) and that then went
    // to a hand or library: its name is public knowledge, so naming it afterwards is no leak (only where it sits is hidden).
    if (e.type === 'move' && (e.to === 'library' || e.to === 'hand')) {
      const wasPublic = new Set(before.players.flatMap((p) => [...p.zones.battlefield, ...p.zones.exile, ...p.zones.graveyard, ...p.zones.command]));
      for (const iid of e.iids) if (wasPublic.has(iid) && !before.cards[iid]?.faceDown) { this.revealed.add(iid); this.revealedNames.add(`${before.cards[iid].owner}:${this.nameOf(before, iid)}`); }
    }
    // 701.20a: a card found and revealed is named to everyone; so its name says nothing about the other copies still hidden, in any library.
    if (e.type === 'search_library' && e.reveal) e.found.forEach((f) => { this.revealed.add(f.iid); if (before.cards[f.iid]) { this.revealedNames.add(`${before.cards[f.iid].owner}:${this.nameOf(before, f.iid)}`); this.spokenThisTurn.add(this.nameOf(before, f.iid)); } });
    if (e.type === 'move' && e.played) {
      const n = (this.landsThisTurn.get(e.seat) ?? 0) + 1;
      this.landsThisTurn.set(e.seat, n);
      // 305.2: one land a turn, plus what "you may play an additional land" effects allow (the engine's own count, before this play).
      const snapBefore = before.rules as unknown as RulesSnapshot | undefined;
      const allowed = snapBefore ? landsLeft({ table: before, overlay: snapBefore.overlay }, this.behaviourOf, e.seat) >= 1 : n <= 1;
      if (n > 1 && !allowed) this.flag(after, 'land-drop', `${after.players[e.seat].name} played land #${n} this turn (305.2): ${e.iids.map((i) => this.nameOf(before, i)).join(', ')}`);
      if (e.seat !== after.activeSeat) this.flag(after, 'land-drop', `${after.players[e.seat].name} played a land on another player's turn (305.1)`);
    }
    if (e.type === 'step' && e.step === 'draw') this.drawStepSeen = true;
    if (e.type === 'draw' && after.step === 'draw' && e.seat === after.activeSeat) this.drewThisTurn.add(e.seat);
    if (e.type === 'step' && e.step === 'main1' && after.turn > 0) {
      // 504.1: the active player draws in their draw step (no first-turn skip in multiplayer, 103.8c).
      // 103.8a: in a two-player game the player who goes first skips the draw of their first turn.
      // 614.10: a skipped draw step (Necropotence) never happened: nothing was owed in it.
      if (this.drawStepSeen && !this.drewThisTurn.has(after.activeSeat) && !(after.players.length === 2 && after.turn === 1)) this.flag(after, 'turn-draw', `${after.players[after.activeSeat].name} reached main 1 of turn ${after.turn} without a draw-step draw (504.1, 103.8)`);
    }
    // 701.43a, 122.1d: an exerted permanent, or one with a stun counter, rightly stays tapped through this untap step
    // (the engine takes the exert note or the stun counter off as the step happens).
    if ((e.type === 'choose' && e.key === 'exerted' && e.value === null) || (e.type === 'counter' && e.kind === 'stun' && e.delta < 0)) this.keptTapped.add(e.iid);
    if (e.type === 'step' && e.step === 'upkeep') {
      // 502.3: every permanent of the active player untapped (save "doesn't untap" cards).
      const tapped = after.players.flatMap((p) => p.zones.battlefield).filter((i) => after.cards[i].controller === after.activeSeat && after.cards[i].tapped && !this.keptTapped.has(i));
      this.keptTapped.clear();
      // A permanent on the battlefield that says some permanents don't untap ("creatures with power 3 or greater don't untap
      // during their controllers' untap steps"): which ones is a judge's call, so the flag says so instead of crying wrong.
      const stops = after.players.flatMap((p) => p.zones.battlefield).filter((i) => /\b(doesn't|don't) untap during\b/i.test(after.defs[after.cards[i].defId]?.oracleText ?? '')).map((i) => this.nameOf(after, i));
      if (tapped.length && stops.length) this.flag(after, 'untap-check', `${after.players[after.activeSeat].name}'s upkeep with tapped permanents: ${tapped.map((i) => this.nameOf(after, i)).join(', ')}; a card that stops untapping is out (${[...new Set(stops)].join(', ')}): for a judge to check (502.3)`);
      else if (tapped.length) this.flag(after, 'untap-step', `${after.players[after.activeSeat].name}'s upkeep with tapped permanents: ${tapped.map((i) => this.nameOf(after, i)).join(', ')} (502.3)`);
    }
    if (e.type === 'rules') {
      const s = e.state as unknown as RulesSnapshot | null;
      const prior = snapOf(before);
      const fresh = newNotes(prior?.notes ?? [], s?.notes ?? []);
      for (const n of fresh) {
        if (/pay it by hand|doesn't cover/i.test(n)) this.flag(after, 'mana-unpaid', n);
        // The 104.4b note asks the players to agree on a draw: a judge's call, not something the engine can't do.
        if (/^This may be a loop:/.test(n)) { this.flag(after, 'loop-warning', n); continue; }
        if (/by hand|do it by hand|engine (can't|cannot|doesn't)|not understood|left to the players/i.test(n)) this.flag(after, 'engine-gap', n);
        // A card the engine has no usable behaviour for (no record, a waiting-list card, unread pieces): counted apart.
        if (/the engine doesn't know (this card|part of this card)/i.test(n)) this.flag(after, 'unknown-card', n);
        if (/table changed since you were asked/i.test(n)) this.flag(after, 'replay-mismatch', n);
      }
      // Summoning sickness: an attacker that came under its controller's control this turn, without haste.
      const combat = s?.overlay.combat;
      const priorCombat = prior?.overlay.combat;
      if (combat && combat.attackers.length && !(priorCombat?.attackers.length)) {
        const view = { table: after, overlay: s!.overlay };
        const chars = charsFor(view, this.behaviourOf);
        for (const a of combat.attackers) {
          const entered = s!.overlay.entered?.[a.iid];
          if (entered && entered.turn === after.turn && !chars(a.iid)?.keywords.includes('haste')) {
            this.flag(after, 'summoning-sick', `${this.nameOf(after, a.iid)} attacked the turn it came under ${after.players[after.cards[a.iid].controller].name}'s control without haste (302.6)`);
          }
        }
      }
    }
  }

  /** Each seat's view and log lines must not name cards hidden from it. */
  private hiddenInfo(after: TableState, entries: LogEntry[], before: TableState) {
    const s = snapOf(after);
    for (const viewer of after.players.map((p) => p.seat)) {
      const view = this.engine.view(viewer);
      const vs = snapOf(view);
      // What the phone itself runs on this view (useRulesEngine, RulesPanel, combatMarks).
      if (vs) {
        const pv = { table: view, overlay: vs.overlay };
        for (const [what, run] of [
          ['charsFor', () => charsFor(pv, this.behaviourOf)(view.players[viewer].zones.battlefield[0] ?? 'x')],
          ['canAct', () => canAct(pv, this.behaviourOf, viewer)],
          ['timingProblem(cast)', () => view.players[viewer].zones.hand.forEach((iid) => timingProblem(pv, { stack: vs.stack, pending: vs.pending, cleanupAgain: vs.cleanupAgain }, this.behaviourOf, viewer, iid, { kind: 'cast' }))],
        ] as const) {
          try { run(); } catch (err) { this.flag(after, 'phone-crash', `${what} on ${after.players[viewer].name}'s phone view throws: ${(err as Error).message}`); }
        }
      }
      // The rules snapshot keeps only this seat's private question.
      const keys = Object.keys(vs?.private ?? {});
      if (keys.some((k) => k !== String(viewer))) this.flag(after, 'hidden-info', `${after.players[viewer].name}'s view carries another seat's private question (${keys.join(',')})`);
      // Other players' hands and libraries are placeholders.
      for (const p of view.players) {
        if (p.seat === viewer) continue;
        for (const z of HIDDEN) {
          p.zones[z].forEach((iid, i) => {
            if (isPlaceholder(iid)) return;
            if (z === 'library' && p.topRevealed && i === 0) return;
            if (s?.stack.items.some((it) => it.kind === 'spell' && it.source.iid === iid)) return; // a spell on the stack is public
            this.flag(after, 'hidden-info', `${after.players[viewer].name} can see ${this.nameOf(after, iid)} in ${p.name}'s ${z}`);
          });
        }
      }
      // 702.85a, 701.57a, 701.44a: cards exiled by cascade or discover and the card revealed by explore are shown to
      // everyone; the engine asks its question before it moves them, so the question may name them (no leak).
      const asked = s?.pending?.text ?? '';
      // So does "reveal the top card … you may cast it / put it onto the battlefield": revealed, then asked about by name.
      if (s?.pending && /\b(cascade|discover)\b.*\bexiled\b|\bexplore\b| — (cast|put) .+ (without paying its mana cost|onto the battlefield( tapped)?)\?$/i.test(asked)) {
        const owner = after.players[s.pending.seat];
        for (const iid of owner?.zones.library ?? []) { const n = this.nameOf(after, iid); if (asked.includes(n)) { this.revealedNames.add(`${owner.seat}:${n}`); this.spokenThisTurn.add(n); } }
      }
      // Names of cards secret from this viewer, mentioned in what its phone shows.
      const secret = this.secretNames(after, view, viewer, this.engine.view(viewer) === view ? before : before);
      if (!secret.size) continue;
      const shown: string[] = [];
      for (const e of entries) shown.push(e.text[String(viewer)] ?? '');
      if (vs) shown.push(...(vs.recent ?? []), vs.pending?.text ?? '', ...vs.stack.items.map((i) => `${i.source.name} ${i.text}`));
      // Public just before or just after this step (a permanent leaving the game was seen on the battlefield).
      const PUBLIC = ['battlefield', 'graveyard', 'exile', 'command'] as const;
      const visible = [...new Set([before, after].flatMap((t) => t.players.flatMap((p) => [...PUBLIC.flatMap((z) => p.zones[z]), ...(p.seat === viewer ? [...p.zones.hand, ...p.zones.library] : [])]).map((iid) => this.nameOf(t, iid))))];
      const leaked = new Set(leakedNames(shown, secret, visible));
      for (const name of secret) {
        // 708.9: a face-down permanent is revealed as it leaves the battlefield or its owner leaves the game: the engine's own line for that names it rightly.
        if (shown.filter((l) => l.includes(name)).every((l) => /\(708\.9\)/.test(l))) continue;
        if (leaked.has(name)) this.flag(after, 'hidden-info', `${after.players[viewer].name}'s phone names "${name}", which is in a hidden zone it can't see: ${shown.find((l) => l.includes(name))?.slice(0, 160)}`);
      }
    }
  }

  /** Card names that are only in zones hidden from `viewer` (not also somewhere it can see). */
  private secretNames(t: TableState, view: TableState, viewer: SeatId, before: TableState): Set<string> {
    // Names the viewer can see now, or could see before the step (a card returned from the battlefield to a hand).
    const visible = new Set([...Object.values(view.defs), ...Object.values(viewFor(before, viewer).defs)].map((d) => d.name));
    const out = new Set<string>();
    // 601.2a / 305.1: the card being cast or played is public from the moment it's begun (F10 ruling);
    // its name is public even if another card of that name hides in someone's hand or library.
    const rules = t.rules as { pending?: { kind?: string; action?: { iid?: string } }; stack?: { items?: { source: { name: string } }[] } } | undefined;
    const pend = rules?.pending;
    if (pend?.kind === 'replay' && pend.action?.iid) visible.add(this.nameOf(t, pend.action.iid));
    // Spells and abilities on the stack are public (their source's name too).
    for (const it of rules?.stack?.items ?? []) visible.add(it.source.name);
    for (const p of t.players) {
      if (p.seat === viewer) continue;
      for (const z of HIDDEN) for (const iid of p.zones[z]) {
        if (this.revealed.has(iid) || this.publicThisStep.has(iid)) continue;
        const n = this.nameOf(t, iid);
        if (this.revealedNames.has(`${p.seat}:${n}`) || this.spokenThisTurn.has(n)) continue;
        if (!visible.has(n)) out.add(n);
      }
    }
    return out;
  }

  /** 704.5: state-based actions the engine should have done by now (checked when nothing is pending). */
  private sba(t: TableState) {
    const s = snapOf(t);
    if (!s || s.pending) return;
    const view = { table: t, overlay: s.overlay };
    const chars = charsFor(view, this.behaviourOf);
    for (const p of t.players) {
      if (p.lost) continue;
      // "You can't lose the game" (104.3): none of these make that player lose.
      if (playerCant(view, this.behaviourOf, p.seat, ['lose'])) continue;
      if (p.life <= 0) this.flag(t, 'sba', `${p.name} is at ${p.life} life and still in the game (704.5a)`);
      if (p.poison >= 10) this.flag(t, 'sba', `${p.name} has ${p.poison} poison and is still in the game (704.5c)`);
      for (const [k, n] of Object.entries(p.commanderDamage ?? {})) if (n >= 21) this.flag(t, 'sba', `${p.name} took ${n} from commander ${k} and is still in the game (704.6c)`);
      const legends = new Map<string, string[]>();
      for (const iid of p.zones.battlefield) {
        const c = t.cards[iid];
        const ch = chars(iid);
        if (!c || !ch) continue;
        if (/\bCreature\b/.test(ch.typeLine ?? '')) {
          const tough = ch.toughness ?? 0;
          if (tough <= 0 && ch.toughness !== undefined) this.flag(t, 'sba', `${ch.name ?? this.nameOf(t, iid)} has toughness ${tough} and is still on the battlefield (704.5f)`);
          const dmg = s.overlay.damage[iid] ?? 0;
          if (dmg > 0 && dmg >= tough && tough > 0 && !ch.keywords.includes('indestructible')) this.flag(t, 'sba', `${this.nameOf(t, iid)} has ${dmg} damage on toughness ${tough} and is still on the battlefield (704.5g)`);
          if (s.overlay.deathtouch[iid] && !ch.keywords.includes('indestructible')) this.flag(t, 'sba', `${this.nameOf(t, iid)} was dealt deathtouch damage and is still on the battlefield (704.5h)`);
        }
        // 704.5j compares the names they have now: a copy has the copied name (707.2), a face-down one none (708.2).
        if (/\bLegendary\b/.test(ch.typeLine ?? '') && c.controller === p.seat && ch.name) {
          const n = ch.name;
          legends.set(n, [...(legends.get(n) ?? []), iid]);
        }
        // An Aura with "enchant player" (303.4, a Curse) is attached to a player: remembered on it as its chosen player.
        const onPlayer = c.chosen?.player !== undefined && !!t.players[Number(c.chosen.player)] && !t.players[Number(c.chosen.player)].lost;
        if (/\bAura\b/.test(ch.typeLine ?? '') && !c.attachedTo && !onPlayer) this.flag(t, 'sba', `Aura ${this.nameOf(t, iid)} is on the battlefield attached to nothing (704.5m)`);
        if (/\bPlaneswalker\b/.test(ch.typeLine ?? '') && (c.counters.loyalty ?? 0) <= 0) this.flag(t, 'sba', `${this.nameOf(t, iid)} has 0 loyalty and is still on the battlefield (704.5i)`);
      }
      for (const [n, ids] of legends) if (ids.length > 1) this.flag(t, 'sba', `${p.name} controls ${ids.length} legendary permanents named ${n} (704.5j)`);
    }
  }

  /** Replaying the log from the start rebuilds the same table (sync, reconnect and undo rely on it). */
  replayCheck() {
    const rebuilt = replay(this.engine.initial, this.engine.log.filter((e) => !e.undone).map((e) => e.event));
    if (JSON.stringify(rebuilt) !== JSON.stringify(this.engine.state)) this.flag(this.engine.state, 'replay', 'Replaying the log does not rebuild the table');
  }
}

/** Notes added by a step: the snapshot keeps the last 40, so find where the old list ends in the new. */
export function newNotes(prior: string[], next: string[]): string[] {
  for (let k = Math.min(prior.length, next.length); k > 0; k--) {
    const tail = prior.slice(prior.length - k);
    if (tail.every((n, i) => next[i] === n)) return next.slice(k);
  }
  return next;
}

const LAND = '(?:Plains|Island|Swamp|Mountain|Forest)';

/**
 * The secret card names that what a phone shows really names. Not a card's name: a land type in
 * rules words ("reveal a Swamp or Mountain card", "search for a basic Plains
 * land card"), the card a search asks for by name ("a card named X": printed words), or part of a longer card name the viewer can see ("Island" in "Volcanic Island"); and only whole words.
 */
export function leakedNames(shown: string[], secret: Set<string>, visible: string[]): string[] {
  const text = shown.join('\n').replace(new RegExp(`(?:an? )?(?:basic )?(?:${LAND}(?:, or |, | or ))*${LAND}(?: land)? cards?`, 'g'), ' ').replace(/\bcards? named [^:?(]*?(?= and | or |[,.:?()]|$)/gm, ' ');
  return [...secret].filter((name) => {
    if (name.length <= 3) return false;
    // (A longer name that holds this one is another card: "Valakut Exploration" doesn't say "Exploration". Secret itself, it is told by its own name.)
    const blob = [...visible, ...secret].filter((v) => v !== name && v.includes(name)).reduce((b, v) => b.split(v).join(' '), text);
    return new RegExp(`(^|[^\\p{L}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}])`, 'u').test(blob);
  });
}
