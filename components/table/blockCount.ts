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
import { forecast } from './combatTable';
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

export function blockCount(state: TableState, overlay: RulesOverlay, behaviourOf: BehaviourOf, pairs: Pairs, seat: SeatId = 0): BlockCount | null {
  const me = state.players[seat];
  if (!overlay.combat || !me) return null;
  const view = { table: state, overlay };
  const taken = (decl: BlockDecl[]) => {
    const r = declareBlockers(view, behaviourOf, decl, undefined, { defenders: [seat] });
    if (r.problems.length) return { problems: r.problems };
    const f = forecast(state, r.overlayEvents.reduce(applyOverlay, overlay), behaviourOf);
    if (!f) return null;
    const after = f.after.find((p) => p.seat === seat);
    return { problems: [], damage: f.lines.reduce((n, l) => n + ('seat' in l.to && l.to.seat === seat ? l.amount : 0), 0), life: after?.life ?? me.life, lethal: f.lethal.has(seat) };
  };
  try {
    const none = taken([]);
    if (!none || none.damage === undefined) return null;
    const decl = [...pairs].flatMap(([blocker, attackers]) => attackers.map((attacker) => ({ blocker, attacker })));
    let now = decl.length ? taken(decl) : none;
    let needs: string[] = [];
    if (now?.problems.length) {
      // Not a declaration yet (one blocker on a creature with menace): counted as the engine would settle it.
      needs = [...new Set(now.problems.map(need))];
      now = taken(legalBlocks(view, behaviourOf, decl, seat));
    }
    if (!now || now.damage === undefined) return null;
    return { coming: none.damage, through: now.damage, lifeBefore: me.life, life: now.life, lethal: now.lethal, needs };
  } catch { return null; }
}
