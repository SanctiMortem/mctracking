/**
 * While blockers are chosen on the table: how much is coming at this phone's player, how much still gets through with
 * the blocks picked so far (not sent yet), what a rule still requires of them, and a refused block in a word
 * (Gabo, 2026-12-27, docs/design/combat step 2). Nothing here decides the rules: the blocks go through the engine's own
 * declaration (declareBlockers), the damage through its own plan (combatTable.ts forecast). Pure.
 */
import type { SeatId, TableState } from '@/game';
import { blockRestriction, declareBlockers, legalBlocks, type BlockDecl } from '@/rules/engine/combat';
import type { BehaviourOf } from '@/rules/engine/run';
import { applyOverlay, type RulesOverlay } from '@/rules/state/overlay';

import { plainWords } from './askWords';
import type { Pairs } from './combatPick';
import { forecast, type Forecast } from './combatTable';
import { whyWords } from './refusalWords';
import { tw } from './words';

export interface BlockCount {
  /** Damage to this player if nothing blocked. */
  coming: number;
  /** Damage to this player with the blocks picked so far, as the engine would deal it. */
  through: number;
  lifeBefore: number;
  life: number;
  /** As picked, this combat takes the player out. */
  lethal: boolean;
  /** What the declaration still needs before the engine takes it ("Sneak needs 2 blockers"). */
  needs: string[];
  /** What each attacker still deals to whom it attacks, as picked (the lane writes it under the attacker). */
  by?: Record<string, number>;
}

/** A whole-declaration refusal, short: menace is the one a player meets; the others keep the engine's sentence. */
const need = (raw: string): string => {
  const menace = /^(.+) has menace: it needs two or more blockers$/.exec(plainWords(raw));
  return menace ? tw('pick.needsTwo', { name: menace[1] }) : whyWords(plainWords(raw));
};

/** Why this creature can't block that attacker, in a word where there is one ("Flying"); null: it can. */
export function blockWhyNot(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, blocker: string, attacker: string): string | null {
  let raw: string | null;
  try { raw = blockRestriction({ table: state, overlay }, behaviourOf, blocker, attacker); } catch { return null; }
  if (!raw) return null;
  const plain = plainWords(raw);
  // Keywords stay in English on this table, like card names.
  const keyword = /: it has ([a-z ]+)$/.exec(plain);
  return keyword ? keyword[1][0].toUpperCase() + keyword[1].slice(1) : whyWords(plain);
}

/** What each attacker deals to whom it attacks (a player, a planeswalker): its damage that lands on none of its blockers. */
export function throughBy(f: Forecast, overlay: RulesOverlay): Record<string, number> {
  const out: Record<string, number> = {};
  for (const a of overlay.combat?.attackers ?? []) out[a.iid] = 0;
  for (const l of f.lines) {
    const a = overlay.combat?.attackers.find((x) => x.iid === l.source);
    if (a && ('seat' in l.to || !a.blockedBy.includes(l.to.iid))) out[a.iid] += l.amount;
  }
  return out;
}

/** One run of the engine's declaration and damage plan for these blocks. `problems`: it is not a declaration yet. */
function taken(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, seat: SeatId, decl: BlockDecl[]): { problems: string[]; damage?: number; life?: number; lethal?: boolean; by?: Record<string, number> } | null {
  const r = declareBlockers({ table: state, overlay }, behaviourOf, decl, undefined, { defenders: [seat] });
  if (r.problems.length) return { problems: r.problems };
  const after = r.overlayEvents.reduce(applyOverlay, overlay);
  const f = forecast(state, after, behaviourOf);
  if (!f) return null;
  const me = state.players[seat];
  return { problems: [], by: throughBy(f, after),  damage: f.lines.reduce((n, l) => n + ('seat' in l.to && l.to.seat === seat ? l.amount : 0), 0), life: f.after.find((p) => p.seat === seat)?.life ?? me.life, lethal: f.lethal.has(seat) };
}

/** What comes at this player with nothing blocked: the same for the whole question, so worked out once (useCombatPick keeps it). */
export function blockComing(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, seat: SeatId = 0): Omit<BlockCount, 'needs'> | null {
  const me = state.players[seat];
  if (!overlay.combat || !me) return null;
  try {
    const none = taken(state, overlay, behaviourOf, seat, []);
    return none?.damage === undefined ? null : { coming: none.damage, through: none.damage, lifeBefore: me.life, life: none.life!, lethal: !!none.lethal, by: none.by };
  } catch { return null; }
}

/**
 * The count for the blocks picked so far. `coming`: blockComing's answer for this question; given, a pick costs ONE run
 * of the engine's damage plan (none at all with nothing picked), not two.
 */
export function blockCount(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, pairs: Pairs, seat: SeatId = 0, coming: Omit<BlockCount, 'needs'> | null = blockComing(state, overlay, behaviourOf, seat)): BlockCount | null {
  if (!coming) return null;
  const decl = [...pairs].flatMap(([blocker, attackers]) => attackers.map((attacker) => ({ blocker, attacker })));
  if (!decl.length) return { ...coming, needs: [] };
  try {
    let now = taken(state, overlay, behaviourOf, seat, decl);
    let needs: string[] = [];
    if (now?.problems.length) {
      // Not a declaration yet (one blocker on a creature with menace): counted as the engine would settle it.
      needs = [...new Set(now.problems.map(need))];
      now = taken(state, overlay, behaviourOf, seat, legalBlocks({ table: state, overlay }, behaviourOf, decl, seat));
    }
    if (!now || now.damage === undefined) return null;
    return { coming: coming.coming, through: now.damage, lifeBefore: coming.lifeBefore, life: now.life!, lethal: !!now.lethal, needs, by: now.by };
  } catch { return null; }
}
