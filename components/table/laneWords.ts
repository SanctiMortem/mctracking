/**
 * What the two lines over the table's foot say while the combat lane is open and there is nothing to pick (the approved
 * board's strip): what just happened, and what comes next or what gets through. And whom the big button waits for.
 * Pure; while you pick, CombatPickBar.tsx's LanePickLines says it instead.
 */
import type { TableState } from '@/game';
import type { RulesSnapshot } from '@/rules/engine/live';

import { cardName } from './combatMarks';
import type { Blow } from './combatBlow';
import type { StageModel } from './stageModel';
import { tw } from './words';

const SEAT = 0;
const nameOf = (state: TableState, seat: number) => state.players[seat]?.name ?? '';

export function laneWords(state: TableState, snap: RulesSnapshot, m: StageModel, /** Whether blocks will be asked of you once attackers are passed. */ toCome?: () => 'yours' | 'none' | 'other'): { title: string; does: string } {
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
  if (m.step === 0) {
    const come = yours ? toCome?.() ?? 'yours' : 'other';
    // (Blocks are declared as the next step begins, 509.1: what comes back or untaps after this pass is too late.)
    return come === 'other' ? { title: tw('stage.declared'), does: then } : { title: tw('stage.lastBefore'), does: tw(come === 'yours' ? 'stage.passToBlock' : 'stage.noneBlock') };
  }
  // (None made: it says so. A blocker that has left since still made one, 509.1h.)
  const none = fights.every((f) => !f.blocked && !f.blockers.length);
  return { title: tw(none ? 'stage.noBlocksIn' : 'stage.blocksIn'), does: join(mine ? tw('stage.yoursBlock', { n: mine }) : '', gets ? tw('stage.getsThrough', { n: gets }) : tw('event.nothingThrough'), m.step === 1 ? then : '') };
}

const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${tw('stage.and')} ${names[names.length - 1]}`);
/** What the damage moment says: each beat, and (`over`) what it came to: lives, and who lost what. */
export function blowWords(b: Blow, beat: number, over: boolean): { title: string; does: string } {
  const s = b.before, name = (iid: string) => cardName(s, iid), who = (seat: number) => (seat === SEAT ? tw('stage.you') : nameOf(s, seat));
  const x = b.beats[Math.min(Math.max(beat, 0), b.beats.length - 1)];
  if (!over && x.firstStrike) return { title: tw('stage.firstStrike'), does: x.strokes.filter((k) => k.attack || !x.strokes.some((q) => q.from === k.to && q.to === k.from)).sort((p, q) => q.n - p.n).slice(0, 2).map((k) => (k.seat !== undefined ? tw('stage.hits', { name: name(k.from), who: k.seat === SEAT ? tw('combat.you') : who(k.seat), n: k.n }) : tw('stage.strikes', { name: name(k.from), who: name(k.to) }))).join(' · ') };
  if (!over) return { title: tw('stage.damageTitle'), does: tw('stage.damageDoes') };
  const last = b.beats[b.beats.length - 1];
  const lives = s.players.filter((p) => last.lives[p.seat] !== p.life).map((p) => `${who(p.seat)} ${p.life} → ${last.lives[p.seat]}`).join(' · ');
  const lost = s.players.flatMap((p) => {
    const mine = [...last.dead].filter((iid) => s.cards[iid]?.controller === p.seat);
    return mine.length ? [tw(p.seat === SEAT ? 'stage.youLose' : 'stage.theyLose', { name: nameOf(s, p.seat), what: mine.length > 3 ? tw('stage.creatures', { n: mine.length }) : list(mine.map(name)) })] : [];
  }).join(' · ');
  return { title: lives || tw('stage.damageTitle'), does: lost || tw('stage.nothingDies') };
}

/** A drag of one of your creatures when it is not the moment for it (answer at the wrong step): why, and what comes first. */
export function laneNote(state: TableState, m: StageModel, /** The last damage is dealt. */ dealt = false): { why: string; next: string } {
  const who = m.choosing === null ? '' : nameOf(state, m.choosing);
  if (m.kind === 'watch') return { why: tw('stage.watchNote'), next: '' };
  if (dealt) return { why: tw('stage.dealtNote'), next: '' };
  if (m.step === 0 && !m.fights.size) return { why: tw('stage.notYet'), next: tw('stage.notYetAttackers', { name: who }) };
  if (m.step === 1 && who) return { why: tw('stage.notNow'), next: tw('stage.notNowBlocks', { name: who }) };
  // (In the blockers step: a creature that came or untapped since is too late, 509.1a, and it says so.)
  if (m.kind === 'defend' && m.step === 1) return { why: tw('stage.blocksNoteNow'), next: tw('stage.blocksNext') };
  return m.blocked || m.step === 2 ? { why: tw('stage.blocksNote'), next: tw('stage.blocksNext') } : { why: tw('stage.declaredNote'), next: tw('stage.declaredNext') };
}

/** Whom the table waits for in a combat, when it is not you: the big button says so instead of a Pass that does nothing. */
export function combatWaits(state: TableState, snap: RulesSnapshot): string | null {
  const seat = snap.pending ? snap.pending.seat : snap.stack.priority;
  const inCombat = !!snap.overlay.combat?.attackers.length || snap.pending?.kind === 'combat';
  return inCombat && !snap.stack.items.length && seat !== null && seat !== undefined && seat !== SEAT && state.players[seat] ? nameOf(state, seat) : null;
}
