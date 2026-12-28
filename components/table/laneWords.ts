/**
 * What the two lines over the table's foot say while the combat lane is open and there is nothing to pick (the approved
 * board's strip): what just happened, and what comes next or what gets through. And whom the big button waits for.
 * Pure; while you pick, CombatPickBar.tsx's LanePickLines says it instead.
 */
import type { TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';

import type { StageModel } from './stageModel';
import { tw } from './words';

const SEAT = 0;
const nameOf = (state: TableState, seat: number) => state.players[seat]?.name ?? '';

export function laneWords(state: TableState, snap: RulesSnapshot, m: StageModel): { title: string; does: string } {
  const yours = snap.stack.priority === SEAT && !snap.pending;
  const then = tw('stage.next', { step: tw(m.step === 0 ? 'stage.nextBlockers' : 'stage.nextDamage') });
  const join = (...s: string[]) => s.filter(Boolean).join(' · ');
  const who = m.choosing === null ? '' : nameOf(state, m.choosing);
  const fights = [...m.fights.values()];
  if (m.kind === 'watch') return { title: tw('stage.xAttacks', { who: nameOf(state, m.attacker ?? 0), name: m.totals.map((t) => t.name).join(', ') }), does: join(tw('stage.notInIt'), who ? tw('stage.blocking', { name: who }) : m.step < 2 ? then : '') };
  if (!fights.length) return { title: tw('stage.choosesAttackers', { name: who || nameOf(state, m.attacker ?? 0) }), does: tw('stage.youNext') };
  // Somebody else's blocks are being chosen (yours, if you had any to choose, are in).
  if (who && m.step === 1) return { title: tw('stage.choosesBlocks', { name: who }), does: tw('stage.showsHere') };
  if (who && m.step === 2) return { title: tw('stage.divides', { name: who }), does: tw('stage.dividesNext') };
  const through = m.totals.map((t) => ({ t, n: fights.filter((f) => m.input.parts.some((p) => p.groups.some((g) => g.key === t.key && g.fights.some((x) => x.key === f.attacker.key)))).reduce((n, f) => n + (f.through ?? 0), 0) }));
  if (m.kind === 'attack') {
    if (!m.blocked) return { title: tw('stage.declared'), does: join(yours ? tw('stage.respond') : '', then) };
    const of = fights.reduce((n, f) => n + f.attacker.iids.length, 0), stopped = fights.filter((f) => f.blocked || f.blockers.length).reduce((n, f) => n + f.attacker.iids.length, 0);
    const goes = through.filter((x) => x.n).map((x) => `${x.n} ${tw('stage.to', { name: x.t.name })}`).join(' · ');
    return { title: tw('stage.blocks', { n: stopped, of }), does: goes ? tw('stage.throughTo', { list: goes }) : tw('event.nothingThrough') };
  }
  const mine = fights.reduce((n, f) => n + f.blockers.reduce((k, b) => k + b.iids.length, 0), 0), gets = fights.reduce((n, f) => n + (f.through ?? 0), 0);
  if (m.step === 0) return { title: tw('stage.declared'), does: join(yours ? tw('stage.passToBlock') : '', then) };
  return { title: tw('stage.blocksIn'), does: join(mine ? tw('stage.yoursBlock', { n: mine }) : '', gets ? tw('stage.getsThrough', { n: gets }) : tw('event.nothingThrough'), m.step === 1 ? then : '') };
}

/** A drag of one of your creatures when it is not the moment for it (answer at the wrong step): why, and what comes first. */
export function laneNote(state: TableState, m: StageModel): { why: string; next: string } {
  const who = m.choosing === null ? '' : nameOf(state, m.choosing);
  if (m.kind === 'watch') return { why: tw('stage.watchNote'), next: '' };
  if (m.step === 0 && !m.fights.size) return { why: tw('stage.notYet'), next: tw('stage.notYetAttackers', { name: who }) };
  if (m.kind === 'defend' && m.step === 1 && who) return { why: tw('stage.notNow'), next: tw('stage.notNowBlocks', { name: who }) };
  return m.blocked || m.step === 2 || (m.kind === 'defend' && m.step === 1) ? { why: tw('stage.blocksNote'), next: tw('stage.blocksNext') } : { why: tw('stage.declaredNote'), next: tw('stage.declaredNext') };
}

/** Whom the table waits for in a combat, when it is not you: the big button says so instead of a Pass that does nothing. */
export function combatWaits(state: TableState, snap: RulesSnapshot): string | null {
  const seat = snap.pending ? snap.pending.seat : snap.stack.priority;
  const inCombat = !!snap.overlay.combat?.attackers.length || snap.pending?.kind === 'combat';
  return inCombat && !snap.stack.items.length && seat !== null && seat !== undefined && seat !== SEAT && state.players[seat] ? nameOf(state, seat) : null;
}
